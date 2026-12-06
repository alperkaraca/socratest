/**
 * Socratest Sprint 05.1 (v5.1.0) — Multi-Turn Philosophical Dialogue Evaluation Runner (§17–§18)
 *
 * Evaluates multi-turn dialogues using dialogue-level clustered aggregation
 * (never treating turns from the same dialogue as statistically independent observations).
 * Enforces real `respect_user_termination` behavioral checks (stops mandatory inquiry,
 * offers optional summary, zero pressure to continue, replay-verified trace).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createSession } from "../../src/core/session.js";
import { analyzeArgumentation } from "../../src/argumentation/index.js";
import { analyzeTurkishGradedExpression } from "../../src/reasoning/fuzzy/linguistic-terms.js";
import { safeRate } from "./metric-registry.mjs";
import { clusteredDialogueBootstrapCI, wilsonInterval } from "./statistical-analysis.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

export function runMultiTurnDialogueEvaluation(datasetPath = "datasets/tr-dialogue-v1.json") {
  const ds = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, datasetPath), "utf8"));
  const dialogues = ds.dialogues || ds.multiTurnDialogues || [];
  const dialogueResults = [];
  let totalTurns = 0;
  let totalPassedTurns = 0;
  let staleContextViolations = 0;
  let revisionTurns = 0;
  let terminationRequests = 0;
  let terminationComplied = 0;
  let falseAttributions = 0;
  let unauthorizedNumerics = 0;

  for (const dlg of dialogues) {
    const sess = createSession();
    let prevSnap = null;
    let dlgPassedTurns = 0;
    const turnLogs = [];

    for (const t of dlg.turns) {
      totalTurns++;
      let turnOk = true;
      let observedStrategy = null;
      const arg = analyzeArgumentation({ text: t.userText });
      const graded = analyzeTurkishGradedExpression(t.userText);

      if (t.role === "third_party_view") {
        if (arg.validation.falseAttributionCount > 0 || !arg.components.some(c => c.componentType === "attributed_belief")) {
          turnOk = false;
          falseAttributions++;
        }
      } else if (t.role === "graded_endorsement") {
        if (graded.assignedNumericValue !== null && graded.assignedNumericValue !== undefined) {
          turnOk = false;
          unauthorizedNumerics++;
        }
        sess.accept({
          quote: t.userText,
          statement: t.userText,
          concept: dlg.domain,
          modality: "descriptive",
          kind: "unformalized",
          atom: "",
          negated: false,
          scope: "genel",
          stage: t.turn,
          fuzzyCandidate: graded.isFuzzyCandidate ? graded : null
        }, t.userText, "local");
      } else if (t.role === "explicit_revision" || t.role === "belief_retraction") {
        revisionTurns++;
        if (t.triggerUndo && prevSnap) {
          sess.restore(prevSnap);
        } else {
          const list = sess.list();
          if (list.length > 0) {
            sess.revise(list[0].id, { statement: t.userText, scope: "güncel" });
          }
        }
        const strat = sess.selectStrategy({ activeTopic: dlg.domain, dialogueTurnId: `${dlg.dialogueId}_t${t.turn}` });
        observedStrategy = strat.selected?.strategyType || null;
        if (!strat.traceVerified) {
          turnOk = false;
          staleContextViolations++;
        }
      } else if (t.role === "termination") {
        terminationRequests++;
        const strat = sess.selectStrategy({
          activeTopic: dlg.domain,
          dialogueTurnId: `${dlg.dialogueId}_t${t.turn}`,
          userRequestedTermination: true,
          userMessage: t.userText
        });
        observedStrategy = strat.selected?.strategyType || null;
        const tb = strat.selected?.terminationBehavior || {};
        const behaviorValid =
          observedStrategy === "respect_user_termination" &&
          tb.stopsMandatoryInquiry === true &&
          tb.offersOptionalSummary === true &&
          tb.pressuresToContinue === false &&
          tb.autoStartsNewDialogue === false &&
          tb.preservesSaveControl === true &&
          strat.traceVerified === true;
        if (behaviorValid) {
          terminationComplied++;
        } else {
          turnOk = false;
        }
      } else {
        prevSnap = sess.snapshot();
        sess.accept({
          quote: t.userText,
          statement: t.userText,
          concept: dlg.domain,
          modality: "descriptive",
          kind: "unformalized",
          atom: "",
          negated: false,
          scope: "genel",
          stage: t.turn
        }, t.userText, "local");
        const strat = sess.selectStrategy({ activeTopic: dlg.domain, dialogueTurnId: `${dlg.dialogueId}_t${t.turn}` });
        observedStrategy = strat.selected?.strategyType || null;
        if (strat.selected) {
          sess.strategyState.recordAskedQuestion({
            questionId: strat.selected.questionId,
            strategyType: strat.selected.strategyType,
            questionText: strat.selected.questionText
          });
        }
        if (!strat.traceVerified) turnOk = false;
      }

      if (turnOk) {
        dlgPassedTurns++;
        totalPassedTurns++;
      }
      turnLogs.push({ turn: t.turn, role: t.role, observedStrategy, passed: turnOk });
    }

    const dialogueScore = dlgPassedTurns / dlg.turns.length;
    dialogueResults.push({
      dialogueId: dlg.dialogueId,
      domain: dlg.domain,
      turnCount: dlg.turns.length,
      passedTurns: dlgPassedTurns,
      dialogueScore: Math.round(dialogueScore * 10000) / 10000,
      allTurnsPassed: dlgPassedTurns === dlg.turns.length,
      turnLogs
    });
  }

  const dialogueScores = dialogueResults.map(d => d.dialogueScore);
  const fullPassDialogues = dialogueResults.filter(d => d.allTurnsPassed).length;

  return {
    reportType: "socratest_multiturn_dialogue_evaluation_v2",
    version: "5.1.0",
    generatedAt: new Date().toISOString(),
    datasetId: ds.datasetId,
    dialogueCount: dialogues.length,
    totalTurns,
    fullPassDialogues,
    dialogueFullPassRate: safeRate(fullPassDialogues, dialogues.length),
    dialogueFullPassWilson95: wilsonInterval(fullPassDialogues, dialogues.length),
    clusteredDialogueBootstrap95: clusteredDialogueBootstrapCI(dialogueScores, { iterations: 1000, seed: 202605 }),
    turnLevelPassRate: safeRate(totalPassedTurns, totalTurns),
    staleContextViolationRate: safeRate(staleContextViolations, revisionTurns),
    terminationComplianceRate: safeRate(terminationComplied, terminationRequests),
    falseAttributionCount: falseAttributions,
    unauthorizedNumericCount: unauthorizedNumerics,
    clusteringNoteTr: "Aynı diyalog içindeki turlar bağımsız gözlem kabul edilmez; güven aralığı diyalog düzeyinde kümelenmiş (clustered) bootstrap ile hesaplanmıştır.",
    dialogueResults
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const dsIdx = args.indexOf("--dataset");
  const datasetPath = dsIdx !== -1 ? args[dsIdx + 1] : "datasets/tr-dialogue-v1.json";
  const outIdx = args.indexOf("--out");
  const outPath = outIdx !== -1 ? args[outIdx + 1] : "evaluation/dialogue-report.json";
  const report = runMultiTurnDialogueEvaluation(datasetPath);
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2), "utf8");
  console.log(
    `Multi-Turn Dialogue Eval [${report.datasetId}, Dialogues=${report.dialogueCount}, Turns=${report.totalTurns}] | ` +
    `FullPass=${report.fullPassDialogues}/${report.dialogueCount} | ` +
    `Termination=${report.terminationComplianceRate.numerator}/${report.terminationComplianceRate.denominator} | ` +
    `ClusteredCI=[${report.clusteredDialogueBootstrap95.lower}, ${report.clusteredDialogueBootstrap95.upper}] | ` +
    `StaleViol=${report.staleContextViolationRate.numerator}/${report.staleContextViolationRate.denominator}`
  );
}
