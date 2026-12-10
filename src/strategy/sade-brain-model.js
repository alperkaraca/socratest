/**
 * Socratest Sprint 15–17 — SADE Versioned Local Brain Model
 * SADE Versiyonlu Yerel Beyin Modeli — D1 deneyim havuzundan eğitilip Git reposunda
 * kalıcı olarak korunan ağırlık, konu bağlamı, ton ve hamle öncelikleri.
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

export const VALID_TOPIC_BUCKETS = Object.freeze([
  "ethics",
  "freedom",
  "justice",
  "ai_will",
  "epistemology",
  "meaning",
  "general"
]);

export const TOPIC_BUCKET_LABELS_TR = Object.freeze({
  ethics: "Etik ve Ahlak",
  freedom: "Özgürlük ve İfade",
  justice: "Adalet ve Toplum",
  ai_will: "Yapay Zekâ ve İrade",
  epistemology: "Bilgi ve Hakikat",
  meaning: "Anlam ve Varoluş",
  general: "Genel Felsefe"
});

const TOPIC_BUCKET_PATTERNS = Object.freeze([
  {
    bucket: "ai_will",
    re: /(?:yapay\s*zek[aâ]|algoritma|otonom|bilin[çc]|zihin|özgür\s*irade|determiniz|belirlenim|makine|robot|simülasyon|sim[uü]lasyon|dijital)/giu
  },
  {
    bucket: "freedom",
    re: /(?:özgürlük|ifade\s*özgürlüğü|sansür|yasak|mahremiyet|özerklik|otonomi|birey|müdahale|sınırlandır|konuşma\s*hakkı)/giu
  },
  {
    bucket: "justice",
    re: /(?:adalet|adil|eşitlik|hukuk|devlet|toplum|yasa|ceza|hakkaniyet|meşruiyet|otorite|demokrasi|vergi|mülkiyet|sosyal|emek|notland[ıi]r|grup\s+çalışma|ekip\s+çalışma|ödül|katkı|liyakat|paylaş[ıi]m)/giu
  },
  {
    bucket: "epistemology",
    re: /(?:bilgi|hakikat|gerçeklik|doğruluk|kanıt|deneyim|gözlem|bilim|şüphe|inanç|nesnel|öznel|göreceli|kesinlik|epistem)/giu
  },
  {
    bucket: "meaning",
    re: /(?:anlam|varoluş|ölüm|ölümsüzlük|mutluluk|iyi\s*yaşam|amaç|zaman|sanat|güzellik|estetik|kimlik|benlik|kendilik)/giu
  },
  {
    bucket: "ethics",
    re: /(?:etik|ahlak|vicdan|ödev|fayda|zarar|yalan|dürüstlük|sorumluluk|erdem|kötülük|iyilik|fedak[aâ]rlık|suç|merhamet)/giu
  }
]);

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Deterministically maps a dialogue's topic, domain, and concepts into a fixed
 * privacy-safe philosophical bucket (ZERO raw user text is ever persisted).
 */
export function inferTopicBucket({
  topic = "",
  domain = "",
  answerText = "",
  anchorTerms = []
} = {}) {
  const titleText = `${String(topic || "")} ${String(domain || "")}`.normalize("NFC").toLocaleLowerCase("tr-TR");
  const bodyText = `${Array.isArray(anchorTerms) ? anchorTerms.join(" ") : ""} ${String(answerText || "")}`.normalize("NFC").toLocaleLowerCase("tr-TR");

  let bestBucket = "general";
  let bestScore = 0;

  for (const { bucket, re } of TOPIC_BUCKET_PATTERNS) {
    const titleMatches = (titleText.match(re) || []).length;
    const bodyMatches = (bodyText.match(re) || []).length;
    const score = titleMatches * 2 + bodyMatches;
    if (score > bestScore) {
      bestScore = score;
      bestBucket = bucket;
    }
  }

  return bestScore > 0 ? bestBucket : "general";
}

/**
 * Immutable canonical baseline priors for reproducible training from full D1 exports.
 */
export const BASE_SADE_BRAIN_MODEL = Object.freeze({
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
  moveWeightsByTopic: Object.freeze({}),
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
  moveWeightsByTopic: Object.freeze({}),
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
    "feedback",
    "topicBucket",
    "clearFeedback"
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

  const topicBucket = raw.topicBucket == null ? "general" : raw.topicBucket;
  if (!VALID_TOPIC_BUCKETS.includes(topicBucket)) return null;

  const clearFeedback = raw.clearFeedback === true;
  if (raw.clearFeedback !== undefined && typeof raw.clearFeedback !== "boolean") return null;

  return {
    signalId,
    moveType: raw.moveType,
    toneRegister: raw.toneRegister,
    sourceMode: raw.sourceMode,
    guidedPreference,
    feedback: clearFeedback ? null : feedback,
    clearFeedback,
    topicBucket
  };
}

/**
 * Blends the global versioned SADE brain weights (including contextual topic weights
 * when trained) with the user's local experience counters.
 */
export function scoreMoveWithBrain(moveType, localStore = null, model = SADE_BRAIN_MODEL, topicBucket = null) {
  const cleanBucket = VALID_TOPIC_BUCKETS.includes(topicBucket) ? topicBucket : null;
  const globalWeight = typeof model?.moveWeights?.[moveType] === "number"
    ? model.moveWeights[moveType]
    : 0.5;
  const contextualWeight = (cleanBucket && typeof model?.moveWeightsByTopic?.[cleanBucket]?.[moveType] === "number")
    ? model.moveWeightsByTopic[cleanBucket][moveType]
    : null;
  const baseWeight = contextualWeight !== null ? contextualWeight : globalWeight;

  const localTopicEntry = cleanBucket ? localStore?.topicMoveStats?.[cleanBucket]?.[moveType] : null;
  const localGlobalEntry = localStore?.moveStats?.[moveType];
  const localEntry = (localTopicEntry && localTopicEntry.shown >= 2) ? localTopicEntry : localGlobalEntry;

  if (!localEntry || !localEntry.shown) {
    return Number(baseWeight.toFixed(4));
  }
  const localScore = (localEntry.helpful + 1) / (localEntry.helpful + localEntry.notHelpful + 2);
  const localConfidence = Math.min(0.45, localEntry.shown / (localEntry.shown + 6));
  const blended = (1 - localConfidence) * baseWeight + localConfidence * localScore;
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
    topMove: globalStats?.topMove || null,
    topTopic: globalStats?.topTopic || null,
    contextualTopicCount: Object.keys(model?.moveWeightsByTopic || {}).length
  };
}
