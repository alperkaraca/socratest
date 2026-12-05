/**
 * Socratest Sprint 03.5 — Philosophical Vagueness Modeling & Concept Laboratory Templates
 *
 * Implements exploratory models for the 5 philosophical scenarios (§10):
 * - Scenario A: Sorites Paradox (alternative membership functions; NOT claimed as final philosophical solution)
 * - Scenario B: Freedom (multi-dimensional: intellectual, economic, political, social)
 * - Scenario C: Courage (user-defined criteria; no unconfirmed fear->courage formula)
 * - Scenario D: Justice (equality vs need fulfillment; never conflates equality with justice)
 * - Scenario E: Honesty (boundary conditions & exceptions; never converts normative obligations to fuzzy scores)
 *
 * Every template is explicitly marked `isExampleTemplate: true`, `isObjectiveMoralStandard: false`,
 * and `userConfirmed: false` until the user explicitly reviews and confirms it.
 */
import { createFuzzyConcept, createFuzzySet, createFuzzyRule, createFuzzyContext } from "./model.js";
import { evaluateMembership } from "./membership.js";

export const VAGUENESS_SCENARIO_IDS = Object.freeze([
  "sorites",
  "özgürlük",
  "cesaret",
  "adalet",
  "dürüstlük"
]);

/**
 * Scenario A — Sorites Paradox: compare alternative membership functions over grain count.
 */
export function compareSoritesModels(grainCount, customModels = null) {
  const models = customModels || [
    {
      modelId: "trapezoidal_gradual",
      label: "Yumuşak Yamuk Model (Örnek)",
      set: createFuzzySet({
        setId: "yığın__yumusak",
        conceptId: "yığın",
        label: "Yığın (Yamuk)",
        membershipFunctionType: "trapezoidal",
        membershipFunctionParameters: { a: 5, b: 50, c: 10000, d: 10000 },
        domainMin: 0,
        domainMax: 10000,
        userConfirmed: false,
        provenance: "example_model"
      })
    },
    {
      modelId: "triangular_narrow",
      label: "Dar Geçişli Parçalı Doğrusal Model (Örnek)",
      set: createFuzzySet({
        setId: "yığın__dar",
        conceptId: "yığın",
        label: "Yığın (Dar Geçiş)",
        membershipFunctionType: "piecewise_linear",
        membershipFunctionParameters: {
          points: [
            { x: 0, y: 0 },
            { x: 20, y: 0 },
            { x: 100, y: 1 },
            { x: 10000, y: 1 }
          ]
        },
        domainMin: 0,
        domainMax: 10000,
        userConfirmed: false,
        provenance: "example_model"
      })
    },
    {
      modelId: "gaussian_centered",
      label: "Gauss Geçiş Modeli (Örnek)",
      set: createFuzzySet({
        setId: "yığın__gauss",
        conceptId: "yığın",
        label: "Yığın (Gauss)",
        membershipFunctionType: "gaussian",
        membershipFunctionParameters: { mean: 100, sigma: 35 },
        domainMin: 0,
        domainMax: 10000,
        userConfirmed: false,
        provenance: "example_model"
      })
    }
  ];

  const comparisons = models.map(m => {
    const ev = evaluateMembership(m.set, grainCount, { strictDomain: false });
    return {
      modelId: m.modelId,
      label: m.label,
      mfType: m.set.membershipFunctionType,
      parameters: m.set.membershipFunctionParameters,
      membershipDegree: ev.value,
      status: ev.status
    };
  });

  return {
    scenarioId: "sorites",
    grainCount,
    comparisons,
    isExampleTemplate: true,
    isObjectivePhilosophicalSolution: false,
    epistemicNoteTr: "Farklı üyelik fonksiyonları aynı kum tanesi sayısı için farklı üyelik dereceleri üretir. Bulanık mantık kavramsal sınırları incelemek için bir modelleme aracıdır; Sorites Paradoksu'nun tek veya kesin felsefi çözümü değildir."
  };
}

/**
 * Returns exploratory Concept Laboratory templates for all 5 philosophical scenarios.
 * Templates are NEVER presented as objective moral standards.
 */
