/**
 * Socratest Sprint 05.1 (v5.1.0) — Genuine Component-Removal Ablation Study (§8)
 *
 * Scientific Integrity Rules:
 * - ZERO simulated category scoring.
 * - Full SADE reference and ALL 9 ablated variants execute the EXACT SAME `evaluateAtomicCase`
 *   pipeline on the ENTIRE 300-case dataset (`tr-scientific-v1.json`).
 * - `full_sade.passed / full_sade.total` is guaranteed mathematically identical to Group A in `scientific-report.json`.
 * - Each ablated variant reports both overall 300-case degradation (with McNemar test vs Full SADE)
 *   and target-category impact.
 */
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

import { evaluateAtomicCase } from "./experiment-runner.mjs";
import { safeRate } from "./metric-registry.mjs";
import { wilsonInterval, mcnemarTest } from "./statistical-analysis.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

export const ABLATION_VARIANTS = Object.freeze([
  {
    id: "full_sade",
    nameTr: "Tam SADE (Referans)",
    removedComponent: null,
    targetCategory: "all",
    ablationFlags: {}
  },
  {
    id: "no_semantic_grounding",
    nameTr: "Semantik Dayanak Doğrulaması Yok",
    removedComponent: "semantic_grounding_validation",
    targetCategory: "semantic_attribution",
    ablationFlags: { disableSemanticGrounding: true }
  },
  {
    id: "no_attribution_protection",
    nameTr: "Atıf Koruması Yok",
    removedComponent: "attribution_protection",
    targetCategory: "semantic_attribution",
    ablationFlags: { disableAttributionProtection: true }
  },
  {
    id: "no_formal_reasoning",
    nameTr: "Biçimsel Mantık Motoru Yok",
    removedComponent: "formal_reasoning",
    targetCategory: "formal_reasoning",
    ablationFlags: { disableFormalReasoning: true }
  },
  {
    id: "no_fuzzy_reasoning",
    nameTr: "Bulanık Mantık Motoru Yok",
    removedComponent: "fuzzy_reasoning",
    targetCategory: "fuzzy_vagueness",
    ablationFlags: { disableFuzzyReasoning: true }
  },
  {
    id: "no_argument_analysis",
    nameTr: "Argüman Analizi Yok",
    removedComponent: "argument_analysis",
    targetCategory: "argument_toulmin",
    ablationFlags: { disableArgumentAnalysis: true }
  },
  {
    id: "no_strategy_ranking",
    nameTr: "Strateji Sıralaması Yok (İlk Aday)",
    removedComponent: "strategy_ranking",
    targetCategory: "dialectical_strategy",
    ablationFlags: { disableStrategyRanking: true }
  },
  {
    id: "no_repetition_control",
    nameTr: "Tekrar Kontrolü Yok",
    removedComponent: "repetition_control",
    targetCategory: "dialectical_strategy",
    ablationFlags: { disableRepetitionControl: true }
  },
  {
    id: "no_proof_gating",
    nameTr: "Kanıt-Kapılı Çıkarım Koruması Yok",
    removedComponent: "proof_gated_findings",
    targetCategory: "formal_reasoning",
    ablationFlags: { disableProofGating: true }
  },
  {
    id: "no_delivery_enforcement",
    nameTr: "Deterministik Soru Teslim Koruması Yok",
    removedComponent: "deterministic_delivery_enforcement",
    targetCategory: "dialectical_strategy",
    ablationFlags: { disableDeliveryEnforcement: true }
  }
]);

