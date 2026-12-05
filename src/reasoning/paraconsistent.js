/**
 * Socratest Sprint 03 — Contradiction-Tolerant Reasoning Module
 *
 * Implements Belnap-style four-valued evidence states over the active knowledge base:
 * - "true_only"  : Only positive evidence exists in this context
 * - "false_only" : Only negative evidence exists in this context
 * - "both"       : Both positive and negative evidence exist (localized contradiction)
 * - "neither"    : No evidence exists in this context
 *
 * Strictly prevents Principle of Explosion (P, ¬P ⊬ arbitrary Q) and exposes
 * `contradictedKeys` so classical rules (Modus Tollens, Disjunctive Syllogism) are
 * gated off on contradicted formulas.
 */
import { astKey, formatAst } from "./ast.js";

function ctxKey(r) {
  return `${r.scope || "genel"}::${r.modality || "descriptive"}`;
}

export function normalizeBaseAndSign(ast) {
  if (!ast) return null;
  if (ast.type === "Negation") {
    return { base: ast.operand, negative: true };
  }
  return { base: ast, negative: false };
}

export function evaluateEvidenceStates(records, allProofs = []) {
  const buckets = new Map(); // `${ctx}::${baseKey}` -> { ctx, scope, modality, baseAst, baseKey, positiveIds, negativeIds }

  for (const r of records) {
    if (!r || !r.ast || r.status === "retracted" || r.status === "defeated" || r.status === "defeasible") continue;
    if ((r.kind === "unformalized" && r.formalAstConfirmed !== true) || r.scope === "belirsiz") continue;
    if (!["Proposition", "Predicate", "Negation"].includes(r.ast.type)) continue;
    // Skip negated normative operators (handled by Deontic module)
    if (r.ast.type === "Negation" && r.ast.operand?.type === "Normative") continue;

    const norm = normalizeBaseAndSign(r.ast);
    if (!norm) continue;
    const ck = ctxKey(r);
    const bk = astKey(norm.base);
    const full = `${ck}::${bk}`;

    if (!buckets.has(full)) {
      buckets.set(full, {
        fullKey: full,
        ctxKey: ck,
        scope: r.scope || "genel",
        modality: r.modality || "descriptive",
        baseAst: norm.base,
        baseKey: bk,
        formula: formatAst(norm.base),
        positiveIds: [],
        negativeIds: []
      });
    }
    const b = buckets.get(full);
    if (norm.negative) {
      if (!b.negativeIds.includes(r.id)) b.negativeIds.push(r.id);
    } else {
      if (!b.positiveIds.includes(r.id)) b.positiveIds.push(r.id);
    }
  }

  const evidenceTable = [];
  const contradictedKeys = new Set();
  const contradictions = [];

  for (const b of buckets.values()) {
    const hasPos = b.positiveIds.length > 0;
    const hasNeg = b.negativeIds.length > 0;
    let state = "neither";
    if (hasPos && hasNeg) state = "both";
    else if (hasPos) state = "true_only";
    else if (hasNeg) state = "false_only";

    const entry = {
      fullKey: b.fullKey,
      scope: b.scope,
      modality: b.modality,
      formula: b.formula,
      state,
      positiveIds: b.positiveIds,
      negativeIds: b.negativeIds
    };
    evidenceTable.push(entry);

    if (state === "both") {
      contradictedKeys.add(b.fullKey);
      const involved = new Set([...b.positiveIds, ...b.negativeIds]);
      const affectedDerivedIds = allProofs
        .filter(p => (p.premiseIds || []).some(pid => involved.has(pid)))
        .map(p => p.conclusionId);

      contradictions.push({
        source: b.positiveIds[0],
        target: b.negativeIds[0],
        relation: "contradicts",
        formula: b.formula,
        scope: b.scope,
        modality: b.modality,
        evidenceState: "both",
        affectedDerivedIds: [...new Set(affectedDerivedIds)],
        explanationTr: `"${b.formula}" için aynı bağlamda hem olumlu hem olumsuz kanıt bulunuyor; çelişki bu önermeyle sınırlandırıldı.`
      });
    }
  }

  function queryEvidenceState(queryAst, context = { scope: "genel", modality: "descriptive" }) {
    const norm = normalizeBaseAndSign(queryAst);
    if (!norm) return "neither";
    const ck = `${context.scope || "genel"}::${context.modality || "descriptive"}`;
    const bk = astKey(norm.base);
    const entry = evidenceTable.find(e => e.fullKey === `${ck}::${bk}`);
    if (!entry) return "neither";
    if (!norm.negative) return entry.state;
    // Flip polarity for negated query
    if (entry.state === "true_only") return "false_only";
    if (entry.state === "false_only") return "true_only";
    return entry.state; // "both" and "neither" are symmetric
  }

  return {
    evidenceTable,
    contradictedKeys,
    contradictions,
    queryEvidenceState
  };
}
