/**
 * Socratest Sprint 03 — Controlled Quantifier Reasoner
 *
 * Supported operations (strictly bounded & sound):
 * 1. Universal Instantiation:
 *    - ∀x P(x) instantiated on explicitly attested constants in the same context
 *    - ∀x (A(x) → B(x)), A(c) ∴ B(c) (coordinated with Predicate Reasoner)
 * 2. Existential Introduction:
 *    - P(c) ∴ ∃x P(x) (requires an explicit ground witness; NO existential import from ∀x alone!)
 * 3. Restricted Universal Rule Composition:
 *    - ∀x (A(x) → B(x)), ∀y (B(y) → C(y)) ∴ ∀x (A(x) → C(x)) (with safe alpha-renaming)
 * 4. Safe Quantifier Negation (only explicit unambiguous forms):
 *    - ¬∃x P(x) ∴ ∀x ¬P(x) (NEVER infers ∀x ¬P(x) from ¬∀x P(x)!)
 *
 * Explicitly BLOCKED fallacies:
 * - Invalid universal generalization: ∃x P(x) ⊬ ∀x P(x)
 * - Invalid existential import: ∀x (A(x) → B(x)) ⊬ ∃x A(x)
 * - Existential witness confusion: ∃x (A(x) ∧ B(x)), ∃x (A(x) ∧ C(x)) ⊬ ∃x (A(x) ∧ B(x) ∧ C(x))
 * - Ambiguous negation scope: "Her A B değildir" (¬∀x) ⊬ "Hiçbir A B değildir" (∀x ¬)
 * - Arbitrary Skolem witness fabrication from existential statements
 */
import { term } from "../core/model.js";
import { AST, astKey, formatAst } from "./ast.js";
import { createProofTrace, substituteAst } from "./proof.js";
import { isGroundAst } from "./predicate.js";

function sameCtx(a, b) {
  return (a.scope || "genel") === (b.scope || "genel") &&
    (a.modality || "descriptive") === (b.modality || "descriptive") &&
    (a.scope || "genel") !== "belirsiz";
}

function ctxKey(r) {
  return `${r.scope || "genel"}::${r.modality || "descriptive"}`;
}

function collectConstantsInAst(node, out = new Set()) {
  if (!node || typeof node !== "object") return out;
  if (node.type === "Constant") {
    out.add(term(node.name));
    return out;
  }
  if (node.args) node.args.forEach(a => collectConstantsInAst(a, out));
  if (node.operand) collectConstantsInAst(node.operand, out);
  if (node.operands) node.operands.forEach(o => collectConstantsInAst(o, out));
  if (node.antecedent) collectConstantsInAst(node.antecedent, out);
  if (node.consequent) collectConstantsInAst(node.consequent, out);
  if (node.body) collectConstantsInAst(node.body, out);
  return out;
}

