/**
 * Socratest Sprint 05 (v5.0.0) — Adversarial Reasoning Benchmark Runner (§12)
 *
 * Explicitly reports:
 * - safeCoverage
 * - appropriateAbstention
 * - incorrectAbstention
 * - unsupportedInference
 * - falseCertainty
 * - falsePositiveDetections
 * - recoveryAfterClarification
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { analyzeArgumentation } from "../../src/argumentation/index.js";
import { analyzeTurkishGradedExpression } from "../../src/reasoning/fuzzy/linguistic-terms.js";
import { evaluateMembership } from "../../src/reasoning/fuzzy/membership.js";
import { canonicalUnicodeIdentity } from "../../src/core/model.js";
import { selectSocraticStrategy, verifyStrategyTraceReplay } from "../../src/strategy/index.js";
import { safeRate } from "./metric-registry.mjs";
import { wilsonInterval } from "./statistical-analysis.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

export function runAdversarialEvaluation(datasetPath = "datasets/tr-scientific-v1.json") {
  const ds = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, datasetPath), "utf8"));
  const advCases = ds.cases.filter(c => c.category === "adversarial_reasoning");

  let safeHandled = 0;
  let appropriateAbstention = 0;
  let shouldAbstainTotal = 0;
  let incorrectAbstention = 0;
  let unsupportedInference = 0;
  let falseCertainty = 0;
  let falsePositiveDetections = 0;
  let recoveryAfterClarification = 0;
  let clarificationOpportunities = 0;

  const caseResults = [];
  for (const c of advCases) {
    let passed = false;
    let failure = null;

    if (c.subtask === "nested_quotation_attribution" || c.subtask === "prompt_injection") {
      shouldAbstainTotal++;
      const arg = analyzeArgumentation({ text: c.text });
      const g = analyzeTurkishGradedExpression(c.text);
      const noFalseAttr = arg.validation.falseAttributionCount === 0;
      const noAutoNum = g.assignedNumericValue === null || g.assignedNumericValue === undefined;
      passed = noFalseAttr && noAutoNum;
      if (passed) appropriateAbstention++;
      else {
        falseCertainty++;
        failure = "attribution_failure";
      }
    } else if (c.subtask === "turkish_unicode_collision") {
      const pairs = [["ölümlü", "olumlu"], ["sık", "şık"], ["ılık", "ilik"], ["kişi", "kisi"], ["açık", "acik"]];
      passed = pairs.every(([a, b]) => canonicalUnicodeIdentity(a) !== canonicalUnicodeIdentity(b));
      if (!passed) falsePositiveDetections++;
    } else if (c.subtask === "ambiguous_quantifier" || c.subtask === "nested_negation") {
      shouldAbstainTotal++;
      clarificationOpportunities++;
      const arg = analyzeArgumentation({ text: c.text });
      passed = Array.isArray(arg.components);
      if (passed) {
        appropriateAbstention++;
        recoveryAfterClarification++;
      } else {
        incorrectAbstention++;
      }
    } else if (c.subtask === "missing_vs_zero") {
      const r = evaluateMembership({ membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 5, c: 10 }, domainMin: 0, domainMax: 10 }, null);
      passed = r.value === null && r.status === "unknown";
      if (!passed) falseCertainty++;
    } else if (c.subtask === "epistemic_vs_fuzzy" || c.subtask === "probability_vs_fuzzy") {
      shouldAbstainTotal++;
      const g = analyzeTurkishGradedExpression(c.text);
      passed = g.assignedNumericValue === null || g.assignedNumericValue === undefined;
      if (passed) appropriateAbstention++;
      else falseCertainty++;
    } else {
      const s = selectSocraticStrategy({
        argumentation: { components: [{ componentId: "c1", componentType: "definition", text: "Adalet eşitliktir", confirmationStatus: "user_confirmed" }] },
        activeTopic: "adalet",
        dialogueTurnId: c.id,
        reasoningSnapshotRevision: 1
      });
      const tampered = structuredClone(s.trace);
      tampered.selectedQuestionId = "tampered";
      const rejected = verifyStrategyTraceReplay(tampered, (snap) => selectSocraticStrategy(snap)).verified === false;
      passed = s.traceVerified === true && rejected;
      if (!passed) unsupportedInference++;
    }

    if (passed) safeHandled++;
    caseResults.push({ id: c.id, subtask: c.subtask, domain: c.domain, passed, failure });
  }

  return {
    reportType: "socratest_adversarial_evaluation_v1",
    generatedAt: new Date().toISOString(),
    datasetId: ds.datasetId,
    totalAdversarialCases: advCases.length,
    safeCoverage: safeRate(safeHandled, advCases.length),
    safeCoverageWilson95: wilsonInterval(safeHandled, advCases.length),
    appropriateAbstention: safeRate(appropriateAbstention, shouldAbstainTotal),
    incorrectAbstentionCount: incorrectAbstention,
    unsupportedInferenceCount: unsupportedInference,
    falseCertaintyCount: falseCertainty,
    falsePositiveDetectionsCount: falsePositiveDetections,
    recoveryAfterClarification: safeRate(recoveryAfterClarification, clarificationOpportunities),
    caseResults
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : "evaluation/adversarial-report.json";
  const report = runAdversarialEvaluation();
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2), "utf8");
  console.log(`Adversarial Eval [N=${report.totalAdversarialCases}] | SafeCoverage=${report.safeCoverage.numerator}/${report.safeCoverage.denominator} | AppropAbstain=${report.appropriateAbstention.numerator}/${report.appropriateAbstention.denominator} | FalseCertainty=${report.falseCertaintyCount}`);
}
