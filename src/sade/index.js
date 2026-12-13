/**
 * SADE — Independent Neuro-Symbolic Reasoning Engine Public API (Phase 5C–5E)
 *
 * Project: SocraTest / SADE
 * Creator & Lead Developer: Alper Karaca (https://github.com/alperkaraca)
 * Repository: https://github.com/alperkaraca/socratest
 *
 * Thin, dependency-pure public facade for standalone Node.js, browser, or service
 * consumption with zero coupling to SocraTest UI, controllers, Workers, D1,
 * memory/knowledge layers, or Gemini API keys.
 *
 * Core Invariants:
 *   1. Draft generation NEVER constitutes user confirmation.
 *   2. Only explicitly accepted (`user_confirmed`) propositions enter formal inference.
 *   3. Multi-session proof, fuzzy, and strategy trace sequences are isolated per
 *      calculation / session and never leak across independent sessions.
 *   4. Fuzzy membership degrees never auto-promote to classical crisp truths.
 *   5. Proof / fuzzy / strategy replay verification provides deterministic integrity
 *      and tamper detection, not standalone proof of external empirical truth.
 */

export const SADE_PUBLIC_API_VERSION = "0.1.0-rc.1";

// ── Session & Canonical Model (Stable) ──────────────────────────────────────
export {
  createSession,
  MAX_ACCEPTED,
  AST_AFFECTING_SEMANTIC_FIELDS
} from "../core/session.js";

export {
  SCHEMA_VERSION,
  SEMANTIC_SCHEMA_VERSION,
  MODALITIES,
  KINDS,
  RELATIONS,
  EPISTEMIC_STATUSES,
  FORMALIZATION_STATUSES,
  validateDraft
} from "../core/model.js";

// ── Local Semantic Draft Boundary (Stable, candidate-only) ──────────────────
export {
  splitIntoClaims,
  buildPropositionDraft,
  buildClaimDrafts
} from "../semantic/local-drafts.js";

export {
  validateAndGroundSemanticOutput
} from "../semantic/validation-pipeline.js";

// ── Formal Multi-Logic Reasoning & TMS (Stable) ─────────────────────────────
export {
  AST,
  validateAst,
  formatAst,
  OPERATOR_SUPPORT_MATRIX
} from "../reasoning/ast.js";

export {
  COMPUTATIONAL_LIMITS
} from "../reasoning/limits.js";

export {
  runReasoningRouter,
  evaluateQuery,
  listReasoningModules,
  registerReasoningModule,
  createReasoningRegistry,
  classifyProblemType
} from "../reasoning/router.js";

export {
  verifyProofTrace,
  createProofSequence,
  explainProofTr
} from "../reasoning/proof.js";

export {
  buildTmsState
} from "../reasoning/tms.js";

// ── Fuzzy Reasoning (Experimental / Domain-Bounded) ─────────────────────────
export {
  FUZZY_SCHEMA_VERSION,
  FUZZY_LIMITS,
  FUZZY_PROVENANCE_TYPES,
  FUZZY_REPLAY_CAVEAT_TR,
  createFuzzyWorkspace,
  evaluateMembership,
  runFuzzyInference,
  verifyFuzzyTraceReplay
} from "../reasoning/fuzzy/index.js";

export {
  createFuzzyTraceSequence
} from "../reasoning/fuzzy/trace.js";

// ── Argumentation & Socratic Strategy (Experimental / Domain-Bounded) ───────
export {
  ARGUMENTATION_SCHEMA_VERSION,
  analyzeArgumentation
} from "../argumentation/index.js";

export {
  STRATEGY_SCHEMA_VERSION,
  STRATEGY_POLICY_VERSION,
  createDialogueStrategyState,
  selectSocraticStrategy,
  verifyStrategyTraceReplay
} from "../strategy/index.js";

export {
  createStrategyTraceSequence
} from "../strategy/trace.js";
