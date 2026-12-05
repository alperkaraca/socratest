/**
 * Socratest — Gemini Sağlayıcı Hata Sınıflandırması ve Tek Bütçeli Yeniden Deneme
 * SADE v0.1.4 server/gemini-failure.js modülünden uyarlanmıştır.
 */

export const MAX_RETRY_WAIT_MS = 12000;
export const TRANSIENT_RETRY_WAIT_MS = 1500;
export const DEFAULT_ATTEMPT_TIMEOUT_MS = 12000;

export class GeminiFailure extends Error {
  constructor(code, status, message, extra = {}) {
    super(message);
    this.name = "GeminiFailure";
    Object.assign(this, { code, status, ...extra });
  }
}

export function parseRetryAfterMs(header, now = Date.now()) {
  if (!header) return 0;
  const trimmed = String(header).trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const dateMs = Date.parse(trimmed);
  return Number.isFinite(dateMs) ? Math.max(0, dateMs - now) : 0;
}

function parseRpcRetryDelayMs(detail) {
  const match = /^(\d+(?:\.\d{1,9})?)s$/.exec(detail?.retryDelay || "");
  return match ? Math.round(Number(match[1]) * 1000) : 0;
}

export async function rejectedGeminiResponse(response, now = Date.now()) {
  const upstreamStatus = response.status;

  if (upstreamStatus === 429) {
    let details = [];
    try {
      const body = await response.json();
      if (Array.isArray(body?.error?.details)) details = body.error.details;
    } catch {
      // Non-JSON 429 envelope still counts as rate limit.
    }

    const retryMs = Math.max(
      3000,
      parseRetryAfterMs(response.headers?.get("Retry-After"), now),
      ...details
        .filter(d => d?.["@type"] === "type.googleapis.com/google.rpc.RetryInfo")
        .map(parseRpcRetryDelayMs)
    );

    const violations = details
      .filter(d => d?.["@type"] === "type.googleapis.com/google.rpc.QuotaFailure")
      .flatMap(d => (Array.isArray(d.violations) ? d.violations : []));

    const zeroAllowance = violations.some(v => v?.quotaValue === "0" || v?.quotaValue === 0);
    const daily = violations.some(v => /per.?day|daily/i.test(v?.quotaId || ""));
    const quotaKind = zeroAllowance ? "zero_allowance" : daily ? "daily" : null;

    if (quotaKind) {
      const message = zeroAllowance
        ? "Gemini bu model için sıfır kota bildirdi."
        : "Gemini günlük kotası doldu.";
      return new GeminiFailure("gemini_quota_exhausted", 429, message, {
        upstreamStatus,
        quotaKind,
        retryMs: null
      });
    }

    return new GeminiFailure("gemini_rate_limited", 429, "Gemini istekleri geçici olarak sınırladı.", {
      upstreamStatus,
      quotaKind: null,
      retryMs
    });
  }

  const retryMs = parseRetryAfterMs(response.headers?.get("Retry-After"), now) || null;
  if (upstreamStatus === 503) {
    return new GeminiFailure("gemini_unavailable", 503, "Gemini geçici olarak kullanılamıyor.", {
      upstreamStatus,
      retryMs
    });
  }
  if (upstreamStatus === 408 || upstreamStatus === 504) {
    return new GeminiFailure("gemini_timeout", 504, "Gemini yanıtı zamanında gelmedi.", {
      upstreamStatus,
      retryMs
    });
  }
  if (upstreamStatus === 401 || upstreamStatus === 403) {
    return new GeminiFailure("gemini_auth", 502, "Gemini API erişimi reddedildi.", { upstreamStatus });
  }
  if (upstreamStatus === 404) {
    return new GeminiFailure("gemini_model", 502, "Yapılandırılan Gemini modeli bulunamadı.", { upstreamStatus });
  }
  if (upstreamStatus === 400) {
    return new GeminiFailure("gemini_request", 502, "Gemini istek veya model ayarını reddetti.", { upstreamStatus });
  }
  return new GeminiFailure("gemini_upstream", 502, "Gemini bir sağlayıcı hatası döndürdü.", { upstreamStatus });
}

