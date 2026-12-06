/**
 * Socratest Sprint 03.5 — Turkish Linguistic Variables, Graded Modifiers & Semantic Separation
 *
 * Recognizes Turkish graded expressions (çok, az, biraz, oldukça, kısmen, büyük ölçüde,
 * son derece, yeterince, fazlasıyla, neredeyse, görece, tamamen, bir dereceye kadar)
 * while STRICTLY separating:
 * - Vagueness / graded degree ("Oldukça özgürüm", "Biraz cesurum")
 * - Epistemic uncertainty ("Belki cesurum", "Sanırım özgürüm")
 * - Behavioral frequency ("Genellikle doğru söylerim")
 * - Probability ("Yüzde 70 ihtimalle cesur")
 * - Preference / value importance ("Dürüstlüğe çok önem veririm")
 * - Normative obligation ("Her zaman dürüst olunmalıdır")
 *
 * NEVER auto-assigns a numeric membership degree (e.g. 0.75) from natural language
 * without an explicit user-confirmed linguistic term model.
 */
import { canonicalUnicodeIdentity, normalizeWhitespace, term } from "../../core/model.js";
import { applyMathematicalHedge } from "./inference.js";

export const TURKISH_GRADED_MODIFIERS = Object.freeze([
  { phrase: "tam anlamıyla değil", candidateTerm: "kısmen", hedge: "somewhat" },
  { phrase: "bir dereceye kadar", candidateTerm: "kısmen", hedge: "somewhat" },
  { phrase: "belli ölçüde", candidateTerm: "kısmen", hedge: "somewhat" },
  { phrase: "bir ölçüde", candidateTerm: "kısmen", hedge: "somewhat" },
  { phrase: "büyük oranda", candidateTerm: "yüksek", hedge: null },
  { phrase: "nispeten", candidateTerm: "görece", hedge: null },
  { phrase: "epeyce", candidateTerm: "yüksek", hedge: null },
  { phrase: "büyük ölçüde", candidateTerm: "yüksek", hedge: null },
  { phrase: "son derece", candidateTerm: "çok_yüksek", hedge: "extremely" },
  { phrase: "fazlasıyla", candidateTerm: "çok_yüksek", hedge: "very" },
  { phrase: "oldukça", candidateTerm: "yüksek", hedge: null },
  { phrase: "yeterince", candidateTerm: "yeterli", hedge: null },
  { phrase: "neredeyse", candidateTerm: "tamama_yakın", hedge: null },
  { phrase: "tamamen", candidateTerm: "tam", hedge: null },
  { phrase: "kısmen", candidateTerm: "kısmen", hedge: "somewhat" },
  { phrase: "görece", candidateTerm: "görece", hedge: null },
  { phrase: "biraz", candidateTerm: "düşük_orta", hedge: "somewhat" },
  { phrase: "çok", candidateTerm: "yüksek", hedge: "very" },
  { phrase: "az", candidateTerm: "düşük", hedge: null }
]);

export const LINGUISTIC_HEDGE_MODELS = Object.freeze({
  very: {
    id: "very",
    labelTr: "Çok (konsantrasyon)",
    formula: "μ_very(x) = (μ_A(x))²",
    isModelingConvention: true,
    noteTr: "Evrensel doğal dil anlamı değildir; seçilmiş matematiksel modelleme kuralıdır.",
    apply: (mu) => applyMathematicalHedge(mu, "very")
  },
  somewhat: {
    id: "somewhat",
    labelTr: "Biraz / Kısmen (genişletme)",
    formula: "μ_somewhat(x) = √(μ_A(x))",
    isModelingConvention: true,
    noteTr: "Evrensel doğal dil anlamı değildir; seçilmiş matematiksel modelleme kuralıdır.",
    apply: (mu) => applyMathematicalHedge(mu, "somewhat")
  },
  extremely: {
    id: "extremely",
    labelTr: "Son derece (güçlü konsantrasyon)",
    formula: "μ_extremely(x) = (μ_A(x))³",
    isModelingConvention: true,
    noteTr: "Evrensel doğal dil anlamı değildir; seçilmiş matematiksel modelleme kuralıdır.",
    apply: (mu) => applyMathematicalHedge(mu, "extremely")
  }
});

const PURE_EPISTEMIC_DOUBT_RE = /(?:^|[\s,.;:!?])(belki|sanırım|galiba|muhtemelen|emin\s+değilim|bilmiyorum|şüpheli)(?=$|[\s,.;:!?])/i;
const EPISTEMIC_UNCERTAINTY_RE = /(?:^|[\s,.;:!?])(belki|sanırım|galiba|muhtemelen|olabilir|emin\s+değilim|bilmiyorum|şüpheli)(?=$|[\s,.;:!?])/i;
const PROBABILITY_RE = /(?:%\s*\d+|yüzde\s+\d+|olasılık\w*|ihtimal\w*|şans\w*)/i;
const FREQUENCY_RE = /(?:^|[\s,.;:!?])(genellikle|çoğunlukla|sık\s+sık|bazen|nadiren|ara\s+sıra|sıkça|her\s+zaman\s+değil)(?=$|[\s,.;:!?])/i;
const VALUE_IMPORTANCE_RE = /(?:önem\s+ver|değer\s+ver|tercih\s+ed|önceliğim|benim\s+için\s+önemli)/i;
const NORMATIVE_RE = /(?:malı(?:dır|sın|yız|lar)?|meli(?:dir|sin|yiz|ler)?|zorunda(?:dır|yım|sın|yız)?|gerekir|gereklidir|yasaktır|ödevdir|ahlaken\s+zorunlu)(?=$|[\s,.;:!?])/i;
const NEGATION_RE = /(?:^|[\s,.;:!?])(değil|değildir|yok|yoktur|hiç)(?=$|[\s,.;:!?])/i;

