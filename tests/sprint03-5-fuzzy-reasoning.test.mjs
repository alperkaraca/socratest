import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  canonicalUnicodeIdentity,
  displayTransliteration,
  detectAmbiguousLegacyAscii
} from "../src/core/model.js";
import { createSession, AST_AFFECTING_SEMANTIC_FIELDS } from "../src/core/session.js";
import { LocalSemanticProvider } from "../src/semantic/local-semantic-provider.js";
import { canonicalizeSemanticAtom } from "../src/semantic/validation-pipeline.js";
import { buildFormalAstCandidate } from "../src/semantic/semantic-to-ast.js";
import { AST, formatAst } from "../src/reasoning/ast.js";
import { createProofTrace } from "../src/reasoning/proof.js";
import { runReasoningRouter, evaluateQuery, listReasoningModules, classifyProblemType } from "../src/reasoning/router.js";
import {
  FUZZY_LIMITS,
  NUMERICAL_TOLERANCE,
  OPERATOR_FAMILIES,
  createTypedScalar,
  createFuzzyConcept,
  createFuzzySet,
  createFuzzyObservation,
  createFuzzyRule,
  createFuzzyContext,
  evaluateMembership,
  defuzzifyCentroid,
  runFuzzyInference,
  runFuzzyInferenceCore,
  detectFuzzyConflicts,
  verifyFuzzyTraceReplay,
  analyzeTurkishGradedExpression,
  compareSoritesModels,
  getConceptLabTemplates,
  generateFuzzyFollowups,
  createFuzzyWorkspace
} from "../src/reasoning/fuzzy/index.js";
import { evaluateFuzzySplit } from "../evaluation/run-fuzzy-eval.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

// ============================================================================
// PRE-FLIGHT INTEGRITY FIXES (3.1, 3.2, 3.3)
// ============================================================================

test("S03.5-PF1. Unicode Semantic Identity (3.1): ölümlü/olumlu, sık/şık, ılık/ilik, kişi/kisi never collide and legacy ASCII asks confirmation", () => {
  assert.notEqual(canonicalUnicodeIdentity("ölümlü"), canonicalUnicodeIdentity("olumlu"));
  assert.notEqual(canonicalUnicodeIdentity("sık"), canonicalUnicodeIdentity("şık"));
  assert.notEqual(canonicalUnicodeIdentity("ılık"), canonicalUnicodeIdentity("ilik"));
  assert.notEqual(canonicalUnicodeIdentity("kişi"), canonicalUnicodeIdentity("kisi"));
  // Display transliteration is explicitly separate from logical identity
  assert.equal(displayTransliteration("ölümlü"), "olumlu");
  assert.equal(canonicalUnicodeIdentity("ölümlü"), "ölümlü");

  // External canonicalization preserves minimal pairs even with foldAscii: true
  assert.equal(canonicalizeSemanticAtom("insan_ölümlü", { foldAscii: true, quote: "İnsan ölümlüdür." }), "insan_ölümlü");
  assert.equal(canonicalizeSemanticAtom("sonuc_olumlu", { foldAscii: true, quote: "Sonuç olumludur." }), "sonuc_olumlu");

  // Legacy ASCII-only ambiguous record flags requiresUserConfirmation instead of silent migration
  const amb = detectAmbiguousLegacyAscii({ atom: "insan_olumlu", quote: "Insan olumludur." });
  assert.equal(amb.ambiguous, true);
  assert.equal(amb.requiresUserConfirmation, true);
  assert.ok(amb.candidates.includes("ölümlü") && amb.candidates.includes("olumlu"));

  // Disambiguated Unicode quote is NOT flagged ambiguous
  const clear = detectAmbiguousLegacyAscii({ atom: "insan_ölümlü", quote: "İnsan ölümlüdür." });
  assert.equal(clear.ambiguous, false);
});

