/**
 * Socratest Sprint 03 — Deterministic Multi-Logic Reasoning Router
 *
 * Orchestrates validated confirmed records across modular logic engines without
 * rewriting src/core/logic.js:
 * - Propositional Reasoner
 * - Predicate Reasoner
 * - Quantifier Reasoner
 * - Deontic Reasoner
 * - Defeasible Reasoner
 * - Contradiction-Tolerant Reasoner
 * - Truth Maintenance System & Deterministic Proof Replay
 *
 * Strictly enforces:
 * - Only `user_confirmed` propositions enter formal reasoning.
 * - Explicit modality & context boundaries (no Is-Ought or cross-context leakage).
 * - Computational bounds (`COMPUTATIONAL_LIMITS`).
 * - Extensible module registry (ready for Sprint 03.5 Fuzzy Logic without faking unimplemented modules).
 */
import { COMPUTATIONAL_LIMITS, createBudgetTracker } from "./limits.js";
import { AST, astKey, formatAst, validateAst, astFromPropositionRecord } from "./ast.js";
import { runPropositionalReasoner } from "./propositional.js";
import { runPredicateReasoner } from "./predicate.js";
import { runQuantifierReasoner } from "./quantifier.js";
import { runDeonticReasoner } from "./deontic.js";
import { runDefeasibleReasoner } from "./defeasible.js";
import { evaluateEvidenceStates } from "./paraconsistent.js";
import { buildTmsState } from "./tms.js";
import { verifyProofTrace, resetProofSequence } from "./proof.js";

const extensionRegistry = new Map();

export function registerReasoningModule(name, handler) {
  if (typeof name !== "string" || !name.trim() || typeof handler !== "function") {
    throw new TypeError("Geçersiz mantık modülü kaydı.");
  }
  extensionRegistry.set(name.trim(), handler);
}

export function listReasoningModules() {
  return [
    "propositional",
    "predicate",
    "quantifier",
    "deontic",
    "defeasible",
    "paraconsistent",
    ...extensionRegistry.keys()
  ];
}

/**
 * Classifies which reasoning module owns a given Formal AST node.
 */
export function routeFormulaModule(ast) {
  if (!ast || typeof ast !== "object") return "unsupported";
  switch (ast.type) {
    case "Normative": return "deontic";
    case "DefeasibleRule":
    case "Exception": return "defeasible";
    case "Universal":
    case "Existential": return "quantifier";
    case "Predicate": return "predicate";
    case "Negation":
      if (ast.operand?.type === "Normative") return "deontic";
      if (ast.operand?.type === "Predicate") return "predicate";
      if (ast.operand?.type === "Universal" || ast.operand?.type === "Existential") return "quantifier";
      return "propositional";
    case "Proposition":
    case "Conjunction":
    case "Disjunction":
    case "Implication":
      return "propositional";
    default:
      return "unsupported";
  }
}

/**
 * Main deterministic multi-logic reasoning entry point.
 * Accepts confirmed records (Sprint 01/02 records or Sprint 03 AST-enriched records).
 */
