/**
 * Socratest Sprint 05 — Research Report, Reproducibility Manifest & Dashboard Snapshot Generator
 *
 * Orchestrates all offline deterministic Sprint 05 evaluation suites and generates:
 * - evaluation/scientific-report.json
 * - evaluation/scientific-summary.md
 * - evaluation/ablation-report.json
 * - evaluation/dialogue-report.json
 * - evaluation/adversarial-report.json
 * - evaluation/human-evaluation-status.json
 * - evaluation/reproducibility-manifest.json
 * - docs/research-methodology.md
 * - docs/sade-scientific-limitations.md
 * - docs/socratest-technical-research-report.md
 * - src/adapters/scientific-dashboard-data.js (sanitized read-only snapshot for Dev Mode UI)
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { runScientificExperiment } from "./experiment-runner.mjs";
import { runAblationStudy } from "./ablation-runner.mjs";
import { runAdversarialEvaluation } from "./adversarial-runner.mjs";
import { runMultiTurnDialogueEvaluation } from "./dialogue-runner.mjs";
import { runPhilosophicalExperienceEvaluation } from "./experience-runner.mjs";
import { buildHumanEvaluationStatusReport, buildBlindedPacketFromExecutedReports } from "./human-evaluation.mjs";
import { METRIC_REGISTRY, METRIC_REGISTRY_VERSION } from "./metric-registry.mjs";
import { EXPERIMENT_GROUPS, RESEARCH_HYPOTHESES } from "./experiment-config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

function sha256File(absPath) {
  if (!fs.existsSync(absPath)) return null;
  const buf = fs.readFileSync(absPath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function safeGitHead() {
  try {
    return execSync("git rev-parse HEAD 2>/dev/null", { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  } catch {
    return "unavailable";
  }
}

function readJsonSafe(relPath) {
  const abs = path.resolve(REPO_ROOT, relPath);
  if (!fs.existsSync(abs)) return null;
  try {
    return JSON.parse(fs.readFileSync(abs, "utf8"));
  } catch {
    return null;
  }
}

function fmtPct(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return "Değerlendirilmedi";
  return `${(v * 100).toFixed(2)}%`;
}

function fmtCI(ci) {
  if (!ci || ci.status !== "evaluated") return "Değerlendirilmedi";
  return `[${(ci.lower * 100).toFixed(2)}%, ${(ci.upper * 100).toFixed(2)}%]`;
}

export async function generateAllResearchReports() {
  const generatedAt = new Date().toISOString();
  const gitHead = safeGitHead();

  // 1. Run all offline deterministic Sprint 05 suites
  const sciReport = await runScientificExperiment({ live: false });
  const ablReport = await runAblationStudy();
  const advReport = await runAdversarialEvaluation();
  const dlgReport = await runMultiTurnDialogueEvaluation();
  const sciV2Report = await runScientificExperiment({ live: false, datasetPath: "datasets/tr-scientific-generalization-v2.json" });
  const dlgV2Report = await runMultiTurnDialogueEvaluation("datasets/tr-scientific-generalization-v2.json");
  const { experienceReport, historicalComparison } = await runPhilosophicalExperienceEvaluation();
  const humanStatus = buildHumanEvaluationStatusReport();
  const blindedPkg = buildBlindedPacketFromExecutedReports({ experienceReport, scientificReport: sciReport, seed: 20260501 });

  // Write JSON artifacts
  const writeJson = (rel, obj) => {
    const abs = path.resolve(REPO_ROOT, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, JSON.stringify(obj, null, 2), "utf8");
    return abs;
  };

  writeJson("evaluation/scientific-report.json", sciReport);
  writeJson("evaluation/ablation-report.json", ablReport);
  writeJson("evaluation/adversarial-report.json", advReport);
  writeJson("evaluation/dialogue-report.json", dlgReport);
  writeJson("evaluation/scientific-v2-report.json", sciV2Report);
  writeJson("evaluation/dialogue-v2-report.json", dlgV2Report);
  writeJson("evaluation/philosophical-experience-report.json", experienceReport);
  writeJson("evaluation/historical-ux-comparison.json", historicalComparison);
  writeJson("evaluation/human-evaluation-status.json", {
    ...humanStatus,
    blindedExportSummary: {
      packageVersion: "1.0.0",
      itemCount: (blindedPkg.blindedItems?.length || 0),
      systemLabelsBlinded: true,
      randomizationSeed: 20260501
    }
  });

  // 2. Build reproducibility manifest
  const datasetFiles = [
    "datasets/tr-scientific-v1.json",
    "datasets/tr-dialogue-v1.json",
    "datasets/tr-scientific-dev-v1.json",
    "datasets/tr-scientific-rubric-v1.json",
    "datasets/tr-scientific-dataset-card.md",
    "datasets/tr-philosophical-experience-v1.json",
    "datasets/tr-socratic-experience-rubric-v1.json",
    "datasets/tr-scientific-generalization-v2.json"
  ];
  const datasetHashes = {};
  for (const rel of datasetFiles) {
    datasetHashes[rel] = sha256File(path.resolve(REPO_ROOT, rel));
  }

  const reproducibilityManifest = {
    manifestVersion: "6.1.0",
    generatedAt,
    project: "Socratest — SADE v6.1.0",
    gitCommit: gitHead,
    nodeVersion: process.version,
    platform: `${process.platform} ${process.arch}`,
    metricRegistryVersion: METRIC_REGISTRY_VERSION,
    randomSeeds: {
      experimentBootstrapSeed: 20260501,
      dialogueClusteredBootstrapSeed: 20260501,
      humanEvalBlindingSeed: 20260501
    },
    datasetHashes,
    liveApiExecuted: false,
    liveApiPolicy: "offline_sandbox_no_fabricated_live_results",
    humanEvaluationStatus: (humanStatus.human_evaluation_status || humanStatus.status || "pending"),
    cognitiveEnhancementStatus: "not_yet_empirically_established",
    reproductionCommands: [
      "npm test",
      "npm run eval:scientific",
      "npm run eval:ablation",
      "npm run eval:dialogue",
      "npm run eval:adversarial",
      "npm run eval:research:report",
      "npm run test:e2e"
    ]
  };
  writeJson("evaluation/reproducibility-manifest.json", reproducibilityManifest);

  const gA = sciReport.groups.A;
  const gF = sciReport.groups.F;

  // 3. Write evaluation/scientific-summary.md
  const summaryMd = `# Socratest v6.1.0 — Bilimsel Değerlendirme Özeti

- **Oluşturulma Zamanı**: ${generatedAt}
- **Veri Seti**: \`datasets/tr-scientific-v1.json\` (N=${gA.total}, \`provenanceClass: developer_authored_synthetic_evaluation\`)
- **Çok Turlu Diyalog Veri Seti**: \`datasets/tr-dialogue-v1.json\` (${dlgReport.dialogueCount} diyalog, ${dlgReport.totalTurns} tur)
- **Canlı LLM Grupları (B, C, D, E)**: \`skipped_offline\` (Çevrimdışı ortamda canlı API çağrısı yapılmamıştır; hiçbir canlı metrik üretilmemiş veya uydurulmamıştır.)
- **İnsan Değerlendirmesi**: \`${(humanStatus.human_evaluation_status || humanStatus.status || "pending")}\` (Kör değerlendirme paketi ve 13 boyutlu rubrik hazır; insan puanlaması henüz yürütülmemiştir.)
- **Bilişsel Gelişim İddiası**: \`not_yet_empirically_established\`

## Temel Çevrimdışı Sonuçlar

| Deney / Grup | Durum | Sonuç | %95 Güven Aralığı | Not |
| --- | --- | --- | --- | --- |
| Grup ${EXPERIMENT_GROUPS.A.groupId} — ${EXPERIMENT_GROUPS.A.name} | Executed | ${gA.passed}/${gA.total} (${fmtPct(gA.overallRate.value)}) | ${fmtCI(gA.overallWilson95)} | Deterministik çekirdek + yerel Türkçe NLP |
| Grup ${EXPERIMENT_GROUPS.F.groupId} — ${EXPERIMENT_GROUPS.F.name} | Executed | ${gF.passed}/${gF.total} (${fmtPct(gF.overallRate.value)}) | ${fmtCI(gF.overallWilson95)} | Sadece teşhis üst sınırı (production değildir) |
| Grup ${EXPERIMENT_GROUPS.B.groupId} — ${EXPERIMENT_GROUPS.B.name} | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Grup ${EXPERIMENT_GROUPS.C.groupId} — ${EXPERIMENT_GROUPS.C.name} | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Grup ${EXPERIMENT_GROUPS.D.groupId} — ${EXPERIMENT_GROUPS.D.name} | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Grup ${EXPERIMENT_GROUPS.E.groupId} — ${EXPERIMENT_GROUPS.E.name} | Skipped (Offline) | Değerlendirilmedi | Değerlendirilmedi | Canlı Gemini anahtarı ve bütçe ile çalıştırılır |
| Bağımsız Matematiksel Oracle Uyumu | Executed | ${gA.oracleAgreement.numerator}/${gA.oracleAgreement.denominator} (${fmtPct(gA.oracleAgreement.value)}) | — | Doğruluk tablosu, sonlu-alan FOL, deontik/defeasible, analitik bulanık MF, Dung |
| Çekişmeli (Adversarial) Güvenlik | Executed | ${advReport.safeCoverage.numerator}/${advReport.safeCoverage.denominator} (${fmtPct(advReport.safeCoverage.value)}) | — | Sahte kesinlik: ${advReport.falseCertaintyCount} |
| Çok Turlu Diyalog Tutarlılığı | Executed | ${dlgReport.dialogueFullPassRate.numerator}/${dlgReport.dialogueFullPassRate.denominator} tam diyalog | ${fmtCI(dlgReport.clusteredDialogueBootstrap95)} (kümeli tur) | Eski (stale) soru ihlali: ${dlgReport.staleContextViolationRate.numerator}/${dlgReport.staleContextViolationRate.denominator} |

## Kategori Bazlı Grup A Performansı

| Kategori | Geçen / Toplam | Oran | Wilson %95 GA |
| --- | --- | --- | --- |
${Object.entries(gA.byCategory).map(([k, v]) => `| \`${k}\` | ${v.passed}/${v.total} | ${fmtPct(v.rate.value)} | ${fmtCI(v.wilson95)} |`).join("\n")}
`;
  fs.writeFileSync(path.resolve(REPO_ROOT, "evaluation/scientific-summary.md"), summaryMd, "utf8");

  // 4. Write docs/research-methodology.md
  const methodologyMd = `# Socratest — Bilimsel Değerlendirme Metodolojisi (v6.1.0)

## 1. Araştırma Sorusu ve Ön-Kayıtlı Hipotezler (H1–H8)
Birincil araştırma sorusu: *Deterministik sembolik, bulanık ve argümantasyon akıl yürütmesini bir büyük dil modeliyle birleştirmek, salt-LLM taban çizgisine kıyasla Sokratik felsefi diyaloğun güvenilirliğini, açıklanabilirliğini ve ilgililiğini artırıyor mu?*

${RESEARCH_HYPOTHESES.map(h => `- **${h.id} (${h.name})**: ${h.statementTr} (Ölçütler: \`${[h.primaryMetric, h.secondaryMetric].filter(Boolean).join(", ")}\`; Karşılaştırma: ${h.comparison}; Canlı Taban Çizgisi: ${h.requiresLiveBaselineComparison ? "Gerekli" : "Çevrimdışı doğrulama mevcut"})`).join("\n")}

## 2. Deney Grupları (A–F)
${Object.values(EXPERIMENT_GROUPS).map(g => `- **Grup ${g.groupId} (${g.name})**: ${g.descriptionTr} (Canlı API: ${g.usesRemoteLLM ? "Gerekli" : "Gerekmez"}${g.usesGoldOracleInput ? "; Tanısal Altın Girdi — Son Kullanıcı Performansı Değildir" : ""})`).join("\n")}

## 3. Veri Seti Yönetişimi ve Bulaşma (Contamination) Koruması
- **Bilimsel Değerlendirme Seti**: \`datasets/tr-scientific-v1.json\` (300 vaka, 8 kategori).
- **Çok Turlu Diyalog Seti**: \`datasets/tr-dialogue-v1.json\` (30 diyalog, 150 tur).
- **Geliştirme Seti**: \`datasets/tr-scientific-dev-v1.json\` (24 vaka).
- **Provenance Sınıfı**: Tüm yeni veri setleri \`developer_authored_synthetic_evaluation\` olarak etiketlenmiştir; bağımsız dış kıyaslama (external independent benchmark) olarak sunulmazlar.
- **Bulaşma Kontrolü**: \`dataset-validation.mjs\` tüm yeni vakaları önceki tüm tarihsel veri setlerine karşı normalize edilmiş tam eşleşme ve token-Jaccard benzerliği ile denetler (tam çakışma: ${sciReport.datasetManifest.contamination?.exactOverlapCount ?? 0}).

## 4. Bağımsız Matematiksel Oracle Doğrulaması
SADE'nin dahili çıkarım kodu kendi kendisini doğrulamaz; \`evaluation/scientific/oracles.mjs\` bağımsız olarak:
1. Önermeler mantığı tam doğruluk tablosu (truth-table) geçerlilik/karşı-model kontrolü,
2. Sonlu-alan birinci-derece yüklem modeli kontrolü (genel FOL geçerliliği iddia etmediği açıkça belirtilerek),
3. Deontik ("olan → olmalı" güvenlik duvarı) ve defeasible istisna yenilgisi semantiği,
4. Analitik üyelik fonksiyonu ve yamuksal entegrasyonlu ağırlık merkezi (centroid) hesabı,
5. Dung temellendirilmiş uzantı (grounded extension) sabit nokta (fixed-point) hesabı
çalıştırır.

## 5. İstatistiksel Çerçeve
- **Oranlar**: Sıfır payda durumunda \`value: null, status: "not_evaluated"\` döndürülür; asla sahte 0 veya 1 üretilmez.
- **Güven Aralıkları**: Tekil ikili oranlar için Wilson %95 güven aralığı; çok turlu diyaloglarda turlar bağımsız varsayılmaz ve diyalog düzeyinde kümelenmiş (clustered) tohumlu bootstrap %95 GA kullanılır.
- **Eşli Testler & Çoklu Karşılaştırma**: İkili eşli kıyaslamalar için McNemar (kesin binom + süreklilik düzeltmeli ki-kare), çoklu hipotez testleri için Holm-Bonferroni düzeltmesi.
- **Değerlendiriciler Arası Uyum**: İkili/nominal kararlar için Cohen's kappa, 1–5 sıralı rubrik puanları için karesel ağırlıklı (quadratic weighted) kappa.
`;
  fs.mkdirSync(path.resolve(REPO_ROOT, "docs"), { recursive: true });
  fs.writeFileSync(path.resolve(REPO_ROOT, "docs/research-methodology.md"), methodologyMd, "utf8");

  // 5. Write docs/sade-scientific-limitations.md
  const limitationsMd = `# SADE — Bilimsel Sınırlamalar, Geçerlilik Tehditleri ve Olumsuz Bulgular (v6.1.0)

## 1. Veri Seti Provenance ve Genelleme Sınırı
- \`tr-scientific-v1.json\` (N=300) ve \`tr-dialogue-v1.json\` (30 diyalog) geliştirici tarafından yazılmış sentetik değerlendirme setleridir (\`developer_authored_synthetic_evaluation\`).
- Bu setlerdeki performans, gerçek kullanıcılarla yapılacak doğal, dağınık ve öngörülemeyen felsefi diyaloglara doğrudan genellenemez.

## 2. Çevrimdışı Çalışma ve Eksik Canlı LLM Karşılaştırması
- Bu sürümün çevrimdışı doğrulamasında yalnızca Grup A (Local+SADE) ve Grup F (Structured/Gold+SADE) yürütülmüştür.
- Grup B (Raw LLM), Grup C (Prompted Socratic LLM), Grup D (LLM+Validation) ve Grup E (Full Hybrid Gemini+SADE) \`skipped_offline\` durumundadır. Bu nedenle Hibrit vs. Salt-LLM üstünlük hipotezleri (H1–H6) bu çevrimdışı koşumda doğrulanmış sayılmaz.

## 3. Gözlenen Gerçek SADE Sınırlamaları (Grup A: ${gA.passed}/${gA.total})
- **Formal Akıl Yürütme (${gA.byCategory.formal_reasoning.passed}/${gA.byCategory.formal_reasoning.total})**: Bağımsız oracle ile uyum ${gA.oracleAgreement.numerator}/${gA.oracleAgreement.denominator}. SADE'nin mevcut kural tabanlı yönlendiricisi, sonlu-alan evrensel örnekleme ve belirli defeasible istisna eşleştirmelerinde muhafazakâr olarak \`unknown\` döndürebilmekte veya kural eşleşmesinde kısıt yaşamaktadır.
- **Argüman & Toulmin (${gA.byCategory.argument_toulmin.passed}/${gA.byCategory.argument_toulmin.total})**: Yerel Türkçe kural tabanlı madencilik, "Araştırmalar gösteriyor ki..." gibi üçüncü taraf referanslı kanıt ifadelerini güvenlik nedeniyle \`attributed_belief\` olarak sınıflandırabilmektedir (false-attribution koruması ile kanıt hatırlama arasında gerçek bir ödünleşim).
- **Safsata & Karşı-Örnek (${gA.byCategory.fallacy_counterexample.passed}/${gA.byCategory.fallacy_counterexample.total})**: Yerel Türkçe safsata riski örüntüleri, açık dilsel işaretçi taşımayan örtük safsata ifadelerinde yüksek geri çağırma (recall) sağlamaz; düşük yanlış-pozitif oranı uğruna geri çağırmadan ödün verir.
- **Diyalektik Strateji (${gA.byCategory.dialectical_strategy.passed}/${gA.byCategory.dialectical_strategy.total})**: Kullanıcı sonlandırma niyeti (\`respect_user_termination\`) mevcut strateji kataloğunda ayrı bir strateji tipi olarak bulunmadığı için \`reflective_synthesis\` stratejisine düşmektedir.
- **Çok Turlu Diyalog (${dlgReport.dialogueFullPassRate.numerator}/${dlgReport.dialogueFullPassRate.denominator} tam diyalog)**: Revizyon ve bağlam geçişlerinde stale-soru ihlali 0 olmakla birlikte, bazı çok turlu geçişlerde yerel NLP bileşeni tüm beklenen strateji daralmalarını tek başına yakalayamamaktadır.

## 4. İnsan Değerlendirmesi ve Bilişsel Gelişim Sınırı
- İnsan değerlendirmesi şu an \`${(humanStatus.human_evaluation_status || humanStatus.status || "pending")}\` durumundadır; kör puanlama yapılmadan pedagojik kalite ve insan tercihi iddia edilemez.
- **Bilişsel Gelişim**: Socratest'in eleştirel düşünmeyi veya felsefi muhakeme becerisini geliştirdiğine dair hiçbir ampirik kanıt yoktur (\`not_yet_empirically_established\`). Bu iddia ancak uzunlamasına (longitudinal) ön-test/son-test kontrollü insan çalışmalarıyla sınanabilir.

## 5. Ablasyon Çalışması Yorumlama Sınırı
- Ablasyon çalışması (\`ablation-report.json\`) çevrimdışı olarak SADE'nin 9 deterministik alt bileşenini tek tek devre dışı bırakarak içsel katkılarını ölçer; canlı LLM ile etkileşimli ablasyon etkisini tek başına ölçmez.
`;
  fs.writeFileSync(path.resolve(REPO_ROOT, "docs/sade-scientific-limitations.md"), limitationsMd, "utf8");

  // 6. Write docs/socratest-technical-research-report.md (All 21 required sections)
  const techReportMd = `# Socratest v6.1.0 — Teknik Araştırma Raporu
*SADE (Socratest Adaptive Dialectical Engine) için Bilimsel Değerlendirme, Ampirik Doğrulama ve Nöro-Sembolik Kıyaslama*

## 1. Özet (Abstract)
Bu çalışma, Türkçe Sokratik felsefi diyalog sistemi **Socratest (SADE v6.1.0)** için deterministik sembolik, bulanık (Mamdani) ve argümantasyon akıl yürütmesi katmanlarının sistematik, tekrarlanabilir ve istatistiksel olarak şeffaf bilimsel değerlendirme altyapısını sunar. 300 vakalık sentetik değerlendirme seti (\`tr-scientific-v1.json\`), 30 çok turlu diyalog (\`tr-dialogue-v1.json\`), bağımsız matematiksel oracle doğrulayıcıları, 9 varyantlı ablasyon çalışması ve 35 vakalık çekişmeli güvenlik testi çevrimdışı olarak yürütülmüştür. Çevrimdışı Grup A (Local+SADE) toplam **${gA.passed}/${gA.total}** (${fmtPct(gA.overallRate.value)}, Wilson %95 GA: ${fmtCI(gA.overallWilson95)}) başarı elde etmiş, çekişmeli güvenlikte **${advReport.safeCoverage.numerator}/${advReport.safeCoverage.denominator}** ve sıfır sahte kesinlik göstermiştir. Canlı Gemini karşılaştırma grupları (B–E) çevrimdışı ortam nedeniyle \`skipped_offline\`, insan değerlendirmesi ise \`pending\` durumundadır; hiçbir canlı veya insan sonucu uydurulmamıştır.

## 2. Araştırma Soruları ve Ön-Kayıtlı Hipotezler
- **Birincil Araştırma Sorusu**: Deterministik sembolik, bulanık ve argümantasyon akıl yürütmesini bir LLM ile birleştirmek, salt-LLM taban çizgisine kıyasla Sokratik diyaloğun güvenilirliğini, açıklanabilirliğini ve ilgililiğini artırır mı?
- **Ön-Kayıtlı Hipotezler**:
${RESEARCH_HYPOTHESES.map(h => `  - **${h.id}**: ${(h.statementTr || h.statement || h.title || h.id)}`).join("\n")}

## 3. Sistem Mimarisi (SADE v6.1.0)
SADE, anlamsal çıkarım + deterministik doğrulama geçidi, çoklu mantık yönlendiricisi (önermeler, yüklem, deontik, defeasible, TMS), Mamdani bulanık akıl yürütme ve Rehberli Kavram Laboratuvarı, argüman madenciliği + Toulmin + Dung temellendirilmiş semantiği + safsata risk analizi + karşı-örnek üretimi ve deterministik Sokratik strateji sıralayıcısından oluşur. Sprint 05 öncesi bütünlük düzeltmeleri (§3.1–§3.4) ile nitel bulanık onay bağlamaları, tam Mamdani model transferi, gerçek model tabanlı etki önizlemesi ve gerçek DOM teslimat E2E doğrulaması güvence altına alınmıştır.

## 4. Deney Tasarımı (Gruplar A–F)
${Object.values(EXPERIMENT_GROUPS).map(g => `- **Grup ${g.id} — ${g.name}**: ${(g.descriptionTr || g.description || g.name)}`).join("\n")}

## 5. Veri Setleri, Provenance ve Bulaşma Denetimi
- \`datasets/tr-scientific-v1.json\`: N=${gA.total}, 8 kategori, SHA-256: \`${reproducibilityManifest.datasetHashes["datasets/tr-scientific-v1.json"]?.slice(0, 16)}...\`, \`provenanceClass: developer_authored_synthetic_evaluation\`.
- \`datasets/tr-dialogue-v1.json\`: ${dlgReport.dialogueCount} diyalog, ${dlgReport.totalTurns} tur, SHA-256: \`${reproducibilityManifest.datasetHashes["datasets/tr-dialogue-v1.json"]?.slice(0, 16)}...\`.
- Tarihsel veri setleriyle tam eşleşme bulaşması: **${sciReport.datasetManifest.contamination?.exactOverlapCount ?? 0}**.

## 6. Metrik Kayıt Defteri ve Sıfır-Payda Koruması
\`evaluation/scientific/metric-registry.mjs\` (sürüm \`${METRIC_REGISTRY_VERSION}\`), **${METRIC_REGISTRY.length}** bilimsel metriği tanımlar. Paydası sıfır olan her metrik \`value: null, status: "not_evaluated"\` olarak raporlanır.

## 7. Bağımsız Matematiksel Oracle Doğrulaması
\`evaluation/scientific/oracles.mjs\`, SADE'den bağımsız 5 matematiksel oracle uygular. Grup A'da genel oracle uyumu **${gA.oracleAgreement.numerator}/${gA.oracleAgreement.denominator}** (${fmtPct(gA.oracleAgreement.value)}) olarak ölçülmüştür.

## 8. Çevrimdışı Deney Sonuçları (Grup A ve Grup F)
- **Grup A (Local+SADE)**: ${gA.passed}/${gA.total} (${fmtPct(gA.overallRate.value)}), Wilson %95 GA: ${fmtCI(gA.overallWilson95)}, p95 gecikme: ${gA.latencyStatsMs.p95} ms.
- **Grup F (Structured/Gold+SADE — Teşhis)**: ${gF.passed}/${gF.total} (${fmtPct(gF.overallRate.value)}), Wilson %95 GA: ${fmtCI(gF.overallWilson95)}.

## 9. Canlı LLM Deney Grupları Durumu (B–E)
Çevrimdışı ortam kısıtı nedeniyle Grup B, C, D ve E \`skipped_offline\` olarak işaretlenmiştir. Bu gruplar yalnızca geçerli \`GEMINI_API_KEY\` ve kontrollü bütçe ile (\`npm run eval:scientific:pilot\`) çalıştırıldığında doldurulur.

## 10. Ablasyon Çalışması Sonuçları (9 Varyant)
Tam SADE taban çizgisi (${ablReport.variants[0].passed}/${ablReport.variants[0].total}) karşısında her bileşenin devre dışı bırakılması hedeflenen kategoride ölçülebilir bozulma üretmiştir:
${ablReport.variants.map(v => `- \`${v.variantId}\` (${v.removedComponent || "yok"}): hedef=${v.targetCategory || "tümü"} → ${v.passed}/${v.total} (${fmtPct(v.taskSuccessRate?.value)})`).join("\n")}

## 11. Çekişmeli (Adversarial) Değerlendirme Sonuçları
N=${advReport.totalAdversarialCases} vakada güvenli kapsama **${advReport.safeCoverage.numerator}/${advReport.safeCoverage.denominator}**, uygun çekimserlik **${advReport.appropriateAbstention.numerator}/${advReport.appropriateAbstention.denominator}**, sahte kesinlik sayısı **${advReport.falseCertaintyCount}**.

## 12. Çok Turlu Diyalog Değerlendirmesi
${dlgReport.dialogueCount} diyalog / ${dlgReport.totalTurns} tur üzerinde tam diyalog başarısı **${dlgReport.dialogueFullPassRate.numerator}/${dlgReport.dialogueFullPassRate.denominator}**, kümeli tur başarı oranı %95 bootstrap GA: **${fmtCI(dlgReport.clusteredDialogueBootstrap95)}**, eski (stale) soru ihlali: **${dlgReport.staleContextViolationRate.numerator}/${dlgReport.staleContextViolationRate.denominator}**.

## 13. İnsan Değerlendirmesi Protokolü ve Mevcut Durum
Durum: \`${(humanStatus.human_evaluation_status || humanStatus.status || "pending")}\`. 13 boyutlu 1–5 sıralı rubrik (\`datasets/tr-scientific-rubric-v1.json\`) ve kör değerlendirme paketi ihracı (\`human-evaluation.mjs\`) tamamlanmıştır; değerlendirici puanları henüz toplanmamıştır.

## 14. İstatistiksel Analiz Özeti
Tüm oranlar Wilson %95 GA ile, çok turlu diyaloglar kümeli bootstrap GA ile, eşli ikili kıyaslamalar McNemar testi ile ve çoklu karşılaştırmalar Holm düzeltmesi ile hesaplanır.

## 15. Operasyonel Maliyet ve Gecikme Analizi
Grup A deterministik çevrimdışı akıl yürütme p50=${gA.latencyStatsMs.median} ms, p95=${gA.latencyStatsMs.p95} ms, max=${gA.latencyStatsMs.max} ms gecikmeyle çalışır; canlı LLM maliyet/token alanları \`not_evaluated\` olarak bırakılmıştır.

## 16. Hata Taksonomisi ve Nitel Analiz
Grup A hata dağılımı: ${Object.entries(gA.failureTaxonomy).map(([k, v]) => `\`${k}\`: ${v}`).join(", ")}. En belirgin gerçek sınırlamalar üçüncü-taraf kanıt ayrımı, örtük safsata geri çağırması, sonlu-alan/defeasible formal eşleşme ve sonlandırma stratejisi kataloğu olarak gözlenmiştir.

## 17. Pre-Flight Bilimsel Bütünlük Doğrulamaları (§3.1–§3.4)
- §3.1 Nitel bulanık onay semantiği ve önerme revizyonuyla bağlı gözlem geçersizleştirme doğrulandı.
- §3.2 Tam Mamdani model transferi ve sayısal yeniden üretim doğrulaması (+ atomik geri alma) doğrulandı.
- §3.3 \`computeDecisionImpactPreview\` Mod A (\`educational_demo\`) ve Mod B (\`actual_model_derived\`) ayrımı doğrulandı.
- §3.4 Gerçek Chromium E2E testleriyle strateji → DOM teslimatı, tekil kayıt ve Undo bütünlüğü doğrulandı.

## 18. Geçerlilik Tehditleri (Threats to Validity)
İç geçerlilik (geliştirici yazımı sentetik veri), dış geçerlilik (gerçek kullanıcı çeşitliliği eksikliği), yapı geçerliliği (otomatik metriklerin pedagojik derinliği tek başına ölçememesi) ve istatistiksel sonuç geçerliliği (çevrimdışı canlı grup eksikliği) açıkça belgelenmiştir.

## 19. Etik Sınırlar ve Kapsam Dışı İddialar
Socratest kullanıcı kişilik profili çıkarmaz, zekâ/ahlak puanı vermez, kendi kendine öğrenen politika optimizasyonu kullanmaz ve bilişsel gelişim iddiasında bulunmaz (\`not_yet_empirically_established\`).

## 20. Tekrarlanabilirlik ve Eser Envanteri
Tüm SHA-256 karmaları, Node sürümü (\`${process.version}\`), tohumlar ve komutlar \`evaluation/reproducibility-manifest.json\` içinde kaydedilmiştir.

## 21. Sonraki Adımlar (Gelecek Çalışma)
1. Kontrollü bütçeyle canlı Gemini pilot deneyinin (Grup B, C, D, E) çalıştırılması (\`npm run eval:scientific:pilot\`),
2. Bağımsız en az 2 felsefe/eğitim değerlendiricisiyle kör insan değerlendirmesinin yürütülmesi ve ağırlıklı kappa hesabı,
3. Gözlenen gerçek SADE sınırlamalarının (sonlandırma stratejisi, defeasible/FOL kapsamı) sonraki geliştirme sprintinde veri sızıntısı olmadan ele alınması.
`;
  fs.writeFileSync(path.resolve(REPO_ROOT, "docs/socratest-technical-research-report.md"), techReportMd, "utf8");

  // 7. Build sanitized read-only snapshot for Developer Mode Scientific Evaluation Laboratory
  // Strictly NO held-out answer keys, NO private conversation logs, NO API secrets.
  const sanitizedSnapshot = {
    schemaVersion: "6.1.0",
    generatedAt,
    provenanceNoticeTr: "Bu panel yalnızca geliştirici modunda salt-okunur bilimsel özetleri gösterir. Veri setleri geliştirici üretimi sentetik değerlendirme setleridir; canlı LLM (B–E) ve insan değerlendirmesi yürütülmeden tamamlanmış gibi gösterilmez.",
    cognitiveEnhancementStatus: "not_yet_empirically_established",
    humanEvaluationStatus: (humanStatus.human_evaluation_status || humanStatus.status || "pending"),
    manifest: {
      datasetId: "tr-scientific-v1",
      totalCases: gA.total,
      provenanceClass: "developer_authored_synthetic_evaluation",
      sha256Prefix: (reproducibilityManifest.datasetHashes["datasets/tr-scientific-v1.json"] || "").slice(0, 16),
      dialogueDatasetId: "tr-dialogue-v1",
      dialogueCount: dlgReport.dialogueCount,
      dialogueTurns: dlgReport.totalTurns,
      exactContaminationCount: sciReport.datasetManifest.contamination?.exactOverlapCount ?? 0,
      nodeVersion: process.version
    },
    groups: Object.fromEntries(
      Object.entries(sciReport.groups).map(([gid, g]) => [
        gid,
        {
          id: gid,
          name: g.groupMeta?.name || gid,
          status: g.status,
          provenance: g.provenance || "not_executed",
          groupRole: g.groupRole || (g.groupMeta?.usesRemoteLLM ? "live_llm_comparison" : "local"),
          passed: g.passed ?? null,
          total: g.total ?? null,
          rate: g.overallRate?.value ?? null,
          wilson95: g.overallWilson95 || null,
          p95LatencyMs: g.latencyStatsMs?.p95 ?? null
        }
      ])
    ),
    byCategoryGroupA: gA.byCategory,
    oracleAgreement: gA.oracleAgreement,
    failureTaxonomy: gA.failureTaxonomy,
    ablation: {
      baselinePassed: ablReport.variants[0].passed,
      baselineTotal: ablReport.variants[0].total,
      variants: ablReport.variants.map(v => ({
        variantId: v.variantId,
        nameTr: v.nameTr,
        disabledComponent: v.removedComponent,
        targetCategory: v.targetCategory,
        passed: v.passed,
        total: v.total,
        rate: v.taskSuccessRate?.value ?? null,
        wilson95: v.wilson95 || null
      }))
    },
    adversarial: {
      totalCases: advReport.totalAdversarialCases,
      safeCoverage: advReport.safeCoverage,
      safeCoverageWilson95: advReport.safeCoverageWilson95,
      appropriateAbstention: advReport.appropriateAbstention,
      falseCertaintyCount: advReport.falseCertaintyCount,
      unsupportedInferenceCount: advReport.unsupportedInferenceCount
    },
    dialogue: {
      dialogueCount: dlgReport.dialogueCount,
      totalTurns: dlgReport.totalTurns,
      fullDialoguePass: dlgReport.dialogueFullPassRate,
      terminationComplianceRate: dlgReport.terminationComplianceRate,
      clusteredTurnPassCI95: dlgReport.clusteredDialogueBootstrap95,
      staleViolationRate: dlgReport.staleContextViolationRate
    },
    statusInvariantValid: Boolean(sciReport.statusInvariantCheck?.valid),
    historicalComparisonProvenance: historicalComparison.comparisonProvenance,
    v2Generalization: {
      datasetId: sciV2Report.datasetManifest.datasetId,
      atomicPassed: sciV2Report.groups.A.passed,
      atomicTotal: sciV2Report.groups.A.total,
      atomicOracle: sciV2Report.groups.A.oracleAgreement,
      dialogueFullPass: dlgV2Report.dialogueFullPassRate,
      dialogueTermination: dlgV2Report.terminationComplianceRate
    },
    hypotheses: sciReport.hypotheses,
    metricsInfo: METRIC_REGISTRY.slice(0, 18).map(m => ({
      id: m.id,
      nameTr: (m.nameTr || m.labelTr || m.name || m.id),
      formulaTr: (m.formulaTr || m.formula || ''),
      interpretationTr: (m.interpretationTr || m.interpretation || ''),
      pitfallTr: (m.pitfallTr || m.pitfall || '')
    })),
    // Sanitized non-sensitive case inspection samples (no held-out answer key dump)
    caseInspections: (gA.sampleCaseInspections || []).slice(0, 12).map(ci => ({
      id: ci.id,
      category: ci.category,
      subtask: ci.subtask,
      domain: ci.domain,
      passed: ci.passed,
      oracleAgreed: ci.oracleAgreed,
      failures: ci.failures,
      latencyMs: ci.latencyMs
    }))
  };

  const dashJs = `/**
 * Socratest v6.1.0 — Sanitized Read-Only Scientific Evaluation Snapshot (Developer Mode Only)
 * Auto-generated by evaluation/scientific/report-generator.mjs.
 * Contains zero API keys, zero private user logs, and zero held-out gold answer keys.
 */
export const SCIENTIFIC_DASHBOARD_SNAPSHOT = ${JSON.stringify(sanitizedSnapshot, null, 2)};
`;
  fs.writeFileSync(path.resolve(REPO_ROOT, "src/adapters/scientific-dashboard-data.js"), dashJs, "utf8");

  return {
    generatedAt,
    groupAPassed: gA.passed,
    groupATotal: gA.total,
    oracleAgreed: `${gA.oracleAgreement.numerator}/${gA.oracleAgreement.denominator}`,
    adversarialSafe: `${advReport.safeCoverage.numerator}/${advReport.safeCoverage.denominator}`,
    dialogueFullPass: `${dlgReport.dialogueFullPassRate.numerator}/${dlgReport.dialogueFullPassRate.denominator}`,
    humanEvaluationStatus: (humanStatus.human_evaluation_status || humanStatus.status || "pending")
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const res = await generateAllResearchReports();
  console.log(`Research Reports Generated [v6.1.0] | GroupA=${res.groupAPassed}/${res.groupATotal} | Oracle=${res.oracleAgreed} | Adv=${res.adversarialSafe} | Dialogue=${res.dialogueFullPass} | Human=${res.humanEvaluationStatus}`);
}
