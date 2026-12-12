import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function enableOnlineHybrid(env) {
  env.window.location = {
    protocol: "https:",
    origin: "https://socratest.alperkaraca.workers.dev",
    search: "",
    href: "https://socratest.alperkaraca.workers.dev/"
  };
  env.exports.setPrivacyMode("hybrid");
}

function makeMockHybridNode(question = "Bu ilkeyi hangi somut sınır durumunda terk ederdin?") {
  return {
    ok: true,
    node: {
      tag: "SORU II · HİBRİT SINAMA",
      reflection: "Önceki yanıtını mantıksal sınıra taşıyalım.",
      question,
      context: "Sokratik derinleştirme.",
      options: [
        { label: "İlkeyi her koşulda korurum", sub: "Mutlak tutarlılık", effects: { ethics: 12 }, axioms: ["universal_moral_law"] },
        { label: "Somut zarar varsa esnetirim", sub: "Sonuççu esneklik", effects: { ethics: -12 }, axioms: ["outcome_justifies_means"] }
      ]
    }
  };
}

// ============================================================================
// 1. TURNSTILE CHARACTERIZATION
// ============================================================================

test("P4B-CHAR-1: acquireFreshTurnstileToken serializes concurrent callers and never reuses a single-use token", async () => {
  const env = loadSocratestBrowserEngine(REPO_ROOT);
  const { state, acquireFreshTurnstileToken } = env.exports;

  let executeCount = 0;
  let capturedCallback = null;
  env.window.turnstile = {
    render(_host, cfg) {
      capturedCallback = cfg.callback;
      return "wid_1";
    },
    reset() {},
    execute() {
      executeCount += 1;
      const issued = `tok_${executeCount}`;
      setTimeout(() => capturedCallback && capturedCallback(issued), 10);
    }
  };
  state.turnstileEnabled = true;
  state.turnstileSiteKey = "site_test_key";
  state.turnstileToken = "prefetched_once";

  const [t1, t2, t3] = await Promise.all([
    acquireFreshTurnstileToken(500),
    acquireFreshTurnstileToken(500),
    acquireFreshTurnstileToken(500)
  ]);

  assert.equal(t1, "prefetched_once", "First caller consumes pre-fetched single-use token");
  assert.equal(t2, "tok_1", "Second caller acquires fresh token #1");
  assert.equal(t3, "tok_2", "Third caller acquires fresh token #2");
  assert.equal(new Set([t1, t2, t3]).size, 3, "All 3 concurrent tokens must be strictly distinct");
  assert.equal(state.turnstileToken, "", "Pre-fetched token must be cleared after single use");
});

test("P4B-CHAR-2: acquireFreshTurnstileToken resolves empty string on timeout without wedging subsequent queue callers", async () => {
  const env = loadSocratestBrowserEngine(REPO_ROOT);
  const { state, acquireFreshTurnstileToken } = env.exports;

  let calls = 0;
  let capturedCallback = null;
  env.window.turnstile = {
    render(_host, cfg) {
      capturedCallback = cfg.callback;
      return "wid_timeout";
    },
    reset() {},
    execute() {
      calls += 1;
      if (calls === 2) {
        setTimeout(() => capturedCallback && capturedCallback("recovered_tok"), 5);
      }
      // First call intentionally never invokes callback -> times out
    }
  };
  state.turnstileEnabled = true;
  state.turnstileSiteKey = "site_timeout_key";

  const first = await acquireFreshTurnstileToken(25);
  assert.equal(first, "", "Timed-out Turnstile attempt must resolve to empty string");

  const second = await acquireFreshTurnstileToken(300);
  assert.equal(second, "recovered_tok", "Queue must remain healthy after a timeout");
});

test("P4B-CHAR-3: getTurnstileTokenPayload honors test hook and returns empty object when turnstile is disabled", async () => {
  const env = loadSocratestBrowserEngine(REPO_ROOT);
  const { state, getTurnstileTokenPayload } = env.exports;

  state.turnstileEnabled = false;
  state.turnstileToken = "";
  assert.deepEqual(Object.entries(await getTurnstileTokenPayload()), []);

  env.window.__socratestTurnstileTestHook = async () => "hook_token_42";
  assert.equal((await getTurnstileTokenPayload()).turnstileToken, "hook_token_42");
  delete env.window.__socratestTurnstileTestHook;
});

