/**
 * Socratest Sprint 03.5 — Deterministic Membership Function Engine
 *
 * Implements 5 mathematically specified membership functions:
 * - Triangular: μ(x; a, b, c)
 * - Trapezoidal: μ(x; a, b, c, d)
 * - Gaussian: μ(x; mean, sigma) with strict sigma > 0
 * - Singleton: μ(x; c, tolerance)
 * - Piecewise-Linear: μ(x; [(x_0, y_0), ..., (x_k, y_k)])
 *
 * Strictly preserves:
 * - Missing / unknown input -> { value: null, status: "unknown" } (NEVER 0!)
 * - Out-of-domain detection with explicit reporting
 * - Numerical stability & deterministic rounding
 */
import { FUZZY_LIMITS, NUMERICAL_TOLERANCE, roundFuzzy } from "./model.js";
import { isFiniteNumber, validateMembershipFunctionSpec } from "./validation.js";

export const MEMBERSHIP_FUNCTION_DOCS = Object.freeze({
  triangular: {
    nameTr: "Üçgen Üyelik Fonksiyonu",
    formula: "μ(x; a, b, c) = max(min((x − a)/(b − a), (c − x)/(c − b)), 0)",
    parameters: ["a (sol taban)", "b (tepe, μ=1)", "c (sağ taban)"],
    constraints: "a ≤ b ≤ c ve a < c",
    noteTr: "Tek bir tepe noktası etrafında doğrusal geçişli kavramlar için uygundur."
  },
  trapezoidal: {
    nameTr: "Yamuk (Trapezoidal) Üyelik Fonksiyonu",
    formula: "μ(x; a, b, c, d) = max(min((x − a)/(b − a), 1, (d − x)/(d − c)), 0)",
    parameters: ["a (sol taban)", "b (sol omuz, μ=1)", "c (sağ omuz, μ=1)", "d (sağ taban)"],
    constraints: "a ≤ b ≤ c ≤ d ve a < d",
    noteTr: "Kavrama tam üyeliğin bir aralık boyunca sürdüğü (plato) durumlar için uygundur."
  },
  gaussian: {
    nameTr: "Gauss Üyelik Fonksiyonu",
    formula: "μ(x; m, σ) = exp(−½ · ((x − m) / σ)²)",
    parameters: ["mean (merkez m)", "sigma (standart sapma σ > 0)"],
    constraints: "σ > 0 zorunludur",
    noteTr: "Keskin köşesiz, yumuşak ve simetrik geçişli kavramlar için uygundur."
  },
  singleton: {
    nameTr: "Tekil (Singleton) Üyelik Fonksiyonu",
    formula: "μ(x; c) = 1 eğer |x − c| ≤ ε, aksi halde 0",
    parameters: ["c (hedef nokta)", "tolerance (isteğe bağlı ε ≥ 0)"],
    constraints: "Sonlu c; ε ≥ 0",
    noteTr: "Yalnızca tek bir referans değerde tam üyelik tanımlar."
  },
  piecewise_linear: {
    nameTr: "Parçalı Doğrusal Üyelik Fonksiyonu",
    formula: "μ(x) = yᵢ + ((x − xᵢ)/(xᵢ₊₁ − xᵢ)) · (yᵢ₊₁ − yᵢ)",
    parameters: ["points: [{x, y}, ...] (en az 2 nokta, x sıralı, y ∈ [0,1])"],
    constraints: "x₀ ≤ x₁ ≤ ... ≤ xₖ ve her yᵢ ∈ [0, 1]",
    noteTr: "Kullanıcının kendi kırılma noktalarını tanımladığı esnek kavram sınırları için uygundur."
  }
});

