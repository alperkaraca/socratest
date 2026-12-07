function stripUnsafeHtmlTags(text) {
  return String(text || "").replace(/<\s*\/?\s*(?:script|iframe|object|embed|svg|img|style)[^>]*>/gi, "").replace(/\s+/g, " ").trim();
}
/**
 * Socratest Sprint 06 — Philosophical Portrait Orchestrator (§4.2, §4.3, Sprint 05.5 §4–§24)
 *
 * §4.2 Enforcement Boundary:
 * If a generated portrait fails `validatePortraitOutput`:
 * - Does NOT persist unsupported claims.
 * - Does NOT render invalid personalized conclusions.
 * - Falls back to a restricted deterministic summary preserving original dialogue evidence
 *   and explaining insufficient/unverified evidence naturally in Turkish.
 */
import { createPhilosophicalPortraitContract } from "../contracts/philosophical-portrait-contract.js";
import { buildPortraitEvidence } from "./portrait-evidence.js";
import { buildMaieuticSynthesis } from "./maieutic-synthesis.js";
import { analyzePhilosophicalAffinities } from "./philosophical-affinities.js";
import { buildExplorationQuestions } from "./exploration-engine.js";
import { buildSocratesFinalQuestion } from "./final-question-engine.js";
import { validatePortraitOutput } from "./experience-validation.js";
import { buildEvolutionReadinessRecord } from "./dialogue-continuity.js";

/**
 * §4.2 Restricted deterministic summary used when portrait validation fails.
 */
export function buildRestrictedDeterministicPortrait(evidence, validationErrors = []) {
  return createPhilosophicalPortraitContract({
    dialogueId: evidence.dialogueId,
    reasoningRevision: evidence.reasoningRevision,
    topic: evidence.topic,
    turnCount: evidence.substantiveTurnCount,
    isShortDialogue: true,
    evidenceQuality: "insufficient",
    portraitTitle: "Doğrulanmış Yeterli Kanıt Henüz Oluşmadı",
    portraitSummary: "Bu diyalogdaki ifadelerden kişiselleştirilmiş bir felsefi portre çıkarabilmek için yeterli doğrulanmış kanıt oluşmadı. Orijinal ifadelerin korundu; dilersen bu konuyu yeni bir diyalogda daha ayrıntılı sorgulayabilirsin.",
    maieuticNarrativeTr: "Socratest, doğrulanmamış veya yetersiz kanıta dayalı felsefi yorumlar üretmek yerine yalnızca açıkça ifade ettiğin düşünceleri saklar.",
    synthesisAchieved: false,
    confirmedPositions: [],
    contextualPositions: [],
    reasoningPrinciples: [],
    valuePriorities: [],
    philosophicalTensions: [],
    unresolvedIssues: [],
    hypotheticalInterpretations: [],
    maieuticDiscoveries: [],
    philosophicalStrengths: [],
    philosophicalAffinities: [],
    explorationQuestions: [],
    finalQuestion: null,
    evidenceReferences: evidence.evidenceReferences,
    axisCoverage: evidence.axisCoverage,
    consistencySummary: evidence.consistencySummary,
    uncertaintyWarnings: [
      {
        code: "validation_enforcement_restricted_summary",
        epistemicCategory: "insufficient_evidence",
        messageTr: "Bazı otomatik yorumlar doğrulama sınırından geçemediği için yalnızca doğrulanmış diyalog kanıtları korundu.",
        validationErrors: [...validationErrors]
      }
    ],
    validationEnforced: true,
    restrictedFallbackUsed: true,
    generationProvenance: {
      mode: "restricted_deterministic_fallback",
      sadeVersion: "6.0.0",
      usedRemoteLlm: false,
      fallbackUsed: true
    },
    userVerificationStatus: "pending_user_review",
    userCorrections: evidence.userCorrections || []
  });
}

