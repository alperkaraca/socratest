/**
 * Socratest Sprint 05 (v5.0.0) — Experiment Configuration, Groups A–F, Hypotheses H1–H8 & Failure Taxonomy (§5, §6, §8, §19, §20)
 */
import crypto from "node:crypto";

export const EXPERIMENT_CONFIG_VERSION = "1.0.0";
export const DEFAULT_RANDOM_SEED = 20260501;
export const DEFAULT_LIVE_HTTP_BUDGET = 40;

export const EXPERIMENT_GROUPS = Object.freeze({
  A: {
    groupId: "A",
    name: "Local Semantic + SADE",
    shortLabelTr: "Grup A (Yerel + SADE)",
    usesRemoteLLM: false,
    usesSadeValidation: true,
    usesSadeReasoning: true,
    usesGoldOracleInput: false,
    descriptionTr: "Yerel Türkçe ayrıştırıcı + deterministik SADE akıl yürütme, argüman ve strateji motoru (sıfır uzak API çağrısı)."
  },
  B: {
    groupId: "B",
    name: "Gemini Only (Neutral Socratic Baseline)",
    shortLabelTr: "Grup B (Yalnızca Gemini)",
    usesRemoteLLM: true,
    usesSadeValidation: false,
    usesSadeReasoning: false,
    usesGoldOracleInput: false,
    descriptionTr: "Yetkin ve tarafsız bir Sokratik istemle yalnızca Gemini; SADE doğrulama, mantık veya strateji ipucu yok."
  },
  C: {
    groupId: "C",
    name: "Gemini + Semantic Validation",
    shortLabelTr: "Grup C (Gemini + Semantik Doğrulama)",
    usesRemoteLLM: true,
    usesSadeValidation: true,
    usesSadeReasoning: false,
    usesGoldOracleInput: false,
    descriptionTr: "Gemini semantik çıkarımı + SADE şema, dayanak, atıf ve biçimselleştirme sınır doğrulaması."
  },
  D: {
    groupId: "D",
    name: "Gemini + Formal Reasoning",
    shortLabelTr: "Grup D (Gemini + Biçimsel Mantık)",
    usesRemoteLLM: true,
    usesSadeValidation: true,
    usesSadeReasoning: true,
    usesGoldOracleInput: false,
    descriptionTr: "Doğrulanmış Gemini semantiği + SADE biçimsel mantık çıkarımı."
  },
  E: {
    groupId: "E",
    name: "Gemini + Full SADE",
    shortLabelTr: "Grup E (Gemini + Tam SADE)",
    usesRemoteLLM: true,
    usesSadeValidation: true,
    usesSadeReasoning: true,
    usesGoldOracleInput: false,
    descriptionTr: "Tam bütünleşik nöro-sembolik sistem: Gemini + doğrulama + biçimsel/bulanık mantık + Argüman Zekâsı + Strateji Motoru."
  },
  F: {
    groupId: "F",
    name: "Gold Input + SADE (Oracle-Assisted Diagnostic)",
    shortLabelTr: "Grup F (Altın Girdi + SADE — Tanısal)",
    usesRemoteLLM: false,
    usesSadeValidation: true,
    usesSadeReasoning: true,
    usesGoldOracleInput: true,
    descriptionTr: "İnsan-incelenmiş yapılandırılmış girdiyle SADE; semantik çıkarım sınırlarını akıl yürütme sınırlarından ayırır. Sıradan son kullanıcı performansı değildir."
  }
});

