/**
 * Socratest Sprint 03 — Limited Defeasible (Non-Monotonic) Reasoning Engine
 *
 * Distinguishes strict rules (Implication) from defeasible rules (DefeasibleRule: P ⇒ Q).
 * Supports:
 * - strict_conclusion
 * - defeasible_conclusion
 * - defeated_conclusion (defeated by explicit Exception or strict counter-conclusion)
 * - conflicting_defaults (unresolved_conflict when two defeasible rules oppose without explicit priority)
 * - unresolved_exception (exception condition is uncertain/underdetermined)
 * - retracted_conclusion (when supporting premise is retracted)
 *
 * Open-World Assumption: absence of an exception does NOT entail ¬exception.
 * Never invents arbitrary developer/AI priority between conflicting defaults.
 */
import { AST, astKey, formatAst } from "./ast.js";
import { createProofTrace, substituteAst } from "./proof.js";
import { unifyPredicate, isGroundAst } from "./predicate.js";

function sameCtx(a, b) {
  return (a.scope || "genel") === (b.scope || "genel") &&
    (a.modality || "descriptive") === (b.modality || "descriptive") &&
    (a.scope || "genel") !== "belirsiz";
}

function ctxKey(r) {
  return `${r.scope || "genel"}::${r.modality || "descriptive"}`;
}

function negateAst(ast) {
  return ast.type === "Negation" ? ast.operand : AST.not(ast);
}

