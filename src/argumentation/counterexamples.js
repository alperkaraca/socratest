/**
 * Socratest Sprint 04.1 — Counterexample Reasoning & Bounded Propositional Countermodel Search
 *
 * Strictly separates:
 * - `formal_countermodel`: deterministic truth assignment falsifying a propositional entailment
 *   (premises all true, conclusion false), bounded by MAX_COUNTERMODEL_VARS & MAX_COUNTERMODELS.
 * - `hypothetical_counterexample` / `boundary_case` / `exception_candidate` /
 *   `context_variation` / `conceptual_thought_experiment`: ALWAYS marked `isHypothetical: true`,
 *   `provenance: "hypothetical"`, NEVER presented as verified empirical/historical fact or
 *   verdict that the user's view is wrong.
 *
 * Scope & relevance invariant:
 * - Every hypothetical counterexample explicitly names the tested assumption and preserves the
 *   generalization's subject/predicate scope.
 */
import { normalizeWhitespace } from "../core/model.js";
import { ARGUMENTATION_LIMITS } from "./model.js";

function collectPropositionalVars(ast, out = new Set()) {
  if (!ast || typeof ast !== "object") return out;
  switch (ast.type) {
    case "Proposition":
      if (ast.name) out.add(ast.name);
      break;
    case "Negation":
      collectPropositionalVars(ast.operand, out);
      break;
    case "Conjunction":
    case "Disjunction":
    case "Implication":
      collectPropositionalVars(ast.left, out);
      collectPropositionalVars(ast.right, out);
      break;
    default:
      break;
  }
  return out;
}

function evalPropositionalAst(ast, valuation) {
  if (!ast || typeof ast !== "object") return null;
  switch (ast.type) {
    case "Proposition":
      return Boolean(valuation[ast.name]);
    case "Negation": {
      const v = evalPropositionalAst(ast.operand, valuation);
      return v === null ? null : !v;
    }
    case "Conjunction": {
      const l = evalPropositionalAst(ast.left, valuation);
      const r = evalPropositionalAst(ast.right, valuation);
      return l === null || r === null ? null : (l && r);
    }
    case "Disjunction": {
      const l = evalPropositionalAst(ast.left, valuation);
      const r = evalPropositionalAst(ast.right, valuation);
      return l === null || r === null ? null : (l || r);
    }
    case "Implication": {
      const l = evalPropositionalAst(ast.left, valuation);
      const r = evalPropositionalAst(ast.right, valuation);
      return l === null || r === null ? null : (!l || r);
    }
    default:
      return null;
  }
}

export function findPropositionalCountermodels(premiseAsts = [], conclusionAst = null, options = {}) {
  const limits = { ...ARGUMENTATION_LIMITS, ...(options.limits || {}) };
  if (!conclusionAst || !Array.isArray(premiseAsts)) {
    return { status: "unsupported", countermodels: [], reason: "missing_ast" };
  }

  const vars = new Set();
  for (const p of premiseAsts) collectPropositionalVars(p, vars);
  collectPropositionalVars(conclusionAst, vars);

  const supported = (a) => {
    if (!a || typeof a !== "object") return false;
    if (a.type === "Proposition") return true;
    if (a.type === "Negation") return supported(a.operand);
    if (["Conjunction", "Disjunction", "Implication"].includes(a.type)) {
      return supported(a.left) && supported(a.right);
    }
    return false;
  };
  if (!supported(conclusionAst) || !premiseAsts.every(supported)) {
    return { status: "unsupported", countermodels: [], reason: "non_propositional_ast" };
  }

  const varList = [...vars].sort();
  if (varList.length > limits.MAX_COUNTERMODEL_VARS) {
    return {
      status: "resource_limit",
      countermodels: [],
      reason: `variable_limit_exceeded:${varList.length}>${limits.MAX_COUNTERMODEL_VARS}`
    };
  }

  const totalAssignments = 1 << varList.length;
  const countermodels = [];
  const startedAt = Date.now();

  for (let mask = 0; mask < totalAssignments; mask++) {
    if (countermodels.length >= limits.MAX_COUNTERMODELS) break;
    if (Date.now() - startedAt > limits.MAX_COMPUTATION_DURATION_MS) {
      return { status: "resource_limit", countermodels, reason: "timeout" };
    }
    const val = {};
    for (let i = 0; i < varList.length; i++) {
      val[varList[i]] = Boolean((mask >> i) & 1);
    }
    const allPremisesTrue = premiseAsts.every(p => evalPropositionalAst(p, val) === true);
    const conclusionFalse = evalPropositionalAst(conclusionAst, val) === false;
    if (allPremisesTrue && conclusionFalse) {
      countermodels.push({
        counterexampleId: `fcm_${countermodels.length + 1}`,
        counterexampleType: "formal_countermodel",
        isHypothetical: false,
        isVerifiedFormalCountermodel: true,
        provenance: "formal_truth_table",
        valuation: val,
        explanationTr: `Öncüller doğru iken sonucu yanlış kılan biçimsel karşı model bulundu: ${Object.entries(val).map(([k, v]) => `${k}=${v ? "D" : "Y"}`).join(", ")}.`
      });
    }
  }

  return {
    status: countermodels.length > 0 ? "countermodel_found" : "valid_no_countermodel",
    countermodels,
    variables: varList
  };
}

