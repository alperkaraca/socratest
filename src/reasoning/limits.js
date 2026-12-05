/**
 * Socratest Sprint 03 — Computational Limits & Deterministic Budget Tracker
 *
 * Prevents unbounded inference, infinite recursion, AST explosion, and browser/Worker stalls.
 * Whenever any limit is reached, SADE explicitly reports `resource_limit` / `incomplete`
 * rather than presenting an incomplete derivation as a definitive logical result.
 */

export const COMPUTATIONAL_LIMITS = Object.freeze({
  MAX_PROPOSITIONS: 64,
  MAX_PREDICATES: 48,
  MAX_CONSTANTS: 48,
  MAX_PREDICATE_ARITY: 2,
  MAX_RULES: 48,
  MAX_DERIVATION_DEPTH: 8,
  MAX_PROOF_NODES: 128,
  MAX_INFERENCE_ITERATIONS: 64,
  MAX_AST_DEPTH: 8,
  MAX_FORMULA_SIZE: 32,
  MAX_GRAPH_SIZE: 160,
  MAX_REASONING_DURATION_MS: 250
});

export function createBudgetTracker(overrides = {}) {
  const limits = { ...COMPUTATIONAL_LIMITS, ...(overrides || {}) };
  const startedAt = Date.now();
  let iterations = 0;
  let proofNodes = 0;
  let exceeded = false;
  let reason = null;

  function fail(code) {
    if (!exceeded) {
      exceeded = true;
      reason = code;
    }
    return false;
  }

  return {
    limits,
    checkTime() {
      if (exceeded) return false;
      if (Date.now() - startedAt > limits.MAX_REASONING_DURATION_MS) {
        return fail("max_reasoning_duration_exceeded");
      }
      return true;
    },
    tickIteration() {
      if (!this.checkTime()) return false;
      iterations += 1;
      if (iterations > limits.MAX_INFERENCE_ITERATIONS) {
        return fail("max_inference_iterations_exceeded");
      }
      return true;
    },
    tickProofNode(depth = 0) {
      if (!this.checkTime()) return false;
      if (depth > limits.MAX_DERIVATION_DEPTH) {
        return fail("max_derivation_depth_exceeded");
      }
      proofNodes += 1;
      if (proofNodes > limits.MAX_PROOF_NODES) {
        return fail("max_proof_nodes_exceeded");
      }
      return true;
    },
    snapshot() {
      return {
        exceeded,
        status: exceeded ? "resource_limit" : "complete",
        reason,
        iterations,
        proofNodes,
        elapsedMs: Date.now() - startedAt,
        limits
      };
    }
  };
}
