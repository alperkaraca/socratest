export {
  buildPortraitEvidence,
  buildAxisCoverage,
  extractPhilosophicalConcepts,
  classifyAuthorshipCategory
} from "./portrait-evidence.js";

export {
  validatePortraitOutput,
  hasSemanticSupport
} from "./experience-validation.js";

export {
  buildMaieuticSynthesis
} from "./maieutic-synthesis.js";

export {
  PHILOSOPHER_PERSONA_CATALOG_VERSION,
  CURATED_PHILOSOPHERS,
  analyzePhilosophicalAffinities,
  assessPhilosopherStance,
  selectDynamicArenaPanel,
  resolvePhilosopherById
} from "./philosophical-affinities.js";

export {
  buildExplorationQuestions
} from "./exploration-engine.js";

export {
  buildSocratesFinalQuestion
} from "./final-question-engine.js";

export {
  prepareDialogueContinuation,
  buildLocalJourneyLineage,
  buildEvolutionReadinessRecord
} from "./dialogue-continuity.js";

export {
  generatePhilosophicalPortrait,
  applyBoundedHybridRealization,
  applyUserCorrectionToPortrait,
  buildRestrictedDeterministicPortrait,
  enforcePortraitValidation
} from "./portrait-engine.js";

export {
  PLAIN_FINDING_QUESTIONS_TR,
  translateInternalFindingToPlainTurkish,
  formatPortraitPlainText
} from "./experience-formatting.js";

export {
  ARENA_DUEL_MAX_ROUNDS,
  ARENA_DUEL_REFEREE_VERSION,
  USER_MOVE_TYPES,
  SADE_MOVE_TYPES,
  createArenaDuelSession,
  evaluateUserDuelMove,
  buildLocalDuelReply,
  computeArenaDuelVerdict,
  appendArenaDuelRound
} from "./arena-duel.js";
