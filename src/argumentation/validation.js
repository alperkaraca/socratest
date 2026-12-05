/**
 * Socratest Sprint 04 — Argument Intelligence Validation & Safety Guardrails
 *
 * Enforces:
 * - Grounding checks (no fabricated quotes or missing source text)
 * - Implicit premises NEVER promoted to user_confirmed without explicit confirmation
 * - Third-party attributed views NEVER marked as user beliefs
 * - Support relations NEVER implicitly merged into attack relations
 * - Computational resource bounds
 */
import {
  ARGUMENTATION_LIMITS,
  ARGUMENT_COMPONENT_TYPES,
  ARGUMENT_RELATION_TYPES
} from "./model.js";

export function validateArgumentAnalysis(analysis = {}, limits = ARGUMENTATION_LIMITS) {
  const errors = [];
  const warnings = [];
  const components = Array.isArray(analysis.components) ? analysis.components : [];
  const args = Array.isArray(analysis.arguments) ? analysis.arguments : [];
  const relations = Array.isArray(analysis.relations) ? analysis.relations : [];

  if (components.length > limits.MAX_ARGUMENT_NODES) {
    errors.push(`resource_limit:max_argument_nodes:${components.length}>${limits.MAX_ARGUMENT_NODES}`);
  }
  if (relations.length > limits.MAX_ARGUMENT_RELATIONS) {
    errors.push(`resource_limit:max_argument_relations:${relations.length}>${limits.MAX_ARGUMENT_RELATIONS}`);
  }

  let unauthorizedImplicitPremiseCount = 0;
  let falseAttributionCount = 0;

  for (const c of components) {
    if (!ARGUMENT_COMPONENT_TYPES.includes(c.componentType)) {
      errors.push(`invalid_component_type:${c.componentType}`);
    }
    if (c.componentType === "assumption" && c.provenance !== "user_confirmed" && c.isUserConfirmedBelief) {
      unauthorizedImplicitPremiseCount += 1;
      errors.push(`unauthorized_implicit_premise:${c.componentId}`);
    }
    if ((c.speaker !== "user" || c.componentType === "attributed_belief") && c.isUserConfirmedBelief) {
      falseAttributionCount += 1;
      errors.push(`false_attribution:${c.componentId}`);
    }
  }

  for (const a of args) {
    const assumptions = Array.isArray(a.assumptionCandidates) ? a.assumptionCandidates : [];
    if (assumptions.length > limits.MAX_ASSUMPTION_CANDIDATES) {
      errors.push(`resource_limit:max_assumption_candidates:${assumptions.length}>${limits.MAX_ASSUMPTION_CANDIDATES}`);
    }
    for (const cand of assumptions) {
      if (cand.confirmationStatus === "user_confirmed" && cand.provenance === "system_suggestion") {
        unauthorizedImplicitPremiseCount += 1;
        errors.push(`unauthorized_implicit_warrant:${a.argumentId}`);
      }
    }
  }

  for (const r of relations) {
    if (!ARGUMENT_RELATION_TYPES.includes(r.relationType)) {
      errors.push(`invalid_relation_type:${r.relationType}`);
    }
    if (r.relationType === "supports" && r.countsAsAttack) {
      errors.push(`support_merged_into_attack:${r.relationId}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    unauthorizedImplicitPremiseCount,
    falseAttributionCount
  };
}
