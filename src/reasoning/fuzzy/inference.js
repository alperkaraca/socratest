/**
 * Socratest Sprint 03.5 — Bounded Mamdani-Style Fuzzy Inference Engine
 *
 * Stages:
 * 1. Validation & Computational Limit checks + Operator Family consistency
 * 2. User-confirmation & Context-isolation gating
 * 3. Fuzzification (missing observations stay "unknown", NEVER 0)
 * 4. Antecedent evaluation (explicit operator family + optional mathematical hedges)
 * 5. Rule activation (Mamdani clipping / product scaling — distinct from classical entailment)
 * 6. Aggregation (max across activated rules over bounded output grid)
 * 7. Optional Defuzzification (centroid or "none"; zero denominator -> no_activated_rule)
 * 8. Fuzzy conflict & conceptual tension analysis (NEVER classical contradiction)
 * 9. Deterministic FuzzyInferenceTrace emission
 *
 * Strictly forbids:
 * - Unbounded / recursive fuzzy rule chaining
 * - Auto-deriving crisp classical propositions (e.g., μ=0.4 NEVER yields ¬Fair)
 * - Conflating probability, preference_weight, or epistemic_confidence with membership
 */
import { FUZZY_LIMITS, NUMERICAL_TOLERANCE, NON_BELIEF_PROVENANCE, roundFuzzy } from "./model.js";
import { validateFuzzyModel, validateMembershipDegree } from "./validation.js";
import { evaluateMembership, sampleMembershipCurve } from "./membership.js";
import { getOperatorFamily, foldOperator, assertOperatorFamilyConsistency } from "./operators.js";
import { defuzzifyCentroid } from "./defuzzification.js";
import { createFuzzyTrace, createFuzzyTraceSequence, verifyFuzzyTraceReplay } from "./trace.js";

export function applyMathematicalHedge(mu, hedge) {
  const check = validateMembershipDegree(mu, "hedge_input");
  if (!check.valid || check.status !== "defined") return null;
  const v = check.value;
  switch (hedge) {
    case "very":
    case "cok":
    case "çok":
      return roundFuzzy(v * v);
    case "somewhat":
    case "biraz":
    case "kismen":
    case "kısmen":
      return roundFuzzy(Math.sqrt(v));
    case "extremely":
    case "son_derece":
      return roundFuzzy(v * v * v);
    default:
      return roundFuzzy(v);
  }
}

/**
 * Evaluates graded tensions, definition mismatches, and context differences
 * across fuzzy evaluations WITHOUT classifying them as classical contradictions.
 */
export function detectFuzzyConflicts(observations = [], sets = [], evaluations = []) {
  const findings = [];
  const byConcept = new Map();

  for (const obs of observations) {
    if (!obs || !obs.conceptId) continue;
    const list = byConcept.get(obs.conceptId) || [];
    list.push(obs);
    byConcept.set(obs.conceptId, list);
  }

  for (const [conceptId, list] of byConcept.entries()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const ctxA = a.context?.contextId || "genel";
        const ctxB = b.context?.contextId || "genel";
        const valA = a.membershipDegree?.value;
        const valB = b.membershipDegree?.value;

        if (ctxA !== ctxB) {
          findings.push({
            conflictType: "context_dependent_evaluation",
            conceptId,
            observationIds: [a.observationId, b.observationId],
            contexts: [ctxA, ctxB],
            isClassicalContradiction: false,
            explanationTr: `"${conceptId}" kavramı farklı bağlamlarda (${ctxA} ve ${ctxB}) ayrı ayrı değerlendirilmiş; bu durum klasik mantıksal çelişki değildir.`
          });
          continue;
        }

        if (typeof valA === "number" && typeof valB === "number" && Math.abs(valA - valB) >= 0.35) {
          findings.push({
            conflictType: "graded_tension",
            conceptId,
            observationIds: [a.observationId, b.observationId],
            degrees: [valA, valB],
            difference: roundFuzzy(Math.abs(valA - valB)),
            isClassicalContradiction: false,
            explanationTr: `"${conceptId}" için aynı bağlamda belirgin dereceli gerilim (${valA} ve ${valB}) var; bu kesin çelişki değil, kavramsal sınır veya ölçüt farkına işaret eder.`
          });
        }
      }
    }
  }

  // Detect definition mismatch when two confirmed sets for the same concept/label have different MF parameters
  const setsByKey = new Map();
  for (const s of sets) {
    const key = `${s.conceptId}::${s.label}`;
    const existing = setsByKey.get(key);
    if (existing) {
      const sameType = existing.membershipFunctionType === s.membershipFunctionType;
      const sameParams = JSON.stringify(existing.membershipFunctionParameters) === JSON.stringify(s.membershipFunctionParameters);
      if (!sameType || !sameParams) {
        findings.push({
          conflictType: "definition_mismatch",
          conceptId: s.conceptId,
          setIds: [existing.setId, s.setId],
          isClassicalContradiction: false,
          explanationTr: `"${s.conceptId}" (${s.label}) için farklı üyelik fonksiyonu tanımları kullanılıyor; sonuçlar doğrudan kıyaslanmadan önce tanım farkı dikkate alınmalıdır.`
        });
      }
    } else {
      setsByKey.set(key, s);
    }
  }

  return findings;
}