export function waitForRetry(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function getRetryDelayMs(failure) {
  if (failure.code === "gemini_rate_limited") return failure.retryMs;
  if (failure.code === "gemini_unavailable" || failure.code === "gemini_timeout") {
    return failure.retryMs ?? TRANSIENT_RETRY_WAIT_MS;
  }
  if (failure.code === "gemini_text_defect") {
    return 0; // Immediate single retry at lower temperature within the shared budget
  }
  return null;
}

/**
 * Tek yeniden deneme bütçesiyle (varsayılan en fazla 2 deneme) Gemini görevini çalıştırır.
 * 429, 503, 504, zaman aşımı ve dil doğrulama tekrarı aynı tek bütçeyi paylaşır.
 */
export function computeBackoffDelayMs(baseDelayMs, attempt, {
  maxWaitMs = MAX_RETRY_WAIT_MS,
  jitterRatio = 0,
  randomFn = Math.random
} = {}) {
  const safeBase = Math.max(0, Number(baseDelayMs) || 0);
  const expDelay = safeBase * Math.pow(2, Math.max(0, attempt - 1));
  const bounded = Math.min(maxWaitMs, expDelay);
  if (!jitterRatio || bounded <= 0) return Math.round(bounded);
  const spread = bounded * Math.min(0.5, Math.max(0, jitterRatio));
  const jittered = bounded + (randomFn() * 2 - 1) * spread;
  return Math.max(0, Math.min(maxWaitMs, Math.round(jittered)));
}

export async function runGeminiWithBudget(task, {
  signal = null,
  wait = waitForRetry,
  maxAttempts = 2,
  maxWaitMs = MAX_RETRY_WAIT_MS,
  backoffBaseMs = null,
  jitterRatio = 0,
  randomFn = Math.random
} = {}) {
  let attempts = 0;
  let firstCode = null;
  let waitedMs = 0;

  while (attempts < maxAttempts) {
    if (signal?.aborted) {
      return {
        failure: new GeminiFailure("gemini_aborted", 499, "İstek iptal edildi."),
        diagnostics: { attempts, firstCode: firstCode || "gemini_aborted", waitedMs }
      };
    }

    attempts += 1;
    try {
      const value = await task({ attempt: attempts });
      return { value, diagnostics: { attempts, firstCode, waitedMs } };
    } catch (err) {
      let failure;
      if (err instanceof GeminiFailure) {
        failure = err;
      } else if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        failure = new GeminiFailure("gemini_timeout", 504, "Gemini isteği zaman aşımına uğradı.");
      } else {
        failure = new GeminiFailure("gemini_network", 502, "Gemini sağlayıcısına ulaşılamadı.");
      }

      if (!firstCode) firstCode = failure.code;
      let delay = getRetryDelayMs(failure);
      if (delay !== null && delay > 0 && (backoffBaseMs !== null || jitterRatio > 0)) {
        const expDelay = computeBackoffDelayMs(
          backoffBaseMs !== null ? Math.max(backoffBaseMs, delay) : delay,
          attempts,
          { maxWaitMs, jitterRatio, randomFn }
        );
        // Never wait shorter than explicit Retry-After / Rpc RetryInfo header
        delay = Math.min(maxWaitMs, Math.max(delay, expDelay));
      }
      const canRetry = attempts < maxAttempts && delay !== null && delay >= 0 && delay <= maxWaitMs;

      if (!canRetry) {
        return { failure, diagnostics: { attempts, firstCode, waitedMs } };
      }

      if (delay > 0) {
        await wait(delay, signal);
        waitedMs += delay;
      }
    }
  }

  return {
    failure: new GeminiFailure("gemini_upstream", 502, "Gemini deneme bütçesi tükendi."),
    diagnostics: { attempts, firstCode, waitedMs }
  };
}
