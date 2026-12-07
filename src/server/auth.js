function getCrypto() { return globalThis.crypto; }
/**
 * Socratest Sprint 06.1 (v6.1.0) — Server-Side Account, OIDC/JWT & Session Authentication (§2, §3, §8, §34)
 *
 * Security Guarantees:
 * - Pure Web Crypto API (`globalThis.crypto`) — zero `node:*` imports, native in Cloudflare Workers & Node 18+.
 * - Never trusts browser-generated UUIDs, client-supplied accountId, unsigned tokens, or devMode.
 * - Never treats `AUTH_PROVIDER_ENABLED="true"` alone as proof of provider configuration; requires real
 *   issuer, audience, and cryptographic verification keys (`AUTH_JWKS_JSON`, `AUTH_JWKS_URL`,
 *   `CLOUDFLARE_ACCESS_TEAM_DOMAIN`, or `AUTH_HMAC_SECRET`).
 * - Verifies JWT signature (RS256 via JWKS or HS256 via HMAC secret), `iss`, `aud`, `exp`, `nbf`, and `sub`.
 * - Stores SHA-256 hashed opaque session tokens in D1 `auth_sessions` with expiration, revocation,
 *   `HttpOnly; Secure; SameSite=Lax` cookies, and CSRF token verification.
 * - Production cloud memory remains fail-closed until D1 binding (`SOCRATEST_DB`), verified auth provider
 *   config, and explicit flags (`CLOUD_MEMORY_ENABLED="true"`, `AUTH_PROVIDER_ENABLED="true"`) are all set.
 */

export const SESSION_COOKIE_NAME = "socratest_session";
export const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const jwksCache = new Map();
const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;

