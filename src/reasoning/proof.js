/**
 * Socratest Sprint 03 — Structured Proof Trace & Deterministic Proof Replay
 *
 * Every derivation in SADE produces a deterministic Proof Trace containing all 13 required fields.
 * Gemini NEVER fabricates proofs or determines formal validity.
 * Proof Replay independently verifies that each conclusion is reproducible from its cited premises.
 */
import { astKey, formatAst } from "./ast.js";

let proofSeq = 0;

export function createProofSequence(start = 0) {
  let seq = Number.isInteger(start) && start >= 0 ? start : 0;
  return {
    next() {
      seq += 1;
      return `prf_${seq}`;
    },
    current() {
      return seq;
    }
  };
}

export function resetProofSequence() {
  proofSeq = 0;
}

export function createProofTrace({
  proofId = "",
  proofSequence = null,
  conclusionId,
  conclusionAst = null,
  premiseIds = [],
  premiseRevisions = {},
  ruleName,
  ruleType = "deductive",
  logicModule,
  substitutions = {},
  derivationDepth = 1,
  context = { scope: "genel", modality: "descriptive" },
  assumptions = [],
  exceptions = [],
  status = "valid"
}) {
  let resolvedProofId = proofId;
  if (!resolvedProofId) {
    if (proofSequence && typeof proofSequence.next === "function") {
      resolvedProofId = proofSequence.next();
    } else {
      proofSeq += 1;
      resolvedProofId = `prf_${proofSeq}`;
    }
  }
  return {
    proofId: resolvedProofId,
    conclusionId,
    conclusionKey: conclusionAst ? astKey(conclusionAst) : "",
    conclusionFormula: conclusionAst ? formatAst(conclusionAst) : "",
    premiseIds: [...premiseIds],
    premiseRevisions: { ...premiseRevisions },
    ruleName,
    ruleType,
    logicModule,
    substitutions: { ...substitutions },
    derivationDepth,
    context: {
      scope: context?.scope || "genel",
      modality: context?.modality || "descriptive",
      temporalContext: context?.temporalContext || "genel",
      situationalContext: context?.situationalContext || "genel"
    },
    assumptions: [...assumptions],
    exceptions: [...exceptions],
    status
  };
}

export function substituteAst(node, subst) {
  if (!node || typeof node !== "object") return node;
  if (node.type === "Variable" && Object.hasOwn(subst, node.name)) {
    return subst[node.name];
  }
  switch (node.type) {
    case "Predicate":
      return { ...node, args: node.args.map(a => substituteAst(a, subst)) };
    case "Negation":
      return { ...node, operand: substituteAst(node.operand, subst) };
    case "Conjunction":
    case "Disjunction":
      return { ...node, operands: node.operands.map(o => substituteAst(o, subst)) };
    case "Implication":
      return { ...node, antecedent: substituteAst(node.antecedent, subst), consequent: substituteAst(node.consequent, subst) };
    case "Universal":
    case "Existential": {
      if (Object.hasOwn(subst, node.variable)) return node;
      return { ...node, body: substituteAst(node.body, subst) };
    }
    case "Normative":
      return {
        ...node,
        operand: substituteAst(node.operand, subst),
        ...(node.condition ? { condition: substituteAst(node.condition, subst) } : {})
      };
    case "DefeasibleRule":
      return {
        ...node,
        antecedent: substituteAst(node.antecedent, subst),
        consequent: substituteAst(node.consequent, subst),
        exceptions: (node.exceptions || []).map(e => substituteAst(e, subst))
      };
    default:
      return node;
  }
}

function unwrapNot(ast) {
  return ast?.type === "Negation" ? ast.operand : null;
}

/**
 * Deterministic Proof Replay & Verification.
 * Independently checks that `proof.conclusionAst` is validly derived from the cited `premiseIds`
 * under `proof.ruleName` and `proof.substitutions` in the same context.
 */
