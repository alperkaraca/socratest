/**
 * Socratest Sprint 03.5 — Multi-Logic Router Adapter & Stateful Fuzzy Workspace (TMS/Revision)
 *
 * Bridges the Fuzzy Reasoning Engine with SADE's Reasoning Router, Argument Graph, and Session
 * while strictly maintaining:
 * - Zero unauthorized crisp entailment (μ=0.4 NEVER yields ¬Fair; μ=1 NEVER auto-yields crisp truth)
 * - Explicit problem routing (crisp vs predicate vs quantifier vs normative vs defeasible vs
 *   fuzzy vs epistemically uncertain vs unsupported)
 * - Fuzzy dependency tracking & automatic recomputation on any revision
 * - Snapshot / Undo / Restore & backward-compatible LocalStorage migration
 */
import { canonicalUnicodeIdentity } from "../../core/model.js";
import {
  FUZZY_SCHEMA_VERSION,
  FUZZY_LIMITS,
  createFuzzyConcept,
  createFuzzySet,
  createFuzzyObservation,
  createFuzzyRule,
  createFuzzyContext
} from "./model.js";
import { runFuzzyInference, detectFuzzyConflicts } from "./inference.js";
import { analyzeTurkishGradedExpression } from "./linguistic-terms.js";
import { generateFuzzyFollowups } from "./followups.js";

/**
 * Classifies a record/expression into one of the 8 explicit router problem types (§11).
 */
export function classifyProblemType(item) {
  if (!item || typeof item !== "object") return "unsupported";
  if (item.nodeType === "FuzzyProposition" || item.nodeType === "FuzzyObservation" || item.nodeType === "FuzzyRule") {
    return "fuzzy_proposition";
  }
  if (item.epistemicStatus === "uncertain" || item.semanticCategory === "epistemic_uncertainty" || item.semanticCategory === "possibility") {
    return "epistemically_uncertain";
  }
  if (item.ast && typeof item.ast === "object") {
    switch (item.ast.type) {
      case "Normative": return "normative_proposition";
      case "DefeasibleRule":
      case "Exception": return "defeasible_rule";
      case "Universal":
      case "Existential": return "quantified_assertion";
      case "Predicate": return "predicate_assertion";
      case "Negation":
        if (item.ast.operand?.type === "Normative") return "normative_proposition";
        if (item.ast.operand?.type === "Predicate") return "predicate_assertion";
        if (item.ast.operand?.type === "Universal" || item.ast.operand?.type === "Existential") return "quantified_assertion";
        return "crisp_proposition";
      case "Proposition":
      case "Conjunction":
      case "Disjunction":
      case "Implication":
        return "crisp_proposition";
    }
  }
  if (item.quote || item.statement) {
    const graded = analyzeTurkishGradedExpression(item.quote || item.statement);
    if (graded.classification === "epistemic_uncertainty") return "epistemically_uncertain";
    if (graded.isFuzzyCandidate) return "fuzzy_proposition";
  }
  if (item.kind === "literal" || item.kind === "rule") return "crisp_proposition";
  return "unsupported";
}

/**
 * Router adapter invoked by `runReasoningRouter` when fuzzy workspace/state is present.
 * Strictly NEVER emits crisp classical entailments or classical contradictions from fuzzy degrees.
 */
