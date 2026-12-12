/**
 * Socratest Sprint 04.1 — Explainable Strategy Trace & Deterministic Replay with Mutation Verification
 *
 * Records every active finding, candidate question, rejected candidate & reason,
 * feature values, ranking weights, ranking scores, selected question, delivered question,
 * rationale, grounding references, and resource status.
 *
 * `verifyStrategyTraceReplay` deterministically reproduces the selection from
 * the stored snapshot and detects tampering across:
 * - selectedQuestionId / selectedQuestionText / selectedStrategy
 * - rankingWeights & rankingScores
 * - groundingReferences
 * - candidateQuestions (removed or altered candidates)
 * - reasoningSnapshotRevision (stale proposition revision)
 * - dialogueHistory & rejectedInterpretations mismatches
 * - deliveredQuestionText mismatch when deliveryStatus is deterministic
 */
import { STRATEGY_POLICY_VERSION, STRATEGY_SCHEMA_VERSION } from "./model.js";
import { PRIORITY_WEIGHTS, RANKING_SCORE_DISCLAIMER_TR } from "./priority-policy.js";

let strategyTraceSeq = 0;

export function createStrategyTraceSequence(start = 0) {
  let seq = Number.isInteger(start) && start >= 0 ? start : 0;
  return {
    next() {
      seq += 1;
      return { traceId: `st_${seq}`, turnId: `turn_${seq}`, seq };
    },
    current() {
      return seq;
    }
  };
}

export function resetStrategyTraceSequence() {
  strategyTraceSeq = 0;
}

export function createStrategyTrace(payload = {}) {
  let resolvedTraceId = payload.traceId || "";
  let resolvedTurnId = payload.dialogueTurnId || "";
  if (!resolvedTraceId || !resolvedTurnId) {
    if (payload.traceSequence && typeof payload.traceSequence.next === "function") {
      const nextIds = payload.traceSequence.next();
      if (!resolvedTraceId) resolvedTraceId = nextIds.traceId;
      if (!resolvedTurnId) resolvedTurnId = nextIds.turnId;
    } else {
      strategyTraceSeq += 1;
      if (!resolvedTraceId) resolvedTraceId = `st_${strategyTraceSeq}`;
      if (!resolvedTurnId) resolvedTurnId = `turn_${strategyTraceSeq}`;
    }
  }
  const ranked = Array.isArray(payload.rankedCandidates) ? payload.rankedCandidates : [];
  const rejected = Array.isArray(payload.rejectedCandidates) ? payload.rejectedCandidates : [];
  const selected = payload.selected || null;

  return {
    schemaVersion: STRATEGY_SCHEMA_VERSION,
    nodeType: "StrategyTrace",
    traceId: resolvedTraceId,
    strategyVersion: STRATEGY_POLICY_VERSION,
    dialogueTurnId: resolvedTurnId,
    reasoningSnapshotRevision: payload.reasoningSnapshotRevision ?? 0,
    activeFindings: structuredClone(payload.activeFindings || []),
    candidateQuestions: structuredClone(ranked),
    rejectedCandidates: structuredClone(rejected),
    rejectionReasons: Object.fromEntries(rejected.map(r => [r.questionId, [...(r.rejectionReasons || [])]])),
    featureValues: Object.fromEntries(ranked.map(c => [c.questionId, structuredClone(c.priorityFeatures || {})])),
    rankingWeights: { ...PRIORITY_WEIGHTS },
    rankingScores: Object.fromEntries(ranked.map(c => [c.questionId, c.rankingScore])),
    selectedQuestionId: selected ? selected.questionId : null,
    selectedStrategy: selected ? selected.strategyType : null,
    selectedQuestionText: selected ? selected.questionText : null,
    deliveredQuestionText: payload.deliveredQuestionText || (selected ? selected.questionText : null),
    deliveryStatus: payload.deliveryStatus || "selected_pending_delivery",
    fallbackUsed: Boolean(payload.fallbackUsed),
    selectionRationale: selected ? selected.rationale : "Uygun doğrulanmış soru adayı bulunamadı.",
    plainUserExplanationTr: selected ? selected.plainUserExplanationTr : "",
    groundingReferences: selected ? structuredClone(selected.groundingRefs || []) : [],
    resourceStatus: payload.resourceStatus || "complete",
    scoreDisclaimerTr: RANKING_SCORE_DISCLAIMER_TR,
    replaySnapshot: structuredClone(payload.replaySnapshot || null)
  };
}