// ============================================================================
// 2. HYBRID REQUEST, PRIVACY & ASYNC RACE CHARACTERIZATION
// ============================================================================

test("P4B-CHAR-4: requestHybridNode sends zero network requests in full_local mode", async () => {
  let fetchCalls = 0;
  const env = loadSocratestBrowserEngine(REPO_ROOT, {
    fetch: async () => {
      fetchCalls += 1;
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => makeMockHybridNode() };
    }
  });
  enableOnlineHybrid(env);
  env.exports.setPrivacyMode("full_local");

  const node = await env.exports.requestHybridNode(2, "Etik", "Adalet herkes için eşittir.");
  assert.equal(node, null);
  assert.equal(fetchCalls, 0, "full_local mode must never invoke fetch");
});

test("P4B-CHAR-5: requestHybridNode aborts and discards response if sessionEpoch changes during Turnstile wait", async () => {
  let fetchCalls = 0;
  const env = loadSocratestBrowserEngine(REPO_ROOT, {
    fetch: async () => {
      fetchCalls += 1;
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => makeMockHybridNode() };
    }
  });
  enableOnlineHybrid(env);
  const { state, requestHybridNode } = env.exports;

  env.window.__socratestTurnstileTestHook = async () => {
    // Simulate Undo / new session happening while awaiting Turnstile token
    state.sessionEpoch += 1;
    return "late_token";
  };

  const node = await requestHybridNode(2, "Etik", "Doğruluk esastır.");
  assert.equal(node, null, "Stale request must return null when sessionEpoch changes during Turnstile");
  assert.equal(fetchCalls, 0, "Fetch must not even be sent if sessionEpoch changed before fetch");
});

test("P4B-CHAR-6: requestHybridNode discards stale response if sessionEpoch or privacyMode mutates during fetch or response.json()", async () => {
  let stageMutate = "fetch";
  let envRef = null;
  const env = loadSocratestBrowserEngine(REPO_ROOT, {
    fetch: async () => {
      if (stageMutate === "fetch") {
        envRef.exports.state.sessionEpoch += 1;
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => {
          if (stageMutate === "json") {
            envRef.exports.state.sessionEpoch += 1;
          } else if (stageMutate === "full_local") {
            envRef.exports.setPrivacyMode("full_local");
          }
          return makeMockHybridNode();
        }
      };
    }
  });
  envRef = env;
  enableOnlineHybrid(env);

  stageMutate = "fetch";
  assert.equal(await env.exports.requestHybridNode(2, "Etik", "Test 1"), null, "Mutation during fetch must discard response");

  stageMutate = "json";
  assert.equal(await env.exports.requestHybridNode(2, "Etik", "Test 2"), null, "Mutation during response.json() must discard response");

  stageMutate = "full_local";
  assert.equal(await env.exports.requestHybridNode(2, "Etik", "Test 3"), null, "Switching to full_local during response.json() must discard response");
});

test("P4B-CHAR-7: requestHybridNode handles HTTP 429 rate-limit and HTTP 503 with graceful local fallback", async () => {
  let mode = 429;
  const env = loadSocratestBrowserEngine(REPO_ROOT, {
    fetch: async () => {
      if (mode === 429) {
        return {
          ok: false,
          status: 429,
          headers: { get: (h) => (h === "X-RateLimit-Limit" ? "20" : null) },
          json: async () => ({ ok: false, rateLimited: true, retryAfter: 45 })
        };
      }
      return {
        ok: false,
        status: 503,
        headers: { get: () => null },
        json: async () => ({ ok: false, error: "service_unavailable" })
      };
    }
  });
  enableOnlineHybrid(env);

  mode = 429;
  const r429 = await env.exports.requestHybridNode(2, "Etik", "Test 429");
  assert.equal(r429, null);
  assert.equal(env.exports.state.rateLimitInfo?.retryAfter, 45);
  assert.equal(env.exports.state.rateLimitInfo?.remaining, 0);

  mode = 503;
  const r503 = await env.exports.requestHybridNode(2, "Etik", "Test 503");
  assert.equal(r503, null);
});

