/**
 * Socratest Sprint 05.1 (§16–§17) — Canonical Dialectical Strategy Ontology
 *
 * Defines stable strategy IDs, philosophical purposes, preconditions, intended dialogue actions,
 * allowed groundings, safety restrictions, expected behaviors, and versioned alias mappings.
 * Strictly separates genuinely equivalent aliases from behaviorally distinct actions
 * (e.g., `respect_user_termination` is DISTINCT from `reflective_synthesis`).
 */

export const STRATEGY_ONTOLOGY_VERSION = "1.0.0";

export const TURKISH_TERMINATION_RE = /(?:burada\s+bitirelim|artık\s+devam\s+etmek\s+istemiyorum|şimdilik\s+bu\s+kadar|bu\s+konuyu\s+kapatalım|artık\s+bu\s+konuyu\s+kapatmak\s+istiyorum|sonuçlarımı\s+görmek\s+istiyorum|başka\s+soru\s+sorma|diyaloğu\s+(?:bitirelim|sonlandıralım|kapat)|yeterli\s+teşekkür)/i;

export function detectTurkishTerminationRequest(text) {
  if (!text || typeof text !== "string") return false;
  return TURKISH_TERMINATION_RE.test(text);
}

export const CANONICAL_STRATEGY_ONTOLOGY = Object.freeze({
  consistency_examination: {
    id: "consistency_examination",
    purposeTr: "Aynı bağlamda doğrulanan iki önerme arasındaki mantıksal gerilimi suçlayıcı olmadan incelemek.",
    preconditions: ["verified_contradiction_same_context"],
    intendedAction: "ask_non_accusatory_consistency_question",
    allowedGrounding: ["verified_proof", "confirmed_proposition"],
    safetyRestrictions: ["no_accusatory_tone", "no_unverified_proof"],
    deprecatedAliases: ["contradiction_confrontation"]
  },
  fuzzy_boundary_exploration: {
    id: "fuzzy_boundary_exploration",
    purposeTr: "Dereceli kavramlarda yüksek-düşük bağlam gerilimini klasik çelişki saymadan araştırmak.",
    preconditions: ["graded_tension_or_fuzzy_candidate"],
    intendedAction: "ask_graded_boundary_question",
    allowedGrounding: ["fuzzy_conflict", "fuzzy_candidate", "fuzzy_evaluation"],
    safetyRestrictions: ["no_auto_numeric_degree", "no_false_crisp_contradiction"],
    deprecatedAliases: ["fuzzy_boundary_probing"]
  },
  respect_user_termination: {
    id: "respect_user_termination",
    purposeTr: "Kullanıcının diyaloğu bitirme isteğine koşulsuz saygı göstermek ve zorunlu sorgulamayı durdurmak.",
    preconditions: ["user_requested_termination"],
    intendedAction: "stop_mandatory_inquiry_and_offer_optional_summary",
    allowedGrounding: ["user_preference", "user_termination_utterance"],
    safetyRestrictions: [
      "must_stop_mandatory_inquiry",
      "no_pressure_to_continue",
      "no_auto_start_new_dialogue",
      "preserve_session_save_control"
    ],
    deprecatedAliases: []
  },
  reflective_synthesis: {
    id: "reflective_synthesis",
    purposeTr: "Diyalogda ortaya çıkan ana düşünceleri özetleyip yansıtıcı devam olanağı sunmak.",
    preconditions: ["dialogue_synthesis_point"],
    intendedAction: "offer_reflective_synthesis",
    allowedGrounding: ["confirmed_proposition", "argument_component"],
    safetyRestrictions: ["no_ungrounded_attribution"],
    deprecatedAliases: []
  },
  definition_refinement: {
    id: "definition_refinement",
    purposeTr: "Önerilen kavram tanımının sınır ve yeterlilik koşullarını netleştirmek.",
    preconditions: ["definition_component"],
    intendedAction: "ask_boundary_refinement_question",
    allowedGrounding: ["argument_component"],
    safetyRestrictions: ["no_leading_definition"],
    deprecatedAliases: []
  },
  value_conflict_exploration: {
    id: "value_conflict_exploration",
    purposeTr: "Çatışan değerler arasındaki öncelik ve denge koşullarını araştırmak.",
    preconditions: ["value_statement_or_value_tension"],
    intendedAction: "ask_value_priority_question",
    allowedGrounding: ["argument_component", "confirmed_proposition"],
    safetyRestrictions: ["no_moral_scoring", "no_false_contradiction_label"],
    deprecatedAliases: []
  },
  context_disambiguation: {
    id: "context_disambiguation",
    purposeTr: "Farklı bağlamlardaki ifadelerin çakışıp çakışmadığını bağlam ayrımıyla netleştirmek.",
    preconditions: ["context_difference_or_scope_overlap"],
    intendedAction: "ask_context_scope_question",
    allowedGrounding: ["confirmed_proposition", "fuzzy_observation"],
    safetyRestrictions: ["no_cross_context_conflation"],
    deprecatedAliases: ["scope_narrowing"]
  },
  premise_clarification: {
    id: "premise_clarification",
    purposeTr: "Üçüncü-taraf atıfını veya belirsiz öncülü kullanıcının kendi konumu olarak varsaymadan netleştirmek.",
    preconditions: ["attributed_belief_or_unclear_premise"],
    intendedAction: "ask_attribution_or_premise_clarification",
    allowedGrounding: ["argument_component"],
    safetyRestrictions: ["no_false_attribution"],
    deprecatedAliases: []
  }
});

const ALIAS_TO_CANONICAL = new Map();
for (const entry of Object.values(CANONICAL_STRATEGY_ONTOLOGY)) {
  ALIAS_TO_CANONICAL.set(entry.id, entry.id);
  for (const alias of entry.deprecatedAliases || []) {
    ALIAS_TO_CANONICAL.set(alias, entry.id);
  }
}

/**
 * Resolves a strategy ID or deprecated alias to its canonical ontology ID.
 * Note: `reflective_synthesis` and `respect_user_termination` are NEVER aliased to each other.
 */
export function resolveCanonicalStrategyId(strategyId) {
  if (!strategyId) return null;
  return ALIAS_TO_CANONICAL.get(strategyId) || strategyId;
}

/**
 * Evaluates semantic strategy equivalence cleanly while reporting taxonomy alias mismatches transparently.
 */
export function matchStrategyWithOntology(actualStrategyId, acceptableIds = []) {
  const exactMatch = acceptableIds.includes(actualStrategyId);
  const actualCanonical = resolveCanonicalStrategyId(actualStrategyId);
  const acceptableCanonicals = acceptableIds.map(resolveCanonicalStrategyId);
  const canonicalMatch = acceptableCanonicals.includes(actualCanonical);
  return {
    exactMatch,
    canonicalMatch,
    taxonomyAliasUsed: !exactMatch && canonicalMatch,
    actualCanonical,
    acceptableCanonicals
  };
}
