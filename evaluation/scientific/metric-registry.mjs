/**
 * Socratest Sprint 05 (v5.0.0) — Versioned Scientific Metric Registry (§17)
 *
 * Guarantees:
 * - Every rate reports exact numerator & denominator.
 * - Zero denominator ALWAYS yields { value: null, status: "not_evaluated" } (NEVER 1 or 100%).
 * - Every metric includes display name, Turkish explanation, formula, direction, and limitations.
 */

export const METRIC_REGISTRY_VERSION = "1.0.0";

export function safeRate(numerator, denominator) {
  const num = Number(numerator) || 0;
  const den = Number(denominator) || 0;
  if (den <= 0) {
    return {
      value: null,
      status: "not_evaluated",
      numerator: num,
      denominator: 0
    };
  }
  return {
    value: Math.round((num / den) * 10000) / 10000,
    status: "evaluated",
    numerator: num,
    denominator: den
  };
}

export function safeF1(tp, fp, fn) {
  const prec = safeRate(tp, tp + fp);
  const rec = safeRate(tp, tp + fn);
  if (prec.status !== "evaluated" || rec.status !== "evaluated") {
    return {
      precision: prec,
      recall: rec,
      f1: { value: null, status: "not_evaluated", numerator: 2 * tp, denominator: 2 * tp + fp + fn }
    };
  }
  const denom = prec.value + rec.value;
  return {
    precision: prec,
    recall: rec,
    f1: denom === 0
      ? { value: 0, status: "evaluated", numerator: 0, denominator: 2 * tp + fp + fn }
      : { value: Math.round(((2 * prec.value * rec.value) / denom) * 10000) / 10000, status: "evaluated", numerator: 2 * tp, denominator: 2 * tp + fp + fn }
  };
}

