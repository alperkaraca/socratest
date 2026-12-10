// =============================================================================
// SOCRATEST — ARENA DUEL LEARNING EVENTS & CONSENT CONTRACT (Sprint 21 — B2–B5)
// Strictly separated from textless sade_brain_signals. Pure, zero DOM/fetch.
// =============================================================================

import {
  ARENA_DUEL_REFEREE_VERSION,
  USER_MOVE_TYPES,
  SADE_MOVE_TYPES
} from "../experience/arena-duel.js";

export const ARENA_DUEL_LEARNING_ENDPOINT = "/api/arena-duel-learning";
export const ARENA_DUEL_LEARNING_SCHEMA_VERSION = "arena-duel-event-v1";
export const ARENA_DUEL_TEXT_CONSENT_VERSION = 1;

export const CONSENT_SCOPES = Object.freeze({
  PERSONAL_HISTORY: "personal_history",
  TEXTLESS_LEARNING: "textless_learning",
  DUEL_TEXT_CONTRIBUTION: "duel_text_contribution"
});

export const ARENA_DUEL_TEXT_LIMITS = Object.freeze({
  topic: 200,
  openingCritique: 500,
  userArgument: 600,
  philosopherReply: 520,
  contextTurn: 420
});

const VALID_FEEDBACK = [null, "helpful", "unhelpful", "misrepresented"];
const VALID_RELEVANCE = ["ilgili", "ilgisiz", "yetersiz"];
const VALID_SOURCES = ["gemini", "local"];
const SAFE_ID_RE = /^[a-z0-9_-]{4,80}$/i;

function boundedText(value, limit, fieldName, truncatedFields) {
  const raw = String(value || "").trim();
  if (raw.length > limit) {
    truncatedFields.push(fieldName);
    return raw.slice(0, limit);
  }
  return raw;
}

/**
 * Builds a structured, schema-aligned Arena Duel turn event for consent-gated sharing.
 * Explicitly separates:
 * - observation (userArgument, philosopherReply, context)
 * - userMoveType vs sadeMoveType
 * - automaticEvaluation (never treated as human-reviewed ground truth)
 * - userFeedback (separate from logical validity)
 * - review (always initialized to unreviewed on client)
 */