function clampUnit(v) {
  if (!Number.isFinite(v)) return 0;
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

export function evaluateTriangular(x, { a, b, c }) {
  const check = validateMembershipFunctionSpec("triangular", { a, b, c });
  if (!check.valid) throw new RangeError(`Geçersiz üçgen parametreleri: ${check.errors.join(", ")}`);
  if (!isFiniteNumber(x)) throw new RangeError("x sonlu bir sayı olmalıdır.");

  if (x < a || x > c) return 0;
  if (x === b) return 1;
  if (x === a) return a === b ? 1 : 0;
  if (x === c) return b === c ? 1 : 0;
  if (x < b) {
    return b === a ? 1 : clampUnit((x - a) / (b - a));
  }
  return c === b ? 1 : clampUnit((c - x) / (c - b));
}

export function evaluateTrapezoidal(x, { a, b, c, d }) {
  const check = validateMembershipFunctionSpec("trapezoidal", { a, b, c, d });
  if (!check.valid) throw new RangeError(`Geçersiz yamuk parametreleri: ${check.errors.join(", ")}`);
  if (!isFiniteNumber(x)) throw new RangeError("x sonlu bir sayı olmalıdır.");

  if (x < a || x > d) return 0;
  if (x >= b && x <= c) return 1;
  if (x === a) return a === b ? 1 : 0;
  if (x === d) return c === d ? 1 : 0;
  if (x < b) {
    return b === a ? 1 : clampUnit((x - a) / (b - a));
  }
  return d === c ? 1 : clampUnit((d - x) / (d - c));
}

export function evaluateGaussian(x, { mean, sigma }) {
  const check = validateMembershipFunctionSpec("gaussian", { mean, sigma });
  if (!check.valid) throw new RangeError(`Geçersiz Gauss parametreleri: ${check.errors.join(", ")}`);
  if (!isFiniteNumber(x)) throw new RangeError("x sonlu bir sayı olmalıdır.");

  const z = (x - mean) / sigma;
  const val = Math.exp(-0.5 * z * z);
  return clampUnit(val);
}

export function evaluateSingleton(x, { c, tolerance = NUMERICAL_TOLERANCE }) {
  const check = validateMembershipFunctionSpec("singleton", { c, tolerance });
  if (!check.valid) throw new RangeError(`Geçersiz singleton parametreleri: ${check.errors.join(", ")}`);
  if (!isFiniteNumber(x)) throw new RangeError("x sonlu bir sayı olmalıdır.");

  return Math.abs(x - c) <= tolerance ? 1 : 0;
}

export function evaluatePiecewiseLinear(x, { points, outsideBehavior = "clamp" }) {
  const check = validateMembershipFunctionSpec("piecewise_linear", { points });
  if (!check.valid) throw new RangeError(`Geçersiz parçalı doğrusal parametreleri: ${check.errors.join(", ")}`);
  if (!isFiniteNumber(x)) throw new RangeError("x sonlu bir sayı olmalıdır.");

  const first = points[0];
  const last = points[points.length - 1];
  if (x < first.x) return outsideBehavior === "zero" ? 0 : clampUnit(first.y);
  if (x > last.x) return outsideBehavior === "zero" ? 0 : clampUnit(last.y);

  for (let i = 0; i < points.length; i++) {
    if (x === points[i].x) return clampUnit(points[i].y);
    if (i < points.length - 1 && x > points[i].x && x < points[i + 1].x) {
      const p0 = points[i];
      const p1 = points[i + 1];
      if (p1.x === p0.x) return clampUnit(p1.y);
      const t = (x - p0.x) / (p1.x - p0.x);
      return clampUnit(p0.y + t * (p1.y - p0.y));
    }
  }
  return clampUnit(last.y);
}

/**
 * Evaluates a FuzzySet or membership function descriptor at input `x`.
 * - Missing/null/undefined `x` returns `{ value: null, status: "unknown" }` (NEVER 0).
 * - Non-finite `x` returns `{ value: null, status: "invalid", error: "non_finite_input" }`.
 * - Out-of-domain `x`: rejected when `strictDomain: true`; otherwise explicitly flagged `inDomain: false`.
 */
export function evaluateMembership(mfSpec, x, options = {}) {
  if (x === null || x === undefined) {
    return {
      value: null,
      status: "unknown",
      inDomain: null,
      error: "missing_observation_not_zero"
    };
  }
  if (!isFiniteNumber(x)) {
    return {
      value: null,
      status: "invalid",
      inDomain: false,
      error: "non_finite_input"
    };
  }
  const mfType = mfSpec?.membershipFunctionType || mfSpec?.type;
  const params = mfSpec?.membershipFunctionParameters || mfSpec?.parameters;
  const hasDomain = isFiniteNumber(mfSpec?.domainMin) && isFiniteNumber(mfSpec?.domainMax);
  const domain = hasDomain ? { domainMin: mfSpec.domainMin, domainMax: mfSpec.domainMax } : null;

  const check = validateMembershipFunctionSpec(mfType, params, domain);
  if (!check.valid) {
    return {
      value: null,
      status: "invalid",
      inDomain: false,
      error: check.errors.join(",")
    };
  }

  let inDomain = true;
  if (domain && (x < domain.domainMin || x > domain.domainMax)) {
    inDomain = false;
    if (options.strictDomain !== false) {
      return {
        value: null,
        status: "out_of_domain",
        inDomain: false,
        error: `domain_bounds_exceeded:[${domain.domainMin},${domain.domainMax}]`
      };
    }
  }

  let raw;
  switch (mfType) {
    case "triangular": raw = evaluateTriangular(x, params); break;
    case "trapezoidal": raw = evaluateTrapezoidal(x, params); break;
    case "gaussian": raw = evaluateGaussian(x, params); break;
    case "singleton": raw = evaluateSingleton(x, params); break;
    case "piecewise_linear": raw = evaluatePiecewiseLinear(x, params); break;
    default:
      return { value: null, status: "invalid", inDomain, error: "unsupported_mf_type" };
  }

  return {
    value: roundFuzzy(clampUnit(raw)),
    rawValue: clampUnit(raw),
    status: "defined",
    mfType,
    inDomain,
    formula: MEMBERSHIP_FUNCTION_DOCS[mfType]?.formula || ""
  };
}

/**
 * Deterministically samples a membership curve over [domainMin, domainMax] for UI preview & aggregation.
 */
export function sampleMembershipCurve(mfSpec, steps = 50) {
  const domainMin = Number(mfSpec?.domainMin ?? 0);
  const domainMax = Number(mfSpec?.domainMax ?? 10);
  if (!isFiniteNumber(domainMin) || !isFiniteNumber(domainMax) || domainMin >= domainMax) {
    throw new RangeError("Örnekleme için geçerli [domainMin, domainMax] aralığı gerekir.");
  }
  const boundedSteps = Math.max(2, Math.min(Math.floor(steps), FUZZY_LIMITS.MAX_SAMPLING_RESOLUTION));
  const stepSize = (domainMax - domainMin) / boundedSteps;
  const samples = [];
  for (let i = 0; i <= boundedSteps; i++) {
    const x = i === boundedSteps ? domainMax : domainMin + i * stepSize;
    const res = evaluateMembership(mfSpec, x, { strictDomain: false });
    samples.push({ x: roundFuzzy(x), mu: res.status === "defined" ? res.value : 0 });
  }
  return {
    domainMin,
    domainMax,
    steps: boundedSteps,
    truncated: steps > FUZZY_LIMITS.MAX_SAMPLING_RESOLUTION,
    samples
  };
}
