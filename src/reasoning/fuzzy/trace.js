/**
 * Socratest Sprint 03.5 / 04 — Explainable Fuzzy Inference Trace & Extended Deterministic Replay
 *
 * Verifies all 15 integrity dimensions:
 * 1. Input observation identity
 * 2. Input observation revision
 * 3. Membership function identity
 * 4. Membership function parameters
 * 5. Membership function revision
 * 6. Context identity
 * 7. Operator family
 * 8. Rule identity
 * 9. Rule revision
 * 10. Rule activation degree
 * 11. Aggregation policy
 * 12. Defuzzification method
 * 13. Output membership curve (samples)
 * 14. Output value
 * 15. User confirmation provenance
 *
 * Scientific Caveat:
 * Replaying a trace with the same deterministic computation engine verifies trace integrity,
 * revision alignment, and anti-tampering; it is NOT by itself an independent mathematical proof
 * of external philosophical or empirical correctness.
 */
import { FUZZY_SCHEMA_VERSION, NUMERICAL_TOLERANCE, approxEqual } from "./model.js";

let traceSeq = 0;

export const FUZZY_REPLAY_CAVEAT_TR =
  "Aynı deterministik motorla yapılan iz yeniden oynatımı bütünlük ve kurcalama koruması sağlar; tek başına bağımsız matematiksel veya felsefi doğruluk kanıtı değildir.";

export function createFuzzyTraceSequence(start = 0) {
  let seq = Number.isInteger(start) && start >= 0 ? start : 0;
  return {
    next() {
      seq += 1;
      return `ft_${seq}`;
    },
    current() {
      return seq;
    }
  };
}

export function resetFuzzyTraceSequence() {
  traceSeq = 0;
}

export function createFuzzyTrace(payload) {
  let resolvedInferenceId = payload?.inferenceId || "";
  if (!resolvedInferenceId) {
    if (payload?.traceSequence && typeof payload.traceSequence.next === "function") {
      resolvedInferenceId = payload.traceSequence.next();
    } else {
      traceSeq += 1;
      resolvedInferenceId = `ft_${traceSeq}`;
    }
  }
  const inputObs = Array.isArray(payload.inputObservations) ? payload.inputObservations : [];
  const mfs = Array.isArray(payload.membershipFunctions) ? payload.membershipFunctions : [];
  const inputObservationIds = payload.inputObservationIds || inputObs.map(o => o.observationId);
  const inputObservationRevisions = payload.inputObservationRevisions || Object.fromEntries(
    inputObs.map(o => [o.observationId, o.revision ?? 1])
  );
  const membershipFunctionIds = payload.membershipFunctionIds || mfs.map(m => m.setId);
  const membershipFunctionParameters = payload.membershipFunctionParameters || Object.fromEntries(
    mfs.map(m => [m.setId, structuredClone(m.parameters ?? m.membershipFunctionParameters ?? null)])
  );
  const membershipFunctionRevisions = payload.membershipFunctionRevisions || Object.fromEntries(
    mfs.map(m => [m.setId, m.revision ?? 1])
  );
  const ruleIds = [...(payload.ruleIds || [])];
  const ruleRevisions = structuredClone(payload.ruleRevisions || {});
  const outputMembershipCurve = Array.isArray(payload.outputMembershipCurve)
    ? structuredClone(payload.outputMembershipCurve)
    : [];
  const userConfirmationProvenance = structuredClone(payload.userConfirmationProvenance || {
    requireUserConfirmation: Boolean(payload.userConfirmed),
    observations: inputObs.map(o => ({
      id: o.observationId,
      provenance: o.provenance || "user_provided",
      userConfirmed: Boolean(o.userConfirmed)
    })),
    sets: mfs.map(m => ({
      id: m.setId,
      provenance: m.provenance || "user_confirmed",
      userConfirmed: Boolean(m.userConfirmed ?? true)
    })),
    rules: Array.isArray(payload.ruleProvenance) ? payload.ruleProvenance : []
  });

  return {
    schemaVersion: FUZZY_SCHEMA_VERSION,
    nodeType: "FuzzyTrace",
    inferenceId: resolvedInferenceId,
    conceptId: payload.conceptId || "",
    contextId: payload.contextId || "genel",
    inputObservations: structuredClone(inputObs),
    inputObservationIds: [...inputObservationIds],
    inputObservationRevisions: structuredClone(inputObservationRevisions),
    membershipFunctions: structuredClone(mfs),
    membershipFunctionIds: [...membershipFunctionIds],
    membershipFunctionParameters: structuredClone(membershipFunctionParameters),
    membershipFunctionRevisions: structuredClone(membershipFunctionRevisions),
    membershipDegrees: structuredClone(payload.membershipDegrees || {}),
    operatorFamily: payload.operatorFamily || "min_max",
    ruleIds,
    ruleRevisions,
    ruleActivationDegrees: structuredClone(payload.ruleActivationDegrees || {}),
    aggregationMethod: payload.aggregationMethod || "max",
    defuzzificationMethod: payload.defuzzificationMethod || "centroid",
    outputMembershipFunction: structuredClone(payload.outputMembershipFunction || null),
    outputMembershipCurve,
    outputValue: payload.outputValue === undefined ? null : payload.outputValue,
    assumptions: [...(payload.assumptions || [])],
    userConfirmed: Boolean(payload.userConfirmed),
    userConfirmationProvenance,
    status: payload.status || "complete",
    replayCaveat: FUZZY_REPLAY_CAVEAT_TR,
    replaySnapshot: structuredClone(payload.replaySnapshot || null)
  };
}

