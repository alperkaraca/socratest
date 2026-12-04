import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSocratestBrowserEngine } from "./load-engine.mjs";
import { createSession } from "../src/core/session.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const args = { mode: "local", live: false, url: "http://127.0.0.1:8787", out: null, legacyOnly: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--live") { args.live = true; args.mode = "live"; }
    else if (argv[i] === "--mode" && argv[i + 1]) args.mode = argv[++i];
    else if (argv[i] === "--legacy-only") args.legacyOnly = true;
    else if (argv[i] === "--url" && argv[i + 1]) args.url = argv[++i];
    else if (argv[i] === "--out" && argv[i + 1]) args.out = argv[++i];
  }
  return args;
}

function splitClauses(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function fraction(part, total) {
  return total ? part / total : null;
}

function binaryMetrics({ tp, fp, fn, tn }) {
  return {
    tp, fp, fn, tn,
    precision: fraction(tp, tp + fp),
    recall: fraction(tp, tp + fn),
    f1: fraction(2 * tp, 2 * tp + fp + fn),
    falsePositiveRate: fraction(fp, fp + tn)
  };
}

function tally(items) {
  const counts = {};
  for (const item of items) counts[item] = (counts[item] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

function ordered(counts) {
  return Object.fromEntries(Object.entries(counts || {}).sort(([a], [b]) => a.localeCompare(b)));
}

export async function runEvaluation({ mode = "local", live = false, url = "http://127.0.0.1:8787", legacyOnly = false } = {}) {
  if (live) mode = "live";
  const corpusPath = path.join(repoRoot, "datasets", "tr-v014.json");
  const corpus = JSON.parse(fs.readFileSync(corpusPath, "utf8"));
  const selected = corpus.cases.filter(c => !legacyOnly || c.legacy);
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);

  let liveModel = null;
  if (live) {
    const healthRes = await fetch(`${url}/api/socratest`, { signal: AbortSignal.timeout(5000) });
    if (!healthRes.ok) throw new Error(`Canlı uç nokta okunamadı (HTTP ${healthRes.status}).`);
    const health = await healthRes.json();
    if (!health.configured) throw new Error("Canlı değerlendirme için sunucuda GEMINI_API_KEY tanımlı olmalıdır.");
    liveModel = health.model || null;
  }

  const rows = [];
  const contradictionStats = { tp: 0, fp: 0, fn: 0, tn: 0 };
  const providerErrors = {};

  if (mode === "symbolic") {
    for (const entry of selected) {
      const session = createSession();
      for (const draft of entry.gold) session.accept(draft, entry.source, "local");
      const graph = session.graph();
      const edges = tally(graph.edges.map(e => e.relation));
      const derived = graph.nodes.filter(n => n.status === "derived");
      const rules = tally(derived.map(n => n.ruleId));
      const expectedContradiction = Boolean(entry.expect?.edges?.contradicts);
      const actualContradiction = Boolean(edges.contradicts);
      contradictionStats[expectedContradiction ? (actualContradiction ? "tp" : "fn") : (actualContradiction ? "fp" : "tn")]++;

      const issues = [];
      if (JSON.stringify(edges) !== JSON.stringify(ordered(entry.expect.edges))) issues.push("İlişki sayıları referanstan farklı.");
      if (JSON.stringify(rules) !== JSON.stringify(ordered(entry.expect.rules))) issues.push("Çıkarım kuralı sayıları referanstan farklı.");
      const status = issues.length === 0 ? "pass" : "fail";
      rows.push({
        id: entry.id,
        category: entry.category,
        status,
        origin: "local",
        graphOk: status === "pass",
        edges,
        rules,
        issues
      });
    }
    const byCategory = Object.fromEntries(
      [...new Set(rows.map(r => r.category))].sort().map(category => {
        const group = rows.filter(r => r.category === category);
        return [category, {
          total: group.length,
          passed: group.filter(r => r.status === "pass").length,
          unavailable: 0
        }];
      })
    );
    return {
      schema: 1,
      dataset: corpus.version,
      mode: "symbolic-core",
      model: null,
      scope: legacyOnly ? "legacy" : "all",
      summary: {
        total: rows.length,
        passed: rows.filter(r => r.status === "pass").length,
        failed: rows.filter(r => r.status === "fail").length,
        unavailable: 0,
        graphEvaluated: rows.length,
        graphExact: rows.filter(r => r.graphOk).length,
        localFallbacks: rows.length,
        byCategory,
        contradiction: binaryMetrics(contradictionStats),
        providerErrors: {}
      },
      rows
    };
  }

  for (const entry of selected) {
    // Reset real Socratest engine state before each case
    eng.state.vectors = { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 };
    eng.state.poleWeights = eng.createEmptyPoleWeights();
    eng.state.axioms = [];
    eng.state.tensionsDetected = [];
    eng.state.fallaciesDetected = [];
    eng.state.transcript = [];

    const clauses = splitClauses(entry.source);
    let origin = "local";
    let httpStatus = null;
    let providerCode = null;
    const issues = [];

    for (const clause of clauses) {
      if (live) {
        try {
          const res = await fetch(`${url}/api/socratest`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(14000),
            body: JSON.stringify({
              stage: Math.min(5, eng.state.transcript.length + 1),
              dialogueMode: "classic",
              domain: "rastgele",
              customAnswer: clause,
              vectors: eng.state.vectors,
              axioms: eng.state.axioms,
              tensions: eng.state.tensionsDetected.map(t => ({ title: t.title, a: t.a, b: t.b })),
              transcript: eng.state.transcript,
              seenThemes: []
            })
          });
          httpStatus = res.status;
          const data = await res.json().catch(() => null);
          if (res.ok && data && data.ok && data.node && data.node.answerAnalysis) {
            origin = "gemini";
            eng.applyChoiceEffects(data.node.answerAnalysis);
            eng.state.transcript.push({ stage: eng.state.transcript.length + 1, isCustom: true, rawText: clause, chosenLabel: clause });
            continue;
          }
          providerCode = (data && data.code) ? data.code : (res.status === 429 ? "gemini_rate_limited" : `http_${res.status}`);
          providerErrors[providerCode] = (providerErrors[providerCode] || 0) + 1;
        } catch (err) {
          providerCode = err?.name === "TimeoutError" ? "timeout" : "network_error";
          providerErrors[providerCode] = (providerErrors[providerCode] || 0) + 1;
        }
      }

      // Existing Socratest local free-text engine
      const analysis = eng.analyzeLocalCustomAnswer(clause);
      const fallacy = eng.detectLocalFallacy(clause);
      eng.applyChoiceEffects(analysis);
      if (fallacy) eng.state.fallaciesDetected.push(fallacy);
      eng.state.transcript.push({ stage: eng.state.transcript.length + 1, isCustom: true, rawText: clause, chosenLabel: clause });
    }

    const report = eng.computeConsistencyReport();
    const expectedContradiction = Boolean(entry.expect?.edges?.contradicts);
    const actualContradiction = report.logicalCount > 0;
    const expectedValueTension = Boolean(entry.expect?.edges?.value_tension);
    const actualValueTension = report.nuanceCount > 0;

    contradictionStats[expectedContradiction ? (actualContradiction ? "tp" : "fn") : (actualContradiction ? "fp" : "tn")]++;

    // Compare existing Socratest's coarse axiom-based tension detector against SADE's fine-grained expectation
    if (expectedContradiction && !actualContradiction) {
      issues.push("Mevcut aksiyom motoru doğrudan mantıksal çelişkiyi yakalayamadı.");
    }
    if (!expectedContradiction && actualContradiction) {
      issues.push("Mevcut motor çelişki beklenmeyen vakada yanlış pozitif üretti.");
    }
    if (expectedValueTension && !actualValueTension) {
      issues.push("Değer gerilimi mevcut aksiyom kurallarıyla eşleşmedi.");
    }

    const status = issues.length === 0 ? "pass" : "fail";
    rows.push({
      id: entry.id,
      category: entry.category,
      status,
      origin,
      http: httpStatus,
      code: providerCode,
      graphOk: status === "pass",
      axiomsExtracted: [...eng.state.axioms],
      logicalContradictions: report.logicalCount,
      nuanceTensions: report.nuanceCount,
      consistencyScore: report.score,
      expectedContradiction,
      actualContradiction,
      issues
    });
  }

  const byCategory = Object.fromEntries(
    [...new Set(rows.map(r => r.category))].sort().map(category => {
      const group = rows.filter(r => r.category === category);
      return [category, {
        total: group.length,
        passed: group.filter(r => r.status === "pass").length,
        unavailable: group.filter(r => r.status === "unavailable").length
      }];
    })
  );

  // Schema v1 compatible with learning/analyze_eval.py
  return {
    schema: 1,
    dataset: corpus.version,
    mode: live ? "live-socratest" : "local-socratest-baseline",
    model: liveModel,
    scope: legacyOnly ? "legacy" : "all",
    summary: {
      total: rows.length,
      passed: rows.filter(r => r.status === "pass").length,
      failed: rows.filter(r => r.status === "fail").length,
      unavailable: rows.filter(r => r.status === "unavailable").length,
      graphEvaluated: rows.length,
      graphExact: rows.filter(r => r.graphOk).length,
      localFallbacks: rows.filter(r => r.origin === "local").length,
      byCategory,
      contradiction: binaryMetrics(contradictionStats),
      providerErrors
    },
    rows
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  const result = await runEvaluation(args);
  if (args.out) {
    const outPath = path.resolve(repoRoot, args.out);
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + "\n", "utf8");
  }
  const s = result.summary;
  console.log(`${result.dataset} · ${result.mode} · Geçen ${s.passed}/${s.total} | Çelişki TP=${s.contradiction.tp} FP=${s.contradiction.fp} FN=${s.contradiction.fn} TN=${s.contradiction.tn}`);
}
