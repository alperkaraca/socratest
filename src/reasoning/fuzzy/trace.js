/**
 * Socratest Sprint 03.5 — Explainable Fuzzy Inference Trace & Deterministic Replay
 *
 * Every fuzzy inference emits a structured, inspectable trace tied to exact model & input
 * revisions. `verifyFuzzyTraceReplay` deterministically replays the inference from stored
 * inputs and model definitions and verifies every membership degree, rule activation, and
 * output value within NUMERICAL_TOLERANCE.
 */
import { FUZZY_SCHEMA_VERSION, NUMERICAL_TOLERANCE, approxEqual } from "./model.js";

let traceSeq = 0;

export function resetFuzzyTraceSequence() {
  traceSeq = 0;
}

export function createFuzzyTrace(payload) {
  traceSeq += 1;
  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "FuzzyTrace",
    inferenceId: payload.inferenceId || `ft_${traceSeq}`,
    conceptId: payload.conceptId || "",
    contextId: payload.contextId || "genel",
    inputObservations: structuredClone(payload.inputObservations || []),
    membershipFunctions: structuredClone(payload.membershipFunctions || []),
    membershipFunctionRevisions: structuredClone(payload.membershipFunctionRevisions || {}),
    membershipDegrees: structuredClone(payload.membershipDegrees || {}),
    operatorFamily: payload.operatorFamily || "min_max",
    ruleIds: [...(payload.ruleIds || [])],
    ruleActivationDegrees: structuredClone(payload.ruleActivationDegrees || {}),
    aggregationMethod: payload.aggregationMethod || "max",
    defuzzificationMethod: payload.defuzzificationMethod || "centroid",
    outputMembershipFunction: structuredClone(payload.outputMembershipFunction || null),
    outputValue: payload.outputValue === undefined ? null : payload.outputValue,
    assumptions: [...(payload.assumptions || [])],
    userConfirmed: Boolean(payload.userConfirmed),
    status: payload.status || "complete",
    replaySnapshot: structuredClone(payload.replaySnapshot || null)
  };
}

/**
 * Deterministic Fuzzy Trace Replay verification.
 * Re-executes the inference using the trace's exact stored inputs, sets, and rules
 * via `executeInferenceFn`, then verifies numerical equivalence within `tolerance`.
 */
export function verifyFuzzyTraceReplay(trace, executeInferenceFn, tolerance = NUMERICAL_TOLERANCE) {
  const errors = [];
  if (!trace || typeof trace !== "object") {
    return { verified: false, errors: ["missing_trace"] };
  }
  if (!trace.replaySnapshot || typeof trace.replaySnapshot !== "object") {
    return { verified: false, errors: ["missing_replay_snapshot"] };
  }
  if (typeof executeInferenceFn !== "function") {
    return { verified: false, errors: ["missing_replay_executor"] };
  }

  let replayed;
  try {
    replayed = executeInferenceFn(trace.replaySnapshot);
  } catch (err) {
    return { verified: false, errors: [`replay_execution_error:${err?.message || "unknown"}`] };
  }

  if (!replayed || !replayed.trace) {
    return { verified: false, errors: ["replay_produced_no_trace"] };
  }

  const rt = replayed.trace;
  if (rt.operatorFamily !== trace.operatorFamily) {
    errors.push(`operator_family_mismatch:${trace.operatorFamily}!=${rt.operatorFamily}`);
  }
  if (rt.status !== trace.status) {
    errors.push(`status_mismatch:${trace.status}!=${rt.status}`);
  }

  // Verify every recorded membership degree
  const recordedDeg = trace.membershipDegrees || {};
  const replayedDeg = rt.membershipDegrees || {};
  for (const key of new Set([...Object.keys(recordedDeg), ...Object.keys(replayedDeg)])) {
    const a = recordedDeg[key];
    const b = replayedDeg[key];
    if (a === null || b === null || a === undefined || b === undefined) {
      if (a !== b) errors.push(`membership_degree_null_mismatch:${key}`);
    } else if (!approxEqual(a, b, tolerance)) {
      errors.push(`membership_degree_mismatch:${key}:${a}!=${b}`);
    }
  }

  // Verify every recorded rule activation degree
  const recordedAct = trace.ruleActivationDegrees || {};
  const replayedAct = rt.ruleActivationDegrees || {};
  for (const rId of new Set([...Object.keys(recordedAct), ...Object.keys(replayedAct)])) {
    const a = recordedAct[rId];
    const b = replayedAct[rId];
    if (a === null || b === null || a === undefined || b === undefined) {
      if (a !== b) errors.push(`rule_activation_null_mismatch:${rId}`);
    } else if (!approxEqual(a, b, tolerance)) {
      errors.push(`rule_activation_mismatch:${rId}:${a}!=${b}`);
    }
  }

  // Verify defuzzified output value
  if (trace.outputValue === null || rt.outputValue === null) {
    if (trace.outputValue !== rt.outputValue) {
      errors.push(`output_value_null_mismatch:${trace.outputValue}!=${rt.outputValue}`);
    }
  } else if (!approxEqual(trace.outputValue, rt.outputValue, tolerance)) {
    errors.push(`output_value_mismatch:${trace.outputValue}!=${rt.outputValue}`);
  }

  return {
    verified: errors.length === 0,
    errors,
    tolerance,
    replayedOutputValue: rt.outputValue
  };
}
