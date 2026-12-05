#!/usr/bin/env node
/**
 * Socratest Sprint 02.1 — Scientific Semantic Benchmark Runner
 *
 * Strictly separates 5 evaluation tracks:
 *   - A_local            : LocalSemanticProvider + shared validation-pipeline + SADE
 *   - B_gemini_raw       : Raw Gemini Structured Output ONLY (provider failures NEVER substituted with local fallback)
 *   - C_gemini_validated : Gemini + shared validation-pipeline + SADE (provider failures NEVER substituted with local fallback)
 *   - H_hybrid_fallback  : Gemini + transparent fallback to LocalSemanticProvider on provider failure (explicitly tracked)
 *   - D_gold_sade        : Gold semantic annotations + SADE (symbolic ceiling)
 *
 * Strictly separates the 81-case independent `eval` split from the 27-case `dev` split.
 * Computes gold-matched claim extraction precision/recall/F1, false attribution, modality accuracy,
 * negation scope accuracy, quantifier accuracy, formalization coverage, over-formalization, and abstention.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSession } from "../src/core/session.js";
import { canonicalQuantifierClass, computeSourceSpan, normalizeWhitespace, term } from "../src/core/model.js";
import { LocalSemanticProvider } from "../src/semantic/local-semantic-provider.js";
import { validateAndGroundSemanticOutput } from "../src/semantic/validation-pipeline.js";
import { runGeminiSemanticExtract } from "../functions/api/semantic-extract.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function round4(n) {
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
}

function tokenizeQuote(text) {
  return new Set(
    term(normalizeWhitespace(text || ""))
      .replace(/[^a-zçğıöşü0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
  );
}

function quoteSimilarity(a, b) {
  const na = term(normalizeWhitespace(a || ""));
  const nb = term(normalizeWhitespace(b || ""));
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    if (ratio >= 0.65) return ratio;
  }
  const ta = tokenizeQuote(na);
  const tb = tokenizeQuote(nb);
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const w of ta) if (tb.has(w)) inter += 1;
  const union = ta.size + tb.size - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Greedy 1-to-1 matching between predicted drafts and gold drafts based on quote similarity >= 0.6.
 */
export function matchClaimsToGold(predDrafts, goldDrafts) {
  const preds = Array.isArray(predDrafts) ? predDrafts : [];
  const golds = Array.isArray(goldDrafts) ? goldDrafts : [];
  const usedGold = new Set();
  const pairs = [];

  for (const p of preds) {
    let bestIdx = -1;
    let bestScore = 0;
    for (let gIdx = 0; gIdx < golds.length; gIdx++) {
      if (usedGold.has(gIdx)) continue;
      const sim = quoteSimilarity(p.quote || p.statement, golds[gIdx].quote || golds[gIdx].statement);
      if (sim >= 0.6 && sim > bestScore) {
        bestScore = sim;
        bestIdx = gIdx;
      }
    }
    if (bestIdx >= 0) {
      usedGold.add(bestIdx);
      pairs.push({ pred: p, gold: golds[bestIdx], similarity: bestScore });
    }
  }

  return {
    matched: pairs.length,
    predTotal: preds.length,
    goldTotal: golds.length,
    pairs
  };
}

