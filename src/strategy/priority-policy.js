/**
 * Socratest Sprint 04 — Explicit Deterministic Strategy Priority Policy
 *
 * Explicitly documented engineering weights (NOT machine-learned, NOT Shannon entropy).
 * Uses `heuristicClarificationUtility` rather than claiming mathematical information gain.
 *
 * RankingScore Disclaimer:
 * - NOT a measure of user intelligence
 * - NOT logical truth probability
 * - NOT a moral or worldview value score
 * - NOT fuzzy membership degree
 * - NOT Gemini model confidence
 */
import { STRATEGY_POLICY_VERSION } from "./model.js";

export const PRIORITY_WEIGHTS = Object.freeze({
  relevance: 0.20,
  grounding: 0.15,
  unresolvedIssueImportance: 0.20,
  logicalDependency: 0.12,
  clarificationNeed: 0.12,
  heuristicClarificationUtility: 0.12,
  dialogueContinuity: 0.05,
  novelty: 0.04,
  answerability: 0.05,
  cognitiveLoadPenalty: -0.08,
  repetitionPenalty: -0.45,
  leadingQuestionRiskPenalty: -0.35
});

/**
 * Safe preference ordering tiers (used as deterministic tie-breaker & structural guide,
 * NEVER as a rigid mandatory script):
 * 1. Attribution & misunderstanding prevention
 * 2. Concept / scope / quantifier / fuzzy boundary clarification
 * 3. Missing grounds & implicit assumption verification
 * 4. Verified logical consistency examination
 * 5. Counterexamples, exceptions, value conflicts & alternatives
 * 6. Reflective synthesis
 */
export const STRATEGY_SAFETY_TIERS = Object.freeze({
  premise_clarification: 1,
  concept_clarification: 2,
  definition_refinement: 2,
  scope_clarification: 2,
  quantifier_clarification: 2,
  fuzzy_boundary_exploration: 2,
  threshold_clarification: 2,
  implicit_assumption_verification: 3,
  evidence_request: 3,
  consistency_examination: 4,
  value_conflict_exploration: 5,
  exception_testing: 5,
  counterexample_exploration: 5,
  alternative_hypothesis_exploration: 5,
  perspective_comparison: 5,
  consequence_examination: 5,
  reflective_synthesis: 6
});

export const RANKING_SCORE_DISCLAIMER_TR =
  "Sıralama puanı (rankingScore) yalnızca bir sonraki Sokratik soruyu seçmek için kullanılan deterministik mühendislik ağırlığıdır; zekâ, mantıksal doğruluk olasılığı, ahlaki değer, bulanık üyelik veya Gemini güven skoru değildir.";

export function getPriorityPolicyInfo() {
  return {
    policyVersion: STRATEGY_POLICY_VERSION,
    weights: { ...PRIORITY_WEIGHTS },
    safetyTiers: { ...STRATEGY_SAFETY_TIERS },
    disclaimerTr: RANKING_SCORE_DISCLAIMER_TR
  };
}