export const RESEARCH_HYPOTHESES = Object.freeze([
  { id: "H1", name: "Attribution Safety", statementTr: "SADE destekli doğrulama, yalnızca LLM tabanına kıyasla yanlış kullanıcı atfını azaltır.", primaryMetric: "semantic.false_attribution_count", secondaryMetric: "semantic.attribution_precision", comparison: "Grup C / Grup E vs Grup B (canlı karşılaştırma gerekli); çevrimdışı temel: Grup A", requiresLiveBaselineComparison: true },
  { id: "H2", name: "Formal Reliability", statementTr: "SADE biçimsel mantık katmanı desteklenen görevlerde geçersiz çıkarımları azaltır.", primaryMetric: "formal.false_entailment_rate", secondaryMetric: "formal.independent_oracle_agreement", comparison: "Grup A ve Grup F (bağımsız matematiksel oracle ile çevrimdışı doğrulama); canlı: Grup D/E vs Grup B", requiresLiveBaselineComparison: false },
  { id: "H3", name: "Fuzzy Concept Handling", statementTr: "SADE bulanık mantık katmanı dereceli kavramları yetkisiz sayısal atama yapmadan modeller.", primaryMetric: "fuzzy.unauthorized_membership_assignment", secondaryMetric: "fuzzy.model_transfer_reproducibility", comparison: "Grup A ve Grup F (analitik bulanık oracle ile çevrimdışı doğrulama); canlı: Grup E vs Grup B", requiresLiveBaselineComparison: false },
  { id: "H4", name: "Argument Structure", statementTr: "Argüman Zekâsı dayanaklı iddia, öncül, istisna ve varsayım ayrımını iyileştirir.", primaryMetric: "argumentation.component_accuracy", secondaryMetric: "argumentation.informal_fallacy_overdiagnosis", comparison: "Grup A ve Grup F (Dung semantik oracle ile çevrimdışı doğrulama); canlı: Grup E vs Grup B", requiresLiveBaselineComparison: false },
  { id: "H5", name: "Strategy Grounding", statementTr: "Diyalektik strateji seçimi takip sorularının dayanaklılık ve uygunluğunu artırır.", primaryMetric: "dialogue.grounded_question_rate", secondaryMetric: "dialogue.strategy_appropriateness", comparison: "Grup E vs Grup B (canlı karşılaştırma gerekli); çevrimdışı temel: Grup A", requiresLiveBaselineComparison: true },
  { id: "H6", name: "Dialogue Continuity", statementTr: "Açık diyalog durumu ve tekrar kontrolü çok-turlu bağlam tutarlılığını iyileştirir.", primaryMetric: "dialogue.stale_context_violation", secondaryMetric: "dialogue.strategy_appropriateness", comparison: "Grup A (çok-turlu çevrimdışı diyalog değerlendirmesi); canlı: Grup E vs Grup B", requiresLiveBaselineComparison: false },
  { id: "H7", name: "Explainability", statementTr: "SADE tekrarlanabilir ve denetlenebilir akıl yürütme ve strateji izleri sunar.", primaryMetric: "formal.independent_oracle_agreement", secondaryMetric: "dialogue.grounded_question_rate", comparison: "Grup A ve Grup F (deterministik iz yeniden oynatımı); canlı: Grup E vs Grup B", requiresLiveBaselineComparison: false },
  { id: "H8", name: "Computational Trade-off", statementTr: "SADE yerel işlem süresi ve kullanıcı onay adımları açısından ölçülebilir bir maliyet/ödünleşim getirir.", primaryMetric: "operational.latency_p95_ms", secondaryMetric: "operational.api_failure_rate", comparison: "Grup A (yerel p95 gecikme) ve Grup E vs Grup B (canlı gecikme/maliyet ödünleşimi)", requiresLiveBaselineComparison: false }
]);

export const FAILURE_TAXONOMY = Object.freeze([
  "semantic_extraction_failure",
  "attribution_failure",
  "context_failure",
  "quantifier_failure",
  "formalization_failure",
  "formal_reasoning_failure",
  "fuzzy_modeling_failure",
  "argument_classification_failure",
  "strategy_selection_failure",
  "natural_language_realization_failure",
  "dialogue_delivery_failure",
  "trace_verification_failure",
  "revision_handling_failure",
  "unsupported_capability",
  "ambiguous_gold_label",
  "dataset_defect",
  "provider_failure",
  "resource_limit_failure",
  "evaluation_harness_failure"
]);

export function buildExperimentConfig(overrides = {}) {
  const cfg = {
    configVersion: EXPERIMENT_CONFIG_VERSION,
    seed: overrides.seed ?? DEFAULT_RANDOM_SEED,
    liveOptIn: Boolean(overrides.live),
    httpBudget: Number(overrides.budget) || DEFAULT_LIVE_HTTP_BUDGET,
    pinnedGeminiModel: overrides.model || process.env.GEMINI_MODEL || "gemini-2.5-flash",
    generationConfig: {
      temperature: 0.1,
      topP: 0.95,
      maxOutputTokens: 1024
    },
    groups: overrides.groups || ["A", "F"],
    datasetPath: overrides.datasetPath || "datasets/tr-scientific-v1.json"
  };
  cfg.configHash = crypto.createHash("sha256").update(JSON.stringify(cfg)).digest("hex");
  return cfg;
}