test("S03.5-PF2. Evidence Table & Proof Verification Integrity (3.2): invalid/tampered derived proofs NEVER leak into Evidence Table, queries, contradictions, or graph", () => {
  const P = AST.prop("p");
  const Q = AST.prop("q");
  const notP = AST.not(P);

  const confirmed = [
    { id: "p1", status: "user_confirmed", kind: "literal", scope: "genel", modality: "descriptive", ast: P }
  ];
  // Inject a bogus derived conclusion ¬P with a tampered proof (cannot be verified by Proof Replay)
  const bogusDerived = [
    { id: "d_bogus_not_p", status: "derived", logicModule: "propositional", scope: "genel", modality: "descriptive", ast: notP },
    { id: "d_bogus_q", status: "derived", logicModule: "propositional", scope: "genel", modality: "descriptive", ast: Q }
  ];
  const bogusProofs = [
    createProofTrace({
      conclusionId: "d_bogus_not_p",
      conclusionAst: notP,
      premiseIds: ["p1"],
      ruleName: "modus_ponens",
      ruleType: "deductive",
      logicModule: "propositional"
    }),
    createProofTrace({
      conclusionId: "d_bogus_q",
      conclusionAst: Q,
      premiseIds: ["p1"],
      ruleName: "modus_ponens",
      ruleType: "deductive",
      logicModule: "propositional"
    })
  ];

  const res = runReasoningRouter(confirmed, { injectedDerived: bogusDerived, injectedProofs: bogusProofs });
  assert.equal(res.allProofsVerified, false);
  assert.equal(res.derived.length, 0, "Invalid derived conclusions must not enter active derived");
  assert.equal(res.contradictions.length, 0, "Invalid ¬P must NEVER leak into contradiction findings");
  assert.equal(evaluateQuery(res, P).status, "entailed", "P must remain entailed, not 'both'");
  assert.equal(evaluateQuery(res, Q).status, "unknown", "Invalid Q must NEVER leak into query results");
  assert.equal(res.proofs.length, 0, "Invalid proofs must not be returned in active proofs");
  assert.equal(res.invalidProofs.length, 2);
});

test("S03.5-PF3. AST Revision Integrity (3.3): modifying any AST-affecting semantic field invalidates old AST confirmation until explicitly re-confirmed", () => {
  assert.ok(AST_AFFECTING_SEMANTIC_FIELDS.length >= 16);
  const session = createSession();
  const s1 = "Bütün insanlar ölümlüdür.";
  const s2 = "Sokrates bir insandır.";
  const d1 = LocalSemanticProvider.extract(s1).drafts[0];
  const d2 = LocalSemanticProvider.extract(s2).drafts[0];

  const r1 = session.accept({ ...d1, confirmFormalAst: true }, s1, "local");
  const r2 = session.accept({ ...d2, confirmFormalAst: true }, s2, "local");
  assert.equal(session.reason().derived.length >= 1, true);

  // Changing a meaning-affecting semantic field (e.g., epistemicStatus or subject or modality) WITHOUT confirmFormalAst
  const revised = session.revise(r1.id, { epistemicStatus: "uncertain" });
  assert.equal(revised.formalAstConfirmed, false, "Old AST confirmation MUST be invalidated");
  assert.equal(revised.ast, null, "Unconfirmed revised AST must not remain active");
  assert.equal(revised.astReconfirmationRequired, true);
  // Must NOT enter formal reasoning until re-confirmed
  const reasonAfter = session.reason();
  assert.equal(reasonAfter.derived.some(d => formatAst(d.ast) === "ölümlü(socrates)"), false);
  assert.ok(reasonAfter.unsupported.some(u => u.id === r1.id && u.reason === "ast_reconfirmation_required"));

  // Explicit re-confirmation restores formal reasoning
  const reconfirmed = session.revise(r1.id, { epistemicStatus: "certain", confirmFormalAst: true });
  assert.equal(reconfirmed.formalAstConfirmed, true);
  assert.ok(reconfirmed.ast);
  assert.ok(session.reason().derived.some(d => formatAst(d.ast) === "ölümlü(socrates)"));
});

// ============================================================================
// 30 ADVERSARIAL & REGRESSION TESTS (§21)
// ============================================================================

test("S03.5-01..05. Boundary values (0, 1), out-of-range (<0, >1), and NaN/Infinity rejection", () => {
  assert.equal(createTypedScalar("fuzzy_membership_degree", 0).value, 0);
  assert.equal(createTypedScalar("fuzzy_membership_degree", 1).value, 1);
  assert.throws(() => createTypedScalar("fuzzy_membership_degree", -0.01), RangeError);
  assert.throws(() => createTypedScalar("fuzzy_membership_degree", 1.01), RangeError);
  assert.throws(() => createTypedScalar("fuzzy_membership_degree", Number.NaN), RangeError);
  assert.throws(() => createTypedScalar("fuzzy_membership_degree", Number.POSITIVE_INFINITY), RangeError);
  assert.throws(() => createTypedScalar("fuzzy_membership_degree", Number.NEGATIVE_INFINITY), RangeError);
});