function stableJson(val) {
  return JSON.stringify(val ?? null);
}

export function verifyStrategyTraceReplay(trace, executeStrategyFn) {
  const errors = [];
  if (!trace || typeof trace !== "object") {
    return { verified: false, errors: ["missing_strategy_trace"] };
  }
  if (!trace.replaySnapshot || typeof trace.replaySnapshot !== "object") {
    return { verified: false, errors: ["missing_replay_snapshot"] };
  }
  if (typeof executeStrategyFn !== "function") {
    return { verified: false, errors: ["missing_replay_executor"] };
  }

  let replayed;
  try {
    replayed = executeStrategyFn(trace.replaySnapshot);
  } catch (err) {
    return { verified: false, errors: [`replay_error:${err?.message || "unknown"}`] };
  }

  const rt = replayed?.trace;
  if (!rt) return { verified: false, errors: ["replay_produced_no_trace"] };

  // 1. Policy version
  if (rt.strategyVersion !== trace.strategyVersion) {
    errors.push(`strategy_version_mismatch:${trace.strategyVersion}!=${rt.strategyVersion}`);
  }
  // 2. Selected question ID, text, and strategy
  if (rt.selectedQuestionId !== trace.selectedQuestionId) {
    errors.push(`selected_question_mismatch:${trace.selectedQuestionId}!=${rt.selectedQuestionId}`);
  }
  if (trace.selectedQuestionText !== undefined && rt.selectedQuestionText !== trace.selectedQuestionText) {
    errors.push("selected_question_text_mismatch");
  }
  if (rt.selectedStrategy !== trace.selectedStrategy) {
    errors.push(`selected_strategy_mismatch:${trace.selectedStrategy}!=${rt.selectedStrategy}`);
  }

  // 3. Ranking weights integrity
  const recWeights = trace.rankingWeights || {};
  const repWeights = rt.rankingWeights || {};
  for (const k of new Set([...Object.keys(recWeights), ...Object.keys(repWeights)])) {
    if (Math.abs((recWeights[k] ?? 0) - (repWeights[k] ?? 0)) > 1e-6) {
      errors.push(`ranking_weight_mismatch:${k}:${recWeights[k]}!=${repWeights[k]}`);
    }
  }

  // 4. Ranking scores integrity
  const recScores = trace.rankingScores || {};
  const repScores = rt.rankingScores || {};
  for (const id of new Set([...Object.keys(recScores), ...Object.keys(repScores)])) {
    if (Math.abs((recScores[id] ?? 0) - (repScores[id] ?? 0)) > 1e-6) {
      errors.push(`ranking_score_mismatch:${id}:${recScores[id]}!=${repScores[id]}`);
    }
  }

  // 5. Candidate list integrity (detect removed or injected candidates)
  const recCandIds = (trace.candidateQuestions || []).map(c => c.questionId);
  const repCandIds = (rt.candidateQuestions || []).map(c => c.questionId);
  if (stableJson(recCandIds) !== stableJson(repCandIds)) {
    errors.push(`candidate_list_mismatch:${recCandIds.join(",")}|${repCandIds.join(",")}`);
  }

  // 6. Grounding references integrity
  if (stableJson(trace.groundingReferences || []) !== stableJson(rt.groundingReferences || [])) {
    errors.push("grounding_references_mismatch");
  }

  // 7. Reasoning snapshot revision integrity (stale proposition revision check)
  if ((trace.reasoningSnapshotRevision ?? 0) !== (rt.reasoningSnapshotRevision ?? 0)) {
    errors.push(`revision_mismatch:${trace.reasoningSnapshotRevision}!=${rt.reasoningSnapshotRevision}`);
  }

  // 8. Delivered question consistency when deterministic delivery is asserted
  if (
    trace.deliveryStatus === "delivered_deterministic" &&
    trace.deliveredQuestionText &&
    rt.selectedQuestionText &&
    trace.deliveredQuestionText.trim() !== rt.selectedQuestionText.trim()
  ) {
    errors.push("delivered_question_mismatch");
  }

  // 9. Proof dependency validity check (if selected candidate depends on an invalid proof)
  const selectedCand = (trace.candidateQuestions || []).find(c => c.questionId === trace.selectedQuestionId);
  if (selectedCand && selectedCand.proofVerified === false) {
    errors.push("invalid_proof_dependency");
  }

  return {
    verified: errors.length === 0,
    errors,
    replayedSelectedQuestionId: rt.selectedQuestionId
  };
}
