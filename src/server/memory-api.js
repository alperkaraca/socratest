/**
 * Socratest Sprint 06.1 (v6.1.0) — Versioned Worker Memory API Router (§2, §3, §5, §6, §9, §34)
 *
 * Public Route (no private data):
 * - GET    /api/memory/status
 *
 * Auth Routes (gated by full readiness):
 * - POST   /api/memory/auth/login
 * - GET    /api/memory/auth/session
 * - POST   /api/memory/auth/logout
 *
 * Private Authenticated Memory Routes (strictly gated by full readiness):
 * - GET    /api/memory/settings
 * - PATCH  /api/memory/settings
 * - GET    /api/memory/dialogues
 * - POST   /api/memory/dialogues
 * - GET    /api/memory/positions
 * - POST   /api/memory/positions
 * - PATCH  /api/memory/positions/:id
 * - DELETE /api/memory/positions/:id
 * - GET    /api/memory/journey
 * - GET    /api/memory/evolution
 * - POST   /api/memory/retrieve
 * - POST   /api/memory/import
 * - GET    /api/memory/export
 * - DELETE /api/memory
 */
import {
  authenticateRequest,
  verifyCsrf,
  getCloudMemoryReadiness,
  loginWithVerifiedIdentity,
  revokeSession,
  buildClearSessionCookie
} from "./auth.js";
import { D1MemoryRepository } from "./d1-memory-repository.js";

const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 120;
const rateBuckets = new Map();

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders
    }
  });
}

function checkRateLimit(accountId, nowMs = Date.now()) {
  const bucket = rateBuckets.get(accountId) || { count: 0, resetAt: nowMs + RATE_LIMIT_WINDOW_MS };
  if (nowMs >= bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = nowMs + RATE_LIMIT_WINDOW_MS;
  }
  bucket.count += 1;
  rateBuckets.set(accountId, bucket);
  return bucket.count <= RATE_LIMIT_MAX_REQUESTS;
}

async function readBoundedJsonBody(request) {
  const raw = await request.text();
  const byteLen = new TextEncoder().encode(raw).length;
  if (byteLen > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: "payload_too_large" };
  }
  if (!raw.trim()) return { ok: true, body: {} };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: "invalid_json_object" };
    }
    return { ok: true, body: parsed };
  } catch {
    return { ok: false, status: 400, error: "malformed_json" };
  }
}

