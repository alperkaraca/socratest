/**
 * Socratest Sprint 03 — Formal Knowledge Representation (Versioned AST)
 *
 * Backward-compatible with Sprint 01/02 Canonical Semantic Model v2.
 * Represents 13 formal logical constructs, validates structural/arity/binding/depth/size
 * constraints without eval(), and declares exact support status per construct.
 */
import { term, normalizeWhitespace } from "../core/model.js";
import { COMPUTATIONAL_LIMITS } from "./limits.js";

export const FORMAL_AST_VERSION = 1;

export const AST_NODE_TYPES = Object.freeze([
  "Proposition",
  "Predicate",
  "Constant",
  "Variable",
  "Negation",
  "Conjunction",
  "Disjunction",
  "Implication",
  "Universal",
  "Existential",
  "Normative",
  "DefeasibleRule",
  "Exception"
]);

export const DEONTIC_OPERATORS = Object.freeze(["O", "F", "Perm"]);

/**
 * Explicit support status matrix: representing a construct in the AST does NOT imply
 * full unrestricted theorem-proving support.
 */
export const OPERATOR_SUPPORT_MATRIX = Object.freeze({
  Proposition: { status: "supported", module: "propositional", note: "Atomic propositional literal with context" },
  Negation: { status: "supported", module: "propositional", note: "Classical & contradiction-tolerant negation" },
  Conjunction: { status: "supported", module: "propositional", note: "Conjunction introduction & elimination" },
  Disjunction: { status: "supported", module: "propositional", note: "Disjunction introduction & gated disjunctive syllogism" },
  Implication: { status: "supported", module: "propositional", note: "Modus Ponens, gated Modus Tollens, Hypothetical Syllogism" },
  Predicate: { status: "restricted", module: "predicate", note: "Function-free unary/binary predicates, arity-checked, range-restricted" },
  Constant: { status: "supported", module: "predicate", note: "Named individual constant" },
  Variable: { status: "restricted", module: "quantifier", note: "Must be explicitly bound by quantifier or range-restricted rule" },
  Universal: { status: "restricted", module: "quantifier", note: "Universal instantiation & restricted universal rule composition" },
  Existential: { status: "restricted", module: "quantifier", note: "Existential representation & introduction; no arbitrary Skolem witnesses" },
  Normative: { status: "restricted", module: "deontic", note: "O(P), F(P), Perm(P), ¬O(P); strict Is-Ought separation" },
  DefeasibleRule: { status: "restricted", module: "defeasible", note: "Defeasible P ⇒ Q with explicit exception defeat & no arbitrary default priority" },
  Exception: { status: "restricted", module: "defeasible", note: "Explicit defeater under open-world semantics" }
});

const IDENT_RE = /^[a-zçğıöşüA-ZÇĞIÖŞÜ_][a-zçğıöşüA-ZÇĞIÖŞÜ0-9_:-]{0,83}$/u;

export const AST = Object.freeze({
  prop: (atom) => ({ type: "Proposition", atom: term(atom) }),
  constant: (name) => ({ type: "Constant", name: term(name) }),
  variable: (name) => ({ type: "Variable", name: term(name) }),
  pred: (name, args = []) => ({
    type: "Predicate",
    name: normalizeWhitespace(name),
    args: Array.isArray(args) ? args : []
  }),
  not: (operand) => ({ type: "Negation", operand }),
  and: (left, right) => ({ type: "Conjunction", operands: [left, right] }),
  or: (left, right) => ({ type: "Disjunction", operands: [left, right] }),
  implies: (antecedent, consequent) => ({ type: "Implication", antecedent, consequent }),
  forall: (variable, body) => ({ type: "Universal", variable: term(variable), body }),
  exists: (variable, body) => ({ type: "Existential", variable: term(variable), body }),
  norm: (operator, operand, meta = {}) => ({
    type: "Normative",
    operator,
    operand,
    ...(meta.agent ? { agent: term(meta.agent) } : {}),
    ...(meta.condition ? { condition: meta.condition } : {}),
    ...(meta.source ? { source: normalizeWhitespace(meta.source) } : {})
  }),
  defeasible: (antecedent, consequent, exceptions = []) => ({
    type: "DefeasibleRule",
    antecedent,
    consequent,
    exceptions: Array.isArray(exceptions) ? exceptions : []
  }),
  exception: (condition, targetRuleId = "") => ({
    type: "Exception",
    condition,
    ...(targetRuleId ? { targetRuleId: String(targetRuleId) } : {})
  })
});

