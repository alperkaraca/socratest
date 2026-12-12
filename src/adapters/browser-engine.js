export { SCIENTIFIC_DASHBOARD_SNAPSHOT } from "./scientific-dashboard-data.js";
/**
 * Thin Browser Adapter between index.html UI, Sprint 02 Semantic Layer (src/semantic/*),
 * and SADE Core (src/core/*).
 *
 * Architectural invariant:
 * - ZERO independent contradiction or inference logic lives here.
 * - ALL acceptance, revision, removal, relation, inference (Modus Ponens / Hypothetical Syllogism),
 *   tension detection, and graph generation are delegated strictly to src/core/*.
 * - ALL semantic draft extraction is delegated to src/semantic/* (GeminiSemanticProvider + LocalSemanticProvider)
 *   and passes through the shared validation-pipeline.
 */
import {
  MODALITIES,
  KINDS,
  RELATIONS,
  SCHEMA_VERSION,
  SEMANTIC_SCHEMA_VERSION,
  SEMANTIC_CATEGORIES,
  QUANTIFIERS,
  NEGATION_SCOPES,
  SPEECH_ACTS,
  EPISTEMIC_STATUSES,
  FORMALIZATION_STATUSES,
  term,
  normalizeWhitespace,
  MAX_ACCEPTED,
  validateDraft,
  normalizeLegacyProposition,
  enforceFormalizationBoundary,
  makeSafeCanonicalAtom,
  canonicalUnicodeIdentity,
  displayTransliteration,
  detectAmbiguousLegacyAscii
} from "../core/model.js";
import { createSession, AST_AFFECTING_SEMANTIC_FIELDS } from "../core/session.js";
import { buildSocraticFollowUpHints, buildMultiLogicFollowUpHints, getRelationLabelTr } from "../core/followups.js";
import { buildMultiLogicGraph } from "../core/graph.js";
import { AST, formatAst, validateAst, OPERATOR_SUPPORT_MATRIX } from "../reasoning/ast.js";
import { COMPUTATIONAL_LIMITS } from "../reasoning/limits.js";
import { runReasoningRouter, evaluateQuery, listReasoningModules, classifyProblemType } from "../reasoning/router.js";
import { verifyProofTrace, explainProofTr } from "../reasoning/proof.js";
import {
  DIALOGUE_MODES,
  STAGES_META,
  getDialogueMode,
  getMaxStages,
  isFinalStage,
  getOptionCount,
  getStageMeta
} from "../core/dialogue-config.js";
import {
  LocalSemanticProvider,
  splitIntoSemanticClauses,
  buildLocalSemanticDraft
} from "../semantic/local-semantic-provider.js";
import { GeminiSemanticProvider } from "../semantic/gemini-semantic-provider.js";
import {
  validateAndGroundSemanticOutput,
  summarizeSemanticDraftsTr,
  SEMANTIC_CATEGORY_LABELS_TR
} from "../semantic/validation-pipeline.js";
import {
  buildFormalAstCandidate,
  explainAstTr
} from "../semantic/semantic-to-ast.js";
import {
  FUZZY_SCHEMA_VERSION,
  FUZZY_LIMITS,
  SCALAR_VALUE_TYPES,
  MEMBERSHIP_FUNCTION_TYPES,
  OPERATOR_FAMILIES,
  MEMBERSHIP_FUNCTION_DOCS,
  createTypedScalar,
  createFuzzyDomain,
  createFuzzyConcept,
  createFuzzySet,
  createFuzzyObservation,
  createFuzzyProposition,
  createFuzzyRule,
  createFuzzyContext,
  evaluateMembership,
  sampleMembershipCurve,
  runFuzzyInference,
  verifyFuzzyTraceReplay,
  analyzeTurkishGradedExpression,
  compareSoritesModels,
  getConceptLabTemplates,
  generateFuzzyFollowups,
  createFuzzyWorkspace,
  FUZZY_PROVENANCE_TYPES,
  FUZZY_REPLAY_CAVEAT_TR,
  compareOperatorFamilies,
  computeDynamicCauseEffect,
  runSensitivityAnalysis,
  buildDefaultLabMamdaniConfig,
  runLabMamdaniModel,
  runTrueModelSensitivity,
  computeDecisionImpactPreview,
  CONCEPT_LAB_GLOSSARY
} from "../reasoning/fuzzy/index.js";
import {
  ARGUMENTATION_SCHEMA_VERSION,
  ARGUMENTATION_LIMITS,
  ARGUMENT_COMPONENT_TYPES,
  ARGUMENT_RELATION_TYPES,
  PLAIN_COMPONENT_LABELS_TR,
  detectTurkishAttribution,
  UNRESOLVED_ATTRIBUTION_QUESTION_TR,
  mineArgumentsFromText,
  mineArgumentsFromPropositions,
  buildToulminAnalysis,
  classifyArgumentRelation,
  computeGroundedExtension,
  detectArgumentationSchemes,
  analyzeFallacyRisks,
  findPropositionalCountermodels,
  generateHypotheticalCounterexamples,
  projectArgumentationToGraph,
  analyzeArgumentation
} from "../argumentation/index.js";
import {
  STRATEGY_SCHEMA_VERSION,
  STRATEGY_POLICY_VERSION,
  DIALECTICAL_STRATEGIES,
  STRATEGY_LABELS_TR,
  PRIORITY_WEIGHTS,
  RANKING_SCORE_DISCLAIMER_TR,
  createDialogueStrategyState,
  selectSocraticStrategy,
  isActionableLiveStrategy,
  applySadeStrategyToDialogueNode,
  requiresWrittenExample,
  buildAlignedOptionsForStrategyQuestion,
  buildAlignedStageTagForStrategy,
  verifyStrategyTraceReplay
} from "../strategy/index.js";