const PHILOSOPHICAL_CONCEPT_CUES = [
  { root: "özgür", conceptId: "özgürlük", label: "Özgürlük" },
  { root: "adil", conceptId: "adalet", label: "Adalet" },
  { root: "adalet", conceptId: "adalet", label: "Adalet" },
  { root: "cesur", conceptId: "cesaret", label: "Cesaret" },
  { root: "cesaret", conceptId: "cesaret", label: "Cesaret" },
  { root: "mutlu", conceptId: "mutluluk", label: "Mutluluk" },
  { root: "erdem", conceptId: "erdem", label: "Erdem" },
  { root: "dürüst", conceptId: "dürüstlük", label: "Dürüstlük" },
  { root: "eşit", conceptId: "eşitlik", label: "Eşitlik" },
  { root: "özerk", conceptId: "özerklik", label: "Özerklik" },
  { root: "sorumlu", conceptId: "sorumluluk", label: "Sorumluluk" },
  { root: "yığın", conceptId: "yığın", label: "Yığın (Sorites)" }
];

function detectTargetConcept(normText) {
  for (const cue of PHILOSOPHICAL_CONCEPT_CUES) {
    if (normText.includes(cue.root)) {
      return { conceptId: cue.conceptId, label: cue.label };
    }
  }
  return { conceptId: "", label: "" };
}

function detectContextHint(normText) {
  if (/ekonomik/.test(normText)) return "ekonomik";
  if (/düşünce|fikir|zihinsel/.test(normText)) return "düşünsel";
  if (/siyasi|politik/.test(normText)) return "siyasi";
  if (/sosyal|toplumsal/.test(normText)) return "toplumsal";
  if (/işte|iş\s+yerinde|ofiste/.test(normText)) return "iş";
  if (/evde|ailede/.test(normText)) return "ev";
  return "genel";
}

/**
 * Analyzes a Turkish natural-language sentence for graded linguistic expressions
 * while strictly enforcing separation from epistemic uncertainty, probability,
 * behavioral frequency, value importance, and normative obligations.
 */