function stableJson(v) {
  if (v === null || v === undefined) return "null";
  if (typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  const keys = Object.keys(v).sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${stableJson(v[k])}`).join(",")}}`;
}

/**
 * Extended Deterministic Fuzzy Trace Replay verification (Sprint 04 §3.4).
 * Re-executes the inference from stored snapshot and verifies all 15 integrity dimensions.
 */
export function verifyFuzzyTraceReplay(trace, executeInferenceFn, tolerance = NUMERICAL_TOLERANCE) {
  const errors = [];
  if (!trace || typeof trace !== "object") {
    return { verified: false, errors: ["missing_trace"], replayCaveat: FUZZY_REPLAY_CAVEAT_TR };
  }
  if (!trace.replaySnapshot || typeof trace.replaySnapshot !== "object") {
    return { verified: false, errors: ["missing_replay_snapshot"], replayCaveat: FUZZY_REPLAY_CAVEAT_TR };
  }
  if (typeof executeInferenceFn !== "function") {
    return { verified: false, errors: ["missing_replay_executor"], replayCaveat: FUZZY_REPLAY_CAVEAT_TR };
  }

  let replayed;
  try {
    replayed = executeInferenceFn(trace.replaySnapshot);
  } catch (err) {
    return {
      verified: false,
      errors: [`replay_execution_error:${err?.message || "unknown"}`],
      replayCaveat: FUZZY_REPLAY_CAVEAT_TR
    };
  }

  if (!replayed || !replayed.trace) {
    return { verified: false, errors: ["replay_produced_no_trace"], replayCaveat: FUZZY_REPLAY_CAVEAT_TR };
  }

  const rt = replayed.trace;

  // 1 & 2. Input observation identity & revision
  if (stableJson(trace.inputObservationIds || []) !== stableJson(rt.inputObservationIds || [])) {
    errors.push("input_observation_identity_mismatch");
  }
  if (stableJson(trace.inputObservationRevisions || {}) !== stableJson(rt.inputObservationRevisions || {})) {
    errors.push("input_observation_revision_mismatch");
  }

  // 3, 4 & 5. Membership function identity, parameters & revision
  if (stableJson(trace.membershipFunctionIds || []) !== stableJson(rt.membershipFunctionIds || [])) {
    errors.push("membership_function_identity_mismatch");
  }
  if (stableJson(trace.membershipFunctionParameters || {}) !== stableJson(rt.membershipFunctionParameters || {})) {
    errors.push("membership_function_parameters_mismatch");
  }
  if (stableJson(trace.membershipFunctionRevisions || {}) !== stableJson(rt.membershipFunctionRevisions || {})) {
    errors.push("membership_function_revision_mismatch");
  }

  // 6. Context identity
  if (rt.contextId !== trace.contextId) {
    errors.push(`context_identity_mismatch:${trace.contextId}!=${rt.contextId}`);
  }

  // 7. Operator family & status
  if (rt.operatorFamily !== trace.operatorFamily) {
    errors.push(`operator_family_mismatch:${trace.operatorFamily}!=${rt.operatorFamily}`);
  }
  if (rt.status !== trace.status) {
    errors.push(`status_mismatch:${trace.status}!=${rt.status}`);
  }

  // 8 & 9. Rule identity & revision
  if (stableJson(trace.ruleIds || []) !== stableJson(rt.ruleIds || [])) {
    errors.push("rule_identity_mismatch");
  }
  if (stableJson(trace.ruleRevisions || {}) !== stableJson(rt.ruleRevisions || {})) {
    errors.push("rule_revision_mismatch");
  }

  // 10. Verify every recorded membership degree & rule activation degree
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

  // 11 & 12. Aggregation policy & defuzzification method
  if (rt.aggregationMethod !== trace.aggregationMethod) {
    errors.push(`aggregation_policy_mismatch:${trace.aggregationMethod}!=${rt.aggregationMethod}`);
  }
  if (rt.defuzzificationMethod !== trace.defuzzificationMethod) {
    errors.push(`defuzzification_method_mismatch:${trace.defuzzificationMethod}!=${rt.defuzzificationMethod}`);
  }

  // 13. Output membership curve verification
  const recCurve = Array.isArray(trace.outputMembershipCurve) ? trace.outputMembershipCurve : [];
  const repCurve = Array.isArray(rt.outputMembershipCurve) ? rt.outputMembershipCurve : [];
  if (recCurve.length !== repCurve.length) {
    errors.push(`output_curve_length_mismatch:${recCurve.length}!=${repCurve.length}`);
  } else {
    for (let i = 0; i < recCurve.length; i++) {
      if (!approxEqual(recCurve[i]?.x, repCurve[i]?.x, tolerance) || !approxEqual(recCurve[i]?.mu, repCurve[i]?.mu, tolerance)) {
        errors.push(`output_curve_point_mismatch:${i}`);
        break;
      }
    }
  }

  // 14. Defuzzified output value
  if (trace.outputValue === null || rt.outputValue === null) {
    if (trace.outputValue !== rt.outputValue) {
      errors.push(`output_value_null_mismatch:${trace.outputValue}!=${rt.outputValue}`);
    }
  } else if (!approxEqual(trace.outputValue, rt.outputValue, tolerance)) {
    errors.push(`output_value_mismatch:${trace.outputValue}!=${rt.outputValue}`);
  }

  // 15. User confirmation provenance
  if (stableJson(trace.userConfirmationProvenance || {}) !== stableJson(rt.userConfirmationProvenance || {})) {
    errors.push("user_confirmation_provenance_mismatch");
  }

  return {
    verified: errors.length === 0,
    errors,
    tolerance,
    replayedOutputValue: rt.outputValue,
    replayCaveat: FUZZY_REPLAY_CAVEAT_TR
  };
}
