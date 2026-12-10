#!/usr/bin/env node
/**
 * Socratest Sprint 15–18 — Reproducible Offline SADE Brain Trainer
 * D1'de biriken metinsiz `sade_brain_signals` kayıtlarından SADE'nin versiyonlu
 * yerel ağırlık modelini (`src/strategy/sade-brain-model.js`) deterministik ve
 * tekrarlanabilir biçimde günceller.
 *
 * Reproducibility invariant / Tekrarlanabilirlik değişmezi:
 * - Deduplicates rows by `signal_id` / `signalId` so repeated exports never inflate counts.
 * - Computes weights from the fixed canonical baseline (`BASE_SADE_BRAIN_MODEL`) by default,
 *   so running twice on the same dataset produces identical weights and `trainedSignals`.
 * - Reports `datasetFingerprint` and `weightDiffs` vs the prior model snapshot.
 *
 * Usage / Kullanım:
 *   node learning/train-sade-brain.mjs --input sade-signals.json [--minor] [--write]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BASE_SADE_BRAIN_MODEL,
  SADE_BRAIN_MODEL,
  VALID_BRAIN_MOVE_TYPES,
  VALID_BRAIN_REGISTERS,
  VALID_BRAIN_PREFERENCES,
  VALID_TOPIC_BUCKETS
} from "../src/strategy/sade-brain-model.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const MIN_TOPIC_MOVE_SIGNALS = 3;

export function extractSignalRows(parsed) {
  if (Array.isArray(parsed)) {
    if (parsed.length > 0 && Array.isArray(parsed[0]?.results)) {
      return parsed[0].results;
    }
    return parsed;
  }
  if (parsed && Array.isArray(parsed.results)) return parsed.results;
  if (parsed && Array.isArray(parsed.signals)) return parsed.signals;
  return [];
}

function bumpVersion(ver, bump = "patch") {
  const m = /^sade-brain-v(\d+)\.(\d+)\.(\d+)$/.exec(String(ver || ""));
  if (!m) return bump === "minor" ? "sade-brain-v1.1.0" : "sade-brain-v1.0.1";
  if (bump === "minor") {
    return `sade-brain-v${m[1]}.${Number(m[2]) + 1}.0`;
  }
  return `sade-brain-v${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
}

function deduplicateValidRows(rows) {
  const byId = new Map();
  const anonymous = [];
  let duplicateSignalsSkipped = 0;

  for (const r of Array.isArray(rows) ? rows : []) {
    const moveType = r?.move_type || r?.moveType;
    const toneRegister = r?.tone_register || r?.toneRegister;
    if (!VALID_BRAIN_MOVE_TYPES.includes(moveType) || !VALID_BRAIN_REGISTERS.includes(toneRegister)) continue;

    const rawId = r?.signal_id ?? r?.signalId ?? null;
    const id = typeof rawId === "string" && rawId.trim() ? rawId.trim().toLowerCase() : null;
    const normalized = {
      signalId: id,
      moveType,
      toneRegister,
      guidedPreference: r?.guided_preference ?? r?.guidedPreference ?? null,
      feedback: r?.feedback ?? null,
      topicBucket: VALID_TOPIC_BUCKETS.includes(r?.topic_bucket ?? r?.topicBucket)
        ? (r?.topic_bucket ?? r?.topicBucket)
        : "general"
    };

    if (id) {
      if (byId.has(id)) duplicateSignalsSkipped += 1;
      byId.set(id, normalized);
    } else {
      anonymous.push(normalized);
    }
  }

  return {
    uniqueRows: [...byId.values(), ...anonymous],
    duplicateSignalsSkipped
  };
}

function computeDatasetFingerprint(uniqueRows) {
  const canonicalLines = uniqueRows
    .map(r => `${r.signalId || "anon"}|${r.moveType}|${r.toneRegister}|${r.topicBucket}|${r.feedback || ""}|${r.guidedPreference || ""}`)
    .sort();
  return crypto.createHash("sha256").update(canonicalLines.join("\n")).digest("hex").slice(0, 16);
}

export function trainSadeBrainFromRows(
  rows,
  currentModel = SADE_BRAIN_MODEL,
  nowIso = new Date().toISOString(),
  options = {}
) {
  const { uniqueRows, duplicateSignalsSkipped } = deduplicateValidRows(rows);
  const validCount = uniqueRows.length;

  if (validCount < 5) {
    return {
      updated: false,
      reason: "insufficient_signals",
      validCount,
      duplicateSignalsSkipped,
      model: currentModel
    };
  }

  const datasetFingerprint = computeDatasetFingerprint(uniqueRows);
  const incremental = options?.incremental === true;
  const baselineModel = incremental ? currentModel : (options?.baselineModel || BASE_SADE_BRAIN_MODEL);

  const moveStats = Object.fromEntries(
    VALID_BRAIN_MOVE_TYPES.map(k => [k, { count: 0, helpful: 0, notHelpful: 0 }])
  );
  const topicMoveStats = Object.fromEntries(
    VALID_TOPIC_BUCKETS.map(b => [
      b,
      {
        total: 0,
        moves: Object.fromEntries(VALID_BRAIN_MOVE_TYPES.map(k => [k, { count: 0, helpful: 0, notHelpful: 0 }]))
      }
    ])
  );
  const regCounts = Object.fromEntries(VALID_BRAIN_REGISTERS.map(k => [k, 0]));
  const prefCounts = Object.fromEntries(VALID_BRAIN_PREFERENCES.map(k => [k, 0]));

  for (const r of uniqueRows) {
    moveStats[r.moveType].count += 1;
    if (r.feedback === "helpful") moveStats[r.moveType].helpful += 1;
    else if (r.feedback === "not_helpful") moveStats[r.moveType].notHelpful += 1;

    topicMoveStats[r.topicBucket].total += 1;
    topicMoveStats[r.topicBucket].moves[r.moveType].count += 1;
    if (r.feedback === "helpful") topicMoveStats[r.topicBucket].moves[r.moveType].helpful += 1;
    else if (r.feedback === "not_helpful") topicMoveStats[r.topicBucket].moves[r.moveType].notHelpful += 1;

    regCounts[r.toneRegister] += 1;
    if (r.guidedPreference && VALID_BRAIN_PREFERENCES.includes(r.guidedPreference)) {
      prefCounts[r.guidedPreference] += 1;
    }
  }

  const moveWeights = {};
  for (const m of VALID_BRAIN_MOVE_TYPES) {
    const prior = typeof baselineModel.moveWeights?.[m] === "number" ? baselineModel.moveWeights[m] : 0.5;
    const st = moveStats[m];
    const feedbackWeight = st.helpful + st.notHelpful > 0
      ? (st.helpful + 2 * prior) / (st.helpful + st.notHelpful + 2)
      : prior;
    const usageBoost = Math.min(0.08, (st.count / validCount) * 0.12);
    moveWeights[m] = Number(Math.max(0.25, Math.min(0.92, feedbackWeight + usageBoost)).toFixed(4));
  }

  // Preserve prior contextual topic buckets when running incremental batches,
  // while recomputing every bucket cleanly from full exports by default.
  const moveWeightsByTopic = incremental && currentModel?.moveWeightsByTopic
    ? JSON.parse(JSON.stringify(currentModel.moveWeightsByTopic))
    : {};

  for (const bucket of VALID_TOPIC_BUCKETS) {
    if (bucket === "general") continue;
    const bucketInfo = topicMoveStats[bucket];
    if (!bucketInfo || bucketInfo.total < MIN_TOPIC_MOVE_SIGNALS) continue;
    const learnedBucketMoves = incremental && moveWeightsByTopic[bucket]
      ? { ...moveWeightsByTopic[bucket] }
      : {};
    for (const m of VALID_BRAIN_MOVE_TYPES) {
      const st = bucketInfo.moves[m];
      if (!st || st.count < MIN_TOPIC_MOVE_SIGNALS) continue;
      const globalPrior = moveWeights[m];
      const feedbackWeight = st.helpful + st.notHelpful > 0
        ? (st.helpful + 3 * globalPrior) / (st.helpful + st.notHelpful + 3)
        : globalPrior;
      const usageBoost = Math.min(0.06, (st.count / bucketInfo.total) * 0.10);
      learnedBucketMoves[m] = Number(Math.max(0.25, Math.min(0.92, feedbackWeight + usageBoost)).toFixed(4));
    }
    if (Object.keys(learnedBucketMoves).length > 0) {
      moveWeightsByTopic[bucket] = learnedBucketMoves;
    }
  }

  const regTotal = validCount + VALID_BRAIN_REGISTERS.length;
  const registerPriors = {};
  for (const r of VALID_BRAIN_REGISTERS) {
    registerPriors[r] = Number(((regCounts[r] + 1) / regTotal).toFixed(4));
  }

  const prefSum = Object.values(prefCounts).reduce((a, b) => a + b, 0) + VALID_BRAIN_PREFERENCES.length;
  const preferencePriors = {};
  for (const p of VALID_BRAIN_PREFERENCES) {
    preferencePriors[p] = Number(((prefCounts[p] + 1) / prefSum).toFixed(4));
  }

  const weightDiffs = {};
  for (const m of VALID_BRAIN_MOVE_TYPES) {
    const prev = typeof currentModel?.moveWeights?.[m] === "number" ? currentModel.moveWeights[m] : 0.5;
    weightDiffs[m] = Number((moveWeights[m] - prev).toFixed(4));
  }

  const nextTrainedSignals = incremental
    ? (Number(currentModel.trainedSignals) || 0) + validCount
    : validCount;

  const isSameDataset = Boolean(
    !incremental &&
    currentModel?.datasetFingerprint &&
    currentModel.datasetFingerprint === datasetFingerprint
  );

  const bump = options?.bump === "minor" ? "minor" : "patch";
  const nextVersion = isSameDataset
    ? currentModel.modelVersion
    : bumpVersion(currentModel.modelVersion, bump);

  return {
    updated: true,
    reproducibleMode: incremental ? "incremental" : "recompute_from_baseline",
    validCount,
    duplicateSignalsSkipped,
    datasetFingerprint,
    unchangedDataset: isSameDataset,
    contextualTopicCount: Object.keys(moveWeightsByTopic).length,
    weightDiffs,
    model: {
      modelVersion: nextVersion,
      trainedAt: nowIso,
      trainedSignals: nextTrainedSignals,
      datasetFingerprint,
      moveWeights,
      moveWeightsByTopic,
      registerPriors,
      preferencePriors
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf("--input");
  const writeMode = args.includes("--write");
  const bumpMode = args.includes("--minor") ? "minor" : "patch";
  const incrementalMode = args.includes("--incremental");
  if (inputIdx === -1 || !args[inputIdx + 1]) {
    console.log(JSON.stringify({
      ok: true,
      modelVersion: SADE_BRAIN_MODEL.modelVersion,
      trainedSignals: SADE_BRAIN_MODEL.trainedSignals,
      contextualTopicCount: Object.keys(SADE_BRAIN_MODEL.moveWeightsByTopic || {}).length
    }));
    process.exit(0);
  }
  const raw = JSON.parse(fs.readFileSync(args[inputIdx + 1], "utf8"));
  const rows = extractSignalRows(raw);
  const result = trainSadeBrainFromRows(rows, SADE_BRAIN_MODEL, new Date().toISOString(), {
    bump: bumpMode,
    incremental: incrementalMode
  });
  if (writeMode && result.updated) {
    const modelFile = path.join(repoRoot, "src/strategy/sade-brain-model.js");
    const content = fs.readFileSync(modelFile, "utf8");
    const replacement = `export const SADE_BRAIN_MODEL = Object.freeze(${JSON.stringify(result.model, null, 2)});`;
    const updatedContent = content.replace(
      /export const SADE_BRAIN_MODEL = Object\.freeze\([\s\S]*?\n\}\);/,
      replacement
    );
    fs.writeFileSync(modelFile, updatedContent, "utf8");
  }
  console.log(JSON.stringify(result, null, 2));
}