// ============================================================================
// 3. DIALOGUE FLOW & UNDO / SESSION INTEGRITY CHARACTERIZATION
// ============================================================================

test("P4B-CHAR-8: startDialogueFlow -> handleSelectOption -> handleStepBack restores exact stage, transcript, and sessionEpoch", async () => {
  const env = loadSocratestBrowserEngine(REPO_ROOT);
  const { state, startDialogueFlow, handleSelectOption, handleStepBack, OPENING_DILEMMAS } = env.exports;

  await startDialogueFlow(OPENING_DILEMMAS[0]);
  assert.equal(state.view, "dialogue");
  assert.equal(state.stage, 1);
  const epochAfterStart = state.sessionEpoch;
  const stage1Question = state.currentNode.question;

  await handleSelectOption(0);
  assert.equal(state.stage, 2);
  assert.equal(state.transcript.length, 1);

  handleStepBack();
  assert.equal(state.stage, 1, "Undo must restore stage 1");
  assert.equal(state.transcript.length, 0, "Undo must restore empty transcript");
  assert.equal(state.currentNode.question, stage1Question, "Undo must restore stage 1 question");
  assert.ok(state.sessionEpoch > epochAfterStart, "Undo must increment sessionEpoch to invalidate in-flight async calls");
});

test("P4B-CHAR-9: openOmegaDraftPreview -> confirmOmegaDraftAndSubmit -> handleStepBack restores pre-confirmation SADE state", async () => {
  const env = loadSocratestBrowserEngine(REPO_ROOT);
  const { state, sade, startDialogueFlow, openOmegaDraftPreview, confirmOmegaDraftAndSubmit, handleStepBack, OPENING_DILEMMAS } = env.exports;

  await startDialogueFlow(OPENING_DILEMMAS[0]);
  const propCountBefore = state.confirmedPropositions.length;
  const input = env.document.getElementById("customAnswerInput");
  input.id = "customAnswerInput";
  input.value = "Adalet her zaman bireysel özgürlüğü korumalıdır.";

  const opened = openOmegaDraftPreview();
  assert.equal(opened, true);
  assert.ok(state.pendingOmegaDraft && state.pendingOmegaDraft.claims.length > 0);

  confirmOmegaDraftAndSubmit();
  // Allow async handleSubmitCustomAnswer microtasks to settle
  await new Promise(r => setTimeout(r, 10));

  assert.equal(state.stage, 2);
  assert.equal(state.transcript.length, 1);
  assert.ok(state.confirmedPropositions.length >= propCountBefore);

  handleStepBack();
  assert.equal(state.stage, 1);
  assert.equal(state.transcript.length, 0);
  assert.equal(state.confirmedPropositions.length, propCountBefore, "Undo must restore SADE confirmed propositions to pre-confirmation state");
});

test("P4B-CHAR-10: finishDialogue deduplicates savedArchive by dialogueId and guards stale portrait synthesis on new dialogue", async () => {
  const resolvePortraits = [];
  const env = loadSocratestBrowserEngine(REPO_ROOT, {
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body || "{}");
      if (body.mode === "portrait_synthesis") {
        return new Promise((resolve) => {
          resolvePortraits.push(() => resolve({
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              ok: true,
              portrait: {
                portraitTitle: "Gecikmiş Hayalet Portre",
                portraitSummary: "Bu eski diyalogdan geldi.",
                maieuticSynthesis: "Uygulanmamalı.",
                closingQuestion: "Eski soru?"
              }
            })
          }));
        });
      }
      return { ok: false, status: 500, headers: { get: () => null }, json: async () => ({ ok: false }) };
    }
  });
  enableOnlineHybrid(env);
  const { state, startDialogueFlow, finishDialogue, OPENING_DILEMMAS } = env.exports;

  // Start local dialogue (force local opening first so it doesn't hit mock fetch)
  env.exports.setPrivacyMode("full_local");
  await startDialogueFlow(OPENING_DILEMMAS[0]);
  const firstId = state.dialogueId;

  // Enable hybrid right before finishDialogue so portrait_synthesis fires
  env.exports.setPrivacyMode("hybrid");
  finishDialogue();
  assert.equal(state.view, "result");
  const countAfterFirstFinish = state.savedArchive.filter(a => a.dialogueId === firstId).length;
  assert.equal(countAfterFirstFinish, 1);

  // Calling finishDialogue again for same dialogueId must not duplicate archive entry
  finishDialogue();
  assert.equal(state.savedArchive.filter(a => a.dialogueId === firstId).length, 1, "savedArchive must deduplicate by dialogueId");

  // Start a new dialogue BEFORE portrait_synthesis resolves
  env.exports.setPrivacyMode("full_local");
  await startDialogueFlow(OPENING_DILEMMAS[1]);
  assert.equal(state.view, "dialogue");
  assert.notEqual(state.dialogueId, firstId);

  resolvePortraits.forEach(fn => fn());
  await new Promise(r => setTimeout(r, 15));
  assert.equal(state.hybridPortrait, null, "Stale portrait_synthesis response must NOT apply after starting a new dialogue");
});

