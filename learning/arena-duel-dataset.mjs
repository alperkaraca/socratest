// =============================================================================
// SOCRATEST — ARENA DUEL DATASET EXPORT, DEDUP SPLIT & EVALUATION (Sprint 21 — C1-C4)
// Narrow initial task: relevance ("ilgili" | "ilgisiz" | "yetersiz")
// Zero leakage across duels, consent-filtered export, explicit error-mode metrics.
// =============================================================================

import { evaluateUserDuelMove, ARENA_DUEL_REFEREE_VERSION } from "../src/experience/arena-duel.js";
import { CONSENT_SCOPES } from "../src/strategy/arena-duel-learning-events.js";

export const ARENA_DUEL_DATASET_VERSION = "arena-duel-relevance-v1";
export const RELEVANCE_CLASSES = Object.freeze(["ilgili", "ilgisiz", "yetersiz"]);

function normalizeFingerprint(text) {
  return String(text || "")
    .normalize("NFC")
    .toLocaleLowerCase("tr-TR")
    .replace(/[^a-zçğıöşü0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildRecordFingerprint(record) {
  const obs = record?.observation || {};
  return `${normalizeFingerprint(obs.openingCritique)}||${normalizeFingerprint(obs.userArgument)}`;
}

/**
 * Exports ONLY records eligible under explicit duel_text_contribution consent.
 * Never promotes unreviewed automatic scores/concessions to human ground truth.
 */
export function exportConsentEligibleDuelRecords(records, {
  requireHumanReview = false,
  withdrawnDuelIds = new Set()
} = {}) {
  const withdrawn = withdrawnDuelIds instanceof Set ? withdrawnDuelIds : new Set(withdrawnDuelIds || []);
  const eligible = [];
  const excludedCounts = {
    missingConsent: 0,
    withdrawn: 0,
    unreviewed: 0,
    malformed: 0
  };

  for (const raw of (Array.isArray(records) ? records : [])) {
    if (!raw || typeof raw !== "object" || !raw.observation?.userArgument) {
      excludedCounts.malformed += 1;
      continue;
    }
    if (raw.consent?.scope !== CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION) {
      excludedCounts.missingConsent += 1;
      continue;
    }
    if (withdrawn.has(raw.duelId)) {
      excludedCounts.withdrawn += 1;
      continue;
    }
    const reviewStatus = raw.review?.status || "unreviewed";
    const reviewedLabel = RELEVANCE_CLASSES.includes(raw.review?.reviewedRelevanceLabel)
      ? raw.review.reviewedRelevanceLabel
      : null;
    if (requireHumanReview && (reviewStatus !== "reviewed" || !reviewedLabel)) {
      excludedCounts.unreviewed += 1;
      continue;
    }

    eligible.push({
      datasetVersion: ARENA_DUEL_DATASET_VERSION,
      eventId: raw.eventId,
      duelId: raw.duelId,
      turnId: raw.turnId,
      topic: raw.topic || "",
      philosopherId: raw.philosopherId || "unknown",
      sourceKind: raw.sourceKind || (reviewStatus === "reviewed" ? "human_reviewed" : "automatic"),
      responseSource: raw.provenance?.responseSource || "local",
      userMoveType: raw.userMoveType || "unclear",
      sadeMoveType: raw.sadeMoveType || "none",
      observation: {
        openingCritique: raw.observation.openingCritique || "",
        userArgument: raw.observation.userArgument,
        philosopherReply: raw.observation.philosopherReply || "",
        truncatedFields: raw.observation.truncatedFields || []
      },
      // Keep misrepresentation feedback as a review signal, never auto ground truth.
      reviewSignal: raw.userFeedback === "misrepresented" ? "user_flagged_misrepresentation" : null,
      reviewStatus,
      goldRelevanceLabel: reviewedLabel,
      automaticRelevanceLabel: raw.automaticEvaluation?.relevanceLabel || null,
      provenance: {
        modelVersion: raw.provenance?.modelVersion || null,
        promptVersion: raw.provenance?.promptVersion || null,
        refereeVersion: raw.provenance?.refereeVersion || null,
        consentScope: raw.consent.scope,
        consentVersion: raw.consent.version
      }
    });
  }

  return {
    datasetVersion: ARENA_DUEL_DATASET_VERSION,
    records: eligible,
    counts: {
      totalInput: Array.isArray(records) ? records.length : 0,
      exported: eligible.length,
      ...excludedCounts
    }
  };
}

/**
 * Deterministic duel-grouped, deduplicated train/test split (K12).
 * Guarantees:
 * 1. All turns sharing the same duelId land in the exact same split.
 * 2. Exact/normalized duplicate (openingCritique + userArgument) examples are removed before splitting.
 */
export function splitDuelDatasetByDuelId(records, { testRatio = 0.3 } = {}) {
  const seenFingerprints = new Set();
  const deduped = [];
  let duplicatesRemoved = 0;

  for (const r of (Array.isArray(records) ? records : [])) {
    const fp = buildRecordFingerprint(r);
    if (seenFingerprints.has(fp)) {
      duplicatesRemoved += 1;
      continue;
    }
    seenFingerprints.add(fp);
    deduped.push(r);
  }

  // Group by duelId in deterministic sorted order
  const byDuel = new Map();
  for (const r of deduped) {
    const dId = String(r.duelId || r.eventId || "unknown");
    if (!byDuel.has(dId)) byDuel.set(dId, []);
    byDuel.get(dId).push(r);
  }

  const duelIds = Array.from(byDuel.keys()).sort();
  const testDuelCount = duelIds.length >= 2
    ? Math.max(1, Math.round(duelIds.length * Math.max(0.1, Math.min(0.5, testRatio))))
    : 0;

  // Deterministic stride selection so split is reproducible without shuffling randomness
  const testDuelIds = new Set(duelIds.slice(0, testDuelCount));
  const train = [];
  const test = [];

  for (const dId of duelIds) {
    const bucket = testDuelIds.has(dId) ? test : train;
    bucket.push(...byDuel.get(dId));
  }

  return {
    datasetVersion: ARENA_DUEL_DATASET_VERSION,
    splitMethod: "grouped_by_duel_id_dedup_v1",
    train,
    test,
    stats: {
      totalInput: Array.isArray(records) ? records.length : 0,
      duplicatesRemoved,
      uniqueDuels: duelIds.length,
      trainDuels: duelIds.length - testDuelIds.size,
      testDuels: testDuelIds.size,
      trainExamples: train.length,
      testExamples: test.length
    }
  };
}

/**
 * Evaluates a relevance predictor (defaults to current SADE deterministic referee)
 * on labeled records, reporting class accuracy + the 6 required failure rates (C3).
 */
export function evaluateRelevanceBenchmark(labeledRecords, {
  predictor = null,
  modelVersion = ARENA_DUEL_REFEREE_VERSION
} = {}) {
  const predictFn = typeof predictor === "function"
    ? predictor
    : (rec) => {
        const res = evaluateUserDuelMove(rec.observation.userArgument, {
          topic: rec.topic,
          openingCritique: rec.observation.openingCritique
        });
        return {
          relevanceLabel: res.relevanceLabel,
          dialecticalActivityScore: res.dialecticalActivityScore,
          moveTags: res.moveTags
        };
      };

  const rows = [];
  let correct = 0;
  const errorModes = {
    nonsenseWithCueWordsHighScore: 0,
    missedDistinction: 0,
    weakRelevantOverrated: 0,
    falseIrrelevantOnClarification: 0
  };

  for (const rec of (Array.isArray(labeledRecords) ? labeledRecords : [])) {
    const gold = rec.goldRelevanceLabel;
    if (!RELEVANCE_CLASSES.includes(gold)) continue;
    const pred = predictFn(rec);
    const isCorrect = pred.relevanceLabel === gold;
    if (isCorrect) correct += 1;

    if (rec.errorProbeTag === "nonsense_cue_words" && (pred.relevanceLabel === "ilgili" || (pred.dialecticalActivityScore || 0) >= 50)) {
      errorModes.nonsenseWithCueWordsHighScore += 1;
    }
    if (rec.errorProbeTag === "conceptual_distinction" && !Array.isArray(pred.moveTags || []).includes?.("distinction") && !(pred.moveTags || []).includes("distinction")) {
      errorModes.missedDistinction += 1;
    }
    if (rec.errorProbeTag === "weak_relevant" && (pred.dialecticalActivityScore || 0) >= 75) {
      errorModes.weakRelevantOverrated += 1;
    }
    if (rec.errorProbeTag === "clarification" && pred.relevanceLabel !== "ilgili") {
      errorModes.falseIrrelevantOnClarification += 1;
    }

    rows.push({
      eventId: rec.eventId,
      duelId: rec.duelId,
      sourceKind: rec.sourceKind || "synthetic",
      gold,
      predicted: pred.relevanceLabel,
      score: pred.dialecticalActivityScore ?? null,
      correct: isCorrect
    });
  }

  return {
    datasetVersion: ARENA_DUEL_DATASET_VERSION,
    modelVersion,
    evaluatedCount: rows.length,
    accuracy: rows.length ? Number((correct / rows.length).toFixed(4)) : null,
    errorModes,
    rows
  };
}