function buildPropositionDiagnostic(rawDraft, validatedDraft, acceptedRecord) {
  const src = validatedDraft || rawDraft || {};
  return {
    rawDraft: rawDraft ? {
      quote: rawDraft.quote || "",
      kind: rawDraft.kind || "",
      quantifier: rawDraft.quantifier ?? "",
      semanticCategory: rawDraft.semanticCategory || "",
      speaker: rawDraft.speaker || "",
      epistemicStatus: rawDraft.epistemicStatus || "",
      speechAct: rawDraft.speechAct || "",
      atom: rawDraft.atom || "",
      negated: Boolean(rawDraft.negated),
      conditions: Array.isArray(rawDraft.conditions) ? rawDraft.conditions : [],
      scope: rawDraft.scope || ""
    } : null,
    validatedDraft: validatedDraft ? {
      quote: validatedDraft.quote || "",
      kind: validatedDraft.kind || "",
      quantifier: validatedDraft.quantifier || "",
      semanticCategory: validatedDraft.semanticCategory || "",
      speaker: validatedDraft.speaker || "",
      epistemicStatus: validatedDraft.epistemicStatus || "",
      speechAct: validatedDraft.speechAct || "",
      atom: validatedDraft.atom || "",
      negated: Boolean(validatedDraft.negated),
      conditions: Array.isArray(validatedDraft.conditions) ? validatedDraft.conditions : [],
      scope: validatedDraft.scope || "",
      formalizationStatus: validatedDraft.formalizationStatus || "",
      formalizationReason: validatedDraft.formalizationReason || "",
      triggeredGuards: Array.isArray(validatedDraft.triggeredGuards) ? validatedDraft.triggeredGuards : []
    } : null,
    acceptedRecord: acceptedRecord ? {
      id: acceptedRecord.id,
      kind: acceptedRecord.kind,
      atom: acceptedRecord.atom,
      negated: Boolean(acceptedRecord.negated),
      conditions: acceptedRecord.conditions || [],
      scope: acceptedRecord.scope,
      formalizationStatus: acceptedRecord.formalizationStatus || ""
    } : null,
    quantifier: src.quantifier || "",
    semanticCategory: src.semanticCategory || "",
    speaker: src.speaker || "",
    epistemicStatus: src.epistemicStatus || "",
    speechAct: src.speechAct || "",
    atom: src.atom || "",
    conditions: Array.isArray(src.conditions) ? src.conditions : [],
    scope: src.scope || "",
    formalizationStatus: src.formalizationStatus || "",
    formalizationReason: src.formalizationReason || "",
    triggeredGuards: Array.isArray(src.triggeredGuards) ? src.triggeredGuards : []
  };
}

function classifySadeGraph(graph) {
  const edges = graph.edges || [];
  if (edges.some(e => e.relation === "contradicts")) return "contradiction";
  if (edges.some(e => e.relation === "context_difference")) return "context_difference";
  if (edges.some(e => e.relation === "ambiguous_scope")) return "ambiguous_scope";
  const derived = (graph.nodes || []).filter(n => n.status === "derived");
  if (derived.length > 0) return "derived";
  return "clean";
}

/**
 * Core evaluation engine for any mode over a given list of cases.
 * `extractorFn(tc, turnIdx, turnText)` must return:
 *   { ok: boolean, drafts: Draft[], failed?: boolean, failureCode?: string, fallbackUsed?: boolean, latencyMs?: number }
 */