export function analyzeTurkishGradedExpression(text, options = {}) {
  const source = normalizeWhitespace(text || "");
  const lower = term(source);
  if (!lower) {
    return {
      isFuzzyCandidate: false,
      classification: "empty",
      detectedModifier: null,
      targetConcept: "",
      scope: "genel",
      context: "genel",
      candidateLinguisticTerm: null,
      assignedNumericValue: null,
      userConfirmationRequired: true,
      reasonTr: "Boş ifade."
    };
  }

  const concept = detectTargetConcept(lower);
  const context = options.context || detectContextHint(lower);
  const scope = options.scope || context;
  const hasNegation = NEGATION_RE.test(lower);

  // 1. Strict separation: Probability is NOT fuzzy membership
  if (PROBABILITY_RE.test(lower)) {
    return {
      isFuzzyCandidate: false,
      classification: "probability_expression",
      scalarType: "probability",
      detectedModifier: null,
      targetConcept: concept.conceptId,
      scope,
      context,
      candidateLinguisticTerm: null,
      assignedNumericValue: null,
      userConfirmationRequired: true,
      reasonTr: "Olasılık ifadesi bulanık üyelik derecesi değildir; ayrı tutulur."
    };
  }

  let preMatchedModifier = null;
  for (const mod of TURKISH_GRADED_MODIFIERS) {
    const escaped = mod.phrase.replace(/\s+/g, "\\s+");
    const re = new RegExp(`(?:^|[\\s,.;:!?()'"“”‘’])${escaped}(?=$|[\\s,.;:!?()'"“”‘’])`, "u");
    if (re.test(lower)) {
      preMatchedModifier = mod;
      break;
    }
  }

  // 2. Strict separation: Epistemic uncertainty ("Belki cesurum") is NOT vagueness ("Biraz cesurum").
  // Capacity/possibility ("olabilir") paired with an explicit graded modifier + philosophical concept
  // (e.g. "düşüncelerinde oldukça özgür olabilir") is preserved as a graded fuzzy candidate.
  if (PURE_EPISTEMIC_DOUBT_RE.test(lower) || (EPISTEMIC_UNCERTAINTY_RE.test(lower) && !(preMatchedModifier && concept.conceptId))) {
    return {
      isFuzzyCandidate: false,
      classification: "epistemic_uncertainty",
      scalarType: "epistemic_confidence",
      detectedModifier: null,
      targetConcept: concept.conceptId,
      scope,
      context,
      candidateLinguisticTerm: null,
      assignedNumericValue: null,
      userConfirmationRequired: true,
      reasonTr: "Epistemik belirsizlik (belki/sanırım) dereceli kavram üyeliği (vagueness) değildir."
    };
  }

  // 3. Strict separation: Behavioral frequency ("Genellikle doğru söylerim") is NOT direct fuzzy membership
  if (FREQUENCY_RE.test(lower)) {
    return {
      isFuzzyCandidate: false,
      classification: "behavioral_frequency",
      detectedModifier: null,
      targetConcept: concept.conceptId,
      scope,
      context,
      candidateLinguisticTerm: null,
      assignedNumericValue: null,
      userConfirmationRequired: true,
      reasonTr: "Davranış sıklığı (genellikle/çoğunlukla) doğrudan kavramsal üyelik derecesi kabul edilmez."
    };
  }

  // 4. Strict separation: Preference / value importance ("Dürüstlüğe çok önem veririm") is NOT membership
  if (VALUE_IMPORTANCE_RE.test(lower)) {
    return {
      isFuzzyCandidate: false,
      classification: "value_importance",
      scalarType: "value_importance",
      detectedModifier: null,
      targetConcept: concept.conceptId,
      scope,
      context,
      candidateLinguisticTerm: null,
      assignedNumericValue: null,
      userConfirmationRequired: true,
      reasonTr: "Değer önemi veya tercih ağırlığı, davranışın o kavrama üyelik derecesi değildir."
    };
  }

  // 5. Strict separation: Normative obligations are NOT automatically converted to fuzzy membership
  if (NORMATIVE_RE.test(lower)) {
    return {
      isFuzzyCandidate: false,
      classification: "normative_obligation",
      detectedModifier: null,
      targetConcept: concept.conceptId,
      scope,
      context,
      candidateLinguisticTerm: null,
      assignedNumericValue: null,
      userConfirmationRequired: true,
      reasonTr: "Normatif yükümlülük ifadeleri otomatik olarak bulanık üyelik derecesine dönüştürülmez."
    };
  }

  // 6. Match Turkish graded linguistic modifiers
  let matched = null;
  for (const mod of TURKISH_GRADED_MODIFIERS) {
    const escaped = mod.phrase.replace(/\s+/g, "\\s+");
    const re = new RegExp(`(?:^|[\\s,.;:!?()'"“”‘’])${escaped}(?=$|[\\s,.;:!?()'"“”‘’])`, "u");
    if (re.test(lower)) {
      matched = mod;
      break;
    }
  }

  if (!matched) {
    return {
      isFuzzyCandidate: false,
      classification: "crisp_or_ungraded",
      detectedModifier: null,
      targetConcept: concept.conceptId,
      scope,
      context,
      candidateLinguisticTerm: null,
      assignedNumericValue: null,
      userConfirmationRequired: false,
      reasonTr: "Açık bir dereceli niteleyici tespit edilmedi."
    };
  }

  const resolvedConceptId = concept.conceptId || canonicalUnicodeIdentity(source.split(/\s+/).slice(-1)[0] || "");
  const resolvedConceptLabel = concept.label || resolvedConceptId || "kavram";
  let clarificationQuestionTr = "";
  if (resolvedConceptId === "özgürlük") {
    clarificationQuestionTr = /düşünce|düşünsel/i.test(context || "")
      ? "Bir insan düşüncelerinde özgür ama ekonomik koşulları nedeniyle kısmen özgür olabilir mi?"
      : `Sence "${resolvedConceptLabel}" yalnızca var ya da yok şeklinde mi ele alınmalı, yoksa farklı koşullarda (örneğin düşünsel ve ekonomik açıdan) kısmen gerçekleşebilir mi?`;
  } else if (resolvedConceptId === "adalet") {
    clarificationQuestionTr = "Bir düzenin şeklen kurallara uygun ama sonuçları bakımından kısmen adil olması mümkün mü?";
  } else {
    clarificationQuestionTr = `"${source}" ifadesinde "${resolvedConceptLabel}" kavramının farklı bağlam veya koşullarda dereceli olarak değişebileceğini mi düşünüyorsun?`;
  }

  // NEVER auto-assign a numeric membership degree (e.g. 0.75) from natural language!
  return {
    isFuzzyCandidate: true,
    classification: "fuzzy_graded_expression",
    scalarType: "fuzzy_membership_degree",
    detectedModifier: matched.phrase,
    targetConcept: resolvedConceptId,
    targetConceptLabel: resolvedConceptLabel,
    scope,
    context,
    sourceText: source,
    hasNegation,
    candidateLinguisticTerm: hasNegation ? `değil_${matched.candidateTerm}` : matched.candidateTerm,
    suggestedHedge: matched.hedge,
    assignedNumericValue: null,
    userConfirmationRequired: true,
    clarificationQuestionTr,
    reasonTr: `"${matched.phrase}" dereceli ifadesi tespit edildi. Sayısal üyelik derecesi otomatik atanmaz; kullanıcı tarafından onaylanan kavram modeli gereklidir.`
  };
}
