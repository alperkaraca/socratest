// =============================================================================
// SOCRATEST — CORRECTIVE LEARNING CANDIDATES API (Sprint 22.4A)
// Consent-gated, owner-authenticated, tombstone-enforced candidate generation
// from arena_duel_learning_events + reflective_reviews + corrective_dialogues.
// Never auto-promotes candidates or alters live SADE/philosopher behavior.
// Never logs raw user feedback text or access tokens.
// =============================================================================

import {
  CORRECTIVE_LEARNING_SCHEMA_VERSION,
  buildCorrectiveLearningCandidate,
  transitionCandidateStatus
} from "../strategy/corrective-learning.js";
import {
  duelRevocationKey,
  eventRevocationKey,
  resolveArenaDuelCallerOwnerHash,
  timingSafeEqualHex
} from "./arena-duel-learning-api.js";

const MAX_BODY_BYTES = 16384;

function reply(status, body, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers }
  });
}

async function readJsonBounded(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function safeJsonParse(raw) {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function revokeDerivedCandidatesForTarget(db, { duelId = "", eventId = "", nowIso = new Date().toISOString() } = {}) {
  if (!db || (!duelId && !eventId)) return 0;
  try {
    const rowsRes = eventId
      ? await db.prepare("SELECT candidate_id, candidate_json FROM sade_corrective_learning_candidates WHERE event_id = ?").bind(eventId).all()
      : await db.prepare("SELECT candidate_id, candidate_json FROM sade_corrective_learning_candidates WHERE duel_id = ?").bind(duelId).all();
    const rows = Array.isArray(rowsRes?.results) ? rowsRes.results : [];
    let count = 0;
    for (const row of rows) {
      const parsed = safeJsonParse(row.candidate_json) || { candidateId: row.candidate_id, status: "proposed" };
      const revoked = transitionCandidateStatus(parsed, "revoked", {
        reason: "source_consent_revoked_or_deleted",
        nowIso
      });
      await db.prepare(
        `UPDATE sade_corrective_learning_candidates
            SET status = 'revoked',
                correction_scope = '[revoked]',
                candidate_json = ?,
                revoked_at = ?,
                updated_at = ?
          WHERE candidate_id = ?`
      ).bind(
        JSON.stringify(revoked.candidate),
        nowIso,
        nowIso,
        row.candidate_id
      ).run();
      count += 1;
    }
    return count;
  } catch {
    // Backward compatibility if migration 0011 is not yet applied
    return 0;
  }
}

export async function handleCorrectiveLearningRequest(request, env) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return reply(403, { ok: false, code: "origin_not_allowed" });
  }

  const db = env?.SOCRATEST_DB;
  if (!db) return reply(503, { ok: false, code: "unavailable" });

  const caller = await resolveArenaDuelCallerOwnerHash(request, db);
  if (!caller.ownerHash) {
    return reply(403, { ok: false, code: "unauthorized_owner" });
  }

  if (request.method === "POST") {
    const body = await readJsonBounded(request);
    if (!body || typeof body !== "object") {
      return reply(400, { ok: false, code: "invalid_json" });
    }
    const eventId = String(body.eventId || "").trim();
    if (!eventId) {
      return reply(400, { ok: false, code: "missing_event_id" });
    }

    try {
      const eventRow = await db
        .prepare("SELECT * FROM arena_duel_learning_events WHERE event_id = ? LIMIT 1")
        .bind(eventId)
        .first();

      // Check tombstone BEFORE anything else
      const eventTombstone = await db
        .prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key = ? LIMIT 1")
        .bind(eventRevocationKey(eventId))
        .first();
      if (eventTombstone) {
        return reply(410, { ok: false, code: "event_revoked" });
      }

      if (!eventRow) {
        return reply(404, { ok: false, code: "event_not_found" });
      }

      const duelId = String(eventRow.duel_id || "").trim();
      const duelTombstone = await db
        .prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key = ? LIMIT 1")
        .bind(duelRevocationKey(duelId))
        .first();
      if (duelTombstone) {
        return reply(410, { ok: false, code: "duel_revoked" });
      }

      // Strict ownership check (IDOR protection)
      if (!eventRow.owner_token_hash || !timingSafeEqualHex(caller.ownerHash, eventRow.owner_token_hash)) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }

      // Consent check (strictly requires explicit duel_text_contribution or consent.granted === true)
      const parsedEvent = safeJsonParse(eventRow.event_json) || {};
      const consentScope = String(eventRow.consent_scope || parsedEvent?.consent?.scope || "").trim();
      const consentGranted =
        consentScope === "duel_text_contribution" ||
        Boolean(eventRow.consent_given) ||
        Boolean(parsedEvent?.consent?.granted);
      if (!consentGranted) {
        return reply(403, { ok: false, code: "consent_required" });
      }

      // Never overwrite an already revoked candidate!
      const existingCandidate = await db
        .prepare("SELECT candidate_id, status FROM sade_corrective_learning_candidates WHERE event_id = ? LIMIT 1")
        .bind(eventId)
        .first();
      if (existingCandidate && existingCandidate.status === "revoked") {
        return reply(410, { ok: false, code: "candidate_revoked" });
      }

      // Load reflective review & optional corrective dialogue
      const reviewRow = await db
        .prepare("SELECT * FROM arena_duel_reflective_reviews WHERE event_id = ? LIMIT 1")
        .bind(eventId)
        .first();
      if (!reviewRow) {
        return reply(409, { ok: false, code: "reflective_review_required" });
      }
      if (!timingSafeEqualHex(caller.ownerHash, reviewRow.owner_token_hash)) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }

      let correctiveRow = null;
      try {
        correctiveRow = await db
          .prepare("SELECT * FROM arena_duel_corrective_dialogues WHERE event_id = ? LIMIT 1")
          .bind(eventId)
          .first();
      } catch {
        correctiveRow = null;
      }

      const parsedReview = safeJsonParse(reviewRow.review_json) || {};
      const parsedCorrective = correctiveRow ? (safeJsonParse(correctiveRow.corrective_json) || {}) : null;

      const built = buildCorrectiveLearningCandidate({
        event: {
          ...parsedEvent,
          eventId: eventRow.event_id,
          duelId: eventRow.duel_id,
          turnId: eventRow.turn_id,
          philosopherId: eventRow.philosopher_id,
          philosopherPersonaVersion: eventRow.philosopher_persona_version || parsedEvent.philosopherPersonaVersion || "unknown",
          userArgument: parsedEvent.observation?.userArgument || parsedEvent.userArgument || eventRow.user_argument || "",
          philosopherReply: parsedEvent.observation?.philosopherReply || parsedEvent.philosopherReply || eventRow.philosopher_reply || "",
          userFeedback: eventRow.user_feedback || parsedEvent.userFeedback || parsedEvent.feedback?.userFeedback || "misrepresented",
          feedbackReason: eventRow.feedback_reason || parsedEvent.feedback?.reason || parsedEvent.feedback?.feedbackReason || "",
          consentGiven: true,
          consentVersion: eventRow.consent_version || parsedEvent.consent?.version || "arena-duel-v1"
        },
        review: {
          ...parsedReview,
          reviewId: reviewRow.review_id,
          verdict: reviewRow.verdict,
          uncertainty: reviewRow.uncertainty,
          engineVersion: reviewRow.engine_version,
          philosopherId: reviewRow.philosopher_id,
          philosopherPersonaVersion: reviewRow.philosopher_persona_version
        },
        corrective: parsedCorrective ? {
          ...parsedCorrective,
          correctiveId: correctiveRow.corrective_id,
          outcomeMode: correctiveRow.outcome_mode,
          engineVersion: correctiveRow.engine_version
        } : null,
        isRevoked: false
      });

      if (!built.ok || !built.candidate) {
        return reply(422, { ok: false, code: built.code || "candidate_build_failed" });
      }

      const c = built.candidate;
      const now = new Date().toISOString();

      await db.prepare(
        `INSERT INTO sade_corrective_learning_candidates (
           candidate_id, event_id, duel_id, turn_id, review_id, corrective_id,
           philosopher_id, philosopher_persona_version, error_class, status,
           correction_scope, source_engine_version, schema_version,
           owner_token_hash, candidate_json, revoked_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
         ON CONFLICT(event_id) DO UPDATE SET
           review_id = excluded.review_id,
           corrective_id = excluded.corrective_id,
           error_class = excluded.error_class,
           status = CASE WHEN sade_corrective_learning_candidates.status = 'revoked' THEN 'revoked' ELSE excluded.status END,
           correction_scope = CASE WHEN sade_corrective_learning_candidates.status = 'revoked' THEN '[revoked]' ELSE excluded.correction_scope END,
           candidate_json = CASE WHEN sade_corrective_learning_candidates.status = 'revoked' THEN sade_corrective_learning_candidates.candidate_json ELSE excluded.candidate_json END,
           updated_at = excluded.updated_at`
      ).bind(
        c.candidateId,
        c.provenance.eventId,
        c.provenance.duelId,
        c.provenance.turnId,
        c.provenance.reviewId,
        c.provenance.correctiveId,
        c.provenance.philosopherId,
        c.provenance.philosopherPersonaVersion,
        c.errorClass,
        c.status,
        c.correctionScope,
        c.engineVersion,
        CORRECTIVE_LEARNING_SCHEMA_VERSION,
        caller.ownerHash,
        JSON.stringify(c),
        now,
        now
      ).run();

      return reply(200, {
        ok: true,
        code: existingCandidate ? "candidate_updated" : "candidate_created",
        candidate: c
      });
    } catch {
      return reply(503, { ok: false, code: "unavailable" });
    }
  }

  if (request.method === "GET") {
    const url = new URL(request.url);
    const duelId = (url.searchParams.get("duelId") || "").trim();
    const eventId = (url.searchParams.get("eventId") || "").trim();
    if (!duelId && !eventId) {
      return reply(400, { ok: false, code: "missing_identifier" });
    }
    try {
      const rowsRes = eventId
        ? await db.prepare("SELECT owner_token_hash, status, candidate_json FROM sade_corrective_learning_candidates WHERE event_id = ?").bind(eventId).all()
        : await db.prepare("SELECT owner_token_hash, status, candidate_json FROM sade_corrective_learning_candidates WHERE duel_id = ? ORDER BY created_at ASC").bind(duelId).all();
      const rows = Array.isArray(rowsRes?.results) ? rowsRes.results : [];
      if (rows.length > 0 && rows.some(r => !timingSafeEqualHex(caller.ownerHash, r.owner_token_hash))) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }
      const candidates = rows
        .map(r => safeJsonParse(r.candidate_json))
        .filter(Boolean);
      return reply(200, { ok: true, candidates });
    } catch {
      return reply(503, { ok: false, code: "unavailable" });
    }
  }

  if (request.method === "DELETE") {
    const url = new URL(request.url);
    const duelId = (url.searchParams.get("duelId") || "").trim();
    const eventId = (url.searchParams.get("eventId") || "").trim();
    if (!duelId && !eventId) {
      return reply(400, { ok: false, code: "missing_identifier" });
    }
    try {
      const ownerRow = eventId
        ? await db.prepare("SELECT owner_token_hash FROM sade_corrective_learning_candidates WHERE event_id = ? LIMIT 1").bind(eventId).first()
        : await db.prepare("SELECT owner_token_hash FROM sade_corrective_learning_candidates WHERE duel_id = ? LIMIT 1").bind(duelId).first();
      if (ownerRow && (!ownerRow.owner_token_hash || !timingSafeEqualHex(caller.ownerHash, ownerRow.owner_token_hash))) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }
      const revokedCount = await revokeDerivedCandidatesForTarget(db, { duelId, eventId });
      return reply(200, { ok: true, code: "candidates_revoked", revokedCount });
    } catch {
      return reply(503, { ok: false, code: "unavailable" });
    }
  }

  return reply(405, { ok: false, code: "method_not_allowed" }, { Allow: "GET, POST, DELETE" });
}
