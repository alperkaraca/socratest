/**
 * SADE Experimental Protocol Registry — Fail-Closed Manifest Validation & Loader (Phase 5G.1 / 5G.1.5 / 5G.2)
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
export const MANIFEST_FILENAME = "protocol-manifest.json";
export const VALID_PROTOCOL_STATUSES = Object.freeze(["draft", "frozen", "amended", "superseded"]);
export const VALID_TRACKS = Object.freeze(["track_a_human_usability", "track_b_developer_eval", "track_c_comparative_reasoning"]);

export const ACTIVE_PROTOCOL_VERSIONS = Object.freeze({
  "sade-track-a-human-usability": "1.1.0",
  "sade-track-b-developer-eval": "1.0.0",
  "sade-track-c-comparative-reasoning": "1.0.0"
});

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

export function loadApprovedProtocolManifest(dir = __dirname, { required = true } = {}) {
  const manifestPath = path.join(dir, MANIFEST_FILENAME);
  if (!fs.existsSync(manifestPath)) {
    if (required) {
      throw new Error(`Protocol manifest missing (fail-closed): ${MANIFEST_FILENAME} not found in registry directory.`);
    }
    return null;
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (err) {
    throw new Error(`Corrupt protocol manifest JSON (fail-closed): ${err.message}`);
  }
  if (!parsed || !Array.isArray(parsed.approvedProtocols) || parsed.approvedProtocols.length === 0) {
    throw new Error("Invalid protocol manifest (fail-closed): approvedProtocols must be a non-empty array.");
  }
  const byKey = new Map();
  for (const entry of parsed.approvedProtocols) {
    if (
      !entry ||
      !isNonEmptyString(entry.protocolId) ||
      !isNonEmptyString(entry.version) ||
      !isNonEmptyString(entry.status) ||
      typeof entry.fingerprint !== "string" ||
      !/^[0-9a-f]{64}$/i.test(entry.fingerprint)
    ) {
      throw new Error("Invalid protocol manifest entry (fail-closed): missing required fields or invalid SHA-256 fingerprint.");
    }
    const key = `${entry.protocolId}@${entry.version}`;
    if (byKey.has(key)) {
      throw new Error(`Duplicate protocol manifest entry rejected (fail-closed): ${key}`);
    }
    byKey.set(key, Object.freeze({ ...entry }));
  }
  return Object.freeze({
    ...parsed,
    byKey
  });
}

/**
 * Verifies a protocol against an independent version-controlled reference manifest.
 * Detects unauthorized mutations even if the embedded SHA-256 fingerprint was recomputed.
 * Note: Version-controlled manifest + SHA-256 is an integrity/drift check, NOT a digital signature.
 */
export function verifyProtocolAgainstManifest(protocol, manifest) {
  if (!manifest || !manifest.byKey) {
    return { valid: false, reason: "manifest_missing" };
  }
  const key = `${protocol?.protocolId}@${protocol?.version}`;
  const approved = manifest.byKey.get(key);
  if (!approved) {
    return { valid: false, reason: "unapproved_protocol_version", key };
  }
  const computed = computeProtocolFingerprint(protocol);
  if (protocol.fingerprint !== computed) {
    return {
      valid: false,
      reason: "embedded_fingerprint_mismatch",
      key,
      expected: approved.fingerprint,
      computed
    };
  }
  if (computed !== approved.fingerprint) {
    return {
      valid: false,
      reason: "manifest_fingerprint_mismatch",
      key,
      expected: approved.fingerprint,
      computed
    };
  }
  if (protocol.status !== approved.status) {
    return {
      valid: false,
      reason: "manifest_status_mismatch",
      key,
      expected: approved.status,
      actual: protocol.status
    };
  }
  return { valid: true, reason: "ok", key, approvedFingerprint: approved.fingerprint };
}