// ============================================================================
// 4. ARCHITECTURAL BOUNDARIES & ISOLATED CONTROLLER UNIT TESTS
// ============================================================================

test("P4B-ARCH-11: Architectural boundaries — single facade, SADE Core purity, zero HttpOnly cookie access, and index.html reduction", async () => {
  const fs = await import("node:fs");
  const html = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const adapter = await import("../src/adapters/browser-engine.js");

  assert.equal(typeof adapter.createTurnstileController, "function");
  assert.equal(typeof adapter.createDialogueRequestController, "function");
  assert.equal(typeof adapter.createDialogueFlowController, "function");

  // index.html must only import ES modules via ./src/adapters/browser-engine.js
  const staticImports = [...html.matchAll(/import\s+[\s\S]*?from\s+["']([^"']+)["']/g)].map(m => m[1]);
  assert.ok(staticImports.length >= 1);
  for (const spec of staticImports) {
    assert.equal(spec, "./src/adapters/browser-engine.js", `Unexpected direct import in index.html: ${spec}`);
  }

  // Zero document.cookie reads in new Phase 4B controllers
  const newControllers = [
    "src/controllers/turnstile-controller.js",
    "src/controllers/dialogue-request-controller.js",
    "src/controllers/dialogue-flow-controller.js"
  ];
  for (const rel of newControllers) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    assert.equal(src.includes("document.cookie"), false, `${rel} must never read document.cookie`);
  }

  // SADE Core purity: src/core/, src/reasoning/, src/strategy/ must never import src/controllers/ or src/ui/
  const walk = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) out.push(full);
    }
    return out;
  };
  for (const coreDir of ["src/core", "src/reasoning", "src/strategy"]) {
    for (const file of walk(path.join(REPO_ROOT, coreDir))) {
      const src = fs.readFileSync(file, "utf8");
      assert.equal(/from\s+["'][^"']*\/(controllers|ui)\//.test(src), false, `Core module ${file} must never import ui/controllers`);
    }
  }

  // Measurable index.html reduction from Phase 4A baseline (7,199 lines)
  const lineCount = html.split("\n").length;
  assert.ok(lineCount < 6000, `Expected index.html < 6000 lines after Phase 4B, got ${lineCount}`);
});

