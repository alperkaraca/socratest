// =============================================================================
// SOCRATEST — ARENA DUEL DATASET EXPORT, DEDUP SPLIT & EVALUATION (Sprint 21 → 21.3)
// Narrow initial task: relevance ("ilgili" | "ilgisiz" | "yetersiz")
// Zero leakage across duels, D1 event_json unwrapping, strict consent-version
// & revocation filtering, preserved priorTurns + errorProbeTag.
// =============================================================================

import { evaluateUserDuelMove, ARENA_DUEL_REFEREE_VERSION } from "../src/experience/arena-duel.js";
import {
  CONSENT_SCOPES,
  ARENA_DUEL_TEXT_CONSENT_VERSION
} from "../src/strategy/arena-duel-learning-events.js";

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
 * Unwraps standard Cloudflare D1 JSON output (including `wrangler d1 execute --json`
 * batch arrays `[{ results: [{ event_json: "..." }] }]`, `{ results: [...] }`, or
 * flat rows containing `event_json`) into normalized Arena Duel event objects.
 */
export function normalizeRawDuelInput(rawInput) {
  let rows = [];
  if (Array.isArray(rawInput)) {
    // Detect wrangler d1 execute --json format: [{ results: [...], success: true }]
    if (rawInput.length > 0 && rawInput.every(item => item && typeof item === "object" && Array.isArray(item.results))) {
      for (const batch of rawInput) {
        rows.push(...batch.results);
      }
    } else {
      rows = rawInput;
    }
  } else if (rawInput && typeof rawInput === "object" && Array.isArray(rawInput.results)) {
    rows = rawInput.results;
  } else if (rawInput && typeof rawInput === "object") {
    rows = [rawInput];
  }

  const normalized = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") {
      normalized.push(row);
      continue;
    }
    if (typeof row.event_json === "string") {
      try {
        const parsed = JSON.parse(row.event_json);
        if (parsed && typeof parsed === "object") {
          const merged = { ...parsed };
          if (row.event_id && !merged.eventId) merged.eventId = row.event_id;
          if (row.duel_id && !merged.duelId) merged.duelId = row.duel_id;
          if (row.consent_scope || row.consent_version != null) {
            merged.consent = {
              ...(merged.consent || {}),
              ...(row.consent_scope ? { scope: row.consent_scope } : {}),
              ...(row.consent_version != null ? { version: Number(row.consent_version) } : {})
            };
          }
          if (row.user_feedback !== undefined) {
            merged.userFeedback = row.user_feedback;
          }
          if (row.review_status && (!merged.review || !merged.review.status)) {
            merged.review = { ...(merged.review || {}), status: row.review_status };
          }
          if (row.error_probe_tag && !merged.errorProbeTag) {
            merged.errorProbeTag = row.error_probe_tag;
          }
          normalized.push(merged);
          continue;
        }
      } catch {
        normalized.push(null);
        continue;
      }
    }
    normalized.push(row);
  }
  return normalized;
}

/**
 * Parses a revocation list from plain arrays, `{ duelIds, eventIds }`, or
 * Cloudflare D1 exports of `arena_duel_revocations`.
 */
export function parseRevocationList(rawRevocations) {
  const duelIds = new Set();
  const eventIds = new Set();

  const addEntry = (entry) => {
    if (!entry) return;
    if (typeof entry === "string") {
      const s = entry.trim();
      if (!s) return;
      if (s.startsWith("duel:")) duelIds.add(s.slice(5));
      else if (s.startsWith("event:")) eventIds.add(s.slice(6));
      else duelIds.add(s);
      return;
    }
    if (typeof entry === "object") {
      if (typeof entry.target_key === "string") {
        addEntry(entry.target_key);
        return;
      }
      if (typeof entry.duel_id === "string") duelIds.add(entry.duel_id.trim());
      if (typeof entry.duelId === "string") duelIds.add(entry.duelId.trim());
      if (typeof entry.event_id === "string") eventIds.add(entry.event_id.trim());
      if (typeof entry.eventId === "string") eventIds.add(entry.eventId.trim());
    }
  };

  if (rawRevocations instanceof Set) {
    for (const v of rawRevocations) addEntry(v);
  } else if (Array.isArray(rawRevocations)) {
    if (rawRevocations.length > 0 && rawRevocations.every(item => item && typeof item === "object" && Array.isArray(item.results))) {
      for (const batch of rawRevocations) {
        for (const r of batch.results) addEntry(r);
      }
    } else {
      for (const item of rawRevocations) addEntry(item);
    }
  } else if (rawRevocations && typeof rawRevocations === "object") {
    if (Array.isArray(rawRevocations.results)) {
      for (const r of rawRevocations.results) addEntry(r);
    }
    if (Array.isArray(rawRevocations.duelIds)) {
      for (const d of rawRevocations.duelIds) addEntry(`duel:${d}`);
    }
    if (Array.isArray(rawRevocations.eventIds)) {
      for (const e of rawRevocations.eventIds) addEntry(`event:${e}`);
    }
  }

  return { duelIds, eventIds };
}

