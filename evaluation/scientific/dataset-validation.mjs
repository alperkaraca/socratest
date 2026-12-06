/**
 * Socratest Sprint 05 (v5.0.0) — Dataset Schema Validation, Provenance Manifest & Contamination Checker (§10)
 *
 * Distinguishes:
 * - development_data
 * - historical_regression_data
 * - developer_authored_synthetic_evaluation
 * - frozen_holdout_data
 * - human_reviewed_independent_evaluation
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const VALID_PROVENANCE_CLASSES = Object.freeze([
  "development_data",
  "historical_regression_data",
  "developer_authored_synthetic_evaluation",
  "frozen_holdout_data",
  "human_reviewed_independent_evaluation"
]);

export function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function sha256Object(obj) {
  return crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex");
}

function normalizeForSim(text) {
  return String(text || "")
    .normalize("NFC")
    .toLocaleLowerCase("tr-TR")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSet(text) {
  const toks = normalizeForSim(text).split(" ").filter(t => t.length >= 2);
  return new Set(toks);
}

export function jaccardSimilarity(textA, textB) {
  const a = tokenSet(textA);
  const b = tokenSet(textB);
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function extractTextsFromDataset(datasetObj) {
  const out = [];
  const list = Array.isArray(datasetObj?.cases)
    ? datasetObj.cases
    : (Array.isArray(datasetObj?.dialogues) ? datasetObj.dialogues : []);
  for (const item of list) {
    const id = item.id || item.caseId || item.dialogueId || "unknown";
    if (typeof item.text === "string" && item.text.trim()) {
      out.push({ id, text: item.text });
    } else if (Array.isArray(item.inputs)) {
      out.push({ id, text: item.inputs.map(x => typeof x === "string" ? x : (x.text || x.quote || "")).join(" ") });
    } else if (Array.isArray(item.turns)) {
      out.push({ id, text: item.turns.map(t => t.userText || t.text || "").join(" ") });
    } else if (typeof item.prompt === "string") {
      out.push({ id, text: item.prompt });
    }
  }
  return out;
}

export function validateScientificDataset(datasetObj) {
  const errors = [];
  if (!datasetObj || typeof datasetObj !== "object") {
    return { valid: false, errors: ["dataset_not_object"] };
  }
  const requiredMeta = ["datasetId", "schemaVersion", "datasetVersion", "provenanceClass", "goldLabelVersion"];
  for (const k of requiredMeta) {
    if (!datasetObj[k]) errors.push(`missing_meta:${k}`);
  }
  if (datasetObj.provenanceClass && !VALID_PROVENANCE_CLASSES.includes(datasetObj.provenanceClass)) {
    errors.push(`invalid_provenance_class:${datasetObj.provenanceClass}`);
  }

  const cases = Array.isArray(datasetObj.cases) ? datasetObj.cases : null;
  const dialogues = Array.isArray(datasetObj.dialogues) ? datasetObj.dialogues : null;
  if (!cases && !dialogues) {
    errors.push("missing_cases_or_dialogues_array");
  }

  const seenIds = new Set();
  const seenNormalizedTexts = new Set();
  let duplicateIdCount = 0;
  let exactDuplicateTextCount = 0;

  if (cases) {
    for (const c of cases) {
      if (!c.id) errors.push("case_missing_id");
      else if (seenIds.has(c.id)) duplicateIdCount++;
      else seenIds.add(c.id);

      if (!c.category) errors.push(`case_missing_category:${c.id}`);
      if (!c.domain) errors.push(`case_missing_domain:${c.id}`);
      if (!c.expected || typeof c.expected !== "object") errors.push(`case_missing_expected:${c.id}`);
      const norm = normalizeForSim(c.text || (Array.isArray(c.inputs) ? c.inputs.join(" ") : ""));
      if (norm.length > 0) {
        if (seenNormalizedTexts.has(norm)) exactDuplicateTextCount++;
        else seenNormalizedTexts.add(norm);
      }
    }
  }

  if (dialogues) {
    for (const d of dialogues) {
      if (!d.dialogueId) errors.push("dialogue_missing_id");
      else if (seenIds.has(d.dialogueId)) duplicateIdCount++;
      else seenIds.add(d.dialogueId);
      if (!Array.isArray(d.turns) || d.turns.length < 4 || d.turns.length > 10) {
        errors.push(`dialogue_turn_count_out_of_range:${d.dialogueId}`);
      }
    }
  }

  if (duplicateIdCount > 0) errors.push(`duplicate_ids:${duplicateIdCount}`);

  return {
    valid: errors.length === 0,
    errors,
    caseCount: cases ? cases.length : (dialogues ? dialogues.length : 0),
    totalTurns: dialogues ? dialogues.reduce((s, d) => s + (d.turns?.length || 0), 0) : 0,
    duplicateIdCount,
    exactDuplicateTextCount
  };
}

/**
 * Checks overlap/contamination between a target dataset and a set of historical reference datasets.
 */
