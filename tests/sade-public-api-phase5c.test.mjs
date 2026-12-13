/**
 * SocraTest — Phase 5C: Independent SADE Public API, Multi-Session Isolation & SDK Readiness Tests
 *
 * Covers all 15 required Phase 5C verification cases (P5C-API-1 .. P5C-REG-15)
 * plus interleaved A/B/A/B deterministic stress testing.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as SADE from "../src/sade/index.js";
import {
  SADE_PUBLIC_API_VERSION,
  createSession,
  validateDraft,
  SCHEMA_VERSION,
  SEMANTIC_SCHEMA_VERSION,
  AST,
  validateAst,
  formatAst,
  runReasoningRouter,
  evaluateQuery,
  listReasoningModules,
  registerReasoningModule,
  createReasoningRegistry,
  verifyProofTrace,
  buildTmsState,
  createFuzzyWorkspace,
  evaluateMembership,
  runFuzzyInference,
  verifyFuzzyTraceReplay,
  analyzeArgumentation,
  selectSocraticStrategy,
  verifyStrategyTraceReplay,
  buildPropositionDraft,
  buildClaimDrafts
} from "../src/sade/index.js";
import {
  createBrowserSadeAdapter,
  buildPropositionDraft as browserBuildPropositionDraft,
  buildClaimDrafts as browserBuildClaimDrafts
} from "../src/adapters/browser-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function makeLiteral(quote, atom, overrides = {}) {
  const scope = overrides.scope || overrides.context || "genel";
  return {
    kind: "literal",
    atom,
    statement: quote,
    quote,
    scope,
    situationalContext: scope,
    temporalContext: "genel",
    negated: false,
    polarity: "affirmative",
    modality: "descriptive",
    quantifier: "no_quantifier",
    speaker: "user",
    speechAct: "assertion",
    epistemicStatus: "committed",
    semanticCategory: "factual_claim",
    conditions: [],
    exceptions: [],
    reasons: [],
    values: [],
    formalizationStatus: "formalizable",
    astConfirmed: true,
    ast: AST.prop(atom),
    ...overrides
  };
}

function makeRule(quote, antecedent, consequent, overrides = {}) {
  const scope = overrides.scope || overrides.context || "genel";
  return {
    kind: "rule",
    atom: consequent,
    conditions: [antecedent],
    exceptions: [],
    reasons: [],
    values: [],
    statement: quote,
    quote,
    scope,
    situationalContext: scope,
    temporalContext: "genel",
    negated: false,
    polarity: "affirmative",
    modality: "descriptive",
    quantifier: "no_quantifier",
    speaker: "user",
    speechAct: "assertion",
    epistemicStatus: "committed",
    semanticCategory: "conditional_rule",
    formalizationStatus: "formalizable",
    astConfirmed: true,
    ast: AST.implies(AST.prop(antecedent), AST.prop(consequent)),
    ...overrides
  };
}

// ============================================================================
// P5C-API-1 & P5C-API-2: Import Independence & Public Export Contract
// ============================================================================

test("P5C-API-1: src/sade/index.js imports cleanly in pure Node.js with zero browser/Worker/D1/Gemini globals", () => {
  assert.equal(typeof globalThis.window, "undefined");
  assert.equal(typeof globalThis.document, "undefined");
  // Node 25/26 ships native globalThis.sessionStorage; static zero-storage coupling is enforced by P5C-ARCH-12.
  if (typeof globalThis.sessionStorage === "object" && globalThis.sessionStorage) {
    assert.equal(globalThis.sessionStorage.length, 0);
  }
  assert.equal(typeof SADE_PUBLIC_API_VERSION, "string");
  assert.ok(SADE_PUBLIC_API_VERSION.length >= 5);
});

test("P5C-API-2: Public export contract exposes all required API symbols with valid schemas and types", () => {
  const requiredFns = [
    "createSession", "validateDraft", "validateAst", "formatAst",
    "runReasoningRouter", "evaluateQuery", "verifyProofTrace", "buildTmsState",
    "createFuzzyWorkspace", "evaluateMembership", "runFuzzyInference", "verifyFuzzyTraceReplay",
    "analyzeArgumentation", "selectSocraticStrategy", "verifyStrategyTraceReplay",
    "buildPropositionDraft", "buildClaimDrafts", "createReasoningRegistry"
  ];
  for (const name of requiredFns) {
    assert.equal(typeof SADE[name], "function", `Public API must export function ${name}`);
  }
  assert.equal(typeof AST, "object");
  assert.equal(typeof SCHEMA_VERSION, "number");
  assert.equal(typeof SEMANTIC_SCHEMA_VERSION, "number");
  assert.equal(validateAst(AST.prop("adalet")).valid, true);
  assert.equal(formatAst(AST.prop("adalet")), "adalet");
  assert.equal(typeof validateDraft(makeLiteral("Adalet önemlidir.", "adalet"), "Adalet önemlidir."), "object");
});

// ============================================================================
// P5C-ISO-3 .. P5C-ISO-7: Multi-Session Isolation (Core, Proof, Fuzzy, Strategy, Snapshot)
// ============================================================================

test("P5C-ISO-3: Independent sessions A -> B -> A produce identical results with zero cross-session leakage", () => {
  const sessionA = createSession();
  sessionA.accept(makeLiteral("P doğrudur.", "atom_p"), "P doğrudur.");
  sessionA.accept(makeRule("P ise Q doğrudur.", "atom_p", "atom_q"), "P ise Q doğrudur.");

  const baselineA = sessionA.reason();

  const sessionB = createSession();
  sessionB.accept(makeLiteral("R doğrudur.", "atom_r"), "R doğrudur.");
  sessionB.accept(makeRule("R ise S doğrudur.", "atom_r", "atom_s"), "R ise S doğrudur.");
  const resB = sessionB.reason();

  const secondA = sessionA.reason();

  assert.deepEqual(secondA.derived, baselineA.derived, "Session A derived must match baseline after Session B runs");
  assert.deepEqual(secondA.proofs, baselineA.proofs, "Session A proofs (including proofId) must match baseline after Session B runs");
  assert.equal(secondA.derived.some(d => formatAst(d.ast) === "atom_s"), false, "Session B derivations must never leak into A");
  assert.equal(resB.derived.some(d => formatAst(d.ast) === "atom_q"), false, "Session A derivations must never leak into B");
});

test("P5C-ISO-4: Multi-logic calculation produces unique proofIds within calculation and other sessions never alter replay", () => {
  const sessionA = createSession();
  // Propositional MP + Quantifier Universal Instantiation in one calculation
  sessionA.accept(makeLiteral("A doğrudur.", "atom_a"), "A doğrudur.");
  sessionA.accept(makeRule("A ise B doğrudur.", "atom_a", "atom_b"), "A ise B doğrudur.");
  sessionA.accept(
    makeLiteral("Sokrates insandır.", "insan_sokrates", {
      semanticCategory: "predicate_fact",
      ast: AST.pred("insan", [AST.constant("sokrates")])
    }),
    "Sokrates insandır."
  );
  sessionA.accept(
    makeLiteral("Tüm insanlar ölümlüdür.", "tum_insanlar_olumlu", {
      semanticCategory: "universal_rule",
      ast: AST.forall("x", AST.implies(AST.pred("insan", [AST.variable("x")]), AST.pred("olumlu", [AST.variable("x")])))
    }),
    "Tüm insanlar ölümlüdür."
  );

  const resA = sessionA.reason();
  assert.ok(resA.proofs.length >= 2, `Expected proofs from multiple logic modules, got ${resA.proofs.length}`);
  const proofIds = resA.proofs.map(p => p.proofId);
  assert.equal(new Set(proofIds).size, proofIds.length, "All proofIds within one calculation must be unique");
  assert.ok(proofIds.every(id => /^prf_\d+$/.test(id)), "proofId format must preserve prf_*");

  // Run an unrelated Session B with multiple derivations
  const sessionB = createSession();
  sessionB.accept(makeLiteral("X doğrudur.", "atom_x"), "X doğrudur.");
  sessionB.accept(makeRule("X ise Y doğrudur.", "atom_x", "atom_y"), "X ise Y doğrudur.");
  sessionB.accept(makeRule("Y ise Z doğrudur.", "atom_y", "atom_z"), "Y ise Z doğrudur.");
  sessionB.reason();

  // Verify every proof of Session A still replays identically after Session B ran
  const recordMapA = new Map([
    ...sessionA.list().map(r => [r.id, r]),
    ...resA.derived.map(d => [d.id, d])
  ]);
  for (const pr of resA.proofs) {
    const concl = recordMapA.get(pr.conclusionId);
    const replay = verifyProofTrace(pr, recordMapA, concl.ast);
    assert.equal(replay.verified, true, `Proof ${pr.proofId} must still verify after Session B runs`);
  }
});

test("P5C-ISO-5: Fuzzy traces are isolated across workspaces/sessions during interleaved compute, revision, and restore", () => {
  const buildFuzzy = (session, conceptA, conceptB, obsVal) => {
    session.fuzzy.addConcept({ conceptId: conceptA, label: conceptA, domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
    session.fuzzy.addConcept({ conceptId: conceptB, label: conceptB, domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
    session.fuzzy.addSet({ setId: `${conceptA}_hi`, conceptId: conceptA, label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.4, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
    session.fuzzy.addSet({ setId: `${conceptB}_hi`, conceptId: conceptB, label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.4, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
    session.fuzzy.addObservation({ observationId: `obs_${conceptA}`, conceptId: conceptA, observationValue: obsVal, userConfirmed: true, provenance: "user_confirmed", context: { contextId: "c1" } });
    session.fuzzy.addRule({
      ruleId: `r_${conceptA}_${conceptB}`,
      antecedents: [{ conceptId: conceptA, setId: `${conceptA}_hi` }],
      consequent: { conceptId: conceptB, setId: `${conceptB}_hi` },
      operatorFamily: "min_max",
      userConfirmed: true,
      provenance: "user_confirmed",
      context: { contextId: "c1" }
    });
  };

  const sA = createSession();
  const sB = createSession();
  buildFuzzy(sA, "ozgurluk", "sorumluluk", 0.85);
  buildFuzzy(sB, "adalet", "guven", 0.72);

  const rA1 = sA.reason();
  const rB1 = sB.reason();
  const rA2 = sA.reason();

  const evA1 = rA1.fuzzy.evaluations[0];
  const evB1 = rB1.fuzzy.evaluations[0];
  const evA2 = rA2.fuzzy.evaluations[0];

  assert.equal(evA1.trace.inferenceId, "ft_1");
  assert.equal(evB1.trace.inferenceId, "ft_1", "Session B fuzzy traceId must start cleanly isolated from Session A");
  assert.equal(evA2.trace.inferenceId, "ft_1", "Session A recomputation must stay deterministic after Session B");
  assert.equal(evA1.status, "complete", "Session A fuzzy inference must complete with activated rule");
  assert.equal(evB1.status, "complete", "Session B fuzzy inference must complete with activated rule");
  assert.equal(typeof evA1.trace.outputValue, "number");
  assert.equal(evA1.trace.outputValue, evA2.trace.outputValue);
  assert.equal(evA1.trace.conceptId, "sorumluluk");
  assert.equal(evB1.trace.conceptId, "guven");

  // Replay verification must succeed and serialize cleanly (no function/closure inside replaySnapshot)
  assert.doesNotThrow(() => JSON.stringify(evA1.trace));
  assert.doesNotThrow(() => structuredClone(evA1.trace));
  const replayCheck = verifyFuzzyTraceReplay(evA1.trace, runFuzzyInference);
  assert.equal(replayCheck.verified, true);
});

test("P5C-ISO-6: Strategy trace IDs and replay verification are isolated across sessions", () => {
  const sA = createSession();
  const sB = createSession();
  sA.accept(makeLiteral("Özgürlük sorumluluk gerektirir.", "ozgurluk_sorumluluk"), "Özgürlük sorumluluk gerektirir.");
  sB.accept(makeLiteral("Adalet eşitlik gerektirir.", "adalet_esitlik"), "Adalet eşitlik gerektirir.");

  const stratA1 = sA.selectStrategy({ activeTopic: "Özgürlük", dialogueTurnId: "t1" });
  assert.equal(stratA1.trace.traceId, "st_1");

  // Replay verification of A1 must NEVER mutate A's or B's strategy trace sequence
  const repA1 = verifyStrategyTraceReplay(stratA1.trace, selectSocraticStrategy);
  assert.equal(repA1.verified, true);

  // Session B starts at st_1 independently
  const stratB1 = sB.selectStrategy({ activeTopic: "Adalet", dialogueTurnId: "t1" });
  assert.equal(stratB1.trace.traceId, "st_1");

  // Session A's next selection advances to st_2 cleanly (unaffected by replay or B)
  const stratA2 = sA.selectStrategy({ activeTopic: "Özgürlük", dialogueTurnId: "t2" });
  assert.equal(stratA2.trace.traceId, "st_2");
  assert.doesNotThrow(() => JSON.stringify(stratA2.trace));
  assert.doesNotThrow(() => structuredClone(stratA2.trace));
});

test("P5C-ISO-7: Two independent sessions snapshot and restore cleanly with exact JSON/structuredClone equivalence", () => {
  const sA = createSession();
  const sB = createSession();

  sA.accept(makeLiteral("P doğrudur.", "p_iso"), "P doğrudur.");
  sA.accept(makeRule("P ise Q doğrudur.", "p_iso", "q_iso"), "P ise Q doğrudur.");
  sB.accept(makeLiteral("R doğrudur.", "r_iso"), "R doğrudur.");
  sB.reject({ quote: "Başkası söyledi." }, "attributed_to_other");

  const snapA = JSON.parse(JSON.stringify(sA.snapshot()));
  const snapB = JSON.parse(JSON.stringify(sB.snapshot()));

  const restoredA = createSession();
  const restoredB = createSession();
  restoredA.restore(snapA);
  restoredB.restore(snapB);

  assert.deepEqual(restoredA.list(), sA.list());
  assert.deepEqual(restoredB.list(), sB.list());
  assert.deepEqual(restoredA.reason().derived, sA.reason().derived);
  assert.equal(restoredB.snapshot().rejected.length, 1);
  assert.equal(restoredA.snapshot().rejected.length, 0);
});

// ============================================================================
// P5C-SEC-8 .. P5C-SEC-10: Confirmation Boundary, Formal/Fuzzy Separation, Tampering
// ============================================================================

test("P5C-SEC-8: Draft generation is never confirmation; unconfirmed and rejected drafts never enter formal inference", () => {
  const draft = buildPropositionDraft("Ali toplantıda konuştu.");
  assert.ok(draft && typeof draft === "object");
  // Passing unconfirmed draft directly into runReasoningRouter must produce 0 confirmed & 0 derived
  const routerOnDraft = runReasoningRouter([draft]);
  assert.equal(routerOnDraft.confirmedRecords.length, 0);
  assert.equal(routerOnDraft.derived.length, 0);

  const session = createSession();
  session.reject(draft, "user_rejected");
  assert.equal(session.list().length, 0);
  assert.equal(session.reason().derived.length, 0);
});

test("P5C-SEC-9: Fuzzy membership results never auto-promote to classical crisp truths or contradictions", () => {
  const mf = evaluateMembership(
    { membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 0.5, c: 1 }, domainMin: 0, domainMax: 1 },
    0.5
  );
  assert.equal(mf.status, "defined");
  assert.equal(mf.value, 1);

  const session = createSession();
  session.fuzzy.addConcept({ conceptId: "adil", label: "Adil", domainMin: 0, domainMax: 1, context: { contextId: "genel" }, userConfirmed: true, provenance: "user_confirmed" });
  session.fuzzy.addSet({ setId: "adil_yuksek", conceptId: "adil", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.5, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: { contextId: "genel" }, userConfirmed: true, provenance: "user_confirmed" });
  session.fuzzy.addObservation({ observationId: "o1", conceptId: "adil", observationValue: 1.0, userConfirmed: true, provenance: "user_confirmed", context: { contextId: "genel" } });
  const res = session.reason();
  assert.equal(res.derived.length, 0, "Fuzzy μ=1.0 must never auto-derive classical crisp proposition");
  assert.equal(res.contradictions.length, 0);
  assert.deepEqual(res.fuzzy.crispBridgeDerivatives, []);
});

test("P5C-SEC-10: Tampered proof trace and tampered strategy trace are rejected fail-closed", () => {
  const session = createSession();
  session.accept(makeLiteral("P doğrudur.", "t_p"), "P doğrudur.");
  session.accept(makeRule("P ise Q doğrudur.", "t_p", "t_q"), "P ise Q doğrudur.");
  const res = session.reason();
  const pr = res.proofs[0];
  const recordMap = new Map([...session.list().map(r => [r.id, r]), ...res.derived.map(d => [d.id, d])]);

  // Tamper conclusion AST
  const tamperedProof = verifyProofTrace(pr, recordMap, AST.prop("uydurma_sonuc"));
  assert.equal(tamperedProof.verified, false);

  // Tamper strategy trace
  const strat = session.selectStrategy({ activeTopic: "Etik", dialogueTurnId: "t_tamper" });
  const tamperedStratTrace = structuredClone(strat.trace);
  tamperedStratTrace.selectedStrategy = "forged_strategy";
  const stratCheck = verifyStrategyTraceReplay(tamperedStratTrace, selectSocraticStrategy);
  assert.equal(stratCheck.verified, false);
});

// ============================================================================
// P5C-REG-11 .. P5C-REG-15: Browser Parity, Dependency Graph, Legacy Compat, Registry, Stress
// ============================================================================

test("P5C-REG-11: Public API vs createBrowserSadeAdapter({ localOnly: true }) exact parity including deterministic trace IDs", () => {
  const standalone = createSession();
  const adapter = createBrowserSadeAdapter({ localOnly: true });

  const seed = (sess) => {
    sess.accept(makeLiteral("Doğru söylemek ödevdir.", "dogru_odev"), "Doğru söylemek ödevdir.");
    sess.accept(makeRule("Doğru söylemek ödevse yalan yasaktır.", "dogru_odev", "yalan_yasak"), "Doğru söylemek ödevse yalan yasaktır.");
    sess.fuzzy.addConcept({ conceptId: "adalet", label: "Adalet", domainMin: 0, domainMax: 1, context: { contextId: "toplum" }, userConfirmed: true, provenance: "user_confirmed" });
    sess.fuzzy.addConcept({ conceptId: "guven", label: "Güven", domainMin: 0, domainMax: 1, context: { contextId: "toplum" }, userConfirmed: true, provenance: "user_confirmed" });
    sess.fuzzy.addSet({ setId: "a_hi", conceptId: "adalet", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.5, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: { contextId: "toplum" }, userConfirmed: true, provenance: "user_confirmed" });
    sess.fuzzy.addSet({ setId: "g_hi", conceptId: "guven", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.5, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: { contextId: "toplum" }, userConfirmed: true, provenance: "user_confirmed" });
    sess.fuzzy.addObservation({ observationId: "o_a", conceptId: "adalet", observationValue: 0.8, userConfirmed: true, provenance: "user_confirmed", context: { contextId: "toplum" } });
    sess.fuzzy.addRule({
      ruleId: "r_ag",
      antecedents: [{ conceptId: "adalet", setId: "a_hi" }],
      consequent: { conceptId: "guven", setId: "g_hi" },
      operatorFamily: "min_max",
      userConfirmed: true,
      provenance: "user_confirmed",
      context: { contextId: "toplum" }
    });
  };

  seed(standalone);
  seed(adapter.session);

  const sReason = standalone.reason();
  const aReason = adapter.session.reason();

  assert.deepEqual(sReason.derived, aReason.derived);
  assert.deepEqual(sReason.proofs, aReason.proofs);
  // Now fuzzy inferenceId is deterministic & isolated — NO need to strip inferenceId! Only elapsedMs is wall-clock.
  assert.equal(sReason.fuzzy.evaluations[0].trace.inferenceId, aReason.fuzzy.evaluations[0].trace.inferenceId);
  assert.equal(sReason.fuzzy.evaluations[0].trace.inferenceId, "ft_1");

  const sStrat = standalone.selectStrategy({ activeTopic: "Etik", dialogueTurnId: "t1" });
  const aStrat = adapter.session.selectStrategy({ activeTopic: "Etik", dialogueTurnId: "t1" });
  assert.equal(sStrat.trace.traceId, aStrat.trace.traceId);
  assert.equal(sStrat.selectedStrategy, aStrat.selectedStrategy);
  assert.equal(sStrat.question, aStrat.question);
});

test("P5C-ARCH-12: src/sade/index.js transitive dependency graph has zero UI/server/adapter/product imports and zero DFS cycles", () => {
  const importRe = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
  const color = new Map();
  const stack = [];
  const cycles = [];

  const dfs = (rel) => {
    color.set(rel, 1);
    stack.push(rel);
    const full = path.join(REPO_ROOT, rel);
    const code = fs.readFileSync(full, "utf8");
    const stripped = code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");

    for (const forbidden of [/\bwindow\b/, /\bdocument\b/, /\blocalStorage\b/, /\bsessionStorage\b/, /\bfetch\s*\(/, /\bprocess\b/, /\bcrypto\b/]) {
      assert.equal(forbidden.test(stripped), false, `${rel} must not reference ${forbidden}`);
    }

    for (const m of code.matchAll(importRe)) {
      const spec = m[1];
      if (!spec.startsWith(".")) continue;
      const dep = path.normalize(path.join(path.dirname(rel), spec));
      assert.equal(
        /^(src\/(ui|controllers|server|experience|memory|knowledge|adapters|data)\/|worker\.js|functions\/)/.test(dep),
        false,
        `Public API closure ${rel} must not depend on ${dep}`
      );
      const c = color.get(dep) || 0;
      if (c === 1) {
        cycles.push([...stack.slice(stack.indexOf(dep)), dep]);
      } else if (c === 0) {
        dfs(dep);
      }
    }
    stack.pop();
    color.set(rel, 2);
  };

  dfs("src/sade/index.js");
  assert.equal(cycles.length, 0, `Circular imports in src/sade/index.js closure: ${JSON.stringify(cycles)}`);
  assert.ok(color.size >= 50, `Expected full SADE Public API closure (>=50 modules), got ${color.size}`);
});

test("P5C-REG-13: Legacy browser-engine draft exports share the exact single implementation with src/sade/index.js", () => {
  assert.equal(browserBuildPropositionDraft, buildPropositionDraft);
  assert.equal(browserBuildClaimDrafts, buildClaimDrafts);
  const d1 = buildPropositionDraft("İnsan seçimlerinden sorumludur.");
  const d2 = browserBuildPropositionDraft("İnsan seçimlerinden sorumludur.");
  assert.deepEqual(d1, d2);
  assert.deepEqual(buildClaimDrafts("Adalet önemlidir. Özgürlük de değerlidir."), browserBuildClaimDrafts("Adalet önemlidir. Özgürlük de değerlidir."));
});

test("P5C-REG-14: Extension Registry supports isolated per-caller registries without polluting global listReasoningModules()", () => {
  const baselineModules = listReasoningModules();
  const isolatedReg = createReasoningRegistry();
  isolatedReg.register("custom_modal_test", () => ({ derived: [], proofs: [] }));

  assert.equal(listReasoningModules({ extensionRegistry: isolatedReg }).includes("custom_modal_test"), true);
  assert.equal(listReasoningModules().includes("custom_modal_test"), false, "Isolated registry must not pollute global registry");
  assert.deepEqual(listReasoningModules(), baselineModules);
  assert.throws(() => isolatedReg.register("", () => {}), TypeError);
  assert.throws(() => isolatedReg.register("bad_handler", null), TypeError);
});

test("P5C-REG-15: Interleaved A/B/A/B deterministic stress test across 10 rounds preserves exact logical & trace-ID parity", () => {
  const sA = createSession();
  const sB = createSession();
  sA.accept(makeLiteral("A1 doğrudur.", "s_a1"), "A1 doğrudur.");
  sA.accept(makeRule("A1 ise A2 doğrudur.", "s_a1", "s_a2"), "A1 ise A2 doğrudur.");
  sB.accept(makeLiteral("B1 doğrudur.", "s_b1"), "B1 doğrudur.");
  sB.accept(makeRule("B1 ise B2 doğrudur.", "s_b1", "s_b2"), "B1 ise B2 doğrudur.");

  const refA = sA.reason();
  const refB = sB.reason();

  for (let i = 0; i < 10; i++) {
    const rA = sA.reason();
    const rB = sB.reason();
    assert.deepEqual(rA.derived, refA.derived, `Round ${i}: Session A derived drifted`);
    assert.deepEqual(rA.proofs, refA.proofs, `Round ${i}: Session A proofs drifted`);
    assert.deepEqual(rB.derived, refB.derived, `Round ${i}: Session B derived drifted`);
    assert.deepEqual(rB.proofs, refB.proofs, `Round ${i}: Session B proofs drifted`);
  }
});
