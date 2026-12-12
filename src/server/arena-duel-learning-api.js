// =============================================================================
// SOCRATEST — ARENA DUEL LEARNING API (Sprint 21 → 21.3 → 22.1)
// Consent-gated, idempotent turn recording, explainable feedback updates,
// tombstone-enforced deletion, and cryptographic per-duel ownership auth.
// Strictly separate from textless sade_brain_signals.
// Never logs raw user feedback text or access tokens.
// =============================================================================

import {
  ARENA_DUEL_FEEDBACK_SCHEMA_VERSION,
  ARENA_DUEL_TOKEN_HEADER,
  EXPLAINABLE_FEEDBACK_TYPES,
  validateArenaDuelLearningUpload,
  validateArenaDuelFeedbackPatch
} from "../strategy/arena-duel-learning-events.js";
import {
  sha256Hex,
  generateOpaqueToken,
  parseCookieHeader,
  SESSION_COOKIE_NAME
} from "./auth.js";

const MAX_UPLOAD_BYTES = 20480;
const TOKEN_FORMAT_RE = /^[a-f0-9]{32,128}$/i;

function reply(status, body, headers = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers }
  });
}

export function duelRevocationKey(duelId) {
  return `duel:${String(duelId || "").trim()}`;
}

export function eventRevocationKey(eventId) {
  return `event:${String(eventId || "").trim()}`;
}