export function formatAst(node) {
  if (!node || typeof node !== "object") return "∅";
  switch (node.type) {
    case "Proposition": return node.atom;
    case "Constant": return node.name;
    case "Variable": return node.name;
    case "Predicate": return `${node.name}(${(node.args || []).map(formatAst).join(", ")})`;
    case "Negation": {
      const inner = formatAst(node.operand);
      const wrap = ["Conjunction", "Disjunction", "Implication", "DefeasibleRule"].includes(node.operand?.type);
      return wrap ? `¬(${inner})` : `¬${inner}`;
    }
    case "Conjunction": return `(${(node.operands || []).map(formatAst).join(" ∧ ")})`;
    case "Disjunction": return `(${(node.operands || []).map(formatAst).join(" ∨ ")})`;
    case "Implication": return `(${formatAst(node.antecedent)} → ${formatAst(node.consequent)})`;
    case "Universal": return `∀${node.variable} (${formatAst(node.body)})`;
    case "Existential": return `∃${node.variable} (${formatAst(node.body)})`;
    case "Normative": {
      const base = `${node.operator}(${formatAst(node.operand)})`;
      return node.condition ? `(${formatAst(node.condition)} → ${base})` : base;
    }
    case "DefeasibleRule": return `(${formatAst(node.antecedent)} ⇒ ${formatAst(node.consequent)})`;
    case "Exception": return `Exception(${formatAst(node.condition)})`;
    default: return "Unsupported";
  }
}

export function astKey(node) {
  if (!node || typeof node !== "object") return "null";
  switch (node.type) {
    case "Proposition": return `P:${term(node.atom)}`;
    case "Constant": return `C:${term(node.name)}`;
    case "Variable": return `V:${term(node.name)}`;
    case "Predicate": return `Pred:${term(node.name)}(${(node.args || []).map(astKey).join(",")})`;
    case "Negation": return `Not(${astKey(node.operand)})`;
    case "Conjunction": return `And(${(node.operands || []).map(astKey).join(",")})`;
    case "Disjunction": return `Or(${(node.operands || []).map(astKey).join(",")})`;
    case "Implication": return `Imp(${astKey(node.antecedent)},${astKey(node.consequent)})`;
    case "Universal": return `Forall(${term(node.variable)},${astKey(node.body)})`;
    case "Existential": return `Exists(${term(node.variable)},${astKey(node.body)})`;
    case "Normative": return `Norm(${node.operator},${astKey(node.operand)},${node.agent ? term(node.agent) : "*"},${node.condition ? astKey(node.condition) : "*"})`;
    case "DefeasibleRule": return `Def(${astKey(node.antecedent)},${astKey(node.consequent)})`;
    case "Exception": return `Exc(${astKey(node.condition)},${node.targetRuleId || "*"})`;
    default: return `Unknown:${String(node.type)}`;
  }
}

