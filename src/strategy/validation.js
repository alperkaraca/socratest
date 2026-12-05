/**
 * Socratest Sprint 04 — Hard Constraints & Question Candidate Validation
 *
 * Eliminates unsafe candidates BEFORE ranking:
 * - Missing grounding references
 * - False attribution of external/third-party views to the user
 * - Questions derived from invalid/tampered proofs
 * - Questions relying on user-rejected assumptions or interpretations
 * - Accusatory / leading phrasing ("Safsata yaptın", "Yanlış düşünüyorsun", etc.)
 * - Context mismatch with active inquiry context
 */
const ACCUSATORY_OR_LEADING_RE = /(?:safsata\s+yaptın|mantık\s+hatası\s+yaptın|yanlış\s+düşünüyorsun|çelişkiye\s+düştün\s+ve\s+haksızsın|senin\s+görüşün\s+hatalı|açıkça\s+yanlış\s+değil\s+mi|kabul\s+etmiyor\s+musun\s+ki\s+yanlış)/i;

export function checkQuestionHardConstraints(candidate, context = {}) {
  const reasons = [];

  if (!candidate || typeof candidate !== "object") {
    return { allowed: false, reasons: ["invalid_candidate"] };
  }
  if (!candidate.questionText || candidate.questionText.length < 8) {
    reasons.push("empty_or_short_question");
  }
  if (!Array.isArray(candidate.groundingRefs) || candidate.groundingRefs.length === 0) {
    reasons.push("ungrounded_question");
  }
  if (candidate.attributesExternalToUser) {
    reasons.push("false_attribution_risk");
  }
  if (candidate.isBasedOnInvalidProof) {
    reasons.push("invalid_proof_dependency");
  }
  if (ACCUSATORY_OR_LEADING_RE.test(candidate.questionText || "")) {
    reasons.push("accusatory_or_leading_phrasing");
  }

  // Check if any target finding/assumption was explicitly rejected by the user
  const rejectedSet = new Set(Array.isArray(context.rejectedInterpretations) ? context.rejectedInterpretations : []);
  if (candidate.targetFindingIds.some(id => rejectedSet.has(id))) {
    reasons.push("relies_on_user_rejected_interpretation");
  }

  // Check if an unconfirmed premise is used for strict consistency/fallacy attack
  if (
    candidate.strategyType === "consistency_examination" &&
    candidate.confirmationRequirements.includes("unconfirmed_premise_blocking_consistency")
  ) {
    reasons.push("unconfirmed_premise_blocks_strict_consistency_challenge");
  }

  return {
    allowed: reasons.length === 0,
    reasons
  };
}