export {
  MODALITIES,
  KINDS,
  RELATIONS,
  SCHEMA_VERSION,
  SEMANTIC_SCHEMA_VERSION,
  SEMANTIC_CATEGORIES,
  QUANTIFIERS,
  NEGATION_SCOPES,
  SPEECH_ACTS,
  EPISTEMIC_STATUSES,
  FORMALIZATION_STATUSES,
  term,
  normalizeWhitespace,
  MAX_ACCEPTED,
  validateDraft,
  normalizeLegacyProposition,
  enforceFormalizationBoundary,
  makeSafeCanonicalAtom,
  buildSocraticFollowUpHints,
  getRelationLabelTr,
  DIALOGUE_MODES,
  STAGES_META,
  getDialogueMode,
  getMaxStages,
  isFinalStage,
  getOptionCount,
  getStageMeta,
  LocalSemanticProvider,
  GeminiSemanticProvider,
  validateAndGroundSemanticOutput,
  summarizeSemanticDraftsTr,
  SEMANTIC_CATEGORY_LABELS_TR,
  buildMultiLogicFollowUpHints,
  buildMultiLogicGraph,
  AST,
  formatAst,
  validateAst,
  OPERATOR_SUPPORT_MATRIX,
  COMPUTATIONAL_LIMITS,
  runReasoningRouter,
  evaluateQuery,
  listReasoningModules,
  verifyProofTrace,
  explainProofTr,
  buildFormalAstCandidate,
  explainAstTr,
  canonicalUnicodeIdentity,
  displayTransliteration,
  detectAmbiguousLegacyAscii,
  AST_AFFECTING_SEMANTIC_FIELDS,
  classifyProblemType,
  FUZZY_SCHEMA_VERSION,
  FUZZY_LIMITS,
  SCALAR_VALUE_TYPES,
  MEMBERSHIP_FUNCTION_TYPES,
  OPERATOR_FAMILIES,
  MEMBERSHIP_FUNCTION_DOCS,
  createTypedScalar,
  createFuzzyDomain,
  createFuzzyConcept,
  createFuzzySet,
  createFuzzyObservation,
  createFuzzyProposition,
  createFuzzyRule,
  createFuzzyContext,
  evaluateMembership,
  sampleMembershipCurve,
  runFuzzyInference,
  verifyFuzzyTraceReplay,
  analyzeTurkishGradedExpression,
  compareSoritesModels,
  getConceptLabTemplates,
  generateFuzzyFollowups,
  createFuzzyWorkspace,
  FUZZY_PROVENANCE_TYPES,
  FUZZY_REPLAY_CAVEAT_TR,
  compareOperatorFamilies,
  computeDynamicCauseEffect,
  runSensitivityAnalysis,
  buildDefaultLabMamdaniConfig,
  runLabMamdaniModel,
  runTrueModelSensitivity,
  computeDecisionImpactPreview,
  CONCEPT_LAB_GLOSSARY,
  ARGUMENTATION_SCHEMA_VERSION,
  ARGUMENTATION_LIMITS,
  ARGUMENT_COMPONENT_TYPES,
  ARGUMENT_RELATION_TYPES,
  PLAIN_COMPONENT_LABELS_TR,
  detectTurkishAttribution,
  UNRESOLVED_ATTRIBUTION_QUESTION_TR,
  mineArgumentsFromText,
  mineArgumentsFromPropositions,
  buildToulminAnalysis,
  classifyArgumentRelation,
  computeGroundedExtension,
  detectArgumentationSchemes,
  analyzeFallacyRisks,
  findPropositionalCountermodels,
  generateHypotheticalCounterexamples,
  projectArgumentationToGraph,
  analyzeArgumentation,
  STRATEGY_SCHEMA_VERSION,
  STRATEGY_POLICY_VERSION,
  DIALECTICAL_STRATEGIES,
  STRATEGY_LABELS_TR,
  PRIORITY_WEIGHTS,
  RANKING_SCORE_DISCLAIMER_TR,
  createDialogueStrategyState,
  selectSocraticStrategy,
  isActionableLiveStrategy,
  applySadeStrategyToDialogueNode,
  buildAlignedOptionsForStrategyQuestion,
  requiresWrittenExample,
  buildAlignedStageTagForStrategy,
  verifyStrategyTraceReplay
};

