/**
 * Socratest Sprint 04 — Deterministic Question Ranking & Tie-Breaking
 *
 * 1. Applies hard constraints BEFORE ranking (eliminates ungrounded, false-attribution,
 *    invalid-proof, rejected-interpretation, or leading/accusatory candidates).
 * 2. Computes deterministic weighted priority score using PRIORITY_WEIGHTS + repetition penalty.
 * 3. Breaks ties deterministically:
 *    (a) Higher rankingScore
 *    (b) Lower safety tier (clarification before confrontation)
 *    (c) More grounding references
 *    (d) Lexicographical questionId
 */
import { PRIORITY_WEIGHTS, STRATEGY_SAFETY_TIERS } from "./priority-policy.js";
import { checkQuestionHardConstraints } from "./validation.js";
import { computeRepetitionPenalty } from "./repetition-control.js";

function clamp01(v, fallback = 0.5) {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

export function rankQuestionCandidates(candidates = [], dialogueState = {}, options = {}) {
  const accepted = [];
  const rejected = [];

  for (const raw of candidates) {
    const cand = structuredClone(raw);
    const hard = checkQuestionHardConstraints(cand, dialogueState);
    if (!hard.allowed) {
      cand.selectionStatus = "rejected_hard_constraint";
      cand.rejectionReasons = hard.reasons;
      cand.rankingScore = null;
      rejected.push(cand);
      continue;
    }

    const rep = computeRepetitionPenalty(cand, dialogueState);
    const f = cand.priorityFeatures || {};
    const features = {
      relevance: clamp01(f.relevance, 0.7),
      grounding: clamp01(f.grounding, 0.8),
      unresolvedIssueImportance: clamp01(f.unresolvedIssueImportance, 0.7),
      logicalDependency: clamp01(f.logicalDependency, 0.7),
      clarificationNeed: clamp01(f.clarificationNeed, 0.7),
      heuristicClarificationUtility: clamp01(f.heuristicClarificationUtility, 0.7),
      dialogueContinuity: clamp01(f.dialogueContinuity, 0.75),
      novelty: clamp01(f.novelty, 0.75),
      answerability: clamp01(f.answerability, 0.85),
      cognitiveLoad: clamp01(f.cognitiveLoad, 0.25),
      repetitionPenalty: clamp01(rep.penalty, 0),
      leadingQuestionRisk: clamp01(f.leadingQuestionRisk, 0.05)
    };

    const score =
      features.relevance * PRIORITY_WEIGHTS.relevance +
      features.grounding * PRIORITY_WEIGHTS.grounding +
      features.unresolvedIssueImportance * PRIORITY_WEIGHTS.unresolvedIssueImportance +
      features.logicalDependency * PRIORITY_WEIGHTS.logicalDependency +
      features.clarificationNeed * PRIORITY_WEIGHTS.clarificationNeed +
      features.heuristicClarificationUtility * PRIORITY_WEIGHTS.heuristicClarificationUtility +
      features.dialogueContinuity * PRIORITY_WEIGHTS.dialogueContinuity +
      features.novelty * PRIORITY_WEIGHTS.novelty +
      features.answerability * PRIORITY_WEIGHTS.answerability +
      features.cognitiveLoad * PRIORITY_WEIGHTS.cognitiveLoadPenalty +
      features.repetitionPenalty * PRIORITY_WEIGHTS.repetitionPenalty +
      features.leadingQuestionRisk * PRIORITY_WEIGHTS.leadingQuestionRiskPenalty;

    cand.priorityFeatures = features;
    cand.repetitionInfo = rep;
    cand.rankingScore = Number(score.toFixed(6));
    cand.selectionStatus = "ranked";
    accepted.push(cand);
  }

  accepted.sort((a, b) => {
    if (b.rankingScore !== a.rankingScore) return b.rankingScore - a.rankingScore;
    const tierA = STRATEGY_SAFETY_TIERS[a.strategyType] ?? 99;
    const tierB = STRATEGY_SAFETY_TIERS[b.strategyType] ?? 99;
    if (tierA !== tierB) return tierA - tierB;
    const gDiff = (b.groundingRefs?.length || 0) - (a.groundingRefs?.length || 0);
    if (gDiff !== 0) return gDiff;
    return String(a.questionId).localeCompare(String(b.questionId));
  });

  if (accepted.length > 0) {
    accepted[0].selectionStatus = "selected";
    for (let i = 1; i < accepted.length; i++) {
      accepted[i].selectionStatus = "not_selected_lower_rank";
    }
  }

  return {
    selected: accepted[0] || null,
    rankedCandidates: accepted,
    rejectedCandidates: rejected
  };
}
