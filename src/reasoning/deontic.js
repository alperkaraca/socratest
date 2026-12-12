/**
 * Socratest Sprint 03 — Limited Deontic Logic Module
 *
 * Supported operators (explicit semantic contract):
 * - O(P)    : Obligation — P ought to be done
 * - F(P)    : Prohibition — P is forbidden (equivalent in conflict checks to O(¬P))
 * - Perm(P) : Explicit Permission — P is permitted
 * - ¬O(P)   : Absence of obligation — P is NOT obligatory (STRICTLY distinct from F(P) / O(¬P) and Perm(P)!)
 *
 * Strict Is–Ought Firewall:
 * - Descriptive P NEVER automatically entails O(P), F(P), or Perm(P).
 * - Normative O(P) NEVER automatically entails descriptive P.
 * - Conditional Obligation (C → O(P)) + descriptive fact C ∴ O(P) is an explicitly defined bridge rule.
 *
 * Never computes moral truth scores; never claims full Standard Deontic Logic or paradox resolution.
 */
import { astKey, formatAst } from "./ast.js";
import { createProofTrace } from "./proof.js";

function sameNormScope(a, b) {
  const sa = a.scope || "genel";
  const sb = b.scope || "genel";
  if (sa === "belirsiz" || sb === "belirsiz") return false;
  return sa === sb;
}

function sameAgent(a, b) {
  const agA = a.agent || "*";
  const agB = b.agent || "*";
  return agA === agB || agA === "*" || agB === "*";
}

function isNegationOf(a, b) {
  return (a.type === "Negation" && astKey(a.operand) === astKey(b)) ||
    (b.type === "Negation" && astKey(b.operand) === astKey(a));
}

function extractNormForm(ast) {
  if (!ast) return null;
  if (ast.type === "Normative") {
    return {
      negatedOperator: false,
      operator: ast.operator,
      operand: ast.operand,
      agent: ast.agent || "*",
      condition: ast.condition || null
    };
  }
  if (ast.type === "Negation" && ast.operand?.type === "Normative") {
    return {
      negatedOperator: true,
      operator: ast.operand.operator,
      operand: ast.operand.operand,
      agent: ast.operand.agent || "*",
      condition: ast.operand.condition || null
    };
  }
  return null;
}