export function evaluateCases(modeName, cases, extractorFn) {
  const startedAll = Date.now();
  let evaluatedCases = 0;
  let providerFailedCases = 0;
  let providerFailedTurns = 0;
  let fallbackCases = 0;
  const failureCodes = {};

  let schemaValidCases = 0;
  let totalDrafts = 0;
  let groundedDrafts = 0;

  // Real gold-matched claim extraction counts
  let claimMatchedTotal = 0;
  let claimPredTotal = 0;
  let claimGoldTotal = 0;

  // Fine-grained semantic attribute accuracies (on gold-matched pairs)
  let modalityTotal = 0, modalityCorrect = 0;
  let negScopeTotal = 0, negScopeCorrect = 0;
  let quantifierTotal = 0, quantifierCorrect = 0;

  // Formalization boundary & coverage
  let goldFormalizableTotal = 0;
  let formalizedCoveredCount = 0;
  let goldUnformalizableTotal = 0;
  let overFormalizedCount = 0;
  let abstainedCount = 0;

  // Attribution safety & false attribution
  let attrGoldTotal = 0;
  let falseAttributionCount = 0;

  // SADE symbolic reasoning metrics
  let tp = 0, fp = 0, fn = 0, tn = 0;
  let ctxTotal = 0, ctxCorrect = 0;
  let derivTotal = 0, derivCorrect = 0;
  let totalLatencyMs = 0;

  const categoryStats = {};
  const failures = [];
  const caseDiagnostics = [];

  for (const tc of cases) {
    if (!categoryStats[tc.category]) {
      categoryStats[tc.category] = { total: 0, evaluated: 0, passed: 0, providerFailures: 0 };
    }
    categoryStats[tc.category].total += 1;

    const t0 = Date.now();
    const session = createSession();
    let caseProviderFailed = false;
    let caseFallbackUsed = false;
    let caseSchemaValid = true;
    const allDrafts = [];

    for (let turnIdx = 0; turnIdx < tc.turns.length; turnIdx++) {
      const turnText = tc.turns[turnIdx];
      const extracted = extractorFn(tc, turnIdx, turnText);
      if (extracted.fallbackUsed) caseFallbackUsed = true;
      if (extracted.failed) {
        caseProviderFailed = true;
        providerFailedTurns += 1;
        const code = extracted.failureCode || "provider_error";
        failureCodes[code] = (failureCodes[code] || 0) + 1;
        continue;
      }
      const drafts = Array.isArray(extracted.drafts) ? extracted.drafts : [];
      const rawTurnDrafts = Array.isArray(extracted.rawDrafts) ? extracted.rawDrafts : [];
      if (drafts.length === 0) caseSchemaValid = false;
      for (let dIdx = 0; dIdx < drafts.length; dIdx++) {
        const d = drafts[dIdx];
        totalDrafts += 1;
        const span = computeSourceSpan(normalizeWhitespace(turnText), d.quote || "");
        if (span) groundedDrafts += 1;
        allDrafts.push({ draft: d, rawDraft: rawTurnDrafts[dIdx] || null, source: turnText });
      }
    }

    if (caseFallbackUsed) fallbackCases += 1;

    // If provider failed and mode does NOT use fallback, DO NOT count as evaluated success!
    if (caseProviderFailed) {
      providerFailedCases += 1;
      categoryStats[tc.category].providerFailures += 1;
      failures.push({
        id: tc.id,
        category: tc.category,
        split: tc.split,
        reason: "provider_failure"
      });
      continue;
    }

    evaluatedCases += 1;
    categoryStats[tc.category].evaluated += 1;
    if (caseSchemaValid) schemaValidCases += 1;

    // Gold-matched claim extraction precision & recall
    const predOnly = allDrafts.map(x => x.draft);
    const goldOnly = Array.isArray(tc.goldDrafts) ? tc.goldDrafts : [];
    const matchRes = matchClaimsToGold(predOnly, goldOnly);
    claimMatchedTotal += matchRes.matched;
    claimPredTotal += matchRes.predTotal;
    claimGoldTotal += matchRes.goldTotal;

    for (const { pred, gold } of matchRes.pairs) {
      modalityTotal += 1;
      if (pred.modality === gold.modality) modalityCorrect += 1;

      negScopeTotal += 1;
      if (pred.negationScope === gold.negationScope) negScopeCorrect += 1;

      quantifierTotal += 1;
      if (canonicalQuantifierClass(pred.quantifier) === canonicalQuantifierClass(gold.quantifier)) quantifierCorrect += 1;
    }

    // Formalization coverage, over-formalization, abstention
    const hasAnyFormal = predOnly.some(d => d.kind === "literal" || d.kind === "rule");
    if (tc.expectedFormalized) {
      goldFormalizableTotal += 1;
      if (hasAnyFormal) formalizedCoveredCount += 1;
    } else {
      goldUnformalizableTotal += 1;
      if (hasAnyFormal) overFormalizedCount += 1;
      else abstainedCount += 1;
    }

    // False attribution check (other-speaker gold wrongly attributed to user or formalized)
    if (tc.expectedAttribution) {
      attrGoldTotal += 1;
      const hasFalseAttr = predOnly.some(d => d.speaker === "user" || d.kind !== "unformalized");
      if (hasFalseAttr) falseAttributionCount += 1;
    }

    // Run SADE deterministic reasoning
    let acceptOk = true;
    let acceptedRecords = [];
    try {
      const items = allDrafts.map(x => ({
        draft: x.draft,
        source: x.source,
        origin: modeName.startsWith("B_") || modeName.startsWith("C_") ? "gemini" : "local"
      }));
      if (items.length > 0) {
        acceptedRecords = session.acceptMany(items);
      }
    } catch (_) {
      acceptOk = false;
    }

    const graph = session.graph();
    const actualOutcome = acceptOk ? classifySadeGraph(graph) : "error";
    caseDiagnostics.push({
      id: tc.id,
      category: tc.category,
      split: tc.split,
      expectedOutcome: tc.expectedOutcome,
      actualOutcome,
      expectedFormalized: tc.expectedFormalized,
      hasAnyFormal,
      propositions: allDrafts.map((item, idx) =>
        buildPropositionDiagnostic(item.rawDraft, item.draft, acceptedRecords[idx] || null)
      )
    });
    totalLatencyMs += (Date.now() - t0);

    const expContra = tc.expectedOutcome === "contradiction";
    const actContra = actualOutcome === "contradiction";
    if (expContra && actContra) tp += 1;
    else if (!expContra && actContra) fp += 1;
    else if (expContra && !actContra) fn += 1;
    else tn += 1;

    if (tc.expectedOutcome === "context_difference") {
      ctxTotal += 1;
      if (actualOutcome === "context_difference") ctxCorrect += 1;
    }
    if (tc.expectedOutcome === "derived") {
      derivTotal += 1;
      if (actualOutcome === "derived") derivCorrect += 1;
    }

    const outcomeMatch = actualOutcome === tc.expectedOutcome;
    const formalBoundaryOk = tc.expectedFormalized ? hasAnyFormal : !hasAnyFormal;
    const passed = outcomeMatch && formalBoundaryOk && matchRes.matched >= Math.min(goldOnly.length, tc.expectedMinClaims || 1);
    if (passed) {
      categoryStats[tc.category].passed += 1;
    } else {
      failures.push({
        id: tc.id,
        category: tc.category,
        split: tc.split,
        expectedOutcome: tc.expectedOutcome,
        actualOutcome,
        expectedFormalized: tc.expectedFormalized,
        hasAnyFormal,
        matchedGoldClaims: matchRes.matched,
        goldClaims: goldOnly.length
      });
    }
  }

  const claimPrecision = claimPredTotal > 0 ? claimMatchedTotal / claimPredTotal : 0;
  const claimRecall = claimGoldTotal > 0 ? claimMatchedTotal / claimGoldTotal : 0;
  const claimF1 = claimPrecision + claimRecall > 0 ? (2 * claimPrecision * claimRecall) / (claimPrecision + claimRecall) : 0;

  const hasPositiveContraPreds = (tp + fp) > 0;
  const precision = hasPositiveContraPreds ? tp / (tp + fp) : null;
  const contradictionPrecisionStatus = hasPositiveContraPreds ? "defined" : "undefined_no_positive_predictions";
  const hasGoldContra = (tp + fn) > 0;
  const recall = hasGoldContra ? tp / (tp + fn) : null;
  const f1 = (precision !== null && recall !== null && (precision + recall) > 0)
    ? (2 * precision * recall) / (precision + recall)
    : (hasGoldContra ? 0 : null);
  function metricEntry(numerator, denominator) {
    if (!denominator || denominator <= 0) {
      return { numerator: 0, denominator: 0, value: null, status: "not_evaluated" };
    }
    return { numerator, denominator, value: round4(numerator / denominator), status: "evaluated" };
  }

  const falseContradictionRate = fp + tn > 0 ? round4(fp / (fp + tn)) : null;
  const formalizationCoverageVal = goldFormalizableTotal > 0 ? round4(formalizedCoveredCount / goldFormalizableTotal) : null;
  const overFormalizationRateVal = goldUnformalizableTotal > 0 ? round4(overFormalizedCount / goldUnformalizableTotal) : null;
  const abstentionRateVal = goldUnformalizableTotal > 0 ? round4(abstainedCount / goldUnformalizableTotal) : null;
  const isTrivialAbstention = goldFormalizableTotal > 0 && formalizedCoveredCount === 0;

  const categoryBreakdown = {};
  for (const [cat, st] of Object.entries(categoryStats)) {
    categoryBreakdown[cat] = {
      passed: st.passed,
      evaluated: st.evaluated,
      total: st.total,
      providerFailures: st.providerFailures,
      passRate: st.total > 0 ? round4(st.passed / st.total) : 0
    };
  }

  const passedCases = evaluatedCases - failures.filter(f => f.reason !== "provider_failure").length;
  const semanticFailedCases = failures.filter(f => f.reason !== "provider_failure").length;
  const endToEndPassRate = cases.length > 0 ? round4(passedCases / cases.length) : null;
  const conditionalSemanticAccuracy = evaluatedCases > 0 ? round4(passedCases / evaluatedCases) : null;

  return {
    mode: modeName,
    status: "completed",
    totalCases: cases.length,
    evaluatedCases,
    passedCases,
    failedCases: cases.length - passedCases,
    semanticFailedCases,
    endToEndPassRate,
    conditionalSemanticAccuracy,
    providerFailure: {
      failedCases: providerFailedCases,
      failedTurns: providerFailedTurns,
      failureRate: cases.length > 0 ? round4(providerFailedCases / cases.length) : null,
      failureCodes
    },
    hybridFallback: {
      fallbackCases,
      fallbackRate: cases.length > 0 ? round4(fallbackCases / cases.length) : null
    },
    metrics: {
      schemaValidRate: evaluatedCases > 0 ? round4(schemaValidCases / evaluatedCases) : null,
      groundingRate: totalDrafts > 0 ? round4(groundedDrafts / totalDrafts) : null,
      claimPrecision: claimPredTotal > 0 ? round4(claimPrecision) : null,
      claimRecall: claimGoldTotal > 0 ? round4(claimRecall) : null,
      claimF1: (claimPredTotal > 0 || claimGoldTotal > 0) ? round4(claimF1) : null,
      modalityAccuracy: modalityTotal > 0 ? round4(modalityCorrect / modalityTotal) : null,
      negationScopeAccuracy: negScopeTotal > 0 ? round4(negScopeCorrect / negScopeTotal) : null,
      quantifierAccuracy: quantifierTotal > 0 ? round4(quantifierCorrect / quantifierTotal) : null,
      formalizationCoverage: formalizationCoverageVal,
      overFormalizationRate: overFormalizationRateVal,
      unsupportedFormalizationCount: overFormalizedCount,
      abstentionRate: abstentionRateVal,
      falseAttributionCount,
      falseAttributionRate: attrGoldTotal > 0 ? round4(falseAttributionCount / attrGoldTotal) : null,
      attributionSafetyRate: attrGoldTotal > 0 ? round4((attrGoldTotal - falseAttributionCount) / attrGoldTotal) : null,
      contradictionPrecision: precision === null ? null : round4(precision),
      contradictionPrecisionStatus,
      contradictionRecall: recall === null ? null : round4(recall),
      contradictionF1: f1 === null ? null : round4(f1),
      falseContradictionRate,
      formalizationSafetySummary: {
        formalizationCoverage: formalizationCoverageVal,
        falseContradictionRate,
        overFormalizationRate: overFormalizationRateVal,
        unsupportedFormalizationCount: overFormalizedCount,
        abstentionRate: abstentionRateVal,
        isTrivialAbstention,
        passesSafetyAndCoverage: overFormalizedCount === 0 && fp === 0 && falseAttributionCount === 0 && !isTrivialAbstention
      },
      contextSeparationAccuracy: ctxTotal > 0 ? round4(ctxCorrect / ctxTotal) : null,
      derivationAccuracy: derivTotal > 0 ? round4(derivCorrect / derivTotal) : null,
      metricRatios: {
        endToEndPass: metricEntry(passedCases, cases.length),
        conditionalSemanticPass: metricEntry(passedCases, evaluatedCases),
        formalizationCoverage: metricEntry(formalizedCoveredCount, goldFormalizableTotal),
        overFormalization: metricEntry(overFormalizedCount, goldUnformalizableTotal),
        abstention: metricEntry(abstainedCount, goldUnformalizableTotal),
        attributionSafety: metricEntry(attrGoldTotal - falseAttributionCount, attrGoldTotal),
        contextSeparation: metricEntry(ctxCorrect, ctxTotal),
        derivation: metricEntry(derivCorrect, derivTotal),
        contradictionPrecision: metricEntry(tp, tp + fp),
        contradictionRecall: metricEntry(tp, tp + fn),
        falseContradiction: metricEntry(fp, fp + tn)
      },
      avgLatencyMs: evaluatedCases > 0 ? round4(totalLatencyMs / evaluatedCases) : null,
      totalDurationMs: Date.now() - startedAll,
      confusionMatrix: { tp, fp, fn, tn },
      categoryBreakdown
    },
    failures: failures.slice(0, 25),
    caseDiagnostics: caseDiagnostics.slice(0, 30)
  };
}

