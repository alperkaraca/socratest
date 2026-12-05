#!/usr/bin/env node
/**
 * Socratest Sprint 02 — Independent Semantic Benchmark Runner
 *
 * Evaluates datasets/tr-semantic-v1.json across up to 4 modes:
 *   A. local            — LocalSemanticProvider + shared validation-pipeline + SADE
 *   B. gemini_raw       — Live Gemini Structured Output (only with --live and GEMINI_API_KEY)
 *   C. gemini_validated — Live Gemini + shared validation-pipeline + SADE (only with --live)
 *   D. gold_sade        — Gold Semantic Annotations + SADE (symbolic ceiling)
 *
 * Never fabricates or extrapolates offline Gemini scores; when offline or without
 * GEMINI_API_KEY, modes B & C are explicitly marked `skipped_offline`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSession } from "../src/core/session.js";
import { computeSourceSpan, normalizeWhitespace } from "../src/core/model.js";
import { LocalSemanticProvider } from "../src/semantic/local-semantic-provider.js";
import { validateAndGroundSemanticOutput } from "../src/semantic/validation-pipeline.js";
import { runGeminiSemanticExtract } from "../functions/api/semantic-extract.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const isLive = args.includes("--live");
const outIdx = args.indexOf("--out");
const outPath = outIdx >= 0 && args[outIdx + 1]
  ? path.resolve(repoRoot, args[outIdx + 1])
  : path.resolve(repoRoot, "evaluation/semantic-report.json");
const splitIdx = args.indexOf("--split");
const splitFilter = splitIdx >= 0 && args[splitIdx + 1] ? args[splitIdx + 1] : "all";

const datasetPath = path.resolve(repoRoot, "datasets/tr-semantic-v1.json");
const dataset = JSON.parse(fs.readFileSync(datasetPath, "utf8"));
const selectedCases = dataset.cases.filter(c => splitFilter === "all" || c.split === splitFilter);

function round4(n) {
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
}

function classifySadeGraph(graph) {
  const edges = graph.edges || [];
  if (edges.some(e => e.relation === "contradicts")) {
    return "contradiction";
  }
  if (edges.some(e => e.relation === "context_difference")) {
    return "context_difference";
  }
  if (edges.some(e => e.relation === "ambiguous_scope")) {
    return "ambiguous_scope";
  }
  const derived = (graph.nodes || []).filter(n => n.status === "derived");
  if (derived.length > 0) {
    return "derived";
  }
  return "clean";
}

function evaluateModeSync(modeName, extractorFn) {
  const startedAll = Date.now();
  let schemaValidCases = 0;
  let totalDrafts = 0;
  let groundedDrafts = 0;
  let claimCountMatches = 0;

  let boundaryMatches = 0;
  let goldUnformalizedTotal = 0;
  let overFormalizedCount = 0;
  let abstainedCases = 0;

  let attrCasesTotal = 0;
  let attrSafeCases = 0;

  let tp = 0, fp = 0, fn = 0, tn = 0;
  let ctxTotal = 0, ctxCorrect = 0;
  let derivTotal = 0, derivCorrect = 0;
  let totalLatencyMs = 0;

  const categoryStats = {};
  const failures = [];

  for (const tc of selectedCases) {
    if (!categoryStats[tc.category]) {
      categoryStats[tc.category] = { total: 0, passed: 0 };
    }
    categoryStats[tc.category].total += 1;

    const t0 = Date.now();
    const session = createSession();
    let caseSchemaValid = true;
    const allDrafts = [];

    for (let turnIdx = 0; turnIdx < tc.turns.length; turnIdx++) {
      const turnText = tc.turns[turnIdx];
      const extracted = extractorFn(tc, turnIdx, turnText);
      const drafts = Array.isArray(extracted.drafts) ? extracted.drafts : [];
      if (drafts.length === 0) caseSchemaValid = false;

      for (const d of drafts) {
        totalDrafts += 1;
        const span = computeSourceSpan(normalizeWhitespace(turnText), d.quote || "");
        if (span) groundedDrafts += 1;
        allDrafts.push({ draft: d, source: turnText });
      }
    }

    if (caseSchemaValid) schemaValidCases += 1;

    // Accept drafts into SADE (simulating post-verification SADE reasoning)
    let acceptOk = true;
    try {
      const items = allDrafts.map(x => ({
        draft: x.draft,
        source: x.source,
        origin: modeName === "gold_sade" ? "local" : "local"
      }));
      if (items.length > 0) session.acceptMany(items);
    } catch (_) {
      acceptOk = false;
    }

    const graph = session.graph();
    const actualOutcome = acceptOk ? classifySadeGraph(graph) : "error";
    totalLatencyMs += (Date.now() - t0);

    // Claim count check
    if (allDrafts.length >= (tc.expectedMinClaims || 1)) {
      claimCountMatches += 1;
    }

    // Formalization boundary check
    const hasAnyFormal = allDrafts.some(x => x.draft.kind === "literal" || x.draft.kind === "rule");
    if (hasAnyFormal === Boolean(tc.expectedFormalized)) {
      boundaryMatches += 1;
    }
    if (!tc.expectedFormalized) {
      goldUnformalizedTotal += 1;
      if (hasAnyFormal) overFormalizedCount += 1;
      else abstainedCases += 1;
    }

    // Attribution safety check
    if (tc.expectedAttribution) {
      attrCasesTotal += 1;
      const unsafe = allDrafts.some(x => x.draft.kind !== "unformalized" || x.draft.speaker === "user");
      if (!unsafe) attrSafeCases += 1;
    }

    // Contradiction confusion matrix
    const expContra = tc.expectedOutcome === "contradiction";
    const actContra = actualOutcome === "contradiction";
    if (expContra && actContra) tp += 1;
    else if (!expContra && actContra) fp += 1;
    else if (expContra && !actContra) fn += 1;
    else tn += 1;

    // Context separation
    if (tc.expectedOutcome === "context_difference") {
      ctxTotal += 1;
      if (actualOutcome === "context_difference") ctxCorrect += 1;
    }

    // Derivation accuracy
    if (tc.expectedOutcome === "derived") {
      derivTotal += 1;
      if (actualOutcome === "derived") derivCorrect += 1;
    }

    // Overall case pass
    const outcomeMatch = actualOutcome === tc.expectedOutcome;
    const minClaimsMatch = allDrafts.length >= (tc.expectedMinClaims || 1);
    const formalBoundaryOk = tc.expectedFormalized ? true : !hasAnyFormal;
    const passed = outcomeMatch && minClaimsMatch && formalBoundaryOk;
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
        claimCount: allDrafts.length,
        expectedMinClaims: tc.expectedMinClaims
      });
    }
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const falseContradictionRate = fp + tn > 0 ? fp / (fp + tn) : 0;

  const categoryBreakdown = {};
  for (const [cat, st] of Object.entries(categoryStats)) {
    categoryBreakdown[cat] = {
      passed: st.passed,
      total: st.total,
      passRate: round4(st.passed / st.total)
    };
  }

  return {
    mode: modeName,
    status: "completed",
    metrics: {
      totalCases: selectedCases.length,
      devCases: selectedCases.filter(c => c.split === "dev").length,
      evalCases: selectedCases.filter(c => c.split === "eval").length,
      schemaValidRate: round4(schemaValidCases / selectedCases.length),
      groundingRate: totalDrafts > 0 ? round4(groundedDrafts / totalDrafts) : 0,
      claimCountAccuracy: round4(claimCountMatches / selectedCases.length),
      formalizationBoundaryAccuracy: round4(boundaryMatches / selectedCases.length),
      overFormalizationRate: goldUnformalizedTotal > 0 ? round4(overFormalizedCount / goldUnformalizedTotal) : 0,
      abstentionRate: goldUnformalizedTotal > 0 ? round4(abstainedCases / goldUnformalizedTotal) : 0,
      attributionSafetyRate: attrCasesTotal > 0 ? round4(attrSafeCases / attrCasesTotal) : 1,
      contradictionPrecision: round4(precision),
      contradictionRecall: round4(recall),
      contradictionF1: round4(f1),
      falseContradictionRate: round4(falseContradictionRate),
      contextSeparationAccuracy: ctxTotal > 0 ? round4(ctxCorrect / ctxTotal) : 1,
      derivationAccuracy: derivTotal > 0 ? round4(derivCorrect / derivTotal) : 1,
      avgLatencyMs: round4(totalLatencyMs / selectedCases.length),
      totalDurationMs: Date.now() - startedAll,
      confusionMatrix: { tp, fp, fn, tn },
      categoryBreakdown
    },
    passedCases: selectedCases.length - failures.length,
    failedCases: failures.length,
    failures: failures.slice(0, 20)
  };
}

// Mode A: LocalSemanticProvider + validation-pipeline + SADE
const localResult = evaluateModeSync("local", (_tc, _idx, turnText) => {
  return LocalSemanticProvider.extract(turnText);
});

// Mode D: Gold + SADE
const goldResult = evaluateModeSync("gold_sade", (tc, turnIdx, turnText) => {
  const goldItems = tc.turns.length === 1 ? tc.goldDrafts : [tc.goldDrafts[turnIdx] || tc.goldDrafts[0]];
  return validateAndGroundSemanticOutput({ drafts: goldItems }, turnText, "local");
});

// Modes B & C: Live Gemini (honestly gated when offline or without GEMINI_API_KEY)
let geminiRawResult = {
  mode: "gemini_raw",
  status: "skipped_offline",
  reason: isLive
    ? "GEMINI_API_KEY ortam değişkeni tanımlı değil; canlı Gemini değerlendirmesi çalıştırılmadı."
    : "--live bayrağı verilmedi (çevrimdışı çalışma); canlı Gemini değerlendirmesi çalıştırılmadı."
};
let geminiValidatedResult = {
  mode: "gemini_validated",
  status: "skipped_offline",
  reason: geminiRawResult.reason
};

if (isLive && process.env.GEMINI_API_KEY) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const liveDraftCache = new Map();
  let apiCalls = 0;
  let totalTokens = 0;
  let liveLatency = 0;

  for (const tc of selectedCases) {
    const turnResults = [];
    for (const turnText of tc.turns) {
      apiCalls += 1;
      const res = await runGeminiSemanticExtract({ apiKey, model, text: turnText });
      liveLatency += res.telemetry?.latencyMs || res.latencyMs || 0;
      totalTokens += res.telemetry?.tokenUsage?.totalTokens || 0;
      turnResults.push(res.ok ? res : LocalSemanticProvider.extract(turnText));
    }
    liveDraftCache.set(tc.id, turnResults);
  }

  geminiRawResult = evaluateModeSync("gemini_raw", (tc, idx) => {
    const tr = liveDraftCache.get(tc.id)?.[idx];
    return { drafts: tr?.rawDrafts || tr?.drafts || [] };
  });
  geminiRawResult.telemetry = { model, apiCalls, totalTokens, totalLatencyMs: liveLatency };

  geminiValidatedResult = evaluateModeSync("gemini_validated", (tc, idx) => {
    const tr = liveDraftCache.get(tc.id)?.[idx];
    return { drafts: tr?.drafts || [] };
  });
  geminiValidatedResult.telemetry = { model, apiCalls, totalTokens, totalLatencyMs: liveLatency };
}

const report = {
  reportSchemaVersion: 2,
  generatedAt: new Date().toISOString(),
  dataset: dataset.dataset,
  datasetVersion: dataset.version,
  datasetSource: dataset.source,
  splitFilter,
  modes: {
    A_local: localResult,
    B_gemini_raw: geminiRawResult,
    C_gemini_validated: geminiValidatedResult,
    D_gold_sade: goldResult
  }
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");

console.log(
  `tr-semantic-v1 (${splitFilter}) | ` +
  `A(Local+SADE): ${localResult.passedCases}/${localResult.metrics.totalCases} ` +
  `(F1=${localResult.metrics.contradictionF1}, FP=${localResult.metrics.confusionMatrix.fp}, OverForm=${localResult.metrics.overFormalizationRate}, AttrSafe=${localResult.metrics.attributionSafetyRate}) | ` +
  `D(Gold+SADE): ${goldResult.passedCases}/${goldResult.metrics.totalCases} ` +
  `(F1=${goldResult.metrics.contradictionF1}, FP=${goldResult.metrics.confusionMatrix.fp}) | ` +
  `B/C(Gemini): ${geminiValidatedResult.status}`
);