export function runDefeasibleReasoner(records, options = {}) {
  const budget = options.budget;
  const active = records.filter(r =>
    r && r.ast && r.status !== "retracted" &&
    r.scope !== "belirsiz" && (r.kind !== "unformalized" || r.formalAstConfirmed === true)
  );

  // Collect strict facts (user_confirmed or strict derived literals)
  const strictFacts = new Map(); // `${ctx}::${astKey}` -> record
  const groundPredFacts = [];
  const exceptionFacts = [];
  const defeasibleRules = [];

  for (const r of active) {
    if (r.ast.type === "DefeasibleRule") {
      defeasibleRules.push(r);
    } else if (r.ast.type === "Exception") {
      exceptionFacts.push(r);
    } else if (r.status !== "defeated" &&
               ["Proposition", "Predicate", "Negation"].includes(r.ast.type) &&
               isGroundAst(r.ast)) {
      strictFacts.set(`${ctxKey(r)}::${astKey(r.ast)}`, r);
      if (r.ast.type === "Predicate") groundPredFacts.push(r);
    }
  }

  const candidates = []; // { ruleRec, factRec, conclusionAst, subst, exceptions }
  const defeated = [];
  const unresolvedExceptions = [];
  const conflictingDefaults = [];
  const derived = [];
  const proofs = [];

  for (const ruleRec of defeasibleRules) {
    if (budget && !budget.checkTime()) break;
    const ck = ctxKey(ruleRec);
    const rule = ruleRec.ast;

    // 1. Propositional / ground antecedent match
    if (isGroundAst(rule.antecedent)) {
      const factRec = strictFacts.get(`${ck}::${astKey(rule.antecedent)}`);
      if (factRec && sameCtx(ruleRec, factRec)) {
        candidates.push({
          ruleRec,
          factRec,
          conclusionAst: rule.consequent,
          subst: {},
          ruleExceptions: rule.exceptions || []
        });
      }
    }
    // 2. Single-predicate pattern match (e.g. Bird(x) ⇒ Flies(x) + Bird(tweety))
    else if (rule.antecedent.type === "Predicate") {
      for (const factRec of groundPredFacts) {
        if (!sameCtx(ruleRec, factRec)) continue;
        const env = unifyPredicate(rule.antecedent, factRec.ast, {});
        if (env) {
          const instConsequent = substituteAst(rule.consequent, env);
          const instExceptions = (rule.exceptions || []).map(e => substituteAst(e, env));
          const substStrings = {};
          for (const [k, v] of Object.entries(env)) substStrings[k] = v.name;
          candidates.push({
            ruleRec,
            factRec,
            conclusionAst: instConsequent,
            subst: substStrings,
            ruleExceptions: instExceptions
          });
        }
      }
    }
  }

  // Evaluate defeat conditions for each candidate
  const surviving = [];
  for (const cand of candidates) {
    const ck = ctxKey(cand.ruleRec);
    const concKey = astKey(cand.conclusionAst);
    const negConcKey = astKey(negateAst(cand.conclusionAst));

    // Defeater 1: Strict counter-conclusion exists in same context (e.g., Penguin(tweety) → ¬Flies(tweety))
    const strictCounter = strictFacts.get(`${ck}::${negConcKey}`);
    // Defeater 2: Declared rule exception condition holds as a strict fact
    let matchedExceptionFact = null;
    for (const excAst of cand.ruleExceptions) {
      const ef = strictFacts.get(`${ck}::${astKey(excAst)}`);
      if (ef) { matchedExceptionFact = ef; break; }
    }
    // Defeater 3: Standalone Exception AST targeting this rule or matching a strict fact
    if (!matchedExceptionFact) {
      for (const exRec of exceptionFacts) {
        if (!sameCtx(cand.ruleRec, exRec)) continue;
        if (exRec.ast.targetRuleId && exRec.ast.targetRuleId !== cand.ruleRec.id) continue;
        const ef = strictFacts.get(`${ck}::${astKey(exRec.ast.condition)}`);
        if (ef) { matchedExceptionFact = ef; break; }
      }
    }

    if (strictCounter || matchedExceptionFact) {
      const defeaterRec = strictCounter || matchedExceptionFact;
      defeated.push({
        conclusionFormula: formatAst(cand.conclusionAst),
        conclusionAst: cand.conclusionAst,
        ruleId: cand.ruleRec.id,
        premiseIds: [cand.ruleRec.id, cand.factRec.id],
        defeatedBy: defeaterRec.id,
        defeatReason: strictCounter ? "strict_counter_conclusion" : "explicit_exception_satisfied",
        status: "defeated_conclusion",
        scope: cand.ruleRec.scope || "genel"
      });
      continue;
    }

    // Check for unresolved exception (exception exists as unformalized/uncertain record)
    const hasUncertainExc = cand.ruleExceptions.some(excAst =>
      records.some(r => r.epistemicStatus === "uncertain" && r.quote && formatAst(excAst).includes(r.atom || "__none__"))
    );
    if (hasUncertainExc) {
      unresolvedExceptions.push({
        ruleId: cand.ruleRec.id,
        conclusionFormula: formatAst(cand.conclusionAst),
        status: "unresolved_exception"
      });
    }

    surviving.push({ ...cand, ck, concKey, negConcKey });
  }

  // Detect conflicting defaults (P ⇒ Q vs R ⇒ ¬Q) WITHOUT choosing an arbitrary winner!
  const conflictedIndices = new Set();
  for (let i = 0; i < surviving.length; i++) {
    for (let j = i + 1; j < surviving.length; j++) {
      const a = surviving[i];
      const b = surviving[j];
      if (a.ck === b.ck && a.concKey === b.negConcKey) {
        conflictedIndices.add(i);
        conflictedIndices.add(j);
        conflictingDefaults.push({
          ruleA: a.ruleRec.id,
          ruleB: b.ruleRec.id,
          conclusionA: formatAst(a.conclusionAst),
          conclusionB: formatAst(b.conclusionAst),
          status: "unresolved_conflict",
          relation: "conflicting_defaults",
          scope: a.ruleRec.scope || "genel",
          explanationTr: "İki istisnaya açık kural birbiriyle çatışıyor; açık öncelik belirtilmediği için kazanan seçilmedi."
        });
      }
    }
  }

  // Emit surviving non-conflicting defeasible conclusions (strictly tagged defeasible_conclusion!)
  const emittedKeys = new Set();
  for (let i = 0; i < surviving.length; i++) {
    if (conflictedIndices.has(i)) continue;
    const cand = surviving[i];
    const fullKey = `${cand.ck}::${cand.concKey}`;
    if (emittedKeys.has(fullKey) || strictFacts.has(fullKey)) continue;
    emittedKeys.add(fullKey);

    const depth = Math.max(cand.ruleRec.derivationDepth || 0, cand.factRec.derivationDepth || 0) + 1;
    if (budget && !budget.tickProofNode(depth)) break;

    const id = `ddf${derived.length + 1}`;
    const proof = createProofTrace({
      proofSequence: options.proofSequence || null,
      conclusionId: id,
      conclusionAst: cand.conclusionAst,
      premiseIds: [cand.ruleRec.id, cand.factRec.id],
      premiseRevisions: { [cand.ruleRec.id]: cand.ruleRec.revision || 1, [cand.factRec.id]: cand.factRec.revision || 1 },
      ruleName: "defeasible_mp",
      ruleType: "defeasible",
      logicModule: "defeasible",
      substitutions: cand.subst,
      derivationDepth: depth,
      context: { scope: cand.ruleRec.scope || "genel", modality: cand.ruleRec.modality || "descriptive" },
      assumptions: ["open_world_no_known_defeater"],
      exceptions: cand.ruleExceptions.map(formatAst),
      status: "defeasible"
    });

    derived.push({
      id,
      ast: cand.conclusionAst,
      kind: "literal",
      atom: astKey(cand.conclusionAst.type === "Negation" ? cand.conclusionAst.operand : cand.conclusionAst),
      negated: cand.conclusionAst.type === "Negation",
      scope: cand.ruleRec.scope || "genel",
      modality: cand.ruleRec.modality || "descriptive",
      statement: formatAst(cand.conclusionAst),
      status: "defeasible",
      derivationStatus: "defeasible_conclusion",
      logicModule: "defeasible",
      derivationDepth: depth,
      proofIds: [proof.proofId],
      proof: [cand.ruleRec.id, cand.factRec.id],
      ruleId: "defeasible_mp",
      revision: 1
    });
    proofs.push(proof);
  }

  return { derived, proofs, defeated, conflictingDefaults, unresolvedExceptions };
}
