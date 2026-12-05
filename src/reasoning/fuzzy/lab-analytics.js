/**
 * Socratest Sprint 04 — Guided Concept Laboratory Deterministic Analytics
 *
 * Powers §6.4 Dynamic Cause-and-Effect Explanations, §6.6 Operator Comparison,
 * §6.7 One-at-a-Time Sensitivity Analysis, §6.8 Real Strategy Engine Decision Impact Preview,
 * and §6.9 Technical Glossary — 100% local, deterministic, zero network calls,
 * and 100% isolated from active user dialogue state.
 */
import { OPERATOR_FAMILIES } from "./operators.js";
import { roundFuzzy } from "./model.js";
import { selectSocraticStrategy } from "../../strategy/engine.js";

export function compareOperatorFamilies(valA, valB, labelA = "Ölçüt A", labelB = "Ölçüt B") {
  const a = Math.max(0, Math.min(1, Number(valA) || 0));
  const b = Math.max(0, Math.min(1, Number(valB) || 0));
  const minVal = roundFuzzy(OPERATOR_FAMILIES.min_max.and(a, b));
  const prodVal = roundFuzzy(OPERATOR_FAMILIES.product.and(a, b));
  const lukVal = roundFuzzy(OPERATOR_FAMILIES.lukasiewicz.and(a, b));

  return {
    inputs: { [labelA]: roundFuzzy(a), [labelB]: roundFuzzy(b) },
    comparisons: [
      {
        familyId: "min_max",
        nameTr: "Minimum (Zadeh)",
        formula: "AND(a, b) = min(a, b)",
        result: minVal,
        explanationTr: "En düşük dereceye sahip ölçüt birleşik sonucu belirler."
      },
      {
        familyId: "product",
        nameTr: "Product (Çarpım)",
        formula: "AND(a, b) = a × b",
        result: prodVal,
        explanationTr: "Her iki koşuldaki eksiklik birleşik sonucu birlikte etkiler."
      },
      {
        familyId: "lukasiewicz",
        nameTr: "Łukasiewicz",
        formula: "AND(a, b) = max(0, a + b − 1)",
        result: lukVal,
        explanationTr: "İki derecenin toplamı 1'i aşmadığında birleşik üyelik sıfır olur."
      }
    ],
    noteTr: "Hiçbir matematiksel operatör nesnel olarak üstün felsefi yaklaşım değildir; her biri ölçütlerin nasıl etkileştiğine dair farklı bir modelleme varsayımıdır."
  };
}

