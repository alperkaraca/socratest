/**
 * Socratest Sprint 04 — Dialectical Strategy Engine Data Model (Schema v1)
 *
 * Strictly deterministic, versioned, explainable policy.
 * No ML, no contextual bandits, no RL, no moral/intelligence scoring.
 */
import { normalizeWhitespace } from "../core/model.js";

export const STRATEGY_SCHEMA_VERSION = 1;
export const STRATEGY_POLICY_VERSION = "sade-strategy-policy-1.0.0";

export const STRATEGY_LIMITS = Object.freeze({
  MAX_STRATEGY_CANDIDATES: 24,
  MAX_QUESTION_CANDIDATES: 24,
  MAX_TRACE_SIZE: 64,
  MAX_COMPUTATION_DURATION_MS: 150
});

export const DIALECTICAL_STRATEGIES = Object.freeze([
  "concept_clarification",
  "definition_refinement",
  "premise_clarification",
  "evidence_request",
  "implicit_assumption_verification",
  "scope_clarification",
  "quantifier_clarification",
  "consistency_examination",
  "counterexample_exploration",
  "exception_testing",
  "value_conflict_exploration",
  "perspective_comparison",
  "fuzzy_boundary_exploration",
  "threshold_clarification",
  "alternative_hypothesis_exploration",
  "consequence_examination",
  "reflective_synthesis"
]);

export const STRATEGY_LABELS_TR = Object.freeze({
  concept_clarification: "Kavram Netleştirme",
  definition_refinement: "Tanım İnceltme",
  premise_clarification: "Öncül Netleştirme",
  evidence_request: "Gerekçe / Dayanak İsteği",
  implicit_assumption_verification: "Örtük Varsayım Doğrulama",
  scope_clarification: "Bağlam ve Kapsam Netleştirme",
  quantifier_clarification: "Niceleyici Netleştirme",
  consistency_examination: "Tutarlılık İncelemesi",
  counterexample_exploration: "Karşı Örnek İncelemesi",
  exception_testing: "İstisna Sınaması",
  value_conflict_exploration: "Değer Çatışması İncelemesi",
  perspective_comparison: "Bakış Açısı Karşılaştırması",
  fuzzy_boundary_exploration: "Dereceli Kavram Sınırı İncelemesi",
  threshold_clarification: "Kavramsal Eşik Netleştirme",
  alternative_hypothesis_exploration: "Alternatif Açıklama Araştırması",
  consequence_examination: "Sonuçların İncelenmesi",
  reflective_synthesis: "Düşünsel Sentez",
  respect_user_termination: "Kullanıcı Sonlandırma Özerkliği"
});

export const TERMINATION_STRATEGY_TYPE = "respect_user_termination";

export function createQuestionCandidate(input = {}) {
  const strategyType = (DIALECTICAL_STRATEGIES.includes(input.strategyType) || input.strategyType === TERMINATION_STRATEGY_TYPE)
    ? input.strategyType
    : "concept_clarification";
  return {
    questionId: input.questionId || `q_${strategyType}_${input.index ?? 1}`,
    strategyType,
    strategyLabelTr: STRATEGY_LABELS_TR[strategyType] || strategyType,
    targetArgumentId: input.targetArgumentId || null,
    targetPropositionIds: Array.isArray(input.targetPropositionIds) ? [...input.targetPropositionIds] : [],
    targetFindingIds: Array.isArray(input.targetFindingIds) ? [...input.targetFindingIds] : [],
    templateId: input.templateId || `tpl_${strategyType}`,
    questionText: normalizeWhitespace(input.questionText || ""),
    prerequisites: Array.isArray(input.prerequisites) ? [...input.prerequisites] : [],
    rationale: normalizeWhitespace(input.rationale || ""),
    plainUserExplanationTr: normalizeWhitespace(input.plainUserExplanationTr || ""),
    groundingRefs: Array.isArray(input.groundingRefs) ? structuredClone(input.groundingRefs) : [],
    confirmationRequirements: Array.isArray(input.confirmationRequirements) ? [...input.confirmationRequirements] : [],
    contextId: normalizeWhitespace(input.contextId || "genel") || "genel",
    isBasedOnInvalidProof: Boolean(input.isBasedOnInvalidProof),
    attributesExternalToUser: Boolean(input.attributesExternalToUser),
    priorityFeatures: input.priorityFeatures ? structuredClone(input.priorityFeatures) : {},
    rankingScore: typeof input.rankingScore === "number" ? input.rankingScore : null,
    selectionStatus: input.selectionStatus || "candidate",
    rejectionReasons: Array.isArray(input.rejectionReasons) ? [...input.rejectionReasons] : []
  };
}