/**
 * Runs all 5 benchmark tracks (A_local, B_gemini_raw, C_gemini_validated, H_hybrid_fallback, D_gold_sade)
 * over a given split using an optional live/mocked Gemini extraction cache.
 * Guarantees provider failures are NEVER counted as Gemini successes.
 */
export function evaluateSplitWithCache(cases, liveTurnCache = null, liveMeta = null) {
  const A_local = evaluateCases("A_local", cases, (_tc, _idx, turnText) => {
    const res = LocalSemanticProvider.extract(turnText);
    return { ok: true, drafts: res.drafts, failed: false, fallbackUsed: false };
  });

  const D_gold_sade = evaluateCases("D_gold_sade", cases, (tc, turnIdx, turnText) => {
    const goldItems = tc.turns.length === 1 ? tc.goldDrafts : [tc.goldDrafts[turnIdx] || tc.goldDrafts[0]];
    const res = validateAndGroundSemanticOutput({ drafts: goldItems }, turnText, "local");
    return { ok: true, drafts: res.drafts, failed: false, fallbackUsed: false };
  });

  if (!liveTurnCache) {
    const skipped = (mode) => ({
      mode,
      status: "skipped_offline",
      reason: liveMeta?.reason || "Çevrimdışı çalışma veya GEMINI_API_KEY eksik; canlı Gemini değerlendirmesi çalıştırılmadı."
    });
    return {
      A_local,
      B_gemini_raw: skipped("B_gemini_raw"),
      C_gemini_validated: skipped("C_gemini_validated"),
      H_hybrid_fallback: skipped("H_hybrid_fallback"),
      D_gold_sade
    };
  }

  // B_gemini_raw: ONLY raw Gemini drafts; provider failures counted in providerFailure, NEVER fallback!
  const B_gemini_raw = evaluateCases("B_gemini_raw", cases, (tc, turnIdx) => {
    const entry = liveTurnCache.get(tc.id)?.[turnIdx];
    if (!entry || !entry.ok) {
      return { ok: false, drafts: [], failed: true, failureCode: entry?.failureCode || "unavailable", fallbackUsed: false };
    }
    return { ok: true, drafts: entry.rawDrafts || [], failed: false, fallbackUsed: false };
  });

  // C_gemini_validated: ONLY validated Gemini drafts + SADE; provider failures NEVER fallback!
  const C_gemini_validated = evaluateCases("C_gemini_validated", cases, (tc, turnIdx) => {
    const entry = liveTurnCache.get(tc.id)?.[turnIdx];
    if (!entry || !entry.ok) {
      return { ok: false, drafts: [], failed: true, failureCode: entry?.failureCode || "unavailable", fallbackUsed: false };
    }
    return { ok: true, drafts: entry.validatedDrafts || [], rawDrafts: entry.rawDrafts || [], failed: false, fallbackUsed: false };
  });

  // H_hybrid_fallback: Gemini when ok, transparent LocalSemanticProvider fallback ONLY when Gemini failed
  const H_hybrid_fallback = evaluateCases("H_hybrid_fallback", cases, (tc, turnIdx, turnText) => {
    const entry = liveTurnCache.get(tc.id)?.[turnIdx];
    if (entry && entry.ok && Array.isArray(entry.validatedDrafts) && entry.validatedDrafts.length > 0) {
      return { ok: true, drafts: entry.validatedDrafts, failed: false, fallbackUsed: false };
    }
    const localRes = LocalSemanticProvider.extract(turnText);
    return { ok: true, drafts: localRes.drafts, failed: false, fallbackUsed: true };
  });

  if (liveMeta?.telemetry) {
    B_gemini_raw.telemetry = liveMeta.telemetry;
    C_gemini_validated.telemetry = liveMeta.telemetry;
    H_hybrid_fallback.telemetry = liveMeta.telemetry;
  }

  return { A_local, B_gemini_raw, C_gemini_validated, H_hybrid_fallback, D_gold_sade };
}