export function runReasoningRouter(records = [], options = {}) {
  resetProofSequence();
  const budget = createBudgetTracker(options.limits);
  const limits = budget.limits;

  const confirmedOnly = records.filter(r => r && r.status === "user_confirmed");
  const truncatedInput = confirmedOnly.length > limits.MAX_PROPOSITIONS;
  const boundedInput = confirmedOnly.slice(0, limits.MAX_PROPOSITIONS);

  const normalizedRecords = [];
  const unsupportedRecords = [];
  const validationErrors = [];
  const sharedArities = new Map();

  for (const rec of boundedInput) {
    const ast = astFromPropositionRecord(rec);
    if (!ast || (rec.kind === "unformalized" && rec.formalAstConfirmed !== true)) {
      unsupportedRecords.push({
        id: rec.id,
        statement: rec.statement || rec.quote || "",
        reason: rec.formalizationReason || "unformalized_expression",
        status: "unsupported"
      });
      continue;
    }

    const v = validateAst(ast, {
      limits,
      predicateArities: sharedArities,
      context: { scope: rec.scope || "genel", modality: rec.modality || "descriptive" }
    });
    if (!v.valid) {
      validationErrors.push({ id: rec.id, errors: v.errors });
      unsupportedRecords.push({
        id: rec.id,
        statement: rec.statement || formatAst(ast),
        reason: v.errors.join(","),
        status: "unsupported"
      });
      continue;
    }

    normalizedRecords.push({
      ...rec,
      ast,
      scope: rec.scope || "genel",
      modality: rec.modality || "descriptive",
      routedModule: routeFormulaModule(ast),
      derivationDepth: 0
    });
  }

  // 1. Pre-pass Contradiction-Tolerant Evidence States (to gate Modus Tollens & Disjunctive Syllogism)
  const preEvidence = evaluateEvidenceStates(normalizedRecords, []);

  const policy = options.policy === "classical" ? "classical" : "contradiction_tolerant";

  // 2. Propositional Reasoner (extended rules, dynamically explosion-safe under contradiction_tolerant policy)
  const propRes = runPropositionalReasoner(normalizedRecords, {
    budget,
    policy,
    contradictedKeys: preEvidence.contradictedKeys,
    targetDisjunctions: options.targetDisjunctions || []
  });

  // 3. Quantifier Reasoner (Universal Rule Composition, direct UI, EI)
  const quantRes = runQuantifierReasoner(normalizedRecords, {
    budget,
    includeExistentialIntro: options.includeExistentialIntro !== false
  });

  // 4. Predicate Reasoner (Horn chaining over confirmed + quantifier-composed rules)
  const predInput = [...normalizedRecords, ...quantRes.derived];
  const predRes = runPredicateReasoner(predInput, { budget });

  // 5. Deontic Reasoner (O, F, Perm, ¬O, conditional obligations, Is-Ought firewall)
  const strictDerivedSoFar = [...propRes.derived, ...quantRes.derived, ...predRes.derived];
  const deonticInput = [...normalizedRecords, ...strictDerivedSoFar];
  const deonticRes = runDeonticReasoner(deonticInput, { budget });

  // 6. Defeasible Reasoner (strict vs defeasible rules, explicit defeat, conflicting defaults)
  const defeasibleInput = [...normalizedRecords, ...strictDerivedSoFar];
  const defeasibleRes = runDefeasibleReasoner(defeasibleInput, { budget });

  // Combine all derived conclusions and proof traces
  const allDerived = [
    ...propRes.derived,
    ...quantRes.derived,
    ...predRes.derived,
    ...deonticRes.derived,
    ...defeasibleRes.derived
  ];
  const allProofs = [
    ...propRes.proofs,
    ...quantRes.proofs,
    ...predRes.proofs,
    ...deonticRes.proofs,
    ...defeasibleRes.proofs
  ];

  // 7. Post-pass Contradiction-Tolerant Evidence Table over confirmed + strict derived
  const strictNodes = [
    ...normalizedRecords,
    ...propRes.derived,
    ...quantRes.derived,
    ...predRes.derived
  ];
  const evidence = evaluateEvidenceStates(strictNodes, allProofs);

  // 8. Deterministic Proof Replay verification over every generated proof (BEFORE TMS gating)
  const recordMap = new Map();
  for (const r of normalizedRecords) recordMap.set(r.id, r);
  for (const d of allDerived) recordMap.set(d.id, d);

  const proofVerifications = allProofs.map(pr => ({
    proofId: pr.proofId,
    conclusionId: pr.conclusionId,
    ruleName: pr.ruleName,
    ...verifyProofTrace(pr, recordMap)
  }));

  // Gate unverified proofs: any proof failing deterministic Proof Replay is marked invalid
  // so TMS never promotes an unverified conclusion (or its dependents) into active derived truths.
  const gatedProofs = allProofs.map((pr, idx) =>
    proofVerifications[idx].verified
      ? pr
      : { ...pr, status: "invalid", invalidReason: (proofVerifications[idx].errors || []).join(",") }
  );

  // 9. Truth Maintenance System (multi-proof support, cycle detection, retraction, proof-replay gating)
  const tms = buildTmsState(normalizedRecords, allDerived, gatedProofs);
  const unverifiedDerived = tms.retractedDerived.filter(d =>
    proofVerifications.some(v => v.conclusionId === d.id && !v.verified)
  );

  const budgetSnap = budget.snapshot();
  const status = truncatedInput || budgetSnap.exceeded ? "resource_limit" : "complete";

  return {
    status,
    policy,
    budget: {
      ...budgetSnap,
      truncatedInput
    },
    modulesUsed: [...new Set([
      ...normalizedRecords.map(r => r.routedModule),
      ...allDerived.map(d => d.logicModule)
    ])],
    confirmedRecords: normalizedRecords,
    derived: tms.activeDerived,
    retracted: tms.retractedDerived,
    defeated: defeasibleRes.defeated,
    conflictingDefaults: defeasibleRes.conflictingDefaults,
    unresolvedExceptions: defeasibleRes.unresolvedExceptions,
    deonticFindings: deonticRes.findings,
    contradictions: evidence.contradictions,
    evidenceTable: evidence.evidenceTable,
    proofs: allProofs,
    proofVerifications,
    unverifiedDerived,
    allProofsVerified: proofVerifications.every(v => v.verified),
    gatedSkips: propRes.gatedSkips,
    arityConflicts: predRes.arityConflicts,
    clarificationNeeded: quantRes.clarificationNeeded,
    unsupported: unsupportedRecords,
    validationErrors,
    cyclesDetected: tms.cyclesDetected,
    tms,
    queryEvidenceState: evidence.queryEvidenceState
  };
}