test("P4B-CTRL-12: Isolated dialogue-request-controller revokes memoryContext when consent turns false during Turnstile wait", async () => {
  const { createDialogueRequestController } = await import("../src/controllers/dialogue-request-controller.js");
  let allowConsent = true;
  let capturedSanitizeOpts = null;
  let capturedBody = null;

  const state = {
    privacyMode: "hybrid",
    sessionEpoch: 1,
    dialogueMode: "classic",
    dialogueId: "dlg_test_1",
    customTopic: "Adalet",
    vectors: {},
    axioms: [],
    tensionsDetected: [],
    formalFindings: [],
    transcript: [],
    seenThemes: [],
    activeSource: "local",
    sadeExperience: null
  };

  const ctrl = createDialogueRequestController({
    state,
    sade: { session: null },
    s06Memory: {
      getSnapshot: () => ({
        preferences: { mode: "local_only", usePriorMemoryInDialogues: true, sendPriorContextToLlm: allowConsent },
        memories: []
      }),
      canSendPriorContextToLlm: () => allowConsent,
      planAuthorizedCrossDialogueContext: () => ({ llmAuthorized: true, boundedLlmContext: { items: ["SHOULD_NOT_SEND"] } })
    },
    s07Knowledge: {
      planKnowledgeStrategyForTurn: () => null,
      buildHybridKnowledgePayload: () => null,
      sanitizeOutboundPayload: (payload, opts) => {
        capturedSanitizeOpts = opts;
        return payload;
      }
    },
    canReachBackend: () => true,
    getTurnstileTokenPayload: async () => {
      // Consent revoked while awaiting Turnstile!
      allowConsent = false;
      return { turnstileToken: "ts_tok_1" };
    },
    fetchImpl: async (_url, init) => {
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => makeMockHybridNode("Adalet her durumda eşitlik midir?")
      };
    },
    helpers: {
      buildSocraticMoveBrief: () => null,
      recommendSadeMoveFromExperience: () => null,
      requiresWrittenExample: () => false
    }
  });

  const node = await ctrl.requestHybridNode(2, "Adalet", "Adalet eşitliktir.");
  assert.ok(node, "Valid non-memory hybrid node should still succeed");
  assert.equal(capturedSanitizeOpts.allowHistoricalMemoryToLlm, false, "Consent revocation during Turnstile must set allowHistoricalMemoryToLlm=false");
  assert.equal(capturedBody.memoryContext, null, "memoryContext must be strictly null after consent revocation");
  assert.equal(capturedBody.turnstileToken, "ts_tok_1");
});

test("P4B-CTRL-13: Isolated dialogue-flow-controller rejects late hybrid response when Undo/new session increments sessionEpoch", async () => {
  const { createDialogueFlowController } = await import("../src/controllers/dialogue-flow-controller.js");
  let resolveHybrid = null;
  let renderedNodes = [];

  const state = {
    view: "dialogue",
    stage: 1,
    isLoading: false,
    sessionEpoch: 1,
    semanticRequestSeq: 1,
    activeDomainLabel: "Etik",
    currentNode: {
      question: "Soru 1?",
      options: [{ label: "Seçenek A", sub: "", effects: {}, axioms: [] }]
    },
    vectors: { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 },
    poleWeights: {},
    axioms: [],
    axiomSources: {},
    tensionsDetected: [],
    fallaciesDetected: [],
    lastFallacyNote: null,
    confirmedPropositions: [],
    formalFindings: [],
    lastFollowUpHint: null,
    activeStrategyTurn: null,
    elenchusTriggered: null,
    transcript: [],
    historySnapshots: [],
    activeSource: "local"
  };

  const flow = createDialogueFlowController({
    state,
    sade: { snapshot: () => ({}), restore: () => {}, clear: () => {} },
    s06Memory: { recordCompletedDialogue: () => {} },
    canReachBackend: () => true,
    requestHybridNode: () => new Promise(resolve => { resolveHybrid = resolve; }),
    helpers: {
      getStageMeta: (s) => ({ roman: s === 1 ? "I" : "II", name: "Test" }),
      getMaxStages: () => 5,
      clonePoleWeights: (w) => ({ ...w }),
      createEmptyPoleWeights: () => ({}),
      applyChoiceEffects: () => {},
      resolveLiveStrategyForNextTurn: () => null,
      applySadeStrategyToDialogueNode: (n) => n,
      getAskedDialogueQuestions: () => [],
      pickNonRepeatingQuestion: (qs) => qs[0],
      requiresWrittenExample: () => false,
      recordSadeTurnExperience: () => null,
      observeFollowUpShadow: () => {},
      syncSadeState: () => {},
      render: () => { renderedNodes.push(state.currentNode?.question); }
    }
  });

  const selectPromise = flow.handleSelectOption(0);
  // While requestHybridNode is in-flight, simulate a new session epoch invalidation (e.g. session reset)
  assert.equal(state.isLoading, true);
  state.sessionEpoch += 1;
  resolveHybrid({ question: "Gecikmiş Hayalet Soru?", options: [{ label: "A" }, { label: "B" }] });
  await selectPromise;

  assert.notEqual(state.currentNode.question, "Gecikmiş Hayalet Soru?", "Stale hybrid node must NEVER overwrite currentNode after sessionEpoch change");
});