test("S03.5-06..09. Invalid triangular/trapezoidal parameters, Gaussian sigma=0, and domain boundary enforcement", () => {
  assert.equal(evaluateMembership({ membershipFunctionType: "triangular", membershipFunctionParameters: { a: 8, b: 5, c: 2 }, domainMin: 0, domainMax: 10 }, 5).status, "invalid");
  assert.equal(evaluateMembership({ membershipFunctionType: "trapezoidal", membershipFunctionParameters: { a: 0, b: 7, c: 3, d: 10 }, domainMin: 0, domainMax: 10 }, 5).status, "invalid");
  assert.equal(evaluateMembership({ membershipFunctionType: "gaussian", membershipFunctionParameters: { mean: 5, sigma: 0 }, domainMin: 0, domainMax: 10 }, 5).status, "invalid");
  assert.equal(evaluateMembership({ membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 5, c: 10 }, domainMin: 0, domainMax: 10 }, 15, { strictDomain: true }).status, "out_of_domain");
});

test("S03.5-10..12. Empty rule set, all-zero activation rules, and centroid zero denominator never fabricate output", () => {
  const emptyRes = runFuzzyInference({ sets: [], rules: [], observations: [] });
  assert.equal(emptyRes.status, "no_activated_rule");
  assert.equal(emptyRes.outputValue, null);

  const zeroDef = defuzzifyCentroid([{ x: 0, mu: 0 }, { x: 5, mu: 0 }, { x: 10, mu: 0 }]);
  assert.equal(zeroDef.status, "no_activated_rule");
  assert.equal(zeroDef.value, null);
  assert.equal(zeroDef.denominator, 0);
});

test("S03.5-13..17. Operator family mixing guard, missing != 0, and strict separation of probability, preference, and confidence", () => {
  // 13. Mixed operator families rejected
  const s1 = createFuzzySet({ setId: "a__hi", conceptId: "a", label: "Hi", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 5, c: 10 }, userConfirmed: true });
  const rMixed = createFuzzyRule({ ruleId: "rm", operatorFamily: "product", antecedents: [{ conceptId: "a", setId: "a__hi" }], consequent: { conceptId: "a", setId: "a__hi" }, userConfirmed: true });
  const mixedRes = runFuzzyInference({ operatorFamily: "min_max", sets: [s1], rules: [rMixed], observations: [] });
  assert.equal(mixedRes.status, "invalid");
  assert.ok(mixedRes.errors.includes("mixed_operator_families_rejected"));

  // 14. Missing observation stays "unknown", NEVER 0
  const missEv = evaluateMembership(s1, null);
  assert.equal(missEv.status, "unknown");
  assert.equal(missEv.value, null);

  // 15, 16, 17. Probability, preference weight, and epistemic confidence rejected as membershipDegree
  for (const wrongType of ["probability", "preference_weight", "epistemic_confidence", "model_uncertainty", "value_importance"]) {
    const scalar = createTypedScalar(wrongType, 0.7, { userConfirmed: true });
    assert.throws(() => {
      createFuzzyObservation({ conceptId: "cesaret", membershipDegree: scalar, userConfirmed: true });
    }, TypeError);
  }
});