export function computeDynamicCauseEffect(prev, curr) {
  const opId = curr.operatorFamily || "min_max";
  const fam = OPERATOR_FAMILIES[opId] || OPERATOR_FAMILIES.min_max;
  const prevA = roundFuzzy(prev.valueA);
  const prevB = roundFuzzy(prev.valueB);
  const currA = roundFuzzy(curr.valueA);
  const currB = roundFuzzy(curr.valueB);
  const labelA = curr.labelA || "Düşünsel Özgürlük";
  const labelB = curr.labelB || "Ekonomik Özgürlük";

  const prevResult = roundFuzzy(fam.and(prevA, prevB));
  const currResult = roundFuzzy(fam.and(currA, currB));
  const diff = roundFuzzy(currResult - prevResult);

  let limitingCriterion = "eşit";
  if (currA < currB) limitingCriterion = labelA;
  else if (currB < currA) limitingCriterion = labelB;

  let prevLimiting = "eşit";
  if (prevA < prevB) prevLimiting = labelA;
  else if (prevB < prevA) prevLimiting = labelB;

  let mathExplanationTr = "";
  if (opId === "min_max") {
    if (limitingCriterion !== prevLimiting && prevLimiting !== "eşit" && limitingCriterion !== "eşit") {
      mathExplanationTr = `${prevLimiting} artık sınırlayıcı ölçüt değil. Minimum operatöründe birleşik sonucu artık ${limitingCriterion} (${Math.min(currA, currB)}) belirliyor.`;
    } else if (diff !== 0) {
      mathExplanationTr = `Minimum operatörü kullanıldığı için birleşik koşulun üyelik derecesini daha az karşılanan ölçüt (${limitingCriterion}) belirliyor. Sonuç ${diff > 0 ? "+" : ""}${diff} değişerek ${currResult} oldu.`;
    } else {
      mathExplanationTr = `Minimum operatöründe sınırlayıcı ölçüt (${limitingCriterion}) değişmediği için birleşik sonuç ${currResult} düzeyinde sabit kaldı.`;
    }
  } else if (opId === "product") {
    mathExplanationTr = `Çarpım (Product) operatöründe her iki ölçütün derecesi birlikte etki eder (${currA} × ${currB} = ${currResult}; değişim: ${diff >= 0 ? "+" : ""}${diff}).`;
  } else {
    mathExplanationTr = `Łukasiewicz operatöründe birleşik sonuç max(0, ${currA} + ${currB} − 1) = ${currResult} olarak hesaplandı (değişim: ${diff >= 0 ? "+" : ""}${diff}).`;
  }

  const philosophicalInterpretationTr =
    Math.abs(currA - currB) >= 0.35
      ? `${labelA} (${currA}) ile ${labelB} (${currB}) arasında belirgin bir dereceli gerilim var; bu durum iki ölçütün birbirini telafi edip edemeyeceği sorusunu öne çıkarır.`
      : `İki ölçüt birbirine yakın düzeyde (${currA} ve ${currB}); bu durumda tartışma hangi eşik düzeyinin yeterli sayılacağı sorusuna yönelir.`;

  return {
    previousInput: { [labelA]: prevA, [labelB]: prevB },
    currentInput: { [labelA]: currA, [labelB]: currB },
    previousResult: prevResult,
    currentResult: currResult,
    numericalDifference: diff,
    operatorFamily: opId,
    affectedRules: curr.affectedRules || ["combined_criterion_rule"],
    limitingCriterion,
    mathematicalExplanationTr: mathExplanationTr,
    philosophicalInterpretationTr
  };
}

export function runSensitivityAnalysis({ valueA, valueB, labelA = "Düşünsel Özgürlük", labelB = "Ekonomik Özgürlük", operatorFamily = "min_max", delta = 0.1 }) {
  const fam = OPERATOR_FAMILIES[operatorFamily] || OPERATOR_FAMILIES.min_max;
  const a = Math.max(0, Math.min(1, Number(valueA) || 0));
  const b = Math.max(0, Math.min(1, Number(valueB) || 0));
  const base = roundFuzzy(fam.and(a, b));

  const aPlus = Math.min(1, roundFuzzy(a + delta));
  const bPlus = Math.min(1, roundFuzzy(b + delta));
  const resA = roundFuzzy(fam.and(aPlus, b));
  const resB = roundFuzzy(fam.and(a, bPlus));

  const dA = roundFuzzy(aPlus - a);
  const dB = roundFuzzy(bPlus - b);
  const sensA = dA > 0 ? roundFuzzy((resA - base) / dA) : 0;
  const sensB = dB > 0 ? roundFuzzy((resB - base) / dB) : 0;

  const limitingCriterion = a < b ? labelA : (b < a ? labelB : "eşit");

  return {
    method: "one_at_a_time_local",
    operatorFamily,
    delta,
    baseline: { [labelA]: roundFuzzy(a), [labelB]: roundFuzzy(b), result: base },
    variations: [
      {
        parameter: labelA,
        heldConstant: labelB,
        before: roundFuzzy(a),
        after: aPlus,
        beforeResult: base,
        afterResult: resA,
        deltaResult: roundFuzzy(resA - base),
        localSensitivity: sensA
      },
      {
        parameter: labelB,
        heldConstant: labelA,
        before: roundFuzzy(b),
        after: bPlus,
        beforeResult: base,
        afterResult: resB,
        deltaResult: roundFuzzy(resB - base),
        localSensitivity: sensB
      }
    ],
    limitingCriterion,
    alternativeModels: compareOperatorFamilies(a, b, labelA, labelB).comparisons,
    caveatTr: "Duyarlılık analizi sırasında diğer parametreler sabit tutulur. Yerel duyarlılık yalnızca bu model içindeki matematiksel bağımlılığı gösterir; tüm değer aralıklarına genellenemez ve gerçek dünyadaki nedenselliği kanıtlamaz."
  };
}

