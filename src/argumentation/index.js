/**
 * Socratest Sprint 04.1 — Argument Intelligence Barrel Exports & Orchestrator
 */
import { mineArgumentsFromText, mineArgumentsFromPropositions } from "./mining.js";
import { buildToulminAnalysis } from "./toulmin.js";
import { classifyArgumentRelation, computeGroundedExtension } from "./relations.js";
import { detectArgumentationSchemes } from "./schemes.js";
import { analyzeFallacyRisks } from "./fallacies.js";
import { findPropositionalCountermodels, generateHypotheticalCounterexamples } from "./counterexamples.js";
import { validateArgumentAnalysis } from "./validation.js";
import { projectArgumentationToGraph } from "./graph-adapter.js";
import { ARGUMENTATION_LIMITS } from "./model.js";

export * from "./model.js";
export * from "./validation.js";
export * from "./mining.js";
export * from "./toulmin.js";
export * from "./relations.js";
export * from "./schemes.js";
export * from "./critical-questions.js";
export * from "./fallacies.js";
export * from "./counterexamples.js";
export * from "./graph-adapter.js";

/**
 * Runs the full deterministic Argument Intelligence analysis pipeline on either:
 * - Confirmed structured SADE proposition records (`input.propositions`) preserving full provenance, OR
 * - Raw Turkish natural language text (`input.text`).
 * Never mutates any user belief state.
 */
export function analyzeArgumentation(input = {}) {
  const startedAt = Date.now();
  const options = typeof input === "object" && input ? input : {};
  const hasPropositions = Array.isArray(options.propositions) && options.propositions.length > 0;
  const text = typeof input === "string"
    ? input
    : (options.text || (hasPropositions ? options.propositions.map(p => p.quote || p.statement || "").filter(Boolean).join(" ") : ""));

  const mined = hasPropositions
    ? mineArgumentsFromPropositions(options.propositions, { context: options.context || "genel" })
    : mineArgumentsFromText(text, {
        context: options.context || "genel",
        speaker: options.speaker || "user",
        attribution: options.attribution || "self",
        userConfirmed: Boolean(options.userConfirmed)
      });

  const toulminAnalyses = mined.arguments.map(arg =>
    buildToulminAnalysis(arg, mined.components, mined.relations)
  );
  const schemes = detectArgumentationSchemes(text);

  for (let i = 0; i < mined.arguments.length; i++) {
    mined.arguments[i].toulmin = toulminAnalyses[i];
    mined.arguments[i].schemes = schemes.map(s => s.schemeId);
  }

  const fallacyAnalysis = analyzeFallacyRisks({
    text,
    formalAttempt: options.formalAttempt || null,
    argumentId: mined.arguments[0]?.argumentId || null
  });

  const hypotheticalCounterexamples = generateHypotheticalCounterexamples(text, {
    argumentId: mined.arguments[0]?.argumentId || null
  });

  const formalCountermodels = options.formalCountermodelQuery
    ? findPropositionalCountermodels(
        options.formalCountermodelQuery.premises,
        options.formalCountermodelQuery.conclusion
      )
    : null;

  const grounded = computeGroundedExtension(
    mined.components.map(c => c.componentId),
    mined.relations,
    { requireConfirmed: options.requireConfirmedForGrounded !== false }
  );

  const validation = validateArgumentAnalysis({
    components: mined.components,
    arguments: mined.arguments,
    relations: mined.relations
  });

  const graphProjection = projectArgumentationToGraph({
    components: mined.components,
    relations: mined.relations,
    grounded
  });

  const elapsedMs = Date.now() - startedAt;
  const resourceLimited = mined.truncated || grounded.status === "resource_limit" || elapsedMs > ARGUMENTATION_LIMITS.MAX_COMPUTATION_DURATION_MS;

  return {
    status: resourceLimited ? "resource_limit" : (validation.valid ? "complete" : "invalid"),
    analysisMode: hasPropositions ? "confirmed_semantic_records" : "raw_text",
    components: mined.components,
    arguments: mined.arguments,
    relations: mined.relations,
    toulmin: toulminAnalyses,
    schemes,
    fallacies: fallacyAnalysis,
    counterexamples: {
      hypothetical: hypotheticalCounterexamples,
      formal: formalCountermodels
    },
    grounded,
    validation,
    graphProjection,
    elapsedMs
  };
}