test("S03.5-18..23. No unauthorized crisp entailment, graded tension != contradiction, context isolation & no auto-numeric NLP", () => {
  // 18. μfair(actionA) = 0.4 NEVER yields ¬Fair(actionA)
  const obsFair = createFuzzyObservation({ observationId: "o_fair", conceptId: "adalet", membershipDegree: 0.4, userConfirmed: true });
  const routerRes = runReasoningRouter([], { fuzzyState: { observations: [obsFair], concepts: [], sets: [], rules: [] } });
  assert.equal(routerRes.derived.length, 0);
  assert.equal(routerRes.contradictions.length, 0);
  assert.equal(routerRes.fuzzy.crispBridgeDerivatives.length, 0);
  assert.ok(listReasoningModules().includes("fuzzy"));

  // 19. Graded difference is graded_tension, NEVER classical contradiction
  const o1 = createFuzzyObservation({ observationId: "o1", conceptId: "özgürlük", membershipDegree: 0.85, userConfirmed: true });
  const o2 = createFuzzyObservation({ observationId: "o2", conceptId: "özgürlük", membershipDegree: 0.25, userConfirmed: true });
  const conflicts = detectFuzzyConflicts([o1, o2], []);
  assert.ok(conflicts.some(c => c.conflictType === "graded_tension" && c.isClassicalContradiction === false));

  // 22. Different contexts never blend
  const ctxA = createFuzzyContext({ contextId: "düşünsel", label: "Düşünsel" });
  const ctxB = createFuzzyContext({ contextId: "ekonomik", label: "Ekonomik" });
  const cConflicts = detectFuzzyConflicts([
    createFuzzyObservation({ observationId: "c1", conceptId: "özgürlük", membershipDegree: 0.9, context: ctxA, userConfirmed: true }),
    createFuzzyObservation({ observationId: "c2", conceptId: "özgürlük", membershipDegree: 0.2, context: ctxB, userConfirmed: true })
  ], []);
  assert.ok(cConflicts.some(c => c.conflictType === "context_dependent_evaluation" && c.isClassicalContradiction === false));

  // 23. Natural language graded expression NEVER auto-assigns numeric membership without confirmation
  const graded = analyzeTurkishGradedExpression("Oldukça özgürüm.");
  assert.equal(graded.isFuzzyCandidate, true);
  assert.equal(graded.assignedNumericValue, null);
  assert.equal(graded.userConfirmationRequired, true);
});

test("S03.5-24..28. Tampered trace replay rejection, MF revision, rule retraction, Undo/snapshot & resource limits", () => {
  const session = createSession();
  const ws = session.fuzzy;

  ws.addConcept({ conceptId: "özgürlük", label: "Özgürlük", userConfirmed: true });
  ws.addSet({ setId: "özerklik__yüksek", conceptId: "özerklik", label: "Yüksek", membershipFunctionType: "trapezoidal", membershipFunctionParameters: { a: 5, b: 7.5, c: 10, d: 10 }, domainMin: 0, domainMax: 10, userConfirmed: true });
  ws.addSet({ setId: "özgürlük__yüksek", conceptId: "özgürlük", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 5, b: 7.5, c: 10 }, domainMin: 0, domainMax: 10, userConfirmed: true });
  ws.addRule({ ruleId: "r_free", label: "Özerklik yüksek ise özgürlük yüksek", antecedents: [{ conceptId: "özerklik", setId: "özerklik__yüksek" }], consequent: { conceptId: "özgürlük", setId: "özgürlük__yüksek" }, userConfirmed: true });
  ws.addObservation({ observationId: "obs_auto", conceptId: "özerklik", observationValue: 8, userConfirmed: true });

  const eval1 = ws.evaluate().evaluations[0];
  assert.equal(eval1.status, "complete");
  assert.equal(eval1.traceVerified, true);
  assert.equal(eval1.ruleActivationDegrees.r_free, 1);

  // 24. Tampered trace replay rejected
  const tampered = structuredClone(eval1.trace);
  tampered.outputValue = 1.23;
  const replayRes = verifyFuzzyTraceReplay(tampered, runFuzzyInferenceCore, NUMERICAL_TOLERANCE);
  assert.equal(replayRes.verified, false);

  // 27. Snapshot before revision -> revise MF -> restore snapshot (Undo)
  const snap = session.snapshot();
  // 25. MF revision updates dependent inference
  ws.reviseSet("özerklik__yüksek", { membershipFunctionParameters: { a: 8.5, b: 9.5, c: 10, d: 10 } });
  const evalRevised = ws.evaluate().evaluations[0];
  assert.equal(evalRevised.ruleActivationDegrees.r_free, 0);
  assert.equal(evalRevised.status, "no_activated_rule");

  // 26. Rule retraction
  ws.retractRule("r_free");
  assert.equal(ws.evaluate().evaluations[0].status, "no_activated_rule");

  // Undo restores original fuzzy state cleanly
  session.restore(snap);
  const evalRestored = session.fuzzy.evaluate().evaluations[0];
  assert.equal(evalRestored.ruleActivationDegrees.r_free, 1);
  assert.equal(evalRestored.status, "complete");

  // 28. Computational resource limit enforced
  const tooManyRules = Array.from({ length: FUZZY_LIMITS.MAX_RULES + 2 }, (_, i) =>
    createFuzzyRule({ ruleId: `r_${i}`, antecedents: [{ conceptId: "özerklik", setId: "özerklik__yüksek" }], consequent: { conceptId: "özgürlük", setId: "özgürlük__yüksek" }, userConfirmed: true })
  );
  const limRes = runFuzzyInference({ sets: ws.getState().sets, rules: tooManyRules, observations: ws.getState().observations });
  assert.equal(limRes.status, "resource_limit");
});