export function runDeonticReasoner(records, options = {}) {
  const budget = options.budget;
  const active = records.filter(r =>
    r && r.ast && r.status !== "retracted" && r.status !== "defeated" &&
    r.scope !== "belirsiz" && (r.kind !== "unformalized" || r.formalAstConfirmed === true)
  );

  const descriptiveFacts = new Map(); // `${scope}::${astKey}` -> record
  const normRecords = [];
  const derived = [];
  const proofs = [];
  const findings = [];

  for (const r of active) {
    const nf = extractNormForm(r.ast);
    if (nf) {
      normRecords.push({ record: r, norm: nf });
    } else if ((r.modality || "descriptive") === "descriptive") {
      descriptiveFacts.set(`${r.scope || "genel"}::${astKey(r.ast)}`, r);
    }
  }

  // 1. Conditional Obligation Bridge: (C → O(P)) + descriptive C (same scope) ∴ O(P)
  for (const item of [...normRecords]) {
    if (budget && !budget.checkTime()) break;
    const { record, norm } = item;
    if (!norm.condition || norm.negatedOperator) continue;
    const condKey = `${record.scope || "genel"}::${astKey(norm.condition)}`;
    const condFact = descriptiveFacts.get(condKey);
    if (!condFact) continue;

    const detachedAst = {
      type: "Normative",
      operator: norm.operator,
      operand: norm.operand,
      ...(record.ast.agent ? { agent: record.ast.agent } : {})
    };
    const alreadyExists = normRecords.some(n =>
      sameNormScope(n.record, record) && astKey(n.record.ast) === astKey(detachedAst)
    );
    if (alreadyExists) continue;

    const depth = Math.max(record.derivationDepth || 0, condFact.derivationDepth || 0) + 1;
    if (budget && !budget.tickProofNode(depth)) break;

    const id = `dd${derived.length + 1}`;
    const proof = createProofTrace({
      proofSequence: options.proofSequence || null,
      conclusionId: id,
      conclusionAst: detachedAst,
      premiseIds: [record.id, condFact.id],
      premiseRevisions: { [record.id]: record.revision || 1, [condFact.id]: condFact.revision || 1 },
      ruleName: "conditional_obligation_mp",
      ruleType: "deontic_bridge",
      logicModule: "deontic",
      derivationDepth: depth,
      context: { scope: record.scope || "genel", modality: "normative" }
    });

    const derivedRec = {
      id,
      ast: detachedAst,
      kind: "literal",
      atom: astKey(detachedAst),
      negated: false,
      scope: record.scope || "genel",
      modality: "normative",
      statement: formatAst(detachedAst),
      status: "derived",
      logicModule: "deontic",
      derivationDepth: depth,
      proofIds: [proof.proofId],
      proof: [record.id, condFact.id],
      ruleId: "conditional_obligation_mp",
      revision: 1
    };

    derived.push(derivedRec);
    proofs.push(proof);
    normRecords.push({ record: derivedRec, norm: extractNormForm(detachedAst) });
  }

  // 2. Pairwise Deontic Conflict & Exception Candidate Detection (unconditional active norms)
  const unconditional = normRecords.filter(x => !x.norm.condition);
  for (let i = 0; i < unconditional.length; i++) {
    for (let j = i + 1; j < unconditional.length; j++) {
      const a = unconditional[i];
      const b = unconditional[j];
      if (!sameAgent(a.norm, b.norm)) continue;

      const sameTarget = astKey(a.norm.operand) === astKey(b.norm.operand);
      const oppositeTarget = isNegationOf(a.norm.operand, b.norm.operand);
      if (!sameTarget && !oppositeTarget) continue;

      const sameScope = sameNormScope(a.record, b.record);
      const opA = a.norm.negatedOperator ? `¬${a.norm.operator}` : a.norm.operator;
      const opB = b.norm.negatedOperator ? `¬${b.norm.operator}` : b.norm.operator;
      const pair = [opA, opB].sort().join("|");

      if (sameScope) {
        // O(P) vs F(P) on same target, OR O(P) vs O(¬P) -> normative_conflict
        if ((sameTarget && pair === "F|O") || (oppositeTarget && pair === "O|O")) {
          findings.push({
            source: a.record.id,
            target: b.record.id,
            relation: "normative_conflict",
            subtype: oppositeTarget ? "competing_obligations" : "obligation_vs_prohibition",
            scope: a.record.scope || "genel",
            explanationTr: "Aynı bağlamda hem yükümlülük hem yasak/karşıt yükümlülük bulunuyor."
          });
        }
        // Perm(P) vs F(P) on same target, OR Perm(P) vs O(¬P) -> permission_prohibition_conflict
        else if ((sameTarget && pair === "F|Perm") || (oppositeTarget && pair === "O|Perm")) {
          findings.push({
            source: a.record.id,
            target: b.record.id,
            relation: "normative_conflict",
            subtype: "permission_vs_prohibition",
            scope: a.record.scope || "genel",
            explanationTr: "Aynı eylem için hem açık izin hem yasak belirtilmiş."
          });
        }
        // O(P) vs ¬O(P) on same target -> normative_conflict (obligation vs explicit absence of obligation)
        else if (sameTarget && pair === "O|¬O") {
          findings.push({
            source: a.record.id,
            target: b.record.id,
            relation: "normative_conflict",
            subtype: "obligation_vs_non_obligation",
            scope: a.record.scope || "genel",
            explanationTr: "Aynı bağlamda hem zorunluluk hem zorunlu olmama ifadesi yer alıyor."
          });
        }
        // IMPORTANT: ¬O(P) vs F(P) or ¬O(P) vs Perm(P) is NOT a contradiction!
      } else {
        // Different scope (e.g., general obligation vs specific exception scope) -> normative_exception_candidate
        if ((sameTarget && (pair === "F|O" || pair === "O|¬O")) || (oppositeTarget && pair === "O|O")) {
          findings.push({
            source: a.record.id,
            target: b.record.id,
            relation: "context_difference",
            subtype: "normative_exception_candidate",
            scope: `${a.record.scope || "genel"} vs ${b.record.scope || "genel"}`,
            explanationTr: "Farklı bağlamlardaki normatif ifadeler olası bir kural istisnasına işaret ediyor."
          });
        }
      }
    }
  }

  return { derived, proofs, findings };
}
