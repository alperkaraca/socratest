/**
 * Socratest Sprint 06 (v6.0.0) — Layered Philosophical Memory Data Model (§5, §6, §11, §12, §14, §36)
 *
 * Domain-independent core memory structures (Working, Episodic, Semantic, Temporal)
 * cleanly separated from Socratest presentation terminology.
 */
import { normalizeWhitespace } from "../core/model.js";

export const MEMORY_SCHEMA_VERSION = "1.0.0";

export const MEMORY_TYPES = Object.freeze({
  WORKING: "working",
  EPISODIC: "episodic",
  SEMANTIC: "semantic",
  TEMPORAL: "temporal"
});

export const MEMORY_STATUSES = Object.freeze([
  "tentative",
  "confirmed",
  "superseded",
  "retracted",
  "rejected",
  "unresolved",
  "deleted"
]);

export const MEMORY_CONSENT_MODES = Object.freeze({
  OFF: "off",
  LOCAL_ONLY: "local_only",
  ACCOUNT_CLOUD: "account_cloud"
});

export const TEMPORAL_TRANSITION_KINDS = Object.freeze([
  "reaffirmation",
  "clarification",
  "qualification",
  "scope_restriction",
  "exception_introduction",
  "value_reprioritization",
  "explicit_belief_revision",
  "retraction",
  "unresolved_tension",
  "different_context"
]);

export const GRAPH_NODE_TYPES = Object.freeze([
  "position",
  "concept",
  "value",
  "principle",
  "unresolved_question",
  "dialogue",
  "context",
  "revision"
]);

export const GRAPH_RELATION_TYPES = Object.freeze([
  "mentions_concept",
  "endorses_position",
  "qualifies_position",
  "provides_reason",
  "supports",
  "challenges",
  "introduces_exception",
  "shares_context",
  "differs_by_context",
  "revises",
  "supersedes",
  "retracts",
  "potential_value_tension",
  "verified_formal_contradiction",
  "explored_in",
  "originates_from",
  "remains_unresolved"
]);

export function generateMemoryId(prefix = "mem") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * §6.1 Working Memory — temporary active dialogue state.
 */
export function createWorkingMemoryState(input = {}) {
  return {
    memoryType: MEMORY_TYPES.WORKING,
    dialogueId: input.dialogueId || generateMemoryId("dlg"),
    topic: normalizeWhitespace(input.topic || "Felsefi Sorgulama") || "Felsefi Sorgulama",
    currentQuestion: normalizeWhitespace(input.currentQuestion || ""),
    relevantPropositions: Array.isArray(input.relevantPropositions) ? [...input.relevantPropositions] : [],
    openClarifications: Array.isArray(input.openClarifications) ? [...input.openClarifications] : [],
    reasoningRevision: Number.isFinite(input.reasoningRevision) ? input.reasoningRevision : 1,
    activeStrategy: input.activeStrategy || null,
    retrievedMemories: Array.isArray(input.retrievedMemories) ? [...input.retrievedMemories] : [],
    sessionPreferences: {
      privacyMode: input.sessionPreferences?.privacyMode || "full_local",
      memoryMode: input.sessionPreferences?.memoryMode || MEMORY_CONSENT_MODES.OFF,
      allowPriorMemoryThisSession: Boolean(input.sessionPreferences?.allowPriorMemoryThisSession)
    },
    isTemporary: true,
    updatedAt: new Date().toISOString()
  };
}

/**
 * §6.2 Episodic Memory — completed dialogue record (when authorized).
 * Full transcripts are omitted by default unless explicitly authorized (§7, §10).
 */