export function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length || a.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function resolveArenaDuelCallerOwnerHash(request, db) {
  // 1. Authenticated session cookie (if signed-in cloud account exists)
  try {
    const cookies = parseCookieHeader(request.headers.get("Cookie") || "");
    const sessionToken = cookies[SESSION_COOKIE_NAME];
    if (sessionToken && db) {
      const tokenHash = await sha256Hex(sessionToken);
      const sessionRow = await db
        .prepare("SELECT account_id FROM auth_sessions WHERE session_token_hash = ? AND revoked_at IS NULL AND expires_at > ? LIMIT 1")
        .bind(tokenHash, new Date().toISOString())
        .first();
      if (sessionRow?.account_id) {
        return {
          kind: "account",
          ownerHash: await sha256Hex(`account_v1:${sessionRow.account_id}`),
          mintedToken: null
        };
      }
    }
  } catch {
    // auth_sessions table may not exist in minimal/local D1; fall through to capability token
  }

  // 2. Scoped anonymous capability token from request header (never query string!)
  const presented = String(request.headers.get(ARENA_DUEL_TOKEN_HEADER) || "").trim();
  if (presented && TOKEN_FORMAT_RE.test(presented)) {
    return {
      kind: "token",
      ownerHash: await sha256Hex(`arena_duel_v1:${presented}`),
      mintedToken: null
    };
  }

  return { kind: "none", ownerHash: null, mintedToken: null };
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
    const duelKey = duelRevocationKey(event.duelId);
    const eventKey = eventRevocationKey(event.eventId);

    try {
      const caller = await resolveArenaDuelCallerOwnerHash(request, db);

      // Check whether this duel already has an owner in D1 so another caller cannot hijack it
      const existingDuelOwner = await db
        .prepare("SELECT owner_token_hash FROM arena_duel_learning_events WHERE duel_id = ? AND owner_token_hash IS NOT NULL LIMIT 1")
        .bind(event.duelId)
        .first();

      let ownerHash = caller.ownerHash;
      let mintedAccessToken = null;

      if (existingDuelOwner?.owner_token_hash) {
        if (!ownerHash || !timingSafeEqualHex(ownerHash, existingDuelOwner.owner_token_hash)) {
          return reply(403, { ok: false, code: "unauthorized_owner" });
        }
      } else if (!ownerHash) {
        // First write for an anonymous duel: mint a 256-bit cryptographically random capability token
        mintedAccessToken = generateOpaqueToken(32);
        ownerHash = await sha256Hex(`arena_duel_v1:${mintedAccessToken}`);
      }

      if (event.feedback && (event.userFeedback || event.feedback.reason)) {
        event.feedback.createdAt = event.feedback.createdAt || now;
        event.feedback.updatedAt = now;
      }

      const eventJson = JSON.stringify(event);
      const feedbackId = event.feedback?.feedbackId || null;
      const feedbackReason = event.feedback?.reason || null;
      const feedbackUpdatedAt = event.userFeedback || feedbackReason ? now : null;

      const [insert, revokedCheck, lookup] = await db.batch([
        db.prepare(`INSERT INTO arena_duel_learning_events (
          event_id, duel_id, turn_id, parent_turn_id,
          consent_scope, consent_version, philosopher_id,
          philosopher_persona_version,
          user_move_type, sade_move_type, response_source,
          review_status, user_feedback, feedback_id, feedback_reason,
          feedback_updated_at, owner_token_hash, event_json, created_at, updated_at
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unreviewed', ?, ?, ?, ?, ?, ?, ?, ?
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
          event.philosopherPersonaVersion,
          event.userMoveType,
          event.sadeMoveType,
          event.provenance.responseSource,
          event.userFeedback,
          feedbackId,
          feedbackReason,
          feedbackUpdatedAt,
          ownerHash,
          eventJson,
          now,
          now,
          duelKey,
          eventKey
        ),
        db.prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key IN (?, ?) LIMIT 1")
          .bind(duelKey, eventKey),
        db.prepare("SELECT event_json, owner_token_hash FROM arena_duel_learning_events WHERE event_id = ?")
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
        return reply(201, {
          ok: true,
          code: "recorded",
          eventId: event.eventId,
          ...(mintedAccessToken ? { accessToken: mintedAccessToken } : {})
        });
      }

      const existingRow = lookup?.results?.[0];
      if (existingRow?.owner_token_hash && !timingSafeEqualHex(ownerHash, existingRow.owner_token_hash)) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }
      if (existingRow?.event_json === eventJson) {
        return reply(200, { ok: true, code: "already_recorded", eventId: event.eventId });
      }
      // Compare semantic equivalence ignoring server-stamped feedback timestamps
      try {
        const prev = JSON.parse(existingRow?.event_json || "null");
        if (
          prev &&
          prev.eventId === event.eventId &&
          prev.observation?.userArgument === event.observation.userArgument &&
          prev.observation?.philosopherReply === event.observation.philosopherReply &&
          prev.userFeedback === event.userFeedback &&
          (prev.feedback?.reason || null) === (event.feedback?.reason || null)
        ) {
          return reply(200, { ok: true, code: "already_recorded", eventId: event.eventId });
        }
      } catch {}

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
      const caller = await resolveArenaDuelCallerOwnerHash(request, db);

      const eventKey = eventRevocationKey(patch.eventId);
      const revokedEvent = await db
        .prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key = ? LIMIT 1")
        .bind(eventKey)
        .first();
      if (revokedEvent?.target_key) {
        return reply(410, { ok: false, code: "duel_revoked", eventId: patch.eventId });
      }

      const existing = await db
        .prepare("SELECT duel_id, owner_token_hash, feedback_reason, event_json FROM arena_duel_learning_events WHERE event_id = ?")
        .bind(patch.eventId)
        .first();
      if (!existing?.event_json) {
        return reply(404, { ok: false, code: "event_not_found" });
      }

      // Fail-closed ownership verification (Section 6.4 / K13)
      if (!existing.owner_token_hash || !caller.ownerHash || !timingSafeEqualHex(caller.ownerHash, existing.owner_token_hash)) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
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
      const now = new Date().toISOString();
      const prevFeedback = parsed.feedback || {};

      // Determine effective reason:
      // - If userFeedback is "helpful" or null -> ALWAYS clear reason to null
      // - If patch explicitly included feedbackReason -> use sanitized patch.feedbackReason
      // - Otherwise preserve existing reason only while still in unhelpful/misrepresented
      const allowReason = EXPLAINABLE_FEEDBACK_TYPES.includes(patch.userFeedback);
      const nextReason = !allowReason
        ? null
        : (patch.hasReasonField ? patch.feedbackReason : (prevFeedback.reason ?? existing.feedback_reason ?? null));

      const nextReviewStatus = patch.userFeedback === "misrepresented" ? "disputed" : "unreviewed";
      parsed.userFeedback = patch.userFeedback;
      parsed.feedback = {
        schemaVersion: ARENA_DUEL_FEEDBACK_SCHEMA_VERSION,
        feedbackId: prevFeedback.feedbackId || patch.feedbackId,
        type: patch.userFeedback,
        reason: nextReason,
        createdAt: prevFeedback.createdAt || now,
        updatedAt: now,
        reviewStatus: patch.userFeedback === "misrepresented" ? "pending_review" : "unreviewed",
        isHumanReviewed: false
      };

      // "misrepresented" marks the record for review, NEVER auto-promotes to verified label (K14).
      if (patch.userFeedback === "misrepresented") {
        parsed.review = { ...(parsed.review || {}), status: "disputed", reviewedRelevanceLabel: null };
      } else if (parsed.review?.status === "disputed") {
        parsed.review = { ...(parsed.review || {}), status: "unreviewed", reviewedRelevanceLabel: null };
      }

      await db.prepare(
        `UPDATE arena_duel_learning_events
         SET user_feedback = ?, feedback_id = ?, feedback_reason = ?, feedback_updated_at = ?,
             review_status = ?, event_json = ?, updated_at = ?
         WHERE event_id = ?`
      ).bind(
        patch.userFeedback,
        parsed.feedback.feedbackId,
        nextReason,
        now,
        nextReviewStatus,
        JSON.stringify(parsed),
        now,
        patch.eventId
      ).run();

      return reply(200, {
        ok: true,
        code: "feedback_updated",
        eventId: patch.eventId,
        feedbackId: parsed.feedback.feedbackId,
        userFeedback: patch.userFeedback,
        hasReason: Boolean(nextReason),
        updatedAt: now
      });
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
      const caller = await resolveArenaDuelCallerOwnerHash(request, db);

      // Verify ownership before deleting or writing a revocation tombstone (K13).
      const ownerRow = eventId
        ? await db.prepare("SELECT owner_token_hash FROM arena_duel_learning_events WHERE event_id = ? LIMIT 1").bind(eventId).first()
        : await db.prepare("SELECT owner_token_hash FROM arena_duel_learning_events WHERE duel_id = ? LIMIT 1").bind(duelId).first();

      if (ownerRow) {
        if (!ownerRow.owner_token_hash || !caller.ownerHash || !timingSafeEqualHex(caller.ownerHash, ownerRow.owner_token_hash)) {
          return reply(403, { ok: false, code: "unauthorized_owner" });
        }
      } else if (!caller.ownerHash) {
        // Require a valid caller token or session even for preemptive tombstones so strangers
        // cannot preemptively poison another user's duelId without a valid scoped token.
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }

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
      // Also purge any reflective reviews for the deleted event/duel (ignore if 0009 migration not yet applied)
      try {
        if (eventId) {
          await db.prepare("DELETE FROM arena_duel_reflective_reviews WHERE event_id = ?").bind(eventId).run();
        } else {
          await db.prepare("DELETE FROM arena_duel_reflective_reviews WHERE duel_id = ?").bind(duelId).run();
        }
      } catch {
        // Backward compatibility with pre-0009 schemas
      }
      // Also purge any corrective dialogue annotations for the deleted event/duel (ignore if 0010 migration not yet applied)
      try {
        if (eventId) {
          await db.prepare("DELETE FROM arena_duel_corrective_dialogues WHERE event_id = ?").bind(eventId).run();
        } else {
          await db.prepare("DELETE FROM arena_duel_corrective_dialogues WHERE duel_id = ?").bind(duelId).run();
        }
      } catch {
        // Backward compatibility with pre-0010 schemas
      }
      // Sprint 22.4A: Cascade-revoke and scrub any derived corrective learning candidates (ignore if 0011 migration not yet applied)
      try {
        const candRows = eventId
          ? await db.prepare("SELECT candidate_id, candidate_json FROM sade_corrective_learning_candidates WHERE event_id = ?").bind(eventId).all()
          : await db.prepare("SELECT candidate_id, candidate_json FROM sade_corrective_learning_candidates WHERE duel_id = ?").bind(duelId).all();
        const list = Array.isArray(candRows?.results) ? candRows.results : [];
        for (const row of list) {
          let scrubbed = { candidateId: row.candidate_id, status: "revoked", correctionScope: "[revoked]", revokedAt: now, updatedAt: now };
          try {
            const parsed = JSON.parse(row.candidate_json || "{}");
            scrubbed = {
              ...parsed,
              status: "revoked",
              routingReason: "source_consent_revoked_or_deleted",
              correctionScope: "[revoked]",
              evidence: { quotes: [], quoteVerification: { valid: false, verifiedCount: 0, fabricatedCount: 0, reason: "scrubbed_on_revocation" }, promptInjectionDetected: false },
              revokedAt: now,
              updatedAt: now
            };
          } catch {}
          await db.prepare(
            `UPDATE sade_corrective_learning_candidates
                SET status = 'revoked',
                    correction_scope = '[revoked]',
                    candidate_json = ?,
                    revoked_at = ?,
                    updated_at = ?
              WHERE candidate_id = ?`
          ).bind(JSON.stringify(scrubbed), now, now, row.candidate_id).run();
        }
      } catch {
        // Backward compatibility with pre-0011 schemas
      }
      // Sprint 22.4B: Cascade-revoke and scrub any derived user contributions (ignore if 0012 migration not yet applied)
      try {
        const ucRows = eventId
          ? await db.prepare("SELECT contribution_id, contribution_json FROM sade_user_contributions WHERE source_event_id = ?").bind(eventId).all()
          : await db.prepare("SELECT contribution_id, contribution_json FROM sade_user_contributions WHERE source_duel_id = ?").bind(duelId).all();
        const ucList = Array.isArray(ucRows?.results) ? ucRows.results : [];
        for (const ur of ucList) {
          let scrubbedUc = { contributionId: ur.contribution_id, status: "revoked", content: "[revoked]", rationale: null, topic: null, revokedAt: now, updatedAt: now };
          try {
            const parsedUc = JSON.parse(ur.contribution_json || "{}");
            scrubbedUc = {
              ...parsedUc,
              status: "revoked",
              content: "[revoked]",
              rationale: null,
              topic: null,
              revokedAt: now,
              updatedAt: now,
              revocationReason: "source_duel_or_event_deleted"
            };
          } catch {}
          await db.prepare(
            `UPDATE sade_user_contributions
                SET status = 'revoked',
                    contribution_json = ?,
                    revoked_at = ?,
                    updated_at = ?
              WHERE contribution_id = ?`
          ).bind(JSON.stringify(scrubbedUc), now, now, ur.contribution_id).run();
          await db.prepare(
            "INSERT OR REPLACE INTO sade_user_contribution_revocations (target_key, owner_token_hash, revoked_at) VALUES (?, ?, ?)"
          ).bind(`contribution:${ur.contribution_id}`, caller.ownerHash, now).run();
        }
        await db.prepare(
          "INSERT OR REPLACE INTO sade_user_contribution_revocations (target_key, owner_token_hash, revoked_at) VALUES (?, ?, ?)"
        ).bind(targetKey, caller.ownerHash, now).run();
      } catch {
        // Backward compatibility with pre-0012 schemas
      }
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
