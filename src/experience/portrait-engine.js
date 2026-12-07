/**
 * Socratest Sprint 05.5 — Philosophical Portrait Orchestrator (§4, §23, §24)
 *
 * Pipeline:
 * SADE Reasoning Core -> Verified Dialogue State -> Philosophical Evidence Builder
 * -> Maieutic Synthesis -> Philosophical Affinity Analysis -> Exploration Engine
 * -> Final Question Engine -> Contract Assembly -> Evidence & Safety Validation.
 *
 * Supports:
 * - Deterministic full-local generation (zero remote calls)
 * - Bounded hybrid realization with strict validation and deterministic fallback
 * - User verification & correction (edit_statement, remove_interpretation, probe_further, add_user_note)
 *   preserving original statement, system interpretation, user correction, and current verified interpretation.
 */
import { createPhilosophicalPortraitContract } from "../contracts/philosophical-portrait-contract.js";
import { buildPortraitEvidence } from "./portrait-evidence.js";
import { buildMaieuticSynthesis } from "./maieutic-synthesis.js";
import { analyzePhilosophicalAffinities } from "./philosophical-affinities.js";
import { buildExplorationQuestions } from "./exploration-engine.js";
import { buildSocratesFinalQuestion } from "./final-question-engine.js";
import { validatePortraitOutput } from "./experience-validation.js";
import { buildEvolutionReadinessRecord } from "./dialogue-continuity.js";

export function generatePhilosophicalPortrait(input = {}, options = {}) {
  const evidence = buildPortraitEvidence(input);
  const synthesis = buildMaieuticSynthesis(evidence);
  const affinities = analyzePhilosophicalAffinities(evidence, { maxCards: options.maxAffinities || 3 });
  const explorationQuestions = buildExplorationQuestions(evidence, { maxQuestions: options.maxExplorationQuestions || 3 });
  const finalQuestion = buildSocratesFinalQuestion(evidence, explorationQuestions);

  const portrait = createPhilosophicalPortraitContract({
    portraitId: input.portraitId,
    dialogueId: evidence.dialogueId,
    reasoningRevision: evidence.reasoningRevision,
    topic: evidence.topic,
    turnCount: evidence.substantiveTurnCount,
    isShortDialogue: evidence.isShortDialogue,
    evidenceQuality: evidence.evidenceQuality,
    portraitTitle: synthesis.portraitTitle,
    portraitSummary: synthesis.portraitSummary,
    maieuticNarrativeTr: synthesis.maieuticNarrativeTr,
    synthesisAchieved: synthesis.synthesisAchieved,
    confirmedPositions: synthesis.confirmedPositions,
    contextualPositions: synthesis.contextualPositions,
    reasoningPrinciples: synthesis.reasoningPrinciples,
    valuePriorities: synthesis.valuePriorities,
    philosophicalTensions: synthesis.philosophicalTensions,
    unresolvedIssues: synthesis.unresolvedIssues,
    hypotheticalInterpretations: synthesis.hypotheticalInterpretations,
    maieuticDiscoveries: synthesis.maieuticDiscoveries,
    philosophicalStrengths: synthesis.philosophicalStrengths,
    philosophicalAffinities: affinities,
    explorationQuestions,
    finalQuestion,
    evidenceReferences: evidence.evidenceReferences,
    axisCoverage: evidence.axisCoverage,
    consistencySummary: evidence.consistencySummary,
    generationProvenance: {
      mode: options.mode || "deterministic_local",
      sadeVersion: "5.5.0",
      usedRemoteLlm: false,
      fallbackUsed: Boolean(options.fallbackUsed)
    },
    userVerificationStatus: (input.userCorrections && input.userCorrections.length > 0)
      ? "user_corrected"
      : "pending_user_review",
    userCorrections: input.userCorrections || []
  });

  const validation = validatePortraitOutput(portrait, evidence);
  const evolutionRecord = buildEvolutionReadinessRecord(portrait, input.continuitySeed || null);

  return {
    portrait,
    evidence,
    validation,
    evolutionRecord
  };
}

