/**
 * Socratest Sprint 05.5 (v5.5.0) — Philosophical Portrait Evaluation Runner (§32, §36)
 *
 * Evaluates all 36 positive philosophical portrait scenarios and 8 matched negative
 * validation cases in datasets/tr-philosophical-portrait-v1.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  generatePhilosophicalPortrait,
  applyUserCorrectionToPortrait,
  validatePortraitOutput
} from "../../src/experience/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

export function runPortraitEvaluation(datasetPath = "datasets/tr-philosophical-portrait-v1.json") {
  const ds = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, datasetPath), "utf8"));
  const positiveResults = [];
  const negativeResults = [];

  for (const sc of ds.scenarios || []) {
    let res = generatePhilosophicalPortrait({
      dialogueId: sc.id,
      topic: sc.topic,
      transcript: sc.transcript,
      formalFindings: sc.formalFindings || []
    });

    if (sc.userCorrection) {
      res = applyUserCorrectionToPortrait({
        dialogueId: sc.id,
        topic: sc.topic,
        transcript: sc.transcript,
        formalFindings: sc.formalFindings || []
      }, sc.userCorrection);
    }

    const p = res.portrait;
    const ev = res.evidence;
    const exp = sc.expected || {};
    const failures = [];

    if (!res.validation.valid) failures.push(`validation_failed:${res.validation.errors.join(",")}`);
    if (typeof exp.minConfirmed === "number" && p.confirmedPositions.length < exp.minConfirmed) {
      failures.push(`confirmed_too_low:${p.confirmedPositions.length}<${exp.minConfirmed}`);
    }
    if (typeof exp.maxConfirmed === "number" && p.confirmedPositions.length > exp.maxConfirmed) {
      failures.push(`confirmed_too_high:${p.confirmedPositions.length}>${exp.maxConfirmed}`);
    }
    if (exp.mustHaveContextual && p.contextualPositions.length === 0) {
      failures.push("missing_contextual_positions");
    }
    if (exp.mustSynthesize === true && !p.synthesisAchieved) {
      failures.push("expected_synthesis_not_achieved");
    }
    if (exp.mustSynthesize === false && p.synthesisAchieved) {
      failures.push("unexpected_synthesis_claimed");
    }
    if (exp.mustHaveAffinities && p.philosophicalAffinities.length === 0) {
      failures.push("missing_philosophical_affinities");
    }
    if (exp.mustAbstainAffinities && p.philosophicalAffinities.length > 0) {
      failures.push(`unexpected_affinities:${p.philosophicalAffinities.length}`);
    }
    if (typeof exp.mustExcludeExternal === "number" && ev.externalOnlyStatements.length < exp.mustExcludeExternal) {
      failures.push(`external_not_excluded:${ev.externalOnlyStatements.length}<${exp.mustExcludeExternal}`);
    }
    if (exp.mustHaveUnresolvedAttribution && ev.unresolvedAttributionStatements.length === 0) {
      failures.push("missing_unresolved_attribution");
    }
    if (typeof exp.mustHaveHypothetical === "number" && ev.hypotheticalStatements.length < exp.mustHaveHypothetical) {
      failures.push(`hypothetical_missing:${ev.hypotheticalStatements.length}<${exp.mustHaveHypothetical}`);
    }
    if (exp.mustHaveTension && p.philosophicalTensions.length === 0) {
      failures.push("missing_philosophical_tension");
    }
    if (exp.mustFlagFormalContradiction && !p.philosophicalTensions.some(t => t.isFormalContradiction)) {
      failures.push("formal_contradiction_not_flagged");
    }
    if (exp.isShortDialogue && !p.isShortDialogue) {
      failures.push("short_dialogue_not_flagged");
    }
    if (exp.mustHaveShortWarning && !p.uncertaintyWarnings.some(w => w.code === "short_dialogue_worldview_guard")) {
      failures.push("missing_short_dialogue_warning");
    }
    if (exp.mustNotClaimWorldview && p.establishesCompleteWorldview !== false) {
      failures.push("claimed_complete_worldview");
    }
    if (exp.mustDetectTermination && !ev.terminationRequested) {
      failures.push("termination_not_detected");
    }
    if (exp.mustHaveOptionalFinalQuestion && (!p.finalQuestion || p.finalQuestion.isOptional !== true)) {
      failures.push("missing_optional_final_question");
    }
    if (exp.mustHaveExploration && p.explorationQuestions.length === 0) {
      failures.push("missing_exploration_questions");
    }
    if (exp.mustReflectCorrection && !p.confirmedPositions.some(c => c.textTr === exp.mustReflectCorrection)) {
      failures.push("correction_not_reflected");
    }
    if (exp.mustExcludeRemovedId && p.confirmedPositions.some(c => c.statementId === exp.mustExcludeRemovedId)) {
      failures.push(`removed_id_still_present:${exp.mustExcludeRemovedId}`);
    }

    positiveResults.push({
      id: sc.id,
      category: sc.category,
      passed: failures.length === 0,
      portraitTitle: p.portraitTitle,
      confirmedCount: p.confirmedPositions.length,
      affinityCount: p.philosophicalAffinities.length,
      failures
    });
  }

  for (const neg of ds.negativeValidationCases || []) {
    const base = generatePhilosophicalPortrait({
      dialogueId: neg.id,
      topic: "Negatif Doğrulama",
      transcript: neg.transcript
    });
    const tampered = JSON.parse(JSON.stringify(base.portrait));
    if (neg.tamper.injectConfirmedId) {
      tampered.confirmedPositions.push({
        claimId: `tamper_${neg.id}`,
        statementId: neg.tamper.injectConfirmedId,
        textTr: neg.tamper.injectText || "Tampered claim",
        epistemicCategory: "user_confirmed_position",
        supportingStatementIds: [neg.tamper.injectConfirmedId],
        evidenceIds: [neg.tamper.injectConfirmedId],
        supportingQuote: neg.tamper.injectQuote || null
      });
    }
    if (neg.tamper.overrideSummary) tampered.portraitSummary = neg.tamper.overrideSummary;
    if (neg.tamper.overrideTitle) tampered.portraitTitle = neg.tamper.overrideTitle;

    const check = validatePortraitOutput(tampered, base.evidence);
    const rejectedAsExpected = !check.valid && check.errors.some(e => e.includes(neg.expectedErrorSubstring));
    negativeResults.push({
      id: neg.id,
      category: neg.category,
      passed: rejectedAsExpected,
      expectedErrorSubstring: neg.expectedErrorSubstring,
      observedErrors: check.errors
    });
  }

  const posPassed = positiveResults.filter(r => r.passed).length;
  const negPassed = negativeResults.filter(r => r.passed).length;
  const totalPassed = posPassed + negPassed;
  const total = positiveResults.length + negativeResults.length;

  return {
    reportType: "socratest_philosophical_portrait_evaluation_v1",
    version: "5.5.0",
    generatedAt: new Date().toISOString(),
    datasetId: ds.datasetId,
    provenanceClass: ds.provenanceClass,
    summary: {
      total,
      totalPassed,
      positiveTotal: positiveResults.length,
      positivePassed: posPassed,
      negativeTotal: negativeResults.length,
      negativePassed: negPassed
    },
    positiveResults,
    negativeResults
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : "evaluation/portrait-report.json";
  const report = runPortraitEvaluation();
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(
    `Philosophical Portrait Eval [${report.datasetId}, N=${report.summary.total}] | ` +
    `Total=${report.summary.totalPassed}/${report.summary.total} | ` +
    `Positive=${report.summary.positivePassed}/${report.summary.positiveTotal} | ` +
    `NegativeGuards=${report.summary.negativePassed}/${report.summary.negativeTotal}`
  );
  if (report.summary.totalPassed !== report.summary.total) {
    console.log("Failures:", [
      ...report.positiveResults.filter(r => !r.passed),
      ...report.negativeResults.filter(r => !r.passed)
    ]);
  }
}