/**
 * Exports ONLY records eligible under explicit duel_text_contribution consent
 * matching the expected consent contract version, excluding revoked records,
 * while preserving priorTurns conversation context and errorProbeTag.
 */
export function exportConsentEligibleDuelRecords(records, {
  requireHumanReview = false,
  withdrawnDuelIds = new Set(),
  withdrawnEventIds = new Set(),
  expectedConsentVersion = ARENA_DUEL_TEXT_CONSENT_VERSION
} = {}) {
  const normalizedRecords = normalizeRawDuelInput(records);
  const withdrawnDuels = withdrawnDuelIds instanceof Set ? withdrawnDuelIds : new Set(withdrawnDuelIds || []);
  const withdrawnEvents = withdrawnEventIds instanceof Set ? withdrawnEventIds : new Set(withdrawnEventIds || []);
  const eligible = [];
  const excludedCounts = {
    missingConsent: 0,
    invalidConsentVersion: 0,
    withdrawn: 0,
    unreviewed: 0,
    malformed: 0
  };

  for (const raw of normalizedRecords) {
    if (!raw || typeof raw !== "object" || !raw.observation?.userArgument) {
      excludedCounts.malformed += 1;
      continue;
    }
    if (raw.consent?.scope !== CONSENT_SCOPES.DUEL_TEXT_CONTRIBUTION) {
      excludedCounts.missingConsent += 1;
      continue;
    }
    if (Number(raw.consent?.version) !== Number(expectedConsentVersion)) {
      excludedCounts.invalidConsentVersion += 1;
      continue;
    }
    if (withdrawnDuels.has(raw.duelId) || withdrawnEvents.has(raw.eventId)) {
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

    const priorTurns = Array.isArray(raw.observation.priorTurns)
      ? raw.observation.priorTurns.map(t => ({
          round: Number(t?.round) || 1,
          userArgument: String(t?.userArgument || ""),
          philosopherReply: String(t?.philosopherReply || "")
        }))
      : [];

    eligible.push({
      datasetVersion: ARENA_DUEL_DATASET_VERSION,
      eventId: raw.eventId,
      duelId: raw.duelId,
      turnId: raw.turnId,
      topic: raw.topic || "",
      philosopherId: raw.philosopherId || "unknown",
      philosopherPersonaVersion: raw.philosopherPersonaVersion || raw.provenance?.personaVersion || null,
      sourceKind: raw.sourceKind || (reviewStatus === "reviewed" ? "human_reviewed" : "automatic"),
      errorProbeTag: raw.errorProbeTag || null,
      responseSource: raw.provenance?.responseSource || "local",
      userMoveType: raw.userMoveType || "unclear",
      sadeMoveType: raw.sadeMoveType || "none",
      observation: {
        openingCritique: raw.observation.openingCritique || "",
        priorTurns,
        userArgument: raw.observation.userArgument,
        philosopherReply: raw.observation.philosopherReply || "",
        truncatedFields: raw.observation.truncatedFields || []
      },
      // Keep misrepresentation feedback & rationale as review candidates, never auto ground truth.
      feedback: raw.feedback ? {
        feedbackId: raw.feedback.feedbackId || null,
        type: raw.feedback.type ?? raw.userFeedback ?? null,
        reason: raw.feedback.reason || null,
        reviewStatus: raw.feedback.reviewStatus || "unreviewed",
        isHumanReviewed: false
      } : null,
      reviewSignal: raw.userFeedback === "misrepresented" ? "user_flagged_misrepresentation" : null,
      reviewStatus,
      goldRelevanceLabel: reviewedLabel,
      automaticRelevanceLabel: raw.automaticEvaluation?.relevanceLabel || null,
      provenance: {
        modelVersion: raw.provenance?.modelVersion || null,
        promptVersion: raw.provenance?.promptVersion || null,
        refereeVersion: raw.provenance?.refereeVersion || null,
        consentScope: raw.consent.scope,
        consentVersion: Number(raw.consent.version)
      }
    });
  }

  return {
    datasetVersion: ARENA_DUEL_DATASET_VERSION,
    records: eligible,
    counts: {
      totalInput: normalizedRecords.length,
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
 * on labeled records, reporting class accuracy + the required failure rates (C3).
 */
export function evaluateRelevanceBenchmark(labeledRecords, {
  predictor = null,
  modelVersion = ARENA_DUEL_REFEREE_VERSION
} = {}) {
  const predictFn = typeof predictor === "function"
    ? predictor
    : (rec) => {
        const priorTurns = Array.isArray(rec.observation?.priorTurns) ? rec.observation.priorTurns : [];
        const lastPhilReply = priorTurns.length
          ? priorTurns[priorTurns.length - 1].philosopherReply
          : rec.observation.openingCritique;
        const res = evaluateUserDuelMove(rec.observation.userArgument, {
          topic: rec.topic,
          openingCritique: rec.observation.openingCritique,
          lastPhilosopherReply: lastPhilReply,
          priorUserArguments: priorTurns.map(t => t.userArgument)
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
    if (rec.errorProbeTag === "conceptual_distinction" && !(Array.isArray(pred.moveTags) && pred.moveTags.includes("distinction"))) {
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
      errorProbeTag: rec.errorProbeTag || null,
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