export function validateAst(node, options = {}) {
  const limits = { ...COMPUTATIONAL_LIMITS, ...(options.limits || {}) };
  const errors = [];
  const predicateArities = options.predicateArities instanceof Map ? options.predicateArities : new Map();
  const freeVariables = new Set();
  const predicatesUsed = new Set();
  const constantsUsed = new Set();
  let formulaSize = 0;
  let maxDepth = 0;

  // Validate context identity if provided
  if (options.context) {
    const ctx = options.context;
    if (typeof ctx.scope !== "string" || !normalizeWhitespace(ctx.scope)) {
      errors.push("invalid_context_scope");
    }
    if (ctx.modality && !["descriptive", "normative", "evaluative"].includes(ctx.modality)) {
      errors.push("invalid_context_modality");
    }
  }

  function walk(n, depth, boundVars) {
    if (!n || typeof n !== "object" || Array.isArray(n)) {
      errors.push("invalid_ast_node");
      return;
    }
    formulaSize += 1;
    if (depth > maxDepth) maxDepth = depth;
    if (depth > limits.MAX_AST_DEPTH) {
      errors.push("max_ast_depth_exceeded");
      return;
    }
    if (formulaSize > limits.MAX_FORMULA_SIZE) {
      errors.push("max_formula_size_exceeded");
      return;
    }
    if (!AST_NODE_TYPES.includes(n.type)) {
      errors.push(`invalid_operator:${String(n.type)}`);
      return;
    }

    switch (n.type) {
      case "Proposition":
        if (typeof n.atom !== "string" || !IDENT_RE.test(n.atom.trim())) {
          errors.push("invalid_proposition_atom");
        }
        break;
      case "Constant":
        if (typeof n.name !== "string" || !IDENT_RE.test(n.name.trim())) {
          errors.push("invalid_constant_name");
        } else {
          constantsUsed.add(term(n.name));
        }
        break;
      case "Variable":
        if (typeof n.name !== "string" || !IDENT_RE.test(n.name.trim())) {
          errors.push("invalid_variable_name");
        } else if (!boundVars.has(term(n.name))) {
          freeVariables.add(term(n.name));
          if (!options.allowFreeVariables) {
            errors.push(`unbound_variable:${term(n.name)}`);
          }
        }
        break;
      case "Predicate": {
        if (typeof n.name !== "string" || !IDENT_RE.test(n.name.trim())) {
          errors.push("invalid_predicate_name");
          break;
        }
        if (!Array.isArray(n.args) || n.args.length < 1 || n.args.length > limits.MAX_PREDICATE_ARITY) {
          errors.push(`invalid_predicate_arity:${n.name}:${Array.isArray(n.args) ? n.args.length : "none"}`);
          break;
        }
        const pKey = term(n.name);
        predicatesUsed.add(pKey);
        if (predicateArities.has(pKey) && predicateArities.get(pKey) !== n.args.length) {
          errors.push(`predicate_arity_mismatch:${n.name}:expected_${predicateArities.get(pKey)}_got_${n.args.length}`);
        } else {
          predicateArities.set(pKey, n.args.length);
        }
        for (const arg of n.args) {
          if (!arg || (arg.type !== "Constant" && arg.type !== "Variable")) {
            // Function-free restriction: nested function symbols are explicitly rejected
            errors.push(`unsupported_function_term_in_predicate:${n.name}`);
          } else {
            walk(arg, depth + 1, boundVars);
          }
        }
        break;
      }
      case "Negation":
        if (!n.operand) {
          errors.push("missing_negation_operand");
        } else {
          walk(n.operand, depth + 1, boundVars);
        }
        break;
      case "Conjunction":
      case "Disjunction":
        if (!Array.isArray(n.operands) || n.operands.length !== 2) {
          errors.push(`invalid_binary_arity:${n.type}`);
        } else {
          walk(n.operands[0], depth + 1, boundVars);
          walk(n.operands[1], depth + 1, boundVars);
        }
        break;
      case "Implication":
        if (!n.antecedent || !n.consequent) {
          errors.push("invalid_implication_arity");
        } else {
          walk(n.antecedent, depth + 1, boundVars);
          walk(n.consequent, depth + 1, boundVars);
        }
        break;
      case "Universal":
      case "Existential": {
        if (typeof n.variable !== "string" || !IDENT_RE.test(n.variable.trim()) || !n.body) {
          errors.push(`invalid_quantifier_scope:${n.type}`);
        } else {
          const nextBound = new Set(boundVars);
          nextBound.add(term(n.variable));
          walk(n.body, depth + 1, nextBound);
        }
        break;
      }
      case "Normative":
        if (!DEONTIC_OPERATORS.includes(n.operator) || !n.operand) {
          errors.push(`invalid_normative_operator:${String(n.operator)}`);
        } else {
          walk(n.operand, depth + 1, boundVars);
          if (n.condition) walk(n.condition, depth + 1, boundVars);
        }
        break;
      case "DefeasibleRule":
        if (!n.antecedent || !n.consequent) {
          errors.push("invalid_defeasible_rule");
        } else {
          // Range-restricted implicit universal binding for defeasible schematic rules (e.g., Bird(x) => Flies(x))
          const nextBound = new Set(boundVars);
          (function collectAntecedentVars(nodeToScan) {
            if (!nodeToScan || typeof nodeToScan !== "object") return;
            if (nodeToScan.type === "Variable" && typeof nodeToScan.name === "string" && IDENT_RE.test(nodeToScan.name.trim())) {
              nextBound.add(term(nodeToScan.name));
            } else if (nodeToScan.type === "Predicate" && Array.isArray(nodeToScan.args)) {
              for (const a of nodeToScan.args) collectAntecedentVars(a);
            } else if (nodeToScan.type === "Negation" && nodeToScan.operand) {
              collectAntecedentVars(nodeToScan.operand);
            } else if ((nodeToScan.type === "Conjunction" || nodeToScan.type === "Disjunction") && Array.isArray(nodeToScan.operands)) {
              for (const op of nodeToScan.operands) collectAntecedentVars(op);
            }
          })(n.antecedent);
          walk(n.antecedent, depth + 1, nextBound);
          walk(n.consequent, depth + 1, nextBound);
          if (Array.isArray(n.exceptions)) {
            for (const exc of n.exceptions) walk(exc, depth + 1, nextBound);
          }
        }
        break;
      case "Exception":
        if (!n.condition) {
          errors.push("invalid_exception_node");
        } else {
          walk(n.condition, depth + 1, boundVars);
        }
        break;
    }
  }

  walk(node, 1, new Set());

  if (predicatesUsed.size > limits.MAX_PREDICATES) errors.push("max_predicates_exceeded");
  if (constantsUsed.size > limits.MAX_CONSTANTS) errors.push("max_constants_exceeded");

  return {
    valid: errors.length === 0,
    errors: [...new Set(errors)],
    formulaSize,
    maxDepth,
    freeVariables: [...freeVariables],
    predicates: [...predicatesUsed],
    constants: [...constantsUsed],
    predicateArities
  };
}

