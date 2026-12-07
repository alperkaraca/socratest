/**
 * Socratest Sprint 06.1 (v6.1.0) — Authenticated Cloud Memory Client (§5, §6)
 *
 * Connects the browser or integration test harness to the versioned Worker Memory API (`/api/memory/*`).
 * - Queries `/api/memory/status` (never `/api/memory/consent`) for safe public readiness.
 * - Uses `credentials: "same-origin"`, server-issued `X-CSRF-Token`, and `Idempotency-Key` headers.
 * - Supports authorized dialogue & position persistence, cross-device retrieval, consent sync,
 *   optimistic revision-aware updates with conflict detection, individual & complete deletion,
 *   data export, and explicit opt-in legacy archive import (NEVER auto-uploads LocalStorage).
 */

function makeIdempotencyKey(prefix = "s06") {
  const rand = typeof globalThis.crypto?.getRandomValues === "function"
    ? [...globalThis.crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, "0")).join("")
    : `${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export class CloudMemoryClient {
  constructor({ baseUrl = "", fetchImpl = null, initialCsrfToken = null } = {}) {
    this.baseUrl = String(baseUrl || "").replace(/\/+$/, "");
    this.fetchImpl = fetchImpl || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this.csrfToken = initialCsrfToken || null;
    this.authenticated = false;
    this.lastReadiness = null;
  }

  async _request(path, { method = "GET", body = null, headers = {}, idempotencyKey = null } = {}) {
    if (typeof this.fetchImpl !== "function") {
      return { ok: false, status: 0, error: "fetch_unavailable" };
    }
    const reqHeaders = {
      Accept: "application/json",
      ...headers
    };
    const upper = method.toUpperCase();
    if (body !== null && upper !== "GET" && upper !== "HEAD") {
      reqHeaders["Content-Type"] = "application/json";
    }
    if (upper !== "GET" && upper !== "HEAD" && upper !== "OPTIONS" && this.csrfToken && !reqHeaders["X-CSRF-Token"]) {
      reqHeaders["X-CSRF-Token"] = this.csrfToken;
    }
    if (idempotencyKey) {
      reqHeaders["Idempotency-Key"] = idempotencyKey;
    }

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: upper,
      credentials: "same-origin",
      headers: reqHeaders,
      body: body !== null && upper !== "GET" && upper !== "HEAD" ? JSON.stringify(body) : undefined
    });

    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      this.authenticated = false;
    }
    return {
      status: res.status,
      ...data,
      ok: Boolean(res.ok && data.ok !== false),
      conflict: res.status === 409 || Boolean(data.conflict)
    };
  }

  /** §5 Safe public readiness contract (`GET /api/memory/status`). */
  async getStatus() {
    const res = await this._request("/api/memory/status", { method: "GET" });
    if (res.ok && res.readiness) {
      this.lastReadiness = res.readiness;
    }
    return res;
  }

  /** Verifies identity token on the server and establishes an authenticated session + CSRF token. */
  async login(identityToken) {
    const res = await this._request("/api/memory/auth/login", {
      method: "POST",
      body: { identityToken }
    });
    if (res.ok && res.session?.csrfToken) {
      this.csrfToken = res.session.csrfToken;
      this.authenticated = true;
    }
    return res;
  }

  async getSession() {
    const res = await this._request("/api/memory/auth/session", { method: "GET" });
    if (res.ok && res.authenticated) {
      this.csrfToken = res.csrfToken || this.csrfToken;
      this.authenticated = true;
    } else {
      this.authenticated = false;
    }
    return res;
  }

  async logout() {
    const res = await this._request("/api/memory/auth/logout", { method: "POST", body: {} });
    if (res.ok) {
      this.authenticated = false;
      this.csrfToken = null;
    }
    return res;
  }

  async getSettings() {
    return this._request("/api/memory/settings", { method: "GET" });
  }

  async updateSettings(patch) {
    return this._request("/api/memory/settings", { method: "PATCH", body: patch });
  }

  async listDialogues({ limit = 50, offset = 0 } = {}) {
    return this._request(`/api/memory/dialogues?limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`, { method: "GET" });
  }

  async saveDialogue(dialogue, idempotencyKey = null) {
    return this._request("/api/memory/dialogues", {
      method: "POST",
      body: dialogue,
      idempotencyKey: idempotencyKey || dialogue?.idempotencyKey || makeIdempotencyKey("dlg")
    });
  }

  async listPositions({ limit = 100, offset = 0, includeInactive = false } = {}) {
    const qs = `limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}&includeInactive=${includeInactive ? "true" : "false"}`;
    return this._request(`/api/memory/positions?${qs}`, { method: "GET" });
  }

  async createPosition(position, idempotencyKey = null) {
    return this._request("/api/memory/positions", {
      method: "POST",
      body: position,
      idempotencyKey: idempotencyKey || position?.idempotencyKey || makeIdempotencyKey("pos")
    });
  }

  /** Revision-aware update with optimistic locking conflict detection (`409` -> `conflict: true`). */
  async updatePosition(memoryId, patch) {
    return this._request(`/api/memory/positions/${encodeURIComponent(memoryId)}`, {
      method: "PATCH",
      body: patch
    });
  }

  async deletePosition(memoryId) {
    return this._request(`/api/memory/positions/${encodeURIComponent(memoryId)}`, {
      method: "DELETE"
    });
  }

  async retrieve(query) {
    return this._request("/api/memory/retrieve", { method: "POST", body: query });
  }

  async getJourney() {
    return this._request("/api/memory/journey", { method: "GET" });
  }

  async getEvolution() {
    return this._request("/api/memory/evolution", { method: "GET" });
  }

  async exportAll() {
    return this._request("/api/memory/export", { method: "GET" });
  }

  async deleteAll() {
    return this._request("/api/memory", { method: "DELETE" });
  }

  /**
   * Explicit opt-in legacy archive import (§6, §21).
   * Refuses unless `explicitUserOptIn === true`.
   */
  async importLegacyArchive({ dialogues = [], positions = [], explicitUserOptIn = false, idempotencyKey = null } = {}) {
    if (explicitUserOptIn !== true) {
      return { ok: false, status: 400, error: "explicit_import_consent_required" };
    }
    return this._request("/api/memory/import", {
      method: "POST",
      body: { explicitUserOptIn: true, dialogues, positions },
      idempotencyKey: idempotencyKey || makeIdempotencyKey("imp")
    });
  }
}