export function createEpisodicMemoryRecord(input = {}) {
  const now = new Date().toISOString();
  return {
    schemaVersion: MEMORY_SCHEMA_VERSION,
    memoryType: MEMORY_TYPES.EPISODIC,
    dialogueId: String(input.dialogueId || generateMemoryId("dlg")),
    accountScope: String(input.accountScope || "local_device"),
    date: input.date || now,
    recordedAt: input.recordedAt || now,
    topic: normalizeWhitespace(input.topic || "Felsefi Sorgulama") || "Felsefi Sorgulama",
    summaryTr: normalizeWhitespace(input.summaryTr || ""),
    relevantUserStatements: Array.isArray(input.relevantUserStatements) ? input.relevantUserStatements : [],
    portraitSummary: input.portraitSummary || null,
    portraitId: input.portraitId || null,
    unresolvedQuestions: Array.isArray(input.unresolvedQuestions) ? input.unresolvedQuestions : [],
    concepts: Array.isArray(input.concepts) ? [...new Set(input.concepts)] : [],
    parentDialogueId: input.parentDialogueId || null,
    originatingQuestionId: input.originatingQuestionId || null,
    originatingQuestionText: input.originatingQuestionText ? normalizeWhitespace(input.originatingQuestionText) : null,
    fullTranscriptIncluded: Boolean(input.fullTranscriptIncluded),
    transcript: input.fullTranscriptIncluded && Array.isArray(input.transcript) ? input.transcript : null,
    consentEventId: input.consentEventId || null,
    reasoningRevision: Number.isFinite(input.reasoningRevision) ? input.reasoningRevision : 1,
    status: input.status === "deleted" ? "deleted" : "active",
    sourceOrigin: input.sourceOrigin || "socratest_v6",
    idempotencyKey: input.idempotencyKey || `ep_${input.dialogueId || "unknown"}`
  };
}

/**
 * §6.3 & §11 Semantic Philosophical Memory Record.
 * Represents evidence of what a user expressed — NEVER proof of objective truth.
 */
export function createSemanticMemoryRecord(input = {}) {
  const now = new Date().toISOString();
  const status = MEMORY_STATUSES.includes(input.status) ? input.status : "tentative";
  return {
    schemaVersion: MEMORY_SCHEMA_VERSION,
    memoryType: MEMORY_TYPES.SEMANTIC,
    memoryId: String(input.memoryId || generateMemoryId("mem")),
    accountScope: String(input.accountScope || "local_device"),
    originatingDialogueId: String(input.originatingDialogueId || input.dialogueId || ""),
    supportingStatementIds: Array.isArray(input.supportingStatementIds)
      ? [...new Set(input.supportingStatementIds.filter(Boolean).map(String))]
      : [],
    supportingPropositionIds: Array.isArray(input.supportingPropositionIds)
      ? [...new Set(input.supportingPropositionIds.filter(Boolean).map(String))]
      : [],
    originalUserWording: normalizeWhitespace(input.originalUserWording || ""),
    normalizedInterpretation: normalizeWhitespace(input.normalizedInterpretation || input.position || input.originalUserWording || ""),
    concept: String(input.concept || "genel").toLocaleLowerCase("tr-TR"),
    concepts: Array.isArray(input.concepts) ? [...new Set(input.concepts.map(c => String(c).toLocaleLowerCase("tr-TR")))] : [],
    position: normalizeWhitespace(input.position || input.normalizedInterpretation || input.originalUserWording || ""),
    context: normalizeWhitespace(input.context || "genel") || "genel",
    epistemicCategory: input.epistemicCategory || "user_authored_statement",
    attribution: input.attribution || "self",
    confirmationStatus: input.confirmationStatus || (status === "confirmed" ? "user_confirmed" : "tentative"),
    revisionStatus: input.revisionStatus || "current",
    relatedValues: Array.isArray(input.relatedValues) ? [...new Set(input.relatedValues)] : [],
    relatedPrinciples: Array.isArray(input.relatedPrinciples) ? [...new Set(input.relatedPrinciples)] : [],
    reasoningRevision: Number.isFinite(input.reasoningRevision) ? input.reasoningRevision : 1,
    memoryRevision: Number.isFinite(input.memoryRevision) ? input.memoryRevision : 1,
    consentEventId: input.consentEventId || null,
    validFrom: input.validFrom || input.createdAt || now,
    recordedAt: input.recordedAt || input.createdAt || now,
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    lastReaffirmedAt: input.lastReaffirmedAt || null,
    supersedesMemoryId: input.supersedesMemoryId || null,
    supersededByMemoryId: input.supersededByMemoryId || null,
    status,
    representsObjectiveTruth: false,
    idempotencyKey: input.idempotencyKey || null
  };
}
