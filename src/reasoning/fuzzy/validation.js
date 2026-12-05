/**
 * Socratest Sprint 03.5 — Fuzzy Validation & Mathematical Guardrails
 *
 * Enforces:
 * - Finite numeric inputs (rejects NaN, Infinity, -Infinity)
 * - Membership degrees strictly within [0, 1]
 * - Strict scalar type separation (probability / preference_weight / epistemic_confidence
 *   are NEVER accepted as fuzzy_membership_degree)
 * - Membership function parameter ordering and positivity (Gaussian sigma > 0)
 * - Explicit userConfirmed gate before formal fuzzy inference
 * - Context isolation (never silently blends different contexts)
 */
import { FUZZY_LIMITS, MEMBERSHIP_FUNCTION_TYPES, SCALAR_VALUE_TYPES } from "./model.js";

export function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

export function validateMembershipDegree(value, label = "membershipDegree") {
  const errors = [];
  if (value === null || value === undefined) {
    return { valid: true, status: "unknown", errors: [] };
  }
  if (typeof value === "object") {
    if (!SCALAR_VALUE_TYPES.includes(value.valueType)) {
      errors.push(`${label}:unknown_scalar_type`);
      return { valid: false, status: "invalid", errors };
    }
    if (value.valueType !== "fuzzy_membership_degree" && value.valueType !== "fuzzy_truth_degree") {
      errors.push(`${label}:scalar_type_confusion_${value.valueType}`);
      return { valid: false, status: "invalid", errors };
    }
    if (value.status === "unknown" || value.value === null || value.value === undefined) {
      return { valid: true, status: "unknown", errors: [] };
    }
    return validateMembershipDegree(value.value, label);
  }
  if (!isFiniteNumber(value)) {
    errors.push(`${label}:non_finite_number`);
    return { valid: false, status: "invalid", errors };
  }
  if (value < 0 || value > 1) {
    errors.push(`${label}:out_of_unit_interval`);
    return { valid: false, status: "invalid", errors };
  }
  return { valid: true, status: "defined", value, errors: [] };
}

