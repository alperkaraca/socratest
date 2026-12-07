import { webcrypto as nodeWebCrypto } from "node:crypto";
const activeCrypto = globalThis.crypto || nodeWebCrypto;
/**
 * Socratest Sprint 06 — Server-Side Account & Session Authentication Architecture (§8, §34)
 *
 * Security Guarantees:
 * - Never trusts browser-generated UUIDs, client-supplied accountId, unsigned tokens, or devMode.
 * - Uses Web Crypto SHA-256 hashed opaque session tokens stored in D1 `auth_sessions`.
 * - Enforces session expiration, explicit server-side revocation, Secure/HttpOnly/SameSite=Lax cookies,
 *   and CSRF token verification for state-changing requests.
 * - Production cloud memory remains fail-closed until D1 binding (`SOCRATEST_DB`) and auth provider
 *   configuration are explicitly provisioned.
 */

export const SESSION_COOKIE_NAME = "socratest_session";
export const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function sha256Hex(input) {
  const data = new TextEncoder().encode(String(input || ""));
  const hashBuf = await activeCrypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hashBuf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export function generateOpaqueToken(bytes = 32) {
  const buf = new Uint8Array(bytes);
  activeCrypto.getRandomValues(buf);
  return [...buf].map(b => b.toString(16).padStart(2, "0")).join("");
}

export function parseCookieHeader(cookieHeader = "") {
  const out = {};
  for (const part of String(cookieHeader || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function buildSessionCookie(rawToken, maxAgeSeconds = Math.floor(DEFAULT_SESSION_TTL_MS / 1000)) {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;
}

export function buildClearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

/**
 * Checks whether cloud memory infrastructure is actually configured in the Worker environment.
 * Fail-closed by default (§8, §39).
 */
export function getCloudMemoryReadiness(env = {}) {
  const hasD1 = Boolean(env && env.SOCRATEST_DB && typeof env.SOCRATEST_DB.prepare === "function");
  const hasAuthConfig = Boolean(env && (env.CLOUDFLARE_ACCESS_AUD || env.AUTH_PROVIDER_ENABLED === "true"));
  const cloudEnabled = Boolean(env && env.CLOUD_MEMORY_ENABLED === "true");
  return {
    hasD1Binding: hasD1,
    hasAuthConfig,
    cloudMemoryFlagEnabled: cloudEnabled,
    ready: hasD1 && hasAuthConfig && cloudEnabled,
    statusTr: (hasD1 && hasAuthConfig && cloudEnabled)
      ? "Bulut felsefi hafıza yapılandırıldı ve kimlik doğrulaması aktif."
      : "Bulut senkronizasyonu şu an kapalı (D1 veritabanı ve kimlik sağlayıcı yapılandırması bekleniyor). Yerel cihaz hafızası güvenle kullanılabilir."
  };
}

/**
 * Creates a verified account and server-side hashed session in D1.
 */
export async function createAccountAndSession(db, {
  accountId,
  provider = "oidc",
  providerSubject,
  emailHash = null,
  displayName = null,
  ttlMs = DEFAULT_SESSION_TTL_MS,
  nowMs = Date.now()
}) {
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + ttlMs).toISOString();
  const accId = accountId || `acc_${generateOpaqueToken(8)}`;
  const sessionId = `ses_${generateOpaqueToken(8)}`;
  const rawToken = generateOpaqueToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const csrfToken = generateOpaqueToken(16);

  await db.prepare(
    `INSERT OR IGNORE INTO accounts (account_id, provider, provider_subject, email_hash, display_name, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`
  ).bind(accId, provider, providerSubject || accId, emailHash, displayName, nowIso, nowIso).run();

  await db.prepare(
    `INSERT INTO auth_sessions (session_id, account_id, token_hash, csrf_token, created_at, expires_at, revoked_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`
  ).bind(sessionId, accId, tokenHash, csrfToken, nowIso, expiresIso, nowIso).run();

  return {
    accountId: accId,
    sessionId,
    rawToken,
    csrfToken,
    expiresAt: expiresIso,
    setCookieHeader: buildSessionCookie(rawToken, Math.floor(ttlMs / 1000))
  };
}

export async function revokeSession(db, sessionId, accountId) {
  const nowIso = new Date().toISOString();
  await db.prepare(
    `UPDATE auth_sessions SET revoked_at = ? WHERE session_id = ? AND account_id = ?`
  ).bind(nowIso, sessionId, accountId).run();
  return { revoked: true, sessionId };
}

/**
 * Authenticates an incoming HTTP Request strictly from server-side D1 session lookup.
 * Rejects missing, expired, or revoked sessions.
 */
export async function authenticateRequest(request, env, nowMs = Date.now()) {
  if (!env || !env.SOCRATEST_DB) {
    return { authenticated: false, status: 503, error: "cloud_memory_not_configured" };
  }

  const cookies = parseCookieHeader(request.headers.get("Cookie") || "");
  let rawToken = cookies[SESSION_COOKIE_NAME] || null;
  if (!rawToken) {
    const authHeader = request.headers.get("Authorization") || "";
    if (authHeader.startsWith("Bearer ")) {
      rawToken = authHeader.slice(7).trim();
    }
  }

  if (!rawToken || rawToken.length < 32) {
    return { authenticated: false, status: 401, error: "authentication_required" };
  }

  const tokenHash = await sha256Hex(rawToken);
  const row = await env.SOCRATEST_DB.prepare(
    `SELECT s.session_id, s.account_id, s.csrf_token, s.expires_at, s.revoked_at, a.status AS account_status
     FROM auth_sessions s
     INNER JOIN accounts a ON a.account_id = s.account_id
     WHERE s.token_hash = ?
     LIMIT 1`
  ).bind(tokenHash).first();

  if (!row) {
    return { authenticated: false, status: 401, error: "invalid_session" };
  }
  if (row.revoked_at) {
    return { authenticated: false, status: 401, error: "session_revoked" };
  }
  if (row.account_status !== "active") {
    return { authenticated: false, status: 403, error: "account_inactive" };
  }
  if (Date.parse(row.expires_at) <= nowMs) {
    return { authenticated: false, status: 401, error: "session_expired" };
  }

  return {
    authenticated: true,
    accountId: row.account_id,
    sessionId: row.session_id,
    csrfToken: row.csrf_token
  };
}

/**
 * Verifies CSRF token on state-changing requests (POST, PATCH, PUT, DELETE).
 */
export function verifyCsrf(request, authContext) {
  const method = (request.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { ok: true };
  }
  const provided = request.headers.get("X-CSRF-Token") || "";
  if (!provided || !authContext?.csrfToken || provided !== authContext.csrfToken) {
    return { ok: false, status: 403, error: "csrf_validation_failed" };
  }
  return { ok: true };
}