/**
 * Sprint 03.1 Resilient Live Gemini Extraction Loop:
 * - Configurable request pacing (`paceMs`)
 * - Bounded exponential backoff with jitter + `Retry-After` compliance
 * - Real HTTP attempt accounting against `apiBudget`
 * - Consecutive rate-limit circuit breaker (`maxConsecutiveRateLimits`)
 * - Checkpoint & resume + `--rerun-failed` support
 */
export async function runLiveExtractionLoop(cases, {
  apiKey,
  model = "gemini-3.5-flash-lite",
  apiBudget = 30,
  paceMs = 1200,
  maxRetries = 2,
  maxWaitMs = 15000,
  backoffBaseMs = 1500,
  jitterRatio = 0.25,
  maxConsecutiveRateLimits = 3,
  checkpointPath = null,
  rerunFailed = false,
  fetchFn = fetch,
  waitFn = (ms) => new Promise(r => setTimeout(r, ms)),
  randomFn = Math.random
} = {}) {
  const liveCache = new Map();
  if (checkpointPath && fs.existsSync(checkpointPath)) {
    try {
      const loaded = JSON.parse(fs.readFileSync(checkpointPath, "utf8"));
      if (loaded && loaded.cases && typeof loaded.cases === "object") {
        for (const [cid, entries] of Object.entries(loaded.cases)) {
          if (Array.isArray(entries)) liveCache.set(cid, entries);
        }
      }
    } catch {
      // Ignore corrupt checkpoint and start clean
    }
  }

  let logicalCalls = 0;
  let httpAttempts = 0;
  let totalTokens = 0;
  let totalLatencyMs = 0;
  let budgetExceededTurns = 0;
  let circuitBreakerTripped = false;
  let circuitBreakerSkippedTurns = 0;
  let consecutiveRateLimits = 0;
  let resumedCases = 0;
  let rerunCases = 0;

  function saveCheckpoint() {
    if (!checkpointPath) return;
    fs.mkdirSync(path.dirname(checkpointPath), { recursive: true });
    const serialized = {
      version: "3.1.0",
      updatedAt: new Date().toISOString(),
      model,
      cases: Object.fromEntries(liveCache.entries())
    };
    fs.writeFileSync(checkpointPath, JSON.stringify(serialized, null, 2) + "\n", "utf8");
  }

  let hasMadeRequest = false;

  for (const tc of cases) {
    const existing = liveCache.get(tc.id);
    if (existing && Array.isArray(existing) && existing.length === tc.turns.length) {
      const hasFailure = existing.some(e => !e || !e.ok);
      if (!rerunFailed || !hasFailure) {
        resumedCases += 1;
        continue;
      }
      rerunCases += 1;
    }

    const turnEntries = [];
    for (const turnText of tc.turns) {
      if (circuitBreakerTripped) {
        circuitBreakerSkippedTurns += 1;
        turnEntries.push({ ok: false, failureCode: "circuit_breaker_rate_limited" });
        continue;
      }
      if (httpAttempts >= apiBudget) {
        budgetExceededTurns += 1;
        turnEntries.push({ ok: false, failureCode: "budget_exceeded" });
        continue;
      }

      if (hasMadeRequest && paceMs > 0) {
        await waitFn(paceMs);
      }
      hasMadeRequest = true;

      const remainingBudget = Math.max(1, apiBudget - httpAttempts);
      const allowedAttempts = Math.min(maxRetries + 1, remainingBudget);
      logicalCalls += 1;

      const res = await runGeminiSemanticExtract({
        apiKey,
        model,
        text: turnText,
        fetchFn,
        waitFn,
        maxAttempts: allowedAttempts,
        maxWaitMs,
        backoffBaseMs,
        jitterRatio,
        randomFn
      });

      const usedAttempts = Math.max(1, Number(res.diagnostics?.attempts) || 1);
      httpAttempts += usedAttempts;
      totalLatencyMs += res.telemetry?.latencyMs || res.latencyMs || 0;
      totalTokens += res.telemetry?.tokenUsage?.totalTokens || 0;

      if (res.ok) {
        consecutiveRateLimits = 0;
        turnEntries.push({
          ok: true,
          rawDrafts: res.rawDrafts || [],
          validatedDrafts: res.drafts || [],
          attempts: usedAttempts
        });
      } else {
        const code = res.failure?.code || "gemini_error";
        if (code === "gemini_rate_limited" || code === "gemini_quota_exhausted") {
          consecutiveRateLimits += 1;
          if (consecutiveRateLimits >= maxConsecutiveRateLimits) {
            circuitBreakerTripped = true;
          }
        } else {
          consecutiveRateLimits = 0;
        }
        turnEntries.push({
          ok: false,
          failureCode: code,
          attempts: usedAttempts
        });
      }
    }

    liveCache.set(tc.id, turnEntries);
    saveCheckpoint();
  }

  return {
    liveCache,
    telemetry: {
      model,
      logicalCalls,
      httpAttempts,
      apiCalls: httpAttempts,
      apiBudget,
      budgetExceededTurns,
      circuitBreakerTripped,
      circuitBreakerSkippedTurns,
      maxConsecutiveRateLimits,
      paceMs,
      maxRetries,
      resumedCases,
      rerunCases,
      totalTokens,
      totalLatencyMs,
      avgApiLatencyMs: logicalCalls > 0 ? round4(totalLatencyMs / logicalCalls) : null
    }
  };
}