export function buildArenaDuelLearningEvent({
  eventId,
  duelSession,
  roundRecord,
  consentScope,
  consentVersion = ARENA_DUEL_TEXT_CONSENT_VERSION
} = {}) {
  if (consentScope !== CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION) return null;
  if (!duelSession || !roundRecord) return null;

  const truncatedFields = [];
  const priorTurns = (duelSession.rounds || [])
    .filter(r => r.round < roundRecord.round)
    .slice(-2)
    .map((r, idx) => ({
      round: r.round,
      userArgument: boundedText(r.userArgument, ARENA_DUEL_TEXT_LIMITS.contextTurn, `context_user_${idx}`, truncatedFields),
      philosopherReply: boundedText(r.philosopherReply, ARENA_DUEL_TEXT_LIMITS.contextTurn, `context_phil_${idx}`, truncatedFields)
    }));

  const resolvedEventId = String(eventId || roundRecord.turnId || "").trim();
  if (!SAFE_ID_RE.test(resolvedEventId)) return null;

  return {
    schemaVersion: ARENA_DUEL_LEARNING_SCHEMA_VERSION,
    eventId: resolvedEventId,
    duelId: String(duelSession.duelId || "").trim().slice(0, 80),
    turnId: String(roundRecord.turnId || resolvedEventId).trim().slice(0, 80),
    parentTurnId: roundRecord.parentTurnId ? String(roundRecord.parentTurnId).trim().slice(0, 80) : null,
    round: Number(roundRecord.round) || 1,
    topic: boundedText(duelSession.topic, ARENA_DUEL_TEXT_LIMITS.topic, "topic", truncatedFields),
    philosopherId: String(duelSession.philosopher?.id || "socrates").trim().slice(0, 60),
    consent: {
      scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION,
      version: Number(consentVersion) || ARENA_DUEL_TEXT_CONSENT_VERSION
    },
    observation: {
      openingCritique: boundedText(duelSession.openingCritique, ARENA_DUEL_TEXT_LIMITS.openingCritique, "openingCritique", truncatedFields),
      priorTurns,
      userArgument: boundedText(roundRecord.userArgument, ARENA_DUEL_TEXT_LIMITS.userArgument, "userArgument", truncatedFields),
      philosopherReply: boundedText(roundRecord.philosopherReply, ARENA_DUEL_TEXT_LIMITS.philosopherReply, "philosopherReply", truncatedFields),
      truncatedFields
    },
    userMoveType: USER_MOVE_TYPES.includes(roundRecord.userMoveType) ? roundRecord.userMoveType : "unclear",
    sadeMoveType: SADE_MOVE_TYPES.includes(roundRecord.sadeMoveType) ? roundRecord.sadeMoveType : "none",
    provenance: {
      responseSource: VALID_SOURCES.includes(roundRecord.source) ? roundRecord.source : "local",
      modelVersion: roundRecord.modelVersion ? String(roundRecord.modelVersion).slice(0, 80) : null,
      promptVersion: roundRecord.promptVersion ? String(roundRecord.promptVersion).slice(0, 80) : null,
      refereeVersion: ARENA_DUEL_REFEREE_VERSION,
      schemaVersion: ARENA_DUEL_LEARNING_SCHEMA_VERSION
    },
    automaticEvaluation: {
      sourceKind: "automatic",
      relevanceLabel: VALID_RELEVANCE.includes(roundRecord.relevanceLabel) ? roundRecord.relevanceLabel : "yetersiz",
      dialecticalActivityScore: Number(roundRecord.dialecticalActivityScore ?? roundRecord.moveScore) || 0,
      groundingSufficient: Boolean(roundRecord.groundingSufficient),
      philosopherConcededRaw: Boolean(roundRecord.rawPhilosopherConceded ?? roundRecord.philosopherConceded),
      evaluatorComponent: "sade_arena_duel_referee",
      evaluatorVersion: ARENA_DUEL_REFEREE_VERSION
    },
    userFeedback: VALID_FEEDBACK.includes(roundRecord.userFeedback) ? roundRecord.userFeedback : null,
    review: {
      status: "unreviewed",
      reviewedRelevanceLabel: null,
      uncertainty: "high"
    }
  };
}

/**
 * Server-side strict validator for incoming Arena Duel learning uploads.
 * Never trusts client-supplied review status or verified labels; always forces unreviewed.
 */