const THOUGHT_EXPERIMENT_TEMPLATES = [
  {
    match: /(?:(?:yalan|doğru(?:yu)?\s+söyle|dürüst).*?(?:hiçbir\s+koşulda|asla|her\s+zaman|her\s+durumda|mutlak\w*|kesinlikle)|(?:hiçbir\s+koşulda|asla|her\s+zaman|her\s+durumda|mutlak\w*).*?(?:yalan|doğru(?:yu)?\s+söyle|dürüst))/i,
    type: "conceptual_thought_experiment",
    concept: "dürüstlük",
    testedAssumptionTr: "Dürüstlük ilkesinin hiçbir istisna kabul etmediği varsayımı",
    promptTr: "Bir insanın hayatını kurtarmak için gerçeği gizlemenin tek seçenek olduğu varsayımsal bir durum düşünelim. Bu durumda da aynı ilkenin geçerli olduğunu düşünür müsün?"
  },
  {
    match: /(?:özgürlük|özgür).*?(?:sınırsız|mutlak|her\s+zaman|hiçbir\s+kısıt)/i,
    type: "boundary_case",
    concept: "özgürlük",
    testedAssumptionTr: "Özgürlüğün başka haklarla çatışsa bile sınırsız kaldığı varsayımı",
    promptTr: "Bir kişinin eyleminin başka bir kişinin temel haklarına doğrudan zarar verdiği varsayımsal bir sınır durumu düşünelim. Bu durumda özgürlüğün sınırı nerede başlar?"
  },
  {
    match: /(?:adalet|adil|eşit).*?(?:herkese\s+aynı|her\s+zaman\s+eşit|mutlak\s+eşitlik)/i,
    type: "context_variation",
    concept: "adalet",
    testedAssumptionTr: "Adaletin tüm koşul farklılıklarından bağımsız olarak birebir eşit dağıtım gerektirdiği varsayımı",
    promptTr: "İki kişinin başlangıç koşulları ve ihtiyaçları belirgin biçimde farklıysa, varsayımsal olarak ikisine de tamamen aynı kaynağın verilmesi sence adil olur mu?"
  },
  {
    match: /(?:kural|yasa|kanun).*?(?:her\s+zaman|hiçbir\s+koşulda|asla|mutlaka)/i,
    type: "exception_candidate",
    concept: "kural_uyumu",
    testedAssumptionTr: "Kurallara harfiyen uymanın her acil durumda zarar önlemeden öncelikli olduğu varsayımı",
    promptTr: "Bir kurala harfiyen uymanın ağır ve önlenebilir bir zarara yol açacağı varsayımsal bir acil durum düşünelim. Bu durumda kuralın bir istisnası olabilir mi?"
  },
  {
    match: /(?:herkes|tüm\s+insanlar|bütün\s+insanlar).*?(?:aynı\s+karar|aynı\s+seçim|aynı\s+şekilde\s+davran)/i,
    type: "context_variation",
    concept: "karar_genellemesi",
    testedAssumptionTr: "Aynı dış koşulların tüm bireylerde özdeş karar ürettiği evrensel genelleme varsayımı",
    promptTr: "Aynı dış koşullara sahip iki insanın farklı değer öncelikleri nedeniyle farklı kararlar verdiğini varsayalım. Bu durum genellemeni nasıl etkiler?"
  },
  {
    match: /(?:bilgi|hakikat).*?(?:yalnızca|sadece|tek\s+yolu).*?(?:duyu|deney|gözlem)/i,
    type: "conceptual_thought_experiment",
    concept: "bilgi_kaynağı",
    testedAssumptionTr: "Tüm bilginin yalnızca duyusal deneyimden elde edilebildiği dışlayıcı varsayım",
    promptTr: "Duyularla doğrudan gözlemlenemeyen soyut bir matematiksel veya mantıksal bağıntıyı (örneğin bir üçgenin iç açıları toplamını) varsayımsal bir sınır örnek olarak düşünelim. Bu tür bilgiler duyusal sınırın neresinde durur?"
  }
];

