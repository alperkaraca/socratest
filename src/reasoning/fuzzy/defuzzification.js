/**
 * Socratest Sprint 03.5 — Bounded Defuzzification Engine
 *
 * Implements numerical centroid defuzzification over a bounded sampling grid:
 *   y* = ∫ y · μ_output(y) dy / ∫ μ_output(y) dy
 *
 * Guarantees:
 * - Zero denominator NEVER fabricates a numerical output; returns { value: null, status: "no_activated_rule" }.
 * - Sampling resolution is strictly capped by FUZZY_LIMITS.MAX_SAMPLING_RESOLUTION.
 * - Supports `method: "none"` so philosophical concepts are NOT forced into a single scalar.
 */
import { FUZZY_LIMITS, roundFuzzy } from "./model.js";
import { isFiniteNumber } from "./validation.js";

/**
 * Computes centroid of a sampled aggregated membership curve `[{ x, mu }, ...]`
 * using the deterministic composite trapezoidal rule.
 */
export function defuzzifyCentroid(samples, options = {}) {
  if (!Array.isArray(samples) || samples.length < 2) {
    return {
      method: "centroid",
      status: "no_activated_rule",
      value: null,
      numerator: 0,
      denominator: 0,
      sampleCount: Array.isArray(samples) ? samples.length : 0
    };
  }

  const maxSamples = Math.min(
    options.maxResolution || FUZZY_LIMITS.MAX_SAMPLING_RESOLUTION,
    FUZZY_LIMITS.MAX_SAMPLING_RESOLUTION
  ) + 1;
  const truncated = samples.length > maxSamples;
  const grid = truncated ? samples.slice(0, maxSamples) : samples;

  let numerator = 0;
  let denominator = 0;

  for (let i = 0; i < grid.length - 1; i++) {
    const p0 = grid[i];
    const p1 = grid[i + 1];
    if (!p0 || !p1 || !isFiniteNumber(p0.x) || !isFiniteNumber(p1.x) ||
        !isFiniteNumber(p0.mu) || !isFiniteNumber(p1.mu)) {
      return {
        method: "centroid",
        status: "invalid_samples",
        value: null,
        numerator: null,
        denominator: null,
        sampleCount: grid.length
      };
    }
    const dx = p1.x - p0.x;
    if (dx <= 0) continue;
    const areaMu = 0.5 * (p0.mu + p1.mu) * dx;
    const areaXMu = 0.5 * (p0.x * p0.mu + p1.x * p1.mu) * dx;
    denominator += areaMu;
    numerator += areaXMu;
  }

  if (!Number.isFinite(denominator) || denominator <= 1e-12) {
    return {
      method: "centroid",
      status: "no_activated_rule",
      value: null,
      numerator: 0,
      denominator: 0,
      sampleCount: grid.length,
      truncated
    };
  }

  return {
    method: "centroid",
    status: "defined",
    value: roundFuzzy(numerator / denominator),
    numerator: roundFuzzy(numerator),
    denominator: roundFuzzy(denominator),
    sampleCount: grid.length,
    truncated
  };
}
