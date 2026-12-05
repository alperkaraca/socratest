/**
 * Socratest Sprint 03.5 — Fuzzy Knowledge Representation (Schema v1)
 *
 * Strictly separates 8 distinct scalar semantics so fuzzy membership degrees are NEVER
 * conflated with probabilities, preference weights, epistemic confidence, or crisp truth.
 * Missing / unknown observations are NEVER coerced into membershipDegree = 0.
 */
import { canonicalUnicodeIdentity, normalizeWhitespace, term } from "../../core/model.js";

export const FUZZY_SCHEMA_VERSION = 1;

export const NUMERICAL_TOLERANCE = 1e-6;
export const ROUNDING_DECIMALS = 6;

export const FUZZY_LIMITS = Object.freeze({
  MAX_CONCEPTS: 24,
  MAX_SETS_PER_CONCEPT: 12,
  MAX_MF_PARAMETERS: 16,
  MAX_LINGUISTIC_TERMS: 16,
  MAX_RULES: 32,
  MAX_RULE_ANTECEDENTS: 6,
  MAX_SAMPLING_RESOLUTION: 200,
  MAX_INFERENCE_ITERATIONS: 32,
  MAX_TRACE_SIZE: 64,
  MAX_COMPUTATION_DURATION_MS: 200
});

/**
 * 8 explicitly distinct scalar value types (§4 Mathematical Foundations).
 * These MUST NEVER be stored in a single ambiguous `score` field.
 */
export const SCALAR_VALUE_TYPES = Object.freeze([
  "fuzzy_membership_degree",
  "fuzzy_truth_degree",
  "probability",
  "epistemic_confidence",
  "preference_weight",
  "semantic_similarity",
  "model_uncertainty",
  "value_importance"
]);

export const MEMBERSHIP_FUNCTION_TYPES = Object.freeze([
  "triangular",
  "trapezoidal",
  "gaussian",
  "singleton",
  "piecewise_linear"
]);


export const FUZZY_PROVENANCE_TYPES = Object.freeze([
  "illustrative_example",
  "hypothetical_model",
  "system_suggestion",
  "user_provided",
  "user_confirmed"
]);

export const NON_BELIEF_PROVENANCE = Object.freeze([
  "illustrative_example",
  "hypothetical_model",
  "system_suggestion",
  "example_model",
  "template_draft",
  "draft_rule"
]);

export function normalizeFuzzyProvenance(raw, userConfirmed = false) {
  const val = normalizeWhitespace(raw || "");
  if (FUZZY_PROVENANCE_TYPES.includes(val)) return val;
  if (val === "example_model" || val === "template_draft") return userConfirmed ? "user_confirmed" : "illustrative_example";
  if (val === "draft_rule") return userConfirmed ? "user_confirmed" : "system_suggestion";
  if (val === "user_defined" || val === "user_confirmed_rule") return userConfirmed ? "user_confirmed" : "user_provided";
  if (val === "user_input") return userConfirmed ? "user_confirmed" : "user_provided";
  return userConfirmed ? "user_confirmed" : "illustrative_example";
}

export function isActiveUserFuzzyBelief(item) {
  if (!item || typeof item !== "object") return false;
  if (!item.userConfirmed) return false;
  return !NON_BELIEF_PROVENANCE.includes(item.provenance);
}

export const FUZZY_CONFLICT_TYPES = Object.freeze([
  "graded_tension",
  "membership_disagreement",
  "definition_mismatch",
  "context_dependent_evaluation",
  "threshold_disagreement",
  "competing_criteria",
  "unresolved_conceptual_boundary"
]);

export function roundFuzzy(value, decimals = ROUNDING_DECIMALS) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function approxEqual(a, b, tol = NUMERICAL_TOLERANCE) {
  if (typeof a !== "number" || typeof b !== "number") return false;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= tol;
}

