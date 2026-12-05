/**
 * Socratest Sprint 03.5 — Fuzzy Logical Operator Families
 *
 * Explicitly defines coherent operator families without implicitly mixing families:
 * - min_max (default Zadeh): AND=min(a,b), OR=max(a,b), NOT=1-a
 * - product: AND=a*b, OR=a+b-a*b (probabilistic sum), NOT=1-a
 * - lukasiewicz: AND=max(0, a+b-1), OR=min(1, a+b), NOT=1-a
 *
 * Strictly separates:
 * - Mamdani rule activation (min / product)
 * - Fuzzy implication (Gödel, Łukasiewicz, Kleene-Dienes)
 * - Classical material implication (NOT used for fuzzy rule activation)
 */
import { roundFuzzy } from "./model.js";
import { validateMembershipDegree } from "./validation.js";

function requireUnit(v, name) {
  const check = validateMembershipDegree(v, name);
  if (!check.valid || check.status !== "defined") {
    throw new RangeError(`Geçersiz bulanık operatör girdisi (${name}): ${check.errors.join(",") || "unknown"}`);
  }
  return check.value;
}

function clampUnit(v) {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

export const OPERATOR_FAMILIES = Object.freeze({
  min_max: Object.freeze({
    id: "min_max",
    nameTr: "Zadeh Min-Max Ailesi (Varsayılan)",
    andFormula: "min(a, b)",
    orFormula: "max(a, b)",
    notFormula: "1 − a",
    properties: Object.freeze({
      commutative: true,
      associative: true,
      monotonic: true,
      idempotent: true,
      deMorganCompatible: true,
      andIdentity: 1,
      orIdentity: 0
    }),
    and: (a, b) => roundFuzzy(Math.min(requireUnit(a, "a"), requireUnit(b, "b"))),
    or: (a, b) => roundFuzzy(Math.max(requireUnit(a, "a"), requireUnit(b, "b"))),
    not: (a) => roundFuzzy(clampUnit(1 - requireUnit(a, "a"))),
    ruleActivation: (alpha, muConsequent) => roundFuzzy(Math.min(requireUnit(alpha, "alpha"), requireUnit(muConsequent, "muConsequent")))
  }),
  product: Object.freeze({
    id: "product",
    nameTr: "Çarpım / Olasılıksal Toplam Ailesi (Product)",
    andFormula: "a · b",
    orFormula: "a + b − a · b",
    notFormula: "1 − a",
    properties: Object.freeze({
      commutative: true,
      associative: true,
      monotonic: true,
      idempotent: false, // Product t-norm is NOT idempotent (0.5 * 0.5 = 0.25 != 0.5)
      deMorganCompatible: true,
      andIdentity: 1,
      orIdentity: 0
    }),
    and: (a, b) => {
      const ua = requireUnit(a, "a");
      const ub = requireUnit(b, "b");
      return roundFuzzy(clampUnit(ua * ub));
    },
    or: (a, b) => {
      const ua = requireUnit(a, "a");
      const ub = requireUnit(b, "b");
      return roundFuzzy(clampUnit(ua + ub - ua * ub));
    },
    not: (a) => roundFuzzy(clampUnit(1 - requireUnit(a, "a"))),
    ruleActivation: (alpha, muConsequent) => roundFuzzy(clampUnit(requireUnit(alpha, "alpha") * requireUnit(muConsequent, "muConsequent")))
  }),
  lukasiewicz: Object.freeze({
    id: "lukasiewicz",
    nameTr: "Łukasiewicz Ailesi",
    andFormula: "max(0, a + b − 1)",
    orFormula: "min(1, a + b)",
    notFormula: "1 − a",
    properties: Object.freeze({
      commutative: true,
      associative: true,
      monotonic: true,
      idempotent: false, // Łukasiewicz t-norm is NOT idempotent (max(0, 0.5+0.5-1) = 0 != 0.5)
      deMorganCompatible: true,
      andIdentity: 1,
      orIdentity: 0
    }),
    and: (a, b) => {
      const ua = requireUnit(a, "a");
      const ub = requireUnit(b, "b");
      return roundFuzzy(clampUnit(Math.max(0, ua + ub - 1)));
    },
    or: (a, b) => {
      const ua = requireUnit(a, "a");
      const ub = requireUnit(b, "b");
      return roundFuzzy(clampUnit(Math.min(1, ua + ub)));
    },
    not: (a) => roundFuzzy(clampUnit(1 - requireUnit(a, "a"))),
    ruleActivation: (alpha, muConsequent) => roundFuzzy(Math.min(requireUnit(alpha, "alpha"), requireUnit(muConsequent, "muConsequent")))
  })
});

export function getOperatorFamily(familyId = "min_max") {
  const fam = OPERATOR_FAMILIES[familyId];
  if (!fam) {
    throw new TypeError(`Bilinmeyen bulanık operatör ailesi: ${String(familyId)}`);
  }
  return fam;
}

export function foldOperator(familyId, op, values) {
  const fam = getOperatorFamily(familyId);
  if (!Array.isArray(values) || values.length === 0) {
    throw new RangeError("Operatör uygulaması için en az bir değer gereklidir.");
  }
  const fn = op === "OR" ? fam.or : fam.and;
  let acc = requireUnit(values[0], "v0");
  for (let i = 1; i < values.length; i++) {
    acc = fn(acc, requireUnit(values[i], `v${i}`));
  }
  return roundFuzzy(acc);
}

/**
 * Separate formal fuzzy implication functions (explicitly distinct from Mamdani rule activation
 * and from classical material implication).
 */
export const FUZZY_IMPLICATIONS = Object.freeze({
  godel: (a, b) => {
    const ua = requireUnit(a, "a");
    const ub = requireUnit(b, "b");
    return ua <= ub ? 1 : roundFuzzy(ub);
  },
  lukasiewicz: (a, b) => {
    const ua = requireUnit(a, "a");
    const ub = requireUnit(b, "b");
    return roundFuzzy(clampUnit(Math.min(1, 1 - ua + ub)));
  },
  kleene_dienes: (a, b) => {
    const ua = requireUnit(a, "a");
    const ub = requireUnit(b, "b");
    return roundFuzzy(clampUnit(Math.max(1 - ua, ub)));
  }
});

/**
 * Guard: rejects implicit mixing of operator families within a single inference call.
 */
export function assertOperatorFamilyConsistency(declaredFamily, rules = []) {
  const fam = getOperatorFamily(declaredFamily);
  const mismatched = [];
  for (const r of rules) {
    if (r && r.operatorFamily && r.operatorFamily !== fam.id) {
      mismatched.push({ ruleId: r.ruleId, ruleFamily: r.operatorFamily, expectedFamily: fam.id });
    }
  }
  if (mismatched.length > 0) {
    return {
      consistent: false,
      error: "mixed_operator_families_rejected",
      mismatched
    };
  }
  return { consistent: true, family: fam.id };
}
