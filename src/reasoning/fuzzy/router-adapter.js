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
import { createFuzzyTraceSequence } from "./trace.js";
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

  const fuzzyTraceSequence = options.fuzzyTraceSequence && typeof options.fuzzyTraceSequence.next === "function"
    ? options.fuzzyTraceSequence
    : createFuzzyTraceSequence();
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
      limits: options.limits || FUZZY_LIMITS,
      traceSequence: fuzzyTraceSequence
    });
    evaluations.push(res);
  }

  const conflicts = detectFuzzyConflicts(observations, sets, evaluations);
  const candidates = Array.isArray(fuzzyState.candidates) ? fuzzyState.candidates : [];
  const pendingCandidates = candidates.filter(c => c.status === "pending_confirmation");
  const candidateFollowups = pendingCandidates.map(c => ({
    type: "fuzzy_candidate_confirmation",
    candidateId: c.candidateId,
    conceptId: c.conceptId,
    isClassicalContradiction: false,
    promptTr: c.confirmationPromptTr || `"${c.conceptLabel || c.conceptId}" kavramının farklı dereceleri olduğunu mu düşünüyorsun?`,
    naturalLanguageOptions: ["Büyük ölçüde", "Kısmen", "Çok az", "Hiç", "Henüz emin değilim", "Kendi cevabımı vermek istiyorum"],
    requiresNumericModel: false
  }));
  const followups = [
    ...candidateFollowups,
    ...generateFuzzyFollowups({
      conflicts,
      observations,
      status: evaluations[0]?.status || "idle",
      conceptId: evaluations[0]?.conceptId || "",
      trace: evaluations[0]?.trace || null
    })
  ];

  const anyResourceLimit = evaluations.some(e => e.status === "resource_limit");
  const anyInvalid = evaluations.some(e => e.status === "invalid");
  const allTracesVerified = evaluations.every(e => e.trace ? e.traceVerified === true : true);

  return {
    module: "fuzzy",
    status: anyResourceLimit ? "resource_limit" : (anyInvalid ? "invalid" : "complete"),
    operatorFamily,
    evaluations,
    conflicts,
    candidates,
    pendingCandidates,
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
  const candidates = new Map();
  let candidateSeq = 0;
  let lastEvaluation = null;
  let lastEvaluatedRevision = -1;
  let lastImportRollbackSnapshot = null;

  function bumpRevision() {
    revisionCounter += 1;
    // Invalidate stale cached evaluation so old values are NEVER shown as computed under new model
    lastEvaluation = null;
  }

  return {

    registerNaturalLanguageFuzzyCandidate(candidate, meta = {}) {
      if (!candidate || typeof candidate !== "object") return null;
      const conceptId = canonicalUnicodeIdentity(candidate.conceptId || candidate.conceptLabel || meta.conceptId || "");
      if (!conceptId) return null;
      candidateSeq += 1;
      const candidateId = meta.candidateId || `fc_${candidateSeq}`;
      const conceptLabel = candidate.conceptLabel || conceptId;
      const record = {
        candidateId,
        conceptId,
        conceptLabel,
        sourcePropositionId: meta.propositionId || null,
        sourcePropositionRevision: Number.isInteger(meta.propositionRevision) ? meta.propositionRevision : 1,
        sourceText: meta.sourceText || candidate.sourceText || "",
        matchedModifiers: Array.isArray(candidate.matchedModifiers) ? [...candidate.matchedModifiers] : [],
        contextId: canonicalUnicodeIdentity(candidate.contextHint || meta.contextId || "genel"),
        classification: candidate.classification || "graded_vagueness",
        assignedNumericValue: null, // NEVER auto-assigned from natural language
        status: "pending_confirmation",
        provenance: "system_suggestion",
        userConfirmed: false,
        confirmationPromptTr: `"${conceptLabel}" kavramının farklı dereceleri olduğunu mu düşünüyorsun?`,
        revision: 1
      };
      candidates.set(candidateId, record);
      bumpRevision();
      return structuredClone(record);
    },
    confirmFuzzyCandidate(candidateId, confirmation = {}) {
      const prev = candidates.get(candidateId);
      if (!prev) throw new Error(`Bulanık aday bulunamadı: ${candidateId}`);
      const qual = confirmation.qualitativeDegree || confirmation.decision || null;
      const contextId = confirmation.contextId ? canonicalUnicodeIdentity(confirmation.contextId) : prev.contextId;
      const binding = {
        candidateId: prev.candidateId,
        sourcePropositionId: confirmation.sourcePropositionId ?? prev.sourcePropositionId ?? null,
        sourcePropositionRevision: confirmation.sourcePropositionRevision ?? prev.sourcePropositionRevision ?? 1,
        contextId,
        confirmationEventId: confirmation.confirmationEventId || `evt_${prev.candidateId}_r${prev.revision + 1}`
      };

      // §3.1 Distinct semantic consequences for uncertainty / custom explanation / binary / declined
      if (qual === "unsure") {
        const next = {
          ...prev,
          status: "uncertain_unconfirmed",
          provenance: "user_uncertain",
          userConfirmed: false,
          qualitativeDegree: "unsure",
          contextId,
          confirmationBinding: binding,
          revision: prev.revision + 1
        };
        candidates.set(candidateId, next);
        observations.delete(`obs_${candidateId}`);
        bumpRevision();
        return structuredClone(next);
      }
      if (qual === "own_explanation" && confirmation.explanationVerified !== true) {
        const next = {
          ...prev,
          status: "awaiting_explanation_verification",
          provenance: "pending_user_explanation",
          userConfirmed: false,
          qualitativeDegree: "own_explanation",
          customExplanationText: String(confirmation.customExplanationText || "").trim(),
          contextId,
          confirmationBinding: binding,
          revision: prev.revision + 1
        };
        candidates.set(candidateId, next);
        observations.delete(`obs_${candidateId}`);
        bumpRevision();
        return structuredClone(next);
      }
      if (qual === "binary_view" || qual === "binary_interpretation") {
        const next = {
          ...prev,
          status: "rejected_binary",
          provenance: "user_rejected",
          userConfirmed: false,
          qualitativeDegree: "binary_view",
          contextId,
          confirmationBinding: binding,
          revision: prev.revision + 1
        };
        candidates.set(candidateId, next);
        observations.delete(`obs_${candidateId}`);
        bumpRevision();
        return structuredClone(next);
      }
      if (qual === "declined") {
        const next = {
          ...prev,
          status: "declined",
          provenance: "user_declined",
          userConfirmed: false,
          qualitativeDegree: "declined",
          contextId,
          confirmationBinding: binding,
          revision: prev.revision + 1
        };
        candidates.set(candidateId, next);
        observations.delete(`obs_${candidateId}`);
        bumpRevision();
        return structuredClone(next);
      }

      const next = {
        ...prev,
        status: "confirmed",
        provenance: "user_confirmed",
        userConfirmed: true,
        qualitativeDegree: qual || "degrees_exist",
        contextId,
        confirmationBinding: binding,
        revision: prev.revision + 1
      };
      candidates.set(candidateId, next);
      if (!concepts.has(next.conceptId)) {
        concepts.set(next.conceptId, createFuzzyConcept({
          conceptId: next.conceptId,
          label: next.conceptLabel,
          context: { label: next.contextId },
          userConfirmed: true,
          provenance: "user_confirmed"
        }));
      }
      if (typeof confirmation.membershipDegree === "number" || typeof confirmation.observationValue === "number") {
        const obs = createFuzzyObservation({
          observationId: `obs_${next.candidateId}`,
          conceptId: next.conceptId,
          observationValue: typeof confirmation.observationValue === "number" ? confirmation.observationValue : null,
          membershipDegree: typeof confirmation.membershipDegree === "number" ? confirmation.membershipDegree : null,
          context: { label: next.contextId },
          userConfirmed: true,
          provenance: "user_confirmed"
        });
        obs.sourcePropositionId = binding.sourcePropositionId;
        obs.sourcePropositionRevision = binding.sourcePropositionRevision;
        obs.sourceCandidateId = next.candidateId;
        observations.set(obs.observationId, obs);
      }
      bumpRevision();
      return structuredClone(next);
    },
    declineFuzzyCandidate(candidateId, reason = "user_declined_numeric_model") {
      const prev = candidates.get(candidateId);
      if (!prev) return false;
      candidates.set(candidateId, {
        ...prev,
        status: "declined",
        declineReason: reason,
        userConfirmed: false,
        revision: prev.revision + 1
      });
      bumpRevision();
      return true;
    },
    rejectFuzzyCandidate(candidateId, reason = "user_rejected_fuzzy_candidate") {
      const prev = candidates.get(candidateId);
      if (!prev) return false;
      candidates.set(candidateId, {
        ...prev,
        status: "rejected",
        declineReason: reason,
        userConfirmed: false,
        revision: prev.revision + 1
      });
      // Ensure rejected candidate never leaves an active observation behind
      observations.delete(`obs_${candidateId}`);
      bumpRevision();
      return true;
    },
    invalidateForProposition(propositionId, opts = {}) {
      if (!propositionId) return 0;
      let affected = 0;
      for (const [cid, cand] of candidates.entries()) {
        if (cand.sourcePropositionId === propositionId) {
          if (opts.removeDependents) {
            candidates.delete(cid);
          } else {
            candidates.set(cid, {
              ...cand,
              status: "needs_reconfirmation",
              userConfirmed: false,
              revision: cand.revision + 1,
              invalidationReason: opts.reason || "proposition_revised"
            });
          }
          if (observations.delete(`obs_${cid}`)) affected += 1;
          affected += 1;
        }
      }
      for (const [oid, obs] of observations.entries()) {
        if (obs.sourcePropositionId === propositionId) {
          observations.delete(oid);
          affected += 1;
        }
      }
      if (affected > 0) bumpRevision();
      return affected;
    },
    listCandidates() {
      return structuredClone([...candidates.values()]);
    },
    importModelFromLab(labExport, options = {}) {
      if (!options || options.explicitUserConfirmation !== true) {
        return { imported: false, reason: "explicit_user_confirmation_required" };
      }
      if (!labExport || typeof labExport !== "object") {
        return { imported: false, reason: "invalid_lab_export" };
      }
      const scope = options.importScope === "observations_only" ? "observations_only" : "full_model";
      const beforeSnap = this.snapshot();
      const prevOperatorFamily = operatorFamily;
      const obsProvenance = options.asMathematicalAssumption ? "hypothetical_model" : "user_confirmed";
      try {
        if (scope === "full_model") {
          if (labExport.operatorFamily && labExport.applyWorkspaceOperatorFamily !== false) {
            this.setOperatorFamily(labExport.operatorFamily);
          }
          if (labExport.defuzzificationMethod) {
            this.setDefuzzificationMethod(labExport.defuzzificationMethod);
          }
          if (labExport.concept) {
            this.addConcept({
              ...labExport.concept,
              userConfirmed: true,
              provenance: "user_confirmed",
              importedFromLab: true
            });
          }
          for (const s of Array.isArray(labExport.sets) ? labExport.sets : []) {
            this.addSet({
              ...s,
              userConfirmed: true,
              provenance: "user_confirmed",
              importedFromLab: true
            });
          }
          for (const r of Array.isArray(labExport.rules) ? labExport.rules : []) {
            this.addRule({
              ...r,
              operatorFamily: r.operatorFamily || labExport.operatorFamily || operatorFamily,
              userConfirmed: true,
              provenance: "user_confirmed",
              importedFromLab: true
            });
          }
        } else if (labExport.concept && !concepts.has(labExport.concept.conceptId)) {
          this.addConcept({
            ...labExport.concept,
            userConfirmed: true,
            provenance: "user_confirmed",
            importedFromLab: true
          });
        }
        for (const o of Array.isArray(labExport.observations) ? labExport.observations : []) {
          this.addObservation({
            ...o,
            userConfirmed: !options.asMathematicalAssumption,
            provenance: obsProvenance,
            isLaboratoryAssumption: Boolean(options.asMathematicalAssumption)
          });
        }
        if (scope === "full_model") {
          // Register any additional input/output concepts provided
          for (const extraC of Array.isArray(labExport.concepts) ? labExport.concepts : []) {
            if (extraC && extraC.conceptId && !concepts.has(extraC.conceptId)) {
              this.addConcept({
                ...extraC,
                userConfirmed: !options.asMathematicalAssumption,
                provenance: obsProvenance,
                importedFromLab: true
              });
            }
          }
          // §3.2 Validate every referenced antecedent & consequent set exists before accepting transfer
          for (const r of Array.isArray(labExport.rules) ? labExport.rules : []) {
            for (const ant of Array.isArray(r.antecedents) ? r.antecedents : []) {
              const sid = canonicalUnicodeIdentity(ant.setId || "");
              if (!sets.has(ant.setId) && !sets.has(sid)) {
                throw new Error(`missing_antecedent_set:${ant.setId}`);
              }
            }
            if (r.consequent?.setId) {
              const csid = canonicalUnicodeIdentity(r.consequent.setId);
              if (!sets.has(r.consequent.setId) && !sets.has(csid)) {
                throw new Error(`missing_consequent_set:${r.consequent.setId}`);
              }
            }
          }
          // §3.2 Verify numerical reproduction within declared tolerance when expectedOutputValue is provided
          if (typeof labExport.expectedOutputValue === "number") {
            const tol = typeof labExport.reproductionTolerance === "number" ? labExport.reproductionTolerance : 0.02;
            const verifyCtx = labExport.contextId || "genel";
            const checkEval = runFuzzyInference({
              concepts: [...concepts.values()],
              sets: [...sets.values()],
              rules: [...rules.values()],
              observations: [...observations.values()],
              contextId: verifyCtx,
              operatorFamily,
              defuzzificationMethod,
              samplingResolution: 100,
              requireUserConfirmation: false,
              strictDomain: true
            });
            const actualOut = typeof checkEval.outputValue === "number" ? checkEval.outputValue : null;
            if (actualOut === null || Math.abs(actualOut - labExport.expectedOutputValue) > tol) {
              throw new Error(`reproduction_mismatch:expected=${labExport.expectedOutputValue},actual=${actualOut},tol=${tol}`);
            }
          }
        }
        lastImportRollbackSnapshot = beforeSnap;
        const excludedModelDefinitions = scope === "observations_only"
          ? ["membership_functions", "rules", "operator_family", "aggregation_policy", "defuzzification_method"]
          : [];
        return {
          imported: true,
          importScope: scope,
          workspaceRevision: revisionCounter,
          provenance: obsProvenance,
          isHypotheticalModel: Boolean(options.asMathematicalAssumption),
          isRealWorldPhilosophicalBelief: !options.asMathematicalAssumption,
          operatorFamilyChanged: prevOperatorFamily !== operatorFamily,
          previousOperatorFamily: prevOperatorFamily,
          currentOperatorFamily: operatorFamily,
          canRollback: true,
          excludedModelDefinitions,
          exclusionNoteTr: scope === "observations_only"
            ? "Yalnızca gözlemler aktarıldı; üyelik fonksiyonları, kurallar, operatör ailesi ve durulaştırma politikası aktif oturuma aktarılmadı."
            : "",
          summary: {
            conceptId: labExport.concept?.conceptId || null,
            conceptsCount: concepts.size,
            setsCount: scope === "full_model" ? (labExport.sets || []).length : 0,
            rulesCount: scope === "full_model" ? (labExport.rules || []).length : 0,
            observationsCount: (labExport.observations || []).length,
            defuzzificationMethod
          }
        };
      } catch (err) {
        // Atomic rollback: never leave a half-imported model on validation failure
        this.restore(beforeSnap);
        return {
          imported: false,
          rolledBack: true,
          reason: `atomic_import_failed:${err?.message || "validation_error"}`
        };
      }
    },
    rollbackLastImport() {
      if (!lastImportRollbackSnapshot) return { rolledBack: false, reason: "no_import_to_rollback" };
      const snap = lastImportRollbackSnapshot;
      lastImportRollbackSnapshot = null;
      this.restore(snap);
      return { rolledBack: true, workspaceRevision: revisionCounter };
    },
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
      if (input && input.sourcePropositionId) obs.sourcePropositionId = input.sourcePropositionId;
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
        rules: [...rules.values()],
        candidates: [...candidates.values()]
      });
    },
    snapshot() {
      return this.getState();
    },
    restore(snap) {
      if (snap === null || snap === undefined) {
        concepts.clear();
        sets.clear();
        observations.clear();
        rules.clear();
        candidates.clear();
        candidateSeq = 0;
        lastEvaluation = null;
        lastEvaluatedRevision = -1;
        revisionCounter = 0;
        operatorFamily = "min_max";
        defuzzificationMethod = "centroid";
        return;
      }
      const makeErr = (code, msg) => { const e = new Error(msg); e.code = code; return e; };
      if (typeof snap !== "object" || Array.isArray(snap)) {
        throw makeErr("snapshot_restore_failed", "Geçersiz fuzzy snapshot nesnesi.");
      }
      if (snap.schemaVersion !== undefined && snap.schemaVersion !== null && snap.schemaVersion !== FUZZY_SCHEMA_VERSION) {
        throw makeErr("schema_mismatch", `Desteklenmeyen fuzzy snapshot sürümü: ${String(snap.schemaVersion)}.`);
      }
      const arrayKeys = ["concepts", "sets", "observations", "rules", "candidates"];
      for (const k of arrayKeys) {
        if (snap[k] !== undefined && !Array.isArray(snap[k])) {
          throw makeErr("snapshot_restore_failed", `Fuzzy snapshot ${k} alanı dizi olmalıdır.`);
        }
      }
      const nextConcepts = new Map();
      const nextSets = new Map();
      const nextObservations = new Map();
      const nextRules = new Map();
      const nextCandidates = new Map();
      try {
        for (const c of Array.isArray(snap.concepts) ? snap.concepts : []) {
          if (c && c.conceptId) nextConcepts.set(c.conceptId, structuredClone(c));
        }
        for (const s of Array.isArray(snap.sets) ? snap.sets : []) {
          if (s && s.setId) nextSets.set(s.setId, structuredClone(s));
        }
        for (const o of Array.isArray(snap.observations) ? snap.observations : []) {
          if (o && o.observationId) nextObservations.set(o.observationId, structuredClone(o));
        }
        for (const r of Array.isArray(snap.rules) ? snap.rules : []) {
          if (r && r.ruleId) nextRules.set(r.ruleId, structuredClone(r));
        }
        for (const c of Array.isArray(snap.candidates) ? snap.candidates : []) {
          if (c && c.candidateId) nextCandidates.set(c.candidateId, structuredClone(c));
        }
      } catch {
        throw makeErr("snapshot_restore_failed", "Klonlanamayan fuzzy snapshot alanı.");
      }
      if (nextConcepts.size > FUZZY_LIMITS.MAX_CONCEPTS || nextRules.size > FUZZY_LIMITS.MAX_RULES) {
        throw makeErr("resource_limit", "Fuzzy snapshot kaynak sınırını aşıyor.");
      }
      // Atomic commit
      concepts.clear(); for (const [k, v] of nextConcepts) concepts.set(k, v);
      sets.clear(); for (const [k, v] of nextSets) sets.set(k, v);
      observations.clear(); for (const [k, v] of nextObservations) observations.set(k, v);
      rules.clear(); for (const [k, v] of nextRules) rules.set(k, v);
      candidates.clear(); for (const [k, v] of nextCandidates) candidates.set(k, v);
      candidateSeq = candidates.size;
      lastEvaluation = null;
      lastEvaluatedRevision = -1;
      revisionCounter = Number.isInteger(snap.revision) ? snap.revision : 0;
      operatorFamily = snap.operatorFamily || "min_max";
      defuzzificationMethod = snap.defuzzificationMethod === "none" ? "none" : "centroid";
    },
    clear() {
      this.restore(null);
    }
  };
}