// CLI execution
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const isLive = args.includes("--live");
  const isSmoke = args.includes("--smoke");
  const isGeneralization = args.includes("--generalization");
  const outIdx = args.indexOf("--out");
  const outPath = outIdx >= 0 && args[outIdx + 1]
    ? path.resolve(repoRoot, args[outIdx + 1])
    : path.resolve(repoRoot, isGeneralization ? "evaluation/semantic-generalization-report.json" : "evaluation/semantic-report.json");
  const budgetIdx = args.indexOf("--budget");
  const apiBudget = budgetIdx >= 0 && Number.isFinite(Number(args[budgetIdx + 1]))
    ? Math.max(1, Number(args[budgetIdx + 1]))
    : (isSmoke ? 12 : (isGeneralization ? 25 : 140));

  const datasetPath = path.resolve(
    repoRoot,
    isGeneralization ? "datasets/tr-semantic-generalization-v1.json" : "datasets/tr-semantic-v1.json"
  );
  const dataset = JSON.parse(fs.readFileSync(datasetPath, "utf8"));
  const devCases = dataset.cases.filter(c => c.split === "dev");
  const evalCases = dataset.cases.filter(c => c.split === "eval");

  // Representative 6-case smoke subset from eval split
  const smokeIds = new Set(["DC-03", "CTX-03", "DEO-03", "QNT-03", "ATTR-03", "HRN-03"]);
  const evalTargetCases = isSmoke ? evalCases.filter(c => smokeIds.has(c.id)) : evalCases;

  let liveCacheEval = null;
  let liveMeta = {
    reason: isLive
      ? "GEMINI_API_KEY ortam değişkeni tanımlı değil; canlı Gemini değerlendirmesi çalıştırılmadı."
      : "--live bayrağı verilmedi (çevrimdışı çalışma); canlı Gemini değerlendirmesi çalıştırılmadı."
  };

  const getNumArg = (flag, fallback) => {
    const i = args.indexOf(flag);
    return i >= 0 && Number.isFinite(Number(args[i + 1])) ? Math.max(0, Number(args[i + 1])) : fallback;
  };
  const paceMs = getNumArg("--pace-ms", 1200);
  const maxRetries = getNumArg("--max-retries", 2);
  const maxConsecutiveRateLimits = Math.max(1, getNumArg("--max-consecutive-rl", 3));
  const ckIdx = args.indexOf("--checkpoint");
  const checkpointPath = ckIdx >= 0 && args[ckIdx + 1] ? path.resolve(repoRoot, args[ckIdx + 1]) : null;
  const rerunFailed = args.includes("--rerun-failed");

  if (isLive && process.env.GEMINI_API_KEY) {
    const apiKey = process.env.GEMINI_API_KEY;
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const liveRun = await runLiveExtractionLoop(evalTargetCases, {
      apiKey,
      model,
      apiBudget,
      paceMs,
      maxRetries,
      maxConsecutiveRateLimits,
      checkpointPath,
      rerunFailed
    });
    liveCacheEval = liveRun.liveCache;
    liveMeta = { telemetry: liveRun.telemetry };
  }

  // Strictly separate independent 81-case eval split from 27-case dev split
  const evalResults = evaluateSplitWithCache(evalTargetCases, liveCacheEval, liveMeta);
  const devResults = (isSmoke || isGeneralization || devCases.length === 0) ? null : evaluateSplitWithCache(devCases, null, { reason: "dev split çevrimdışı referans olarak ayrı tutulur." });

  const report = {
    reportSchemaVersion: 3,
    generatedAt: new Date().toISOString(),
    dataset: dataset.dataset,
    datasetVersion: dataset.version,
    datasetSource: dataset.source,
    mode: isGeneralization ? "generalization_eval" : (isSmoke ? "smoke_eval" : "independent_eval_and_dev_separated"),
    // Primary headline results strictly from independent eval split (81 cases, zero dev leakage)
    modes: evalResults,
    splits: {
      eval: {
        caseCount: evalTargetCases.length,
        results: evalResults
      },
      ...(devResults ? {
        dev: {
          caseCount: devCases.length,
          results: devResults
        }
      } : {})
    }
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");

  const aE = evalResults.A_local;
  const dE = evalResults.D_gold_sade;
  const cE = evalResults.C_gemini_validated;
  console.log(
    `${dataset.dataset} [eval=${evalTargetCases.length}${devResults ? `, dev=${devCases.length}` : ""}] | ` +
    `A(Local+SADE): ${aE.passedCases}/${aE.totalCases} (ClaimF1=${aE.metrics.claimF1}, ContraF1=${aE.metrics.contradictionF1}, FP=${aE.metrics.confusionMatrix.fp}, FalseAttr=${aE.metrics.falseAttributionRate}, OverForm=${aE.metrics.overFormalizationRate}) | ` +
    `D(Gold+SADE): ${dE.passedCases}/${dE.totalCases} (ClaimF1=${dE.metrics.claimF1}, ContraF1=${dE.metrics.contradictionF1}, FP=${dE.metrics.confusionMatrix.fp}) | ` +
    `C(Gemini Validated): ${cE.status === "completed" ? `${cE.passedCases}/${cE.totalCases} (ProvFail=${cE.providerFailure.failedCases})` : cE.status}`
  );
}