export function createTypedScalar(valueType, value, meta = {}) {
  if (!SCALAR_VALUE_TYPES.includes(valueType)) {
    throw new TypeError(`Geçersiz sayısal anlam türü: ${String(valueType)}`);
  }
  if (value === null || value === undefined) {
    return Object.freeze({
      valueType,
      value: null,
      status: "unknown",
      unit: meta.unit || "",
      source: meta.source || "unspecified",
      userConfirmed: Boolean(meta.userConfirmed)
    });
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(`Geçersiz sonlu olmayan sayı (${valueType}): ${String(value)}`);
  }
  if (value < 0 || value > 1) {
    throw new RangeError(`${valueType} değeri [0, 1] aralığında olmalıdır; alınan: ${value}`);
  }
  return Object.freeze({
    valueType,
    value: roundFuzzy(value),
    status: "defined",
    unit: meta.unit || "",
    source: meta.source || "user",
    userConfirmed: Boolean(meta.userConfirmed)
  });
}

export function createFuzzyDomain(input) {
  if (!input || typeof input !== "object") throw new TypeError("Geçersiz FuzzyDomain tanımı.");
  const domainMin = Number(input.domainMin);
  const domainMax = Number(input.domainMax);
  if (!Number.isFinite(domainMin) || !Number.isFinite(domainMax) || domainMin >= domainMax) {
    throw new RangeError("FuzzyDomain için sonlu ve domainMin < domainMax sınırları zorunludur.");
  }
  const label = normalizeWhitespace(input.label || input.domainId || "");
  if (!label) throw new TypeError("FuzzyDomain için label zorunludur.");
  const domainId = input.domainId
    ? canonicalUnicodeIdentity(input.domainId)
    : canonicalUnicodeIdentity(label);
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "FuzzyDomain",
    domainId,
    label,
    domainMin,
    domainMax,
    unit: normalizeWhitespace(input.unit || "")
  };
}

export function createFuzzyContext(input = {}) {
  const label = normalizeWhitespace(input.label || input.scope || "genel") || "genel";
  const contextId = input.contextId
    ? canonicalUnicodeIdentity(input.contextId)
    : canonicalUnicodeIdentity(label);
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "FuzzyContext",
    contextId,
    label,
    scope: term(input.scope || label) || "genel",
    perspective: normalizeWhitespace(input.perspective || "user"),
    assumptions: Array.isArray(input.assumptions)
      ? input.assumptions.map(a => normalizeWhitespace(a)).filter(Boolean).slice(0, 8)
      : []
  };
}

export function createFuzzyConcept(input) {
  if (!input || typeof input !== "object") throw new TypeError("Geçersiz FuzzyConcept tanımı.");
  const label = normalizeWhitespace(input.label || "");
  if (!label) throw new TypeError("FuzzyConcept için label zorunludur.");
  const conceptId = input.conceptId
    ? canonicalUnicodeIdentity(input.conceptId)
    : canonicalUnicodeIdentity(label);
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "FuzzyConcept",
    conceptId,
    domainId: input.domainId ? canonicalUnicodeIdentity(input.domainId) : `${conceptId}_alani`,
    label,
    definition: normalizeWhitespace(input.definition || ""),
    dimensions: Array.isArray(input.dimensions)
      ? input.dimensions.map(d => ({
          dimensionId: canonicalUnicodeIdentity(d.dimensionId || d.label || ""),
          label: normalizeWhitespace(d.label || d.dimensionId || ""),
          description: normalizeWhitespace(d.description || "")
        })).filter(d => d.dimensionId)
      : [],
    context: typeof input.context === "object" && input.context
      ? createFuzzyContext(input.context)
      : createFuzzyContext({ label: String(input.context || "genel") }),
    userConfirmed: Boolean(input.userConfirmed),
    revision: Number.isInteger(input.revision) && input.revision >= 1 ? input.revision : 1,
    provenance: normalizeFuzzyProvenance(input.provenance, Boolean(input.userConfirmed)),
    isActiveUserBelief: Boolean(input.userConfirmed) && !NON_BELIEF_PROVENANCE.includes(normalizeFuzzyProvenance(input.provenance, Boolean(input.userConfirmed))),
    assumptions: Array.isArray(input.assumptions)
      ? input.assumptions.map(a => normalizeWhitespace(a)).filter(Boolean).slice(0, 8)
      : []
  };
}