export function generatePhilosophicalPortrait(input = {}, options = {}) {
  const evidence = buildPortraitEvidence(input);
  const synthesis = buildMaieuticSynthesis(evidence);
  const affinities = analyzePhilosophicalAffinities(evidence, { maxCards: options.maxAffinities || 3 });
  const explorationQuestions = buildExplorationQuestions(evidence, { maxQuestions: options.maxExplorationQuestions || 3 });
  const finalQuestion = buildSocratesFinalQuestion(evidence, explorationQuestions);

  let portrait = createPhilosophicalPortraitContract({
    portraitId: input.portraitId,
    dialogueId: evidence.dialogueId,
    reasoningRevision: evidence.reasoningRevision,
    topic: evidence.topic,
    turnCount: evidence.substantiveTurnCount,
    isShortDialogue: evidence.isShortDialogue,
    evidenceQuality: evidence.evidenceQuality,
    portraitTitle: synthesis.portraitTitle,
    portraitSummary: stripUnsafeHtmlTags(synthesis.portraitSummary),
    maieuticNarrativeTr: stripUnsafeHtmlTags(synthesis.maieuticNarrativeTr),
    synthesisAchieved: synthesis.synthesisAchieved,
    confirmedPositions: (synthesis.confirmedPositions || []).map(item => ({
      ...item,
      textTr: String(item.textTr || "").replace(/<\s*\/?\s*(?:script|iframe|object|embed|svg|img|style)[^>]*>/gi, "").replace(/\s+/g, " ").trim()
    })),
    contextualPositions: (synthesis.contextualPositions || []).map(item => ({
      ...item,
      textTr: String(item.textTr || "").replace(/<\s*\/?\s*(?:script|iframe|object|embed|svg|img|style)[^>]*>/gi, "").replace(/\s+/g, " ").trim()
    })),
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
    validationEnforced: true,
    restrictedFallbackUsed: false,
    generationProvenance: {
      mode: options.mode || "deterministic_local",
      sadeVersion: "6.0.0",
      usedRemoteLlm: false,
      fallbackUsed: Boolean(options.fallbackUsed)
    },
    userVerificationStatus: (input.userCorrections && input.userCorrections.length > 0)
      ? "user_corrected"
      : "pending_user_review",
    userCorrections: input.userCorrections || []
  });

  // §4.2 Enforcement Boundary
  const initialValidation = validatePortraitOutput(portrait, evidence);
  let restrictedFallbackUsed = false;
  let persistenceAllowed = true;
  if (!initialValidation.valid) {
    portrait = buildRestrictedDeterministicPortrait(evidence, initialValidation.errors);
    restrictedFallbackUsed = true;
    persistenceAllowed = false;
  }

  const finalValidation = restrictedFallbackUsed
    ? { ...validatePortraitOutput(portrait, evidence), originalErrors: initialValidation.errors, enforcedFallback: true }
    : initialValidation;

  const evolutionRecord = buildEvolutionReadinessRecord(portrait, input.continuitySeed || null);

  return {
    portrait,
    evidence,
    validation: finalValidation,
    restrictedFallbackUsed,
    persistenceAllowed,
    evolutionRecord
  };
}

/**
 * Enforces portrait validation on any externally produced or modified portrait object (§4.2).
 */
export function enforcePortraitValidation(portraitCandidate, evidence) {
  const validation = validatePortraitOutput(portraitCandidate, evidence);
  if (validation.valid) {
    return {
      accepted: true,
      restrictedFallbackUsed: false,
      persistenceAllowed: true,
      portrait: portraitCandidate,
      validation
    };
  }
  const restricted = buildRestrictedDeterministicPortrait(evidence, validation.errors);
  return {
    accepted: false,
    restrictedFallbackUsed: true,
    persistenceAllowed: false,
    portrait: restricted,
    validation: {
      ...validation,
      enforcedFallback: true
    }
  };
}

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
 * §4.3 Correction and Retraction Integrity:
 * Rebuilds the entire portrait from corrected evidence, invalidating dependent summaries,
 * unsupported philosopher affinities, concept extraction, and exploration recommendations,
 * while preserving original dialogue statements and preventing silent reintroduction.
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
    currentVerifiedInterpretation: (action === "remove_interpretation" || action === "retract_position")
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
  rebuilt.invalidatedDependentSummaries = true;
  return rebuilt;
}
