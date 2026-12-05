/**
 * Socratest Sprint 04 — Plain Turkish Socratic Question Templates & Rationales
 *
 * Used both as deterministic fallback when Gemini is unavailable/off-policy
 * and as grounded realization templates.
 */
export const PLAIN_RATIONALE_BY_STRATEGY_TR = Object.freeze({
  concept_clarification: "Bu soruyu, kullandığın temel kavramın senin için ne anlama geldiğini netleştirmek için soruyorum.",
  definition_refinement: "Bu soruyu, kavramın sınırlarını ve kapsamını daha açık görmek için soruyorum.",
  premise_clarification: "Bu soruyu, aktarılan görüş ile senin benimsediğin öncülü birbirinden ayırmak için soruyorum.",
  evidence_request: "Bu soruyu, iddianın hangi gerekçeye veya deneyime dayandığını daha iyi anlamak için soruyorum.",
  implicit_assumption_verification: "Bu soruyu, düşüncendeki temel varsayımı daha iyi anlamak için soruyorum.",
  scope_clarification: "Bu soruyu, bu düşüncenin hangi bağlam ve koşullar için geçerli olduğunu netleştirmek için soruyorum.",
  quantifier_clarification: "Bu soruyu, ifadenin bütün durumları mı yoksa belirli bir kesimi mi kapsadığını anlamak için soruyorum.",
  consistency_examination: "Bu soruyu, iki düşüncen arasındaki olası gerilimi birlikte incelemek için soruyorum.",
  counterexample_exploration: "Bu soruyu, benimsediğin ilkenin zorlu bir sınır durumda nasıl işlediğini görmek için soruyorum.",
  exception_testing: "Bu soruyu, belirttiğin istisnanın ana ilkeyle nasıl dengelendiğini anlamak için soruyorum.",
  value_conflict_exploration: "Bu soruyu, çatışan iki değer arasında nasıl bir öncelik kurduğunu keşfetmek için soruyorum.",
  perspective_comparison: "Bu soruyu, aynı konuya farklı bir açıdan bakan birinin gerekçesini karşılaştırmak için soruyorum.",
  fuzzy_boundary_exploration: "Bu soruyu, kavramın farklı dereceleri ve boyutları arasındaki ilişkiyi keşfetmek için soruyorum.",
  threshold_clarification: "Bu soruyu, bir kavramın hangi düzeyde karşılandığında geçerli sayılacağını netleştirmek için soruyorum.",
  alternative_hypothesis_exploration: "Bu soruyu, aynı sonucu açıklayabilecek başka etkenleri gözden geçirmek için soruyorum.",
  consequence_examination: "Bu soruyu, bu ilkenin pratik sonuçlarını birlikte değerlendirmek için soruyorum.",
  reflective_synthesis: "Bu soruyu, buraya kadar ortaya koyduğun düşünceleri kendi sözlerinle bütünleştirmen için soruyorum."
});

export function getPlainUserExplanationTr(strategyType) {
  return PLAIN_RATIONALE_BY_STRATEGY_TR[strategyType] ||
    "Bu soruyu, düşüncendeki temel bağlantıyı daha yakından incelemek için soruyorum.";
}
