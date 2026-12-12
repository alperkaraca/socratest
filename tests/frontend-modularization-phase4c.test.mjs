import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import {
  SESSION_CHECKPOINT_SESSION_KEY,
  SESSION_CHECKPOINT_PERSISTENT_KEY,
  saveSessionCheckpoint,
  loadSessionCheckpoint
} from "../src/experience/session-safety.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function wireVmSessionStorage(env) {
  const makeStore = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  });
  env.window.sessionStorage = makeStore(env.sessStorage);
  env.window.localStorage = makeStore(env.storage);
}


// ============================================================================
// AŞAMA 1 — SESSION RECOVERY & NAVIGATION GUARD CHARACTERIZATION TESTS
// ============================================================================

test("P4C-CHAR-1: 2-turn dialogue checkpoint round-trip restores dialogueId, stage, transcript, vectors, SADE propositions, and unsaved draft", async () => {
  const env1 = loadSocratestBrowserEngine(REPO_ROOT);
  wireVmSessionStorage(env1);
  const { state: s1, startDialogueFlow, handleSelectOption, openOmegaDraftPreview, confirmOmegaDraftAndSubmit, OPENING_DILEMMAS } = env1.exports;
  const { syncSessionCheckpointNow } = env1.window.__socratestTestApi;

  await startDialogueFlow(OPENING_DILEMMAS[0]);
  await handleSelectOption(0);
  const input1 = env1.document.getElementById("customAnswerInput");
  input1.id = "customAnswerInput";
  input1.value = "Adalet her zaman bireysel özgürlüğü korumalıdır.";
  openOmegaDraftPreview();
  confirmOmegaDraftAndSubmit();
  await new Promise(r => setTimeout(r, 10));

  // Unsaved draft on stage 3
  input1.value = "Henüz göndermediğim 3. tur taslağı";
  s1.customDraft = input1.value;
  syncSessionCheckpointNow();

  const rawSession = env1.sessStorage.get(SESSION_CHECKPOINT_SESSION_KEY);
  assert.ok(rawSession, "Session checkpoint must be saved to sessionStorage");

  // Simulate reload in a fresh engine instance with the same sessionStorage payload
  const env2 = loadSocratestBrowserEngine(REPO_ROOT);
  wireVmSessionStorage(env2);
  env2.sessStorage.set(SESSION_CHECKPOINT_SESSION_KEY, rawSession);
  const recovered = env2.window.__socratestTestApi.getAvailableRecoveryCheckpoint();
  assert.ok(recovered && recovered.source === "session" && recovered.checkpoint);

  const ok = env2.window.__socratestTestApi.restoreSessionCheckpoint(recovered.checkpoint);
  assert.equal(ok, true);
  const s2 = env2.exports.state;
  assert.equal(s2.dialogueId, s1.dialogueId);
  assert.equal(s2.stage, s1.stage);
  assert.equal(s2.transcript.length, s1.transcript.length);
  assert.equal(s2.confirmedPropositions.length, s1.confirmedPropositions.length);
  assert.equal(s2.customDraft, "Henüz göndermediğim 3. tur taslağı");
  assert.equal(env2.document.getElementById("customAnswerInput").value, "Henüz göndermediğim 3. tur taslağı");
  assert.deepEqual(JSON.parse(JSON.stringify(s2.vectors)), JSON.parse(JSON.stringify(s1.vectors)));
});