export function getConceptLabTemplates() {
  const defaultCtx = createFuzzyContext({ contextId: "genel", label: "Genel" });

  return {
    sorites: {
      scenarioId: "sorites",
      titleTr: "Sorites Paradoksu — Yığın Kavramı",
      descriptionTr: "Bir kum tanesi yığın değildir. Sayı arttıkça keskin sınır yerine alternatif üyelik eğrilerinin nasıl davrandığını karşılaştırın.",
      isExampleTemplate: true,
      isObjectiveMoralStandard: false,
      concept: createFuzzyConcept({
        conceptId: "yığın",
        label: "Yığın",
        definition: "Kum tanelerinin sayısı arttıkça oluşan dereceli kavramsal sınır (örnek model).",
        dimensions: [{ dimensionId: "tane_sayısı", label: "Tane Sayısı", description: "0–10000 arası gözlem alanı" }],
        context: defaultCtx,
        userConfirmed: false,
        provenance: "example_model",
        assumptions: ["Örnek şablondur; nesnel sınır değildir."]
      }),
      exampleSets: [
        createFuzzySet({
          setId: "yığın__yüksek",
          conceptId: "yığın",
          label: "Yığın Sayılır",
          membershipFunctionType: "trapezoidal",
          membershipFunctionParameters: { a: 5, b: 50, c: 1000, d: 1000 },
          domainMin: 0,
          domainMax: 1000,
          context: defaultCtx,
          userConfirmed: false,
          provenance: "example_model"
        })
      ],
      exampleRules: [],
      promptExampleTr: "50 kum tanesi bir yığın sayılır mı?"
    },

    "özgürlük": {
      scenarioId: "özgürlük",
      titleTr: "Özgürlük — Çok Boyutlu Kavram Analizi",
      descriptionTr: "Düşünsel, ekonomik, siyasi ve toplumsal özgürlük boyutlarını ayrı ayrı değerlendirin; sistem tek bir özgürlük tanımı dayatmaz.",
      isExampleTemplate: true,
      isObjectiveMoralStandard: false,
      concept: createFuzzyConcept({
        conceptId: "özgürlük",
        label: "Özgürlük",
        definition: "Kullanıcının kendi ölçütleriyle belirlediği çok boyutlu özgürlük çerçevesi.",
        dimensions: [
          { dimensionId: "düşünsel_özgürlük", label: "Düşünsel Özgürlük", description: "Fikir ve inanç oluşturma serbestisi" },
          { dimensionId: "ekonomik_özgürlük", label: "Ekonomik Özgürlük", description: "Maddi koşullar ve geçim bağımsızlığı" },
          { dimensionId: "siyasi_özgürlük", label: "Siyasi Özgürlük", description: "Kamusal katılım ve ifade alanı" },
          { dimensionId: "toplumsal_özgürlük", label: "Toplumsal Özgürlük", description: "Sosyal baskıdan bağımsız hareket alanı" }
        ],
        context: defaultCtx,
        userConfirmed: false,
        provenance: "example_model",
        assumptions: ["Özgürlük boyutları tek bir skora indirgenmek zorunda değildir."]
      }),
      exampleSets: [
        createFuzzySet({
          setId: "özerklik__yüksek",
          conceptId: "özerklik",
          label: "Yüksek Özerklik",
          membershipFunctionType: "trapezoidal",
          membershipFunctionParameters: { a: 5, b: 7.5, c: 10, d: 10 },
          domainMin: 0,
          domainMax: 10,
          context: defaultCtx,
          userConfirmed: false,
          provenance: "example_model"
        }),
        createFuzzySet({
          setId: "baskı__düşük",
          conceptId: "baskı",
          label: "Düşük Baskı",
          membershipFunctionType: "trapezoidal",
          membershipFunctionParameters: { a: 0, b: 0, c: 2.5, d: 5 },
          domainMin: 0,
          domainMax: 10,
          context: defaultCtx,
          userConfirmed: false,
          provenance: "example_model"
        }),
        createFuzzySet({
          setId: "özgürlük__yüksek",
          conceptId: "özgürlük",
          label: "Yüksek Özgürlük",
          membershipFunctionType: "trapezoidal",
          membershipFunctionParameters: { a: 5.5, b: 8, c: 10, d: 10 },
          domainMin: 0,
          domainMax: 10,
          context: defaultCtx,
          userConfirmed: false,
          provenance: "example_model"
        })
      ],
      exampleRules: [
        createFuzzyRule({
          ruleId: "fr_ozgurluk_ornek_1",
          label: "EĞER özerklik YÜKSEK VE baskı DÜŞÜK İSE özgürlük YÜKSEK (örnek kural)",
          connector: "AND",
          operatorFamily: "min_max",
          antecedents: [
            { conceptId: "özerklik", setId: "özerklik__yüksek", termLabel: "Yüksek" },
            { conceptId: "baskı", setId: "baskı__düşük", termLabel: "Düşük" }
          ],
          consequent: { conceptId: "özgürlük", setId: "özgürlük__yüksek", termLabel: "Yüksek" },
          context: defaultCtx,
          userConfirmed: false,
          provenance: "example_model"
        })
      ],
      promptExampleTr: "İnsan düşüncelerinde özgürdür ama ekonomik koşulları bakımından yeterince özgür değildir."
    },

    cesaret: {
      scenarioId: "cesaret",
      titleTr: "Cesaret — Korku ve Eylem Ölçütleri",
      descriptionTr: "Korkunun düzeyi ile cesaret arasında otomatik bir formül varsayılmaz; kendi cesaret ölçütlerinizi tanımlayıp test edebilirsiniz.",
      isExampleTemplate: true,
      isObjectiveMoralStandard: false,
      concept: createFuzzyConcept({
        conceptId: "cesaret",
        label: "Cesaret",
        definition: "Kullanıcının belirlediği ölçütlere göre eylem ve risk değerlendirmesi.",
        dimensions: [
          { dimensionId: "korku_düzeyi", label: "Korku Düzeyi", description: "Algılanan risk veya korku yoğunluğu" },
          { dimensionId: "doğru_eylem_kararlılığı", label: "Doğru Bildiğini Yapma", description: "İlkeye bağlı eylem derecesi" }
        ],
        context: defaultCtx,
        userConfirmed: false,
        provenance: "example_model",
        assumptions: ["Korku ile cesaret arasında doğrulanmamış otomatik matematiksel ilişki kurulmaz."]
      }),
      exampleSets: [],
      exampleRules: [],
      promptExampleTr: "Bir insan korkmasına rağmen doğru bildiği şeyi yapıyorsa cesurdur."
    },

    adalet: {
      scenarioId: "adalet",
      titleTr: "Adalet — Eşitlik ve İhtiyaç Ölçütleri",
      descriptionTr: "Eşitlik ve ihtiyaç karşılama ölçütlerini ayrı boyutlarda inceleyin; eşitlik zorunlu olarak adaletle özdeş varsayılmaz.",
      isExampleTemplate: true,
      isObjectiveMoralStandard: false,
      concept: createFuzzyConcept({
        conceptId: "adalet",
        label: "Adalet",
        definition: "Birden fazla ahlaki ölçütün (eşitlik, ihtiyaç, hakkaniyet) birlikte incelenmesi.",
        dimensions: [
          { dimensionId: "eşitlik", label: "Eşitlik", description: "Kaynak veya muamele denkliği" },
          { dimensionId: "ihtiyaç_karşılama", label: "İhtiyaç Karşılama", description: "Farklı gereksinimlere yanıt verme derecesi" }
        ],
        context: defaultCtx,
        userConfirmed: false,
        provenance: "example_model",
        assumptions: ["Eşitlik ile adalet otomatik olarak aynı kavram kabul edilmez."]
      }),
      exampleSets: [],
      exampleRules: [],
      promptExampleTr: "Bir karar eşitlik sağlıyor ama herkesin ihtiyacını aynı ölçüde karşılamıyor."
    },

    "dürüstlük": {
      scenarioId: "dürüstlük",
      titleTr: "Dürüstlük — Sınırlar, Bağlam ve İstisnalar",
      descriptionTr: "Dürüstlük kavramının bağlamsal sınırlarını inceleyin; normatif yükümlülükler otomatik bulanık skora çevrilmez.",
      isExampleTemplate: true,
      isObjectiveMoralStandard: false,
      concept: createFuzzyConcept({
        conceptId: "dürüstlük",
        label: "Dürüstlük",
        definition: "Söylem, niyet ve bağlamsal istisnalar ışığında dürüstlük sınırlarının incelenmesi.",
        dimensions: [
          { dimensionId: "açıklık", label: "Açıklık / Şeffaflık", description: "Bilgiyi gizlemeden paylaşma derecesi" },
          { dimensionId: "zarar_önleme_bağlamı", label: "Bağlamsal İstisna", description: "Başkasına zarar vermeme gibi yarışan ölçütler" }
        ],
        context: defaultCtx,
        userConfirmed: false,
        provenance: "example_model",
        assumptions: ["Normatif yükümlülükler doğrudan bulanık üyelik derecesine dönüştürülmez."]
      }),
      exampleSets: [],
      exampleRules: [],
      promptExampleTr: "Her gerçeği söylememek her zaman dürüst olmamak anlamına gelmez."
    }
  };
}