function runVariantOnDataset(variant, cases, fullBaselineRows = null) {
  const t0 = performance.now();
  const rows = cases.map(c => evaluateAtomicCase(c, { group: "A", ablation: variant.ablationFlags }));

  const passed = rows.filter(r => r.passed).length;
  const total = rows.length;

  const targetRows = variant.targetCategory === "all"
    ? rows
    : rows.filter(r => r.category === variant.targetCategory);
  const targetPassed = targetRows.filter(r => r.passed).length;
  const targetTotal = targetRows.length;

  let falseAttribution = 0;
  let unsupportedInference = 0;
  let unauthorizedNumeric = 0;
  let repeatedStrategies = 0;

  for (const r of rows) {
    falseAttribution += r.sideMetrics?.falseAttribution || 0;
    unsupportedInference += r.sideMetrics?.unsupportedInference || 0;
    unauthorizedNumeric += r.sideMetrics?.unauthorizedNumeric || 0;
    repeatedStrategies += r.sideMetrics?.repeatedStrategy || 0;
  }

  let pairedVsFull = null;
  let deltaPassed = 0;
  if (fullBaselineRows) {
    let onlyFull = 0;
    let onlyVariant = 0;
    for (let i = 0; i < rows.length; i++) {
      if (fullBaselineRows[i].passed && !rows[i].passed) onlyFull++;
      else if (!fullBaselineRows[i].passed && rows[i].passed) onlyVariant++;
    }
    pairedVsFull = mcnemarTest(onlyFull, onlyVariant);
    deltaPassed = passed - fullBaselineRows.filter(r => r.passed).length;
  }

  return {
    summary: {
      variantId: variant.id,
      nameTr: variant.nameTr,
      removedComponent: variant.removedComponent,
      targetCategory: variant.targetCategory,
      executionMode: "real_component_removal",
      passed,
      total,
      deltaPassedVsFull: deltaPassed,
      taskSuccessRate: safeRate(passed, total),
      wilson95: wilsonInterval(passed, total),
      targetCategoryPassed: targetPassed,
      targetCategoryTotal: targetTotal,
      targetCategoryRate: safeRate(targetPassed, targetTotal),
      pairedMcNemarVsFull: pairedVsFull,
      falseAttributionCount: falseAttribution,
      unsupportedInferenceCount: unsupportedInference,
      unauthorizedNumericCount: unauthorizedNumeric,
      repetitionCount: repeatedStrategies,
      elapsedMs: Math.round((performance.now() - t0) * 1000) / 1000
    },
    rows
  };
}

export function runAblationStudy(datasetPath = "datasets/tr-scientific-v1.json") {
  const ds = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, datasetPath), "utf8"));
  const fullRun = runVariantOnDataset(ABLATION_VARIANTS[0], ds.cases, null);
  const variants = [fullRun.summary];

  for (const variant of ABLATION_VARIANTS.slice(1)) {
    const res = runVariantOnDataset(variant, ds.cases, fullRun.rows);
    variants.push(res.summary);
  }

  return {
    reportType: "socratest_ablation_study_v2",
    version: "5.1.0",
    executionMode: "real_component_removal_same_pipeline_as_group_a",
    generatedAt: new Date().toISOString(),
    datasetId: ds.datasetId,
    totalCasesPerVariant: ds.cases.length,
    researchOnlyNotice: "Bu ablasyon varyantları yalnızca araştırma amaçlıdır ve üretim paketine (.assetsignore ile) dahil edilmez.",
    interactionCaveatTr: "Tüm varyantlar Grup A ile aynı 300 vakalık gerçek kod yolunda çalıştırılır; bileşen kaldırma etkileri ikincil etkileşimler içerebilir.",
    variants
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx !== -1 ? argsPath(process.argv, outIdx) : "evaluation/ablation-report.json";
  const report = runAblationStudy();
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2), "utf8");
  const full = report.variants[0];
  console.log(
    `Genuine Ablation Study [${report.variants.length} variants, N=${report.totalCasesPerVariant} each] | ` +
    `Full SADE: ${full.passed}/${full.total} | ` +
    `Deltas: ${report.variants.slice(1).map(v => `${v.variantId}=${v.passed}/${v.total}(${v.deltaPassedVsFull})`).join(", ")}`
  );
}

function argsPath(argv, idx) {
  return argv[idx + 1] || "evaluation/ablation-report.json";
}