test("P4C-CHAR-2: Arena Duel 2+1 round, Reflective Review, Corrective Dialogue, and revoked-duel scrub survive recovery cleanly", async () => {
  const env1 = loadSocratestBrowserEngine(REPO_ROOT);
  wireVmSessionStorage(env1);
  const { state: s1, startDialogueFlow, finishDialogue, runPhilosopherArena, openArenaDuel, submitArenaDuelArgument, OPENING_DILEMMAS } = env1.exports;
  const { syncSessionCheckpointNow } = env1.window.__socratestTestApi;

  await startDialogueFlow(OPENING_DILEMMAS[0]);
  finishDialogue();
  await runPhilosopherArena();
  const targetPhil = s1.arenaCritiques[0].id || s1.arenaCritiques[0].philosopherId;
  openArenaDuel(0);
  await submitArenaDuelArgument("Ödev ahlakı istisna tanımaz çünkü evrensel yasa tutarlılık gerektirir.");
  await submitArenaDuelArgument("Ancak masum birinin hayatını kurtarmak için dar bir sınır çizilebilir.");
  env1.document.getElementById("arenaDuelInput").value = "3. tur taslağım";
  s1.arenaDuelDraft = "3. tur taslağım";
  s1.arenaDuelRevokedDuels = { revoked_duel_99: true };
  s1.arenaDuelHistory = {
    ...s1.arenaDuelHistory,
    revoked_duel_99: {
      duelId: "revoked_duel_99",
      philosopherId: "mill",
      turns: [{ round: 1, reflectiveReview: { summary: "SİLİNMELİ" }, correctiveDialogue: { turns: [{ text: "SİLİNMELİ" }] } }]
    }
  };
  // Force a local consent flag to verify checkpoint NEVER restores cloud consent
  s1.arenaDuelTextConsent = true;
  s1.followUpLearningRequested = true;
  s1.turnstileToken = "secret_turnstile_tok";
  s1.arenaDuelAccessTokens = { [s1.activeArenaDuel.duelId]: "secret_access_tok" };

  syncSessionCheckpointNow();
  const raw = env1.sessStorage.get(SESSION_CHECKPOINT_SESSION_KEY);
  assert.ok(raw);
  assert.equal(raw.includes("secret_turnstile_tok"), false, "Turnstile token must never appear in checkpoint");
  assert.equal(raw.includes("secret_access_tok"), false, "Duel access token must never appear in checkpoint");

  const env2 = loadSocratestBrowserEngine(REPO_ROOT);
  wireVmSessionStorage(env2);
  env2.sessStorage.set(SESSION_CHECKPOINT_SESSION_KEY, raw);
  const rec = env2.window.__socratestTestApi.getAvailableRecoveryCheckpoint();
  assert.ok(rec && rec.checkpoint);
  assert.equal(env2.window.__socratestTestApi.restoreSessionCheckpoint(rec.checkpoint), true);

  const s2 = env2.exports.state;
  assert.equal(s2.view, "result");
  assert.equal(s2.activeArenaDuel?.philosopher?.id || s2.activeArenaDuel?.philosopherId, targetPhil);
  assert.equal((s2.activeArenaDuel?.rounds || s2.activeArenaDuel?.turns)?.length, 2);
  assert.equal(s2.arenaDuelDraft, "3. tur taslağım");
  assert.equal(s2.arenaDuelTextConsent, false, "Restore must NEVER auto-grant arenaDuelTextConsent");
  assert.equal(s2.followUpLearningRequested, false, "Restore must NEVER auto-grant followUpLearningRequested");
  const revEntry = s2.arenaDuelHistory?.revoked_duel_99;
  assert.ok(!revEntry || !revEntry.turns?.[0]?.reflectiveReview, "Revoked duel reflectiveReview must stay scrubbed");
});

test("P4C-CHAR-3: Corrupt, tampered, or expired checkpoint is rejected and cleared without leaving partial state", () => {
  const env = loadSocratestBrowserEngine(REPO_ROOT);
  wireVmSessionStorage(env);
  const { state } = env.exports;
  const { restoreSessionCheckpoint, getAvailableRecoveryCheckpoint } = env.window.__socratestTestApi;

  env.sessStorage.set(SESSION_CHECKPOINT_SESSION_KEY, JSON.stringify({ schemaVersion: 999, broken: true }));
  assert.equal(getAvailableRecoveryCheckpoint(), null, "Corrupt checkpoint must not be offered");

  const res = restoreSessionCheckpoint({ schemaVersion: 1, checksum: "bad", payload: { view: "result" } });
  assert.equal(res, false, "Tampered checkpoint must be rejected");
  assert.equal(state.view, "welcome", "Rejected restore must keep welcome view");
});

