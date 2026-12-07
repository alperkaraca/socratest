/**
 * Socratest Sprint 06 — Versioned Worker Memory API Router (§9, §34)
 *
 * Routes:
 * - GET    /api/memory/status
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
 * - GET    /api/memory/export
 * - DELETE /api/memory
 */
import { authenticateRequest, verifyCsrf, getCloudMemoryReadiness } from "./auth.js";
import { D1MemoryRepository } from "./d1-memory-repository.js";

const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 120;
const rateBuckets = new Map();

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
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

export async function handleMemoryApiRequest({ request, env }) {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = (request.method || "GET").toUpperCase();

  // Safe public status check (no private data exposed)
  if (pathname === "/api/memory/status" && method === "GET") {
    return jsonResponse({ ok: true, readiness: getCloudMemoryReadiness(env) }, 200);
  }

  // Fail-closed if cloud memory D1/auth is not provisioned
  const readiness = getCloudMemoryReadiness(env);
  if (!readiness.hasD1Binding) {
    return jsonResponse({ ok: false, error: "cloud_memory_not_configured", messageTr: readiness.statusTr }, 503);
  }

  // Strict server-side authentication (§8, §9)
  const auth = await authenticateRequest(request, env);
  if (!auth.authenticated) {
    return jsonResponse({ ok: false, error: auth.error }, auth.status || 401);
  }

  // CSRF check for mutating routes
  const csrf = verifyCsrf(request, auth);
  if (!csrf.ok) {
    return jsonResponse({ ok: false, error: csrf.error }, csrf.status || 403);
  }

  // Per-account rate limit
  if (!checkRateLimit(auth.accountId)) {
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