export function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export { buildAnswerGroundedFollowUp } from "../strategy/answer-grounded-followup.js";
export { buildDialogueReasoningProfile, hasRecurringReasons } from "../strategy/dialogue-reasoning-profile.js";
export { buildPatternGroundedCandidates } from "../strategy/reason-pattern-followup.js";
export { createFollowUpFeedback, followUpFeedbackPath } from "../strategy/follow-up-feedback.js";
export { buildFollowUpQualityReview } from "../strategy/follow-up-quality-review.js";
export { buildGuidedFollowUp, GUIDED_FOLLOW_UP_PREFERENCES, nextGuidedOpening } from "../strategy/guided-followup.js";
export { createFollowUpCandidateSelector } from "../strategy/follow-up-candidate.js";
export { FOLLOW_UP_MODEL } from "../strategy/follow-up-model.js";
export { selectFollowUpPilotCandidate, createFollowUpPilotMetrics } from "../strategy/follow-up-pilot.js";
export { createFollowUpLearningEvents, followUpLearningFeatures,
  FOLLOW_UP_LEARNING_ENDPOINT, FOLLOW_UP_LEARNING_CONSENT_VERSION } from "../strategy/follow-up-learning-events.js";

export function safeUrl(url) {
  if (typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch (e) {
    return "";
  }
  return "";
}

const defaultLocalSemanticProvider = LocalSemanticProvider;

export function splitIntoClaims(rawText) {
  return splitIntoSemanticClauses(rawText);
}

/**
 * Conservative Turkish draft extraction (candidate proposal only — never accepted
 * until explicit user review & session.accept()).
 * Delegates to LocalSemanticProvider so local and Gemini paths share the same
 * Canonical Semantic Knowledge Model v2 & validation boundary.
 */
export function buildPropositionDraft(rawText) {
  return buildLocalSemanticDraft(rawText, rawText);
}

export function buildClaimDrafts(rawText) {
  const result = defaultLocalSemanticProvider.extract(rawText);
  return result.drafts.map((draft, idx) => ({
    ...draft,
    draftIndex: idx
  }));
}

export function createBrowserSadeAdapter(options = {}) {
  const session = createSession();
  const semanticProvider = options.semanticProvider || new GeminiSemanticProvider({
    endpoint: options.semanticEndpoint || "/api/socratest",
    getTurnstileToken: options.getTurnstileToken || null,
    localOnly: Boolean(options.localOnly)
  });

  function getAnalysis() {
    const graph = session.graph();
    const hints = buildSocraticFollowUpHints(graph);
    const propositions = session.list();
    const derived = graph.nodes.filter(n => n.status === "derived");
    const reasoning = session.reason();
    const multiLogicHints = buildMultiLogicFollowUpHints(reasoning);
    const fuzzyHints = reasoning.fuzzy?.followups || [];
    const argumentation = session.analyzeArguments();
    const strategy = session.selectStrategy({ argumentation });
    const advancedGraph = {
      multiLogic: session.multiLogicGraph(),
      argumentation: argumentation.graphProjection
    };
    return { graph, advancedGraph, hints, propositions, derived, reasoning, multiLogicHints, fuzzyHints, argumentation, strategy };
  }

  return {
    session,
    semanticProvider,
    draftSingle: buildPropositionDraft,
    draftClaims: buildClaimDrafts,
    async extractSemanticDrafts(rawText, extractOptions = {}) {
      const existingPropositions = session.list();
      return semanticProvider.extract(rawText, {
        ...extractOptions,
        context: {
          ...(extractOptions.context || {}),
          existingPropositions
        }
      });
    },
    accept(draft, source, origin = "local", replaceId) {
      const record = session.accept(draft, source, origin, replaceId);
      return { record, ...getAnalysis() };
    },
    acceptMany(items) {
      const records = session.acceptMany(items);
      return { records, ...getAnalysis() };
    },
    revise(id, patch) {
      const record = session.revise(id, patch);
      return { record, ...getAnalysis() };
    },
    reject(draft, reason) {
      return session.reject(draft, reason);
    },
    remove(id) {
      session.remove(id);
      return getAnalysis();
    },
    relate(source, target, relation) {
      session.relate(source, target, relation);
      return getAnalysis();
    },
    unrelate(source, target, relation) {
      session.unrelate(source, target, relation);
      return getAnalysis();
    },
    snapshot() {
      return session.snapshot();
    },
    restore(snap) {
      session.restore(snap);
      return getAnalysis();
    },
    clear() {
      session.clear();
      return getAnalysis();
    },
    analyze: getAnalysis,
    /**
     * Evaluates an ad-hoc array of user-confirmed propositions strictly through a temporary
     * SADE session (Single Source of Truth — zero parallel contradiction logic).
     */
    evaluateBatch(records) {
      const temp = createSession();
      for (const item of records || []) {
        if (!item || item.status !== "user_confirmed") continue;
        const normalized = normalizeLegacyProposition(item, item.id || undefined);
        if (!normalized) continue;
        const accepted = temp.accept(normalized, normalized.quote, normalized.origin);
        if (item.stageLabel) accepted.stageLabel = item.stageLabel;
      }
      const graph = temp.graph();
      return {
        graph,
        hints: buildSocraticFollowUpHints(graph),
        derived: graph.nodes.filter(n => n.status === "derived")
      };
    }
  };
}


// Sprint 05.5 — Philosophical Portrait, Maieutic Synthesis, Affinities, Exploration & Continuity
export {
  PORTRAIT_EPISTEMIC_CATEGORIES,
  MIN_TURNS_FOR_PORTRAIT_SYNTHESIS,
  SPRINT_05_5_READINESS_STATUS,
  CONTEXT_TRANSFER_MODES,
  createPhilosophicalPortraitContract,
  validatePortraitEvidenceGrounding,
  createDialogueContinuitySeed
} from "../contracts/philosophical-portrait-contract.js";

export {
  buildPortraitEvidence,
  buildAxisCoverage,
  extractPhilosophicalConcepts,
  validatePortraitOutput,
  buildMaieuticSynthesis,
  CURATED_PHILOSOPHERS,
  analyzePhilosophicalAffinities,
  selectDynamicArenaPanel,
  resolvePhilosopherById,
  ARENA_DUEL_MAX_ROUNDS,
  ARENA_DUEL_REFEREE_VERSION,
  USER_MOVE_TYPES,
  SADE_MOVE_TYPES,
  createArenaDuelSession,
  evaluateUserDuelMove,
  buildLocalDuelReply,
  computeArenaDuelVerdict,
  appendArenaDuelRound,
  buildExplorationQuestions,
  buildSocratesFinalQuestion,
  prepareDialogueContinuation,
  buildLocalJourneyLineage,
  buildEvolutionReadinessRecord,
  generatePhilosophicalPortrait,
  applyBoundedHybridRealization,
  applyUserCorrectionToPortrait,
  PLAIN_FINDING_QUESTIONS_TR,
  translateInternalFindingToPlainTurkish,
  formatPortraitPlainText
} from "../experience/index.js";

export {
  detectTurkishTerminationRequest
} from "../strategy/ontology.js";

// Sprint 06 — Philosophical Memory, Temporal Knowledge Graph, Retrieval, Journey & Evolution
export {
  enforcePortraitValidation,
  buildRestrictedDeterministicPortrait
} from "../experience/portrait-engine.js";

export {
  MEMORY_SCHEMA_VERSION,
  MEMORY_TYPES,
  MEMORY_STATUSES,
  MEMORY_CONSENT_MODES,
  TEMPORAL_TRANSITION_KINDS,
  GRAPH_NODE_TYPES,
  GRAPH_RELATION_TYPES,
  CONSENT_MODE_LABELS_TR,
  createWorkingMemoryState,
  createEpisodicMemoryRecord,
  createSemanticMemoryRecord,
  createDefaultMemoryPreferences,
  updateMemoryPreferences,
  revokeMemoryUse,
  canPersistEpisodic,
  canPersistSemantic,
  canPersistFullTranscript,
  canRetrieveForDialogue,
  canSendMemoryToLlm,
  canSyncToCloud,
  evaluateMemoryEligibility,
  validateMemoryRecord,
  detectMemoryPromptInjection,
  buildBoundedLlmMemoryContext,
  buildEpisodicMemoryFromDialogue,
  previewLegacyArchiveMigration,
  extractSemanticMemoriesFromDialogue,
  confirmSemanticMemory,
  correctSemanticMemory,
  retractSemanticMemory,
  classifyTemporalRelation,
  applyTemporalBeliefUpdate,
  undoTemporalRevision,
  buildPersonalPhilosophicalGraph,
  retrieveRelevantMemories,
  MEMORY_STRATEGY_CATALOG,
  analyzeCrossDialogueRelation,
  selectMemoryGroundedStrategy,
  verifyMemoryStrategyTrace,
  buildPhilosophicalJourney,
  buildPhilosophicalEvolution,
  buildLongitudinalPortrait,
  reconcileMemoryRecords,
  buildAuthorizedMemoryExport,
  LOCAL_MEMORY_STORAGE_KEY,
  createInMemoryStorage,
  LocalMemoryAdapter,
  PhilosophicalMemoryRepository
} from "../memory/index.js";

export { createSprint06MemoryController } from "./sprint06-ui-controller.js";

// Sprint 07 (v7.0.0) — Knowledge Intelligence, Philosophical Ontology, Epistemic Reasoning & Affinity V2
export {
  KNOWLEDGE_MODEL_VERSION,
  KNOWLEDGE_DOMAINS,
  CLAIM_TYPES,
  EPISTEMIC_STATUSES as KNOWLEDGE_EPISTEMIC_STATUSES,
  ALLOWED_EPISTEMIC_TRANSITIONS,
  DISAGREEMENT_TYPES,
  normalizeTurkishText,
  stemTurkishToken,
  tokenizeTurkish,
  deterministicContentHash,
  enforceKnowledgeDomainBoundary,
  SOURCE_REGISTRY_VERSION,
  PHILOSOPHERS_CATALOG,
  PHILOSOPHER_BY_ID,
  SOURCE_REGISTRY,
  SOURCE_BY_ID,
  getSourcesByPhilosopher,
  validateSourceRecord,
  CORPUS_VERSION,
  PHILOSOPHICAL_KNOWLEDGE_UNITS,
  CORPUS_COVERAGE_GAPS,
  getCorpusSummary,
  INGESTION_PIPELINE_VERSION,
  validateSourceUrlSafety,
  scanExternalTextSecurity,
  sanitizeExternalKnowledgeText,
  validateKnowledgeUnit,
  runKnowledgeIngestionPipeline,
  KNOWLEDGE_INDEX_VERSION,
  DeterministicKnowledgeIndex,
  getDefaultKnowledgeIndex,
  RETRIEVAL_ENGINE_VERSION,
  retrievePhilosophicalKnowledge,
  EPISTEMIC_ENGINE_VERSION,
  transitionEpistemicStatus,
  assessEpistemicProfile,
  analyzeSourceConflicts,
  CITATION_ENGINE_VERSION,
  verifyCitationSupport,
  buildVerifiedCitations,
  KNOWLEDGE_REASONING_VERSION,
  REASONING_MODES,
  KNOWLEDGE_SOCRATIC_STRATEGIES,
  selectKnowledgeSocraticStrategy,
  pickNonRepeatingQuestion,
  runKnowledgeReasoningTurn,
  verifyKnowledgeTraceIntegrity,
  AFFINITY_ENGINE_V2_VERSION,
  extractUserStances,
  analyzePhilosophicalAffinitiesV2,
  ONTOLOGY_SCHEMA_VERSION,
  NODE_TYPES,
  RELATION_TYPES,
  CONCEPT_REGISTRY,
  PhilosophicalOntology
} from "../knowledge/index.js";

export {
  buildSocraticMoveBrief,
  inferDialogueRegister,
  extractAnchorTerms
} from "../strategy/socratic-move-brief.js";
export {
  detectLongRangeTension,
  evaluateAdaptiveDeepening
} from "../strategy/dialectical-tension.js";
export {
  SADE_EXPERIENCE_STORAGE_KEY,
  SADE_EXPERIENCE_VERSION,
  createEmptySadeExperienceStore,
  loadSadeExperienceStore,
  saveSadeExperienceStore,
  recordSadeMoveSignal,
  recommendSadeMoveFromExperience,
  getSadeExperienceSummary
} from "../strategy/sade-experience-store.js";
export {
  SADE_BRAIN_ENDPOINT,
  SADE_BRAIN_MODEL,
  VALID_BRAIN_MOVE_TYPES,
  VALID_BRAIN_REGISTERS,
  VALID_TOPIC_BUCKETS,
  TOPIC_BUCKET_LABELS_TR,
  inferTopicBucket,
  validateSadeBrainSignal,
  scoreMoveWithBrain,
  getSadeBrainMaturity
} from "../strategy/sade-brain-model.js";

export { createSprint07KnowledgeController } from "./sprint07-ui-controller.js";

export { analyzeLocalCustomAnswer } from "../strategy/custom-answer-analysis.js";

export {
  ARENA_DUEL_LEARNING_ENDPOINT,
  ARENA_DUEL_LEARNING_SCHEMA_VERSION,
  ARENA_DUEL_FEEDBACK_SCHEMA_VERSION,
  ARENA_DUEL_TEXT_CONSENT_VERSION,
  ARENA_DUEL_FEEDBACK_REASON_MAX_LENGTH,
  ARENA_DUEL_TOKEN_HEADER,
  EXPLAINABLE_FEEDBACK_TYPES,
  CONSENT_SCOPES,
  ARENA_DUEL_TEXT_LIMITS,
  sanitizeFeedbackReason,
  buildArenaDuelLearningEvent,
  validateArenaDuelLearningUpload,
  validateArenaDuelFeedbackPatch
} from "../strategy/arena-duel-learning-events.js";
export {
  REFLECTIVE_REVIEW_ENDPOINT,
  REFLECTIVE_REVIEW_ENGINE_VERSION,
  REFLECTIVE_REVIEW_SCHEMA_VERSION,
  REFLECTIVE_VERDICTS,
  REFLECTIVE_UNCERTAINTY_LEVELS,
  REFLECTIVE_VERDICT_LABELS_TR,
  REFLECTIVE_UNCERTAINTY_LABELS_TR,
  analyzeReflectiveFeedback,
  extractReflectiveSignals,
  validateReflectiveReviewResult,
  verifyEvidenceQuotes
} from "../strategy/reflective-feedback-review.js";

export {
  CORRECTIVE_DIALOGUE_SCHEMA_VERSION,
  CORRECTIVE_DIALOGUE_ENGINE_VERSION,
  CORRECTIVE_DIALOGUE_ENDPOINT,
  CORRECTIVE_OUTCOME_MODES,
  CORRECTIVE_SOURCE_MODES,
  isCorrectiveDialogueEligible,
  generateCorrectiveDialogueCandidate,
  validateCorrectiveDialogueResult
} from "../strategy/corrective-dialogue.js";

export {
  SESSION_CHECKPOINT_SCHEMA_VERSION,
  SESSION_CHECKPOINT_SESSION_KEY,
  SESSION_CHECKPOINT_PERSISTENT_KEY,
  evaluateNavigationGuard,
  buildSessionCheckpoint,
  validateSessionCheckpoint,
  saveSessionCheckpoint,
  loadSessionCheckpoint,
  clearSessionCheckpoint,
  describeCheckpointSummaryTr
} from "../experience/session-safety.js";

export {
  USER_CONTRIBUTION_ENDPOINT,
  USER_CONTRIBUTION_SCHEMA_VERSION,
  USER_CONTRIBUTION_ENGINE_VERSION,
  USER_CONTRIBUTION_CONSENT_SCOPE,
  USER_CONTRIBUTION_CONSENT_VERSION,
  CONTRIBUTION_TYPES,
  CONTRIBUTION_STATUSES,
  scanContributionPii,
  scanIndirectPersonalDetailsTr,
  detectContributionInjection,
  evaluateContributionSignalQuality,
  classifyContributionType,
  buildUserContributionCandidate,
  transitionContributionStatus
} from "../strategy/user-contribution-intelligence.js";

export {
  clamp,
  prefersReducedMotion,
  getSessionStorageSafe,
  getLocalStorageSafe,
  showToast,
  refreshIcons,
  fallbackCopy,
  buildRadarSvgMarkup,
  renderPhilosopherBustPreloader,
  renderMatchedPhilosopherChips
} from "../ui/dom-helpers.js";

export {
  THEME_STORAGE_KEY,
  readSavedDarkTheme,
  syncThemeIcon,
  applyDarkThemeToDom,
  bindStickyHeaderScroll,
  bindMobileNavMenu
} from "../ui/theme-nav.js";

export {
  collectUnsavedDraftText,
  bindNavGuardModalButtons
} from "../ui/session-safety-ui.js";

export {
  isModalOpen,
  openModalElement,
  closeModalElement,
  createAsyncModalGuard
} from "../ui/modal-helpers.js";

export {
  buildHistoryModalMarkup,
  renderHistoryModalView
} from "../ui/history-view.js";

export {
  buildLocalPhilosopherInsight,
  buildPhilosopherNotFoundMarkup,
  buildPhilosopherLoadingMarkup,
  buildPhilosopherInsightMarkup,
  buildPhilosopherAffinityMarkup
} from "../ui/philosopher-modal.js";

export {
  buildReasoningDrawerMarkup,
  bindReasoningDrawerActions
} from "../ui/reasoning-drawer.js";

export {
  buildWelcomeViewMarkup
} from "../ui/welcome-view.js";

export {
  buildFollowUpFeedbackMarkup,
  buildDialogueReasoningProfileMarkup
} from "../ui/dialogue-profile.js";

export {
  formatGuidedPreferenceMemoryStatus,
  buildGuidedPreferenceMemoryMarkup,
  updateGuidedPreferenceMemoryDom,
  bindGuidedPreferenceMemoryControls,
  buildGuidedFollowUpControlsMarkup,
  applyGuidedFollowUpPreferenceSelection
} from "../ui/guided-dialogue-controls.js";

export {
  buildDialogueStepperMarkup,
  buildDialogueLoadingMarkup,
  buildDialogueReflectionMarkup,
  buildOmegaDraftReviewMarkup,
  buildDialogueViewMarkup
} from "../ui/dialogue-view.js";

export {
  buildAuditableRelations,
  buildRelationsInspectorMarkup,
  buildArgumentMapMarkup,
  buildTranscriptListMarkup
} from "../ui/result-argument-map.js";

export {
  buildPortraitHeroMarkup,
  buildArenaQuickEntryMarkup,
  buildAdaptiveDeepeningCardMarkup,
  buildClaimWithVoiceMarkup,
  buildMaieuticSynthesisMarkup,
  buildPrinciplesAndTensionsMarkup,
  buildFinalQuestionMarkup
} from "../ui/result-portrait.js";

export {
  buildPhilosophicalAffinitiesMarkup,
  buildExplorationQuestionsMarkup,
  buildJourneyLineageMarkup,
  buildDevPortraitInspectorMarkup,
  buildHonestSpectrumBarsMarkup,
  buildAxiomPillsMarkup,
  buildElenchusNoteMarkup,
  buildDetailedAnalysisMarkup,
  buildResultActionsMarkup
} from "../ui/result-sections.js";

export {
  buildUserContributionControlsMarkup
} from "../ui/user-contribution-view.js";

export {
  buildReflectiveReviewMarkup
} from "../ui/reflective-review-view.js";

export {
  buildCorrectiveDialogueMarkup
} from "../ui/corrective-dialogue-view.js";

export {
  buildArenaRoundFeedbackMarkup
} from "../ui/arena-feedback-view.js";

export {
  buildArenaCritiqueCardsMarkup,
  buildArenaDuelConsentPanelMarkup,
  buildArenaDuelPanelMarkup,
  buildPhilosopherArenaSectionMarkup,
  bindArenaSectionEvents
} from "../ui/arena-duel-view.js";

export {
  getArenaDuelKey,
  buildLocalArenaCritiquesForState,
  createArenaDuelController
} from "../controllers/arena-duel-controller.js";

export {
  createArenaLearningController
} from "../controllers/arena-learning-controller.js";

export {
  buildScientificStatusBadgeMarkup,
  buildScientificCaseDetailMarkup,
  buildScientificLabMarkup,
  renderScientificLabIntoDom
} from "../ui/scientific-lab-view.js";

export {
  createDefaultConceptLabState,
  WALKTHROUGH_STEPS_TR,
  LAB_TOOLTIPS_TR,
  MF_USAGE_TR,
  renderAccessibleTooltip,
  buildMembershipSvg,
  parsePiecewisePoints,
  buildConceptLabTabsMarkup,
  buildConceptLabMfInputsMarkup,
  buildConceptLabGlossaryMarkup
} from "../ui/concept-lab-components.js";

export {
  buildConceptLabBodyMarkup,
  bindConceptLabEvents
} from "../ui/concept-lab-view.js";

export {
  createConceptLabController
} from "../controllers/concept-lab-controller.js";

export {
  createTurnstileController
} from "../controllers/turnstile-controller.js";

export {
  createDialogueRequestController
} from "../controllers/dialogue-request-controller.js";

export {
  createDialogueFlowController
} from "../controllers/dialogue-flow-controller.js";

export {
  buildSessionRecoveryBannerMarkup,
  populateNavGuardModalContent
} from "../ui/session-recovery-view.js";

export {
  createSessionRecoveryController
} from "../controllers/session-recovery-controller.js";

export {
  createNavigationGuardController
} from "../controllers/navigation-guard-controller.js";

export {
  createBrowserBootstrap
} from "./browser-bootstrap.js";

// Phase 5B — Static Data Catalogs (product layer)
export {
  AXES,
  TAXONOMY_META,
  MODE_ICONS,
  GREEK_LETTERS,
  STAGE_NAMES
} from "../data/dialogue-taxonomy.js";

export {
  PHILOSOPHICAL_CORPUS
} from "../data/philosophical-corpus.js";

export {
  AXIOM_LABELS,
  CONTRADICTION_RULES
} from "../data/axiom-rules.js";

export {
  OPENING_DILEMMAS,
  STAGE3_EXPERIMENTS,
  DEVILS_ADVOCATE,
  STAGE5_SYNTHESIS
} from "../data/dialogue-scenarios.js";

export {
  ARCHETYPES
} from "../data/archetypes.js";

export {
  PHILOSOPHERS_POOL
} from "../data/philosophers.js";

// Phase 5B — Pure Domain Helpers (product layer)
export {
  detectLocalFallacy
} from "../experience/local-fallacy-detector.js";

export {
  matchClosestPhilosophers,
  computeArchetype
} from "../experience/philosopher-matching.js";

export {
  detectTensions,
  computeChoiceEffects,
  computeConsistencyReport
} from "../experience/dialogue-scoring.js";