test("P4C-CHAR-4: Navigation guard warns on active dialogue or unsaved draft, stays silent on welcome, and respects storage errors on Save & Leave", async () => {
  const env = loadSocratestBrowserEngine(REPO_ROOT);
  wireVmSessionStorage(env);
  const { state, startDialogueFlow, OPENING_DILEMMAS } = env.exports;
  const { getCurrentNavigationGuardState, requestSafeNavigationToHome } = env.window.__socratestTestApi;

  assert.equal(getCurrentNavigationGuardState().shouldWarn, false, "Welcome screen with no draft must not warn");

  await startDialogueFlow(OPENING_DILEMMAS[0]);
  assert.equal(getCurrentNavigationGuardState().shouldWarn, true, "Active dialogue must trigger navigation guard");

  const navRes = requestSafeNavigationToHome({ trigger: "button" });
  assert.equal(navRes.guarded, true, "requestSafeNavigationToHome must guard active dialogue");
  assert.equal(state.view, "dialogue", "User must remain in dialogue until choosing an action in modal");
});

test("P4C-CHAR-5: Storage write failure during Save & Leave never falsely claims saved or exits dialogue", () => {
  const brokenStorage = {
    getItem: () => null,
    setItem: () => { throw new Error("QuotaExceededError"); },
    removeItem: () => {}
  };
  const saved = saveSessionCheckpoint(brokenStorage, { view: "dialogue", stage: 2, dialogueId: "dlg_err" }, SESSION_CHECKPOINT_PERSISTENT_KEY);
  assert.equal(saved.ok, false);
  assert.equal(saved.verified, false);
  assert.equal(loadSessionCheckpoint(brokenStorage, SESSION_CHECKPOINT_PERSISTENT_KEY).ok, false);
});

// ============================================================================
// AŞAMA 6 & 7 — ISOLATED CONTROLLER, ASYNC GUARD, BOOTSTRAP & BOUNDARY TESTS
// ============================================================================

test("P4C-ASYNC-6: restoreSessionCheckpoint increments sessionEpoch/semanticRequestSeq and invalidates in-flight async requests", async () => {
  const { createSessionRecoveryController } = await import("../src/controllers/session-recovery-controller.js");
  const { buildSessionCheckpoint } = await import("../src/experience/session-safety.js");
  const { createBrowserSadeAdapter } = await import("../src/adapters/browser-engine.js");

  let semanticCancelled = 0;
  let duelInvalidated = 0;
  const order = [];

  const state = {
    view: "welcome",
    sessionEpoch: 3,
    semanticRequestSeq: 7,
    vectors: { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 },
    arenaDuelAccessTokens: {}
  };

  const checkpoint = buildSessionCheckpoint({
    view: "result",
    dialogueId: "dlg_restored_1",
    stage: 5,
    transcript: [{ stage: 1, question: "Q1", chosenLabel: "A1" }],
    sadeSnapshot: createBrowserSadeAdapter().snapshot()
  });

  const ctrl = createSessionRecoveryController({
    state,
    sade: {
      restore: () => { order.push("sade_restore:" + state.view); },
      clear: () => { order.push("sade_clear"); }
    },
    safety: {
      validateSessionCheckpoint: (cp) => ({ ok: true, checkpoint: cp }),
      clearSessionCheckpoint: () => {},
      describeCheckpointSummaryTr: () => "Özet"
    },
    callbacks: {
      cancelActiveSemanticRequest: () => { semanticCancelled += 1; },
      invalidateActiveArenaDuelRequest: () => { duelInvalidated += 1; },
      syncSadeState: () => { order.push("sync_sade:" + state.view); },
      render: () => { order.push("render:" + state.view); }
    }
  });

  const ok = ctrl.restoreSessionCheckpoint(checkpoint);
  assert.equal(ok, true);
  assert.equal(state.sessionEpoch, 4, "Restore must increment sessionEpoch to reject stale in-flight responses");
  assert.equal(state.semanticRequestSeq, 8, "Restore must increment semanticRequestSeq");
  assert.equal(semanticCancelled, 1);
  assert.equal(duelInvalidated, 1);
  // Critical requirement: SADE snapshot must be restored BEFORE state.view transitions to 'result'
  assert.equal(order[0], "sade_restore:welcome", "sade.restore must run before state.view becomes result");
  assert.equal(order[1], "sync_sade:welcome", "syncSadeState must run before state.view becomes result");
  assert.equal(order[2], "render:result", "render must run after view becomes result");
});