export async function sha256Hex(input) {
  const data = new TextEncoder().encode(String(input || ""));
  const hashBuf = await getCrypto().subtle.digest("SHA-256", data);
  return [...new Uint8Array(hashBuf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export function generateOpaqueToken(bytes = 32) {
  const buf = new Uint8Array(bytes);
  getCrypto().getRandomValues(buf);
  return [...buf].map(b => b.toString(16).padStart(2, "0")).join("");
}

function base64UrlToUint8Array(b64url) {
  const padded = String(b64url || "").replace(/-/g, "+").replace(/_/g, "/")
    + "=".repeat((4 - (String(b64url || "").length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function decodeJwtPart(b64url) {
  const bytes = base64UrlToUint8Array(b64url);
  return JSON.parse(new TextDecoder().decode(bytes));
}

function timingSafeEqualBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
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
 * Resolves real authentication provider configuration from environment bindings.
 * An environment flag (`AUTH_PROVIDER_ENABLED="true"`) alone is NEVER sufficient (§3).
 */
export function resolveAuthProviderConfig(env = {}) {
  const issuer = String(
    env?.AUTH_ISSUER
    || (env?.CLOUDFLARE_ACCESS_TEAM_DOMAIN ? `https://${String(env.CLOUDFLARE_ACCESS_TEAM_DOMAIN).replace(/^https?:\/\//, "").replace(/\/+$/, "")}` : "")
  ).trim();
  const audience = String(env?.AUTH_AUDIENCE || env?.CLOUDFLARE_ACCESS_AUD || "").trim();
  const jwksJson = String(env?.AUTH_JWKS_JSON || "").trim();
  const jwksUrl = String(
    env?.AUTH_JWKS_URL
    || (env?.CLOUDFLARE_ACCESS_TEAM_DOMAIN ? `${issuer}/cdn-cgi/access/certs` : "")
  ).trim();
  const hmacSecret = String(env?.AUTH_HMAC_SECRET || "").trim();
  const providerName = String(
    env?.AUTH_PROVIDER_NAME
    || (env?.CLOUDFLARE_ACCESS_TEAM_DOMAIN ? "cloudflare_access" : "oidc")
  ).trim();

  const hasVerificationKey = Boolean(jwksJson || jwksUrl || hmacSecret);
  const configured = Boolean(issuer && audience && hasVerificationKey);

  return {
    configured,
    providerName,
    issuer,
    audience,
    jwksJson,
    jwksUrl,
    hasHmacSecret: Boolean(hmacSecret),
    hmacSecret
  };
}

/**
 * Checks full cloud memory readiness in the Worker environment.
 * Fail-closed by default (§2, §3, §8, §10).
 * Never exposes secrets or private account details in public responses (§5).
 */
export function getCloudMemoryReadiness(env = {}) {
  const hasD1 = Boolean(env && env.SOCRATEST_DB && typeof env.SOCRATEST_DB.prepare === "function");
  const authFlagEnabled = Boolean(env && env.AUTH_PROVIDER_ENABLED === "true");
  const providerCfg = resolveAuthProviderConfig(env);
  const hasAuthConfig = authFlagEnabled && providerCfg.configured;
  const cloudEnabled = Boolean(env && env.CLOUD_MEMORY_ENABLED === "true");
  const privacySelfServiceEnabled = Boolean(env && env.PRIVACY_SELF_SERVICE_ENABLED === "true");
  const ready = hasD1 && hasAuthConfig && cloudEnabled;

  let statusTr = "Bulut felsefi hafıza yapılandırıldı ve kimlik doğrulaması aktif.";
  if (!hasD1) {
    statusTr = "Bulut senkronizasyonu şu an kapalı (D1 veritabanı bağlantısı bekleniyor). Yerel cihaz hafızası güvenle kullanılabilir.";
  } else if (!cloudEnabled) {
    statusTr = "Bulut senkronizasyonu yönetim politikası gereği şu an kapalı. Yerel cihaz hafızası güvenle kullanılabilir.";
  } else if (!authFlagEnabled || !providerCfg.configured) {
    statusTr = "Bulut senkronizasyonu şu an kapalı (doğrulanmış kimlik sağlayıcısı yapılandırması bekleniyor). Yerel cihaz hafızası güvenle kullanılabilir.";
  }

  return {
    hasD1Binding: hasD1,
    authFlagEnabled,
    hasAuthProviderConfig: providerCfg.configured,
    hasAuthConfig,
    cloudMemoryFlagEnabled: cloudEnabled,
    privacySelfServiceEnabled,
    provider: providerCfg.configured ? providerCfg.providerName : null,
    ready,
    statusTr
  };
}

async function loadJwksKeys(providerCfg, fetchImpl = globalThis.fetch, nowMs = Date.now()) {
  if (providerCfg.jwksJson) {
    const parsed = JSON.parse(providerCfg.jwksJson);
    return Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.keys) ? parsed.keys : []);
  }
  if (!providerCfg.jwksUrl || typeof fetchImpl !== "function") {
    return [];
  }
  const cached = jwksCache.get(providerCfg.jwksUrl);
  if (cached && cached.expiresAt > nowMs) {
    return cached.keys;
  }
  const res = await fetchImpl(providerCfg.jwksUrl, { method: "GET" });
  if (!res.ok) return [];
  const data = await res.json();
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  jwksCache.set(providerCfg.jwksUrl, { keys, expiresAt: nowMs + JWKS_CACHE_TTL_MS });
  return keys;
}

/**
 * Cryptographically verifies an OIDC / Cloudflare Access identity JWT (§3).
 * Checks signature (RS256 via JWKS or HS256 via configured HMAC secret),
 * `iss`, `aud`, `exp`, `nbf`, and non-empty `sub` (`providerSubject`).
 */
export async function verifyIdentityToken(token, env = {}, { nowMs = Date.now(), fetchImpl = globalThis.fetch } = {}) {
  const providerCfg = resolveAuthProviderConfig(env);
  if (!providerCfg.configured) {
    return { ok: false, status: 503, error: "auth_provider_not_configured" };
  }

  const raw = String(token || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3 || parts.some(p => !p)) {
    return { ok: false, status: 401, error: "malformed_identity_token" };
  }

  let header;
  let payload;
  let signatureBytes;
  try {
    header = decodeJwtPart(parts[0]);
    payload = decodeJwtPart(parts[1]);
    signatureBytes = base64UrlToUint8Array(parts[2]);
  } catch {
    return { ok: false, status: 401, error: "malformed_identity_token" };
  }

  const alg = String(header?.alg || "");
  if (!alg || alg.toLowerCase() === "none") {
    return { ok: false, status: 401, error: "unsupported_token_algorithm" };
  }

  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  let sigValid = false;

  if (alg === "HS256") {
    if (!providerCfg.hmacSecret) {
      return { ok: false, status: 401, error: "hmac_verification_not_configured" };
    }
    const key = await getCrypto().subtle.importKey(
      "raw",
      new TextEncoder().encode(providerCfg.hmacSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const expectedSig = new Uint8Array(await getCrypto().subtle.sign("HMAC", key, signingInput));
    sigValid = timingSafeEqualBytes(expectedSig, signatureBytes);
  } else if (alg === "RS256") {
    let keys = [];
    try {
      keys = await loadJwksKeys(providerCfg, fetchImpl, nowMs);
    } catch {
      return { ok: false, status: 503, error: "jwks_unavailable" };
    }
    const candidates = header.kid
      ? keys.filter(k => k.kid === header.kid)
      : keys.filter(k => k.kty === "RSA");
    for (const jwk of candidates) {
      try {
        const pubKey = await getCrypto().subtle.importKey(
          "jwk",
          jwk,
          { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
          false,
          ["verify"]
        );
        const ok = await getCrypto().subtle.verify("RSASSA-PKCS1-v1_5", pubKey, signatureBytes, signingInput);
        if (ok) {
          sigValid = true;
          break;
        }
      } catch {
        // Try next candidate key
      }
    }
  } else {
    return { ok: false, status: 401, error: "unsupported_token_algorithm" };
  }

  if (!sigValid) {
    return { ok: false, status: 401, error: "invalid_token_signature" };
  }

  // Claims verification: iss, aud, exp, nbf, sub
  const nowSec = Math.floor(nowMs / 1000);
  const skewSec = 30;

  if (String(payload?.iss || "").replace(/\/+$/, "") !== providerCfg.issuer.replace(/\/+$/, "")) {
    return { ok: false, status: 401, error: "invalid_token_issuer" };
  }

  const audList = Array.isArray(payload?.aud) ? payload.aud : [payload?.aud];
  if (!audList.includes(providerCfg.audience)) {
    return { ok: false, status: 401, error: "invalid_token_audience" };
  }

  if (typeof payload?.exp !== "number" || payload.exp <= nowSec - skewSec) {
    return { ok: false, status: 401, error: "identity_token_expired" };
  }

  if (typeof payload?.nbf === "number" && payload.nbf > nowSec + skewSec) {
    return { ok: false, status: 401, error: "identity_token_not_yet_valid" };
  }

  const subject = String(payload?.sub || "").trim();
  if (!subject || subject.length > 256) {
    return { ok: false, status: 401, error: "missing_token_subject" };
  }

  const emailHash = payload?.email ? await sha256Hex(String(payload.email).trim().toLowerCase()) : null;
  const displayName = payload?.name ? String(payload.name).trim().slice(0, 80) : null;

  return {
    ok: true,
    provider: providerCfg.providerName,
    providerSubject: subject,
    emailHash,
    displayName,
    claims: {
      iss: payload.iss,
      aud: payload.aud,
      exp: payload.exp,
      sub: subject
    }
  };
}

/**
 * Verifies an identity token and creates a server-side session for the unique `(provider, provider_subject)` account.
 * Repeat logins reuse the exact same `account_id` (enforcing account uniqueness, §3).
 */
export async function loginWithVerifiedIdentity(db, env, {
  identityToken,
  ttlMs = DEFAULT_SESSION_TTL_MS,
  nowMs = Date.now(),
  fetchImpl = globalThis.fetch
} = {}) {
  const verified = await verifyIdentityToken(identityToken, env, { nowMs, fetchImpl });
  if (!verified.ok) {
    return verified;
  }

  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + ttlMs).toISOString();

  // Reuse existing account for (provider, provider_subject) if present
  let existing = await db.prepare(
    `SELECT account_id, status, display_name FROM accounts WHERE provider = ? AND provider_subject = ? LIMIT 1`
  ).bind(verified.provider, verified.providerSubject).first();

  let accId;
  if (existing) {
    if (existing.status !== "active") {
      return { ok: false, status: 403, error: "account_inactive" };
    }
    accId = existing.account_id;
    await db.prepare(
      `UPDATE accounts SET updated_at = ?, display_name = COALESCE(?, display_name) WHERE account_id = ?`
    ).bind(nowIso, verified.displayName, accId).run();
  } else {
    accId = `acc_${generateOpaqueToken(12)}`;
    await db.prepare(
      `INSERT INTO accounts (account_id, provider, provider_subject, email_hash, display_name, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`
    ).bind(accId, verified.provider, verified.providerSubject, verified.emailHash, verified.displayName, nowIso, nowIso).run();
  }

  const sessionId = `ses_${generateOpaqueToken(12)}`;
  const rawToken = generateOpaqueToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const csrfToken = generateOpaqueToken(16);

  await db.prepare(
    `INSERT INTO auth_sessions (session_id, account_id, token_hash, csrf_token, created_at, expires_at, revoked_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`
  ).bind(sessionId, accId, tokenHash, csrfToken, nowIso, expiresIso, nowIso).run();

  return {
    ok: true,
    accountId: accId,
    isNewAccount: !existing,
    displayName: verified.displayName || existing?.display_name || null,
    sessionId,
    rawToken,
    csrfToken,
    expiresAt: expiresIso,
    setCookieHeader: buildSessionCookie(rawToken, Math.floor(ttlMs / 1000))
  };
}

/**
 * Internal/test-only helper for seeding an account and session directly in local SQLite/D1 unit tests.
 * NEVER exposed as an HTTP endpoint in production (§3).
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
  const subject = providerSubject || accountId || `sub_${generateOpaqueToken(8)}`;

  const existing = await db.prepare(
    `SELECT account_id FROM accounts WHERE provider = ? AND provider_subject = ? LIMIT 1`
  ).bind(provider, subject).first();

  const accId = existing?.account_id || accountId || `acc_${generateOpaqueToken(8)}`;
  const sessionId = `ses_${generateOpaqueToken(8)}`;
  const rawToken = generateOpaqueToken(32);
  const tokenHash = await sha256Hex(rawToken);
  const csrfToken = generateOpaqueToken(16);

  if (!existing) {
    await db.prepare(
      `INSERT OR IGNORE INTO accounts (account_id, provider, provider_subject, email_hash, display_name, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`
    ).bind(accId, provider, subject, emailHash, displayName, nowIso, nowIso).run();
  }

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
    csrfToken: row.csrf_token,
    expiresAt: row.expires_at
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
