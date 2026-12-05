import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createSession } from "../src/core/session.js";
import { SEMANTIC_SCHEMA, NEGATION_SCOPES, enforceFormalizationBoundary } from "../src/core/model.js";
import { validateAndGroundSemanticOutput } from "../src/semantic/validation-pipeline.js";
import { LocalSemanticProvider } from "../src/semantic/local-semantic-provider.js";
import { SEMANTIC_SYSTEM_INSTRUCTION } from "../functions/api/semantic-extract.js";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import { evaluateSplitWithCache, matchClaimsToGold } from "../evaluation/run-semantic-eval.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

test("S02.1-01 & 02. Revizyonda tüm Canonical Semantic Model v2 alanları ve orijinal sourceSpan korunur", () => {
  const session = createSession();
  const fullSource = "Önce bağlamı kuralım. Ali dün toplantıda gerçeği söyledi. Sonra devam edelim.";
  const quote = "Ali dün toplantıda gerçeği söyledi.";
  const expectedStart = fullSource.indexOf(quote);
  assert.ok(expectedStart > 0);

  const rec = session.accept({
    quote,
    statement: quote,
    subject: "ali",
    predicate: "söyle",
    object: "gerçek",
    arguments: ["toplantı"],
    concept: "dürüstlük",
    modality: "descriptive",
    semanticCategory: "descriptive_assertion",
    polarity: "affirmative",
    negationScope: "none",
    quantifier: "unspecified",
    temporalContext: "dün",
    situationalContext: "toplantı",
    scope: "dün · toplantı",
    speaker: "user",
    attribution: "",
    epistemicStatus: "certain",
    speechAct: "assertion",
    kind: "literal",
    atom: "ali_gercegi_soyle",
    negated: false,
    conditions: [],
    exceptions: [],
    reasons: ["şeffaflık"],
    values: ["dürüstlük"],
    relationCandidates: [{ targetId: "p0", relation: "supports" }]
  }, fullSource, "gemini");

  assert.equal(rec.sourceSpan.start, expectedStart);
  assert.equal(rec.sourceSpan.end, expectedStart + quote.length);

  // Revise only scope — every other semantic field and original sourceSpan MUST be preserved
  const revised = session.revise(rec.id, { scope: "toplantı" });
  assert.equal(revised.revision, 2);
  assert.equal(revised.scope, "toplantı");
  assert.equal(revised.subject, "ali");
  assert.equal(revised.predicate, "söyle");
  assert.equal(revised.object, "gerçek");
  assert.deepEqual(revised.arguments, ["toplantı"]);
  assert.equal(revised.temporalContext, "dün");
  assert.equal(revised.situationalContext, "toplantı");
  assert.equal(revised.speaker, "user");
  assert.equal(revised.epistemicStatus, "certain");
  assert.equal(revised.speechAct, "assertion");
  assert.equal(revised.semanticCategory, "descriptive_assertion");
  assert.equal(revised.relationCandidates.length, 1);
  assert.equal(revised.sourceSpan.start, expectedStart);
  assert.equal(revised.sourceSpan.end, expectedStart + quote.length);
});