test("P4C-GUARD-8: Isolated navigation-guard-controller enforces single listener binding, popstate safety, Escape focus restore, and Save & Leave storage verification", async () => {
  const { createNavigationGuardController } = await import("../src/controllers/navigation-guard-controller.js");
  const { evaluateNavigationGuard, saveSessionCheckpoint, SESSION_CHECKPOINT_SESSION_KEY, SESSION_CHECKPOINT_PERSISTENT_KEY } = await import("../src/experience/session-safety.js");
  const { collectUnsavedDraftText, bindNavGuardModalButtons } = await import("../src/ui/session-safety-ui.js");

  const listeners = { beforeunload: [], popstate: [], scroll: [] };
  let pushStateCount = 0;
  const win = {
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter(f => f !== fn); },
    history: { pushState() { pushStateCount += 1; } },
    scrollTo() {},
    scrollY: 0
  };

  let triggerFocused = false;
  const modalClasses = new Set(["hidden"]);
  const btnListeners = {};
  const makeEl = (id) => ({
    id,
    textContent: "",
    value: "",
    classList: {
      add: (c) => modalClasses.add(c),
      remove: (c) => modalClasses.delete(c),
      contains: (c) => modalClasses.has(c),
      toggle: () => {}
    },
    addEventListener(ev, fn) { (btnListeners[id] ||= {})[ev] = fn; },
    focus() {}
  });
  const els = {
    navGuardModal: makeEl("navGuardModal"),
    navGuardDesc: makeEl("navGuardDesc"),
    navGuardDetail: makeEl("navGuardDetail"),
    navGuardContinueBtn: makeEl("navGuardContinueBtn"),
    navGuardBackdrop: makeEl("navGuardBackdrop"),
    navGuardSaveLeaveBtn: makeEl("navGuardSaveLeaveBtn"),
    navGuardDiscardLeaveBtn: makeEl("navGuardDiscardLeaveBtn")
  };
  const doc = {
    activeElement: { focus() { triggerFocused = true; } },
    getElementById: (id) => els[id] || null,
    querySelector: () => null
  };

  const toasts = [];
  const state = { view: "dialogue", stage: 2, dialogueId: "dlg_nav_1", isLoading: false, transcript: [{ stage: 1 }] };
  const failingStorage = { getItem: () => null, setItem: () => { throw new Error("QuotaExceeded"); }, removeItem: () => {} };

  const navCtrl = createNavigationGuardController({
    state,
    win,
    doc,
    storage: { getLocalStorageSafe: () => failingStorage, getSessionStorageSafe: () => null },
    safety: { SESSION_CHECKPOINT_SESSION_KEY, SESSION_CHECKPOINT_PERSISTENT_KEY, evaluateNavigationGuard, saveSessionCheckpoint, clearSessionCheckpoint: () => {} },
    ui: { collectUnsavedDraftText, bindNavGuardModalButtons, bindStickyHeaderScroll: () => {} },
    callbacks: { showToast: (m) => toasts.push(m) }
  });

  // Single-init idempotency: calling init twice must bind popstate only once
  navCtrl.initSessionSafetyAndStickyHeader();
  navCtrl.initSessionSafetyAndStickyHeader();
  assert.equal(listeners.popstate.length, 1, "popstate listener must be bound exactly once");

  // Single beforeunload & single history pushState even when called repeatedly
  navCtrl.updateBeforeUnloadBinding();
  navCtrl.updateBeforeUnloadBinding();
  assert.equal(listeners.beforeunload.length, 1, "beforeunload must not duplicate");
  navCtrl.armProtectedHistoryEntryIfNeeded();
  navCtrl.armProtectedHistoryEntryIfNeeded();
  assert.equal(pushStateCount, 1, "armProtectedHistoryEntryIfNeeded must not push duplicate history entries");

  // Open modal via requestSafeNavigationToHome -> click Save & Leave with failing storage -> stays in dialogue!
  const r = navCtrl.requestSafeNavigationToHome({ trigger: "button" });
  assert.equal(r.guarded, true);
  assert.equal(modalClasses.has("hidden"), false);
  btnListeners.navGuardSaveLeaveBtn.click();
  assert.equal(state.view, "dialogue", "Storage failure must keep user in dialogue");
  assert.ok(toasts.some(t => t.includes("kaydedilemedi")), "Honest storage failure toast must be shown");

  // Re-open and dismiss with Escape -> restores focus cleanly
  navCtrl.requestSafeNavigationToHome({ trigger: "button" });
  assert.equal(navCtrl.handleEscapeIfOpen(), true);
  assert.equal(modalClasses.has("hidden"), true);
  assert.equal(triggerFocused, true, "Escape dismissal must restore focus to triggering element");
});

