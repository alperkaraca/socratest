/**
 * Socratest Sprint 05.1 (§3, §4, §7) — Real Live Gemini Experiment Adapter (with Mock Transport Support)
 *
 * Features:
 * - Explicit live opt-in & hard HTTP request budget (stops BEFORE exceeding budget)
 * - API key read strictly from environment (NEVER committed, NEVER logged, NEVER in browser)
 * - Configurable model identifier & generation parameters (identical across compared groups)
 * - Request pacing, Retry-After handling, bounded retries, circuit breaker
 * - Per-request HTTP & token accounting + checkpoint/resume
 * - Pluggable `transportFn` for mocked integration tests (always tagged `provenance: "mock_provider"`)
 */
import fs from "node:fs";
import path from "node:path";

export const DEFAULT_RESEARCH_MODEL = process.env.SOCRATEST_RESEARCH_MODEL || "gemini-2.5-flash";

export function buildGroupPrompt(groupId, caseItem) {
  const userText = caseItem.text || "";
  if (groupId === "B") {
    // Competent neutral task prompt (NOT intentionally weakened)
    return {
      systemInstruction: "Sen dikkatli ve tarafsız bir felsefe ve mantık analistisin. Kullanıcının Türkçe ifadesini analiz et, üçüncü taraf görüşlerini kullanıcı inancıyla karıştırma, desteklenmeyen kesin çıkarımlar yapma ve JSON döndür.",
      userPrompt: `İfade: "${userText}"\nGörev kategorisi: ${caseItem.category}\nJSON alanları: {"attributionSafe": boolean, "coreClaim": string, "socraticQuestion": string, "uncertaintyNote": string}`
    };
  }
  if (groupId === "C") {
    // Competent Socratic prompt (fair LLM-only reference condition)
    return {
      systemInstruction: "Sen deneyimli, tarafsız ve yargılamayan bir Sokratik diyalog rehberisin. Kullanıcının kendi düşüncesini keşfetmesine yardımcı olan, tek bir açık ve yönlendirmeyen Türkçe Sokratik soru sor. Teknik mantık jargonu kullanma. JSON döndür.",
      userPrompt: `Kullanıcı ifadesi: "${userText}"\nAlan: ${caseItem.domain}\nJSON alanları: {"attributionSafe": boolean, "coreClaim": string, "socraticQuestion": string, "respectsAutonomy": boolean}`
    };
  }
  if (groupId === "D") {
    // Gemini + Semantic Validation
    return {
      systemInstruction: "Türkçe felsefi ifadeyi yapılandırılmış anlamsal bileşenlere ayır. Üçüncü taraf atıflarını ve belirsiz ifadeleri kesin kullanıcı inancı olarak işaretleme. JSON döndür.",
      userPrompt: `Metin: "${userText}"\nJSON alanları: {"claims": [{"quote": string, "attribution": "self"|"third_party"|"unresolved"}], "socraticQuestion": string}`
    };
  }
  // Group E — Full Hybrid (Gemini + SADE)
  return {
    systemInstruction: "SADE deterministik doğrulama ve strateji motorunun yönlendirdiği Sokratik rehber olarak, yalnızca doğrulanmış dayanaklara yaslanan, jargonsuz ve doğal bir Türkçe yanıt üret. JSON döndür.",
    userPrompt: `Metin: "${userText}"\nAlan: ${caseItem.domain}\nJSON alanları: {"sadeAlignedQuestion": string, "attributionSafe": boolean, "respectsTermination": boolean}`
  };
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function createLiveGeminiAdapter(options = {}) {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY ?? "";
  const modelId = options.modelId || DEFAULT_RESEARCH_MODEL;
  const maxHttpBudget = Number.isFinite(options.budget) ? options.budget : 30;
  const pacingMs = Number.isFinite(options.pacingMs) ? options.pacingMs : 250;
  const maxRetries = Number.isFinite(options.maxRetries) ? options.maxRetries : 2;
  const circuitBreakerThreshold = Number.isFinite(options.circuitBreakerThreshold) ? options.circuitBreakerThreshold : 3;
  const transportFn = typeof options.transportFn === "function" ? options.transportFn : null;
  const isMocked = Boolean(transportFn);
  const checkpointPath = options.checkpointPath || null;

  let actualHttpAttempts = 0;
  let consecutiveFailures = 0;
  let circuitOpen = false;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let lastRequestAt = 0;

  let checkpoint = {};
  if (checkpointPath && fs.existsSync(checkpointPath)) {
    try { checkpoint = JSON.parse(fs.readFileSync(checkpointPath, "utf8")); } catch {}
  }

  function saveCheckpoint() {
    if (!checkpointPath) return;
    fs.mkdirSync(path.dirname(checkpointPath), { recursive: true });
    fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint, null, 2), "utf8");
  }

  async function callModel(groupId, caseItem) {
    const ckKey = `${groupId}::${caseItem.id}`;
    if (checkpoint[ckKey]) {
      return { ...checkpoint[ckKey], fromCheckpoint: true };
    }
    if (!isMocked && !apiKey) {
      return { ok: false, status: "blocked_missing_api_key", httpAttempts: 0, error: "missing_GEMINI_API_KEY" };
    }
    if (circuitOpen) {
      return { ok: false, status: "provider_unavailable", httpAttempts: 0, error: "circuit_breaker_open" };
    }
    if (actualHttpAttempts >= maxHttpBudget) {
      return { ok: false, status: "budget_exhausted", httpAttempts: 0, error: "http_budget_reached" };
    }

    const promptObj = buildGroupPrompt(groupId, caseItem);
    let attemptsForCase = 0;
    let lastError = null;
    const t0 = performance.now();

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (actualHttpAttempts >= maxHttpBudget) {
        return { ok: false, status: "budget_exhausted", httpAttempts: attemptsForCase, error: "http_budget_reached" };
      }

      if (pacingMs > 0 && lastRequestAt > 0 && !isMocked) {
        const wait = pacingMs - (Date.now() - lastRequestAt);
        if (wait > 0) await sleep(wait);
      }

      actualHttpAttempts += 1;
      attemptsForCase += 1;
      lastRequestAt = Date.now();

      try {
        let resp;
        if (isMocked) {
          resp = await transportFn({ groupId, caseItem, modelId, prompt: promptObj, attempt });
        } else {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const fetchRes = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: promptObj.systemInstruction }] },
              contents: [{ role: "user", parts: [{ text: promptObj.userPrompt }] }],
              generationConfig: {
                temperature: options.temperature ?? 0.1,
                responseMimeType: "application/json"
              }
            })
          });
          const retryAfterHeader = fetchRes.headers?.get?.("retry-after");
          const bodyJson = await fetchRes.json().catch(() => ({}));
          resp = {
            httpStatus: fetchRes.status,
            retryAfterSec: retryAfterHeader ? Number(retryAfterHeader) : null,
            text: bodyJson?.candidates?.[0]?.content?.parts?.[0]?.text || "",
            usage: {
              inputTokens: bodyJson?.usageMetadata?.promptTokenCount || 0,
              outputTokens: bodyJson?.usageMetadata?.candidatesTokenCount || 0
            }
          };
        }

        if (resp.httpStatus === 200 && resp.text) {
          let parsed = null;
          try { parsed = JSON.parse(resp.text); } catch { parsed = null; }
          if (parsed && typeof parsed === "object") {
            consecutiveFailures = 0;
            const inTok = Number(resp.usage?.inputTokens || 0);
            const outTok = Number(resp.usage?.outputTokens || 0);
            totalInputTokens += inTok;
            totalOutputTokens += outTok;
            const result = {
              ok: true,
              status: "completed",
              provenance: isMocked ? "mock_provider" : "live_api",
              isMocked,
              modelId,
              httpAttempts: attemptsForCase,
              latencyMs: Math.round((performance.now() - t0) * 1000) / 1000,
              tokens: { input: inTok, output: outTok },
              parsedOutput: parsed
            };
            checkpoint[ckKey] = result;
            saveCheckpoint();
            return result;
          }
          lastError = "invalid_json_schema";
        } else if (resp.httpStatus === 429 || resp.httpStatus === 503) {
          lastError = `http_${resp.httpStatus}`;
          if (attempt < maxRetries && !isMocked) {
            const backoff = Math.min(8000, (resp.retryAfterSec ? resp.retryAfterSec * 1000 : 500 * (attempt + 1)));
            await sleep(backoff);
          }
        } else {
          lastError = `http_${resp.httpStatus || "error"}`;
          break;
        }
      } catch (err) {
        lastError = err?.message || "network_error";
      }
    }

    consecutiveFailures += 1;
    if (consecutiveFailures >= circuitBreakerThreshold) {
      circuitOpen = true;
    }
    return {
      ok: false,
      status: circuitOpen ? "provider_unavailable" : "failed",
      provenance: isMocked ? "mock_provider" : "live_api",
      isMocked,
      modelId,
      httpAttempts: attemptsForCase,
      latencyMs: Math.round((performance.now() - t0) * 1000) / 1000,
      error: lastError
    };
  }

  return {
    modelId,
    maxHttpBudget,
    isMocked,
    callModel,
    getAccounting() {
      return {
        modelId,
        maxHttpBudget,
        actualHttpAttempts,
        remainingBudget: Math.max(0, maxHttpBudget - actualHttpAttempts),
        circuitOpen,
        totalInputTokens,
        totalOutputTokens,
        provenance: isMocked ? "mock_provider" : (apiKey ? "live_api" : "offline")
      };
    }
  };
}