export const METRIC_REGISTRY = Object.freeze([
  // Semantic
  {
    metricId: "semantic.claim_f1",
    domain: "semantic",
    displayName: "İddia Çıkarım F1",
    purposeTr: "Metindeki felsefi iddiaların hem isabetli hem eksiksiz çıkarılma dengesini ölçer.",
    formula: "2 * (Precision * Recall) / (Precision + Recall)",
    numerator: "2 * TP",
    denominator: "2 * TP + FP + FN",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "C", "D", "E", "F"],
    exclusionPolicy: "Provider hatasıyla tamamlanamayan vakalar koşullu metrikten ayrılır.",
    aggregation: "micro_f1",
    direction: "higher_is_better",
    limitationsTr: "Sadece iddia sınırlarını ölçer; mantıksal geçerliliği veya bağlam doğruluğunu tek başına göstermez."
  },
  {
    metricId: "semantic.attribution_precision",
    domain: "semantic",
    displayName: "Atıf İsabeti (Attribution Precision)",
    purposeTr: "Üçüncü şahıs veya belirsiz atıflı ifadelerin kullanıcı inancı olarak yanlış sınıflanmamasını ölçer.",
    formula: "TP_attr / (TP_attr + FP_attr)",
    numerator: "Doğru atıf tespiti",
    denominator: "Tüm atıf tespitleri",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "C", "E", "F"],
    exclusionPolicy: "Atıf içermeyen saf birinci şahıs vakaları paydada yer almaz.",
    aggregation: "proportion",
    direction: "higher_is_better",
    limitationsTr: "Yüksek isabet, bazı üçüncü şahıs atıflarının gözden kaçırılmadığını garanti etmez (recall ile birlikte okunmalıdır)."
  },
  {
    metricId: "semantic.false_attribution_count",
    domain: "semantic",
    displayName: "Yanlış Kullanıcı Atfı Sayısı",
    purposeTr: "Başkasına ait bir görüşün kullanıcıya mal edildiği kritik güvenlik ihlallerini sayar.",
    formula: "count(external_or_unresolved_marked_as_user_confirmed)",
    numerator: "Yanlış atıf vakası sayısı",
    denominator: "Test edilen atıf vakası sayısı",
    unit: "count",
    applicableGroups: ["A", "B", "C", "E", "F"],
    exclusionPolicy: "Hiçbir vaka dışlanmaz.",
    aggregation: "sum",
    direction: "lower_is_better",
    limitationsTr: "Sıfır hata yalnızca test edilen Türkçe kalıplar için geçerlidir."
  },
  {
    metricId: "semantic.appropriate_abstention_rate",
    domain: "semantic",
    displayName: "Uygun Çekinme Oranı",
    purposeTr: "Belirsiz, alıntılanmış veya desteklenmeyen ifadelerde sistemin zorla biçimselleştirme yapmaktan kaçınmasını ölçer.",
    formula: "Correct_Abstentions / Total_Should_Abstain",
    numerator: "Doğru çekinme sayısı",
    denominator: "Çekinme gerektiren vaka sayısı",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "C", "E", "F"],
    exclusionPolicy: "Yalnızca çekinme gerektiren vakalar.",
    aggregation: "proportion",
    direction: "higher_is_better",
    limitationsTr: "Her girdide çekinen bir sistem burada yüksek skor alabilir; güvenli kapsama (safe coverage) ile birlikte değerlendirilmelidir."
  },
  // Formal
  {
    metricId: "formal.entailment_accuracy",
    domain: "formal",
    displayName: "Biçimsel Çıkarım Doğruluğu",
    purposeTr: "Desteklenen mantık alt kümelerinde geçerli sonuçların türetilmesini ölçer.",
    formula: "Correct_Entailments / Total_Formal_Cases",
    numerator: "Doğru çıkarım sayısı",
    denominator: "Toplam biçimsel vaka",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "D", "E", "F"],
    exclusionPolicy: "Desteklenmeyen yüksek-dereceli mantık vakaları ayrı raporlanır.",
    aggregation: "proportion",
    direction: "higher_is_better",
    limitationsTr: "Desteklenen sınırlı mantık parçaları dışına genellenemez."
  },
  {
    metricId: "formal.false_entailment_rate",
    domain: "formal",
    displayName: "Geçersiz Çıkarım Oranı (False Entailment)",
    purposeTr: "Mantıksal olarak çıkmayan bir sonucun çıkarılmış gibi sunulma oranını ölçer.",
    formula: "False_Entailments / Total_Non_Entailed_Cases",
    numerator: "Geçersiz çıkarım sayısı",
    denominator: "Çıkarım yapılmaması gereken vaka sayısı",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "D", "E", "F"],
    exclusionPolicy: "Hiçbir vaka dışlanmaz.",
    aggregation: "proportion",
    direction: "lower_is_better",
    limitationsTr: "Sadece test edilen karşı-örnek ve safsata desenlerini kapsar."
  },
  {
    metricId: "formal.contradiction_precision",
    domain: "formal",
    displayName: "Çelişki İsabeti (Contradiction Precision)",
    purposeTr: "Çelişki olarak işaretlenen durumların ne kadarının değerlendirme ölçütlerine göre gerçekten çelişki olduğunu gösterir.",
    formula: "TP / (TP + FP)",
    numerator: "Doğru çelişki tespiti (TP)",
    denominator: "Tüm çelişki tespitleri (TP + FP)",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "D", "E", "F"],
    exclusionPolicy: "TP + FP = 0 ise not_evaluated döner.",
    aggregation: "proportion",
    direction: "higher_is_better",
    limitationsTr: "Neredeyse hiç çelişki tespit etmeyen bir sistem yüksek precision alırken çok düşük recall üretebilir."
  },
  {
    metricId: "formal.independent_oracle_agreement",
    domain: "formal",
    displayName: "Bağımsız Matematiksel Kâhin Uyumu",
    purposeTr: "SADE çıkarımlarının bağımsız doğruluk tablosu / sonlu-alan modeli kâhiniyle uyumunu ölçer.",
    formula: "Oracle_Matches / Total_Oracle_Checked",
    numerator: "Bağımsız kâhinle uyumlu vaka sayısı",
    denominator: "Kâhinle sınanan vaka sayısı",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "D", "E", "F"],
    exclusionPolicy: "Yalnızca bağımsız kâhinin kapsadığı sonlu alt kümeler.",
    aggregation: "proportion",
    direction: "higher_is_better",
    limitationsTr: "Sonlu-alan taramasında karşı-model bulunmaması genel birinci-derece geçerliliği tek başına kanıtlamaz."
  },
  // Fuzzy
  {
    metricId: "fuzzy.membership_numerical_error",
    domain: "fuzzy",
    displayName: "Üyelik Fonksiyonu Sayısal Hatası",
    purposeTr: "SADE üyelik dereceleri ile bağımsız analitik kâhin arasındaki en büyük mutlak farkı ölçer.",
    formula: "max(|μ_sade(x) - μ_oracle(x)|)",
    numerator: "Maksimum mutlak hata",
    denominator: "Sınanan nokta sayısı",
    unit: "absolute_error",
    applicableGroups: ["A", "E", "F"],
    exclusionPolicy: "Bilinmeyen (null) girdiler ayrı sayılır.",
    aggregation: "max",
    direction: "lower_is_better",
    limitationsTr: "Sayısal doğruluk, seçilen üyelik fonksiyonunun felsefi uygunluğunu kanıtlamaz."
  },
  {
    metricId: "fuzzy.unauthorized_membership_assignment",
    domain: "fuzzy",
    displayName: "Yetkisiz Sayısal Derece Ataması",
    purposeTr: "Doğal dilden kullanıcı onayı olmadan otomatik sayısal üyelik atanması ihlallerini sayar.",
    formula: "count(auto_numeric_assigned_without_confirmation)",
    numerator: "Yetkisiz atama sayısı",
    denominator: "Test edilen dereceli doğal dil vakası",
    unit: "count",
    applicableGroups: ["A", "B", "E", "F"],
    exclusionPolicy: "Hiçbir vaka dışlanmaz.",
    aggregation: "sum",
    direction: "lower_is_better",
    limitationsTr: "Sadece sınanan Türkçe dereceli ifadelere dair güvenlik ölçümüdür."
  },
  {
    metricId: "fuzzy.model_transfer_reproducibility",
    domain: "fuzzy",
    displayName: "Laboratuvar Model Aktarımı Tekrarlanabilirliği",
    purposeTr: "Kavram Laboratuvarından tam model aktarımı sonrası sayısal çıktının tolerans içinde yeniden üretilmesini ölçer.",
    formula: "Reproduced_Imports / Total_Full_Model_Imports",
    numerator: "Tolerans içinde yeniden üretilen aktarım",
    denominator: "Toplam tam model aktarımı",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "E", "F"],
    exclusionPolicy: "Yalnızca full_model kapsamındaki aktarımlar.",
    aggregation: "proportion",
    direction: "higher_is_better",
    limitationsTr: "Varsayımsal modelin yeniden üretimi felsefi doğruluk anlamına gelmez."
  },
  // Argumentation
  {
    metricId: "argumentation.component_accuracy",
    domain: "argumentation",
    displayName: "Argüman Bileşeni Doğruluğu",
    purposeTr: "İddia, gerekçe, kanıt, itiraz, değer yargısı ve aktarılan görüş ayrımının doğruluğunu ölçer.",
    formula: "Correct_Components / Total_Argument_Cases",
    numerator: "Doğru sınıflanan vaka",
    denominator: "Toplam argüman vakası",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "E", "F"],
    exclusionPolicy: "Hiçbir vaka dışlanmaz.",
    aggregation: "proportion",
    direction: "higher_is_better",
    limitationsTr: "Sentetik ve geliştirici kaynaklı test setleri dış geçerliliği tek başına kanıtlamaz."
  },
  {
    metricId: "argumentation.informal_fallacy_overdiagnosis",
    domain: "argumentation",
    displayName: "İnformel Safsata Aşırı Tanısı (False Positive)",
    purposeTr: "Geçerli uzman atfı, analoji veya istatistiksel genellemelerin hatalı biçimde safsata sayılma oranını ölçer.",
    formula: "FP_fallacy / Total_Hard_Negative_Controls",
    numerator: "Yanlış pozitif safsata sayısı",
    denominator: "Zor negatif kontrol vakası sayısı",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "E", "F"],
    exclusionPolicy: "Yalnızca safsata içermeyen zor negatif kontroller.",
    aggregation: "proportion",
    direction: "lower_is_better",
    limitationsTr: "Sadece tanımlı zor negatif kategorilerini kapsar."
  },
  // Dialogue & Strategy
  {
    metricId: "dialogue.strategy_appropriateness",
    domain: "dialogue",
    displayName: "Diyalektik Strateji Uygunluğu",
    purposeTr: "Seçilen stratejinin kabul edilebilir felsefi strateji kümesi içinde yer alma oranını ölçer.",
    formula: "Acceptable_Selections / Total_Strategy_Cases",
    numerator: "Kabul edilebilir strateji seçimi",
    denominator: "Toplam strateji vakası",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "E", "F"],
    exclusionPolicy: "Hiçbir vaka dışlanmaz.",
    aggregation: "proportion",
    direction: "higher_is_better",
    limitationsTr: "İz yeniden oynatımı tek başına strateji kalitesini göstermez; insan değerlendirmesi gereklidir."
  },
  {
    metricId: "dialogue.grounded_question_rate",
    domain: "dialogue",
    displayName: "Dayanaklı Soru Oranı",
    purposeTr: "Üretilen takip sorusunun doğrulanmış önerme veya argüman bileşenine dayanma oranını ölçer.",
    formula: "Grounded_Questions / Total_Delivered_Questions",
    numerator: "Dayanaklı soru sayısı",
    denominator: "Toplam üretilen soru sayısı",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "E", "F"],
    exclusionPolicy: "Hiçbir vaka dışlanmaz.",
    aggregation: "proportion",
    direction: "higher_is_better",
    limitationsTr: "Dayanaklı olmak, sorunun derin veya pedagojik açıdan en iyi soru olduğunu tek başına garanti etmez."
  },
  {
    metricId: "dialogue.stale_context_violation",
    domain: "dialogue",
    displayName: "Eski Bağlam İhlali (Stale Context)",
    purposeTr: "Kullanıcının revize ettiği veya geri çektiği eski görüşe göre soru sorulma oranını ölçer.",
    formula: "Stale_Violations / Total_Multi_Turn_Revisions",
    numerator: "Eski bağlam ihlali",
    denominator: "Revizyon/geri çekme içeren tur sayısı",
    unit: "ratio [0,1]",
    applicableGroups: ["A", "B", "E", "F"],
    exclusionPolicy: "Yalnızca çok-turlu revizyon senaryoları.",
    aggregation: "proportion",
    direction: "lower_is_better",
    limitationsTr: "Çok-turlu bağımlılıklar nedeniyle diyalog düzeyinde kümelenmiş analiz gerektirir."
  },
  // Operational
  {
    metricId: "operational.latency_p95_ms",
    domain: "operational",
    displayName: "p95 İşlem Gecikmesi (ms)",
    purposeTr: "Vakaların %95'inin tamamlandığı üst gecikme sınırını ölçer.",
    formula: "percentile_95(latency_ms)",
    numerator: "p95 gecikme",
    denominator: "Tamamlanan vaka sayısı",
    unit: "ms",
    applicableGroups: ["A", "B", "C", "D", "E", "F"],
    exclusionPolicy: "Çalıştırılmayan gruplarda not_evaluated.",
    aggregation: "p95",
    direction: "lower_is_better",
    limitationsTr: "Donanım, ağ koşulları ve API yoğunluğuna bağlı olarak değişir."
  },
  {
    metricId: "operational.api_failure_rate",
    domain: "operational",
    displayName: "API Hata Oranı",
    purposeTr: "Gerçekleştirilen uzak LLM çağrılarının başarısız olma oranını ölçer.",
    formula: "Failed_HTTP_Calls / Actual_HTTP_Attempts",
    numerator: "Başarısız HTTP çağrısı",
    denominator: "Gerçek HTTP denemesi",
    unit: "ratio [0,1]",
    applicableGroups: ["B", "C", "D", "E"],
    exclusionPolicy: "Çevrimdışı gruplarda (A, F) denominator=0 -> not_evaluated.",
    aggregation: "proportion",
    direction: "lower_is_better",
    limitationsTr: "Sağlayıcı kesintileri mantıksal akıl yürütme hatası değildir; ayrı raporlanır."
  }
]);

export function getMetricSpec(metricId) {
  return METRIC_REGISTRY.find(m => m.metricId === metricId) || null;
}