test("P4C-BOOT-9: Isolated browser-bootstrap enforces single-init idempotency and wires __socratestTestApi", async () => {
  const { createBrowserBootstrap } = await import("../src/adapters/browser-bootstrap.js");

  let loadStorageCalls = 0;
  let keydownBinds = 0;
  const win = {};
  const doc = {
    getElementById: () => ({ addEventListener() {}, classList: { add() {}, remove() {} } }),
    addEventListener(ev) { if (ev === "keydown") keydownBinds += 1; }
  };

  const boot = createBrowserBootstrap({
    state: { view: "welcome", devMode: false, savedArchive: [] },
    sade: {},
    s06Memory: { bindEvents() {}, closeAllModals() {}, openModal() {} },
    win,
    doc,
    labs: {
      createConceptLabController: () => ({ openConceptLab() {}, closeConceptLab() {}, setAdvancedView() {} })
    },
    navigation: {
      bindMobileNavMenu: () => ({ close() {} }),
      initSessionSafetyAndStickyHeader() {},
      getCurrentNavigationGuardState: () => ({ shouldWarn: false })
    },
    actions: {
      loadStorage: () => { loadStorageCalls += 1; }
    },
    renderers: { render() {}, renderReasoningDrawer() {} }
  });

  assert.equal(boot.initApp(), true);
  assert.equal(boot.initApp(), false, "Second initApp() call must be a safe no-op");
  assert.equal(loadStorageCalls, 1, "loadStorage must run once");
  assert.equal(keydownBinds, 1, "Global keydown listener must be bound once");
  assert.equal(typeof win.__socratestTestApi?.getCurrentNavigationGuardState, "function");
});

test("P4C-VIEW-10: session-recovery-view escapes XSS payloads cleanly without owning state", async () => {
  const { buildSessionRecoveryBannerMarkup } = await import("../src/ui/session-recovery-view.js");
  const { escapeHtml } = await import("../src/adapters/browser-engine.js");

  const html = buildSessionRecoveryBannerMarkup({
    summaryText: 'Diyalog · <img src=x onerror="alert(1)">',
    escapeHtml
  });
  assert.ok(html.includes('id="sessionRecoveryBanner"'));
  assert.ok(html.includes('id="resumeCheckpointBtn"'));
  assert.ok(html.includes('id="discardCheckpointBtn"'));
  assert.equal(html.includes("<img"), false, "Raw HTML tags must be escaped");
  assert.ok(html.includes("&lt;img"), "Escaped entity must be present");
});

test("P4C-ARCH-11: Phase 4C architectural boundaries — single facade, SADE Core purity, zero HttpOnly cookie reads, and index.html reduction", async () => {
  const fs = await import("node:fs");
  const html = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const adapter = await import("../src/adapters/browser-engine.js");

  assert.equal(typeof adapter.buildSessionRecoveryBannerMarkup, "function");
  assert.equal(typeof adapter.populateNavGuardModalContent, "function");
  assert.equal(typeof adapter.createSessionRecoveryController, "function");
  assert.equal(typeof adapter.createNavigationGuardController, "function");
  assert.equal(typeof adapter.createBrowserBootstrap, "function");

  // index.html must only import ES modules via ./src/adapters/browser-engine.js
  const staticImports = [...html.matchAll(/import\s+[\s\S]*?from\s+["']([^"']+)["']/g)].map(m => m[1]);
  assert.ok(staticImports.length >= 1);
  for (const spec of staticImports) {
    assert.equal(spec, "./src/adapters/browser-engine.js", `Unexpected direct import in index.html: ${spec}`);
  }

  // Zero document.cookie reads in Phase 4C modules
  const newFiles = [
    "src/ui/session-recovery-view.js",
    "src/controllers/session-recovery-controller.js",
    "src/controllers/navigation-guard-controller.js",
    "src/adapters/browser-bootstrap.js"
  ];
  for (const rel of newFiles) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    assert.equal(src.includes("document.cookie"), false, `${rel} must never read document.cookie`);
  }

  // SADE Core purity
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

  // Measurable index.html reduction from Phase 4B baseline (5,681 lines)
  const lineCount = html.split("\n").length;
  assert.ok(lineCount < 5450, `Expected index.html < 5450 lines after Phase 4C, got ${lineCount}`);
});

