/**
 * Turnstile Security & Token Queue Controller Module
 * (Frontend Modularization Phase 4B — Aşama 3).
 *
 * Manages Cloudflare Turnstile widget initialization, single-use token
 * consumption, serialized concurrent token acquisition queue, test hook
 * integration, and backend security configuration probing via explicit
 * dependencies.
 */

export function createTurnstileController({
  state,
  win = typeof window !== "undefined" ? window : null,
  doc = typeof document !== "undefined" ? document : null,
  fetchImpl = typeof fetch === "function" ? (...args) => fetch(...args) : null,
  apiEndpoint = "/api/socratest",
  canReachBackend = () => false,
  setTimeoutImpl = setTimeout,
  clearTimeoutImpl = clearTimeout
} = {}) {
  function resolveTurnstileWaiter(token) {
    if (state._turnstileWaiter) {
      const w = state._turnstileWaiter;
      state._turnstileWaiter = null;
      clearTimeoutImpl(w.timer);
      w.resolve(token || "");
      return true;
    }
    return false;
  }

  function ensureTurnstileWidget() {
    if (!state.turnstileEnabled || !state.turnstileSiteKey || !doc) return;
    let host = doc.getElementById("socratestTurnstileHost");
    if (!host && doc.body) {
      host = doc.createElement("div");
      host.id = "socratestTurnstileHost";
      host.style.cssText = "position:fixed;bottom:8px;right:8px;z-index:40;";
      doc.body.appendChild(host);
    }
    const renderWidget = () => {
      if (!win?.turnstile || !host || state.turnstileWidgetId !== null) return;
      const wid = win.turnstile.render(host, {
        sitekey: state.turnstileSiteKey,
        execution: "execute",
        appearance: "interaction-only",
        callback: (token) => {
          const clean = String(token || "").trim();
          if (!resolveTurnstileWaiter(clean)) {
            state.turnstileToken = clean;
          }
        },
        "expired-callback": () => {
          state.turnstileToken = "";
          resolveTurnstileWaiter("");
        },
        "error-callback": () => {
          state.turnstileToken = "";
          resolveTurnstileWaiter("");
        }
      });
      state.turnstileWidgetId = wid !== undefined ? wid : "default";
    };
    if (win?.turnstile) {
      renderWidget();
    } else if (typeof doc.querySelector === "function" && !doc.querySelector('script[data-socratest-turnstile="1"]')) {
      const sc = doc.createElement("script");
      sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      sc.async = true;
      sc.defer = true;
      sc.dataset.socratestTurnstile = "1";
      sc.onload = renderWidget;
      if (doc.head) doc.head.appendChild(sc);
    }
  }

  /**
   * Acquires a fresh single-use Turnstile token per protected API request.
   * Serializes concurrent callers through state._turnstileQueue so two parallel
   * requests NEVER reuse or collide on the same single-use token.
   */
  function acquireFreshTurnstileToken(timeoutMs = 7000) {
    if (!state.turnstileEnabled) return Promise.resolve("");
    const job = state._turnstileQueue.then(() => new Promise((resolve) => {
      // Consume any unused pre-fetched token once, then reset widget for next caller
      if (state.turnstileToken) {
        const tok = state.turnstileToken;
        state.turnstileToken = "";
        if (win?.turnstile && state.turnstileWidgetId !== null && typeof win.turnstile.reset === "function") {
          try { win.turnstile.reset(state.turnstileWidgetId); } catch (e) {}
        }
        resolve(tok);
        return;
      }

      ensureTurnstileWidget();
      if (!win?.turnstile || state.turnstileWidgetId === null) {
        resolve("");
        return;
      }

      const timer = setTimeoutImpl(() => {
        if (state._turnstileWaiter && state._turnstileWaiter.resolve === resolve) {
          state._turnstileWaiter = null;
        }
        resolve("");
      }, timeoutMs);

      state._turnstileWaiter = { resolve, timer };
      try {
        if (typeof win.turnstile.reset === "function") {
          win.turnstile.reset(state.turnstileWidgetId);
        }
        if (typeof win.turnstile.execute === "function") {
          win.turnstile.execute(state.turnstileWidgetId);
        }
      } catch (e) {
        resolveTurnstileWaiter("");
      }
    }));
    // Keep queue alive even if an individual attempt fails
    state._turnstileQueue = job.catch(() => "");
    return job;
  }

  async function getTurnstileTokenPayload() {
    if (win && typeof win.__socratestTurnstileTestHook === "function") {
      const hookToken = await win.__socratestTurnstileTestHook();
      return hookToken ? { turnstileToken: String(hookToken) } : {};
    }
    if (!state.turnstileEnabled) {
      return state.turnstileToken ? { turnstileToken: state.turnstileToken } : {};
    }
    const token = await acquireFreshTurnstileToken();
    return token ? { turnstileToken: token } : {};
  }

  async function probeBackendSecurityConfig() {
    if (!canReachBackend() || typeof fetchImpl !== "function") return;
    try {
      const res = await fetchImpl(apiEndpoint, { method: "GET" });
      if (!res.ok) return;
      const data = await res.json();
      if (data && typeof data.turnstileEnabled === "boolean") {
        state.turnstileEnabled = data.turnstileEnabled;
        state.turnstileSiteKey = data.turnstileSiteKey || win?.__TURNSTILE_SITE_KEY__ || null;
        if (state.turnstileEnabled && state.turnstileSiteKey) {
          ensureTurnstileWidget();
        }
      }
    } catch (e) {}
  }

  return {
    resolveTurnstileWaiter,
    ensureTurnstileWidget,
    acquireFreshTurnstileToken,
    getTurnstileTokenPayload,
    probeBackendSecurityConfig
  };
}
