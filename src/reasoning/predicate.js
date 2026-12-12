/**
 * Socratest Sprint 03 — Bounded Predicate Logic Engine
 *
 * Formal subset: function-free, range-restricted unary and binary predicates (arity 1..2),
 * named constants, variable substitution, arity checking, restricted unification,
 * and function-free Horn clause chaining.
 *
 * Explicitly out of scope: recursive function symbols, unbounded term generation,
 * unrestricted first-order theorem proving.
 */
import { term } from "../core/model.js";
import { astKey, formatAst } from "./ast.js";
import { createProofTrace, substituteAst } from "./proof.js";

function sameCtx(a, b) {
  return (a.scope || "genel") === (b.scope || "genel") &&
    (a.modality || "descriptive") === (b.modality || "descriptive") &&
    (a.scope || "genel") !== "belirsiz";
}

function ctxKey(r) {
  return `${r.scope || "genel"}::${r.modality || "descriptive"}`;
}

export function isGroundAst(node) {
  if (!node || typeof node !== "object") return true;
  if (node.type === "Variable") return false;
  if (node.type === "Predicate") return (node.args || []).every(isGroundAst);
  if (node.type === "Negation") return isGroundAst(node.operand);
  if (node.type === "Conjunction" || node.type === "Disjunction") return (node.operands || []).every(isGroundAst);
  if (node.type === "Implication") return isGroundAst(node.antecedent) && isGroundAst(node.consequent);
  return true;
}

/**
 * Restricted unification between a pattern Predicate (may contain Variables)
 * and a ground Predicate (only Constants). Preserves predicate name, exact arity,
 * and strict argument order.
 */
export function unifyPredicate(pattern, ground, env = {}) {
  if (!pattern || !ground || pattern.type !== "Predicate" || ground.type !== "Predicate") return null;
  if (term(pattern.name) !== term(ground.name)) return null;
  if (pattern.args.length !== ground.args.length) return null;

  const nextEnv = { ...env };
  for (let i = 0; i < pattern.args.length; i++) {
    const pArg = pattern.args[i];
    const gArg = ground.args[i];
    if (gArg.type !== "Constant") return null;
    if (pArg.type === "Constant") {
      if (term(pArg.name) !== term(gArg.name)) return null;
    } else if (pArg.type === "Variable") {
      const vName = term(pArg.name);
      if (Object.hasOwn(nextEnv, vName)) {
        if (term(nextEnv[vName].name) !== term(gArg.name)) return null;
      } else {
        nextEnv[vName] = gArg;
      }
    } else {
      return null;
    }
  }
  return nextEnv;
}

function collectConjunctionPredicates(node, acc = []) {
  if (!node) return acc;
  if (node.type === "Conjunction") {
    collectConjunctionPredicates(node.operands[0], acc);
    collectConjunctionPredicates(node.operands[1], acc);
  } else {
    acc.push(node);
  }
  return acc;
}

function unwrapUniversals(ast) {
  const vars = [];
  let cur = ast;
  while (cur && cur.type === "Universal") {
    vars.push(term(cur.variable));
    cur = cur.body;
  }
  return { vars, body: cur };
}

function collectPredicateArities(node, map, conflicts, recordId) {
  if (!node || typeof node !== "object") return;
  if (node.type === "Predicate") {
    const pName = term(node.name);
    const arity = Array.isArray(node.args) ? node.args.length : 0;
    if (map.has(pName) && map.get(pName) !== arity) {
      conflicts.push({
        recordId,
        predicate: pName,
        expectedArity: map.get(pName),
        actualArity: arity
      });
    } else {
      map.set(pName, arity);
    }
    return;
  }
  if (node.operand) collectPredicateArities(node.operand, map, conflicts, recordId);
  if (node.operands) node.operands.forEach(o => collectPredicateArities(o, map, conflicts, recordId));
  if (node.antecedent) collectPredicateArities(node.antecedent, map, conflicts, recordId);
  if (node.consequent) collectPredicateArities(node.consequent, map, conflicts, recordId);
  if (node.body) collectPredicateArities(node.body, map, conflicts, recordId);
}

/**
 * Evaluates function-free, range-restricted Horn predicate rules over ground facts.
 * Example: Parent(a, b), Parent(b, c), ∀x ∀y ∀z (Parent(x, y) ∧ Parent(y, z) → Grandparent(x, z))
 *          ∴ Grandparent(a, c)
 */