export function validateArenaDuelLearningUpload(payload) {
  if (!payload || typeof payload !== "object") return null;
  if (payload.schemaVersion !== ARENA_DUEL_LEARNING_SCHEMA_VERSION) return null;
  if (payload.consent?.scope !== CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION) return null;
  if (Number(payload.consent?.version) !== ARENA_DUEL_TEXT_CONSENT_VERSION) return null;

  const eventId = String(payload.eventId || "").trim();
  const duelId = String(payload.duelId || "").trim();
  const turnId = String(payload.turnId || "").trim();
  const philosopherId = String(payload.philosopherId || "").trim();
  if (!SAFE_ID_RE.test(eventId) || !SAFE_ID_RE.test(duelId) || !SAFE_ID_RE.test(turnId) || !SAFE_ID_RE.test(philosopherId)) {
    return null;
  }

  const obs = payload.observation;
  if (!obs || typeof obs !== "object") return null;
  const userArgument = String(obs.userArgument || "").trim();
  const philosopherReply = String(obs.philosopherReply || "").trim();
  const openingCritique = String(obs.openingCritique || "").trim();
  if (userArgument.length < 3 || userArgument.length > ARENA_DUEL_TEXT_LIMITS.userArgument) return null;
  if (philosopherReply.length < 5 || philosopherReply.length > ARENA_DUEL_TEXT_LIMITS.philosopherReply) return null;
  if (openingCritique.length > ARENA_DUEL_TEXT_LIMITS.openingCritique) return null;

  const userMoveType = USER_MOVE_TYPES.includes(payload.userMoveType) ? payload.userMoveType : null;
  const sadeMoveType = SADE_MOVE_TYPES.includes(payload.sadeMoveType) ? payload.sadeMoveType : null;
  const responseSource = VALID_SOURCES.includes(payload.provenance?.responseSource) ? payload.provenance.responseSource : null;
  if (!userMoveType || !sadeMoveType || !responseSource) return null;

  const autoEval = payload.automaticEvaluation;
  if (!autoEval || typeof autoEval !== "object" || !VALID_RELEVANCE.includes(autoEval.relevanceLabel)) return null;

  const userFeedback = VALID_FEEDBACK.includes(payload.userFeedback) ? payload.userFeedback : null;

  return {
    schemaVersion: ARENA_DUEL_LEARNING_SCHEMA_VERSION,
    eventId,
    duelId,
    turnId,
    parentTurnId: payload.parentTurnId && SAFE_ID_RE.test(String(payload.parentTurnId)) ? String(payload.parentTurnId) : null,
    round: Math.max(1, Math.min(5, Number(payload.round) || 1)),
    topic: String(payload.topic || "").trim().slice(0, ARENA_DUEL_TEXT_LIMITS.topic),
    philosopherId,
    consent: {
      scope: CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION,
      version: ARENA_DUEL_TEXT_CONSENT_VERSION
    },
    observation: {
      openingCritique,
      priorTurns: Array.isArray(obs.priorTurns)
        ? obs.priorTurns.slice(-2).map(t => ({
            round: Math.max(1, Math.min(5, Number(t?.round) || 1)),
            userArgument: String(t?.userArgument || "").trim().slice(0, ARENA_DUEL_TEXT_LIMITS.contextTurn),
            philosopherReply: String(t?.philosopherReply || "").trim().slice(0, ARENA_DUEL_TEXT_LIMITS.contextTurn)
          }))
        : [],
      userArgument,
      philosopherReply,
      truncatedFields: Array.isArray(obs.truncatedFields)
        ? obs.truncatedFields.map(f => String(f).slice(0, 40)).slice(0, 10)
        : []
    },
    userMoveType,
    sadeMoveType,
    provenance: {
      responseSource,
      modelVersion: payload.provenance?.modelVersion ? String(payload.provenance.modelVersion).slice(0, 80) : null,
      promptVersion: payload.provenance?.promptVersion ? String(payload.provenance.promptVersion).slice(0, 80) : null,
      refereeVersion: String(payload.provenance?.refereeVersion || ARENA_DUEL_REFEREE_VERSION).slice(0, 80),
      schemaVersion: ARENA_DUEL_LEARNING_SCHEMA_VERSION
    },
    automaticEvaluation: {
      sourceKind: "automatic",
      relevanceLabel: autoEval.relevanceLabel,
      dialecticalActivityScore: Math.max(0, Math.min(100, Number(autoEval.dialecticalActivityScore) || 0)),
      groundingSufficient: Boolean(autoEval.groundingSufficient),
      philosopherConcededRaw: Boolean(autoEval.philosopherConcededRaw),
      evaluatorComponent: String(autoEval.evaluatorComponent || "sade_arena_duel_referee").slice(0, 80),
      evaluatorVersion: String(autoEval.evaluatorVersion || ARENA_DUEL_REFEREE_VERSION).slice(0, 80)
    },
    userFeedback,
    // Server ALWAYS enforces unreviewed status on client uploads (K11).
    review: {
      status: "unreviewed",
      reviewedRelevanceLabel: null,
      uncertainty: "high"
    }
  };
}

export function validateArenaDuelFeedbackPatch(payload) {
  if (!payload || typeof payload !== "object") return null;
  const eventId = String(payload.eventId || "").trim();
  if (!SAFE_ID_RE.test(eventId)) return null;
  if (!VALID_FEEDBACK.includes(payload.userFeedback)) return null;
  return { eventId, userFeedback: payload.userFeedback };
}
