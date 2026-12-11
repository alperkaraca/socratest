// =============================================================================
// SOCRATEST / SADE — REFLECTIVE FEEDBACK REVIEW API (Sprint 22.2)
// Evidence-grounded review endpoint: POST /api/arena-duel-reflective-review
// Enforces:
// - Same-origin & Content-Type checks
// - Sprint 22.1 ownership authorization (auth_sessions OR X-Arena-Duel-Token)
// - Revocation tombstone enforcement (deleted/revoked duels return 410, NEVER re-write)
// - Schema + verbatim quote verification before persisting or returning
// - Idempotent upsert per event_id (never bloats rows on repeat calls)
// - Never promotes reflective reviews to verified training labels
// =============================================================================

import {
  REFLECTIVE_REVIEW_ENGINE_VERSION,
  REFLECTIVE_REVIEW_SCHEMA_VERSION,
  analyzeReflectiveFeedback,
  validateReflectiveReviewResult
} from "../strategy/reflective-feedback-review.js";
import {
  resolveArenaDuelCallerOwnerHash,
  timingSafeEqualHex,
  duelRevocationKey,
  eventRevocationKey
} from "./arena-duel-learning-api.js";

const MAX_REVIEW_REQUEST_BYTES = 16384;
const SAFE_ID_RE = /^[a-z0-9_-]{4,80}$/i;

function reply(status, body, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers }
  });
}

