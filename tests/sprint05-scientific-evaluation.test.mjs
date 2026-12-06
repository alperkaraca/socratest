/**
 * Socratest Sprint 05 — Scientific Evaluation, Empirical Validation & Pre-Flight Integrity Tests
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createSession } from "../src/core/session.js";
import {
  buildDefaultLabMamdaniConfig,
  runLabMamdaniModel,
  computeDecisionImpactPreview,
  createFuzzyRule,
  createFuzzyObservation
} from "../src/reasoning/fuzzy/index.js";
import { safeRate, safeF1, METRIC_REGISTRY } from "../evaluation/scientific/metric-registry.mjs";
import { validateScientificDataset, buildDatasetManifest } from "../evaluation/scientific/dataset-validation.mjs";
import {
  checkPropositionalEntailmentOracle,
  checkFiniteDomainPredicateOracle,
  checkDeonticDefeasibleOracle,
  evaluateFuzzyMembershipOracle,
  computeCentroidOracle,
  computeDungGroundedOracle
} from "../evaluation/scientific/oracles.mjs";
import {
  wilsonInterval,
  mcnemarTest,
  holmCorrection,
  cohensKappa,
  weightedKappa,
  seededBootstrapCI,
  clusteredDialogueBootstrapCI
} from "../evaluation/scientific/statistical-analysis.mjs";
import { SCIENTIFIC_DASHBOARD_SNAPSHOT } from "../src/adapters/scientific-dashboard-data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("S05-01 (§3.1): Qualitative fuzzy confirmation outcomes are distinct and unsure/own_explanation never confirm", () => {
  const sess = createSession();
  const c1 = sess.fuzzy.registerNaturalLanguageFuzzyCandidate({ conceptId: "özgürlük", conceptLabel: "Özgürlük" }, { propositionId: "p1", propositionRevision: 1 });
  const rUnsure = sess.fuzzy.confirmFuzzyCandidate(c1.candidateId, { qualitativeDegree: "unsure" });
  assert.equal(rUnsure.status, "uncertain_unconfirmed");
  assert.equal(rUnsure.userConfirmed, false);

  const c2 = sess.fuzzy.registerNaturalLanguageFuzzyCandidate({ conceptId: "adalet", conceptLabel: "Adalet" }, { propositionId: "p2", propositionRevision: 1 });
  const rOwn = sess.fuzzy.confirmFuzzyCandidate(c2.candidateId, { qualitativeDegree: "own_explanation", ownExplanation: "Bağlama göre değişir." });
  assert.equal(rOwn.status, "awaiting_explanation_verification");
  assert.equal(rOwn.userConfirmed, false);

  const c3 = sess.fuzzy.registerNaturalLanguageFuzzyCandidate({ conceptId: "bilgi", conceptLabel: "Bilgi" }, { propositionId: "p3", propositionRevision: 1 });
  const rDeg = sess.fuzzy.confirmFuzzyCandidate(c3.candidateId, { qualitativeDegree: "degrees_exist" });
  assert.equal(rDeg.status, "confirmed");
  assert.equal(rDeg.userConfirmed, true);
  assert.equal(sess.fuzzy.getState().observations.length, 0);
});

test("S05-02 (§3.1): Proposition revision invalidates linked fuzzy observations and candidates", () => {
  const sess = createSession();
  const p = sess.accept({
    quote: "İnsan kısmen özgürdür.",
    statement: "İnsan kısmen özgürdür.",
    concept: "özgürlük",
    modality: "descriptive",
    kind: "unformalized",
    atom: "",
    negated: false,
    scope: "genel",
    fuzzyCandidate: { isFuzzyCandidate: true, conceptId: "özgürlük", conceptLabel: "Özgürlük", matchedModifiers: ["kısmen"] }
  }, "İnsan kısmen özgürdür.", "local");

  sess.fuzzy.addObservation(
    { ...createFuzzyObservation({ observationId: "obs_linked", conceptId: "özgürlük", observationValue: 6, userConfirmed: true, provenance: "user_confirmed" }), sourcePropositionId: p.id }
  );
  assert.equal(sess.fuzzy.getState().observations.length, 1);

  sess.revise(p.id, { scope: "ekonomik" });
  assert.equal(sess.fuzzy.getState().observations.length, 0);
  assert.ok(sess.fuzzy.listCandidates().every(c => c.status === "needs_reconfirmation"));
});

test("S05-03 (§3.2): Complete Mamdani model transfer validates sets, reproduces output, and rolls back atomically on mismatch", () => {
  const cfg = buildDefaultLabMamdaniConfig("özgürlük", null, "min_max");
  const labRun = runLabMamdaniModel({ conceptId: "özgürlük", rawA: 7, rawB: 3, operatorFamily: "min_max" });

  // Valid full_model transfer
  const sessOk = createSession();
  const okImp = sessOk.fuzzy.importModelFromLab({
    concept: { conceptId: cfg.outId, label: "Özgürlük" },
    concepts: [
      { conceptId: cfg.inAId, label: cfg.inAId },
      { conceptId: cfg.inBId, label: cfg.inBId },
      { conceptId: cfg.outId, label: "Özgürlük" }
    ],
    operatorFamily: "min_max",
    defuzzificationMethod: "centroid",
    sets: cfg.sets,
    rules: cfg.rules.map(r => createFuzzyRule({ ...r, userConfirmed: true, provenance: "user_confirmed" })),
    observations: [
      createFuzzyObservation({ observationId: "o1", conceptId: cfg.inAId, observationValue: 7, userConfirmed: true, provenance: "user_confirmed" }),
      createFuzzyObservation({ observationId: "o2", conceptId: cfg.inBId, observationValue: 3, userConfirmed: true, provenance: "user_confirmed" })
    ],
    expectedOutputValue: labRun.layers.E_defuzzifiedResult.value,
    reproductionTolerance: 0.05
  }, { explicitUserConfirmation: true, importScope: "full_model", asMathematicalAssumption: true });
  assert.equal(okImp.imported, true);
  assert.equal(okImp.isHypotheticalModel, true);
  assert.equal(okImp.isRealWorldPhilosophicalBelief, false);

  // Mismatched expectedOutputValue -> atomic rollback
  const sessFail = createSession();
  const badImp = sessFail.fuzzy.importModelFromLab({
    concept: { conceptId: cfg.outId, label: "Özgürlük" },
    concepts: [
      { conceptId: cfg.inAId, label: cfg.inAId },
      { conceptId: cfg.inBId, label: cfg.inBId },
      { conceptId: cfg.outId, label: "Özgürlük" }
    ],
    operatorFamily: "min_max",
    defuzzificationMethod: "centroid",
    sets: cfg.sets,
    rules: cfg.rules.map(r => createFuzzyRule({ ...r, userConfirmed: true, provenance: "user_confirmed" })),
    observations: [
      createFuzzyObservation({ observationId: "o1", conceptId: cfg.inAId, observationValue: 7, userConfirmed: true, provenance: "user_confirmed" }),
      createFuzzyObservation({ observationId: "o2", conceptId: cfg.inBId, observationValue: 3, userConfirmed: true, provenance: "user_confirmed" })
    ],
    expectedOutputValue: 9.99,
    reproductionTolerance: 0.01
  }, { explicitUserConfirmation: true, importScope: "full_model" });
  assert.equal(badImp.imported, false);
  assert.equal(sessFail.fuzzy.getState().sets.length, 0);
  assert.equal(sessFail.fuzzy.getState().rules.length, 0);
});

test("S05-04 (§3.3): computeDecisionImpactPreview explicitly separates educational_demo from actual_model_derived", () => {
  const modeA = computeDecisionImpactPreview({ mode: "educational_demo", conceptId: "özgürlük", rawA: 8, rawB: 2 });
  assert.equal(modeA.mode, "educational_demo");

  const modeB = computeDecisionImpactPreview({ mode: "actual_model_derived", conceptId: "özgürlük", rawA: 8, rawB: 2, operatorFamily: "min_max" });
  assert.equal(modeB.mode, "actual_model_derived");
  assert.equal(modeB.isSyntheticEducationalDemo, false);
  assert.ok(modeB.verifiedInferenceTraceId);
  assert.ok(modeB.selectedStrategy);
});

test("S05-05: Zero-denominator protection returns null/not_evaluated instead of fake 0 or 1", () => {
  const r0 = safeRate(0, 0);
  assert.equal(r0.value, null);
  assert.equal(r0.status, "not_evaluated");

  const f0 = safeF1(0, 0, 0);
  assert.equal(f0.f1.value, null);
  assert.equal(f0.f1.status, "not_evaluated");
  assert.ok(METRIC_REGISTRY.length >= 18);
});

test("S05-06: Scientific dataset schema, provenance, SHA-256 manifest and zero historical contamination", () => {
  const dsAbs = path.resolve(REPO_ROOT, "datasets/tr-scientific-v1.json");
  const ds = JSON.parse(fs.readFileSync(dsAbs, "utf8"));
  const v = validateScientificDataset(ds);
  assert.equal(v.valid, true);
  assert.equal(ds.cases.length, 300);
  assert.equal(ds.provenanceClass, "developer_authored_synthetic_evaluation");

  const manifest = buildDatasetManifest(dsAbs, [
    path.resolve(REPO_ROOT, "datasets/tr-v014.json"),
    path.resolve(REPO_ROOT, "datasets/tr-semantic-v1.json"),
    path.resolve(REPO_ROOT, "datasets/tr-argumentation-v1.json")
  ]);
  assert.equal(manifest.sha256.length, 64);
  assert.equal(manifest.knownOverlap.exactOverlapCount, 0);
});

test("S05-07: Statistical functions match independent reference calculations", () => {
  // Wilson 95% CI for 80/100 -> approx [0.7112, 0.8666]
  const w = wilsonInterval(80, 100);
  assert.equal(w.status, "evaluated");
  assert.ok(Math.abs(w.lower - 0.7112) < 0.002);
  assert.ok(Math.abs(w.upper - 0.8666) < 0.002);

  // McNemar exact two-sided p-value for b=10, c=1 -> 2*(1+11)/2^11 = 24/2048 = 0.01171875
  const mc = mcnemarTest(10, 1);
  assert.equal(mc.status, "evaluated");
  assert.ok(Math.abs(mc.pValueExact - 0.0117) < 1e-3);

  // Holm-Bonferroni correction on [0.01, 0.04, 0.03] -> adjusted [0.03, 0.04, 0.06]
  const holm = holmCorrection([0.01, 0.04, 0.03]);
  assert.ok(Math.abs(holm[0] - 0.03) < 1e-6);
  assert.ok(Math.abs(holm[2] - 0.06) < 1e-6);

  // Cohen's kappa perfect agreement = 1.0
  const k = cohensKappa(["a", "b", "a", "b"], ["a", "b", "a", "b"]);
  assert.equal(k.status, "evaluated");
  assert.ok(Math.abs(k.value - 1.0) < 1e-6);

  // Weighted kappa perfect agreement = 1.0
  const wk = weightedKappa([1, 2, 3, 4, 5], [1, 2, 3, 4, 5], 1, 5);
  assert.equal(wk.status, "evaluated");
  assert.ok(Math.abs(wk.value - 1.0) < 1e-6);

  // Seeded bootstrap determinism
  const b1 = seededBootstrapCI([1, 1, 0, 1, 0, 1, 1, 1], 42, 200);
  const b2 = seededBootstrapCI([1, 1, 0, 1, 0, 1, 1, 1], 42, 200);
  assert.equal(b1.lower, b2.lower);
  assert.equal(b1.upper, b2.upper);

  // Clustered dialogue bootstrap
  const cb = clusteredDialogueBootstrapCI([1, 0.5, 1, 0.5], { seed: 42, iterations: 200 });
  assert.equal(cb.status, "evaluated");
  assert.equal(cb.resamplingUnit, "dialogue_cluster");
});

test("S05-08: Independent mathematical oracles verify logic, fuzzy math, and Dung grounded semantics", () => {
  // Modus Ponens valid
  const mp = checkPropositionalEntailmentOracle(
    [{ type: "Implication", antecedent: { type: "Proposition", atom: "p" }, consequent: { type: "Proposition", atom: "q" } }, { type: "Proposition", atom: "p" }],
    { type: "Proposition", atom: "q" }
  );
  assert.equal(mp.entailed, true);

  // Affirming the consequent invalid with countermodel
  const ac = checkPropositionalEntailmentOracle(
    [{ type: "Implication", antecedent: { type: "Proposition", atom: "p" }, consequent: { type: "Proposition", atom: "q" } }, { type: "Proposition", atom: "q" }],
    { type: "Proposition", atom: "p" }
  );
  assert.equal(ac.entailed, false);
  assert.equal(ac.countermodel.p, false);
  assert.equal(ac.countermodel.q, true);

  // Finite-domain predicate oracle explicitly does NOT claim general FOL validity
  const fol = checkFiniteDomainPredicateOracle(
    [{ type: "Universal", variable: "x", body: { type: "Implication", antecedent: { type: "Predicate", name: "M", args: ["x"] }, consequent: { type: "Predicate", name: "D", args: ["x"] } } }, { type: "Predicate", name: "M", args: ["s"] }],
    { type: "Predicate", name: "D", args: ["s"] }
  );
  assert.equal(fol.establishesGeneralFirstOrderValidity, false);

  // Deontic Is-Ought firewall
  const deo = checkDeonticDefeasibleOracle([{ type: "Proposition", atom: "a" }], { type: "Normative", operator: "O", proposition: { type: "Proposition", atom: "a" } });
  assert.equal(deo.entailed, false);

  // Fuzzy membership & trapezoidal centroid
  const mf = evaluateFuzzyMembershipOracle({ membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 5, c: 10 }, domainMin: 0, domainMax: 10 }, 2.5);
  assert.ok(Math.abs(mf.value - 0.5) < 1e-6);
  const cent = computeCentroidOracle([{ x: 0, mu: 0 }, { x: 5, mu: 1 }, { x: 10, mu: 0 }]);
  assert.ok(Math.abs(cent.value - 5.0) < 1e-6);

  // Dung grounded semantics: a -> b -> c => IN={a, c}, OUT={b}
  const dung = computeDungGroundedOracle(["a", "b", "c"], [["a", "b"], ["b", "c"]]);
  assert.deepEqual(dung.inSet, ["a", "c"]);
  assert.deepEqual(dung.outSet, ["b"]);
  assert.deepEqual(dung.undecidedSet, []);
});

test("S05-09: Developer-only Scientific Evaluation Laboratory isolation, honest empty states, and .assetsignore", () => {
  assert.equal(SCIENTIFIC_DASHBOARD_SNAPSHOT.humanEvaluationStatus, "pending");
  assert.equal(SCIENTIFIC_DASHBOARD_SNAPSHOT.cognitiveEnhancementStatus, "not_yet_empirically_established");
  assert.equal(SCIENTIFIC_DASHBOARD_SNAPSHOT.groups.B.status, "skipped_offline");
  assert.equal(SCIENTIFIC_DASHBOARD_SNAPSHOT.groups.E.status, "skipped_offline");
  assert.equal(SCIENTIFIC_DASHBOARD_SNAPSHOT.groups.E.rate, null);

  const indexHtml = fs.readFileSync(path.resolve(REPO_ROOT, "index.html"), "utf8");
  assert.ok(indexHtml.includes('id="openScientificLabBtn"'));
  assert.ok(indexHtml.includes('id="scientificLabModal"'));
  assert.ok(indexHtml.includes("Bilimsel Değerlendirme Laboratuvarı"));
  assert.ok(indexHtml.includes("Bu laboratuvar, Socratest'in akıl yürütme ve Sokratik diyalog performansını bilimsel olarak ölçmek için yalnızca geliştirici modunda sunulur."));

  const assetsIgnore = fs.readFileSync(path.resolve(REPO_ROOT, ".assetsignore"), "utf8");
  for (const dir of ["datasets/", "evaluation/", "tests/", "docs/"]) {
    assert.ok(assetsIgnore.includes(dir), `.assetsignore must exclude ${dir}`);
  }
});

import {
  PORTRAIT_EPISTEMIC_CATEGORIES,
  createPhilosophicalPortraitContract,
  validatePortraitEvidenceGrounding,
  createDialogueContinuitySeed
} from "../src/contracts/philosophical-portrait-contract.js";
import { runPhilosophicalExperienceEvaluation } from "../evaluation/scientific/experience-runner.mjs";

test("S05-10 (§34): End-user philosophical experience dataset has 30 scenarios across 10 themes with honest provenance", () => {
  const ds = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, "datasets/tr-philosophical-experience-v1.json"), "utf8"));
  assert.equal(ds.scenarios.length, 30);
  assert.equal(ds.themes.length, 10);
  assert.equal(ds.provenanceClass, "developer_authored_synthetic_evaluation");
  assert.equal(ds.isIndependentExternalBenchmark, false);
});

test("S05-11 (§35): Socratic experience rubric has 9 exact Turkish dimensions and separates satisfaction from logical validity", () => {
  const rub = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, "datasets/tr-socratic-experience-rubric-v1.json"), "utf8"));
  assert.equal(rub.dimensions.length, 9);
  assert.equal(rub.scale.min, 1);
  assert.equal(rub.scale.max, 5);
  assert.equal(rub.epistemicSeparationPolicy.userSatisfactionDoesNotEstablishLogicalValidity, true);
  assert.equal(rub.epistemicSeparationPolicy.userAgreementIsNotSuccessCriterion, true);
  assert.equal(rub.epistemicSeparationPolicy.humanEvaluationStatus, "pending");
  assert.equal(rub.dimensions[0].statementTr, "Kendimi doğru anlaşılmış hissettim.");
  assert.equal(rub.dimensions[8].statementTr, "Teknik detaylar deneyimi gereksiz yere karmaşıklaştırmadı.");
});

test("S05-12 (§37–§38): Philosophical Portrait & Continuity contracts enforce epistemic categories, short-dialogue guard, non-calibrated affinities, and explicit consent", () => {
  assert.equal(PORTRAIT_EPISTEMIC_CATEGORIES.length, 7);
  const portrait = createPhilosophicalPortraitContract({
    dialogueId: "dlg_01",
    turnCount: 2,
    confirmedPositions: [{ statementId: "s1", textTr: "Dürüstlük temeldir.", evidenceIds: ["p1"] }],
    philosopherAffinities: [{ philosopherId: "kant", philosopherName: "Immanuel Kant", heuristicScore: 0.78, evidenceIds: ["p1"] }]
  });
  assert.equal(portrait.isShortDialogue, true);
  assert.equal(portrait.establishesCompleteWorldview, false);
  assert.equal(portrait.userCanDisagree, true);
  assert.equal(portrait.philosopherAffinities[0].isCalibratedProbability, false);
  assert.ok(portrait.insufficientEvidenceWarnings.some(w => w.code === "short_dialogue_worldview_guard"));
  assert.equal(validatePortraitEvidenceGrounding(portrait).valid, true);

  // Without explicit consent, confirmed propositions are NOT silently transferred
  const seedNoConsent = createDialogueContinuitySeed({
    parentDialogueId: "dlg_01",
    originatingQuestion: "Özgürlük nerede başlar?",
    relatedConcept: "özgürlük",
    relevantConfirmedPropositions: [{ id: "p1", statement: "Test" }],
    userConsentForContextTransfer: false
  });
  assert.equal(seedNoConsent.overwritesParentDialogue, false);
  assert.equal(seedNoConsent.relevantConfirmedPropositions.length, 0);

  // With explicit consent, confirmed propositions transfer cleanly
  const seedConsent = createDialogueContinuitySeed({
    parentDialogueId: "dlg_01",
    originatingQuestion: "Özgürlük nerede başlar?",
    relatedConcept: "özgürlük",
    relevantConfirmedPropositions: [{ id: "p1", statement: "Test" }],
    userConsentForContextTransfer: true
  });
  assert.equal(seedConsent.relevantConfirmedPropositions.length, 1);
});

test("S05-13 (§33): Historical UX comparison runs cleanly, keeps human evaluation pending, and avoids end-user jargon leakage", async () => {
  const { experienceReport, historicalComparison } = await runPhilosophicalExperienceEvaluation();
  assert.equal(experienceReport.scenarioCount, 30);
  assert.equal(experienceReport.human_experience_evaluation_status, "pending");
  assert.equal(experienceReport.currentSadeSummary.cognitiveAccessibilityJargonFreeRate.numerator, 30);
  assert.equal(experienceReport.currentSadeSummary.nonLeadingRate.numerator, 30);
  assert.equal(historicalComparison.comparedVersions.originalCommit, "31fde595e0ab4e3ebca5ba43c4cced1282021b10");
  assert.equal(historicalComparison.comparedVersions.v410BaselineCommit, "3fc89ecfbebf86e8525ff75421b013c17fd9626b");
});

test("S05-14 (§39): General-purpose SADE core modules remain decoupled from UI, Workers API, and browser adapters", () => {
  const coreDirs = ["src/core", "src/reasoning", "src/argumentation", "src/strategy"];
  for (const dir of coreDirs) {
    const absDir = path.resolve(REPO_ROOT, dir);
    const stack = [absDir];
    while (stack.length > 0) {
      const cur = stack.pop();
      for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
        const full = path.join(cur, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (entry.name.endsWith(".js")) {
          const code = fs.readFileSync(full, "utf8");
          assert.equal(code.includes("functions/api/"), false, `${full} must not couple to Workers API`);
          assert.equal(code.includes("src/adapters/"), false, `${full} must not couple to browser adapters`);
          assert.equal(code.includes("localStorage"), false, `${full} must not couple to localStorage`);
        }
      }
    }
  }
});