export function runFuzzyRouterAdapter(fuzzyState = null, options = {}) {
  if (!fuzzyState || typeof fuzzyState !== "object") {
    return {
      module: "fuzzy",
      status: "idle",
      evaluations: [],
      conflicts: [],
      followups: [],
      crispBridgeDerivatives: [], // Always empty unless explicit user-confirmed bridge rules exist
      traceVerified: true
    };
  }

  const concepts = Array.isArray(fuzzyState.concepts) ? fuzzyState.concepts : [];
  const sets = Array.isArray(fuzzyState.sets) ? fuzzyState.sets : [];
  const rules = Array.isArray(fuzzyState.rules) ? fuzzyState.rules : [];
  const observations = Array.isArray(fuzzyState.observations) ? fuzzyState.observations : [];
  const operatorFamily = fuzzyState.operatorFamily || options.operatorFamily || "min_max";
  const defuzzificationMethod = fuzzyState.defuzzificationMethod || options.defuzzificationMethod || "centroid";

  // Group contexts so different contexts are NEVER merged
  const contexts = new Set([
    ...concepts.map(c => c.context?.contextId || "genel"),
    ...sets.map(s => s.context?.contextId || "genel"),
    ...rules.map(r => r.context?.contextId || "genel"),
    ...observations.map(o => o.context?.contextId || "genel")
  ]);
  if (contexts.size === 0) contexts.add("genel");

  const evaluations = [];
  for (const ctxId of contexts) {
    const res = runFuzzyInference({
      concepts,
      sets,
      rules,
      observations,
      contextId: ctxId,
      operatorFamily,
      defuzzificationMethod,
      samplingResolution: options.samplingResolution || 100,
      requireUserConfirmation: options.requireUserConfirmation !== false,
      strictDomain: options.strictDomain !== false,
      limits: options.limits || FUZZY_LIMITS
    });
    evaluations.push(res);
  }

  const conflicts = detectFuzzyConflicts(observations, sets, evaluations);
  const followups = generateFuzzyFollowups({
    conflicts,
    observations,
    status: evaluations[0]?.status || "idle",
    conceptId: evaluations[0]?.conceptId || "",
    trace: evaluations[0]?.trace || null
  });

  const anyResourceLimit = evaluations.some(e => e.status === "resource_limit");
  const anyInvalid = evaluations.some(e => e.status === "invalid");
  const allTracesVerified = evaluations.every(e => e.trace ? e.traceVerified === true : true);

  return {
    module: "fuzzy",
    status: anyResourceLimit ? "resource_limit" : (anyInvalid ? "invalid" : "complete"),
    operatorFamily,
    evaluations,
    conflicts,
    followups,
    // Strict crisp-fuzzy firewall: fuzzy membership NEVER auto-derives crisp classical propositions
    crispBridgeDerivatives: [],
    allTracesVerified
  };
}

/**
 * Stateful Fuzzy Workspace with TMS-style dependency tracking, revision invalidation,
 * recomputation, and Snapshot / Restore support (for Undo & LocalStorage backward compatibility).
 */