/**
 * Executes bounded Mamdani-style fuzzy inference for a single target concept & context.
 */
export function runFuzzyInference(input = {}) {
  const startedAt = Date.now();
  const { traceSequence: injectedTraceSequence, ...serializableInput } = input || {};
  const activeTraceSequence = injectedTraceSequence && typeof injectedTraceSequence.next === "function"
    ? injectedTraceSequence
    : createFuzzyTraceSequence();
  const limits = { ...FUZZY_LIMITS, ...(input.limits || {}) };
  const operatorFamilyId = input.operatorFamily || "min_max";
  const defuzzificationMethod = input.defuzzificationMethod === "none" ? "none" : "centroid";
  const samplingResolution = Math.min(
    Math.max(10, Math.floor(input.samplingResolution || 100)),
    limits.MAX_SAMPLING_RESOLUTION
  );
  const contextId = input.contextId || "genel";
  const requireConfirmation = input.requireUserConfirmation !== false;

  const concepts = Array.isArray(input.concepts) ? input.concepts : [];
  const sets = Array.isArray(input.sets) ? input.sets : [];
  const rules = Array.isArray(input.rules) ? input.rules : [];
  const observations = Array.isArray(input.observations) ? input.observations : [];

  // 1. Model & Computational Limits validation
  const modelCheck = validateFuzzyModel({ concepts, sets, rules, observations }, limits);
  if (!modelCheck.valid) {
    const isResource = modelCheck.errors.some(e => e.startsWith("resource_limit:"));
    return {
      status: isResource ? "resource_limit" : "invalid",
      errors: modelCheck.errors,
      activatedRules: [],
      outputValue: null,
      trace: null
    };
  }

  // 2. Operator Family consistency check (no implicit mixing)
  const famCheck = assertOperatorFamilyConsistency(operatorFamilyId, rules);
  if (!famCheck.consistent) {
    return {
      status: "invalid",
      errors: [famCheck.error],
      mismatchedRules: famCheck.mismatched,
      activatedRules: [],
      outputValue: null,
      trace: null
    };
  }
  const fam = getOperatorFamily(operatorFamilyId);

  // Filter by explicit userConfirmed & contextId isolation
  const skippedUnconfirmed = [];
  const allowIllustrative = Boolean(input.allowIllustrativeExamples);
  const isBlockedProvenance = (item) =>
    requireConfirmation && !allowIllustrative && NON_BELIEF_PROVENANCE.includes(item.provenance);
  const eligibleSets = sets.filter(s => {
    if ((requireConfirmation && !s.userConfirmed) || isBlockedProvenance(s)) {
      skippedUnconfirmed.push({ type: "set", id: s.setId, provenance: s.provenance });
      return false;
    }
    return (s.context?.contextId || "genel") === contextId;
  });
  const eligibleRules = rules.filter(r => {
    if ((requireConfirmation && !r.userConfirmed) || isBlockedProvenance(r)) {
      skippedUnconfirmed.push({ type: "rule", id: r.ruleId, provenance: r.provenance });
      return false;
    }
    return (r.context?.contextId || "genel") === contextId;
  });
  const eligibleObservations = observations.filter(o => {
    if ((requireConfirmation && !o.userConfirmed) || isBlockedProvenance(o)) {
      skippedUnconfirmed.push({ type: "observation", id: o.observationId, provenance: o.provenance });
      return false;
    }
    return (o.context?.contextId || "genel") === contextId;
  });

  if (eligibleRules.length === 0) {
    const conflicts = detectFuzzyConflicts(observations, sets);
    const trace = createFuzzyTrace({
      traceSequence: activeTraceSequence,
      conceptId: input.targetConceptId || "",
      contextId,
      inputObservations: eligibleObservations,
      membershipFunctions: eligibleSets,
      operatorFamily: fam.id,
      ruleIds: [],
      ruleActivationDegrees: {},
      aggregationMethod: "max",
      defuzzificationMethod,
      outputValue: null,
      assumptions: input.assumptions || [],
      userConfirmed: requireConfirmation,
      status: "no_activated_rule",
      replaySnapshot: { ...serializableInput, contextId, operatorFamily: fam.id, defuzzificationMethod, samplingResolution }
    });
    return {
      status: "no_activated_rule",
      errors: [],
      skippedUnconfirmed,
      membershipDegrees: {},
      activatedRules: [],
      ruleActivationDegrees: {},
      aggregatedCurve: [],
      outputValue: null,
      defuzzification: { method: defuzzificationMethod, status: "no_activated_rule", value: null, denominator: 0 },
      conflicts,
      trace,
      elapsedMs: Date.now() - startedAt
    };
  }

  const setById = new Map(eligibleSets.map(s => [s.setId, s]));
  const obsByConcept = new Map();
  for (const obs of eligibleObservations) {
    obsByConcept.set(obs.conceptId, obs);
  }

  // 3. Fuzzification
  const membershipDegrees = {};
  const unknownInputs = [];
  const outOfDomainErrors = [];

  for (const s of eligibleSets) {
    const obs = obsByConcept.get(s.conceptId);
    if (!obs || obs.status === "unknown") {
      membershipDegrees[s.setId] = null;
      unknownInputs.push({ conceptId: s.conceptId, setId: s.setId });
      continue;
    }
    if (obs.observationValue !== null && obs.observationValue !== undefined) {
      const ev = evaluateMembership(s, obs.observationValue, { strictDomain: input.strictDomain !== false });
      if (ev.status === "defined") {
        membershipDegrees[s.setId] = ev.value;
      } else {
        membershipDegrees[s.setId] = null;
        if (ev.status === "out_of_domain" || ev.status === "invalid") {
          outOfDomainErrors.push({ setId: s.setId, conceptId: s.conceptId, error: ev.error });
        }
      }
    } else if (obs.membershipDegree && obs.membershipDegree.status === "defined") {
      membershipDegrees[s.setId] = obs.membershipDegree.value;
    } else {
      membershipDegrees[s.setId] = null;
      unknownInputs.push({ conceptId: s.conceptId, setId: s.setId });
    }
  }

  if (outOfDomainErrors.length > 0 && input.strictDomain !== false) {
    return {
      status: "invalid",
      errors: outOfDomainErrors.map(e => `${e.setId}:${e.error}`),
      activatedRules: [],
      outputValue: null,
      trace: null
    };
  }

  // 4 & 5. Antecedent Evaluation & Rule Activation (strictly single-pass, non-recursive)
  const ruleActivationDegrees = {};
  const activatedRules = [];
  const consequentSets = [];
  let iterations = 0;

  for (const rule of eligibleRules) {
    iterations += 1;
    if (iterations > limits.MAX_INFERENCE_ITERATIONS || Date.now() - startedAt > limits.MAX_COMPUTATION_DURATION_MS) {
      return {
        status: "resource_limit",
        errors: ["fuzzy_inference_budget_exceeded"],
        activatedRules,
        outputValue: null,
        trace: null
      };
    }

    const antValues = [];
    let hasUnknown = false;
    for (const ant of rule.antecedents) {
      let mu = membershipDegrees[ant.setId];
      if (mu === undefined) {
        const directObs = obsByConcept.get(ant.conceptId);
        if (directObs?.membershipDegree?.status === "defined") {
          mu = directObs.membershipDegree.value;
        }
      }
      if (mu === null || mu === undefined) {
        hasUnknown = true;
        break;
      }
      if (ant.hedge) {
        mu = applyMathematicalHedge(mu, ant.hedge);
      }
      if (ant.negated) {
        mu = fam.not(mu);
      }
      antValues.push(mu);
    }

    if (hasUnknown || antValues.length === 0) {
      ruleActivationDegrees[rule.ruleId] = null;
      continue;
    }

    const alpha = foldOperator(fam.id, rule.connector, antValues);
    ruleActivationDegrees[rule.ruleId] = alpha;

    const consSet = setById.get(rule.consequent.setId);
    if (alpha > 0 && consSet) {
      activatedRules.push({
        ruleId: rule.ruleId,
        label: rule.label,
        activationDegree: alpha,
        consequentSetId: consSet.setId,
        consequentConceptId: consSet.conceptId,
        activationSemantics: fam.id === "product" ? "mamdani_product_scaling" : "mamdani_min_clipping"
      });
      consequentSets.push({ ruleId: rule.ruleId, alpha, set: consSet });
    }
  }

  // 6. Consequent Clipping & Aggregation (max)
  let aggregatedCurve = [];
  let defuzzification = { method: defuzzificationMethod, status: "no_activated_rule", value: null, denominator: 0 };
  let outputConceptId = input.targetConceptId || consequentSets[0]?.set?.conceptId || "";
  let outputDomain = null;

  if (consequentSets.length > 0) {
    const firstSet = consequentSets[0].set;
    const domainMin = Math.min(...consequentSets.map(c => c.set.domainMin));
    const domainMax = Math.max(...consequentSets.map(c => c.set.domainMax));
    outputDomain = { domainMin, domainMax };

    const stepSize = (domainMax - domainMin) / samplingResolution;
    for (let i = 0; i <= samplingResolution; i++) {
      const y = i === samplingResolution ? domainMax : domainMin + i * stepSize;
      let aggMu = 0;
      for (const item of consequentSets) {
        const ev = evaluateMembership(item.set, y, { strictDomain: false });
        const muCons = ev.status === "defined" ? ev.value : 0;
        const clipped = fam.ruleActivation(item.alpha, muCons);
        if (clipped > aggMu) aggMu = clipped;
      }
      aggregatedCurve.push({ x: roundFuzzy(y), mu: roundFuzzy(aggMu) });
    }

    // 7. Optional Defuzzification
    if (defuzzificationMethod === "centroid") {
      defuzzification = defuzzifyCentroid(aggregatedCurve, { maxResolution: limits.MAX_SAMPLING_RESOLUTION });
    } else {
      defuzzification = {
        method: "none",
        status: "skipped_by_policy",
        value: null,
        noteTr: "Kavram tek bir sayısal değere indirgenmeden üyelik profili olarak korundu."
      };
    }
    if (!outputConceptId) outputConceptId = firstSet.conceptId;
  }

  const finalStatus = consequentSets.length === 0
    ? "no_activated_rule"
    : (defuzzificationMethod === "centroid" && defuzzification.status === "no_activated_rule"
      ? "no_activated_rule"
      : "complete");

  const mfRevisions = {};
  for (const s of eligibleSets) mfRevisions[s.setId] = s.revision;

  const conflicts = detectFuzzyConflicts(observations, sets);

  const trace = createFuzzyTrace({
    traceSequence: activeTraceSequence,
    conceptId: outputConceptId,
    contextId,
    inputObservations: eligibleObservations,
    membershipFunctions: eligibleSets.map(s => ({
      setId: s.setId,
      conceptId: s.conceptId,
      label: s.label,
      type: s.membershipFunctionType,
      parameters: s.membershipFunctionParameters,
      domainMin: s.domainMin,
      domainMax: s.domainMax,
      revision: s.revision ?? 1,
      provenance: s.provenance || "user_confirmed",
      userConfirmed: Boolean(s.userConfirmed)
    })),
    membershipFunctionRevisions: mfRevisions,
    membershipDegrees,
    operatorFamily: fam.id,
    ruleIds: eligibleRules.map(r => r.ruleId),
    ruleRevisions: Object.fromEntries(eligibleRules.map(r => [r.ruleId, r.revision ?? 1])),
    ruleProvenance: eligibleRules.map(r => ({ id: r.ruleId, provenance: r.provenance || "user_confirmed", userConfirmed: Boolean(r.userConfirmed) })),
    ruleActivationDegrees,
    aggregationMethod: "max",
    defuzzificationMethod,
    outputMembershipFunction: outputDomain ? { ...outputDomain, sampleCount: aggregatedCurve.length } : null,
    outputMembershipCurve: aggregatedCurve,
    outputValue: defuzzification.value,
    assumptions: [
      ...(input.assumptions || []),
      `Operatör ailesi: ${fam.nameTr}`,
      "Bulanık üyelik derecesi olasılık veya klasik doğruluk değildir."
    ],
    userConfirmed: requireConfirmation,
    status: finalStatus,
    replaySnapshot: {
      concepts,
      sets,
      rules,
      observations,
      contextId,
      targetConceptId: outputConceptId,
      operatorFamily: fam.id,
      defuzzificationMethod,
      samplingResolution,
      requireUserConfirmation: requireConfirmation,
      allowIllustrativeExamples: allowIllustrative,
      strictDomain: input.strictDomain !== false,
      assumptions: input.assumptions || []
    }
  });

  const replayCheck = verifyFuzzyTraceReplay(trace, (snap) => {
    // Re-run without nested replay verification to avoid recursion
    return runFuzzyInferenceCore(snap);
  }, NUMERICAL_TOLERANCE);

  return {
    status: finalStatus,
    errors: [],
    operatorFamily: fam.id,
    contextId,
    conceptId: outputConceptId,
    skippedUnconfirmed,
    unknownInputs,
    membershipDegrees,
    activatedRules,
    ruleActivationDegrees,
    aggregatedCurve,
    outputValue: defuzzification.value,
    defuzzification,
    conflicts,
    trace,
    traceVerified: replayCheck.verified,
    traceVerificationErrors: replayCheck.errors,
    elapsedMs: Date.now() - startedAt
  };
}

