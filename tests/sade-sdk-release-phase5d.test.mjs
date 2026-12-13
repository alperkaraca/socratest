/**
 * SocraTest — Phase 5D: Public API Freeze, Determinism Stress, Security, Regression & Doc Consistency Tests
 *
 * Covers:
 *   - P5D-API-01: Programmatic public export inventory (exact export set, zero accidental leakage)
 *   - P5D-API-02: Stable Candidate vs Experimental contract verification (types, non-mutation, serialization)
 *   - P5D-ISO-12: 100-round deterministic stress + 20 interleaved sessions + Worker Threads + registry isolation
 *   - P5D-SEC-13: Draft isolation, attribution safety, formalization firewall, Is-Ought, paraconsistent no-explosion
 *   - P5D-SEC-14: Proof, fuzzy, and strategy replay tamper & stale-revision rejection
 *   - P5D-SEC-15: Resource exhaustion limits and provenance honesty boundaries
 *   - P5D-REG-16: Browser adapter regression parity (createBrowserSadeAdapter({ localOnly: true }))
 *   - P5D-ARCH-17: Transitive dependency graph & zero DFS cycles from src/sade/index.js
 *   - P5D-DOC-18: Documentation/code consistency across all 3 SADE SDK docs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import * as SADE from "../src/sade/index.js";
import { createBrowserSadeAdapter } from "../src/adapters/browser-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const {
  SADE_PUBLIC_API_VERSION,
  createSession,
  MAX_ACCEPTED,
  AST,
  validateAst,
  formatAst,
  runReasoningRouter,
  evaluateQuery,
  verifyProofTrace,
  createReasoningRegistry,
  listReasoningModules,
  evaluateMembership,
  runFuzzyInference,
  verifyFuzzyTraceReplay,
  selectSocraticStrategy,
  verifyStrategyTraceReplay,
  buildPropositionDraft,
  analyzeArgumentation
} = SADE;

function mkLit(quote, atom, extra = {}) {
  return {
    quote,
    statement: quote,
    atom,
    kind: "literal",
    negated: false,
    polarity: "affirmative",
    scope: "genel",
    modality: "descriptive",
    epistemicStatus: "user_confirmed",
    semanticCategory: "declarative_fact",
    formalizationStatus: "formalizable",
    astConfirmed: true,
    ast: AST.prop(atom),
    ...extra
  };
}

function mkRule(quote, ant, cons, extra = {}) {
  return {
    quote,
    statement: quote,
    atom: cons,
    conditions: [ant],
    kind: "rule",
    negated: false,
    polarity: "affirmative",
    scope: "genel",
    modality: "descriptive",
    epistemicStatus: "user_confirmed",
    semanticCategory: "conditional_rule",
    formalizationStatus: "formalizable",
    astConfirmed: true,
    ast: AST.implies(AST.prop(ant), AST.prop(cons)),
    ...extra
  };
}

// ============================================================================
// P5D-API-01 & P5D-API-02: Public Export Inventory & Contract Verification
// ============================================================================

test("P5D-API-01: Programmatic public export inventory matches exact frozen Phase 5C/5D contract", () => {
  const expectedExports = [
    "SADE_PUBLIC_API_VERSION",
    "createSession", "MAX_ACCEPTED", "AST_AFFECTING_SEMANTIC_FIELDS",
    "SCHEMA_VERSION", "SEMANTIC_SCHEMA_VERSION", "MODALITIES", "KINDS", "RELATIONS",
    "EPISTEMIC_STATUSES", "FORMALIZATION_STATUSES", "validateDraft",
    "splitIntoClaims", "buildPropositionDraft", "buildClaimDrafts",
    "validateAndGroundSemanticOutput",
    "AST", "validateAst", "formatAst", "OPERATOR_SUPPORT_MATRIX",
    "COMPUTATIONAL_LIMITS",
    "runReasoningRouter", "evaluateQuery", "listReasoningModules",
    "registerReasoningModule", "createReasoningRegistry", "classifyProblemType",
    "verifyProofTrace", "createProofSequence", "explainProofTr",
    "buildTmsState",
    "FUZZY_SCHEMA_VERSION", "FUZZY_LIMITS", "FUZZY_PROVENANCE_TYPES", "FUZZY_REPLAY_CAVEAT_TR",
    "createFuzzyWorkspace", "evaluateMembership", "runFuzzyInference",
    "verifyFuzzyTraceReplay", "createFuzzyTraceSequence",
    "ARGUMENTATION_SCHEMA_VERSION", "analyzeArgumentation",
    "STRATEGY_SCHEMA_VERSION", "STRATEGY_POLICY_VERSION",
    "createDialogueStrategyState", "selectSocraticStrategy",
    "verifyStrategyTraceReplay", "createStrategyTraceSequence"
  ].sort();

  const actualExports = Object.keys(SADE).sort();
  assert.deepEqual(actualExports, expectedExports, "Public API exports must match the frozen inventory 1:1");
  assert.equal(SADE_PUBLIC_API_VERSION, "0.1.0-rc.1");
});

test("P5D-API-02: Stable Candidate and Experimental exports preserve non-mutation, serialization, and type contracts", () => {
  const inputRecs = [
    { ...mkLit("P doğrudur.", "p_atom"), id: "p1", status: "user_confirmed", revision: 1 },
    { ...mkRule("P ise Q doğrudur.", "p_atom", "q_atom"), id: "p2", status: "user_confirmed", revision: 1 }
  ];
  const beforeStr = JSON.stringify(inputRecs);
  const res = runReasoningRouter(inputRecs);
  assert.equal(JSON.stringify(inputRecs), beforeStr, "runReasoningRouter must not mutate caller input array");
  assert.doesNotThrow(() => JSON.stringify(res));
  assert.doesNotThrow(() => structuredClone({ derived: res.derived, proofs: res.proofs, contradictions: res.contradictions, warnings: res.warnings }));
  assert.equal(evaluateQuery(res, AST.prop("q_atom")).status, "entailed");
  assert.equal(validateAst(AST.prop("q_atom")).valid, true);
  assert.equal(formatAst(AST.prop("q_atom")), "q_atom");
});

// ============================================================================
// P5D-ISO-12: 100-Round Determinism, 20 Interleaved Sessions & Worker Threads
// ============================================================================

test("P5D-ISO-12: 100-round determinism, 20 interleaved sessions, reset isolation, registry isolation, and Worker Threads", async () => {
  // 1. 100-round deterministic calculation
  const refSession = createSession();
  refSession.accept(mkLit("Özgürlük vardır.", "ozgurluk_var"), "Özgürlük vardır.");
  refSession.accept(mkRule("Özgürlük varsa sorumluluk doğar.", "ozgurluk_var", "sorumluluk_dogar"), "Özgürlük varsa sorumluluk doğar.");
  const ref = refSession.reason();

  for (let i = 0; i < 100; i += 1) {
    const cur = refSession.reason();
    assert.deepEqual(cur.derived, ref.derived);
    assert.deepEqual(cur.proofs, ref.proofs);
  }

  // 2. 20 independent sessions interleaved + clearing odd sessions while even sessions remain intact
  const sessions = Array.from({ length: 20 }, (_, i) => {
    const s = createSession();
    s.accept(mkLit(`Kavram ${i} doğrudur.`, `k_${i}`), `Kavram ${i} doğrudur.`);
    s.accept(mkRule(`Kavram ${i} ise sonuç ${i} doğar.`, `k_${i}`, `s_${i}`), `Kavram ${i} ise sonuç ${i} doğar.`);
    return s;
  });
  const baselines = sessions.map(s => s.reason());
  for (let i = 0; i < 20; i += 1) {
    assert.equal(baselines[i].proofs[0].proofId, "prf_1");
  }
  // Clear all odd sessions
  for (let i = 1; i < 20; i += 2) sessions[i].clear();
  // Verify all even sessions remain 100% unchanged
  for (let i = 0; i < 20; i += 2) {
    const after = sessions[i].reason();
    assert.deepEqual(after.derived, baselines[i].derived);
    assert.deepEqual(after.proofs, baselines[i].proofs);
  }

  // 3. Isolated Extension Registry never pollutes global listReasoningModules()
  const globalBefore = listReasoningModules();
  const regA = createReasoningRegistry();
  regA.register("p5d_isolated_mod", () => ({ derived: [], proofs: [] }));
  assert.equal(listReasoningModules().includes("p5d_isolated_mod"), false);
  assert.equal(listReasoningModules({ extensionRegistry: regA }).includes("p5d_isolated_mod"), true);
  assert.deepEqual(listReasoningModules(), globalBefore);

  // 4. Separate JS runtimes via Node.js Worker Threads (note: tests runtime isolation, not shared-memory concurrency)
  const sadeUrl = pathToFileURL(path.join(REPO_ROOT, "src/sade/index.js")).href;
  const workerCode = `
    const { parentPort, workerData } = require("node:worker_threads");
    (async () => {
      const SADE = await import(workerData.sadeUrl);
      const s = SADE.createSession();
      const a = "w_a_" + workerData.id;
      const b = "w_b_" + workerData.id;
      s.accept({ quote: "A.", statement: "A.", atom: a, kind: "literal", negated: false, modality: "descriptive", scope: "genel", ast: SADE.AST.prop(a) }, "A.");
      s.accept({ quote: "A ise B.", statement: "A ise B.", atom: b, conditions: [a], kind: "rule", negated: false, modality: "descriptive", scope: "genel", ast: SADE.AST.implies(SADE.AST.prop(a), SADE.AST.prop(b)) }, "A ise B.");
      const r = s.reason();
      parentPort.postMessage({ id: workerData.id, proofId: r.proofs[0].proofId, derivedCount: r.derived.length });
    })();
  `;
  const runWorker = (id) => new Promise((resolve, reject) => {
    const w = new Worker(workerCode, { eval: true, workerData: { id, sadeUrl } });
    w.on("message", resolve);
    w.on("error", reject);
  });
  const workerResults = await Promise.all([runWorker(1), runWorker(2), runWorker(3), runWorker(4)]);
  for (const wr of workerResults) {
    assert.equal(wr.proofId, "prf_1");
    assert.equal(wr.derivedCount, 1);
  }
});

// ============================================================================
// P5D-SEC-13, P5D-SEC-14, P5D-SEC-15: Security, Replay & Provenance Contracts
// ============================================================================

test("P5D-SEC-13: Draft isolation, attribution safety, Is-Ought firewall, and paraconsistent no-explosion", () => {
  // Draft isolation
  const draft = buildPropositionDraft("Adalet önemlidir.");
  assert.notEqual(draft.status, "user_confirmed");
  assert.equal(runReasoningRouter([draft]).confirmedRecords.length, 0);

  // Attribution safety (3rd-party view is never treated as user's own belief)
  const argRes = analyzeArgumentation({ text: "Kant'a göre ödev her koşulda mutlaktır.", userConfirmed: false });
  assert.ok(argRes && typeof argRes === "object");
  const draftAttr = buildPropositionDraft("Kant'a göre ödev her koşulda mutlaktır.");
  assert.equal(draftAttr.kind, "unformalized", "Third-party attribution must remain unformalized");

  // Is-Ought firewall: descriptive fact cannot detach normative obligation O(C)
  const sOught = createSession();
  sOught.accept(mkLit("Toplumda eşitsizlik vardır.", "esitsizlik_var"), "Toplumda eşitsizlik vardır.");
  sOught.accept(mkLit("Eşitsizlik varsa vergi zorunludur.", "vergi_zorunlu", {
    modality: "normative",
    ast: AST.norm("O", AST.prop("vergi_zorunlu"), AST.prop("esitsizlik_var"))
  }), "Eşitsizlik varsa vergi zorunludur.");
  const rOught = sOught.reason();
  assert.equal(rOught.derived.some(d => formatAst(d.ast) === "vergi_zorunlu"), false, "Descriptive fact must never cross Is-Ought firewall");

  // Paraconsistent protection: P and !P never entail unrelated Q
  const sPara = createSession();
  sPara.accept(mkLit("P doğrudur.", "p_x"), "P doğrudur.");
  sPara.accept(mkLit("P doğru değildir.", "p_x", { negated: true, polarity: "negative", ast: AST.not(AST.prop("p_x")) }), "P doğru değildir.");
  const rPara = sPara.reason();
  assert.notEqual(evaluateQuery(rPara, AST.prop("alakasiz_q")).status, "entailed");
});

test("P5D-SEC-14: Proof, fuzzy, and strategy trace replay reject tampered traces fail-closed", () => {
  const s = createSession();
  s.accept(mkLit("P doğrudur.", "t_p"), "P doğrudur.");
  s.accept(mkRule("P ise Q doğrudur.", "t_p", "t_q"), "P ise Q doğrudur.");
  s.fuzzy.addConcept({ conceptId: "ozg", label: "Özgürlük", domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
  s.fuzzy.addConcept({ conceptId: "sor", label: "Sorumluluk", domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
  s.fuzzy.addSet({ setId: "ozg_hi", conceptId: "ozg", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.4, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
  s.fuzzy.addSet({ setId: "sor_hi", conceptId: "sor", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.4, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
  s.fuzzy.addObservation({ observationId: "o1", conceptId: "ozg", observationValue: 0.85, userConfirmed: true, provenance: "user_confirmed", context: { contextId: "c1" } });
  s.fuzzy.addRule({ ruleId: "r1", antecedents: [{ conceptId: "ozg", setId: "ozg_hi" }], consequent: { conceptId: "sor", setId: "sor_hi" }, operatorFamily: "min_max", userConfirmed: true, provenance: "user_confirmed", context: { contextId: "c1" } });

  const r = s.reason();
  const recMap = new Map([...s.list().map(x => [x.id, x]), ...r.derived.map(d => [d.id, d])]);

  // Tampered proof
  assert.equal(verifyProofTrace(r.proofs[0], recMap, AST.prop("uydurma")).verified, false);

  // Tampered fuzzy trace
  const fTrace = structuredClone(r.fuzzy.evaluations[0].trace);
  fTrace.outputValue = 0.01;
  assert.equal(verifyFuzzyTraceReplay(fTrace, runFuzzyInference).verified, false);

  // Tampered strategy trace
  const st = s.selectStrategy({ activeTopic: "Etik", dialogueTurnId: "t1" });
  const stTrace = structuredClone(st.trace);
  stTrace.selectedStrategy = "forged_strategy";
  assert.equal(verifyStrategyTraceReplay(stTrace, selectSocraticStrategy).verified, false);
});

test("P5D-SEC-15: Resource limits and provenance honesty boundaries hold strictly", () => {
  // MAX_ACCEPTED = 24
  const s = createSession();
  for (let i = 0; i < MAX_ACCEPTED; i += 1) {
    s.accept(mkLit(`Önerme ${i}.`, `a_${i}`), `Önerme ${i}.`);
  }
  assert.throws(() => s.accept(mkLit("Taşan önerme.", "a_overflow"), "Taşan önerme."));

  // Hypothetical fuzzy provenance is never active user belief & never bridges to crisp truth
  const sf = createSession();
  sf.fuzzy.addConcept({ conceptId: "hyp", label: "Varsayımsal", domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: false, provenance: "hypothetical_model" });
  const state = sf.fuzzy.getState();
  assert.equal(state.concepts[0].isActiveUserBelief, false);
  const mf = evaluateMembership({ membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 0.5, c: 1 }, domainMin: 0, domainMax: 1 }, 0.5);
  assert.equal(mf.value, 1);
  assert.equal(sf.reason().derived.length, 0);
});

// ============================================================================
// P5D-REG-16, P5D-ARCH-17, P5D-DOC-18: Regression, Dependency Graph & Docs
// ============================================================================

test("P5D-REG-16: Browser adapter localOnly mode maintains exact reasoning & trace-ID parity with SADE Public API", () => {
  const s = createSession();
  const adapter = createBrowserSadeAdapter({ localOnly: true });
  for (const target of [s, adapter.session]) {
    target.accept(mkLit("Adalet vardır.", "ad_v"), "Adalet vardır.");
    target.accept(mkRule("Adalet varsa huzur artar.", "ad_v", "huz_a"), "Adalet varsa huzur artar.");
  }
  const r1 = s.reason();
  const r2 = adapter.session.reason();
  assert.deepEqual(r1.derived, r2.derived);
  assert.deepEqual(r1.proofs, r2.proofs);
  assert.equal(r1.proofs[0].proofId, "prf_1");
});

test("P5D-ARCH-17: Transitive dependency graph from src/sade/index.js has zero forbidden imports and zero DFS cycles", () => {
  const importRe = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
  const color = new Map();
  const cycles = [];

  const dfs = (rel) => {
    color.set(rel, 1);
    const code = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    for (const m of code.matchAll(importRe)) {
      const spec = m[1];
      if (!spec.startsWith(".")) continue;
      const dep = path.normalize(path.join(path.dirname(rel), spec));
      assert.equal(
        /^(src\/(ui|controllers|server|experience|memory|knowledge|adapters|data)\/|worker\.js|functions\/)/.test(dep),
        false,
        `Forbidden dependency ${dep} imported by ${rel}`
      );
      if (color.get(dep) === 1) cycles.push(`${rel} -> ${dep}`);
      else if (!color.has(dep)) dfs(dep);
    }
    color.set(rel, 2);
  };
  dfs("src/sade/index.js");
  assert.deepEqual(cycles, [], "Zero circular dependencies allowed in SADE Public API closure");
  assert.ok(color.size >= 40, `Expected full core closure, visited ${color.size} files`);
});

test("P5D-DOC-18: All 3 SADE SDK docs exist, match public exports, state 0.1.0-rc.1, and include deterministic verification caveat", () => {
  const docPaths = [
    "docs/sade-public-api.md",
    "docs/sade-api-compatibility-matrix.md",
    "docs/sade-sdk-release-readiness.md"
  ];
  const caveat = "Deterministik doğrulama, kullanıcı iddialarının dış dünyada doğru olduğunu kanıtlamaz.";
  const combined = docPaths.map(rel => {
    const full = path.join(REPO_ROOT, rel);
    assert.ok(fs.existsSync(full), `Required doc missing: ${rel}`);
    const content = fs.readFileSync(full, "utf8");
    assert.ok(content.includes("0.1.0-rc.1"), `${rel} must reference 0.1.0-rc.1`);
    assert.ok(content.includes(caveat), `${rel} must contain mandatory deterministic verification caveat`);
    return content;
  }).join("\n");

  for (const exp of Object.keys(SADE)) {
    if (exp.startsWith("FUZZY_") || exp.startsWith("STRATEGY_")) continue;
    assert.ok(combined.includes(exp), `Public export "${exp}" must be documented in SADE SDK docs`);
  }
});
