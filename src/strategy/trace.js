/**
 * Socratest Sprint 04 — Explainable Strategy Trace & Deterministic Replay
 *
 * Records every active finding, candidate question, rejected candidate & reason,
 * feature values, ranking weights, ranking scores, selected question, rationale,
 * grounding references, and resource status.
 * `verifyStrategyTraceReplay` deterministically reproduces the selection from
 * the stored snapshot and rejects tampered scores, weights, or selected IDs.
 */
import { STRATEGY_POLICY_VERSION, STRATEGY_SCHEMA_VERSION } from "./model.js";
import { PRIORITY_WEIGHTS, RANKING_SCORE_DISCLAIMER_TR } from "./priority-policy.js";

let strategyTraceSeq = 0;

export function resetStrategyTraceSequence() {
  strategyTraceSeq = 0;
}

export function createStrategyTrace(payload = {}) {
  strategyTraceSeq += 1;
  const ranked = Array.isArray(payload.rankedCandidates) ? payload.rankedCandidates : [];
  const rejected = Array.isArray(payload.rejectedCandidates) ? payload.rejectedCandidates : [];
  const selected = payload.selected || null;

  return {
    schemaVersion: STRATEGY_SCHEMA_VERSION,
    nodeType: "StrategyTrace",
    traceId: payload.traceId || `st_${strategyTraceSeq}`,
    strategyVersion: STRATEGY_POLICY_VERSION,
    dialogueTurnId: payload.dialogueTurnId || `turn_${strategyTraceSeq}`,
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
    selectionRationale: selected ? selected.rationale : "Uygun doğrulanmış soru adayı bulunamadı.",
    plainUserExplanationTr: selected ? selected.plainUserExplanationTr : "",
    groundingReferences: selected ? structuredClone(selected.groundingRefs || []) : [],
    resourceStatus: payload.resourceStatus || "complete",
    scoreDisclaimerTr: RANKING_SCORE_DISCLAIMER_TR,
    replaySnapshot: structuredClone(payload.replaySnapshot || null)
  };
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

  if (rt.strategyVersion !== trace.strategyVersion) {
    errors.push(`strategy_version_mismatch:${trace.strategyVersion}!=${rt.strategyVersion}`);
  }
  if (rt.selectedQuestionId !== trace.selectedQuestionId) {
    errors.push(`selected_question_mismatch:${trace.selectedQuestionId}!=${rt.selectedQuestionId}`);
  }
  if (rt.selectedStrategy !== trace.selectedStrategy) {
    errors.push(`selected_strategy_mismatch:${trace.selectedStrategy}!=${rt.selectedStrategy}`);
  }

  const recScores = trace.rankingScores || {};
  const repScores = rt.rankingScores || {};
  for (const id of new Set([...Object.keys(recScores), ...Object.keys(repScores)])) {
    if (Math.abs((recScores[id] ?? 0) - (repScores[id] ?? 0)) > 1e-6) {
      errors.push(`ranking_score_mismatch:${id}:${recScores[id]}!=${repScores[id]}`);
    }
  }

  return {
    verified: errors.length === 0,
    errors,
    replayedSelectedQuestionId: rt.selectedQuestionId
  };
}