/**
 * Backward-compatible bridge: converts any Sprint 01/02 proposition record into a Formal AST.
 * If the record already carries a validated `ast`, preserves it.
 * If `kind === "unformalized"` and no explicit AST is provided, returns `null` (unsupported).
 */
export function astFromPropositionRecord(record) {
  if (!record || typeof record !== "object") return null;
  if (record.ast && typeof record.ast === "object") {
    return record.ast;
  }
  if (record.kind === "unformalized" || !record.atom) return null;

  const head = record.negated ? AST.not(AST.prop(record.atom)) : AST.prop(record.atom);

  if (record.kind === "rule" && Array.isArray(record.conditions) && record.conditions.length > 0) {
    let ant = AST.prop(record.conditions[0]);
    for (let i = 1; i < record.conditions.length; i++) {
      ant = AST.and(ant, AST.prop(record.conditions[i]));
    }
    if (record.defeasible || (Array.isArray(record.exceptions) && record.exceptions.length > 0)) {
      const excs = (record.exceptions || []).map(e => AST.prop(e));
      return AST.defeasible(ant, head, excs);
    }
    return AST.implies(ant, head);
  }

  if (record.modality === "normative") {
    if (record.semanticCategory === "normative_prohibition") {
      return AST.norm("F", AST.prop(record.atom));
    }
    if (record.semanticCategory === "normative_permission") {
      return record.negationScope === "obligation"
        ? AST.not(AST.norm("O", AST.prop(record.atom)))
        : AST.norm("Perm", AST.prop(record.atom));
    }
    return AST.norm("O", head);
  }

  return head;
}