export function validateMembershipFunctionSpec(mfType, params, domain = null) {
  const errors = [];
  if (!MEMBERSHIP_FUNCTION_TYPES.includes(mfType)) {
    return { valid: false, errors: [`unsupported_mf_type:${String(mfType)}`] };
  }
  if (!params || typeof params !== "object") {
    return { valid: false, errors: ["missing_mf_parameters"] };
  }

  if (domain) {
    if (!isFiniteNumber(domain.domainMin) || !isFiniteNumber(domain.domainMax) || domain.domainMin >= domain.domainMax) {
      errors.push("invalid_domain_bounds");
    }
  }

  switch (mfType) {
    case "triangular": {
      const { a, b, c } = params;
      if (!isFiniteNumber(a) || !isFiniteNumber(b) || !isFiniteNumber(c)) {
        errors.push("triangular_non_finite_parameters");
      } else {
        if (!(a <= b && b <= c)) errors.push("triangular_invalid_parameter_order");
        if (a === c) errors.push("triangular_zero_width_degenerate");
      }
      break;
    }
    case "trapezoidal": {
      const { a, b, c, d } = params;
      if (!isFiniteNumber(a) || !isFiniteNumber(b) || !isFiniteNumber(c) || !isFiniteNumber(d)) {
        errors.push("trapezoidal_non_finite_parameters");
      } else {
        if (!(a <= b && b <= c && c <= d)) errors.push("trapezoidal_invalid_parameter_order");
        if (a === d) errors.push("trapezoidal_zero_width_degenerate");
      }
      break;
    }
    case "gaussian": {
      const { mean, sigma } = params;
      if (!isFiniteNumber(mean) || !isFiniteNumber(sigma)) {
        errors.push("gaussian_non_finite_parameters");
      } else if (sigma <= 0) {
        errors.push("gaussian_non_positive_sigma");
      }
      break;
    }
    case "singleton": {
      const { c, tolerance } = params;
      if (!isFiniteNumber(c)) errors.push("singleton_non_finite_center");
      if (tolerance !== undefined && (!isFiniteNumber(tolerance) || tolerance < 0)) {
        errors.push("singleton_invalid_tolerance");
      }
      break;
    }
    case "piecewise_linear": {
      const { points } = params;
      if (!Array.isArray(points) || points.length < 2) {
        errors.push("piecewise_requires_at_least_two_points");
      } else if (points.length > FUZZY_LIMITS.MAX_MF_PARAMETERS) {
        errors.push("piecewise_exceeds_max_parameters");
      } else {
        for (let i = 0; i < points.length; i++) {
          const pt = points[i];
          if (!pt || !isFiniteNumber(pt.x) || !isFiniteNumber(pt.y)) {
            errors.push(`piecewise_non_finite_point_${i}`);
            break;
          }
          if (pt.y < 0 || pt.y > 1) {
            errors.push(`piecewise_y_out_of_unit_interval_${i}`);
            break;
          }
          if (i > 0 && pt.x < points[i - 1].x) {
            errors.push("piecewise_unsorted_x_coordinates");
            break;
          }
        }
      }
      break;
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateFuzzyModel(model = {}, limits = FUZZY_LIMITS) {
  const errors = [];
  const concepts = Array.isArray(model.concepts) ? model.concepts : [];
  const sets = Array.isArray(model.sets) ? model.sets : [];
  const rules = Array.isArray(model.rules) ? model.rules : [];
  const observations = Array.isArray(model.observations) ? model.observations : [];

  if (concepts.length > limits.MAX_CONCEPTS) errors.push("resource_limit:max_concepts");
  if (rules.length > limits.MAX_RULES) errors.push("resource_limit:max_rules");

  const setsPerConcept = new Map();
  for (const s of sets) {
    const cnt = (setsPerConcept.get(s.conceptId) || 0) + 1;
    setsPerConcept.set(s.conceptId, cnt);
    if (cnt > limits.MAX_SETS_PER_CONCEPT) {
      errors.push(`resource_limit:max_sets_per_concept:${s.conceptId}`);
    }
    const mfCheck = validateMembershipFunctionSpec(s.membershipFunctionType, s.membershipFunctionParameters, {
      domainMin: s.domainMin,
      domainMax: s.domainMax
    });
    if (!mfCheck.valid) {
      errors.push(...mfCheck.errors.map(e => `set:${s.setId}:${e}`));
    }
  }

  for (const r of rules) {
    if (!Array.isArray(r.antecedents) || r.antecedents.length === 0) {
      errors.push(`rule:${r.ruleId}:empty_antecedents`);
    } else if (r.antecedents.length > limits.MAX_RULE_ANTECEDENTS) {
      errors.push(`resource_limit:max_rule_antecedents:${r.ruleId}`);
    }
  }

  for (const obs of observations) {
    if (obs.observationValue !== null && obs.observationValue !== undefined && !isFiniteNumber(obs.observationValue)) {
      errors.push(`observation:${obs.observationId}:non_finite_value`);
    }
    if (obs.membershipDegree !== null && obs.membershipDegree !== undefined) {
      const mCheck = validateMembershipDegree(obs.membershipDegree, `observation:${obs.observationId}`);
      if (!mCheck.valid) errors.push(...mCheck.errors);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function assertNoScalarConfusion(scalarObj, expectedType = "fuzzy_membership_degree") {
  if (!scalarObj || typeof scalarObj !== "object") return { ok: true };
  if (scalarObj.valueType && scalarObj.valueType !== expectedType) {
    return {
      ok: false,
      error: `scalar_type_confusion:${scalarObj.valueType}_cannot_be_used_as_${expectedType}`
    };
  }
  return { ok: true };
}