test("S02.1-03. Revizyonda kip ve olumsuzluk değişikliği polarity, negationScope, semanticCategory ve grafı tutarlı günceller", () => {
  const session = createSession();
  const p1 = session.accept({
    quote: "Adalet evrenseldir.",
    statement: "Adalet evrenseldir.",
    subject: "adalet",
    predicate: "evrensel",
    modality: "descriptive",
    semanticCategory: "descriptive_assertion",
    polarity: "affirmative",
    negationScope: "none",
    scope: "genel",
    speaker: "user",
    epistemicStatus: "certain",
    speechAct: "assertion",
    kind: "literal",
    atom: "adalet_evrensel",
    negated: false,
    conditions: [],
    exceptions: [],
    reasons: [],
    values: []
  }, "Adalet evrenseldir.", "local");

  const p2 = session.accept({
    quote: "Adalet evrenseldir.",
    statement: "Adalet evrenseldir.",
    subject: "adalet",
    predicate: "evrensel",
    modality: "descriptive",
    semanticCategory: "descriptive_assertion",
    polarity: "affirmative",
    negationScope: "none",
    scope: "genel",
    speaker: "user",
    epistemicStatus: "certain",
    speechAct: "assertion",
    kind: "literal",
    atom: "adalet_evrensel",
    negated: false,
    conditions: [],
    exceptions: [],
    reasons: [],
    values: []
  }, "Adalet evrenseldir.", "local");

  // Initially no contradiction
  assert.equal(session.graph().edges.some(e => e.relation === "contradicts"), false);

  // Flip polarity via revise(negated: true) -> polarity/negationScope update AND graph detects contradiction
  const p2Rev = session.revise(p2.id, { negated: true });
  assert.equal(p2Rev.negated, true);
  assert.equal(p2Rev.polarity, "negative");
  assert.equal(p2Rev.negationScope, "predicate");
  assert.equal(session.graph().edges.some(e => e.relation === "contradicts"), true);

  // Change modality to normative -> semanticCategory & speechAct update AND contradiction becomes context_difference
  const p2Norm = session.revise(p2.id, { modality: "normative" });
  assert.equal(p2Norm.modality, "normative");
  assert.equal(p2Norm.semanticCategory, "normative_obligation");
  assert.equal(p2Norm.speechAct, "norm");
  assert.equal(session.graph().edges.some(e => e.relation === "contradicts"), false);
  assert.equal(session.graph().edges.some(e => e.relation === "context_difference"), true);
});

test("S02.1-04. Gizlilik tercihi istek öncesi erişilebilirdir; semantic_local ve full_local modlarında sıfır yetkisiz ağ isteği yapılır", async () => {
  const { exports: app, window } = loadSocratestBrowserEngine(repoRoot);
  // Simulate online HTTPS origin so backend would normally be reachable
  window.location.protocol = "https:";
  window.location.origin = "https://socratest.alperkaraca.workers.dev";
  await app.startDialogueFlow();

  // Privacy selector MUST appear in dialogue HTML BEFORE any draft or API request
  const dialogueHtml = app.renderDialogue();
  assert.match(dialogueHtml, /privacyModeSelect/);
  assert.match(dialogueHtml, /semantic_local/);
  assert.match(dialogueHtml, /full_local/);

  let semanticFetchCount = 0;
  app.sade.semanticProvider.fetchFn = async () => {
    semanticFetchCount += 1;
    return new Response("{}", { status: 200 });
  };

  // 1. semantic_local -> ZERO semantic API calls, dialogue backend still allowed
  app.setPrivacyMode("semantic_local");
  assert.equal(app.canReachBackend(), true);
  app.openOmegaDraftPreview("Adalet evrenseldir.", { forceRemote: true });
  await app.enrichOmegaDraftWithGemini("Adalet evrenseldir.", app.state.semanticRequestSeq, app.state.sessionEpoch);
  assert.equal(semanticFetchCount, 0);

  // 2. full_local -> ZERO network calls across semantic, dialogue, philosopher match, and arena
  app.setPrivacyMode("full_local");
  assert.equal(app.canReachBackend(), false);
  const nodeRes = await app.requestHybridNode(2, "etik", "Gizli düşüncem");
  assert.equal(nodeRes, null);
  await app.runPhilosopherArena();
  assert.ok(Array.isArray(app.state.arenaCritiques));
  assert.equal(semanticFetchCount, 0);
});

