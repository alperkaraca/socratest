/**
 * SocraTest Worker API — Sprint 22.4B / 22.4C Hardened User Contribution Intelligence
 * Endpoint: /api/user-contributions (POST, GET, DELETE)
 *
 * Security, ownership & privacy invariants:
 * - Same-origin enforcement (403 origin_not_allowed).
 * - Ownership resolution chain:
 *     1. Authenticated account session (auth_sessions via resolveArenaDuelCallerOwnerHash)
 *     2. Scoped X-Arena-Duel-Token capability header
 *     3. HttpOnly, SameSite=Strict, Path=/api/user-contributions capability cookie (socratest_uc_cap)
 *        — survives page reloads without storing secrets in localStorage or session checkpoints;
 *        — cookie-only mutations require custom CSRF header `X-Socratest-Intent: user-contribution`.
 *     4. On DELETE?contributionId=..., optional one-time `X-Contribution-Revocation-Code` header
 *        (verified via timing-safe SHA-256 hash) so users can still revoke even if cookies were cleared.
 * - Source ownership verification: caller cannot attach another user's `sourceDuelId` or `sourceEventId`
 *   (403 unauthorized_source_owner / 404 source_event_not_found). Unlinked contributions are explicitly
 *   marked `sourceLinkVerified: false` / `linkMode: "independent_contribution"`.
 * - Explicit opt-in consent required (403 consent_required).
 * - Direct PII and prompt-injection payloads are rejected (422) and NEVER persisted to D1/SQLite.
 * - Atomic INSERT ... WHERE NOT EXISTS (revocations) via db.batch() prevents late-POST resurrection.
 * - DELETE scrubs raw contributed text immediately, records tombstones (410), and is idempotent under concurrency.
 */

import {
  resolveArenaDuelCallerOwnerHash
} from "./arena-duel-learning-api.js";
import {
  USER_CONTRIBUTION_CONSENT_SCOPE,
  buildUserContributionCandidate,
  transitionContributionStatus
} from "../strategy/user-contribution-intelligence.js";

const MAX_BODY_BYTES = 24 * 1024;
export const UC_CAPABILITY_COOKIE_NAME = "socratest_uc_cap";
export const UC_CSRF_INTENT_HEADER = "X-Socratest-Intent";
export const UC_CSRF_INTENT_VALUE = "user-contribution";
export const UC_REVOCATION_CODE_HEADER = "X-Contribution-Revocation-Code";
const UC_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days
const TOKEN_FORMAT_RE = /^[A-Za-z0-9_-]{32,128}$/;

