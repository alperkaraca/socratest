/**
 * Socratest Sprint 05 (v5.0.0) — Independent Mathematical Reference Oracles (§11)
 *
 * Strictly independent of SADE's production reasoning engines.
 * Used EXCLUSIVELY for verification and scientific benchmarking.
 */

// 1. PROPOSITIONAL LOGIC: Independent Bounded Truth-Table Enumeration Oracle
function collectPropAtoms(ast, out = new Set()) {
  if (!ast || typeof ast !== "object") return out;
  if (ast.type === "Proposition" && ast.atom) out.add(ast.atom);
  for (const k of ["operand", "left", "right", "antecedent", "consequent"]) {
    if (ast[k]) collectPropAtoms(ast[k], out);
  }
  return out;
}

function evalPropAst(ast, valuation) {
  if (!ast || typeof ast !== "object") throw new Error("invalid_prop_ast");
  switch (ast.type) {
    case "Proposition":
      return Boolean(valuation[ast.atom]);
    case "Negation":
      return !evalPropAst(ast.operand, valuation);
    case "Conjunction":
      return evalPropAst(ast.left, valuation) && evalPropAst(ast.right, valuation);
    case "Disjunction":
      return evalPropAst(ast.left, valuation) || evalPropAst(ast.right, valuation);
    case "Implication":
      return !evalPropAst(ast.antecedent, valuation) || evalPropAst(ast.consequent, valuation);
    default:
      throw new Error(`unsupported_propositional_node:${ast.type}`);
  }
}

export function checkPropositionalEntailmentOracle(premises = [], query = null, maxVars = 10) {
  const atoms = new Set();
  for (const p of premises) collectPropAtoms(p, atoms);
  if (query) collectPropAtoms(query, atoms);
  const atomList = [...atoms].sort();
  if (atomList.length > maxVars) {
    return {
      oracle: "propositional_truth_table",
      status: "exceeded_variable_bound",
      variableCount: atomList.length,
      maxVars,
      entailed: null
    };
  }
  const totalValuations = 1 << atomList.length;
  let satisfyingPremiseValuations = 0;
  let countermodel = null;

  for (let mask = 0; mask < totalValuations; mask++) {
    const val = {};
    for (let i = 0; i < atomList.length; i++) {
      val[atomList[i]] = Boolean((mask >> i) & 1);
    }
    const allPremisesTrue = premises.every(p => evalPropAst(p, val));
    if (allPremisesTrue) {
      satisfyingPremiseValuations++;
      if (query && !evalPropAst(query, val)) {
        countermodel = val;
        break;
      }
    }
  }

  return {
    oracle: "propositional_truth_table",
    status: "complete",
    variableCount: atomList.length,
    valuationsChecked: totalValuations,
    premisesSatisfiable: satisfyingPremiseValuations > 0,
    entailed: satisfyingPremiseValuations === 0 ? "vacuously_classical_inconsistent" : countermodel === null,
    countermodel
  };
}

