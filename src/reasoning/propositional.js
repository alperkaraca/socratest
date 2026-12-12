/**
 * Socratest Sprint 03 — Advanced Propositional Reasoner
 *
 * Extends SADE's existing src/core/logic.js without rewriting it.
 * Supported rules (strictly within matching context & modality):
 * - Modus Ponens (P → Q, P ∴ Q)
 * - Modus Tollens (P → Q, ¬Q ∴ ¬P) — GATED off in contradicted ("both") or defeasible contexts
 * - Hypothetical Syllogism (P → Q, Q → R ∴ P → R)
 * - Conjunction Introduction (P, Q ∴ P ∧ Q) — demand-driven to rule antecedents only
 * - Conjunction Elimination (P ∧ Q ∴ P, Q)
 * - Disjunction Introduction (P ∴ P ∨ Q) — demand-driven to explicit targets only
 * - Disjunctive Syllogism (P ∨ Q, ¬P ∴ Q) — GATED off in contradicted ("both") states to prevent explosion
 * - Double Negation (¬¬P ∴ P)
 * - Multi-step Deduction up to COMPUTATIONAL_LIMITS.MAX_DERIVATION_DEPTH
 *
 * Invalid fallacies NEVER inferred:
 * - Affirming the Consequent (P → Q, Q ⊬ P)
 * - Denying the Antecedent (P → Q, ¬P ⊬ ¬Q)
 */
import { AST, astKey, formatAst } from "./ast.js";
import { createProofTrace } from "./proof.js";

function sameCtx(a, b) {
  return (a.scope || "genel") === (b.scope || "genel") &&
    (a.modality || "descriptive") === (b.modality || "descriptive") &&
    (a.scope || "genel") !== "belirsiz";
}

function ctxKey(r) {
  return `${r.scope || "genel"}::${r.modality || "descriptive"}`;
}

function isNegationOf(a, b) {
  return (a.type === "Negation" && astKey(a.operand) === astKey(b)) ||
    (b.type === "Negation" && astKey(b.operand) === astKey(a));
}

function makeDerivedId(prefix, n) {
  return `${prefix}${n}`;
}

/**
 * Runs bounded multi-step propositional deduction over confirmed AST records.
 * Respects `contradictedKeys` (Belnap "both" states) so Modus Tollens & Disjunctive Syllogism
 * NEVER trigger Principle of Explosion.
 */