test("S02.1-05. Devam eden Gemini analizi yerel moda geçince iptal edilir ve gecikmiş yanıt kullanıcı düzenlemelerini ezmez", async () => {
  const { exports: app, window } = loadSocratestBrowserEngine(repoRoot);
  window.location.protocol = "https:";
  window.location.origin = "https://socratest.alperkaraca.workers.dev";
  await app.startDialogueFlow();

  // Case A: Switching to semantic_local mid-flight aborts & discards late Gemini response
  let abortedSignal = false;
  app.sade.semanticProvider.fetchFn = (_url, init) => new Promise((resolve) => {
    if (init?.signal) {
      init.signal.addEventListener("abort", () => { abortedSignal = true; });
    }
    setTimeout(() => {
      resolve(new Response(JSON.stringify({
        ok: true,
        source: "gemini",
        drafts: LocalSemanticProvider.extract("Adalet evrenseldir.").drafts
      }), { status: 200 }));
    }, 25);
  });

  app.openOmegaDraftPreview("Adalet evrenseldir.");
  const reqSeq = app.state.semanticRequestSeq;
  const epoch = app.state.sessionEpoch;
  const pA = app.enrichOmegaDraftWithGemini("Adalet evrenseldir.", reqSeq, epoch);
  await new Promise((r) => setTimeout(r, 5));
  app.setPrivacyMode("semantic_local");
  const rA = await pA;
  assert.equal(abortedSignal, true);
  assert.equal(rA.applied, false);
  assert.equal(app.state.pendingOmegaDraft.provider, "local");

  // Case B: User edits or unchecks a claim while Gemini is in flight -> late response MUST NOT overwrite user's draft
  app.setPrivacyMode("hybrid");
  app.sade.semanticProvider.fetchFn = () => new Promise((resolve) => {
    setTimeout(() => {
      resolve(new Response(JSON.stringify({
        ok: true,
        source: "gemini",
        drafts: [{
          ...LocalSemanticProvider.extract("Özgürlük değerlidir.").drafts[0],
          scope: "gemini_overwritten_scope"
        }]
      }), { status: 200 }));
    }, 20);
  });

  app.openOmegaDraftPreview("Özgürlük değerlidir.");
  const reqSeqB = app.state.semanticRequestSeq;
  const epochB = app.state.sessionEpoch;
  const pB = app.enrichOmegaDraftWithGemini("Özgürlük değerlidir.", reqSeqB, epochB);
  // User edits scope & marks userEdited
  app.state.pendingOmegaDraft.claims[0].scope = "baskı altında";
  app.state.pendingOmegaDraft.userEdited = true;
  const rB = await pB;
  assert.equal(rB.applied, false);
  assert.equal(app.state.pendingOmegaDraft.claims[0].scope, "baskı altında");
});

test("S02.1-06 & 07. Şema-prompt uyumu, belirsiz konuşmacı güvenliği ve tutarsız kanonik atom koruması", () => {
  // 1. Prompt synchronized with SEMANTIC_SCHEMA (no mismatched field/enum names)
  assert.ok(!SEMANTIC_SYSTEM_INSTRUCTION.includes("sourceSpan.text"));
  assert.ok(!SEMANTIC_SYSTEM_INSTRUCTION.includes("speaker='attributed'"));
  assert.ok(!SEMANTIC_SYSTEM_INSTRUCTION.includes("confidence"));
  assert.ok(!SEMANTIC_SYSTEM_INSTRUCTION.includes("formalizationStatus='unformalized'"));
  assert.ok(NEGATION_SCOPES.includes("ambiguous"));
  assert.ok(SEMANTIC_SCHEMA.properties.drafts.items.properties.negationScope.enum.includes("ambiguous"));

  // 2. Missing/invalid speaker or epistemicStatus from external Gemini output NEVER defaults to user/certain
  const unsafeExternal = validateAndGroundSemanticOutput({
    drafts: [{
      quote: "Adalet evrenseldir.",
      statement: "Adalet evrenseldir.",
      modality: "descriptive",
      kind: "literal",
      atom: "adalet_evrensel",
      negated: false,
      scope: "genel"
      // speaker, epistemicStatus, negationScope intentionally omitted!
    }]
  }, "Adalet evrenseldir.", "gemini");

  assert.equal(unsafeExternal.drafts.length, 1);
  assert.equal(unsafeExternal.drafts[0].speaker, "unspecified");
  assert.equal(unsafeExternal.drafts[0].epistemicStatus, "uncertain");
  assert.equal(unsafeExternal.drafts[0].kind, "unformalized");
  assert.equal(unsafeExternal.drafts[0].formalizationStatus, "unformalized_attributed");

  // 3. Valid quote alone does NOT validate an inconsistent canonical atom (wrong subject/predicate)
  const mismatchedAtom = validateAndGroundSemanticOutput({
    drafts: [{
      quote: "Ali sınava çalıştı.",
      statement: "Ali sınava çalıştı.",
      subject: "ali",
      predicate: "çalış",
      object: "sınav",
      modality: "descriptive",
      semanticCategory: "descriptive_assertion",
      polarity: "affirmative",
      negationScope: "none",
      quantifier: "unspecified",
      speaker: "user",
      attribution: "",
      epistemicStatus: "certain",
      speechAct: "assertion",
      kind: "literal",
      atom: "ahmet_uyudu",
      negated: false,
      scope: "genel"
    }]
  }, "Ali sınava çalıştı.", "gemini");

  assert.equal(mismatchedAtom.drafts.length, 1);
  assert.equal(mismatchedAtom.drafts[0].kind, "unformalized");
  assert.equal(mismatchedAtom.drafts[0].atom, "");
});