export function createFuzzyWorkspace() {
  let revisionCounter = 0;
  let operatorFamily = "min_max";
  let defuzzificationMethod = "centroid";
  const concepts = new Map();
  const sets = new Map();
  const observations = new Map();
  const rules = new Map();
  let lastEvaluation = null;
  let lastEvaluatedRevision = -1;

  function bumpRevision() {
    revisionCounter += 1;
    // Invalidate stale cached evaluation so old values are NEVER shown as computed under new model
    lastEvaluation = null;
  }

  return {
    addConcept(input) {
      if (concepts.size >= FUZZY_LIMITS.MAX_CONCEPTS && !concepts.has(input.conceptId)) {
        throw new RangeError(`En fazla ${FUZZY_LIMITS.MAX_CONCEPTS} bulanık kavram eklenebilir.`);
      }
      const c = createFuzzyConcept(input);
      concepts.set(c.conceptId, c);
      bumpRevision();
      return structuredClone(c);
    },
    addSet(input) {
      const s = createFuzzySet(input);
      const conceptSets = [...sets.values()].filter(x => x.conceptId === s.conceptId && x.setId !== s.setId);
      if (conceptSets.length >= FUZZY_LIMITS.MAX_SETS_PER_CONCEPT) {
        throw new RangeError(`Bir kavram için en fazla ${FUZZY_LIMITS.MAX_SETS_PER_CONCEPT} üyelik kümesi tanımlanabilir.`);
      }
      sets.set(s.setId, s);
      bumpRevision();
      return structuredClone(s);
    },
    reviseSet(setId, patch = {}) {
      const key = sets.has(setId) ? setId : canonicalUnicodeIdentity(setId);
      const prev = sets.get(key);
      if (!prev) throw new Error(`Üyelik kümesi bulunamadı: ${setId}`);
      const next = createFuzzySet({
        ...prev,
        ...patch,
        setId: prev.setId,
        conceptId: prev.conceptId,
        revision: prev.revision + 1
      });
      sets.set(key, next);
      bumpRevision();
      return structuredClone(next);
    },
    removeSet(setId) {
      const key = sets.has(setId) ? setId : canonicalUnicodeIdentity(setId);
      const existed = sets.delete(key);
      if (existed) bumpRevision();
      return existed;
    },
    addObservation(input) {
      const obs = createFuzzyObservation(input);
      observations.set(obs.observationId, obs);
      bumpRevision();
      return structuredClone(obs);
    },
    reviseObservation(observationId, patch = {}) {
      const prev = observations.get(observationId);
      if (!prev) throw new Error(`Gözlem bulunamadı: ${observationId}`);
      const next = createFuzzyObservation({
        ...prev,
        ...patch,
        observationId: prev.observationId,
        conceptId: prev.conceptId,
        revision: prev.revision + 1
      });
      observations.set(observationId, next);
      bumpRevision();
      return structuredClone(next);
    },
    removeObservation(observationId) {
      const existed = observations.delete(observationId);
      if (existed) bumpRevision();
      return existed;
    },
    addRule(input) {
      if (rules.size >= FUZZY_LIMITS.MAX_RULES && !rules.has(input.ruleId)) {
        throw new RangeError(`En fazla ${FUZZY_LIMITS.MAX_RULES} bulanık kural eklenebilir.`);
      }
      const r = createFuzzyRule({ operatorFamily, ...input });
      rules.set(r.ruleId, r);
      bumpRevision();
      return structuredClone(r);
    },
    retractRule(ruleId) {
      const existed = rules.delete(ruleId);
      if (existed) bumpRevision();
      return existed;
    },
    setOperatorFamily(familyId) {
      operatorFamily = familyId;
      for (const [id, r] of rules.entries()) {
        rules.set(id, { ...r, operatorFamily: familyId, revision: r.revision + 1 });
      }
      bumpRevision();
    },
    setDefuzzificationMethod(method) {
      defuzzificationMethod = method === "none" ? "none" : "centroid";
      bumpRevision();
    },
    evaluate(options = {}) {
      if (lastEvaluation && lastEvaluatedRevision === revisionCounter && !options.force) {
        return structuredClone(lastEvaluation);
      }
      const state = this.getState();
      const res = runFuzzyRouterAdapter(state, options);
      res.workspaceRevision = revisionCounter;
      lastEvaluation = res;
      lastEvaluatedRevision = revisionCounter;
      return structuredClone(res);
    },
    getState() {
      return structuredClone({
        schemaVersion: FUZZY_SCHEMA_VERSION,
        revision: revisionCounter,
        operatorFamily,
        defuzzificationMethod,
        concepts: [...concepts.values()],
        sets: [...sets.values()],
        observations: [...observations.values()],
        rules: [...rules.values()]
      });
    },
    snapshot() {
      return this.getState();
    },
    restore(snap) {
      concepts.clear();
      sets.clear();
      observations.clear();
      rules.clear();
      lastEvaluation = null;
      lastEvaluatedRevision = -1;
      if (!snap || typeof snap !== "object") {
        revisionCounter = 0;
        operatorFamily = "min_max";
        defuzzificationMethod = "centroid";
        return;
      }
      revisionCounter = Number.isInteger(snap.revision) ? snap.revision : 0;
      operatorFamily = snap.operatorFamily || "min_max";
      defuzzificationMethod = snap.defuzzificationMethod === "none" ? "none" : "centroid";
      for (const c of Array.isArray(snap.concepts) ? snap.concepts : []) {
        if (c && c.conceptId) concepts.set(c.conceptId, structuredClone(c));
      }
      for (const s of Array.isArray(snap.sets) ? snap.sets : []) {
        if (s && s.setId) sets.set(s.setId, structuredClone(s));
      }
      for (const o of Array.isArray(snap.observations) ? snap.observations : []) {
        if (o && o.observationId) observations.set(o.observationId, structuredClone(o));
      }
      for (const r of Array.isArray(snap.rules) ? snap.rules : []) {
        if (r && r.ruleId) rules.set(r.ruleId, structuredClone(r));
      }
    },
    clear() {
      this.restore(null);
    }
  };
}
