/**
 * Socratest Sprint 04 — Counterexample Reasoning & Bounded Propositional Countermodel Search
 *
 * Strictly separates:
 * - `formal_countermodel`: deterministic truth assignment falsifying a propositional entailment
 *   (premises all true, conclusion false), bounded by MAX_COUNTERMODEL_VARS & MAX_COUNTERMODELS.
 * - `hypothetical_counterexample` / `boundary_case` / `exception_candidate` /
 *   `context_variation` / `conceptual_thought_experiment`: ALWAYS marked `isHypothetical: true`,
 *   `provenance: "hypothetical"`, NEVER presented as verified empirical/historical fact or
 *   verdict that the user's view is wrong.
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
      return null; // Non-propositional AST -> unsupported for propositional countermodel
  }
}

/**
 * Deterministic bounded propositional countermodel generator.
 * Finds truth assignments where ALL premise ASTs are true and conclusion AST is false.
 */
export function findPropositionalCountermodels(premiseAsts = [], conclusionAst = null, options = {}) {
  const limits = { ...ARGUMENTATION_LIMITS, ...(options.limits || {}) };
  if (!conclusionAst || !Array.isArray(premiseAsts)) {
    return { status: "unsupported", countermodels: [], reason: "missing_ast" };
  }

  const vars = new Set();
  for (const p of premiseAsts) collectPropositionalVars(p, vars);
  collectPropositionalVars(conclusionAst, vars);

  // Reject if any AST uses non-propositional operators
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
    match: /(?:yalan|doğru\s+söyle|dürüst).*?(?:hiçbir\s+koşulda|asla|her\s+zaman|mutlaka|kesinlikle)/i,
    type: "conceptual_thought_experiment",
    concept: "dürüstlük",
    promptTr: "Bir insanın hayatını kurtarmak için gerçeği gizlemenin tek seçenek olduğu varsayımsal bir durum düşünelim. Bu durumda da aynı ilkenin geçerli olduğunu düşünür müsün?"
  },
  {
    match: /(?:özgürlük|özgür).*?(?:sınırsız|mutlak|her\s+zaman|hiçbir\s+kısıt)/i,
    type: "boundary_case",
    concept: "özgürlük",
    promptTr: "Bir kişinin eyleminin başka bir kişinin temel haklarına doğrudan zarar verdiği varsayımsal bir sınır durumu düşünelim. Bu durumda özgürlüğün sınırı nerede başlar?"
  },
  {
    match: /(?:adalet|adil|eşit).*?(?:herkese\s+aynı|her\s+zaman\s+eşit|mutlak\s+eşitlik)/i,
    type: "context_variation",
    concept: "adalet",
    promptTr: "İki kişinin başlangıç koşulları ve ihtiyaçları belirgin biçimde farklıysa, varsayımsal olarak ikisine de tamamen aynı kaynağın verilmesi sence adil olur mu?"
  },
  {
    match: /(?:kural|yasa|kanun).*?(?:her\s+zaman|hiçbir\s+koşulda|asla|mutlaka)/i,
    type: "exception_candidate",
    concept: "kural_uyumu",
    promptTr: "Bir kurala harfiyen uymanın ağır ve önlenebilir bir zarara yol açacağı varsayımsal bir acil durum düşünelim. Bu durumda kuralın bir istisnası olabilir mi?"
  }
];

/**
 * Proposes hypothetical philosophical counterexamples / boundary cases for universal
 * or absolute claims. ALWAYS marked as hypothetical — NEVER empirical fact.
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
        promptTr: tpl.promptTr,
        noteTr: "Bu örnek doğrulanmış bir olgu değil, ilkenin sınırlarını incelemek için oluşturulmuş varsayımsal bir düşünce deneyidir."
      });
    }
  }

  // Generic boundary case for strong universal claims not matched above
  if (results.length === 0 && /(?:hiçbir\s+koşulda|her\s+zaman|asla|mutlaka|istisnasız|bütün\s+durumlarda)/i.test(norm)) {
    results.push({
      counterexampleId: "hce_generic_boundary_1",
      counterexampleType: "boundary_case",
      concept: "genel_ilke",
      isHypothetical: true,
      isVerifiedEmpiricalFact: false,
      isVerdictAgainstUser: false,
      provenance: "hypothetical",
      targetArgumentId: options.argumentId || null,
      promptTr: "Bu ilkenin iki önemli değerin çatıştığı varsayımsal bir sınır durumda da istisnasız geçerli olacağını düşünür müsün?",
      noteTr: "Varsayımsal sınır durumu; ilkenin kapsamını keşfetmek için önerilmiştir."
    });
  }

  return results;
}
