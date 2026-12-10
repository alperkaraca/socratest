/**
 * Socratest Sprint 15 — SADE Versioned Local Brain Model
 * SADE Versiyonlu Yerel Beyin Modeli — D1 deneyim havuzundan eğitilip Git reposunda
 * kalıcı olarak korunan ağırlık, ton ve hamle öncelikleri.
 *
 * Architectural invariant / Mimari değişmez:
 * - Pure, deterministic, browser/Node agnostic (ZERO browser storage or UI coupling).
 * - Stores ONLY numeric priors/weights and fixed enum labels (ZERO user text).
 */

export const SADE_BRAIN_ENDPOINT = "/api/sade-brain";

export const VALID_BRAIN_MOVE_TYPES = Object.freeze([
  "consequence_tradeoff",
  "evidence_test",
  "principle_conflict",
  "mixed_priority",
  "assumption_probe",
  "clarify_basis",
  "boundary_confrontation"
]);

export const VALID_BRAIN_REGISTERS = Object.freeze([
  "everyday",
  "balanced",
  "philosophical"
]);

export const VALID_BRAIN_SOURCE_MODES = Object.freeze(["gemini", "local"]);
export const VALID_BRAIN_PREFERENCES = Object.freeze(["example", "simple", "deep"]);
export const VALID_BRAIN_FEEDBACK = Object.freeze(["helpful", "not_helpful"]);

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Versioned SADE brain snapshot (updated via `npm run brain:train -- --write`).
 */
export const SADE_BRAIN_MODEL = Object.freeze({
  modelVersion: "sade-brain-v1.0.0",
  trainedAt: "2026-12-10T00:00:00Z",
  trainedSignals: 0,
  moveWeights: Object.freeze({
    consequence_tradeoff: 0.56,
    evidence_test: 0.58,
    principle_conflict: 0.57,
    mixed_priority: 0.55,
    assumption_probe: 0.62,
    clarify_basis: 0.48,
    boundary_confrontation: 0.64
  }),
  registerPriors: Object.freeze({
    everyday: 0.35,
    balanced: 0.45,
    philosophical: 0.20
  }),
  preferencePriors: Object.freeze({
    example: 0.34,
    simple: 0.33,
    deep: 0.33
  })
});

/**
 * Strictly validates an outbound/inbound text-free SADE brain signal payload.
 * Rejects any unknown keys, raw text, or invalid enum values.
 */
export function validateSadeBrainSignal(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const allowedKeys = new Set([
    "signalId",
    "moveType",
    "toneRegister",
    "sourceMode",
    "guidedPreference",
    "feedback"
  ]);
  for (const key of Object.keys(raw)) {
    if (!allowedKeys.has(key)) return null;
  }

  const signalId = typeof raw.signalId === "string" ? raw.signalId.trim().toLowerCase() : "";
  if (!UUID_V4_RE.test(signalId)) return null;
  if (!VALID_BRAIN_MOVE_TYPES.includes(raw.moveType)) return null;
  if (!VALID_BRAIN_REGISTERS.includes(raw.toneRegister)) return null;
  if (!VALID_BRAIN_SOURCE_MODES.includes(raw.sourceMode)) return null;

  const guidedPreference = raw.guidedPreference == null ? null : raw.guidedPreference;
  if (guidedPreference !== null && !VALID_BRAIN_PREFERENCES.includes(guidedPreference)) return null;

  const feedback = raw.feedback == null ? null : raw.feedback;
  if (feedback !== null && !VALID_BRAIN_FEEDBACK.includes(feedback)) return null;

  return {
    signalId,
    moveType: raw.moveType,
    toneRegister: raw.toneRegister,
    sourceMode: raw.sourceMode,
    guidedPreference,
    feedback
  };
}

/**
 * Blends the global versioned SADE brain weights with the user's local experience counters.
 */
export function scoreMoveWithBrain(moveType, localStore = null, model = SADE_BRAIN_MODEL) {
  const globalWeight = typeof model?.moveWeights?.[moveType] === "number"
    ? model.moveWeights[moveType]
    : 0.5;
  const localEntry = localStore?.moveStats?.[moveType];
  if (!localEntry || !localEntry.shown) {
    return Number(globalWeight.toFixed(4));
  }
  const localScore = (localEntry.helpful + 1) / (localEntry.helpful + localEntry.notHelpful + 2);
  const localConfidence = Math.min(0.45, localEntry.shown / (localEntry.shown + 6));
  const blended = (1 - localConfidence) * globalWeight + localConfidence * localScore;
  return Number(blended.toFixed(4));
}

/**
 * Computes SADE's human-readable maturity stage from combined global + local signals.
 */
export function getSadeBrainMaturity(localStore = null, globalStats = null, model = SADE_BRAIN_MODEL) {
  const localCount = Number(localStore?.totalInteractions) || 0;
  const globalCount = Number(globalStats?.totalSignals) || 0;
  const trainedSignals = Number(model?.trainedSignals) || 0;
  const combinedExperience = Math.max(globalCount, trainedSignals) + localCount;

  let stageKey = "seed";
  let stageLabelTr = "Tohum (İlk Deneyimler)";
  if (combinedExperience >= 500) {
    stageKey = "dialectician";
    stageLabelTr = "Usta Diyalektikçi";
  } else if (combinedExperience >= 100) {
    stageKey = "inquirer";
    stageLabelTr = "Deneyimli Sorgulayıcı";
  } else if (combinedExperience >= 15) {
    stageKey = "apprentice";
    stageLabelTr = "Gelişen Çırak";
  }

  return {
    modelVersion: model?.modelVersion || SADE_BRAIN_MODEL.modelVersion,
    trainedSignals,
    globalSignals: globalCount,
    localInteractions: localCount,
    combinedExperience,
    stageKey,
    stageLabelTr,
    topMove: globalStats?.topMove || null
  };
}
