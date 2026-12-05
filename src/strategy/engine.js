/**
 * Socratest Sprint 04 — Dialectical Strategy Engine Orchestrator
 *
 * Pure deterministic selection function that can run:
 * 1. In active user dialogue (grounded in verified SADE reasoning + Argument Intelligence)
 * 2. In Guided Concept Laboratory's Socratic Decision Impact Preview (100% isolated sandbox!)
 *
 * Respects user autonomy: if the user requests to end the dialogue or change topic,
 * honors it immediately without pushing further interrogation.
 */
import { STRATEGY_LIMITS, createQuestionCandidate } from "./model.js";
import { generateQuestionCandidates } from "./candidate-generator.js";
import { rankQuestionCandidates } from "./ranking.js";
import { createStrategyTrace, verifyStrategyTraceReplay } from "./trace.js";

function executeStrategyCore(input = {}) {
  const startedAt = Date.now();
  const dialogueState = typeof input.dialogueState?.snapshot === "function" ? input.dialogueState.snapshot() : (input.dialogueState || {});

  // Respect user autonomy if user wants to end dialogue
  if (dialogueState.sessionPreferences?.userWantsToEndDialogue) {
    const closeCand = createQuestionCandidate({
      questionId: "q_respect_close",
      strategyType: "reflective_synthesis",
      questionText: "Düşüncelerini paylaştığın için teşekkürler. İstersen burada durabilir ya da hazır olduğunda farklı bir kavramla devam edebiliriz.",
      rationale: "Kullanıcı diyaloğu sonlandırmak istedi; kullanıcı özerkliğine saygı gösterildi.",
      plainUserExplanationTr: "İsteğin doğrultusunda sorgulamayı sonlandırıyorum.",
      groundingRefs: [{ type: "user_preference", id: "user_end_request" }],
      rankingScore: 1,
      selectionStatus: "selected"
    });
    const trace = createStrategyTrace({
      dialogueTurnId: input.dialogueTurnId,
      reasoningSnapshotRevision: input.reasoningSnapshotRevision ?? 0,
      activeFindings: ["user_requested_end"],
      rankedCandidates: [closeCand],
      rejectedCandidates: [],
      selected: closeCand,
      resourceStatus: "complete",
      replaySnapshot: {
      argumentation: input.argumentation || null,
      semantic: input.semantic || null,
      reasoning: input.reasoning ? {
        contradictions: input.reasoning.contradictions || [],
        deonticFindings: input.reasoning.deonticFindings || [],
        derived: input.reasoning.derived || [],
        defeated: input.reasoning.defeated || [],
        fuzzy: input.reasoning.fuzzy || null
      } : null,
      fuzzy: input.fuzzy || input.reasoning?.fuzzy || null,
      propositions: Array.isArray(input.propositions) ? input.propositions : [],
      dialogueState: typeof input.dialogueState?.snapshot === "function" ? input.dialogueState.snapshot() : (input.dialogueState || {}),
      activeTopic: input.activeTopic || "",
      dialogueTurnId: input.dialogueTurnId || "",
      reasoningSnapshotRevision: input.reasoningSnapshotRevision ?? 0,
      customCandidates: Array.isArray(input.customCandidates) ? input.customCandidates : undefined,
      includeSynthesisCandidate: Boolean(input.includeSynthesisCandidate)
    }
    });
    return {
      status: "complete",
      selected: closeCand,
      rankedCandidates: [closeCand],
      rejectedCandidates: [],
      trace,
      elapsedMs: Date.now() - startedAt
    };
  }

  const baseCandidates = Array.isArray(input.customCandidates) && input.customCandidates.length > 0
    ? input.customCandidates.slice(0, STRATEGY_LIMITS.MAX_QUESTION_CANDIDATES)
    : generateQuestionCandidates(input);

  const { selected, rankedCandidates, rejectedCandidates } = rankQuestionCandidates(
    baseCandidates,
    dialogueState
  );

  const activeFindings = [
    ...(input.argumentation?.toulmin || []).map(t => `toulmin:${t.argumentId}`),
    ...(input.argumentation?.fallacies?.findings || []).map(f => `risk:${f.findingId}`),
    ...(input.fuzzy?.conflicts || input.reasoning?.fuzzy?.conflicts || []).map(c => `fuzzy:${c.conflictType}:${c.conceptId}`),
    ...(input.reasoning?.contradictions || []).map(c => `contradiction:${c.id || "c"}`)
  ];

  const elapsedMs = Date.now() - startedAt;
  const resourceStatus = elapsedMs > STRATEGY_LIMITS.MAX_COMPUTATION_DURATION_MS
    ? "resource_limit"
    : "complete";

  const trace = createStrategyTrace({
    dialogueTurnId: input.dialogueTurnId,
    reasoningSnapshotRevision: input.reasoningSnapshotRevision ?? 0,
    activeFindings,
    rankedCandidates,
    rejectedCandidates,
    selected,
    resourceStatus,
    replaySnapshot: {
      argumentation: input.argumentation || null,
      semantic: input.semantic || null,
      reasoning: input.reasoning ? {
        contradictions: input.reasoning.contradictions || [],
        deonticFindings: input.reasoning.deonticFindings || [],
        derived: input.reasoning.derived || [],
        defeated: input.reasoning.defeated || [],
        fuzzy: input.reasoning.fuzzy || null
      } : null,
      fuzzy: input.fuzzy || input.reasoning?.fuzzy || null,
      propositions: Array.isArray(input.propositions) ? input.propositions : [],
      dialogueState,
      activeTopic: input.activeTopic || "",
      dialogueTurnId: input.dialogueTurnId || "",
      reasoningSnapshotRevision: input.reasoningSnapshotRevision ?? 0,
      customCandidates: Array.isArray(input.customCandidates) ? input.customCandidates : undefined,
      includeSynthesisCandidate: Boolean(input.includeSynthesisCandidate)
    }
  });

  return {
    status: resourceStatus,
    selected,
    rankedCandidates,
    rejectedCandidates,
    trace,
    elapsedMs
  };
}

export function selectSocraticStrategy(input = {}) {
  const result = executeStrategyCore(input);
  const replay = verifyStrategyTraceReplay(result.trace, executeStrategyCore);
  return {
    ...result,
    traceVerified: replay.verified,
    replayCheck: replay
  };
}