export async function handleMemoryApiRequest({ request, env, nowMs = Date.now(), fetchImpl = globalThis.fetch }) {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = (request.method || "GET").toUpperCase();

  // Safe public readiness check (zero private account data exposed, §5)
  if (pathname === "/api/memory/status" && method === "GET") {
    return jsonResponse({ ok: true, readiness: getCloudMemoryReadiness(env) }, 200);
  }

  // §2 CRITICAL API SECURITY GATE:
  // Enforce FULL cloud readiness (D1 + AUTH_PROVIDER_ENABLED + real auth config + CLOUD_MEMORY_ENABLED)
  // before ANY private cloud memory operation.
  const readiness = getCloudMemoryReadiness(env);
  const isPrivacySelfServiceRoute =
    (pathname === "/api/memory/export" && method === "GET") ||
    (pathname === "/api/memory" && method === "DELETE");

  if (!readiness.hasD1Binding) {
    return jsonResponse({ ok: false, error: "cloud_memory_not_configured", messageTr: readiness.statusTr }, 503);
  }
  if (!readiness.hasAuthConfig) {
    return jsonResponse({ ok: false, error: "auth_provider_not_configured", messageTr: readiness.statusTr }, 503);
  }
  if (!readiness.cloudMemoryFlagEnabled) {
    // Only allow explicit opt-in privacy self-service (export/delete) if separately enabled AND authenticated
    if (!(isPrivacySelfServiceRoute && readiness.privacySelfServiceEnabled)) {
      return jsonResponse({ ok: false, error: "cloud_memory_disabled", messageTr: readiness.statusTr }, 503);
    }
  }

  // §3 Authenticated login via verified external identity token (OIDC / Cloudflare Access JWT)
  if (pathname === "/api/memory/auth/login") {
    if (method !== "POST") {
      return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
    }
    const parsed = await readBoundedJsonBody(request);
    if (!parsed.ok) {
      return jsonResponse({ ok: false, error: parsed.error }, parsed.status);
    }
    const authHeader = request.headers.get("Authorization") || "";
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const cfAccessJwt = request.headers.get("Cf-Access-Jwt-Assertion") || "";
    const identityToken = cfAccessJwt || bearer || parsed.body.identityToken || "";

    const login = await loginWithVerifiedIdentity(env.SOCRATEST_DB, env, {
      identityToken,
      nowMs,
      fetchImpl
    });
    if (!login.ok) {
      return jsonResponse({ ok: false, error: login.error }, login.status || 401);
    }
    return jsonResponse(
      {
        ok: true,
        authenticated: true,
        session: {
          expiresAt: login.expiresAt,
          csrfToken: login.csrfToken
        },
        account: {
          displayName: login.displayName,
          isNewAccount: login.isNewAccount
        }
      },
      200,
      { "Set-Cookie": login.setCookieHeader }
    );
  }

  // Strict server-side session authentication (§8, §9)
  const auth = await authenticateRequest(request, env, nowMs);
  if (!auth.authenticated) {
    return jsonResponse({ ok: false, error: auth.error }, auth.status || 401);
  }

  // CSRF check for all mutating routes
  const csrf = verifyCsrf(request, auth);
  if (!csrf.ok) {
    return jsonResponse({ ok: false, error: csrf.error }, csrf.status || 403);
  }

  // Session inspection & logout routes
  if (pathname === "/api/memory/auth/session" && method === "GET") {
    return jsonResponse({
      ok: true,
      authenticated: true,
      csrfToken: auth.csrfToken,
      expiresAt: auth.expiresAt
    }, 200);
  }

  if (pathname === "/api/memory/auth/logout" && method === "POST") {
    await revokeSession(env.SOCRATEST_DB, auth.sessionId, auth.accountId);
    return jsonResponse(
      { ok: true, loggedOut: true },
      200,
      { "Set-Cookie": buildClearSessionCookie() }
    );
  }

  // Per-account rate limit
  if (!checkRateLimit(auth.accountId, nowMs)) {
    return jsonResponse({ ok: false, error: "rate_limit_exceeded" }, 429);
  }

  // Reject client-supplied accountId tampering explicitly (§9, §34)
  let body = {};
  if (method === "POST" || method === "PATCH" || method === "PUT") {
    const parsed = await readBoundedJsonBody(request);
    if (!parsed.ok) {
      return jsonResponse({ ok: false, error: parsed.error }, parsed.status);
    }
    body = parsed.body;
    if (body.accountId && body.accountId !== auth.accountId) {
      return jsonResponse({ ok: false, error: "account_id_tampering_rejected" }, 403);
    }
    if (body.accountScope && body.accountScope !== auth.accountId) {
      return jsonResponse({ ok: false, error: "account_scope_tampering_rejected" }, 403);
    }
  }

  const repo = new D1MemoryRepository(env.SOCRATEST_DB);
  const accountId = auth.accountId; // Always server-derived!
  const idempotencyKey = request.headers.get("Idempotency-Key") || null;

  try {
    if (pathname === "/api/memory/settings") {
      if (method === "GET") {
        return jsonResponse({ ok: true, settings: await repo.getSettings(accountId) });
      }
      if (method === "PATCH") {
        const res = await repo.updateSettings(accountId, body);
        return jsonResponse({ ok: true, ...res });
      }
      return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
    }

    if (pathname === "/api/memory/dialogues") {
      if (method === "GET") {
        const limit = url.searchParams.get("limit");
        const offset = url.searchParams.get("offset");
        return jsonResponse({ ok: true, dialogues: await repo.listDialogues(accountId, { limit, offset }) });
      }
      if (method === "POST") {
        const res = await repo.saveDialogue(accountId, body, idempotencyKey);
        return jsonResponse(res, res.ok ? (res.idempotentHit ? 200 : 201) : (res.status || 400));
      }
      return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
    }

    if (pathname === "/api/memory/positions") {
      if (method === "GET") {
        const limit = url.searchParams.get("limit");
        const offset = url.searchParams.get("offset");
        const includeInactive = url.searchParams.get("includeInactive") === "true";
        return jsonResponse({ ok: true, positions: await repo.listPositions(accountId, { limit, offset, includeInactive }) });
      }
      if (method === "POST") {
        const res = await repo.createPosition(accountId, body, idempotencyKey);
        return jsonResponse(res, res.ok ? (res.idempotentHit ? 200 : 201) : (res.status || 422));
      }
      return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
    }

    const posMatch = pathname.match(/^\/api\/memory\/positions\/([A-Za-z0-9_-]{3,80})$/);
    if (posMatch) {
      const memoryId = posMatch[1];
      if (method === "PATCH") {
        const res = await repo.updatePosition(accountId, memoryId, body);
        return jsonResponse(res, res.ok ? 200 : (res.status || 400));
      }
      if (method === "DELETE") {
        const res = await repo.deletePosition(accountId, memoryId);
        return jsonResponse(res, res.ok ? 200 : (res.status || 404));
      }
      return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
    }

    if (pathname === "/api/memory/journey" && method === "GET") {
      return jsonResponse({ ok: true, journey: await repo.getJourney(accountId) });
    }

    if (pathname === "/api/memory/evolution" && method === "GET") {
      return jsonResponse({ ok: true, ...(await repo.getEvolution(accountId)) });
    }

    if (pathname === "/api/memory/retrieve" && method === "POST") {
      return jsonResponse({ ok: true, retrieval: await repo.retrieve(accountId, body) });
    }

    // §6 Explicit opt-in legacy archive import (never automatic)
    if (pathname === "/api/memory/import" && method === "POST") {
      if (body.explicitUserOptIn !== true) {
        return jsonResponse({ ok: false, error: "explicit_import_consent_required" }, 400);
      }
      const dialogues = Array.isArray(body.dialogues) ? body.dialogues.slice(0, 50) : [];
      const positions = Array.isArray(body.positions) ? body.positions.slice(0, 100) : [];
      let importedDialogues = 0;
      let importedPositions = 0;
      for (const d of dialogues) {
        const key = idempotencyKey ? `${idempotencyKey}:dlg:${d.dialogueId || importedDialogues}` : (d.idempotencyKey || null);
        const r = await repo.saveDialogue(accountId, { ...d, sourceOrigin: "legacy_local_import" }, key);
        if (r.ok && !r.idempotentHit) importedDialogues++;
      }
      for (const p of positions) {
        const key = idempotencyKey ? `${idempotencyKey}:pos:${p.memoryId || importedPositions}` : (p.idempotencyKey || null);
        // Never manufacture confirmed status for legacy imports (§21)
        const r = await repo.createPosition(accountId, {
          ...p,
          status: p.explicitConfirmation ? "confirmed" : "tentative",
          confirmationStatus: p.explicitConfirmation ? "confirmed" : "tentative"
        }, key);
        if (r.ok && !r.idempotentHit) importedPositions++;
      }
      return jsonResponse({ ok: true, importedDialogues, importedPositions }, 200);
    }

    if (pathname === "/api/memory/export" && method === "GET") {
      return jsonResponse({ ok: true, exportData: await repo.exportAll(accountId) });
    }

    if (pathname === "/api/memory" && method === "DELETE") {
      return jsonResponse(await repo.deleteAllMemory(accountId));
    }

    return jsonResponse({ ok: false, error: "not_found" }, 404);
  } catch {
    // §9, §34: Never leak private content or raw SQL errors in error responses
    return jsonResponse({ ok: false, error: "internal_memory_error" }, 500);
  }
}
