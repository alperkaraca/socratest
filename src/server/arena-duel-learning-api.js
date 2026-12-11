// =============================================================================
// SOCRATEST — ARENA DUEL LEARNING API (Sprint 21 → 21.3)
// Consent-gated, idempotent turn recording, non-inflating feedback updates,
// and tombstone-enforced consent-withdrawal deletion. Strictly separate from
// textless sade_brain_signals.
// =============================================================================

import {
  validateArenaDuelLearningUpload,
  validateArenaDuelFeedbackPatch
} from "../strategy/arena-duel-learning-events.js";

const MAX_UPLOAD_BYTES = 16384;

function reply(status, body, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers }
  });
}

function duelRevocationKey(duelId) {
  return `duel:${String(duelId || "").trim()}`;
}

function eventRevocationKey(eventId) {
  return `event:${String(eventId || "").trim()}`;
}

async function readJsonBounded(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_UPLOAD_BYTES);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > MAX_UPLOAD_BYTES) {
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

export async function handleArenaDuelLearningRequest(request, env) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return reply(403, { ok: false, code: "origin_not_allowed" });
  }

  const db = env?.SOCRATEST_DB;
  if (!db) return reply(503, { ok: false, code: "unavailable" });

  if (request.method === "POST") {
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return reply(415, { ok: false, code: "unsupported_media_type" });
    }
    const event = validateArenaDuelLearningUpload(await readJsonBounded(request));
    if (!event) return reply(400, { ok: false, code: "invalid_or_unconsented_upload" });

    const now = new Date().toISOString();
    const eventJson = JSON.stringify(event);
    const duelKey = duelRevocationKey(event.duelId);
    const eventKey = eventRevocationKey(event.eventId);

    try {
      const [insert, revokedCheck, lookup] = await db.batch([
        db.prepare(`INSERT INTO arena_duel_learning_events (
          event_id, duel_id, turn_id, parent_turn_id,
          consent_scope, consent_version, philosopher_id,
          user_move_type, sade_move_type, response_source,
          review_status, user_feedback, event_json, created_at, updated_at
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unreviewed', ?, ?, ?, ?
        WHERE NOT EXISTS (
          SELECT 1 FROM arena_duel_revocations WHERE target_key IN (?, ?)
        )
        ON CONFLICT(event_id) DO NOTHING`).bind(
          event.eventId,
          event.duelId,
          event.turnId,
          event.parentTurnId,
          event.consent.scope,
          event.consent.version,
          event.philosopherId,
          event.userMoveType,
          event.sadeMoveType,
          event.provenance.responseSource,
          event.userFeedback,
          eventJson,
          now,
          now,
          duelKey,
          eventKey
        ),
        db.prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key IN (?, ?) LIMIT 1")
          .bind(duelKey, eventKey),
        db.prepare("SELECT event_json FROM arena_duel_learning_events WHERE event_id = ?")
          .bind(event.eventId)
      ]);

      if (revokedCheck?.results?.length > 0) {
        return reply(410, {
          ok: false,
          code: "duel_revoked",
          eventId: event.eventId,
          duelId: event.duelId
        });
      }
      if (insert?.meta?.changes === 1) {
        return reply(201, { ok: true, code: "recorded", eventId: event.eventId });
      }
      if (lookup?.results?.[0]?.event_json === eventJson) {
        return reply(200, { ok: true, code: "already_recorded", eventId: event.eventId });
      }
      return reply(409, { ok: false, code: "different_snapshot_already_recorded", eventId: event.eventId });
    } catch {
      return reply(503, { ok: false, code: "unavailable" });
    }
  }

  if (request.method === "PATCH") {
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return reply(415, { ok: false, code: "unsupported_media_type" });
    }
    const patch = validateArenaDuelFeedbackPatch(await readJsonBounded(request));
    if (!patch) return reply(400, { ok: false, code: "invalid_feedback_patch" });

    try {
      const eventKey = eventRevocationKey(patch.eventId);
      const revokedEvent = await db
        .prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key = ? LIMIT 1")
        .bind(eventKey)
        .first();
      if (revokedEvent?.target_key) {
        return reply(410, { ok: false, code: "duel_revoked", eventId: patch.eventId });
      }

      const existing = await db
        .prepare("SELECT duel_id, event_json FROM arena_duel_learning_events WHERE event_id = ?")
        .bind(patch.eventId)
        .first();
      if (!existing?.event_json) {
        return reply(404, { ok: false, code: "event_not_found" });
      }

      if (existing.duel_id) {
        const revokedDuel = await db
          .prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key = ? LIMIT 1")
          .bind(duelRevocationKey(existing.duel_id))
          .first();
        if (revokedDuel?.target_key) {
          return reply(410, { ok: false, code: "duel_revoked", eventId: patch.eventId, duelId: existing.duel_id });
        }
      }

      const parsed = JSON.parse(existing.event_json);
      parsed.userFeedback = patch.userFeedback;
      // "misrepresented" marks the record for review, never auto-promotes to verified label.
      if (patch.userFeedback === "misrepresented") {
        parsed.review = { ...(parsed.review || {}), status: "disputed", reviewedRelevanceLabel: null };
      } else if (parsed.review?.status === "disputed") {
        parsed.review = { ...(parsed.review || {}), status: "unreviewed", reviewedRelevanceLabel: null };
      }
      const nextReviewStatus = patch.userFeedback === "misrepresented" ? "disputed" : "unreviewed";
      const now = new Date().toISOString();
      await db.prepare(
        "UPDATE arena_duel_learning_events SET user_feedback = ?, review_status = ?, event_json = ?, updated_at = ? WHERE event_id = ?"
      ).bind(patch.userFeedback, nextReviewStatus, JSON.stringify(parsed), now, patch.eventId).run();
      return reply(200, { ok: true, code: "feedback_updated", eventId: patch.eventId, userFeedback: patch.userFeedback });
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
    const targetKey = eventId ? eventRevocationKey(eventId) : duelRevocationKey(duelId);
    const targetType = eventId ? "event" : "duel";
    const now = new Date().toISOString();

    try {
      const [_tombstone, delRes] = await db.batch([
        db.prepare(
          `INSERT INTO arena_duel_revocations (target_key, target_type, revoked_at)
           VALUES (?, ?, ?)
           ON CONFLICT(target_key) DO UPDATE SET revoked_at = excluded.revoked_at`
        ).bind(targetKey, targetType, now),
        eventId
          ? db.prepare("DELETE FROM arena_duel_learning_events WHERE event_id = ?").bind(eventId)
          : db.prepare("DELETE FROM arena_duel_learning_events WHERE duel_id = ?").bind(duelId)
      ]);
      return reply(200, {
        ok: true,
        code: "deleted",
        deletedCount: delRes?.meta?.changes || 0,
        revokedKey: targetKey
      });
    } catch {
      return reply(503, { ok: false, code: "unavailable" });
    }
  }

  return reply(405, { ok: false, code: "method_not_allowed" }, { Allow: "POST, PATCH, DELETE" });
}