/**
 * Applies a bounded hybrid (Gemini) natural-language realization over an already-verified
 * deterministic portrait (§24). If validation fails for ANY reason (unsupported belief,
 * fabricated quote, banned personality claim, unsafe HTML), falls back cleanly to the
 * deterministic portrait.
 */
export function applyBoundedHybridRealization(deterministicResult, hybridCandidate = null) {
  if (!deterministicResult || !deterministicResult.portrait) {
    throw new Error("deterministicResult is required");
  }
  if (!hybridCandidate || typeof hybridCandidate !== "object") {
    return {
      ...deterministicResult,
      portrait: {
        ...deterministicResult.portrait,
        generationProvenance: {
          ...deterministicResult.portrait.generationProvenance,
          mode: "deterministic_fallback",
          usedRemoteLlm: false,
          fallbackUsed: true
        }
      },
      hybridAccepted: false,
      hybridRejectionReasons: ["empty_hybrid_candidate"]
    };
  }

  // Only allow polishing of bounded prose fields; NEVER allow Gemini to inject new claims,
  // new affinities, new evidence IDs, or override epistemic categories.
  const merged = {
    ...deterministicResult.portrait,
    portraitTitle: typeof hybridCandidate.portraitTitle === "string" && hybridCandidate.portraitTitle.trim()
      ? hybridCandidate.portraitTitle.trim()
      : deterministicResult.portrait.portraitTitle,
    portraitSummary: typeof hybridCandidate.portraitSummary === "string" && hybridCandidate.portraitSummary.trim()
      ? hybridCandidate.portraitSummary.trim()
      : deterministicResult.portrait.portraitSummary,
    maieuticNarrativeTr: typeof hybridCandidate.maieuticNarrativeTr === "string" && hybridCandidate.maieuticNarrativeTr.trim()
      ? hybridCandidate.maieuticNarrativeTr.trim()
      : deterministicResult.portrait.maieuticNarrativeTr,
    generationProvenance: {
      ...deterministicResult.portrait.generationProvenance,
      mode: "hybrid_validated",
      usedRemoteLlm: true,
      fallbackUsed: false,
      validatedAt: new Date().toISOString()
    }
  };

  const validation = validatePortraitOutput(merged, deterministicResult.evidence);
  if (!validation.valid) {
    return {
      ...deterministicResult,
      portrait: {
        ...deterministicResult.portrait,
        generationProvenance: {
          ...deterministicResult.portrait.generationProvenance,
          mode: "deterministic_fallback",
          usedRemoteLlm: false,
          fallbackUsed: true,
          validatedAt: new Date().toISOString()
        }
      },
      hybridAccepted: false,
      hybridRejectionReasons: validation.errors
    };
  }

  return {
    ...deterministicResult,
    portrait: merged,
    validation,
    hybridAccepted: true,
    hybridRejectionReasons: []
  };
}

/**
 * Applies a user correction ("Bu yorum beni tam yansıtmıyor", §23) without silently mutating
 * historical dialogue statements. Preserves:
 * - originalStatement
 * - systemInterpretation
 * - userCorrection
 * - currentVerifiedInterpretation
 */
export function applyUserCorrectionToPortrait(originalInput, correction = {}) {
  const action = correction.action || "add_user_note";
  const record = {
    correctionId: `corr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    action,
    targetId: correction.targetId || null,
    originalStatement: String(correction.originalStatement || "").trim(),
    systemInterpretation: String(correction.systemInterpretation || "").trim(),
    correctedText: String(correction.correctedText || "").trim(),
    userNote: String(correction.userNote || "").trim(),
    currentVerifiedInterpretation: action === "remove_interpretation"
      ? "[Kullanıcı tarafından kaldırıldı]"
      : String(correction.correctedText || correction.userNote || "").trim(),
    recordedAt: new Date().toISOString()
  };

  const nextCorrections = [...(originalInput.userCorrections || []), record];
  const nextInput = {
    ...originalInput,
    reasoningRevision: (Number.isFinite(originalInput.reasoningRevision) ? originalInput.reasoningRevision : 1) + 1,
    userCorrections: nextCorrections
  };

  const rebuilt = generatePhilosophicalPortrait(nextInput);
  rebuilt.portrait.userVerificationStatus = "user_corrected";
  rebuilt.latestCorrection = record;
  return rebuilt;
}