export function runPredicateReasoner(records, options = {}) {
  const budget = options.budget;
  const arityMap = new Map();
  const arityConflicts = [];
  const derived = [];
  const proofs = [];

  const active = records.filter(r =>
    r && r.ast && r.status !== "retracted" && r.status !== "defeated" &&
    r.scope !== "belirsiz" && (r.kind !== "unformalized" || r.formalAstConfirmed === true)
  );

  // 1. Check predicate arity consistency across all active records
  const badArityIds = new Set();
  for (const r of active) {
    const before = arityConflicts.length;
    collectPredicateArities(r.ast, arityMap, arityConflicts, r.id);
    if (arityConflicts.length > before) {
      badArityIds.add(r.id);
    }
  }

  const validActive = active.filter(r => !badArityIds.has(r.id));

  // Separate ground predicate facts and range-restricted predicate Horn rules
  const factsByCtx = new Map(); // ctxKey -> Map<astKey, record>
  const rules = [];

  function registerFact(rec) {
    const ck = ctxKey(rec);
    if (!factsByCtx.has(ck)) factsByCtx.set(ck, new Map());
    const bucket = factsByCtx.get(ck);
    const k = astKey(rec.ast);
    if (!bucket.has(k)) {
      bucket.set(k, rec);
      return true;
    }
    return false;
  }

  for (const r of validActive) {
    if ((r.ast.type === "Predicate" || (r.ast.type === "Negation" && r.ast.operand.type === "Predicate")) && isGroundAst(r.ast)) {
      registerFact(r);
    } else {
      const { vars, body } = unwrapUniversals(r.ast);
      if (vars.length > 0 && body && body.type === "Implication") {
        const antAtoms = collectConjunctionPredicates(body.antecedent);
        const head = body.consequent;
        const headIsPred = head.type === "Predicate" || (head.type === "Negation" && head.operand.type === "Predicate");
        if (headIsPred && antAtoms.every(a => a.type === "Predicate")) {
          // Range-restriction check: every variable in head must appear in at least one antecedent predicate
          const antVars = new Set();
          for (const a of antAtoms) {
            for (const arg of a.args) if (arg.type === "Variable") antVars.add(term(arg.name));
          }
          const headPred = head.type === "Negation" ? head.operand : head;
          const rangeRestricted = headPred.args.every(arg => arg.type !== "Variable" || antVars.has(term(arg.name)));
          if (rangeRestricted) {
            rules.push({ record: r, vars, antAtoms, head });
          }
        }
      }
    }
  }

  // Forward-chaining bounded fixpoint over function-free Horn rules
  let changed = true;
  while (changed) {
    if (budget && !budget.tickIteration()) break;
    changed = false;

    for (const rule of rules) {
      const ck = ctxKey(rule.record);
      const bucket = factsByCtx.get(ck);
      if (!bucket || bucket.size === 0) continue;

      const groundPredFacts = [...bucket.values()].filter(f => f.ast.type === "Predicate");

      // Backtracking substitution search across rule's antecedent conjunction
      const matches = [];
      function search(idx, env, usedFacts) {
        if (budget && !budget.checkTime()) return;
        if (matches.length >= 24) return;
        if (idx === rule.antAtoms.length) {
          matches.push({ env, usedFacts: [...usedFacts] });
          return;
        }
        const pattern = rule.antAtoms[idx];
        for (const factRec of groundPredFacts) {
          if (!sameCtx(rule.record, factRec)) continue;
          const nextEnv = unifyPredicate(pattern, factRec.ast, env);
          if (nextEnv) {
            usedFacts.push(factRec);
            search(idx + 1, nextEnv, usedFacts);
            usedFacts.pop();
          }
        }
      }
      search(0, {}, []);

      for (const match of matches) {
        const instantiatedHead = substituteAst(rule.head, match.env);
        if (!isGroundAst(instantiatedHead)) continue;
        const headKey = astKey(instantiatedHead);
        const premiseRecs = [rule.record, ...match.usedFacts];
        const depth = Math.max(...premiseRecs.map(p => p.derivationDepth || 0)) + 1;
        if (budget && !budget.tickProofNode(depth)) break;

        const substStrings = {};
        for (const [k, v] of Object.entries(match.env)) {
          substStrings[k] = v.name;
        }
        const premiseRevisions = {};
        for (const p of premiseRecs) premiseRevisions[p.id] = p.revision || 1;

        const ruleName = rule.antAtoms.length === 1 && rule.vars.length === 1
          ? "universal_instantiation"
          : "predicate_horn_mp";
        const logicModule = ruleName === "universal_instantiation" ? "quantifier" : "predicate";

        if (bucket.has(headKey)) {
          // Record independent alternative proof if not already recorded
          const existing = bucket.get(headKey);
          if (existing.status === "derived") {
            const sig = `${ruleName}:${premiseRecs.map(p => p.id).sort().join(",")}`;
            const dup = proofs.some(pr =>
              pr.conclusionId === existing.id &&
              `${pr.ruleName}:${pr.premiseIds.slice().sort().join(",")}` === sig
            );
            if (!dup) {
              proofs.push(createProofTrace({
                proofSequence: options.proofSequence || null,
                conclusionId: existing.id,
                conclusionAst: instantiatedHead,
                premiseIds: premiseRecs.map(p => p.id),
                premiseRevisions,
                ruleName,
                ruleType: "deductive",
                logicModule,
                substitutions: substStrings,
                derivationDepth: depth,
                context: { scope: rule.record.scope || "genel", modality: rule.record.modality || "descriptive" }
              }));
            }
          }
          continue;
        }

        const id = `dpr${derived.length + 1}`;
        const proof = createProofTrace({
          proofSequence: options.proofSequence || null,
          conclusionId: id,
          conclusionAst: instantiatedHead,
          premiseIds: premiseRecs.map(p => p.id),
          premiseRevisions,
          ruleName,
          ruleType: "deductive",
          logicModule,
          substitutions: substStrings,
          derivationDepth: depth,
          context: { scope: rule.record.scope || "genel", modality: rule.record.modality || "descriptive" }
        });

        const derivedRec = {
          id,
          ast: instantiatedHead,
          kind: "literal",
          atom: astKey(instantiatedHead.type === "Negation" ? instantiatedHead.operand : instantiatedHead),
          negated: instantiatedHead.type === "Negation",
          scope: rule.record.scope || "genel",
          modality: rule.record.modality || "descriptive",
          statement: formatAst(instantiatedHead),
          status: "derived",
          logicModule,
          derivationDepth: depth,
          proofIds: [proof.proofId],
          proof: premiseRecs.map(p => p.id),
          ruleId: ruleName,
          substitutions: substStrings,
          revision: 1
        };

        registerFact(derivedRec);
        derived.push(derivedRec);
        proofs.push(proof);
        changed = true;
      }
    }
  }

  return { derived, proofs, arityConflicts };
}