export function verifyProofTrace(proof, recordMap, conclusionAst) {
  if (!proof || !Array.isArray(proof.premiseIds) || proof.premiseIds.length === 0) {
    return { verified: false, reason: "missing_premises" };
  }
  const premises = [];
  for (const pid of proof.premiseIds) {
    const rec = recordMap.get(pid);
    if (!rec) return { verified: false, reason: `missing_premise_record:${pid}` };
    if (rec.status === "retracted" || rec.status === "defeated") {
      return { verified: false, reason: `inactive_premise:${pid}:${rec.status}` };
    }
    if (proof.premiseRevisions && proof.premiseRevisions[pid] !== undefined &&
        rec.revision !== undefined && rec.revision !== proof.premiseRevisions[pid]) {
      return { verified: false, reason: `premise_revision_mismatch:${pid}` };
    }
    premises.push(rec);
  }

  // Context consistency check across premises
  if (proof.context?.scope) {
    for (const p of premises) {
      if (p.scope && p.scope !== proof.context.scope && proof.logicModule !== "deontic") {
        return { verified: false, reason: `context_mismatch:${p.id}` };
      }
    }
  }

  const cAst = conclusionAst || recordMap.get(proof.conclusionId)?.ast;
  if (!cAst) return { verified: false, reason: "missing_conclusion_ast" };
  const cKey = astKey(cAst);

  const pAsts = premises.map(p => p.ast).filter(Boolean);
  if (pAsts.length !== premises.length) {
    return { verified: false, reason: "premise_missing_ast" };
  }

  switch (proof.ruleName) {
    case "modus_ponens": {
      const imp = pAsts.find(a => a.type === "Implication");
      const ant = pAsts.find(a => a !== imp);
      if (!imp || !ant) return { verified: false, reason: "mp_shape_mismatch" };
      const ok = astKey(imp.antecedent) === astKey(ant) && astKey(imp.consequent) === cKey;
      return ok ? { verified: true, reason: "replayed_modus_ponens" } : { verified: false, reason: "mp_replay_failed" };
    }
    case "modus_tollens": {
      const imp = pAsts.find(a => a.type === "Implication");
      const negQ = pAsts.find(a => a !== imp);
      if (!imp || !negQ) return { verified: false, reason: "mt_shape_mismatch" };
      const negInner = unwrapNot(negQ);
      const expectedConc = { type: "Negation", operand: imp.antecedent };
      const ok = negInner && astKey(negInner) === astKey(imp.consequent) && astKey(expectedConc) === cKey;
      return ok ? { verified: true, reason: "replayed_modus_tollens" } : { verified: false, reason: "mt_replay_failed" };
    }
    case "hypothetical_syllogism": {
      if (pAsts.length !== 2 || pAsts[0].type !== "Implication" || pAsts[1].type !== "Implication") {
        return { verified: false, reason: "hs_shape_mismatch" };
      }
      const [a, b] = pAsts;
      const forward = astKey(a.consequent) === astKey(b.antecedent) &&
        astKey({ type: "Implication", antecedent: a.antecedent, consequent: b.consequent }) === cKey;
      const reverse = astKey(b.consequent) === astKey(a.antecedent) &&
        astKey({ type: "Implication", antecedent: b.antecedent, consequent: a.consequent }) === cKey;
      return (forward || reverse)
        ? { verified: true, reason: "replayed_hypothetical_syllogism" }
        : { verified: false, reason: "hs_replay_failed" };
    }
    case "conjunction_intro": {
      if (pAsts.length !== 2 || cAst.type !== "Conjunction") return { verified: false, reason: "ci_shape_mismatch" };
      const ok = (astKey(cAst.operands[0]) === astKey(pAsts[0]) && astKey(cAst.operands[1]) === astKey(pAsts[1])) ||
        (astKey(cAst.operands[0]) === astKey(pAsts[1]) && astKey(cAst.operands[1]) === astKey(pAsts[0]));
      return ok ? { verified: true, reason: "replayed_conjunction_intro" } : { verified: false, reason: "ci_replay_failed" };
    }
    case "conjunction_elim": {
      const conj = pAsts[0];
      if (!conj || conj.type !== "Conjunction") return { verified: false, reason: "ce_shape_mismatch" };
      const ok = conj.operands.some(o => astKey(o) === cKey);
      return ok ? { verified: true, reason: "replayed_conjunction_elim" } : { verified: false, reason: "ce_replay_failed" };
    }
    case "disjunction_intro": {
      if (cAst.type !== "Disjunction") return { verified: false, reason: "di_shape_mismatch" };
      const ok = cAst.operands.some(o => astKey(o) === astKey(pAsts[0]));
      return ok ? { verified: true, reason: "replayed_disjunction_intro" } : { verified: false, reason: "di_replay_failed" };
    }
    case "disjunctive_syllogism": {
      const disj = pAsts.find(a => a.type === "Disjunction");
      const neg = pAsts.find(a => a !== disj);
      const negInner = unwrapNot(neg);
      if (!disj || !negInner) return { verified: false, reason: "ds_shape_mismatch" };
      const [left, right] = disj.operands;
      const ok = (astKey(negInner) === astKey(left) && astKey(right) === cKey) ||
        (astKey(negInner) === astKey(right) && astKey(left) === cKey);
      return ok ? { verified: true, reason: "replayed_disjunctive_syllogism" } : { verified: false, reason: "ds_replay_failed" };
    }
    case "double_negation": {
      const inner1 = unwrapNot(pAsts[0]);
      const inner2 = unwrapNot(inner1);
      const ok = inner2 && astKey(inner2) === cKey;
      return ok ? { verified: true, reason: "replayed_double_negation" } : { verified: false, reason: "dn_replay_failed" };
    }
    case "universal_instantiation": {
      const univ = pAsts.find(a => a.type === "Universal");
      if (!univ) return { verified: false, reason: "ui_shape_mismatch" };
      const substObj = {};
      for (const [k, v] of Object.entries(proof.substitutions || {})) {
        substObj[k] = typeof v === "string" ? { type: "Constant", name: v } : v;
      }
      const inst = substituteAst(univ.body, substObj);
      if (astKey(inst) === cKey) return { verified: true, reason: "replayed_universal_instantiation" };
      // Combined UI + MP (∀x (A(x) → B(x)), A(c) ∴ B(c))
      if (inst.type === "Implication" && pAsts.length >= 2) {
        const fact = pAsts.find(a => a !== univ);
        if (fact && astKey(inst.antecedent) === astKey(fact) && astKey(inst.consequent) === cKey) {
          return { verified: true, reason: "replayed_universal_instantiation_mp" };
        }
      }
      return { verified: false, reason: "ui_replay_failed" };
    }
    case "existential_intro": {
      if (cAst.type !== "Existential") return { verified: false, reason: "ei_shape_mismatch" };
      const substObj = {};
      for (const [k, v] of Object.entries(proof.substitutions || {})) {
        substObj[k] = typeof v === "string" ? { type: "Constant", name: v } : v;
      }
      const inst = substituteAst(cAst.body, substObj);
      const ok = astKey(inst) === astKey(pAsts[0]);
      return ok ? { verified: true, reason: "replayed_existential_intro" } : { verified: false, reason: "ei_replay_failed" };
    }
    case "universal_rule_composition": {
      if (pAsts.length !== 2 || pAsts[0].type !== "Universal" || pAsts[1].type !== "Universal" || cAst.type !== "Universal") {
        return { verified: false, reason: "urc_shape_mismatch" };
      }
      const canonVar = { type: "Variable", name: "__alpha__" };
      const b1 = substituteAst(pAsts[0].body, { [pAsts[0].variable]: canonVar });
      const b2 = substituteAst(pAsts[1].body, { [pAsts[1].variable]: canonVar });
      const cb = substituteAst(cAst.body, { [cAst.variable]: canonVar });
      if (b1.type !== "Implication" || b2.type !== "Implication" || cb.type !== "Implication") {
        return { verified: false, reason: "urc_body_mismatch" };
      }
      const forward = astKey(b1.consequent) === astKey(b2.antecedent) &&
        astKey(cb.antecedent) === astKey(b1.antecedent) &&
        astKey(cb.consequent) === astKey(b2.consequent);
      const reverse = astKey(b2.consequent) === astKey(b1.antecedent) &&
        astKey(cb.antecedent) === astKey(b2.antecedent) &&
        astKey(cb.consequent) === astKey(b1.consequent);
      return (forward || reverse)
        ? { verified: true, reason: "replayed_universal_rule_composition" }
        : { verified: false, reason: "urc_replay_failed" };
    }
    case "predicate_horn_mp": {
      const rule = pAsts.find(a => a.type === "Implication" || a.type === "Universal");
      if (!rule) return { verified: false, reason: "ph_shape_mismatch" };
      let body = rule;
      while (body.type === "Universal") body = body.body;
      if (body.type !== "Implication") return { verified: false, reason: "ph_not_implication" };
      const substObj = {};
      for (const [k, v] of Object.entries(proof.substitutions || {})) {
        substObj[k] = typeof v === "string" ? { type: "Constant", name: v } : v;
      }
      const inst = substituteAst(body, substObj);
      if (astKey(inst.consequent) !== cKey) return { verified: false, reason: "ph_consequent_mismatch" };
      const requiredAnts = [];
      (function collectAnd(n) {
        if (n.type === "Conjunction") { collectAnd(n.operands[0]); collectAnd(n.operands[1]); }
        else requiredAnts.push(astKey(n));
      })(inst.antecedent);
      const factKeys = new Set(pAsts.filter(a => a !== rule).map(astKey));
      const ok = requiredAnts.every(k => factKeys.has(k));
      return ok ? { verified: true, reason: "replayed_predicate_horn_mp" } : { verified: false, reason: "ph_antecedent_mismatch" };
    }
    case "defeasible_mp": {
      const rule = pAsts.find(a => a.type === "DefeasibleRule");
      const fact = pAsts.find(a => a !== rule);
      if (!rule || !fact) return { verified: false, reason: "def_shape_mismatch" };
      const substObj = {};
      for (const [k, v] of Object.entries(proof.substitutions || {})) {
        substObj[k] = typeof v === "string" ? { type: "Constant", name: v } : v;
      }
      const inst = Object.keys(substObj).length ? substituteAst(rule, substObj) : rule;
      const ok = astKey(inst.antecedent) === astKey(fact) && astKey(inst.consequent) === cKey;
      return ok ? { verified: true, reason: "replayed_defeasible_mp" } : { verified: false, reason: "def_replay_failed" };
    }
    case "conditional_obligation_mp": {
      const norm = pAsts.find(a => a.type === "Normative" && a.condition);
      const fact = pAsts.find(a => a !== norm);
      if (!norm || !fact) return { verified: false, reason: "co_shape_mismatch" };
      const expected = { type: "Normative", operator: norm.operator, operand: norm.operand, ...(norm.agent ? { agent: norm.agent } : {}) };
      const ok = astKey(norm.condition) === astKey(fact) && astKey(expected) === cKey;
      return ok ? { verified: true, reason: "replayed_conditional_obligation" } : { verified: false, reason: "co_replay_failed" };
    }
    default:
      return { verified: false, reason: `unsupported_replay_rule:${proof.ruleName}` };
  }
}