const UNIVERSAL_OR_EXCLUSIVE_RE = /(?:hiçbir\s+koşulda|her\s+zaman|asla|mutlaka|istisnasız|bütün\s+durumlarda|herkes\b|tüm\s+\S+|bütün\s+\S+|kesinlikle\s+(?:yalnızca|sadece)|yalnızca\s+\S+\s+ile|sadece\s+\S+\s+ile|(?:yalnızca|sadece)\s+[^.!?]{3,50}(?:yokluğuyla|varlığıyla)\s+mümkündür|tek\s+yolu)/i;

/**
 * Proposes hypothetical philosophical counterexamples / boundary cases for universal
 * or exclusive absolute claims. ALWAYS marked as hypothetical — NEVER empirical fact.
 */
export function generateHypotheticalCounterexamples(text, options = {}) {
  const norm = normalizeWhitespace(text || "");
  if (!norm) return [];
  const results = [];

  for (let i = 0; i < THOUGHT_EXPERIMENT_TEMPLATES.length; i++) {
    const tpl = THOUGHT_EXPERIMENT_TEMPLATES[i];
    if (tpl.match.test(norm)) {
      results.push({
        counterexampleId: `hce_${tpl.concept}_${i + 1}`,
        counterexampleType: tpl.type,
        concept: tpl.concept,
        isHypothetical: true,
        isVerifiedEmpiricalFact: false,
        isVerdictAgainstUser: false,
        provenance: "hypothetical",
        targetArgumentId: options.argumentId || null,
        relevanceTarget: norm,
        testedAssumptionTr: tpl.testedAssumptionTr,
        promptTr: tpl.promptTr,
        noteTr: "Bu örnek doğrulanmış bir olgu değil, ilkenin sınırlarını incelemek için oluşturulmuş varsayımsal bir düşünce deneyidir."
      });
    }
  }

  // Scope-preserving fallback for universal or exclusive claims not matched by specialized templates
  if (results.length === 0 && UNIVERSAL_OR_EXCLUSIVE_RE.test(norm)) {
    const isExclusive = /(?:yalnızca|sadece|tek\s+yolu)/i.test(norm);
    results.push({
      counterexampleId: isExclusive ? "hce_exclusive_scope_1" : "hce_universal_scope_1",
      counterexampleType: isExclusive ? "conceptual_thought_experiment" : "boundary_case",
      concept: isExclusive ? "dışlayıcı_koşul" : "evrensel_genelleme",
      isHypothetical: true,
      isVerifiedEmpiricalFact: false,
      isVerdictAgainstUser: false,
      provenance: "hypothetical",
      targetArgumentId: options.argumentId || null,
      relevanceTarget: norm,
      testedAssumptionTr: isExclusive
        ? `"${norm}" iddiasındaki dışlayıcı ('yalnızca/tek yol') koşulun istisnasız geçerliliği`
        : `"${norm}" genellemesinin tüm bağlam ve bireyler için istisnasız geçerliliği`,
      promptTr: isExclusive
        ? `"${norm}" iddiası için, belirtilen koşul dışında kalan ama aynı sonucu doğurabilecek varsayımsal bir sınır örnek düşünelim. Bu durumda kapsam nasıl daralır veya değişir?`
        : `"${norm}" genellemesi için, aynı başlangıç koşuluna rağmen farklı öncelik veya bağlam nedeniyle istisna oluşturan varsayımsal bir durum düşünelim. Bu durum ilkenin kapsamını nasıl etkiler?`,
      noteTr: "Varsayımsal düşünce deneyi; doğrulanmış bir olgu değil, iddianın kapsamını sınamak için önerilmiştir."
    });
  }

  return results;
}