/**
 * Evaluates a target AST query against a completed Reasoning Router result.
 * Returns one of the 5 exact router outcomes:
 *   "entailed" | "contradicted" | "both" | "unknown" | "unsupported"
 */
export function evaluateQuery(routerResult, queryAst, context = { scope: "genel", modality: "descriptive" }) {
  if (!queryAst || typeof queryAst !== "object") {
    return { status: "unsupported", reason: "empty_query" };
  }
  const v = validateAst(queryAst, { context });
  if (!v.valid) {
    return { status: "unsupported", reason: v.errors.join(",") };
  }

  const targetScope = context.scope || "genel";
  const targetModality = context.modality || "descriptive";
  const qKey = astKey(queryAst);

  // Check evidence table for propositional/predicate queries
  if (["Proposition", "Predicate", "Negation"].includes(queryAst.type) &&
      !(queryAst.type === "Negation" && queryAst.operand?.type === "Normative")) {
    const evState = routerResult.queryEvidenceState(queryAst, { scope: targetScope, modality: targetModality });
    if (evState === "both") return { status: "both", reason: "contradictory_evidence_in_kb" };
    if (evState === "true_only") return { status: "entailed", reason: "positive_evidence_in_kb" };
    if (evState === "false_only") return { status: "contradicted", reason: "negative_evidence_in_kb" };
  }

  // Check exact match in confirmed + active derived records (e.g., Implication, Universal, Existential, Normative, Defeasible)
  const pool = [...(routerResult.confirmedRecords || []), ...(routerResult.derived || [])];
  const exactMatch = pool.find(r =>
    (r.scope || "genel") === targetScope &&
    (r.modality || "descriptive") === targetModality &&
    r.ast && astKey(r.ast) === qKey
  );
  if (exactMatch) {
    return {
      status: "entailed",
      recordId: exactMatch.id,
      derivationStatus: exactMatch.derivationStatus || exactMatch.status
    };
  }

  // Check if query is negated in pool
  const negQuery = queryAst.type === "Negation" ? queryAst.operand : AST.not(queryAst);
  const negMatch = pool.find(r =>
    (r.scope || "genel") === targetScope &&
    (r.modality || "descriptive") === targetModality &&
    r.ast && astKey(r.ast) === astKey(negQuery)
  );
  if (negMatch) {
    return { status: "contradicted", recordId: negMatch.id };
  }

  return { status: "unknown", reason: "not_entailed_in_context" };
}
