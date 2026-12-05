/**
 * Socratest Sprint 04.1 — Argument Intelligence Data Model (Schema v1.1)
 *
 * Core Engineering Principles:
 * - Reported belief is not personal belief.
 * - A claim is not evidence; evidence claims are not verified empirical evidence.
 * - An assumption is not a confirmed belief (implicit premises -> unconfirmed_assumption_candidate).
 * - An objection is not a refutation.
 * - A potential fallacy is not a proven logical error.
 */
import { canonicalUnicodeIdentity, normalizeWhitespace } from "../core/model.js";

export const ARGUMENTATION_SCHEMA_VERSION = 1;

export const ARGUMENTATION_LIMITS = Object.freeze({
  MAX_ARGUMENT_NODES: 48,
  MAX_ARGUMENT_RELATIONS: 96,
  MAX_ASSUMPTION_CANDIDATES: 24,
  MAX_COUNTERMODELS: 8,
  MAX_COUNTERMODEL_VARS: 6,
  MAX_GROUNDED_ITERATIONS: 32,
  MAX_COMPUTATION_DURATION_MS: 200
});

export const ARGUMENT_COMPONENT_TYPES = Object.freeze([
  "claim",
  "premise",
  "conclusion",
  "reason",
  "assumption",
  "evidence",
  "definition",
  "objection",
  "counterargument",
  "exception",
  "value_statement",
  "hypothetical_example",
  "attributed_belief"
]);

export const ATTRIBUTION_CATEGORIES = Object.freeze([
  "user_belief",
  "reported_third_party",
  "quoted_statement",
  "hypothetical_assumption",
  "user_disagreement_with_view",
  "user_endorsement_of_view",
  "unresolved_attribution"
]);

export const EVIDENCE_STATUSES = Object.freeze([
  "evidence_claim",
  "claimed_supporting_evidence",
  "verified_evidence",
  "user_provided_anecdote",
  "authority_citation"
]);

export const ARGUMENT_RELATION_TYPES = Object.freeze([
  "supports",
  "attacks",
  "rebuts",
  "undercuts",
  "qualifies",
  "exception_to",
  "depends_on",
  "assumes",
  "defines",
  "context_difference",
  "normative_conflict",
  "graded_tension"
]);

export const CONFIRMATION_STATUSES = Object.freeze([
  "user_confirmed",
  "unconfirmed_candidate",
  "unconfirmed_assumption_candidate",
  "rejected_by_user",
  "attributed_external",
  "hypothetical"
]);

export const FALLACY_FINDING_STATUSES = Object.freeze([
  "verified_formal_error",
  "potential_argumentative_risk",
  "clarification_required",
  "insufficient_evidence",
  "no_detected_issue"
]);

export const COUNTEREXAMPLE_TYPES = Object.freeze([
  "formal_countermodel",
  "hypothetical_counterexample",
  "boundary_case",
  "exception_candidate",
  "context_variation",
  "conceptual_thought_experiment"
]);

export const PLAIN_COMPONENT_LABELS_TR = Object.freeze({
  claim: "İddia",
  premise: "Öncül",
  conclusion: "Sonuç",
  reason: "Gerekçe",
  assumption: "Varsayım",
  evidence: "Dayanak İddiası",
  definition: "Tanım",
  objection: "İtiraz",
  counterargument: "Karşı Argüman",
  exception: "İstisna",
  value_statement: "Değer Yargısı",
  hypothetical_example: "Varsayımsal Örnek",
  attributed_belief: "Aktarılan Görüş"
});