test("S02.1-08. Bilimsel benchmark izolasyonu: Gemini hatası asla Gemini Raw/Validated başarısı sayılmaz; fallback ve eval/dev ayrılır", () => {
  const ds = JSON.parse(fs.readFileSync(path.join(repoRoot, "datasets/tr-semantic-v1.json"), "utf8"));
  const sampleCases = ds.cases.filter(c => c.split === "eval").slice(0, 4);

  // Mock cache: 2 cases succeed with Gemini, 2 cases FAIL with provider error
  const mockCache = new Map();
  sampleCases.forEach((tc, idx) => {
    if (idx < 2) {
      mockCache.set(tc.id, tc.turns.map((t, ti) => {
        const g = tc.turns.length === 1 ? tc.goldDrafts : [tc.goldDrafts[ti] || tc.goldDrafts[0]];
        return { ok: true, rawDrafts: g, validatedDrafts: validateAndGroundSemanticOutput({ drafts: g }, t, "local").drafts };
      }));
    } else {
      mockCache.set(tc.id, tc.turns.map(() => ({ ok: false, failureCode: "gemini_503" })));
    }
  });

  const res = evaluateSplitWithCache(sampleCases, mockCache);
  // B_gemini_raw and C_gemini_validated MUST report 2 provider failures and ZERO fallback!
  assert.equal(res.B_gemini_raw.providerFailure.failedCases, 2);
  assert.equal(res.B_gemini_raw.evaluatedCases, 2);
  assert.equal(res.B_gemini_raw.hybridFallback.fallbackCases, 0);

  assert.equal(res.C_gemini_validated.providerFailure.failedCases, 2);
  assert.equal(res.C_gemini_validated.evaluatedCases, 2);
  assert.equal(res.C_gemini_validated.hybridFallback.fallbackCases, 0);

  // H_hybrid_fallback explicitly tracks the 2 fallback cases separately
  assert.equal(res.H_hybrid_fallback.providerFailure.failedCases, 0);
  assert.equal(res.H_hybrid_fallback.hybridFallback.fallbackCases, 2);
  assert.equal(res.H_hybrid_fallback.evaluatedCases, 4);

  // Real gold-matched claim precision/recall check (unrelated quote scores 0, not 1)
  const badMatch = matchClaimsToGold([{ quote: "Tamamen alakasız bir cümle." }], [{ quote: "Adalet evrenseldir." }]);
  assert.equal(badMatch.matched, 0);
});

test("S02.1-09. Cloudflare build gerilemesi giderildi: package.json wrangler devDependency içerir ve .assetsignore korunur", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  assert.ok(pkg.devDependencies && pkg.devDependencies.wrangler, "wrangler devDependencies içinde olmalıdır");
  assert.ok(pkg.scripts && pkg.scripts.deploy && pkg.scripts.deploy.includes("wrangler deploy"));
  assert.ok(pkg.scripts["eval:semantic:smoke"]);

  const assetsIgnore = fs.readFileSync(path.join(repoRoot, ".assetsignore"), "utf8");
  assert.match(assetsIgnore, /package\.json/);
  assert.match(assetsIgnore, /package-lock\.json/);
  assert.match(assetsIgnore, /node_modules\//);
  assert.match(assetsIgnore, /tests\//);
  assert.match(assetsIgnore, /datasets\//);
  assert.ok(!/^src\/?$/m.test(assetsIgnore));
});