// 2. PREDICATE & QUANTIFIER LOGIC: Bounded Finite-Domain Model Checker
export function checkFiniteDomainPredicateOracle(premises = [], query = null, domain = ["d1", "d2"]) {
  // Collect unary predicates & constants
  const predicates = new Set();
  const constants = new Set(domain);
  const scan = (n) => {
    if (!n || typeof n !== "object") return;
    if (n.type === "Predicate" && n.name) {
      predicates.add(n.name);
      for (const a of n.args || []) {
        if (typeof a === "string" && a.length > 1) constants.add(a);
      }
    }
    for (const k of ["body", "operand", "left", "right", "antecedent", "consequent"]) {
      if (n[k]) scan(n[k]);
    }
  };
  for (const p of premises) scan(p);
  if (query) scan(query);

  const dom = [...constants];
  const predList = [...predicates].sort();
  const totalBits = predList.length * dom.length;
  if (totalBits > 12) {
    return {
      oracle: "finite_domain_predicate_model_checker",
      status: "exceeded_model_bound",
      domainSize: dom.length,
      scopeNote: "Sonlu-alan taraması üst sınırı aşıldı; genel birinci-derece geçerlilik iddia edilmez."
    };
  }

  const evalFol = (node, env, interp) => {
    switch (node.type) {
      case "Predicate": {
        const argVal = env[node.args[0]] ?? node.args[0];
        return Boolean(interp[`${node.name}:${argVal}`]);
      }
      case "Negation":
        return !evalFol(node.operand, env, interp);
      case "Conjunction":
        return evalFol(node.left, env, interp) && evalFol(node.right, env, interp);
      case "Disjunction":
        return evalFol(node.left, env, interp) || evalFol(node.right, env, interp);
      case "Implication":
        return !evalFol(node.antecedent, env, interp) || evalFol(node.consequent, env, interp);
      case "Universal":
        return dom.every(el => evalFol(node.body, { ...env, [node.variable]: el }, interp));
      case "Existential":
        return dom.some(el => evalFol(node.body, { ...env, [node.variable]: el }, interp));
      default:
        throw new Error(`unsupported_fol_node:${node.type}`);
    }
  };

  const totalModels = 1 << totalBits;
  let countermodel = null;
  let modelsSatisfyingPremises = 0;
  for (let m = 0; m < totalModels; m++) {
    const interp = {};
    let bit = 0;
    for (const p of predList) {
      for (const d of dom) {
        interp[`${p}:${d}`] = Boolean((m >> bit) & 1);
        bit++;
      }
    }
    if (premises.every(pr => evalFol(pr, {}, interp))) {
      modelsSatisfyingPremises++;
      if (query && !evalFol(query, {}, interp)) {
        countermodel = interp;
        break;
      }
    }
  }

  return {
    oracle: "finite_domain_predicate_model_checker",
    status: "complete",
    domain: dom,
    modelsChecked: totalModels,
    modelsSatisfyingPremises,
    verdict: countermodel ? "finite_domain_countermodel" : "valid_in_tested_finite_models",
    establishesGeneralFirstOrderValidity: false,
    countermodel,
    scopeNote: "Sonlu-alan taramasında karşı-model bulunmaması, genel (sınırsız) birinci-derece mantık geçerliliğini tek başına kanıtlamaz."
  };
}

// 3. DEONTIC & DEFEASIBLE LOGIC: Independent Semantics Oracle
export function checkDeonticDefeasibleOracle(premises = [], query = null) {
  if (query?.type === "Normative") {
    const hasNormativePremise = premises.some(p => p.type === "Normative" || (p.type === "Implication" && p.consequent?.type === "Normative"));
    if (!hasNormativePremise) {
      return {
        oracle: "deontic_is_ought_firewall",
        entailed: false,
        reason: "is_ought_barrier_no_normative_premise"
      };
    }
  }
  const activeFacts = new Set(premises.filter(p => p.type === "Proposition").map(p => p.atom));
  for (const p of premises) {
    if (p.type === "DefeasibleRule" && p.consequent?.type === "Proposition" && query?.type === "Proposition" && p.consequent.atom === query.atom) {
      const antOk = p.antecedent?.type === "Proposition" && activeFacts.has(p.antecedent.atom);
      const excTriggered = (p.exceptions || []).some(e => e.type === "Proposition" && activeFacts.has(e.atom));
      return {
        oracle: "defeasible_exception_semantics",
        entailed: antOk && !excTriggered,
        defeatedByException: excTriggered
      };
    }
  }
  return { oracle: "deontic_defeasible_oracle", entailed: null, reason: "outside_declared_subset" };
}