async function readJsonBounded(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_REVIEW_REQUEST_BYTES);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > MAX_REVIEW_REQUEST_BYTES) {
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

export async function handleReflectiveFeedbackReviewRequest(request, env) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return reply(403, { ok: false, code: "origin_not_allowed" });
  }

  if (request.method !== "POST") {
    return reply(405, { ok: false, code: "method_not_allowed" }, { Allow: "POST" });
  }

  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(415, { ok: false, code: "unsupported_media_type" });
  }

  const db = env?.SOCRATEST_DB;
  if (!db) {
    return reply(503, {
      ok: false,
      code: "analysis_unavailable",
      verdict: "analysis_unavailable",
      uncertainty: "high"
    });
  }

  const body = await readJsonBounded(request);
  if (!body || typeof body !== "object") {
    return reply(400, { ok: false, code: "invalid_request_payload" });
  }

  const eventId = String(body.eventId || "").trim();
  const bodyDuelId = String(body.duelId || "").trim();
  if (!SAFE_ID_RE.test(eventId)) {
    return reply(400, { ok: false, code: "invalid_event_id" });
  }

  try {
    const caller = await resolveArenaDuelCallerOwnerHash(request, db);
    if (!caller.ownerHash) {
      return reply(403, { ok: false, code: "unauthorized_owner" });
    }

    const eventKey = eventRevocationKey(eventId);
    const bodyDuelKey = SAFE_ID_RE.test(bodyDuelId) ? duelRevocationKey(bodyDuelId) : eventKey;
    const revokedEarly = await db
      .prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key IN (?, ?) LIMIT 1")
      .bind(eventKey, bodyDuelKey)
      .first();
    if (revokedEarly?.target_key) {
      return reply(410, { ok: false, code: "duel_revoked", eventId, ...(bodyDuelId ? { duelId: bodyDuelId } : {}) });
    }

    const row = await db
      .prepare(
        `SELECT event_id, duel_id, philosopher_id, philosopher_persona_version,
                user_feedback, feedback_id, feedback_reason, owner_token_hash, event_json
         FROM arena_duel_learning_events
         WHERE event_id = ?
         LIMIT 1`
      )
      .bind(eventId)
      .first();

    if (!row?.event_json) {
      return reply(404, { ok: false, code: "event_not_found" });
    }

    // Fail-closed ownership verification: user can ONLY review their own authorized events
    if (!row.owner_token_hash || !timingSafeEqualHex(caller.ownerHash, row.owner_token_hash)) {
      return reply(403, { ok: false, code: "unauthorized_owner" });
    }

    const duelKey = duelRevocationKey(row.duel_id);
    const revokedDuel = await db
      .prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key = ? LIMIT 1")
      .bind(duelKey)
      .first();
    if (revokedDuel?.target_key) {
      return reply(410, { ok: false, code: "duel_revoked", eventId, duelId: row.duel_id });
    }

    const parsedEvent = JSON.parse(row.event_json);
    const obs = parsedEvent.observation || {};
    const effectiveFeedbackType = row.user_feedback ?? parsedEvent.userFeedback ?? null;
    const effectiveReason = row.feedback_reason ?? parsedEvent.feedback?.reason ?? null;

    const sources = {
      userArgument: obs.userArgument || "",
      philosopherReply: obs.philosopherReply || "",
      openingCritique: obs.openingCritique || "",
      priorTurns: Array.isArray(obs.priorTurns) ? obs.priorTurns : []
    };

    const review = analyzeReflectiveFeedback({
      ...sources,
      philosopherId: row.philosopher_id || parsedEvent.philosopherId,
      philosopherPersonaVersion: row.philosopher_persona_version || parsedEvent.philosopherPersonaVersion,
      feedbackType: effectiveFeedbackType,
      feedbackReason: effectiveReason,
      refereeEvaluation: parsedEvent.automaticEvaluation || null,
      analysisMode: "server_deterministic"
    });

    const validation = validateReflectiveReviewResult(review, sources);
    if (!validation.valid) {
      return reply(503, {
        ok: false,
        code: "analysis_unavailable",
        verdict: "analysis_unavailable",
        uncertainty: "high",
        validationErrors: validation.errors
      });
    }

    const now = new Date().toISOString();
    const reviewId = `rev_${eventId}`.slice(0, 80);
    const reviewJson = JSON.stringify(review);

    // Atomic revocation-guarded idempotent persistence in arena_duel_reflective_reviews
    // Never touches review_status or reviewedRelevanceLabel on arena_duel_learning_events
    const [writeRes, postRevokeCheck] = await db.batch([
      db.prepare(
        `INSERT INTO arena_duel_reflective_reviews (
          review_id, event_id, duel_id, feedback_id,
          philosopher_id, philosopher_persona_version,
          verdict, uncertainty, engine_version, schema_version,
          owner_token_hash, review_json, created_at, updated_at
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE NOT EXISTS (
          SELECT 1 FROM arena_duel_revocations WHERE target_key IN (?, ?)
        )
        ON CONFLICT(event_id) DO UPDATE SET
          feedback_id = excluded.feedback_id,
          philosopher_persona_version = excluded.philosopher_persona_version,
          verdict = excluded.verdict,
          uncertainty = excluded.uncertainty,
          engine_version = excluded.engine_version,
          schema_version = excluded.schema_version,
          review_json = excluded.review_json,
          updated_at = excluded.updated_at`
      ).bind(
        reviewId,
        eventId,
        row.duel_id,
        row.feedback_id || parsedEvent.feedback?.feedbackId || null,
        review.philosopherId,
        review.philosopherPersonaVersion,
        review.verdict,
        review.uncertainty,
        REFLECTIVE_REVIEW_ENGINE_VERSION,
        REFLECTIVE_REVIEW_SCHEMA_VERSION,
        row.owner_token_hash,
        reviewJson,
        now,
        now,
        duelKey,
        eventKey
      ),
      db.prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key IN (?, ?) LIMIT 1")
        .bind(duelKey, eventKey)
    ]);

    if (postRevokeCheck?.results?.length > 0) {
      return reply(410, { ok: false, code: "duel_revoked", eventId, duelId: row.duel_id });
    }

    return reply(200, {
      ok: true,
      code: "review_completed",
      reviewId,
      eventId,
      persisted: Boolean(writeRes?.meta?.changes >= 1 || writeRes?.success !== false),
      review
    });
  } catch {
    return reply(503, {
      ok: false,
      code: "analysis_unavailable",
      verdict: "analysis_unavailable",
      uncertainty: "high"
    });
  }
}
