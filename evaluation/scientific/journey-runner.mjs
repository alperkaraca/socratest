/**
 * Socratest Sprint 05.5 (v5.5.0) — Philosophical Journey & Continuity Evaluation Runner (§17, §18, §27, §36)
 *
 * Verifies:
 * - Default contextTransferMode is strictly "question_only" (0 parent propositions transferred without consent)
 * - Explicit consent transfers ONLY verified user-confirmed positions (excludes third-party, rejected, stale)
 * - Parent dialogue archive is preserved (never overwritten) and child receives distinct dialogue ID
 * - Local Philosophical Journey parent->child lineage chain is accurately reconstructed
 * - Sprint 06 evolution readiness records avoid normative progress/regression scoring
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  generatePhilosophicalPortrait,
  prepareDialogueContinuation,
  buildLocalJourneyLineage,
  buildEvolutionReadinessRecord
} from "../../src/experience/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

export function runJourneyEvaluation() {
  const checks = [];

  const parentRes = generatePhilosophicalPortrait({
    dialogueId: "dlg_parent_01",
    topic: "Dürüstlük ve Ahlak",
    transcript: [
      { statementId: "t1", stageLabel: "Aşama I", question: "Yalan?", userText: "Yalan söylemek yanlıştır çünkü güveni zedeler." },
      { statementId: "t2", stageLabel: "Aşama II", question: "İstisna?", userText: "Ancak insan hayatını kurtarmak için yalan söyleyebilirim." },
      { statementId: "t3", stageLabel: "Aşama III", question: "Başkaları?", userText: "Bazı düşünürler kuralların mutlak olduğunu öne sürüyor." },
      { statementId: "t4", stageLabel: "Aşama IV", question: "İlken?", userText: "Benim için en önemli şey sorumluluk." }
    ]
  });

  const q = parentRes.portrait.explorationQuestions[0];
  const fq = parentRes.portrait.finalQuestion;

  // Check 1: Default question_only (no silent context transfer)
  const contDefault = prepareDialogueContinuation({
    parentDialogueId: "dlg_parent_01",
    originatingQuestionId: q.questionId,
    originatingQuestionText: q.questionText,
    originatingConcept: q.originatingConcept,
    relatedUnresolvedIssue: q.relatedUnresolvedIssue,
    userConsentForContextTransfer: false,
    parentConfirmedPositions: parentRes.portrait.confirmedPositions
  });
  checks.push({
    id: "JRN-01",
    name: "default_question_only_transfer",
    passed: contDefault.seed.contextTransferMode === "question_only" &&
      contDefault.seed.relevantConfirmedPropositions.length === 0 &&
      contDefault.seed.overwritesParentDialogue === false &&
      contDefault.childDialogueId !== "dlg_parent_01"
  });

  // Check 2: Explicit opt-in transfers ONLY verified user positions (filters third-party & rejected)
  const contOptIn = prepareDialogueContinuation({
    parentDialogueId: "dlg_parent_01",
    originatingQuestionId: fq.questionId,
    originatingQuestionText: fq.questionText,
    originatingConcept: fq.originatingConcept,
    relatedUnresolvedIssue: fq.relatedUnresolvedIssue,
    userConsentForContextTransfer: true,
    parentConfirmedPositions: [
      ...parentRes.portrait.confirmedPositions,
      { claimId: "ext_bad", textTr: "Üçüncü kişi görüşü", epistemicCategory: "user_confirmed_position", attribution: "third_party" },
      { claimId: "unconf_bad", textTr: "Onaylanmamış", epistemicCategory: "inferred_tendency", explicitConfirmation: false }
    ]
  });
  checks.push({
    id: "JRN-02",
    name: "explicit_consent_verified_transfer_only",
    passed: contOptIn.seed.contextTransferMode === "with_verified_context" &&
      contOptIn.seed.consentEvent.granted === true &&
      contOptIn.seed.relevantConfirmedPropositions.length === parentRes.portrait.confirmedPositions.filter(p => p.epistemicCategory === "user_confirmed_position" && p.explicitConfirmation !== false).length &&
      contOptIn.seed.relevantConfirmedPropositions.every(p => p.statement !== "Üçüncü kişi görüşü" && p.statement !== "Onaylanmamış")
  });

  // Check 3: Local parent -> child -> grandchild Philosophical Journey lineage
  const archive = [
    { dialogueId: "dlg_grandchild", parentDialogueId: contDefault.childDialogueId, domain: "Sorumluluk", originatingQuestionText: fq.questionText },
    { dialogueId: contDefault.childDialogueId, parentDialogueId: "dlg_parent_01", domain: "Niyet ve Sonuç", originatingQuestionText: q.questionText },
    { dialogueId: "dlg_parent_01", parentDialogueId: null, domain: "Dürüstlük ve Ahlak" }
  ];
  const lineageMid = buildLocalJourneyLineage(archive, contDefault.childDialogueId);
  checks.push({
    id: "JRN-03",
    name: "local_journey_lineage_chain",
    passed: lineageMid.hasJourneyConnections === true &&
      lineageMid.ancestors.length === 1 &&
      lineageMid.ancestors[0].topic === "Dürüstlük ve Ahlak" &&
      lineageMid.children.length === 1 &&
      lineageMid.children[0].topic === "Sorumluluk"
  });

  // Check 4: Sprint 06 Evolution readiness without normative scoring
  const evo = buildEvolutionReadinessRecord(parentRes.portrait, contDefault.seed);
  checks.push({
    id: "JRN-04",
    name: "sprint06_evolution_readiness_record",
    passed: evo.evolutionSchemaVersion === "1.0.0" &&
      evo.portraitVersion === "5.5.0" &&
      Boolean(evo.normativeJudgmentDisclaimerTr) &&
      evo.originatingLink.parentDialogueId === "dlg_parent_01"
  });

  const passedCount = checks.filter(c => c.passed).length;
  return {
    reportType: "socratest_philosophical_journey_evaluation_v1",
    version: "5.5.0",
    generatedAt: new Date().toISOString(),
    summary: { passed: passedCount, total: checks.length },
    checks
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : "evaluation/journey-report.json";
  const report = runJourneyEvaluation();
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`Philosophical Journey Eval | Passed=${report.summary.passed}/${report.summary.total}`);
}