const RULE_LABELS_TR = Object.freeze({
  modus_ponens: "Modus Ponens (Koşuldan Sonuca)",
  modus_tollens: "Modus Tollens (Sonucun Olumsuzundan Öncüle)",
  hypothetical_syllogism: "Hipotetik Kıyas (Zincirleme Koşul)",
  conjunction_intro: "Tümel Birleştirme (∧ Girişi)",
  conjunction_elim: "Tümel Ayrıştırma (∧ Çıkışı)",
  disjunction_intro: "Tikel Ekleme (∨ Girişi)",
  disjunctive_syllogism: "Ayrık Kıyas (Disjunctive Syllogism)",
  double_negation: "Çift Olumsuzlama (¬¬P → P)",
  universal_instantiation: "Tümel Örnekleme (∀x → Birey)",
  existential_intro: "Tikel Giriş (Birey → ∃x)",
  universal_rule_composition: "Tümel Kural Bileşimi",
  predicate_horn_mp: "Yüklem Mantığı Kural Çıkarımı",
  defeasible_mp: "İstisnaya Açık (Defeasible) Çıkarım",
  conditional_obligation_mp: "Koşullu Yükümlülük Çıkarımı"
});

export function explainProofTr(proof) {
  if (!proof) return "";
  const label = RULE_LABELS_TR[proof.ruleName] || proof.ruleName;
  const ids = proof.premiseIds || [];
  if (ids.length === 1) {
    return `Bu sonuca, daha önce onayladığın ${ids[0]} önermesi üzerinden ${label} kuralını uygulayarak ulaştım.`;
  }
  return `Bu sonuca, daha önce onayladığın ${ids.join(" ve ")} önermelerinin birlikte sağladığı destek üzerinden ${label} kuralını uygulayarak ulaştım.`;
}