export function validateProtocol(protocol, { manifest = null, requireManifest = false } = {}) {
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
    errors.push(`Unsupported protocol schemaVersion (expected ${PROTOCOL_SCHEMA_VERSION}).`);
  }
  if (!isNonEmptyString(protocol.protocolId) || !/^[a-z0-9-]+$/.test(protocol.protocolId)) {
    errors.push("Invalid protocolId format.");
  }
  if (!isNonEmptyString(protocol.version) || !/^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/.test(protocol.version)) {
    errors.push("Invalid SemVer protocol version.");
  }
  if (!VALID_TRACKS.includes(protocol.track)) {
    errors.push("Invalid research track.");
  }
  if (!VALID_PROTOCOL_STATUSES.includes(protocol.status)) {
    errors.push("Invalid protocol status.");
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
    if (manifest || requireManifest) {
      const mCheck = verifyProtocolAgainstManifest(protocol, manifest);
      if (!mCheck.valid) {
        errors.push(`Approved manifest verification failed (${mCheck.reason}).`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    computedFingerprint: errors.length === 0 || protocol.protocolId ? computeProtocolFingerprint(protocol) : null
  };
}

export function loadProtocolRegistry(dir = __dirname, { enforceManifest = true } = {}) {
  const manifest = enforceManifest ? loadApprovedProtocolManifest(dir, { required: true }) : null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== MANIFEST_FILENAME)
    .sort();
  const protocols = new Map();
  const validationResults = [];

  for (const file of files) {
    const abs = path.join(dir, file);
    const parsed = JSON.parse(fs.readFileSync(abs, "utf8"));
    const check = validateProtocol(parsed, { manifest, requireManifest: enforceManifest });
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
    manifest,
    validationResults,
    list: () => Array.from(protocols.values()),
    get: (protocolId, version) => protocols.get(`${protocolId}@${version}`) || null,
    getActive: (protocolId) => {
      const activeVer = ACTIVE_PROTOCOL_VERSIONS[protocolId];
      return activeVer ? protocols.get(`${protocolId}@${activeVer}`) || null : null;
    }
  };
}

/**
 * Loads review-pending draft protocols from evaluation/protocols/drafts/ without
 * altering the frozen manifest-approved protocol registry.
 */
export function loadDraftProtocols(draftsDir = path.join(__dirname, "drafts")) {
  const drafts = new Map();
  if (!fs.existsSync(draftsDir)) {
    return {
      protocols: drafts,
      list: () => [],
      get: () => null
    };
  }
  const files = fs
    .readdirSync(draftsDir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  for (const file of files) {
    const abs = path.join(draftsDir, file);
    const parsed = JSON.parse(fs.readFileSync(abs, "utf8"));
    const check = validateProtocol(parsed, { requireManifest: false });
    if (!check.valid) {
      throw new Error(`Invalid draft protocol file ${file}: ${check.errors.join("; ")}`);
    }
    if (parsed.status !== "draft") {
      throw new Error(`Draft protocol directory only permits status="draft": ${file} has status="${parsed.status}"`);
    }
    if (!parsed.fingerprint || parsed.fingerprint !== check.computedFingerprint) {
      throw new Error(`Draft protocol fingerprint mismatch in ${file}: expected ${check.computedFingerprint}`);
    }
    const key = `${parsed.protocolId}@${parsed.version}`;
    if (drafts.has(key)) {
      throw new Error(`Duplicate draft protocol registration: ${key}`);
    }
    drafts.set(key, Object.freeze(parsed));
  }
  return {
    protocols: drafts,
    list: () => Array.from(drafts.values()),
    get: (protocolId, version) => drafts.get(`${protocolId}@${version}`) || null
  };
}

/**
 * Verifies whether a protocol satisfies ALL mandatory prerequisites for
 * human_participant pilot activation:
 *   1. status === "frozen" (draft protocols are strictly rejected fail-closed)
 *   2. canonical SHA-256 fingerprint matches protocol content
 *   3. protocolId@version + fingerprint is approved in protocol-manifest.json
 *   4. SDK version and SDK bundle SHA-256 match the verified build artifact
 */
export function verifyProtocolFreezeActivationEligibility(protocol, options = {}) {
  const errors = [];
  const isFrozen = Boolean(protocol && protocol.status === "frozen");
  if (!isFrozen) {
    errors.push(
      `Protocol status is '${protocol?.status || "unknown"}'; human_participant activation requires status === 'frozen'.`
    );
  }

  let computedFingerprint = null;
  try {
    computedFingerprint = protocol ? computeProtocolFingerprint(protocol) : null;
  } catch (err) {
    errors.push(`Failed to compute protocol fingerprint: ${err?.message || String(err)}`);
  }
  const fingerprintMatches = Boolean(
    protocol?.fingerprint && computedFingerprint && protocol.fingerprint === computedFingerprint
  );
  if (!fingerprintMatches) {
    errors.push("Protocol SHA-256 fingerprint does not match canonical protocol content.");
  }

  let manifestApproved = false;
  try {
    const manifest = options.manifest || loadApprovedProtocolManifest();
    const check = validateProtocol(protocol, { requireManifest: true, manifest });
    const key = `${protocol?.protocolId}@${protocol?.version}`;
    const manifestEntry = manifest?.byKey ? manifest.byKey.get(key) : (typeof manifest?.get === 'function' ? manifest.get(key) : null);
    manifestApproved = Boolean(
      check.valid &&
        manifestEntry &&
        manifestEntry.fingerprint === protocol.fingerprint &&
        (manifestEntry.status === "frozen" || manifestEntry.status === "amended")
    );
    if (!manifestApproved) {
      errors.push(
        `Protocol '${key}' is not approved as frozen in protocol-manifest.json${check.errors.length ? `: ${check.errors.join("; ")}` : "."}`
      );
    }
  } catch (err) {
    errors.push(`Approved protocol manifest verification failed: ${err?.message || String(err)}`);
  }

  const expectedSdkVersion = options.expectedSdkVersion || "0.1.0-rc.1";
  const sdkVersionMatches = Boolean(protocol?.sdkVersion === expectedSdkVersion);
  if (!sdkVersionMatches) {
    errors.push(`SDK version mismatch: expected '${expectedSdkVersion}', got '${protocol?.sdkVersion || "missing"}'.`);
  }

  const expectedSdkHash =
    typeof options.sdkArtifactHash === "string" && /^[a-f0-9]{64}$/i.test(options.sdkArtifactHash)
      ? options.sdkArtifactHash.toLowerCase()
      : null;
  const protocolSdkHash =
    typeof protocol?.sdkArtifactHash === "string" && /^[a-f0-9]{64}$/i.test(protocol.sdkArtifactHash)
      ? protocol.sdkArtifactHash.toLowerCase()
      : null;
  const sdkHashMatches = Boolean(expectedSdkHash && protocolSdkHash && protocolSdkHash === expectedSdkHash);
  if (!sdkHashMatches) {
    errors.push(
      expectedSdkHash
        ? "SDK artifact SHA-256 does not match the verified SADE SDK bundle."
        : "Verified actual SADE SDK artifact SHA-256 is required (missing or invalid)."
    );
  }

  const eligible =
    isFrozen && fingerprintMatches && manifestApproved && sdkVersionMatches && sdkHashMatches && errors.length === 0;

  return {
    eligible,
    checks: {
      isFrozen,
      fingerprintMatches,
      manifestApproved,
      sdkVersionMatches,
      sdkHashMatches
    },
    errors
  };
}