export function checkDatasetContamination(targetDataset, referenceDatasets = [], similarityThreshold = 0.8) {
  const targetItems = extractTextsFromDataset(targetDataset);
  const exactMatches = [];
  const highSimilarityMatches = [];

  for (const ref of referenceDatasets) {
    const refId = ref.datasetId || ref.name || "unknown_ref";
    const refItems = extractTextsFromDataset(ref.data || ref);
    for (const t of targetItems) {
      const nt = normalizeForSim(t.text);
      if (!nt) continue;
      for (const r of refItems) {
        const nr = normalizeForSim(r.text);
        if (!nr) continue;
        if (nt === nr) {
          exactMatches.push({ targetId: t.id, refDataset: refId, refId: r.id, similarity: 1.0 });
        } else {
          const sim = jaccardSimilarity(nt, nr);
          if (sim >= similarityThreshold) {
            highSimilarityMatches.push({
              targetId: t.id,
              refDataset: refId,
              refId: r.id,
              similarity: Math.round(sim * 1000) / 1000
            });
          }
        }
      }
    }
  }

  return {
    method: "normalized_exact_plus_token_jaccard",
    similarityThreshold,
    targetCount: targetItems.length,
    exactOverlapCount: exactMatches.length,
    highSimilarityCount: highSimilarityMatches.length,
    contaminated: exactMatches.length > 0,
    warning: exactMatches.length > 0 || highSimilarityMatches.length > 0,
    exactMatches: exactMatches.slice(0, 25),
    highSimilarityMatches: highSimilarityMatches.slice(0, 25),
    limitationsTr: "Token-Jaccard benzerliği yüzeysel sözcük örtüşmesini ölçer; yapısal eşdeğerlik veya anlamsal yeniden ifade (paraphrase) benzerliğini tek başına tam yakalayamaz."
  };
}

export function buildDatasetManifest(datasetFilePath, referenceDatasetPaths = []) {
  const abs = path.resolve(datasetFilePath);
  const raw = JSON.parse(fs.readFileSync(abs, "utf8"));
  const validation = validateScientificDataset(raw);
  const hash = sha256File(abs);
  const refs = referenceDatasetPaths
    .filter(p => fs.existsSync(p) && path.resolve(p) !== abs)
    .map(p => ({ datasetId: path.basename(p), data: JSON.parse(fs.readFileSync(p, "utf8")) }));
  const contamination = checkDatasetContamination(raw, refs);

  return {
    datasetId: raw.datasetId || path.basename(abs),
    fileName: path.basename(abs),
    schemaVersion: raw.schemaVersion || "1.0.0",
    datasetVersion: raw.datasetVersion || "1.0.0",
    provenanceClass: raw.provenanceClass || "developer_authored_synthetic_evaluation",
    isIndependentExternalBenchmark: raw.provenanceClass === "human_reviewed_independent_evaluation",
    caseCount: validation.caseCount,
    totalTurns: validation.totalTurns,
    creationMethodology: raw.creationMethodology || "developer_authored_synthetic_turkish_philosophical",
    annotationMethodology: raw.annotationMethodology || "deterministic_schema_and_oracle_checked",
    goldLabelVersion: raw.goldLabelVersion || "1.0.0",
    sha256: hash,
    freezeTimestamp: raw.freezeTimestamp || new Date().toISOString(),
    validation,
    knownOverlap: {
      exactOverlapCount: contamination.exactOverlapCount,
      highSimilarityCount: contamination.highSimilarityCount,
      method: contamination.method,
      limitationsTr: contamination.limitationsTr
    }
  };
}
