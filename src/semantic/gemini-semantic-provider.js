/**
 * Socratest Sprint 02 — Hybrid Gemini Semantic Provider (Client/Orchestrator)
 *
 * Architectural principle:
 * - Gemini interprets natural language into a canonical semantic draft.
 * - SADE reasons deterministically.
 * - The human verifies before any proposition enters SADE.
 * - Local fallback is ALWAYS transparent and NEVER presented as Gemini analysis.
 * - Both Gemini and Local outputs pass through the exact same validation & grounding pipeline.
 */
import { SEMANTIC_SCHEMA_VERSION } from "../core/model.js";
import { LocalSemanticProvider } from "./local-semantic-provider.js";
import { validateAndGroundSemanticOutput, summarizeSemanticDraftsTr } from "./validation-pipeline.js";

export const DEFAULT_SEMANTIC_TIMEOUT_MS = 9500;

export class GeminiSemanticProvider {
  constructor(options = {}) {
    this.endpoint = options.endpoint || "/api/socratest";
    this.timeoutMs = Math.max(1500, Math.min(20000, Number(options.timeoutMs) || DEFAULT_SEMANTIC_TIMEOUT_MS));
    this.fetchFn = typeof options.fetchFn === "function" ? options.fetchFn : (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    this.getTurnstileToken = typeof options.getTurnstileToken === "function" ? options.getTurnstileToken : null;
    this.localProvider = options.localProvider || LocalSemanticProvider;
    this.localOnly = Boolean(options.localOnly);
  }

  setLocalOnly(flag) {
    this.localOnly = Boolean(flag);
  }

  /**
   * Extracts semantic proposition drafts for user text using Gemini (via server endpoint),
   * falling back transparently to LocalSemanticProvider on offline, timeout, rate limit,
   * invalid schema, or user local-only preference.
   */
  async extract(rawText, options = {}) {
    const text = String(rawText || "").trim();
    const startedAt = Date.now();
    const localOnly = options.localOnly !== undefined ? Boolean(options.localOnly) : this.localOnly;

    if (!text) {
      return {
        ok: true,
        provider: "local",
        sourceLabel: "Yerel Semantik Yedek",
        isFallback: false,
        fallbackReason: "empty_input",
        schemaVersion: SEMANTIC_SCHEMA_VERSION,
        drafts: [],
        warnings: [],
        rejectedClaims: [],
        summaryTr: "Henüz analiz edilecek bir düşünce girilmedi.",
        telemetry: { latencyMs: 0, tokenUsage: null, model: null }
      };
    }

    const fallbackToLocal = (reason, extra = {}) => {
      const localRes = this.localProvider.extract(text);
      return {
        ...localRes,
        ok: true,
        provider: "local",
        sourceLabel: "Yerel Semantik Yedek",
        isFallback: true,
        fallbackReason: reason,
        fallbackDetail: extra.detail || "",
        summaryTr: localRes.summary || summarizeSemanticDraftsTr(localRes.drafts),
        telemetry: {
          latencyMs: Date.now() - startedAt,
          tokenUsage: null,
          model: null
        }
      };
    };

    if (localOnly) {
      return fallbackToLocal("local_only_preference", {
        detail: "Yalnızca yerel çözümleme tercihi etkin; metin sunucuya gönderilmedi."
      });
    }

    if (!this.fetchFn) {
      return fallbackToLocal("no_network_client", {
        detail: "Ağ istemcisi bulunmadığı için yerel semantik yedek kullanıldı."
      });
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    let timeoutId = null;
    let externalAbortHandler = null;

    if (controller) {
      timeoutId = setTimeout(() => {
        try { controller.abort(new Error("semantic_timeout")); } catch (_) {}
      }, this.timeoutMs);
      if (options.signal) {
        if (options.signal.aborted) {
          clearTimeout(timeoutId);
          return {
            ok: false,
            aborted: true,
            provider: "none",
            sourceLabel: "",
            isFallback: false,
            fallbackReason: "aborted",
            schemaVersion: SEMANTIC_SCHEMA_VERSION,
            drafts: [],
            warnings: [],
            rejectedClaims: [],
            summaryTr: "",
            telemetry: { latencyMs: Date.now() - startedAt, tokenUsage: null, model: null }
          };
        }
        externalAbortHandler = () => {
          try { controller.abort(new Error("external_abort")); } catch (_) {}
        };
        options.signal.addEventListener("abort", externalAbortHandler, { once: true });
      }
    }

    try {
      let turnstileToken = "";
      if (this.getTurnstileToken) {
        try {
          turnstileToken = (await this.getTurnstileToken()) || "";
        } catch (_) {
          turnstileToken = "";
        }
      }

      const payload = {
        mode: "semantic_extract",
        text: text.slice(0, 1200),
        context: {
          stage: Number(options.context?.stage) || 1,
          question: String(options.context?.question || "").slice(0, 320),
          existingPropositions: Array.isArray(options.context?.existingPropositions)
            ? options.context.existingPropositions.slice(-6).map(p => ({
                id: String(p.id || ""),
                statement: String(p.statement || p.quote || "").slice(0, 200),
                atom: String(p.atom || "").slice(0, 84),
                scope: String(p.scope || "").slice(0, 84)
              }))
            : []
        },
        ...(turnstileToken ? { turnstileToken } : {})
      };

      const res = await this.fetchFn(this.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined
      });

      let data = null;
      try {
        data = await res.json();
      } catch (_) {
        data = null;
      }

      if (!res.ok || !data || data.ok !== true) {
        const code = data?.code || (res.status === 429 ? "rate_limited" : res.status === 503 ? "missing_api_key" : `http_${res.status}`);
        return fallbackToLocal(code, {
          detail: data?.error || "Gemini semantik servisi yanıt veremedi; yerel semantik yedek kullanıldı."
        });
      }

      // Pass Gemini output through the exact same validation & grounding pipeline on client too
      const validated = validateAndGroundSemanticOutput(
        {
          drafts: Array.isArray(data.rawDrafts) ? data.rawDrafts : (Array.isArray(data.drafts) ? data.drafts : [])
        },
        text,
        "gemini"
      );

      if (!validated.drafts || validated.drafts.length === 0) {
        return fallbackToLocal("gemini_validation_empty", {
          detail: "Gemini çıktısı doğrulama katmanından geçemedi; yerel semantik yedek kullanıldı."
        });
      }

      return {
        ok: true,
        provider: "gemini",
        sourceLabel: "Gemini Semantik Analiz",
        isFallback: false,
        fallbackReason: null,
        schemaVersion: SEMANTIC_SCHEMA_VERSION,
        drafts: validated.drafts,
        rejectedCount: validated.rejectedCount,
        rejectionReasons: validated.rejectionReasons,
        summary: validated.summary,
        summaryTr: summarizeSemanticDraftsTr(validated.drafts),
        telemetry: {
          latencyMs: data.telemetry?.latencyMs ?? (Date.now() - startedAt),
          tokenUsage: data.telemetry?.tokenUsage || null,
          model: data.model || null
        }
      };
    } catch (err) {
      if (options.signal?.aborted) {
        return {
          ok: false,
          aborted: true,
          provider: "none",
          sourceLabel: "",
          isFallback: false,
          fallbackReason: "aborted",
          schemaVersion: SEMANTIC_SCHEMA_VERSION,
          drafts: [],
          warnings: [],
          rejectedClaims: [],
          summaryTr: "",
          telemetry: { latencyMs: Date.now() - startedAt, tokenUsage: null, model: null }
        };
      }
      const isTimeout = err && (err.name === "AbortError" || String(err.message || "").includes("timeout"));
      return fallbackToLocal(isTimeout ? "timeout" : "network_error", {
        detail: isTimeout
          ? "Gemini semantik analizi zaman aşımına uğradı; yerel semantik yedek kullanıldı."
          : "Ağ bağlantısı kurulamadığı için yerel semantik yedek kullanıldı."
      });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      if (externalAbortHandler && options.signal) {
        options.signal.removeEventListener("abort", externalAbortHandler);
      }
    }
  }
}