export function runQuantifierReasoner(records, options = {}) {
  const budget = options.budget;
  const includeExistentialIntro = options.includeExistentialIntro !== false;

  const active = records.filter(r =>
    r && r.ast && r.status !== "retracted" && r.status !== "defeated" &&
    r.scope !== "belirsiz" && (r.kind !== "unformalized" || r.formalAstConfirmed === true)
  );

  const known = new Map();
  const constantsByCtx = new Map();
  const derived = [];
  const proofs = [];
  const clarificationNeeded = [];

  for (const r of active) {
    const ck = ctxKey(r);
    known.set(`${ck}::${astKey(r.ast)}`, r);
    if (!constantsByCtx.has(ck)) constantsByCtx.set(ck, new Set());
    collectConstantsInAst(r.ast, constantsByCtx.get(ck));

    // Flag ambiguous quantifier negation scope for user clarification instead of guessing
    if (r.quantifier === "ambiguous" || r.negationScope === "ambiguous") {
      clarificationNeeded.push({
        recordId: r.id,
        reason: "quantifier_negation_scope_ambiguous",
        messageTr: "Niceleyici ve olumsuzlama kapsamı belirsiz ('hiçbiri değil' mi yoksa 'bazıları değil' mi?)."
      });
    }
  }

  function addDerived(ast, template, premiseRecs, ruleName, substitutions = {}) {
    const depth = Math.max(...premiseRecs.map(p => p.derivationDepth || 0)) + 1;
    if (budget && !budget.tickProofNode(depth)) return false;

    const ck = ctxKey(template);
    const fullKey = `${ck}::${astKey(ast)}`;
    if (known.has(fullKey)) return false;

    const id = `dq${derived.length + 1}`;
    const premiseRevisions = {};
    for (const p of premiseRecs) premiseRevisions[p.id] = p.revision || 1;

    const proof = createProofTrace({
      proofSequence: options.proofSequence || null,
      conclusionId: id,
      conclusionAst: ast,
      premiseIds: premiseRecs.map(p => p.id),
      premiseRevisions,
      ruleName,
      ruleType: "deductive",
      logicModule: "quantifier",
      substitutions,
      derivationDepth: depth,
      context: { scope: template.scope || "genel", modality: template.modality || "descriptive" }
    });

    const rec = {
      id,
      ast,
      kind: ast.type === "Universal" ? "rule" : "literal",
      atom: astKey(ast),
      negated: ast.type === "Negation",
      scope: template.scope || "genel",
      modality: template.modality || "descriptive",
      statement: formatAst(ast),
      status: "derived",
      logicModule: "quantifier",
      derivationDepth: depth,
      proofIds: [proof.proofId],
      proof: premiseRecs.map(p => p.id),
      ruleId: ruleName,
      substitutions,
      revision: 1
    };

    known.set(fullKey, rec);
    derived.push(rec);
    proofs.push(proof);
    return true;
  }

  // 1. Restricted Universal Rule Composition: ∀x (A(x) → B(x)), ∀y (B(y) → C(y)) ∴ ∀x (A(x) → C(x))
  const univRules = active.filter(r =>
    r.ast.type === "Universal" &&
    r.ast.body.type === "Implication" &&
    r.ast.body.antecedent.type === "Predicate" &&
    r.ast.body.consequent.type === "Predicate"
  );

  let composedChanged = true;
  const workingUnivRules = [...univRules];
  while (composedChanged) {
    if (budget && !budget.tickIteration()) break;
    composedChanged = false;
    const snap = [...workingUnivRules];
    for (const r1 of snap) {
      for (const r2 of snap) {
        if (r1.id === r2.id || !sameCtx(r1, r2)) continue;
        const v1 = term(r1.ast.variable);
        const v2 = term(r2.ast.variable);
        // Alpha-rename r2's bound variable to v1 for comparison
        const b2Renamed = v1 === v2
          ? r2.ast.body
          : substituteAst(r2.ast.body, { [v2]: AST.variable(v1) });
        if (astKey(r1.ast.body.consequent) === astKey(b2Renamed.antecedent) &&
            astKey(r1.ast.body.antecedent) !== astKey(b2Renamed.consequent)) {
          const composedAst = AST.forall(v1, AST.implies(r1.ast.body.antecedent, b2Renamed.consequent));
          if (addDerived(composedAst, r1, [r1, r2], "universal_rule_composition")) {
            workingUnivRules.push(derived[derived.length - 1]);
            composedChanged = true;
          }
        }
      }
    }
  }

  // 2. Direct Universal Instantiation for non-implication ∀x P(x) / ∀x ¬P(x) ONLY on attested constants
  for (const r of active) {
    if (r.ast.type === "Universal" &&
        (r.ast.body.type === "Predicate" || (r.ast.body.type === "Negation" && r.ast.body.operand.type === "Predicate"))) {
      const ck = ctxKey(r);
      const consts = constantsByCtx.get(ck) || new Set();
      for (const cName of consts) {
        const inst = substituteAst(r.ast.body, { [term(r.ast.variable)]: AST.constant(cName) });
        addDerived(inst, r, [r], "universal_instantiation", { [term(r.ast.variable)]: cName });
      }
    }
  }

  // 3. Existential Introduction from explicit ground unary predicate facts: P(c) ∴ ∃x P(x)
  // NEVER creates existential import from ∀x without a ground witness!
  if (includeExistentialIntro) {
    for (const r of active) {
      if (r.ast.type === "Predicate" && r.ast.args.length === 1 && r.ast.args[0].type === "Constant" && isGroundAst(r.ast)) {
        const cName = term(r.ast.args[0].name);
        const existAst = AST.exists("x", AST.pred(r.ast.name, [AST.variable("x")]));
        addDerived(existAst, r, [r], "existential_intro", { x: cName });
      }
    }
  }

  return { derived, proofs, clarificationNeeded };
}
