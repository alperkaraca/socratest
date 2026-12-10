// =============================================================================
// SOCRATEST — ARENA DUEL LEARNING API (Sprint 21 — B4 / B5)
// Consent-gated, idempotent turn recording, non-inflating feedback updates,
// and consent-withdrawal deletion. Strictly separate from sade_brain_signals.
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

    try {
      const [insert, lookup] = await db.batch([
        db.prepare(`INSERT INTO arena_duel_learning_events (
          event_id, duel_id, turn_id, parent_turn_id,
          consent_scope, consent_version, philosopher_id,
          user_move_type, sade_move_type, response_source,
          review_status, user_feedback, event_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unreviewed', ?, ?, ?, ?)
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
          now
        ),
        db.prepare("SELECT event_json FROM arena_duel_learning_events WHERE event_id = ?").bind(event.eventId)
      ]);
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
      const existing = await db.prepare("SELECT event_json FROM arena_duel_learning_events WHERE event_id = ?")
        .bind(patch.eventId).first();
      if (!existing?.event_json) {
        return reply(404, { ok: false, code: "event_not_found" });
      }
      const parsed = JSON.parse(existing.event_json);
      parsed.userFeedback = patch.userFeedback;
      // "misrepresented" marks the record for review, never auto-promotes to verified label.
      if (patch.userFeedback === "misrepresented") {
        parsed.review = { ...(parsed.review || {}), status: "disputed", reviewedRelevanceLabel: null };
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
    try {
      const res = eventId
        ? await db.prepare("DELETE FROM arena_duel_learning_events WHERE event_id = ?").bind(eventId).run()
        : await db.prepare("DELETE FROM arena_duel_learning_events WHERE duel_id = ?").bind(duelId).run();
      return reply(200, { ok: true, code: "deleted", deletedCount: res?.meta?.changes || 0 });
    } catch {
      return reply(503, { ok: false, code: "unavailable" });
    }
  }

  return reply(405, { ok: false, code: "method_not_allowed" }, { Allow: "POST, PATCH, DELETE" });
}