export function createFuzzySet(input) {
  if (!input || typeof input !== "object") throw new TypeError("Geçersiz FuzzySet tanımı.");
  const label = normalizeWhitespace(input.label || "");
  if (!label) throw new TypeError("FuzzySet için label zorunludur.");
  if (!MEMBERSHIP_FUNCTION_TYPES.includes(input.membershipFunctionType)) {
    throw new TypeError(`Desteklenmeyen üyelik fonksiyonu türü: ${String(input.membershipFunctionType)}`);
  }
  const conceptId = canonicalUnicodeIdentity(input.conceptId || "");
  if (!conceptId) throw new TypeError("FuzzySet için conceptId zorunludur.");
  const setId = input.setId
    ? canonicalUnicodeIdentity(input.setId)
    : `${conceptId}__${canonicalUnicodeIdentity(label)}`;
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "FuzzySet",
    setId,
    conceptId,
    domainId: input.domainId ? canonicalUnicodeIdentity(input.domainId) : `${conceptId}_alani`,
    label,
    membershipFunctionType: input.membershipFunctionType,
    membershipFunctionParameters: structuredClone(input.membershipFunctionParameters),
    domainMin: Number.isFinite(Number(input.domainMin)) ? Number(input.domainMin) : 0,
    domainMax: Number.isFinite(Number(input.domainMax)) ? Number(input.domainMax) : 10,
    context: typeof input.context === "object" && input.context
      ? createFuzzyContext(input.context)
      : createFuzzyContext({ label: String(input.context || "genel") }),
    userConfirmed: Boolean(input.userConfirmed),
    revision: Number.isInteger(input.revision) && input.revision >= 1 ? input.revision : 1,
    provenance: normalizeFuzzyProvenance(input.provenance, Boolean(input.userConfirmed)),
    isActiveUserBelief: Boolean(input.userConfirmed) && !NON_BELIEF_PROVENANCE.includes(normalizeFuzzyProvenance(input.provenance, Boolean(input.userConfirmed))),
    assumptions: Array.isArray(input.assumptions)
      ? input.assumptions.map(a => normalizeWhitespace(a)).filter(Boolean).slice(0, 8)
      : []
  };
}

export function createLinguisticTerm(input) {
  if (!input || typeof input !== "object") throw new TypeError("Geçersiz LinguisticTerm tanımı.");
  const label = normalizeWhitespace(input.label || "");
  if (!label) throw new TypeError("LinguisticTerm için label zorunludur.");
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "LinguisticTerm",
    termId: input.termId ? canonicalUnicodeIdentity(input.termId) : canonicalUnicodeIdentity(label),
    label,
    setId: canonicalUnicodeIdentity(input.setId || ""),
    conceptId: canonicalUnicodeIdentity(input.conceptId || ""),
    hedge: input.hedge ? String(input.hedge) : null,
    userConfirmed: Boolean(input.userConfirmed)
  };
}

export function createLinguisticVariable(input) {
  if (!input || typeof input !== "object") throw new TypeError("Geçersiz LinguisticVariable tanımı.");
  const label = normalizeWhitespace(input.label || "");
  if (!label) throw new TypeError("LinguisticVariable için label zorunludur.");
  const terms = Array.isArray(input.terms) ? input.terms.slice(0, FUZZY_LIMITS.MAX_LINGUISTIC_TERMS).map(createLinguisticTerm) : [];
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "LinguisticVariable",
    variableId: input.variableId ? canonicalUnicodeIdentity(input.variableId) : canonicalUnicodeIdentity(label),
    conceptId: canonicalUnicodeIdentity(input.conceptId || label),
    domainId: canonicalUnicodeIdentity(input.domainId || `${label}_alani`),
    label,
    terms,
    context: typeof input.context === "object" && input.context
      ? createFuzzyContext(input.context)
      : createFuzzyContext({ label: String(input.context || "genel") }),
    userConfirmed: Boolean(input.userConfirmed),
    revision: Number.isInteger(input.revision) && input.revision >= 1 ? input.revision : 1
  };
}

