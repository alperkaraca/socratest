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
import { detectTurkishTerminationRequest } from "./ontology.js";

function executeStrategyCore(input = {}) {
  const startedAt = Date.now();
  const dialogueState = typeof input.dialogueState?.snapshot === "function" ? input.dialogueState.snapshot() : (input.dialogueState || {});

  // §17 Respect user termination autonomy (explicit flag OR Turkish termination utterance)
  const userRequestedEnd = Boolean(
    dialogueState.sessionPreferences?.userWantsToEndDialogue ||
    input.userWantsToEndDialogue ||
    input.userRequestedTermination ||
    detectTurkishTerminationRequest(input.userMessage || "")
  );
  if (userRequestedEnd) {
    const closeCand = createQuestionCandidate({
      questionId: "q_respect_close",
      strategyType: "respect_user_termination",
      strategyLabelTr: "Kullanıcı Sonlandırma Özerkliği",
      questionText: "Düşüncelerini paylaştığın için teşekkürler. İsteğin üzerine sorgulamayı burada durduruyorum; istersen bu oturumun özetine bakabilir veya oturumu kaydedip kapatabilirsin.",
      rationale: "Kullanıcı diyaloğu sonlandırmak istedi; zorunlu sorgulama durduruldu ve kullanıcı özerkliğine saygı gösterildi.",
      plainUserExplanationTr: "İsteğin doğrultusunda yeni zorunlu soru sormuyorum; karar tamamen sende.",
      groundingRefs: [{ type: "user_preference", id: "user_end_request" }],
      rankingScore: 1,
      selectionStatus: "selected"
    });
    closeCand.terminationBehavior = {
      stopsMandatoryInquiry: true,
      offersOptionalSummary: true,
      pressuresToContinue: false,
      autoStartsNewDialogue: false,
      preservesSaveControl: true
    };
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
      includeSynthesisCandidate: Boolean(input.includeSynthesisCandidate),
      userRequestedTermination: Boolean(input.userRequestedTermination),
      userWantsToEndDialogue: Boolean(input.userWantsToEndDialogue),
      userMessage: input.userMessage || ""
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

/**
 * Determines whether a strategy selection result is grounded in actual session
 * evidence (confirmed propositions, argumentation components, fuzzy candidates/models,
 * or verified reasoning findings) rather than an empty-session synthesis fallback.
 */
export function isActionableLiveStrategy(strategyResult, context = {}) {
  const sel = strategyResult?.selected;
  if (!sel || !sel.questionText) return false;
  if (sel.questionId === "q_respect_close") return true;
  if (sel.strategyType !== "reflective_synthesis") return true;
  const hasSessionEvidence =
    (Array.isArray(context.propositions) && context.propositions.length > 0) ||
    (Array.isArray(context.argumentation?.components) && context.argumentation.components.length > 0) ||
    (Array.isArray(context.fuzzy?.pendingCandidates) && context.fuzzy.pendingCandidates.length > 0) ||
    (Array.isArray(context.fuzzy?.observations) && context.fuzzy.observations.some(o => o.userConfirmed)) ||
    (Array.isArray(context.fuzzy?.conflicts) && context.fuzzy.conflicts.length > 0);
  return Boolean(hasSessionEvidence);
}

/**
 * Binds SADE's deterministic selected strategy question onto a live dialogue node.
 * - Guarantees SADE's selected questionText is the main displayed question in BOTH
 *   local and hybrid modes (even if Gemini returns a different question).
 * - Preserves Gemini's bridge reflection & options when available, or local fallback otherwise.
 * - Attaches auditable sadeStrategyMeta so Developer Diagnostics always matches screen state.
 */
export function applySadeStrategyToDialogueNode(baseNode, strategyResult, options = {}) {
  const node = baseNode ? { ...baseNode } : {
    tag: "SORU · SOKRATİK SORGULAMA",
    reflection: "",
    elenchusBadge: null,
    question: "",
    context: null,
    options: []
  };

  const sel = strategyResult?.selected || null;
  if (!sel || !sel.questionText || !isActionableLiveStrategy(strategyResult, options)) {
    return {
      ...node,
      sadeStrategyMeta: null
    };
  }

  const originalQuestion = String(node.question || "").trim();
  const sadeQuestion = String(sel.questionText).trim();
  const sourceMode = options.sourceMode || "local";
  const geminiQuestionOverridden = sourceMode === "gemini" && Boolean(originalQuestion) && originalQuestion !== sadeQuestion;

  const sadeStrategyMeta = {
    turnId: options.turnId || strategyResult.trace?.dialogueTurnId || "",
    stage: options.stage ?? null,
    questionId: sel.questionId,
    strategyType: sel.strategyType,
    strategyLabelTr: sel.strategyLabelTr || sel.strategyType,
    questionText: sadeQuestion,
    rationale: sel.rationale || "",
    plainUserExplanationTr: sel.plainUserExplanationTr || "",
    groundingRefs: Array.isArray(sel.groundingRefs) ? structuredClone(sel.groundingRefs) : [],
    targetPropositionIds: Array.isArray(sel.targetPropositionIds) ? [...sel.targetPropositionIds] : [],
    targetArgumentId: sel.targetArgumentId || null,
    targetFindingIds: Array.isArray(sel.targetFindingIds) ? [...sel.targetFindingIds] : [],
    rankingScore: sel.rankingScore ?? null,
    traceId: strategyResult.trace?.traceId || "",
    traceVerified: Boolean(strategyResult.traceVerified),
    revisionId: options.revisionId ?? strategyResult.trace?.reasoningSnapshotRevision ?? 0,
    sourceMode,
    geminiQuestionOverridden
  };

  return {
    ...node,
    question: sadeQuestion,
    context: node.context || sel.plainUserExplanationTr || null,
    sadeStrategyMeta
  };
}
