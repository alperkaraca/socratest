/**
 * Socratest Sprint 06 — Longitudinal Multi-Dialogue Benchmark Runner (§31)
 * Evaluates 20 multi-dialogue scenarios from datasets/tr-longitudinal-dialogues-v1.json,
 * recording actual delivered Socratic questions produced by the implemented engine.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PhilosophicalMemoryRepository,
  createInMemoryStorage
} from "../../src/memory/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

export function runLongitudinalEvaluation() {
  const ds = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, "datasets/tr-longitudinal-dialogues-v1.json"), "utf8"));
  const results = [];

  for (const sc of ds.scenarios) {
    const repo = new PhilosophicalMemoryRepository({
      storage: createInMemoryStorage(),
      accountScope: `acc_${sc.id}`
    });
    repo.setPreferences({
      mode: "local_only",
      saveDialogueSummaries: true,
      savePhilosophicalPositions: true,
      usePriorMemoryInDialogues: true
    });

    const savedA = repo.recordCompletedDialogue({
      dialogueId: `dlg_${sc.id}_A`,
      topic: sc.topicA,
      candidates: [
        {
          originalUserWording: sc.stmtA,
          supportingStatementIds: [`${sc.id}_sA`],
          context: sc.contextA || "genel",
          explicitConfirmation: true
        }
      ]
    });

    if (sc.deleteBeforeB && savedA.acceptedMemories[0]) {
      repo.deletePosition(savedA.acceptedMemories[0].memoryId);
    }
    if (sc.retractBeforeB && savedA.acceptedMemories[0]) {
      repo.retractPosition(savedA.acceptedMemories[0].memoryId);
    }
    if (sc.revokeBeforeB) {
      repo.revokeConsent();
    }

    const plan = repo.planMemoryStrategy({
      currentDialogueId: `dlg_${sc.id}_B`,
      currentTopic: sc.topicB,
      currentText: sc.stmtB,
      currentContext: sc.contextB || "genel",
      originatingQuestionText: sc.originatingQuestionText || "",
      sessionAllowMemory: sc.sessionAllowMemory ?? null
    });

    let passed = plan.usedMemory === sc.expectUsedMemory;
    if (passed && sc.expectUsedMemory) {
      if (sc.expectRelation && plan.relationAnalysis?.relationKind !== sc.expectRelation) passed = false;
      if (sc.expectStrategy && plan.strategyId !== sc.expectStrategy) passed = false;
      if (!plan.deliveredQuestionTr || plan.deliveredQuestionTr.length < 15) passed = false;
    }

    results.push({
      id: sc.id,
      kind: sc.kind,
      passed,
      usedMemory: plan.usedMemory,
      strategyId: plan.strategyId,
      relationKind: plan.relationAnalysis?.relationKind || null,
      deliveredQuestionTr: plan.deliveredQuestionTr
    });
  }

  const passedCount = results.filter(r => r.passed).length;
  return {
    reportType: "socratest_longitudinal_dialogues_evaluation_v1",
    version: "6.0.0",
    provenanceClass: ds.provenanceClass,
    generatedAt: new Date().toISOString(),
    summary: {
      passed: passedCount,
      total: results.length
    },
    failedIds: results.filter(r => !r.passed).map(r => r.id),
    results
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : "evaluation/longitudinal-report.json";
  const report = runLongitudinalEvaluation();
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`Longitudinal Dialogues Eval [tr-longitudinal-dialogues-v1, N=${report.summary.total}] | Passed=${report.summary.passed}/${report.summary.total}`);
}