export function createArgumentNode(input = {}) {
  const componentType = ARGUMENT_COMPONENT_TYPES.includes(input.componentType)
    ? input.componentType
    : "claim";
  const text = normalizeWhitespace(input.text || input.quote || "");
  const speaker = input.speaker || "user";
  const attribution = normalizeWhitespace(input.attribution || (speaker === "user" ? "self" : "third_party"));
  const isImplicit = componentType === "assumption" || Boolean(input.isImplicit);
  const attributionCategory = ATTRIBUTION_CATEGORIES.includes(input.attributionCategory)
    ? input.attributionCategory
    : (componentType === "attributed_belief" || speaker !== "user"
      ? "reported_third_party"
      : (componentType === "hypothetical_example" ? "hypothetical_assumption" : "user_belief"));

  const isExternalOrUnresolved =
    (!isImplicit && speaker !== "user") ||
    componentType === "attributed_belief" ||
    attributionCategory === "reported_third_party" ||
    attributionCategory === "quoted_statement" ||
    attributionCategory === "unresolved_attribution";

  let confirmationStatus;
  if (isImplicit && input.confirmationStatus !== "user_confirmed") {
    confirmationStatus = "unconfirmed_assumption_candidate";
  } else if (isExternalOrUnresolved) {
    confirmationStatus = "attributed_external";
  } else if (CONFIRMATION_STATUSES.includes(input.confirmationStatus)) {
    confirmationStatus = input.confirmationStatus;
  } else {
    confirmationStatus = "unconfirmed_candidate";
  }

  const secondaryRoles = Array.isArray(input.secondaryRoles)
    ? [...new Set(input.secondaryRoles.filter(r => ARGUMENT_COMPONENT_TYPES.includes(r) && r !== componentType))]
    : [];

  // Evidence claims are NEVER automatically marked as verified empirical evidence without external RAG/verification
  let evidenceStatus = null;
  if (componentType === "evidence" || secondaryRoles.includes("evidence")) {
    evidenceStatus = EVIDENCE_STATUSES.includes(input.evidenceStatus) && input.evidenceStatus !== "verified_evidence"
      ? input.evidenceStatus
      : "evidence_claim";
  }

  return {
    schemaVersion: ARGUMENTATION_SCHEMA_VERSION,
    nodeType: "ArgumentComponent",
    componentId: input.componentId || `ac_${canonicalUnicodeIdentity(text.slice(0, 24) || "item")}_${input.index ?? 1}`,
    componentType,
    secondaryRoles,
    labelTr: PLAIN_COMPONENT_LABELS_TR[componentType] || "İddia",
    text,
    sourcePropositionId: input.sourcePropositionId || null,
    sourcePropositionRevision: Number.isInteger(input.sourcePropositionRevision) && input.sourcePropositionRevision >= 1
      ? input.sourcePropositionRevision
      : null,
    stage: typeof input.stage === "number" ? input.stage : null,
    sourceSpan: input.sourceSpan ? structuredClone(input.sourceSpan) : null,
    speaker,
    attribution,
    attributionCategory,
    attributionClarificationQuestionTr: normalizeWhitespace(input.attributionClarificationQuestionTr || "") || null,
    epistemicStatus: input.epistemicStatus || (isExternalOrUnresolved ? "reported" : "asserted"),
    speechAct: input.speechAct || "assertion",
    evidenceStatus,
    isVerifiedEmpiricalEvidence: false,
    context: normalizeWhitespace(input.context || "genel") || "genel",
    modality: input.modality || "descriptive",
    confirmationStatus,
    isUserConfirmedBelief: confirmationStatus === "user_confirmed" && !isExternalOrUnresolved && !isImplicit,
    revision: Number.isInteger(input.revision) && input.revision >= 1 ? input.revision : 1,
    provenance: normalizeWhitespace(input.provenance || (isImplicit ? "system_suggestion" : "user_provided"))
  };
}

export function createArgumentRecord(input = {}) {
  const speaker = input.speaker || "user";
  const confirmationStatus = speaker !== "user"
    ? "attributed_external"
    : (CONFIRMATION_STATUSES.includes(input.confirmationStatus)
      ? input.confirmationStatus
      : "unconfirmed_candidate");

  return {
    schemaVersion: ARGUMENTATION_SCHEMA_VERSION,
    nodeType: "ArgumentRecord",
    argumentId: input.argumentId || `arg_${input.index ?? 1}`,
    claimId: input.claimId || null,
    premiseIds: Array.isArray(input.premiseIds) ? [...input.premiseIds] : [],
    conclusionId: input.conclusionId || input.claimId || null,
    assumptionCandidates: Array.isArray(input.assumptionCandidates)
      ? input.assumptionCandidates.slice(0, ARGUMENTATION_LIMITS.MAX_ASSUMPTION_CANDIDATES)
      : [],
    evidenceRefs: Array.isArray(input.evidenceRefs) ? [...input.evidenceRefs] : [],
    argumentType: normalizeWhitespace(input.argumentType || "general"),
    sourcePropositionId: input.sourcePropositionId || null,
    sourcePropositionRevision: Number.isInteger(input.sourcePropositionRevision) && input.sourcePropositionRevision >= 1
      ? input.sourcePropositionRevision
      : null,
    stage: typeof input.stage === "number" ? input.stage : null,
    speaker,
    attribution: normalizeWhitespace(input.attribution || (speaker === "user" ? "self" : "third_party")),
    context: normalizeWhitespace(input.context || "genel") || "genel",
    modality: input.modality || "descriptive",
    sourceSpan: input.sourceSpan ? structuredClone(input.sourceSpan) : null,
    confirmationStatus,
    revision: Number.isInteger(input.revision) && input.revision >= 1 ? input.revision : 1,
    provenance: normalizeWhitespace(input.provenance || "user_provided"),
    toulmin: input.toulmin ? structuredClone(input.toulmin) : null,
    schemes: Array.isArray(input.schemes) ? [...input.schemes] : []
  };
}

export function createArgumentRelation(input = {}) {
  const relationType = ARGUMENT_RELATION_TYPES.includes(input.relationType)
    ? input.relationType
    : "depends_on";
  return {
    schemaVersion: ARGUMENTATION_SCHEMA_VERSION,
    nodeType: "ArgumentRelation",
    relationId: input.relationId || `ar_${input.fromId || "a"}_${relationType}_${input.toId || "b"}`,
    fromId: String(input.fromId || ""),
    toId: String(input.toId || ""),
    relationType,
    targetEdgeId: input.targetEdgeId || null,
    context: normalizeWhitespace(input.context || "genel") || "genel",
    confirmationStatus: CONFIRMATION_STATUSES.includes(input.confirmationStatus)
      ? input.confirmationStatus
      : "unconfirmed_candidate",
    rationaleTr: normalizeWhitespace(input.rationaleTr || ""),
    isLogicalRefutation: false // An objection/attack is NOT automatically a refutation
  };
}