// 4. FUZZY REASONING: Independent Analytic Membership & Trapezoidal Centroid Oracle
export function evaluateFuzzyMembershipOracle(mfSpec, x) {
  if (x === null || x === undefined) return { value: null, status: "unknown" };
  if (typeof x !== "number" || !Number.isFinite(x)) return { value: null, status: "invalid" };
  const t = mfSpec.membershipFunctionType;
  const p = mfSpec.membershipFunctionParameters;
  let mu = 0;
  if (t === "triangular") {
    if (x <= p.a || x >= p.c) mu = (x === p.b ? 1 : 0);
    else if (x === p.b) mu = 1;
    else if (x < p.b) mu = (x - p.a) / (p.b - p.a);
    else mu = (p.c - x) / (p.c - p.b);
  } else if (t === "trapezoidal") {
    if (x < p.a || x > p.d) mu = 0;
    else if (x >= p.b && x <= p.c) mu = 1;
    else if (x < p.b) mu = p.b === p.a ? 1 : (x - p.a) / (p.b - p.a);
    else mu = p.d === p.c ? 1 : (p.d - x) / (p.d - p.c);
  } else if (t === "gaussian") {
    mu = Math.exp(-0.5 * Math.pow((x - p.mean) / p.sigma, 2));
  } else if (t === "singleton") {
    const tol = p.tolerance ?? 1e-9;
    mu = Math.abs(x - p.c) <= tol ? 1 : 0;
  } else if (t === "piecewise_linear") {
    const pts = p.points;
    if (x <= pts[0].x) mu = pts[0].y;
    else if (x >= pts[pts.length - 1].x) mu = pts[pts.length - 1].y;
    else {
      for (let i = 0; i < pts.length - 1; i++) {
        if (x >= pts[i].x && x <= pts[i + 1].x) {
          const frac = (x - pts[i].x) / (pts[i + 1].x - pts[i].x);
          mu = pts[i].y + frac * (pts[i + 1].y - pts[i].y);
          break;
        }
      }
    }
  } else {
    return { value: null, status: "unsupported" };
  }
  return { value: Math.max(0, Math.min(1, mu)), status: "defined" };
}

export function computeCentroidOracle(samples = []) {
  if (!Array.isArray(samples) || samples.length < 2) {
    return { value: null, status: "no_active_output" };
  }
  // Independent trapezoidal numerical integration
  let num = 0;
  let den = 0;
  for (let i = 0; i < samples.length - 1; i++) {
    const x0 = samples[i].x;
    const x1 = samples[i + 1].x;
    const y0 = samples[i].mu;
    const y1 = samples[i + 1].mu;
    const dx = x1 - x0;
    num += 0.5 * (x0 * y0 + x1 * y1) * dx;
    den += 0.5 * (y0 + y1) * dx;
  }
  if (den <= 1e-12) return { value: null, status: "no_active_output" };
  return { value: num / den, status: "defined" };
}

// 5. ARGUMENTATION SEMANTICS: Independent Dung Grounded Extension Fixed-Point Oracle
export function computeDungGroundedOracle(nodes = [], attacks = []) {
  const nodeSet = new Set(nodes);
  const attackersOf = new Map([...nodeSet].map(n => [n, new Set()]));
  for (const [src, dst] of attacks) {
    if (nodeSet.has(src) && nodeSet.has(dst)) attackersOf.get(dst).add(src);
  }
  const inSet = new Set();
  const outSet = new Set();

  let changed = true;
  while (changed) {
    changed = false;
    for (const n of nodeSet) {
      if (inSet.has(n) || outSet.has(n)) continue;
      const attackers = [...attackersOf.get(n)];
      if (attackers.every(a => outSet.has(a))) {
        inSet.add(n);
        changed = true;
      } else if (attackers.some(a => inSet.has(a))) {
        outSet.add(n);
        changed = true;
      }
    }
  }
  const undecidedSet = [...nodeSet].filter(n => !inSet.has(n) && !outSet.has(n)).sort();
  return {
    oracle: "dung_grounded_fixed_point",
    inSet: [...inSet].sort(),
    outSet: [...outSet].sort(),
    undecidedSet
  };
}
