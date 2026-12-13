/**
 * SADE Experimental Protocol Registry — Validation & Loader (Phase 5G.1)
 *
 * Creator & Lead Developer: Alper Karaca (https://github.com/alperkaraca)
 * Repository: https://github.com/alperkaraca/socratest
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeProtocolFingerprint, verifyProtocolIntegrity } from "./canonical.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const PROTOCOL_SCHEMA_VERSION = "1.0.0";
export const VALID_PROTOCOL_STATUSES = Object.freeze(["draft", "frozen", "amended", "superseded"]);
export const VALID_TRACKS = Object.freeze(["track_a_human_usability", "track_b_developer_eval", "track_c_comparative_reasoning"]);

const REQUIRED_PROTOCOL_FIELDS = [
  "schemaVersion",
  "protocolId",
  "version",
  "track",
  "status",
  "baselineCommit",
  "sdkVersion",
  "sdkArtifactHash",
  "researchQuestion",
  "primaryEndpoints",
  "secondaryEndpoints",
  "participantEligibility",
  "targetSampleSize",
  "inclusionRules",
  "exclusionRules",
  "tasks",
  "scoringRubric",
  "missingDataPolicy",
  "stoppingCriteria",
  "safetyAndPrivacyConstraints",
  "analysisPlan",
  "amendmentHistory"
];

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

export function validateProtocol(protocol) {
  const errors = [];
  if (!protocol || typeof protocol !== "object" || Array.isArray(protocol)) {
    return { valid: false, errors: ["Protocol must be a plain object."] };
  }

  for (const field of REQUIRED_PROTOCOL_FIELDS) {
    if (protocol[field] === undefined || protocol[field] === null) {
      errors.push(`Missing required protocol field: ${field}`);
    }
  }

  if (protocol.schemaVersion !== PROTOCOL_SCHEMA_VERSION) {
    errors.push(`Unsupported protocol schemaVersion: ${String(protocol.schemaVersion)} (expected ${PROTOCOL_SCHEMA_VERSION})`);
  }
  if (!isNonEmptyString(protocol.protocolId) || !/^[a-z0-9-]+$/.test(protocol.protocolId)) {
    errors.push(`Invalid protocolId: ${String(protocol.protocolId)}`);
  }
  if (!isNonEmptyString(protocol.version) || !/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/.test(protocol.version)) {
    errors.push(`Invalid SemVer protocol version: ${String(protocol.version)}`);
  }
  if (!VALID_TRACKS.includes(protocol.track)) {
    errors.push(`Invalid research track: ${String(protocol.track)}`);
  }
  if (!VALID_PROTOCOL_STATUSES.includes(protocol.status)) {
    errors.push(`Invalid protocol status: ${String(protocol.status)}`);
  }
  if (!Array.isArray(protocol.primaryEndpoints) || protocol.primaryEndpoints.length === 0) {
    errors.push("primaryEndpoints must be a non-empty array.");
  }
  if (!Array.isArray(protocol.secondaryEndpoints)) {
    errors.push("secondaryEndpoints must be an array.");
  }
  if (!Array.isArray(protocol.tasks) || protocol.tasks.length === 0) {
    errors.push("tasks must be a non-empty array.");
  } else {
    const taskIds = new Set();
    for (const t of protocol.tasks) {
      if (!t || !isNonEmptyString(t.taskId) || !isNonEmptyString(t.title)) {
        errors.push("Each task must define non-empty taskId and title.");
      } else if (taskIds.has(t.taskId)) {
        errors.push(`Duplicate taskId in protocol: ${t.taskId}`);
      } else {
        taskIds.add(t.taskId);
      }
    }
  }
  if (!Array.isArray(protocol.amendmentHistory)) {
    errors.push("amendmentHistory must be an array.");
  }
  if (!protocol.safetyAndPrivacyConstraints || typeof protocol.safetyAndPrivacyConstraints !== "object") {
    errors.push("safetyAndPrivacyConstraints must be an object.");
  }
  if (!protocol.targetSampleSize || typeof protocol.targetSampleSize !== "object") {
    errors.push("targetSampleSize must be an object.");
  }

  if (protocol.status === "frozen" || protocol.status === "amended") {
    const integrity = verifyProtocolIntegrity(protocol);
    if (!integrity.valid) {
      errors.push(`Protocol integrity violation (${integrity.reason}): expected ${integrity.computed}, got ${integrity.recorded}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    computedFingerprint: errors.length === 0 || protocol.protocolId ? computeProtocolFingerprint(protocol) : null
  };
}

export function loadProtocolRegistry(dir = __dirname) {
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const protocols = new Map();
  const validationResults = [];

  for (const file of files) {
    const abs = path.join(dir, file);
    const parsed = JSON.parse(fs.readFileSync(abs, "utf8"));
    const check = validateProtocol(parsed);
    validationResults.push({ file, protocolId: parsed.protocolId, version: parsed.version, ...check });
    if (!check.valid) {
      throw new Error(`Invalid protocol file ${file}: ${check.errors.join("; ")}`);
    }
    const key = `${parsed.protocolId}@${parsed.version}`;
    if (protocols.has(key)) {
      throw new Error(`Duplicate protocol registration: ${key}`);
    }
    protocols.set(key, Object.freeze(parsed));
  }

  return {
    protocols,
    validationResults,
    list: () => Array.from(protocols.values()),
    get: (protocolId, version) => protocols.get(`${protocolId}@${version}`) || null
  };
}