function reply(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

function timingSafeEqualHex(a, b) {
  const s1 = String(a || "");
  const s2 = String(b || "");
  if (s1.length !== s2.length || s1.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < s1.length; i += 1) {
    diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
}

function generateOpaqueToken(bytesLen = 32) {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

function safeJsonParse(raw) {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function parseCookieHeader(cookieHeader) {
  const out = {};
  const raw = String(cookieHeader || "");
  if (!raw) return out;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function buildCapabilityCookieHeader(token, requestUrl) {
  const isHttps = new URL(requestUrl).protocol === "https:";
  const attrs = [
    `${UC_CAPABILITY_COOKIE_NAME}=${token}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/api/user-contributions",
    `Max-Age=${UC_COOKIE_MAX_AGE_SECONDS}`
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

async function resolveUserContributionCaller(request, db) {
  // 1. Account session or explicit X-Arena-Duel-Token header
  const base = await resolveArenaDuelCallerOwnerHash(request, db);
  if (base?.ownerHash) {
    return { ...base, authMethod: base.kind, rawToken: null };
  }

  // 2. Scoped HttpOnly SameSite=Strict capability cookie (survives page reload safely)
  const cookies = parseCookieHeader(request.headers.get("Cookie"));
  const cookieToken = String(cookies[UC_CAPABILITY_COOKIE_NAME] || "").trim();
  if (cookieToken && TOKEN_FORMAT_RE.test(cookieToken)) {
    return {
      kind: "cookie",
      authMethod: "cookie",
      ownerHash: await sha256Hex(`arena_duel_v1:${cookieToken}`),
      rawToken: cookieToken
    };
  }

  return { kind: "none", authMethod: "none", ownerHash: null, rawToken: null };
}

function hasValidCsrfIntentHeader(request) {
  const val = String(request.headers.get(UC_CSRF_INTENT_HEADER) || "").trim().toLowerCase();
  return val === UC_CSRF_INTENT_VALUE;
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

export function contributionRevocationKey(contributionId) {
  return `contribution:${String(contributionId || "").trim()}`;
}

export function contributionDuelRevocationKey(duelId) {
  return `duel:${String(duelId || "").trim()}`;
}

export function contributionEventRevocationKey(eventId) {
  return `event:${String(eventId || "").trim()}`;
}

/**
 * Cascade-revokes and scrubs user contributions derived from a deleted duel or event.
 * Safe on pre-0012 databases (swallows missing-table errors cleanly).
 */
export async function revokeUserContributionsForSource(db, {
  duelId = "",
  eventId = "",
  ownerHash = null,
  nowIso = new Date().toISOString()
} = {}) {
  if (!db || (!duelId && !eventId)) return 0;
  try {
    let rowsRes;
    if (eventId && ownerHash) {
      rowsRes = await db.prepare("SELECT contribution_id, contribution_json FROM sade_user_contributions WHERE source_event_id = ? AND owner_token_hash = ?").bind(eventId, ownerHash).all();
    } else if (eventId) {
      rowsRes = await db.prepare("SELECT contribution_id, contribution_json FROM sade_user_contributions WHERE source_event_id = ?").bind(eventId).all();
    } else if (ownerHash) {
      rowsRes = await db.prepare("SELECT contribution_id, contribution_json FROM sade_user_contributions WHERE source_duel_id = ? AND owner_token_hash = ?").bind(duelId, ownerHash).all();
    } else {
      rowsRes = await db.prepare("SELECT contribution_id, contribution_json FROM sade_user_contributions WHERE source_duel_id = ?").bind(duelId).all();
    }

    const rows = Array.isArray(rowsRes?.results) ? rowsRes.results : [];
    let count = 0;

    for (const row of rows) {
      const parsed = safeJsonParse(row.contribution_json) || { contributionId: row.contribution_id, status: "proposed" };
      const revoked = transitionContributionStatus(parsed, "revoked", {
        reason: "source_duel_or_event_deleted",
        nowIso
      });
      await db.prepare(
        `UPDATE sade_user_contributions
            SET status = 'revoked',
                contribution_json = ?,
                revoked_at = ?,
                updated_at = ?
          WHERE contribution_id = ?`
      ).bind(
        JSON.stringify(revoked.candidate),
        nowIso,
        nowIso,
        row.contribution_id
      ).run();

      await db.prepare(
        `INSERT OR REPLACE INTO sade_user_contribution_revocations (target_key, owner_token_hash, revoked_at)
         VALUES (?, ?, ?)`
      ).bind(contributionRevocationKey(row.contribution_id), ownerHash, nowIso).run();
      count += 1;
    }

    const sourceKey = eventId ? contributionEventRevocationKey(eventId) : contributionDuelRevocationKey(duelId);
    await db.prepare(
      `INSERT OR REPLACE INTO sade_user_contribution_revocations (target_key, owner_token_hash, revoked_at)
       VALUES (?, ?, ?)`
    ).bind(sourceKey, ownerHash, nowIso).run();

    return count;
  } catch {
    return 0;
  }
}

export async function handleUserContributionRequest(request, env) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return reply(403, { ok: false, code: "origin_not_allowed" });
  }

  const db = env?.SOCRATEST_DB;
  if (!db) {
    return reply(503, { ok: false, code: "unavailable" });
  }

  if (request.method === "POST") {
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return reply(415, { ok: false, code: "unsupported_media_type" });
    }
    const body = await readJsonBounded(request);
    if (!body || typeof body !== "object") {
      return reply(400, { ok: false, code: "invalid_json" });
    }

    // Strict opt-in consent check BEFORE any DB write
    const consentGranted = body.consent?.granted === true;
    const consentScope = String(body.consent?.scope || "").trim();
    if (!consentGranted || consentScope !== USER_CONTRIBUTION_CONSENT_SCOPE) {
      return reply(403, { ok: false, code: "consent_required" });
    }

    const now = new Date().toISOString();
    const built = buildUserContributionCandidate({
      contributionId: body.contributionId || "",
      sourceDuelId: body.sourceDuelId || null,
      sourceEventId: body.sourceEventId || null,
      topic: body.topic || "",
      declaredType: body.contributionType || "",
      content: body.content || "",
      rationale: body.rationale || "",
      consent: body.consent,
      nowIso: now
    });

    if (!built.ok || !built.candidate) {
      // Direct PII, prompt injection, or low-signal spam are rejected cleanly and NEVER persisted
      return reply(422, {
        ok: false,
        code: built.code || "invalid_contribution",
        ...(built.piiKinds ? { piiKinds: built.piiKinds } : {})
      });
    }

    const c = built.candidate;

    try {
      const caller = await resolveUserContributionCaller(request, db);

      // CSRF defense: cookie-authenticated mutations MUST present same-origin Origin + custom intent header
      if (caller.authMethod === "cookie" && (!origin || !hasValidCsrfIntentHeader(request))) {
        return reply(403, { ok: false, code: "csrf_header_required" });
      }

      let ownerHash = caller.ownerHash;
      let mintedAccessToken = null;

      // --- Aşama 4: Strict source ownership verification BEFORE linking ---
      let sourceLinkVerified = false;

      if (c.provenance.sourceEventId) {
        let evRow = null;
        try {
          evRow = await db
            .prepare("SELECT event_id, duel_id, owner_token_hash FROM arena_duel_learning_events WHERE event_id = ? LIMIT 1")
            .bind(c.provenance.sourceEventId)
            .first();
        } catch {
          evRow = null;
        }
        if (!evRow) {
          // Check if the event was revoked in arena_duel_revocations first
          try {
            const evTomb = await db
              .prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key = ? LIMIT 1")
              .bind(`event:${c.provenance.sourceEventId}`)
              .first();
            if (evTomb) {
              return reply(410, { ok: false, code: "source_duel_revoked", contributionId: c.contributionId });
            }
          } catch {}
          return reply(404, { ok: false, code: "source_event_not_found" });
        }
        if (!ownerHash || !evRow.owner_token_hash || !timingSafeEqualHex(ownerHash, evRow.owner_token_hash)) {
          return reply(403, { ok: false, code: "unauthorized_source_owner" });
        }
        if (c.provenance.sourceDuelId && evRow.duel_id && c.provenance.sourceDuelId !== evRow.duel_id) {
          return reply(400, { ok: false, code: "source_duel_event_mismatch" });
        }
        c.provenance.sourceDuelId = evRow.duel_id || c.provenance.sourceDuelId;
        sourceLinkVerified = true;
      } else if (c.provenance.sourceDuelId) {
        // Check if this duelId exists in arena_duel_learning_events
        let duelOwnerRow = null;
        try {
          duelOwnerRow = await db
            .prepare("SELECT owner_token_hash FROM arena_duel_learning_events WHERE duel_id = ? AND owner_token_hash IS NOT NULL LIMIT 1")
            .bind(c.provenance.sourceDuelId)
            .first();
        } catch {
          duelOwnerRow = null;
        }
        if (duelOwnerRow?.owner_token_hash) {
          if (!ownerHash || !timingSafeEqualHex(ownerHash, duelOwnerRow.owner_token_hash)) {
            return reply(403, { ok: false, code: "unauthorized_source_owner" });
          }
          sourceLinkVerified = true;
        } else {
          // Local-only duel (no server duel event uploaded): ensure no OTHER user already owns contributions for this duelId
          const existingDuelUc = await db
            .prepare("SELECT owner_token_hash FROM sade_user_contributions WHERE source_duel_id = ? LIMIT 1")
            .bind(c.provenance.sourceDuelId)
            .first();
          if (existingDuelUc?.owner_token_hash) {
            if (!ownerHash || !timingSafeEqualHex(ownerHash, existingDuelUc.owner_token_hash)) {
              return reply(403, { ok: false, code: "unauthorized_source_owner" });
            }
          }
        }
      }

      c.provenance.sourceLinkVerified = sourceLinkVerified;
      c.provenance.linkMode = sourceLinkVerified
        ? "verified_duel_link"
        : (c.provenance.sourceDuelId ? "local_duel_context_unverified" : "independent_contribution");

      if (!ownerHash) {
        mintedAccessToken = generateOpaqueToken(32);
        ownerHash = await sha256Hex(`arena_duel_v1:${mintedAccessToken}`);
      }

      // Generate one-time revocation code (stored ONLY as SHA-256 hash inside contribution_json)
      const revocationCode = `uc_rev_${generateOpaqueToken(16)}`;
      const revocationCodeHash = await sha256Hex(`uc_rev_v1:${revocationCode}`);
      c.ownership = {
        revocationCodeHash,
        supportsCookieReload: true,
        supportsRevocationCode: true
      };

      const cidKey = contributionRevocationKey(c.contributionId);
      const duelKey = c.provenance.sourceDuelId ? contributionDuelRevocationKey(c.provenance.sourceDuelId) : "__none_duel__";
      const evKey = c.provenance.sourceEventId ? contributionEventRevocationKey(c.provenance.sourceEventId) : "__none_event__";

      // Check arena_duel_revocations if present (optional table in isolated tests)
      if (c.provenance.sourceDuelId || c.provenance.sourceEventId) {
        try {
          const arenaTomb = await db
            .prepare("SELECT target_key FROM arena_duel_revocations WHERE target_key IN (?, ?) LIMIT 1")
            .bind(duelKey, evKey)
            .first();
          if (arenaTomb) {
            return reply(410, { ok: false, code: "source_duel_revoked", contributionId: c.contributionId });
          }
        } catch {}
      }

      // Atomic conditional INSERT guarded by sade_user_contribution_revocations in a single DB batch
      const [insertRes, tombRes, existingRes] = await db.batch([
        db.prepare(
          `INSERT INTO sade_user_contributions (
             contribution_id, source_duel_id, source_event_id, contribution_type, status,
             consent_scope, consent_version, schema_version, engine_version,
             owner_token_hash, contribution_json, revoked_at, created_at, updated_at
           )
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?
           WHERE NOT EXISTS (
             SELECT 1 FROM sade_user_contribution_revocations WHERE target_key IN (?, ?, ?)
           )
           ON CONFLICT(contribution_id) DO NOTHING`
        ).bind(
          c.contributionId,
          c.provenance.sourceDuelId,
          c.provenance.sourceEventId,
          c.contributionType,
          c.status,
          c.provenance.consentScope,
          c.provenance.consentVersion,
          c.schemaVersion,
          c.engineVersion,
          ownerHash,
          JSON.stringify(c),
          now,
          now,
          cidKey,
          duelKey,
          evKey
        ),
        db.prepare("SELECT target_key FROM sade_user_contribution_revocations WHERE target_key IN (?, ?, ?) LIMIT 1")
          .bind(cidKey, duelKey, evKey),
        db.prepare("SELECT contribution_id, status, owner_token_hash, contribution_json FROM sade_user_contributions WHERE contribution_id = ? LIMIT 1")
          .bind(c.contributionId)
      ]);

      if (tombRes?.results?.length > 0) {
        return reply(410, { ok: false, code: "contribution_revoked", contributionId: c.contributionId });
      }

      const extraHeaders = {};
      const cookieTokenToSet = mintedAccessToken || (caller.authMethod === "token" ? String(request.headers.get("X-Arena-Duel-Token") || "").trim() : null);
      if (cookieTokenToSet && TOKEN_FORMAT_RE.test(cookieTokenToSet)) {
        extraHeaders["Set-Cookie"] = buildCapabilityCookieHeader(cookieTokenToSet, request.url);
      }

      if (insertRes?.meta?.changes === 1) {
        // Strip internal revocationCodeHash from public response, return one-time plaintext revocationCode once
        const { ownership: _omit, ...publicContribution } = c;
        return reply(201, {
          ok: true,
          code: "recorded",
          contribution: publicContribution,
          revocationCode,
          ...(mintedAccessToken ? { accessToken: mintedAccessToken } : {})
        }, extraHeaders);
      }

      const existingRow = existingRes?.results?.[0];
      if (!existingRow) {
        return reply(409, { ok: false, code: "write_conflict" });
      }
      if (!timingSafeEqualHex(ownerHash, existingRow.owner_token_hash)) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }
      if (existingRow.status === "revoked") {
        return reply(410, { ok: false, code: "contribution_revoked", contributionId: c.contributionId });
      }
      const parsedExisting = safeJsonParse(existingRow.contribution_json) || c;
      const { ownership: _omitExisting, ...publicExisting } = parsedExisting;
      return reply(200, {
        ok: true,
        code: "already_recorded",
        contribution: publicExisting
      }, extraHeaders);
    } catch {
      return reply(503, { ok: false, code: "unavailable" });
    }
  }

  if (request.method === "GET") {
    try {
      const caller = await resolveUserContributionCaller(request, db);
      if (!caller.ownerHash) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }
      const url = new URL(request.url);
      const contributionId = String(url.searchParams.get("contributionId") || "").trim();
      const duelId = String(url.searchParams.get("duelId") || "").trim();

      if (contributionId) {
        const row = await db
          .prepare("SELECT owner_token_hash, status, contribution_json FROM sade_user_contributions WHERE contribution_id = ? LIMIT 1")
          .bind(contributionId)
          .first();
        if (!row) return reply(404, { ok: false, code: "not_found" });
        if (!timingSafeEqualHex(caller.ownerHash, row.owner_token_hash)) {
          return reply(403, { ok: false, code: "unauthorized_owner" });
        }
        const parsed = safeJsonParse(row.contribution_json);
        if (parsed && typeof parsed === "object") delete parsed.ownership;
        return reply(200, { ok: true, contribution: parsed });
      }

      const rowsRes = duelId
        ? await db
            .prepare("SELECT contribution_json FROM sade_user_contributions WHERE owner_token_hash = ? AND source_duel_id = ? ORDER BY created_at DESC LIMIT 50")
            .bind(caller.ownerHash, duelId)
            .all()
        : await db
            .prepare("SELECT contribution_json FROM sade_user_contributions WHERE owner_token_hash = ? ORDER BY created_at DESC LIMIT 50")
            .bind(caller.ownerHash)
            .all();

      const contributions = (rowsRes?.results || [])
        .map(r => {
          const parsed = safeJsonParse(r.contribution_json);
          if (parsed && typeof parsed === "object") delete parsed.ownership;
          return parsed;
        })
        .filter(Boolean);

      return reply(200, { ok: true, count: contributions.length, contributions });
    } catch {
      return reply(503, { ok: false, code: "unavailable" });
    }
  }

  if (request.method === "DELETE") {
    try {
      const caller = await resolveUserContributionCaller(request, db);
      const presentedRevCode = String(request.headers.get(UC_REVOCATION_CODE_HEADER) || "").trim();

      // CSRF defense for cookie-authenticated DELETE
      if (caller.authMethod === "cookie" && !presentedRevCode && (!origin || !hasValidCsrfIntentHeader(request))) {
        return reply(403, { ok: false, code: "csrf_header_required" });
      }

      const url = new URL(request.url);
      const contributionId = String(url.searchParams.get("contributionId") || "").trim();
      const duelId = String(url.searchParams.get("duelId") || "").trim();
      if (!contributionId && !duelId) {
        return reply(400, { ok: false, code: "missing_target_id" });
      }

      const now = new Date().toISOString();

      if (contributionId) {
        const row = await db
          .prepare("SELECT contribution_id, status, owner_token_hash, contribution_json FROM sade_user_contributions WHERE contribution_id = ? LIMIT 1")
          .bind(contributionId)
          .first();
        if (!row) {
          return reply(404, { ok: false, code: "not_found" });
        }

        const parsed = safeJsonParse(row.contribution_json) || { contributionId, status: row.status || "proposed" };
        let authorized = Boolean(caller.ownerHash && timingSafeEqualHex(caller.ownerHash, row.owner_token_hash));

        if (!authorized && presentedRevCode && parsed?.ownership?.revocationCodeHash) {
          const presentedHash = await sha256Hex(`uc_rev_v1:${presentedRevCode}`);
          if (timingSafeEqualHex(presentedHash, parsed.ownership.revocationCodeHash)) {
            authorized = true;
          }
        }

        if (!authorized) {
          return reply(403, { ok: false, code: "unauthorized_owner" });
        }

        // Idempotent under concurrent or repeated DELETE
        if (row.status === "revoked") {
          await db.prepare(
            `INSERT OR REPLACE INTO sade_user_contribution_revocations (target_key, owner_token_hash, revoked_at)
             VALUES (?, ?, ?)`
          ).bind(contributionRevocationKey(contributionId), row.owner_token_hash, now).run();
          return reply(200, {
            ok: true,
            code: "already_revoked",
            revokedCount: 0,
            contributionId
          });
        }

        const revoked = transitionContributionStatus(parsed, "revoked", {
          reason: presentedRevCode ? "user_revoked_via_code" : "user_deleted_contribution",
          nowIso: now
        });

        await db.batch([
          db.prepare(
            `UPDATE sade_user_contributions
                SET status = 'revoked',
                    contribution_json = ?,
                    revoked_at = ?,
                    updated_at = ?
              WHERE contribution_id = ?`
          ).bind(JSON.stringify(revoked.candidate), now, now, contributionId),
          db.prepare(
            `INSERT OR REPLACE INTO sade_user_contribution_revocations (target_key, owner_token_hash, revoked_at)
             VALUES (?, ?, ?)`
          ).bind(contributionRevocationKey(contributionId), row.owner_token_hash, now)
        ]);

        return reply(200, {
          ok: true,
          code: "revoked",
          revokedCount: 1,
          contributionId
        });
      }

      // Duel-scoped deletion requires caller ownerHash
      if (!caller.ownerHash) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }

      const allDuelRowsRes = await db
        .prepare("SELECT contribution_id, owner_token_hash FROM sade_user_contributions WHERE source_duel_id = ?")
        .bind(duelId)
        .all();
      const allDuelRows = Array.isArray(allDuelRowsRes?.results) ? allDuelRowsRes.results : [];
      const ownedRows = allDuelRows.filter(r => timingSafeEqualHex(caller.ownerHash, r.owner_token_hash));

      // If rows exist for this duelId and NONE belong to caller -> reject 403
      if (allDuelRows.length > 0 && ownedRows.length === 0) {
        return reply(403, { ok: false, code: "unauthorized_owner" });
      }

      const revokedCount = await revokeUserContributionsForSource(db, {
        duelId,
        ownerHash: caller.ownerHash,
        nowIso: now
      });

      return reply(200, {
        ok: true,
        code: "revoked",
        revokedCount,
        duelId
      });
    } catch {
      return reply(503, { ok: false, code: "unavailable" });
    }
  }

  return reply(405, { ok: false, code: "method_not_allowed" }, { Allow: "POST, GET, DELETE" });
}