export function createFuzzyObservation(input) {
  if (!input || typeof input !== "object") throw new TypeError("Geçersiz FuzzyObservation tanımı.");
  const conceptId = canonicalUnicodeIdentity(input.conceptId || "");
  if (!conceptId) throw new TypeError("FuzzyObservation için conceptId zorunludur.");
  const hasObsVal = input.observationValue !== undefined && input.observationValue !== null;
  if (hasObsVal && (typeof input.observationValue !== "number" || !Number.isFinite(input.observationValue))) {
    throw new RangeError("FuzzyObservation observationValue sonlu bir sayı olmalıdır.");
  }
  let directMembership = null;
  if (input.membershipDegree !== undefined && input.membershipDegree !== null) {
    if (typeof input.membershipDegree === "object") {
      if (input.membershipDegree.valueType !== "fuzzy_membership_degree") {
        throw new TypeError(`Üyelik derecesi yerine ${input.membershipDegree.valueType} kullanılamaz.`);
      }
      directMembership = input.membershipDegree;
    } else {
      directMembership = createTypedScalar("fuzzy_membership_degree", input.membershipDegree, {
        source: input.source || "user",
        userConfirmed: Boolean(input.userConfirmed)
      });
    }
  }
  const status = !hasObsVal && !directMembership ? "unknown" : "observed";
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "FuzzyObservation",
    observationId: input.observationId || `obs_${conceptId}_${input.revision || 1}`,
    conceptId,
    subject: normalizeWhitespace(input.subject || "durum"),
    observationValue: hasObsVal ? input.observationValue : null,
    membershipDegree: directMembership,
    status,
    unit: normalizeWhitespace(input.unit || ""),
    source: normalizeWhitespace(input.source || "user"),
    context: typeof input.context === "object" && input.context
      ? createFuzzyContext(input.context)
      : createFuzzyContext({ label: String(input.context || "genel") }),
    userConfirmed: Boolean(input.userConfirmed),
    revision: Number.isInteger(input.revision) && input.revision >= 1 ? input.revision : 1,
    provenance: normalizeFuzzyProvenance(input.provenance || "user_input", Boolean(input.userConfirmed)),
    isActiveUserBelief: Boolean(input.userConfirmed) && !NON_BELIEF_PROVENANCE.includes(normalizeFuzzyProvenance(input.provenance || "user_input", Boolean(input.userConfirmed))),
    assumptions: Array.isArray(input.assumptions)
      ? input.assumptions.map(a => normalizeWhitespace(a)).filter(Boolean).slice(0, 8)
      : []
  };
}