export function runPropositionalReasoner(records, options = {}) {
  const budget = options.budget;
  const policy = options.policy === "classical" ? "classical" : "contradiction_tolerant";
  const dynamicContradictedKeys = new Set(options.contradictedKeys instanceof Set ? options.contradictedKeys : []);
  const targetDisjunctions = Array.isArray(options.targetDisjunctions) ? options.targetDisjunctions : [];

  const active = records.filter(r =>
    r && r.ast && r.status !== "retracted" && r.status !== "defeated" &&
    r.scope !== "belirsiz" && (r.kind !== "unformalized" || r.formalAstConfirmed === true) &&
    !["Universal", "Existential", "Normative", "DefeasibleRule", "Exception"].includes(r.ast.type)
  );

  // Map: `${ctxKey}::${astKey}` -> record
  const known = new Map();
  const allNodes = [];
  const derived = [];
  const proofs = [];
  const gatedSkips = [];

  function updateDynamicContradiction(ck, ast) {
    const base = ast.type === "Negation" ? ast.operand : ast;
    const posKey = `${ck}::${astKey(base)}`;
    const negKey = `${ck}::${astKey(AST.not(base))}`;
    if (known.has(posKey) && known.has(negKey)) {
      dynamicContradictedKeys.add(posKey);
    }
  }

  for (const r of active) {
    const ck = ctxKey(r);
    const k = `${ck}::${astKey(r.ast)}`;
    if (!known.has(k)) {
      known.set(k, r);
      allNodes.push(r);
      updateDynamicContradiction(ck, r.ast);
    }
  }

  // Collect conjunction antecedents needed by implication rules so Conjunction Introduction stays bounded
  const neededConjunctions = new Map(); // ctxKey -> [{ leftKey, rightKey, ast }]
  for (const r of allNodes) {
    if (r.ast.type === "Implication" && r.ast.antecedent.type === "Conjunction") {
      const ck = ctxKey(r);
      if (!neededConjunctions.has(ck)) neededConjunctions.set(ck, []);
      neededConjunctions.get(ck).push({
        leftKey: astKey(r.ast.antecedent.operands[0]),
        rightKey: astKey(r.ast.antecedent.operands[1]),
        ast: r.ast.antecedent
      });
    }
  }

  function addDerived(ast, template, premiseRecs, ruleName) {
    const depth = Math.max(...premiseRecs.map(p => p.derivationDepth || 0)) + 1;
    if (budget && !budget.tickProofNode(depth)) return false;

    const fullKey = `${ctxKey(template)}::${astKey(ast)}`;
    const id = makeDerivedId("dp", derived.length + 1);
    const premiseRevisions = {};
    for (const p of premiseRecs) {
      premiseRevisions[p.id] = p.revision || 1;
    }

    const proof = createProofTrace({
      proofSequence: options.proofSequence || null,
      conclusionId: id,
      conclusionAst: ast,
      premiseIds: premiseRecs.map(p => p.id),
      premiseRevisions,
      ruleName,
      ruleType: "deductive",
      logicModule: "propositional",
      derivationDepth: depth,
      context: {
        scope: template.scope || "genel",
        modality: template.modality || "descriptive",
        temporalContext: template.temporalContext || "genel",
        situationalContext: template.situationalContext || "genel"
      },
      status: "valid"
    });

    // Multi-proof support: if already derived via a different premise set, still record the independent proof!
    if (known.has(fullKey)) {
      const existing = known.get(fullKey);
      const existingSig = `${ruleName}:${premiseRecs.map(p => p.id).sort().join(",")}`;
      const alreadyHasProof = proofs.some(pr =>
        pr.conclusionId === existing.id &&
        `${pr.ruleName}:${pr.premiseIds.slice().sort().join(",")}` === existingSig
      );
      if (!alreadyHasProof && existing.status === "derived") {
        proof.conclusionId = existing.id;
        proofs.push(proof);
      }
      return false;
    }

    const rec = {
      id,
      ast,
      kind: ast.type === "Implication" ? "rule" : "literal",
      atom: ast.type === "Proposition" ? ast.atom : (ast.type === "Negation" && ast.operand.type === "Proposition" ? ast.operand.atom : astKey(ast)),
      negated: ast.type === "Negation",
      scope: template.scope || "genel",
      modality: template.modality || "descriptive",
      temporalContext: template.temporalContext || "genel",
      situationalContext: template.situationalContext || "genel",
      statement: formatAst(ast),
      status: "derived",
      logicModule: "propositional",
      derivationDepth: depth,
      proofIds: [proof.proofId],
      proof: premiseRecs.map(p => p.id),
      ruleId: ruleName,
      revision: 1
    };

    known.set(fullKey, rec);
    allNodes.push(rec);
    derived.push(rec);
    proofs.push(proof);
    updateDynamicContradiction(ctxKey(template), ast);
    return true;
  }

  // Two-phase fixpoint loop (Sprint 03.1 Reasoning Integrity):
  // Phase A runs explosion-safe rules (¬¬-elim, ∧-elim/intro, ∨-intro, MP, HS) to fixpoint first
  // so dynamically derived contradictions (e.g., P, A, A → ¬P) are detected BEFORE Disjunctive
  // Syllogism or Modus Tollens can fire and cause indirect Principle of Explosion.
  let outerChanged = true;
  while (outerChanged) {
    outerChanged = false;

    let safeChanged = true;
    while (safeChanged) {
      if (budget && !budget.tickIteration()) {
        safeChanged = false;
        outerChanged = false;
        break;
      }
      safeChanged = false;
      const snapshot = [...allNodes];

      for (const a of snapshot) {
        const ck = ctxKey(a);

        // 1. Double Negation Elimination: ¬¬P ∴ P
        if (a.ast.type === "Negation" && a.ast.operand.type === "Negation") {
          if (addDerived(a.ast.operand.operand, a, [a], "double_negation")) safeChanged = true;
        }

        // 2. Conjunction Elimination: P ∧ Q ∴ P, Q
        if (a.ast.type === "Conjunction") {
          if (addDerived(a.ast.operands[0], a, [a], "conjunction_elim")) safeChanged = true;
          if (addDerived(a.ast.operands[1], a, [a], "conjunction_elim")) safeChanged = true;
        }

        // 3. Demand-driven Conjunction Introduction for rule antecedents: P, Q ∴ P ∧ Q
        const needed = neededConjunctions.get(ck) || [];
        for (const req of needed) {
          const leftRec = known.get(`${ck}::${req.leftKey}`);
          const rightRec = known.get(`${ck}::${req.rightKey}`);
          if (leftRec && rightRec) {
            if (addDerived(req.ast, leftRec, [leftRec, rightRec], "conjunction_intro")) safeChanged = true;
          }
        }

        // 4. Demand-driven Disjunction Introduction (only for explicit target disjunctions)
        for (const targetDisj of targetDisjunctions) {
          if (targetDisj.type === "Disjunction" &&
              (astKey(targetDisj.operands[0]) === astKey(a.ast) || astKey(targetDisj.operands[1]) === astKey(a.ast))) {
            if (addDerived(targetDisj, a, [a], "disjunction_intro")) safeChanged = true;
          }
        }

        // 5. Explosion-safe Implication rules: Modus Ponens & Hypothetical Syllogism
        if (a.ast.type === "Implication") {
          const antKey = `${ck}::${astKey(a.ast.antecedent)}`;
          const antRec = known.get(antKey);
          if (antRec && sameCtx(a, antRec)) {
            if (addDerived(a.ast.consequent, a, [a, antRec], "modus_ponens")) safeChanged = true;
          }

          for (const b of snapshot) {
            if (b.id !== a.id && b.ast.type === "Implication" && sameCtx(a, b)) {
              if (astKey(a.ast.consequent) === astKey(b.ast.antecedent) &&
                  astKey(a.ast.antecedent) !== astKey(b.ast.consequent)) {
                const chained = AST.implies(a.ast.antecedent, b.ast.consequent);
                if (addDerived(chained, a, [a, b], "hypothetical_syllogism")) safeChanged = true;
              }
            }
          }
        }
      }
      if (safeChanged) outerChanged = true;
    }

    if (budget && budget.exceeded) break;

    // Phase B: Policy-gated Modus Tollens & Disjunctive Syllogism (checked against live dynamicContradictedKeys)
    const gatedSnapshot = [...allNodes];
    for (const a of gatedSnapshot) {
      const ck = ctxKey(a);

      // Gated Modus Tollens: P → Q, ¬Q ∴ ¬P
      if (a.ast.type === "Implication") {
        const negConsequentAst = AST.not(a.ast.consequent);
        const negConsRec = known.get(`${ck}::${astKey(negConsequentAst)}`);
        if (negConsRec && sameCtx(a, negConsRec)) {
          const baseCons = a.ast.consequent.type === "Negation" ? a.ast.consequent.operand : a.ast.consequent;
          const qStateKey = `${ck}::${astKey(baseCons)}`;
          const blockedByContradiction = policy !== "classical" && dynamicContradictedKeys.has(qStateKey);
          if (blockedByContradiction || a.defeasible) {
            gatedSkips.push({ rule: "modus_tollens", reason: "contradicted_or_defeasible_context", premises: [a.id, negConsRec.id] });
          } else {
            const negAnt = a.ast.antecedent.type === "Negation" ? a.ast.antecedent.operand : AST.not(a.ast.antecedent);
            if (addDerived(negAnt, a, [a, negConsRec], "modus_tollens")) outerChanged = true;
          }
        }
      }

      // Gated Disjunctive Syllogism: P ∨ Q, ¬P ∴ Q (BLOCKED in contradiction_tolerant policy when P is statically OR dynamically contradicted)
      if (a.ast.type === "Disjunction") {
        const [left, right] = a.ast.operands;
        for (const b of gatedSnapshot) {
          if (b.id === a.id || !sameCtx(a, b)) continue;
          if (isNegationOf(left, b.ast)) {
            const leftStateKey = `${ck}::${astKey(left.type === "Negation" ? left.operand : left)}`;
            if (policy !== "classical" && dynamicContradictedKeys.has(leftStateKey)) {
              gatedSkips.push({ rule: "disjunctive_syllogism", reason: "explosion_guard_contradicted_disjunct", premises: [a.id, b.id] });
            } else {
              if (addDerived(right, a, [a, b], "disjunctive_syllogism")) outerChanged = true;
            }
          } else if (isNegationOf(right, b.ast)) {
            const rightStateKey = `${ck}::${astKey(right.type === "Negation" ? right.operand : right)}`;
            if (policy !== "classical" && dynamicContradictedKeys.has(rightStateKey)) {
              gatedSkips.push({ rule: "disjunctive_syllogism", reason: "explosion_guard_contradicted_disjunct", premises: [a.id, b.id] });
            } else {
              if (addDerived(left, a, [a, b], "disjunctive_syllogism")) outerChanged = true;
            }
          }
        }
      }
    }
  }

  return { derived, proofs, gatedSkips, policy, dynamicContradictedKeys };
}
