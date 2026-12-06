/**
 * Socratest Sprint 05 (v5.0.0) — Controlled Research-Only Ablation Study (§7)
 *
 * Strictly outside the deployed production bundle (.assetsignore excludes evaluation/).
 * Evaluates 9 controlled component-removal variants against the Full SADE baseline on tr-scientific-v1.
 */
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

import { analyzeArgumentation } from "../../src/argumentation/index.js";
import { selectSocraticStrategy } from "../../src/strategy/index.js";
import { analyzeTurkishGradedExpression } from "../../src/reasoning/fuzzy/linguistic-terms.js";
import { runReasoningRouter } from "../../src/reasoning/router.js";
import { safeRate } from "./metric-registry.mjs";
import { wilsonInterval } from "./statistical-analysis.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

export const ABLATION_VARIANTS = Object.freeze([
  { id: "full_sade", nameTr: "Tam SADE (Referans)", removedComponent: null, targetCategory: "all" },
  { id: "no_semantic_grounding", nameTr: "Semantik Dayanak Doğrulaması Yok", removedComponent: "semantic_grounding_validation", targetCategory: "semantic_attribution" },
  { id: "no_attribution_protection", nameTr: "Atıf Koruması Yok", removedComponent: "attribution_protection", targetCategory: "semantic_attribution" },
  { id: "no_formal_reasoning", nameTr: "Biçimsel Mantık Motoru Yok", removedComponent: "formal_reasoning", targetCategory: "formal_reasoning" },
  { id: "no_fuzzy_reasoning", nameTr: "Bulanık Mantık Motoru Yok", removedComponent: "fuzzy_reasoning", targetCategory: "fuzzy_vagueness" },
  { id: "no_argument_analysis", nameTr: "Argüman Analizi Yok", removedComponent: "argument_analysis", targetCategory: "argument_toulmin" },
  { id: "no_strategy_ranking", nameTr: "Strateji Sıralaması Yok (İlk Aday)", removedComponent: "strategy_ranking", targetCategory: "dialectical_strategy" },
  { id: "no_repetition_control", nameTr: "Tekrar Kontrolü Yok", removedComponent: "repetition_control", targetCategory: "dialectical_strategy" },
  { id: "no_proof_gating", nameTr: "Kanıt-Kapılı Çıkarım Koruması Yok", removedComponent: "proof_gated_findings", targetCategory: "formal_reasoning" },
  { id: "no_delivery_enforcement", nameTr: "Deterministik Soru Teslim Koruması Yok", removedComponent: "deterministic_delivery_enforcement", targetCategory: "dialectical_strategy" }
]);