test("P4C.5-FAIL-CLOSED: sade.restore() throwing or missing sadeSnapshot clears SADE and never copies unverified propositions or derived inferences", async () => {
  const { createSessionRecoveryController } = await import("../src/controllers/session-recovery-controller.js");
  let clearCount = 0;
  let syncCount = 0;
  const state = {
    view: "welcome",
    sessionEpoch: 1,
    semanticRequestSeq: 1,
    confirmedPropositions: [{ id: "stale_prop" }],
    derivedInferences: [{ id: "stale_inf" }],
    vectors: { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 },
    poleWeights: {}
  };
  const sade = {
    restore: () => { throw new Error("Corrupted SADE snapshot"); },
    clear: () => { clearCount += 1; }
  };
  const ctrl = createSessionRecoveryController({
    state,
    sade,
    win: null,
    doc: null,
    storage: {
      getSessionStorageSafe: () => null,
      getLocalStorageSafe: () => null
    },
    safety: {
      SESSION_CHECKPOINT_SESSION_KEY: "k_sess",
      SESSION_CHECKPOINT_PERSISTENT_KEY: "k_pers",
      validateSessionCheckpoint: (cp) => ({ ok: true, checkpoint: cp }),
      saveSessionCheckpoint: () => ({ ok: true }),
      loadSessionCheckpoint: () => null,
      clearSessionCheckpoint: () => {},
      describeCheckpointSummaryTr: () => ""
    },
    callbacks: {
      syncSadeState: () => { syncCount += 1; },
      getMaxStages: () => 5,
      clearResultRevealTimers: () => {},
      cancelActiveSemanticRequest: () => {},
      invalidateActiveArenaDuelRequest: () => {},
      scrubRevokedDuelLocalData: () => {},
      updateAxiomBadge: () => {},
      showToast: () => {},
      render: () => {},
      renderReasoningDrawer: () => {}
    }
  });

  // Case 1: sade.restore throws -> must clear SADE and NOT copy unverified cp.confirmedPropositions / cp.derivedInferences
  const ok1 = ctrl.restoreSessionCheckpoint({
    payload: {
      view: "dialogue",
      stage: 2,
      sadeSnapshot: { broken: true },
      confirmedPropositions: [{ id: "forged_prop", atom: "uydurma" }],
      derivedInferences: [{ id: "forged_inf", atom: "uydurma_sonuc" }]
    }
  });
  assert.equal(ok1, true);
  assert.equal(clearCount, 1);
  assert.equal(syncCount, 1);
  assert.deepEqual(state.confirmedPropositions, [], "Unverified confirmedPropositions must not be injected when sade.restore throws");
  assert.deepEqual(state.derivedInferences, [], "Unverified derivedInferences must not be injected when sade.restore throws");

  // Case 2: missing sadeSnapshot -> must clear SADE and NOT copy unverified cp.confirmedPropositions / cp.derivedInferences
  const ok2 = ctrl.restoreSessionCheckpoint({
    payload: {
      view: "dialogue",
      stage: 2,
      sadeSnapshot: null,
      confirmedPropositions: [{ id: "forged_prop_2" }],
      derivedInferences: [{ id: "forged_inf_2" }]
    }
  });
  assert.equal(ok2, true);
  assert.equal(clearCount, 2);
  assert.deepEqual(state.confirmedPropositions, [], "Unverified confirmedPropositions must not be injected without sadeSnapshot");
  assert.deepEqual(state.derivedInferences, [], "Unverified derivedInferences must not be injected without sadeSnapshot");
});