/**
 * §6.8 Socratic Decision Impact Preview — runs the REAL deterministic strategy engine
 * in a completely isolated sandbox snapshot without touching any active session state.
 */
export function computeDecisionImpactPreview({ conceptId = "özgürlük", valueA = 0.85, valueB = 0.35, labelA = "Düşünsel Özgürlük", labelB = "Ekonomik Özgürlük", operatorFamily = "min_max" }) {
  const a = Math.max(0, Math.min(1, Number(valueA) || 0));
  const b = Math.max(0, Math.min(1, Number(valueB) || 0));
  const diff = Math.abs(a - b);
  const hasTension = diff >= 0.35;

  const simulatedFuzzy = {
    conflicts: hasTension
      ? [{
          conflictType: "graded_tension",
          conceptId,
          degrees: [roundFuzzy(a), roundFuzzy(b)],
          difference: roundFuzzy(diff),
          isClassicalContradiction: false
        }]
      : [],
    evaluations: [{
      status: "complete",
      conceptId,
      trace: { inferenceId: "lab_sim_trace", contextId: "lab_sandbox" }
    }]
  };

  const strategyResult = selectSocraticStrategy({
    fuzzy: simulatedFuzzy,
    activeTopic: conceptId,
    dialogueTurnId: "lab_preview",
    reasoningSnapshotRevision: 0
  });

  return {
    isSandboxSimulation: true,
    affectsActiveDialogue: false,
    affectsGlobalPolicy: false,
    conceptId,
    operatorFamily,
    tensionStatus: hasTension ? "graded_tension_present" : "graded_tension_low",
    tensionLabelTr: hasTension ? "Dereceli gerilim mevcut" : "Dereceli gerilim düşük / dengeli",
    selectedStrategy: strategyResult.selected?.strategyType || null,
    selectedStrategyLabelTr: strategyResult.selected?.strategyLabelTr || "",
    candidateQuestionTr: strategyResult.selected?.questionText || "",
    rationaleTr: strategyResult.selected?.rationale || "",
    traceVerified: strategyResult.traceVerified,
    noteTr: "Bu önizleme gerçek deterministik strateji motoruyla izole bir kum havuzunda üretilir; aktif diyaloğunuzu veya SADE politikalarını değiştirmez."
  };
}

