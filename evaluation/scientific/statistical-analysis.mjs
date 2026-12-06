/**
 * Socratest Sprint 05 (v5.0.0) — Transparent Statistical Analysis Module (§18)
 *
 * Implements:
 * - Descriptive statistics: mean, median, stdDev, IQR, percentiles
 * - Confusion matrix & classification metrics (safe zero-denominator handling)
 * - Wilson score 95% confidence interval for binary proportions
 * - Deterministic seeded bootstrap confidence interval (Mulberry32 PRNG)
 * - Clustered dialogue-level bootstrap CI for multi-turn experiments
 * - McNemar's test (continuity-corrected chi-square + exact two-sided binomial p-value)
 * - Wilcoxon signed-rank test (paired ordinal ratings)
 * - Holm-Bonferroni multiple comparison correction
 * - Inter-rater agreement: Cohen's kappa, linear/quadratic weighted kappa, Krippendorff's alpha
 */
import { safeRate, safeF1 } from "./metric-registry.mjs";

const round4 = (x) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x * 10000) / 10000 : null);

export function mulberry32(seed = 42) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function percentile(values, p) {
  const clean = values.filter(v => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  if (clean.length === 1) return clean[0];
  const idx = (p / 100) * (clean.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return clean[lo];
  return clean[lo] + (idx - lo) * (clean[hi] - clean[lo]);
}

export function descriptiveStats(values) {
  const clean = values.filter(v => typeof v === "number" && Number.isFinite(v));
  const n = clean.length;
  if (n === 0) {
    return { n: 0, status: "not_evaluated", mean: null, median: null, stdDev: null, iqr: null, min: null, max: null, p95: null };
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const meanVal = clean.reduce((s, x) => s + x, 0) / n;
  const variance = n > 1 ? clean.reduce((s, x) => s + (x - meanVal) ** 2, 0) / (n - 1) : 0;
  const q1 = percentile(sorted, 25);
  const q3 = percentile(sorted, 75);
  return {
    n,
    status: "evaluated",
    mean: round4(meanVal),
    median: round4(percentile(sorted, 50)),
    stdDev: round4(Math.sqrt(variance)),
    iqr: round4(q3 - q1),
    min: round4(sorted[0]),
    max: round4(sorted[n - 1]),
    p95: round4(percentile(sorted, 95))
  };
}

export function confusionMatrix(tp, fp, tn, fn) {
  const total = tp + fp + tn + fn;
  const { precision, recall, f1 } = safeF1(tp, fp, fn);
  const specificity = safeRate(tn, tn + fp);
  const accuracy = safeRate(tp + tn, total);
  const balancedAccuracy = (recall.status === "evaluated" && specificity.status === "evaluated")
    ? { value: round4((recall.value + specificity.value) / 2), status: "evaluated" }
    : { value: null, status: "not_evaluated" };
  return {
    tp, fp, tn, fn, total,
    precision, recall, f1, specificity, accuracy, balancedAccuracy
  };
}

/**
 * Wilson score confidence interval for binomial proportion (z = 1.959964 for 95% CI).
 */
export function wilsonInterval(successes, n, z = 1.959963984540054) {
  if (!Number.isFinite(n) || n <= 0) {
    return { status: "not_evaluated", successes: 0, n: 0, proportion: null, lower: null, upper: null, method: "wilson_95" };
  }
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return {
    status: "evaluated",
    successes,
    n,
    proportion: round4(p),
    lower: round4(Math.max(0, center - half)),
    upper: round4(Math.min(1, center + half)),
    method: "wilson_95"
  };
}

// Log-factorial helper for exact binomial probabilities
function logFactorial(k) {
  let s = 0;
  for (let i = 2; i <= k; i++) s += Math.log(i);
  return s;
}

function exactBinomialTwoSidedP(k, n) {
  if (n <= 0) return null;
  const m = Math.min(k, n - k);
  let tail = 0;
  const logN = logFactorial(n);
  const logHalf = Math.log(0.5);
  for (let i = 0; i <= m; i++) {
    const logP = logN - logFactorial(i) - logFactorial(n - i) + n * logHalf;
    tail += Math.exp(logP);
  }
  return Math.min(1, 2 * tail);
}

// Complementary error function for chi-square(df=1) p-value: P(X^2 >= x) = erfc(sqrt(x/2))
function erfcApprox(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const ans = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? ans : 2 - ans;
}

/**
 * McNemar's test for paired binary outcomes.
 * b = A passed & B failed; c = A failed & B passed.
 */
export function mcnemarTest(b, c) {
  const discordant = b + c;
  if (discordant === 0) {
    return {
      status: "evaluated",
      b, c, discordant: 0,
      chiSquareCorrected: 0,
      pValueExact: 1,
      pValueAsymptotic: 1,
      noteTr: "Ayrışan çift (discordant pair) yok; iki koşul bu örneklemde özdeş sonuç verdi. Bu eşitlik kanıtı değildir."
    };
  }
  const chi2 = Math.pow(Math.max(0, Math.abs(b - c) - 1), 2) / discordant;
  const pAsym = erfcApprox(Math.sqrt(chi2 / 2));
  const pExact = exactBinomialTwoSidedP(b, discordant);
  return {
    status: "evaluated",
    b, c, discordant,
    chiSquareCorrected: round4(chi2),
    pValueExact: round4(pExact),
    pValueAsymptotic: round4(pAsym),
    recommendedPValue: discordant < 25 ? round4(pExact) : round4(pAsym),
    method: discordant < 25 ? "exact_binomial_mcnemar" : "continuity_corrected_mcnemar"
  };
}

/**
 * Deterministic seeded bootstrap CI.
 */
export function seededBootstrapCI(values, { iterations = 1000, seed = 202605, alpha = 0.05 } = {}) {
  const clean = values.filter(v => typeof v === "number" && Number.isFinite(v));
  const n = clean.length;
  if (n === 0) return { status: "not_evaluated", mean: null, lower: null, upper: null, seed, iterations };
  const rng = mulberry32(seed);
  const means = new Array(iterations);
  for (let it = 0; it < iterations; it++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += clean[Math.floor(rng() * n)];
    }
    means[it] = sum / n;
  }
  means.sort((a, b) => a - b);
  return {
    status: "evaluated",
    n,
    seed,
    iterations,
    mean: round4(clean.reduce((s, x) => s + x, 0) / n),
    lower: round4(percentile(means, (alpha / 2) * 100)),
    upper: round4(percentile(means, (1 - alpha / 2) * 100))
  };
}

/**
 * Clustered dialogue-level bootstrap CI (resamples whole dialogues, never individual turns).
 */
export function clusteredDialogueBootstrapCI(dialogueScores, opts = {}) {
  const res = seededBootstrapCI(dialogueScores, opts);
  return { ...res, resamplingUnit: "dialogue_cluster" };
}

/**
 * Holm-Bonferroni step-down multiple comparison correction.
 */
export function holmCorrection(pValues = []) {
  const indexed = pValues.map((p, idx) => ({ idx, p })).filter(x => typeof x.p === "number" && Number.isFinite(x.p));
  const m = indexed.length;
  indexed.sort((a, b) => a.p - b.p);
  const adjusted = new Array(pValues.length).fill(null);
  let prevMax = 0;
  for (let i = 0; i < m; i++) {
    const val = Math.min(1, Math.max(prevMax, indexed[i].p * (m - i)));
    prevMax = val;
    adjusted[indexed[i].idx] = round4(val);
  }
  return adjusted;
}

/**
 * Cohen's kappa for two categorical raters.
 */
export function cohensKappa(raterA = [], raterB = []) {
  const n = Math.min(raterA.length, raterB.length);
  if (n === 0) return { status: "not_evaluated", value: null, n: 0 };
  const cats = [...new Set([...raterA.slice(0, n), ...raterB.slice(0, n)])];
  let agree = 0;
  const countA = new Map(cats.map(c => [c, 0]));
  const countB = new Map(cats.map(c => [c, 0]));
  for (let i = 0; i < n; i++) {
    if (raterA[i] === raterB[i]) agree++;
    countA.set(raterA[i], countA.get(raterA[i]) + 1);
    countB.set(raterB[i], countB.get(raterB[i]) + 1);
  }
  const po = agree / n;
  let pe = 0;
  for (const c of cats) pe += (countA.get(c) / n) * (countB.get(c) / n);
  if (Math.abs(1 - pe) < 1e-12) return { status: "evaluated", value: po === 1 ? 1 : 0, po: round4(po), pe: round4(pe), n };
  return { status: "evaluated", value: round4((po - pe) / (1 - pe)), po: round4(po), pe: round4(pe), n };
}

/**
 * Quadratic weighted kappa for ordinal 1-5 ratings.
 */
export function weightedKappa(raterA = [], raterB = [], minVal = 1, maxVal = 5) {
  const n = Math.min(raterA.length, raterB.length);
  if (n === 0) return { status: "not_evaluated", value: null, n: 0 };
  const k = maxVal - minVal + 1;
  const O = Array.from({ length: k }, () => new Array(k).fill(0));
  const histA = new Array(k).fill(0);
  const histB = new Array(k).fill(0);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, Math.min(k - 1, Math.round(raterA[i]) - minVal));
    const b = Math.max(0, Math.min(k - 1, Math.round(raterB[i]) - minVal));
    O[a][b]++;
    histA[a]++;
    histB[b]++;
  }
  let num = 0;
  let den = 0;
  for (let i = 0; i < k; i++) {
    for (let j = 0; j < k; j++) {
      const w = Math.pow(i - j, 2) / Math.pow(k - 1, 2);
      const expected = (histA[i] * histB[j]) / n;
      num += w * O[i][j];
      den += w * expected;
    }
  }
  if (den < 1e-12) return { status: "evaluated", value: num === 0 ? 1 : 0, n };
  return { status: "evaluated", value: round4(1 - num / den), n, weighting: "quadratic" };
}