// Internal non-recursive runner used by trace replay verification
export function runFuzzyInferenceCore(input = {}) {
  const res = runFuzzyInferenceNoVerify(input);
  return res;
}

function runFuzzyInferenceNoVerify(input = {}) {
  const limits = { ...FUZZY_LIMITS, ...(input.limits || {}) };
  const operatorFamilyId = input.operatorFamily || "min_max";
  const defuzzificationMethod = input.defuzzificationMethod === "none" ? "none" : "centroid";
  const samplingResolution = Math.min(
    Math.max(10, Math.floor(input.samplingResolution || 100)),
    limits.MAX_SAMPLING_RESOLUTION
  );
  const contextId = input.contextId || "genel";
  const requireConfirmation = input.requireUserConfirmation !== false;

  const sets = Array.isArray(input.sets) ? input.sets : [];
  const rules = Array.isArray(input.rules) ? input.rules : [];
  const observations = Array.isArray(input.observations) ? input.observations : [];

  const fam = getOperatorFamily(operatorFamilyId);
  const allowIllustrative = Boolean(input.allowIllustrativeExamples);
  const okProv = (x) => !requireConfirmation || allowIllustrative || !NON_BELIEF_PROVENANCE.includes(x.provenance);
  const eligibleSets = sets.filter(s => (!requireConfirmation || s.userConfirmed) && okProv(s) && (s.context?.contextId || "genel") === contextId);
  const eligibleRules = rules.filter(r => (!requireConfirmation || r.userConfirmed) && okProv(r) && (r.context?.contextId || "genel") === contextId);
  const eligibleObservations = observations.filter(o => (!requireConfirmation || o.userConfirmed) && okProv(o) && (o.context?.contextId || "genel") === contextId);

  const setById = new Map(eligibleSets.map(s => [s.setId, s]));
  const obsByConcept = new Map(eligibleObservations.map(o => [o.conceptId, o]));

  const membershipDegrees = {};
  for (const s of eligibleSets) {
    const obs = obsByConcept.get(s.conceptId);
    if (!obs || obs.status === "unknown") {
      membershipDegrees[s.setId] = null;
      continue;
    }
    if (obs.observationValue !== null && obs.observationValue !== undefined) {
      const ev = evaluateMembership(s, obs.observationValue, { strictDomain: input.strictDomain !== false });
      membershipDegrees[s.setId] = ev.status === "defined" ? ev.value : null;
    } else if (obs.membershipDegree && obs.membershipDegree.status === "defined") {
      membershipDegrees[s.setId] = obs.membershipDegree.value;
    } else {
      membershipDegrees[s.setId] = null;
    }
  }

  const ruleActivationDegrees = {};
  const consequentSets = [];
  for (const rule of eligibleRules) {
    const antValues = [];
    let hasUnknown = false;
    for (const ant of rule.antecedents) {
      let mu = membershipDegrees[ant.setId];
      if (mu === undefined) {
        const directObs = obsByConcept.get(ant.conceptId);
        if (directObs?.membershipDegree?.status === "defined") mu = directObs.membershipDegree.value;
      }
      if (mu === null || mu === undefined) {
        hasUnknown = true;
        break;
      }
      if (ant.hedge) mu = applyMathematicalHedge(mu, ant.hedge);
      if (ant.negated) mu = fam.not(mu);
      antValues.push(mu);
    }
    if (hasUnknown || antValues.length === 0) {
      ruleActivationDegrees[rule.ruleId] = null;
      continue;
    }
    const alpha = foldOperator(fam.id, rule.connector, antValues);
    ruleActivationDegrees[rule.ruleId] = alpha;
    const consSet = setById.get(rule.consequent.setId);
    if (alpha > 0 && consSet) consequentSets.push({ alpha, set: consSet });
  }

  let outputValue = null;
  let status = "no_activated_rule";
  let curve = [];
  if (consequentSets.length > 0) {
    const domainMin = Math.min(...consequentSets.map(c => c.set.domainMin));
    const domainMax = Math.max(...consequentSets.map(c => c.set.domainMax));
    const stepSize = (domainMax - domainMin) / samplingResolution;
    for (let i = 0; i <= samplingResolution; i++) {
      const y = i === samplingResolution ? domainMax : domainMin + i * stepSize;
      let aggMu = 0;
      for (const item of consequentSets) {
        const ev = evaluateMembership(item.set, y, { strictDomain: false });
        const muCons = ev.status === "defined" ? ev.value : 0;
        const clipped = fam.ruleActivation(item.alpha, muCons);
        if (clipped > aggMu) aggMu = clipped;
      }
      curve.push({ x: roundFuzzy(y), mu: roundFuzzy(aggMu) });
    }
    if (defuzzificationMethod === "centroid") {
      const def = defuzzifyCentroid(curve, { maxResolution: limits.MAX_SAMPLING_RESOLUTION });
      outputValue = def.value;
      status = def.status === "defined" ? "complete" : "no_activated_rule";
    } else {
      status = "complete";
    }
  }

  const mfMeta = eligibleSets.map(s => ({
    setId: s.setId,
    parameters: s.membershipFunctionParameters,
    revision: s.revision ?? 1,
    provenance: s.provenance || "user_confirmed",
    userConfirmed: Boolean(s.userConfirmed)
  }));
  return {
    trace: {
      contextId,
      inputObservationIds: eligibleObservations.map(o => o.observationId),
      inputObservationRevisions: Object.fromEntries(eligibleObservations.map(o => [o.observationId, o.revision ?? 1])),
      membershipFunctionIds: mfMeta.map(m => m.setId),
      membershipFunctionParameters: Object.fromEntries(mfMeta.map(m => [m.setId, structuredClone(m.parameters)])),
      membershipFunctionRevisions: Object.fromEntries(mfMeta.map(m => [m.setId, m.revision])),
      operatorFamily: fam.id,
      status,
      ruleIds: eligibleRules.map(r => r.ruleId),
      ruleRevisions: Object.fromEntries(eligibleRules.map(r => [r.ruleId, r.revision ?? 1])),
      membershipDegrees,
      ruleActivationDegrees,
      aggregationMethod: "max",
      defuzzificationMethod,
      outputMembershipCurve: curve,
      outputValue,
      userConfirmationProvenance: {
        requireUserConfirmation: Boolean(requireConfirmation),
        observations: eligibleObservations.map(o => ({
          id: o.observationId,
          provenance: o.provenance || "user_provided",
          userConfirmed: Boolean(o.userConfirmed)
        })),
        sets: mfMeta.map(m => ({
          id: m.setId,
          provenance: m.provenance,
          userConfirmed: m.userConfirmed
        })),
        rules: eligibleRules.map(r => ({
          id: r.ruleId,
          provenance: r.provenance || "user_confirmed",
          userConfirmed: Boolean(r.userConfirmed)
        }))
      }
    }
  };
}
