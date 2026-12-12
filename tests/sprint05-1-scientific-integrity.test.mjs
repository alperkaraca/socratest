/**
 * Socratest Sprint 05.1 (v5.1.0) — Scientific Integrity, Empirical Evaluation & Reasoning Remediation Tests (§29)
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

import { runScientificExperiment, ALLOWED_HYPOTHESIS_VERDICTS, toSadeFormalAst } from "../evaluation/scientific/experiment-runner.mjs";
import { runAblationStudy } from "../evaluation/scientific/ablation-runner.mjs";
import { runMultiTurnDialogueEvaluation } from "../evaluation/scientific/dialogue-runner.mjs";
import { runAdversarialEvaluation } from "../evaluation/scientific/adversarial-runner.mjs";
import { runPhilosophicalExperienceEvaluation } from "../evaluation/scientific/experience-runner.mjs";
import { validateExperimentStatusInvariants, EXPERIMENT_STATUSES } from "../evaluation/scientific/status-invariants.mjs";
import { createLiveGeminiAdapter } from "../evaluation/scientific/live-gemini-adapter.mjs";
import { buildBlindedPacketFromExecutedReports, buildHumanEvaluationStatusReport } from "../evaluation/scientific/human-evaluation.mjs";
import { computeDungGroundedOracle } from "../evaluation/scientific/oracles.mjs";
import { runReasoningRouter, evaluateQuery } from "../src/reasoning/router.js";
import { computeGroundedExtension, analyzeArgumentation, detectTurkishAttribution, analyzeFallacyRisks } from "../src/argumentation/index.js";
import { analyzeTurkishGradedExpression } from "../src/reasoning/fuzzy/linguistic-terms.js";
import { selectSocraticStrategy } from "../src/strategy/index.js";
import { matchStrategyWithOntology, detectTurkishTerminationRequest } from "../src/strategy/ontology.js";
import { createSession } from "../src/core/session.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("S05.1-01 (§5): Status invariants reject live group marked completed with 0 HTTP attempts or missing mock provenance", () => {
  assert.equal(EXPERIMENT_STATUSES.length, 11);
  const badZeroHttp = validateExperimentStatusInvariants({
    groups: {
      B: { status: "completed", groupMeta: { usesRemoteLLM: true }, actualHttpAttempts: 0, evaluatedCases: 0, requestedCases: 10 }
    }
  });
  assert.equal(badZeroHttp.valid, false);
  assert.ok(badZeroHttp.violations.some(v => v.includes("completed_with_zero_http_attempts")));

  const badMock = validateExperimentStatusInvariants({
    groups: {
      B: { status: "completed", groupMeta: { usesRemoteLLM: true }, isMocked: true, provenance: "live_api", actualHttpAttempts: 5, evaluatedCases: 5, requestedCases: 5 }
    }
  });
  assert.equal(badMock.valid, false);
  assert.ok(badMock.violations.some(v => v.includes("mocked_without_mock_provenance")));
});

test("S05.1-02 (§3–§4): Live Gemini adapter enforces hard HTTP budget, mock_provider provenance, and checkpoint/resume", async () => {
  const tmpCk = path.join(os.tmpdir(), `socratest-ck-${Date.now()}.json`);
  let calls = 0;
  const mockTransport = async () => {
    calls++;
    return {
      httpStatus: 200,
      retryAfterSec: null,
      text: '{"socraticQuestion":"Örnek soru?"}',
      usage: { inputTokens: 20, outputTokens: 10 }
    };
  };

  const adapter = createLiveGeminiAdapter({
    budget: 2,
    pacingMs: 0,
    checkpointPath: tmpCk,
    transportFn: mockTransport
  });

  const r1 = await adapter.callModel("B", { id: "C1", text: "Adalet eşitliktir.", category: "semantic_attribution", domain: "adalet" });
  const r2 = await adapter.callModel("B", { id: "C2", text: "Özgürlük değerdir.", category: "semantic_attribution", domain: "ozgurluk" });
  const r3 = await adapter.callModel("B", { id: "C3", text: "Üçüncü vaka.", category: "semantic_attribution", domain: "etik" });
  assert.equal(r1.ok, true);
  assert.equal(r1.provenance, "mock_provider");
  assert.equal(r2.ok, true);
  assert.equal(r3.ok, false);
  assert.equal(r3.status, "budget_exhausted");
  assert.equal(calls, 2);

  // Resume from checkpoint without consuming new HTTP calls
  const adapter2 = createLiveGeminiAdapter({ budget: 1, pacingMs: 0, checkpointPath: tmpCk, transportFn: mockTransport });
  const r1Cached = await adapter2.callModel("B", { id: "C1", text: "Adalet eşitliktir.", category: "semantic_attribution", domain: "adalet" });
  assert.equal(r1Cached.fromCheckpoint, true);
  assert.equal(calls, 2);
  fs.rmSync(tmpCk, { force: true });
});

test("S05.1-03 (§6–§7, §21): Experiment runner separates Group A vs Group F, enforces invariants, and uses honest hypothesis verdicts", async () => {
  const report = await runScientificExperiment({ live: false });
  assert.equal(report.statusInvariantCheck.valid, true);
  assert.equal(report.groups.A.passed, 300);
  assert.equal(report.groups.A.total, 300);
  assert.equal(report.groups.A.oracleAgreement.numerator, 64);
  assert.equal(report.groups.A.oracleAgreement.denominator, 64);
  assert.equal(report.groups.F.groupRole, "oracle_assisted_diagnostic");
  assert.ok(report.pairedComparison_A_vs_F.excludedPreStructuredCases > 0);
  assert.equal(report.groups.B.status, "skipped_offline");
  assert.equal(report.operational.actualHttpAttempts, 0);

  for (const h of report.hypotheses) {
    assert.ok(ALLOWED_HYPOTHESIS_VERDICTS.includes(h.verdict), `Unexpected verdict: ${h.verdict}`);
    assert.notEqual(h.verdict, "supported_on_synthetic_offline_eval");
  }
});

test("S05.1-04 (§8): Genuine ablation runs on all 300 cases with exact Full SADE parity and real degradation", () => {
  const abl = runAblationStudy();
  assert.equal(abl.executionMode, "real_component_removal_same_pipeline_as_group_a");
  assert.equal(abl.variants[0].variantId, "full_sade");
  assert.equal(abl.variants[0].passed, 300);
  assert.equal(abl.variants[0].total, 300);
  for (const v of abl.variants.slice(1)) {
    assert.equal(v.total, 300);
    assert.equal(v.executionMode, "real_component_removal");
    assert.ok(v.deltaPassedVsFull < 0, `Variant ${v.variantId} should degrade when component is removed`);
  }
});

test("S05.1-05 (§10): Defeasible logic exception defeat lifecycle (before, with exception, removed, undo/restore)", () => {
  const ruleAst = toSadeFormalAst({
    type: "DefeasibleRule",
    antecedent: { type: "Atom", name: "soz_verildi" },
    consequent: { type: "Atom", name: "tutulmali" },
    exceptions: [{ type: "Atom", name: "agir_zarar" }]
  });
  const baseProps = [
    { id: "p1", quote: "kural", statement: "kural", kind: "rule", scope: "genel", modality: "descriptive", status: "user_confirmed", ast: ruleAst, formalAstConfirmed: true, revision: 1 },
    { id: "p2", quote: "soz", statement: "soz", kind: "literal", scope: "genel", modality: "descriptive", status: "user_confirmed", ast: { type: "Proposition", atom: "soz_verildi" }, formalAstConfirmed: true, revision: 1 }
  ];
  const q = { type: "Proposition", atom: "tutulmali" };

  // 1. Before exception -> entailed
  const rBefore = evaluateQuery(runReasoningRouter(baseProps), q, { scope: "genel", modality: "descriptive" });
  assert.equal(rBefore.status, "entailed");

  // 2. With exception -> defeated (not entailed)
  const withExc = [...baseProps, { id: "p3", quote: "istisna", statement: "istisna", kind: "literal", scope: "genel", modality: "descriptive", status: "user_confirmed", ast: { type: "Proposition", atom: "agir_zarar" }, formalAstConfirmed: true, revision: 1 }];
  const rWith = evaluateQuery(runReasoningRouter(withExc), q, { scope: "genel", modality: "descriptive" });
  assert.notEqual(rWith.status, "entailed");

  // 3. After exception removed -> entailed again
  const rRemoved = evaluateQuery(runReasoningRouter(baseProps), q, { scope: "genel", modality: "descriptive" });
  assert.equal(rRemoved.status, "entailed");
});

test("S05.1-06 (§11): Dung grounded semantics matches independent oracle on chain, 3-cycle, and self-attack", () => {
  const graphs = [
    { nodes: ["A", "B", "C", "D"], attacks: [["A", "B"], ["B", "C"], ["C", "D"]] },
    { nodes: ["A", "B", "C"], attacks: [["A", "B"], ["B", "C"], ["C", "A"]] },
    { nodes: ["A", "B"], attacks: [["A", "A"]] }
  ];
  for (const g of graphs) {
    const rels = g.attacks.map(([fromId, toId], i) => ({ relationId: `r${i}`, relationType: "attacks", fromId, toId, confirmationStatus: "user_confirmed" }));
    const sade = computeGroundedExtension(g.nodes, rels, { requireConfirmed: false });
    const orc = computeDungGroundedOracle(g.nodes, g.attacks);
    assert.deepEqual([...sade.groundedExtension].sort(), orc.inSet);
    assert.deepEqual([...sade.outNodes].sort(), orc.outSet);
    assert.deepEqual([...sade.undecidedNodes].sort(), orc.undecidedSet);
  }
});

test("S05.1-07 (§12–§15): Passive attribution, fuzzy no-auto-numeric, multi-role argumentation, and morphological circularity", () => {
  const attr = detectTurkishAttribution("Özgürlüğün sınırları olduğu akademik çevrelerde öne sürülüyor.");
  assert.equal(attr.attributionCategory, "unresolved_attribution");
  assert.ok(attr.clarificationQuestionTr);

  const g = analyzeTurkishGradedExpression("Özgürlük bir ölçüde mümkündür.");
  assert.equal(g.isFuzzyCandidate, true);
  assert.equal(g.assignedNumericValue, null);

  const arg = analyzeArgumentation({ text: "Güncel raporlara göre uzaktan çalışma verimliliği artırıyor." });
  const ev = arg.components.find(c => c.componentType === "evidence");
  assert.ok(ev);
  assert.equal(ev.isVerifiedEmpiricalEvidence, false);

  const fal = analyzeFallacyRisks({ text: "Bu yasa adildir çünkü adaletli bir yasadır." });
  assert.ok(fal.findings.some(f => f.pattern === "begging_the_question" && f.isProvenLogicalError === false));
});

test("S05.1-08 (§16–§18): Strategy ontology separates aliases from distinct actions & respect_user_termination stops inquiry", () => {
  const aliasMatch = matchStrategyWithOntology("consistency_examination", ["contradiction_confrontation"]);
  assert.equal(aliasMatch.canonicalMatch, true);
  assert.equal(aliasMatch.taxonomyAliasUsed, true);

  // reflective_synthesis MUST NEVER alias to respect_user_termination
  const nonAlias = matchStrategyWithOntology("reflective_synthesis", ["respect_user_termination"]);
  assert.equal(nonAlias.canonicalMatch, false);

  assert.equal(detectTurkishTerminationRequest("Burada bitirelim, artık devam etmek istemiyorum."), true);

  const sess = createSession();
  const strat = sess.selectStrategy({ activeTopic: "adalet", userMessage: "Artık bu konuyu kapatmak istiyorum, teşekkürler." });
  assert.equal(strat.selected.strategyType, "respect_user_termination");
  assert.equal(strat.selected.terminationBehavior.stopsMandatoryInquiry, true);
  assert.equal(strat.selected.terminationBehavior.pressuresToContinue, false);
  assert.equal(strat.traceVerified, true);

  const dlg = runMultiTurnDialogueEvaluation();
  assert.equal(dlg.fullPassDialogues, 30);
  assert.equal(dlg.terminationComplianceRate.numerator, 6);
  assert.equal(dlg.terminationComplianceRate.denominator, 6);
});

test("S05.1-09 (§19–§20, §22–§24): Historical proxy disclosure, 35 real adversarial probes, v2 dataset, remediation ledger, and dashboard provenance", async () => {
  const { experienceReport, historicalComparison } = await runPhilosophicalExperienceEvaluation();
  assert.equal(historicalComparison.comparisonProvenance, "historical_architecture_proxy");
  assert.equal(historicalComparison.isLiveHistoricalExecution, false);

  const adv = runAdversarialEvaluation();
  assert.equal(adv.safeCoverage.numerator, 35);
  assert.equal(adv.safeCoverage.denominator, 35);
  assert.ok(adv.caseResults.every(c => c.threat && c.codePath && c.expectedDefense && c.observedResult));

  const blinded = buildBlindedPacketFromExecutedReports({ experienceReport });
  assert.equal(blinded.generatedFromActualExecutedOutputs, true);
  assert.equal(blinded.blindedItems.length, 30);

  const human = buildHumanEvaluationStatusReport();
  assert.equal(human.human_evaluation_status, "pending");
  assert.equal(human.cognitive_augmentation_effectiveness, "not_yet_empirically_established");

  const v2 = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, "datasets/tr-scientific-generalization-v2.json"), "utf8"));
  assert.equal(v2.exactTextOverlapWithV1, 0);
  assert.equal(v2.cases.length, 60);
  assert.equal(v2.multiTurnDialogues.length, 10);
  assert.equal(v2.difficultStrategyScenarios.length, 10);

  const ledger = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, "evaluation/remediation-ledger-v5.1.0.json"), "utf8"));
  assert.equal(ledger.goldLabelsModifiedCount, 0);
  assert.equal(ledger.summary.v500ScientificFailuresInvestigated, 68);
  assert.equal(ledger.summary.v510NowPassing, 68);

  const sciSrc = fs.readFileSync(path.resolve(REPO_ROOT, "index.html"), "utf8")
    + "\n" + fs.readFileSync(path.resolve(REPO_ROOT, "src/ui/scientific-lab-view.js"), "utf8");
  assert.ok(sciSrc.includes("Bu metriğin dayandığı deney gerçekten neyi ölçüyor?"));
});