export const CONCEPT_LAB_GLOSSARY = Object.freeze([
  { term: "Fuzzy set (Bulanık küme)", descTr: "Elemanların yalnızca 0 veya 1 değil, 0 ile 1 arasında dereceli olarak üye olabildiği küme.", exampleTr: "'Yüksek özerklik' keskin bir sınır yerine dereceli bir geçişle tanımlanır." },
  { term: "Membership degree (Üyelik derecesi)", descTr: "Bir gözlemin belirli bir bulanık kümeye ne ölçüde ait olduğunu gösteren [0,1] değeri. Olasılık değildir.", exampleTr: "Özerklik 8/10 için 'yüksek' üyelik derecesi 0.75 olabilir." },
  { term: "Membership function (Üyelik fonksiyonu)", descTr: "Girdi değerini [0,1] aralığındaki üyelik derecesine eşleyen matematiksel eğri.", exampleTr: "Üçgen (triangular), yamuk (trapezoidal) veya Gaussian eğrisi." },
  { term: "Linguistic variable (Dilbilimsel değişken)", descTr: "Değerleri sayılar yerine 'düşük', 'orta', 'yüksek' gibi terimler olan değişken.", exampleTr: "'Özgürlük' değişkeninin 'düşük', 'kısmi', 'yüksek' terimleri." },
  { term: "Linguistic hedge (Dilbilimsel pekiştireç)", descTr: "Üyelik eğrisini daraltan ('çok': μ²) veya genişleten ('kısmen': √μ) modelleme operatörü.", exampleTr: "'Çok özgür' ifadesinin matematiksel konsantrasyon kuralı." },
  { term: "T-norm", descTr: "Bulanık VE (AND) bağlacını tanımlayan operatör ailesi (Min, Product, Łukasiewicz).", exampleTr: "min(0.85, 0.35) = 0.35." },
  { term: "T-conorm", descTr: "Bulanık VEYA (OR) bağlacını tanımlayan operatör ailesi (Max, Probabilistic sum, Bounded sum).", exampleTr: "max(0.85, 0.35) = 0.85." },
  { term: "Mamdani inference", descTr: "Öncül derecelerine göre çıktı üyelik eğrilerini kırpan veya ölçekleyen kural tabanlı bulanık çıkarım.", exampleTr: "Özerklik yüksek VE baskı düşük ise özgürlük yüksek." },
  { term: "Rule activation (Kural aktivasyonu)", descTr: "Bir kuralın öncül koşullarının mevcut girdilerle ne ölçüde ateşlendiğini gösteren [0,1] değeri.", exampleTr: "α = min(0.8, 0.6) = 0.6." },
  { term: "Aggregation (Birleştirme)", descTr: "Birden fazla aktif kuralın ürettiği çıktı eğrilerinin tek bir birleşik eğride (genellikle max ile) toplanması.", exampleTr: "İki kuralın kırpılmış üçgen eğrilerinin zarfı." },
  { term: "Defuzzification (Durulaştırma)", descTr: "Birleşik bulanık çıktı eğrisinin isteğe bağlı olarak tek bir sayısal özet değere dönüştürülmesi.", exampleTr: "Ağırlık merkezi (centroid) hesabı." },
  { term: "Centroid (Ağırlık merkezi)", descTr: "Birleşik üyelik eğrisinin altındaki alanın denge noktasını veren durulaştırma yöntemi.", exampleTr: "Σ(x·μ(x)) / Σμ(x)." },
  { term: "Fuzzy trace (Bulanık çıkarım izi)", descTr: "Girdileri, üyelik değerlerini, kuralları ve çıktıyı yeniden oynatılabilir biçimde kaydeden denetim izi.", exampleTr: "Her çıkarımın revizyon ve kaynak bilgisiyle saklanması." },
  { term: "Sensitivity analysis (Duyarlılık analizi)", descTr: "Diğerleri sabitken bir parametredeki küçük değişimin model çıktısını ne kadar etkilediğini ölçme.", exampleTr: "Ekonomik özgürlük +0.10 artınca sonuç +0.10 değişiyorsa yerel duyarlılık 1.0'dır." },
  { term: "Graded tension (Dereceli gerilim)", descTr: "Bir kavramın farklı boyutlarındaki yüksek ve düşük dereceler arasındaki gerilim; klasik çelişki değildir.", exampleTr: "Düşünsel özgürlük 0.85 iken ekonomik özgürlük 0.25 olması." },
  { term: "Argument (Argüman)", descTr: "Bir iddiayı desteklemek veya incelemek üzere bir araya getirilen gerekçe ve sonuç yapısı.", exampleTr: "'İnsan özgür olmalıdır çünkü kendi kararlarından sorumludur.'" },
  { term: "Premise (Öncül)", descTr: "Bir sonuca ulaşmak için başlangıç noktası olarak kullanılan ifade.", exampleTr: "'İnsan kendi kararlarından sorumludur.'" },
  { term: "Conclusion (Sonuç)", descTr: "Öncüllerden desteklenerek veya çıkarılarak ulaşılan ana yargı.", exampleTr: "'İnsan özgür olmalıdır.'" },
  { term: "Warrant (Köprü / Dayanak İlkesi)", descTr: "Toulmin modelinde gerekçe ile iddia arasındaki bağlantıyı kuran açık veya örtük ilke.", exampleTr: "'Sorumluluk, özgürlüğü gerektirir.'" },
  { term: "Rebuttal (İstisna / İtiraz)", descTr: "Bir argümanın sonucunun geçerliliğini sınırlayan veya ona itiraz eden koşul.", exampleTr: "'Ancak bir insanın hayatını kurtarmak için gerekli olabilir.'" },
  { term: "Dialectical strategy (Diyalektik strateji)", descTr: "SADE'nin mevcut doğrulanmış bulgulara dayanarak seçtiği bir sonraki Sokratik sorgulama hedefi.", exampleTr: "Örtük varsayım doğrulama veya kavramsal eşik netleştirme." }
]);