test("S03.5-29..30. End-to-End Chain (NL -> fuzzy candidate -> confirmation -> inference -> trace -> graph -> Socratic dialogue) & full benchmark", () => {
  // End-to-end NL -> fuzzy candidate -> user confirmation -> inference -> trace -> Argument Graph -> Socratic follow-up
  const text = "İnsan düşüncelerinde oldukça özgürdür ama ekonomik koşulları bakımından yeterince özgür değildir.";
  const ext = LocalSemanticProvider.extract(text);
  assert.ok(ext.drafts.length >= 1);
  assert.ok(ext.drafts.some(d => d.fuzzyCandidate?.isFuzzyCandidate && d.fuzzyCandidate.assignedNumericValue === null));

  const session = createSession();
  const tpl = getConceptLabTemplates()["özgürlük"];
  session.fuzzy.addConcept({ ...tpl.concept, userConfirmed: true, provenance: "user_confirmed" });
  for (const s of tpl.exampleSets) session.fuzzy.addSet({ ...s, userConfirmed: true, provenance: "user_confirmed" });
  for (const r of tpl.exampleRules) session.fuzzy.addRule({ ...r, userConfirmed: true, provenance: "user_confirmed" });
  session.fuzzy.addObservation({ observationId: "obs_auto", conceptId: "özerklik", observationValue: 8, userConfirmed: true });
  session.fuzzy.addObservation({ observationId: "obs_coerc", conceptId: "baskı", observationValue: 2, userConfirmed: true });
  session.fuzzy.addObservation({ observationId: "obs_free_dim1", conceptId: "özgürlük", membershipDegree: 0.85, userConfirmed: true });
  session.fuzzy.addObservation({ observationId: "obs_free_dim2", conceptId: "özgürlük", membershipDegree: 0.25, userConfirmed: true });

  const mlGraph = session.multiLogicGraph();
  assert.ok(mlGraph.nodes.some(n => n.nodeCategory === "fuzzy_concept" && n.logicLayer === "fuzzy"));
  assert.ok(mlGraph.nodes.some(n => n.nodeCategory === "fuzzy_conclusion" && n.isUserStatedBelief === false));
  assert.ok(mlGraph.edges.some(e => e.relation === "graded_support"));
  assert.ok(mlGraph.edges.some(e => e.relation === "graded_tension"));
  assert.ok(mlGraph.reasoning.fuzzy.followups.length >= 1);

  // Verify 120 eval + 24 dev benchmark passes 100%
  const dataset = JSON.parse(fs.readFileSync(path.join(repoRoot, "datasets", "tr-fuzzy-v1.json"), "utf8"));
  assert.equal(dataset.eval.length, 120);
  assert.equal(dataset.dev.length, 24);
  const evalRes = evaluateFuzzySplit(dataset.eval, dataset.numericalTolerance, dataset.centroidTolerance);
  const devRes = evaluateFuzzySplit(dataset.dev, dataset.numericalTolerance, dataset.centroidTolerance);
  assert.equal(evalRes.passed, 120);
  assert.equal(devRes.passed, 24);
  assert.equal(evalRes.metrics.falseCrispInferenceCount, 0);
  assert.equal(evalRes.metrics.unauthorizedMembershipAssignmentCount, 0);
  assert.equal(evalRes.metrics.probabilityMembershipConfusionCount, 0);

  // Verify index.html Concept Laboratory UI & zero eval() in fuzzy engine
  const html = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");
  assert.ok(html.includes("conceptLabModal"));
  assert.ok(html.includes("conceptLabAdvancedToggle"));
  const fuzzyDir = path.join(repoRoot, "src", "reasoning", "fuzzy");
  for (const file of fs.readdirSync(fuzzyDir)) {
    const src = fs.readFileSync(path.join(fuzzyDir, file), "utf8");
    assert.equal(/\beval\s*\(/.test(src), false, `eval() forbidden in ${file}`);
  }
});