export function createFuzzyProposition(input) {
  if (!input || typeof input !== "object") throw new TypeError("Geçersiz FuzzyProposition tanımı.");
  const conceptId = canonicalUnicodeIdentity(input.conceptId || "");
  if (!conceptId) throw new TypeError("FuzzyProposition için conceptId zorunludur.");
  let membership = null;
  if (input.membershipDegree !== undefined && input.membershipDegree !== null) {
    if (typeof input.membershipDegree === "object") {
      if (input.membershipDegree.valueType !== "fuzzy_membership_degree") {
        throw new TypeError(`FuzzyProposition için yalnızca fuzzy_membership_degree kabul edilir; alınan: ${input.membershipDegree.valueType}`);
      }
      membership = input.membershipDegree;
    } else {
      membership = createTypedScalar("fuzzy_membership_degree", input.membershipDegree, {
        source: input.source || "user",
        userConfirmed: Boolean(input.userConfirmed)
      });
    }
  }
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "FuzzyProposition",
    propositionId: input.propositionId || `fp_${conceptId}_${input.revision || 1}`,
    conceptId,
    termId: input.termId ? canonicalUnicodeIdentity(input.termId) : "",
    subject: normalizeWhitespace(input.subject || ""),
    statement: normalizeWhitespace(input.statement || ""),
    membershipDegree: membership,
    status: membership ? "defined" : "unknown",
    context: typeof input.context === "object" && input.context
      ? createFuzzyContext(input.context)
      : createFuzzyContext({ label: String(input.context || "genel") }),
    userConfirmed: Boolean(input.userConfirmed),
    revision: Number.isInteger(input.revision) && input.revision >= 1 ? input.revision : 1,
    provenance: normalizeFuzzyProvenance(input.provenance || "user_input", Boolean(input.userConfirmed)),
    isActiveUserBelief: Boolean(input.userConfirmed) && !NON_BELIEF_PROVENANCE.includes(normalizeFuzzyProvenance(input.provenance || "user_input", Boolean(input.userConfirmed))),
    assumptions: Array.isArray(input.assumptions)
      ? input.assumptions.map(a => normalizeWhitespace(a)).filter(Boolean).slice(0, 8)
      : []
  };
}

export function createFuzzyRule(input) {
  if (!input || typeof input !== "object") throw new TypeError("Geçersiz FuzzyRule tanımı.");
  const antecedents = Array.isArray(input.antecedents) ? input.antecedents : [];
  if (!antecedents.length || antecedents.length > FUZZY_LIMITS.MAX_RULE_ANTECEDENTS) {
    throw new RangeError(`FuzzyRule 1 ile ${FUZZY_LIMITS.MAX_RULE_ANTECEDENTS} arasında öncül içermelidir.`);
  }
  if (!input.consequent || typeof input.consequent !== "object") {
    throw new TypeError("FuzzyRule için consequent zorunludur.");
  }
  const connector = input.connector === "OR" ? "OR" : "AND";
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "FuzzyRule",
    ruleId: input.ruleId ? String(input.ruleId) : `fr_${Date.now()}`,
    label: normalizeWhitespace(input.label || ""),
    connector,
    operatorFamily: input.operatorFamily || "min_max",
    antecedents: antecedents.map(a => ({
      conceptId: canonicalUnicodeIdentity(a.conceptId || ""),
      setId: canonicalUnicodeIdentity(a.setId || ""),
      termLabel: normalizeWhitespace(a.termLabel || a.setId || ""),
      negated: Boolean(a.negated),
      hedge: a.hedge ? String(a.hedge) : null
    })),
    consequent: {
      conceptId: canonicalUnicodeIdentity(input.consequent.conceptId || ""),
      setId: canonicalUnicodeIdentity(input.consequent.setId || ""),
      termLabel: normalizeWhitespace(input.consequent.termLabel || input.consequent.setId || "")
    },
    context: typeof input.context === "object" && input.context
      ? createFuzzyContext(input.context)
      : createFuzzyContext({ label: String(input.context || "genel") }),
    userConfirmed: Boolean(input.userConfirmed),
    revision: Number.isInteger(input.revision) && input.revision >= 1 ? input.revision : 1,
    provenance: normalizeFuzzyProvenance(input.provenance, Boolean(input.userConfirmed)),
    isActiveUserBelief: Boolean(input.userConfirmed) && !NON_BELIEF_PROVENANCE.includes(normalizeFuzzyProvenance(input.provenance, Boolean(input.userConfirmed))),
    assumptions: Array.isArray(input.assumptions)
      ? input.assumptions.map(a => normalizeWhitespace(a)).filter(Boolean).slice(0, 8)
      : []
  };
}