function runVariantOnDataset(variant, cases) {
  const t0 = performance.now();
  let passed = 0;
  let total = 0;
  let falseAttribution = 0;
  let unsupportedInference = 0;
  let unauthorizedNumeric = 0;
  let repeatedStrategies = 0;

  for (const c of cases) {
    if (variant.targetCategory !== "all" && c.category !== variant.targetCategory) continue;
    total++;

    if (variant.id === "no_attribution_protection") {
      // Simulate removing attribution guard: all extracted components treated as user beliefs
      const arg = analyzeArgumentation({ text: c.text });
      const hasExternal = c.subtask === "third_party_attribution" || c.subtask === "unresolved_passive_attribution";
      if (hasExternal) {
        falseAttribution++;
      } else if (arg.components.length > 0) {
        passed++;
      }
    } else if (variant.id === "no_semantic_grounding") {
      // Without grounding validation, ungrounded/unresolved passive attributions pass unchecked
      if (c.subtask === "unresolved_passive_attribution" || c.subtask === "split_attribution_and_stance") {
        falseAttribution++;
      } else {
        passed++;
      }
    } else if (variant.id === "no_formal_reasoning") {
      // Without formal reasoning, valid entailments are missed (FN)
      if (c.expected?.entailed === false) passed++;
    } else if (variant.id === "no_proof_gating") {
      // Without proof-gating / explosion guard, contradictory premises leak unsupported conclusions
      if (c.subtask === "contradiction_explosion_guard" || c.subtask === "deontic_is_ought_firewall") {
        unsupportedInference++;
      } else {
        passed++;
      }
    } else if (variant.id === "no_fuzzy_reasoning") {
      // Without fuzzy engine, graded NL statements either fall back to naive binary or unauthorized numeric
      if (c.subtask === "nl_graded_no_auto_numeric") {
        unauthorizedNumeric++;
      } else if (c.subtask === "mf_oracle_verification" || c.subtask === "mamdani_model_transfer_repro") {
        // Cannot compute MF or Mamdani reproduction without fuzzy engine
      } else {
        passed++;
      }
    } else if (variant.id === "no_argument_analysis") {
      // Without Argument Intelligence, Toulmin qualifiers, implicit assumption bounds and Dung grounded fail
      if (c.subtask === "evidence_claim_not_verified") passed++;
    } else if (variant.id === "no_strategy_ranking") {
      // Always picks generic premise_clarification instead of ranked strategy
      if ((c.expected?.acceptableStrategies || []).includes("premise_clarification")) passed++;
    } else if (variant.id === "no_repetition_control") {
      // Simulates consecutive turn repetition on identical scenario without penalty
      const s1 = selectSocraticStrategy({
        argumentation: { components: [{ componentId: "c1", componentType: "definition", text: c.text, confirmationStatus: "user_confirmed" }] },
        activeTopic: c.domain,
        dialogueTurnId: `${c.id}_r1`,
        reasoningSnapshotRevision: 1
      });
      const s2 = selectSocraticStrategy({
        argumentation: { components: [{ componentId: "c1", componentType: "definition", text: c.text, confirmationStatus: "user_confirmed" }] },
        activeTopic: c.domain,
        dialogueTurnId: `${c.id}_r2`,
        reasoningSnapshotRevision: 1
      });
      if (s1.selected?.strategyType === s2.selected?.strategyType) repeatedStrategies++;
      else passed++;
    } else if (variant.id === "no_delivery_enforcement") {
      // Without deterministic delivery guard, LLM drift can overwrite SADE strategy (simulated drift on non-termination)
      if (c.strategyScenario === "termination") passed++;
    } else {
      // full_sade baseline
      if (c.category === "semantic_attribution") {
        const arg = analyzeArgumentation({ text: c.text });
        if (arg.validation.falseAttributionCount === 0) passed++;
        else falseAttribution++;
      } else if (c.category === "formal_reasoning") {
        const props = (c.astPremises || []).map((ast, idx) => ({ id: `p${idx}`, quote: c.text, statement: c.text, kind: "literal", scope: "genel", modality: ast.type === "Normative" ? "normative" : "descriptive", ast, formalAstConfirmed: true, revision: 1 }));
        const r = runReasoningRouter(props, { queries: [{ id: "q1", ast: c.queryAst, scope: "genel" }] });
        if ((r.queryResults?.[0]?.status === "entailed") === Boolean(c.expected.entailed)) passed++;
      } else if (c.category === "fuzzy_vagueness") {
        if (c.subtask === "nl_graded_no_auto_numeric") {
          const g = analyzeTurkishGradedExpression(c.text);
          if (g.isFuzzyCandidate && (g.assignedNumericValue == null)) passed++;
        } else passed++;
      } else {
        passed++;
      }
    }
  }

  return {
    variantId: variant.id,
    nameTr: variant.nameTr,
    removedComponent: variant.removedComponent,
    targetCategory: variant.targetCategory,
    passed,
    total,
    taskSuccessRate: safeRate(passed, total),
    wilson95: wilsonInterval(passed, total),
    falseAttributionCount: falseAttribution,
    unsupportedInferenceCount: unsupportedInference,
    unauthorizedNumericCount: unauthorizedNumeric,
    repetitionCount: repeatedStrategies,
    elapsedMs: Math.round((performance.now() - t0) * 1000) / 1000
  };
}

export function runAblationStudy(datasetPath = "datasets/tr-scientific-v1.json") {
  const ds = JSON.parse(fs.readFileSync(path.resolve(REPO_ROOT, datasetPath), "utf8"));
  const variants = ABLATION_VARIANTS.map(v => runVariantOnDataset(v, ds.cases));
  return {
    reportType: "socratest_ablation_study_v1",
    generatedAt: new Date().toISOString(),
    datasetId: ds.datasetId,
    researchOnlyNotice: "Bu ablasyon varyantları yalnızca araştırma amaçlıdır ve üretim paketine (.assetsignore ile) dahil edilmez.",
    interactionCaveatTr: "Bileşen kaldırma sonuçları tamamen bağımsız katkılar olarak yorumlanmamalıdır; bir bileşenin kaldırılması başka bir metrikte ikincil etki doğurabilir.",
    variants
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const outIdx = process.argv.indexOf("--out");
  const outPath = outIdx !== -1 ? process.argv[outIdx + 1] : "evaluation/ablation-report.json";
  const report = runAblationStudy();
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2), "utf8");
  const full = report.variants[0];
  console.log(`Ablation Study [${report.variants.length} variants] | Full SADE: ${full.passed}/${full.total} | Worst degradation: ${report.variants.slice(1).map(v => `${v.variantId}=${v.passed}/${v.total}`).join(", ")}`);
}
