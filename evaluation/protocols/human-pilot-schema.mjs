/**
 * SADE Human Pilot Evaluation Record Schema & Strict Validator (Phase 5G.1)
 *
 * Enforces:
 * - Bounded enums for task status, assistance level, error category, and provenance
 * - Zero personal/identifying fields (privacy-first rejection)
 * - Explicit participation consent gate
 * - Strict protocol version and fingerprint binding
 * - Conflicting duplicate detection
 * - Hard isolation between human, simulated, and developer-authored synthetic records
 */

export const RECORD_SCHEMA_VERSION = "1.0.0";

export const VALID_PROVENANCE = Object.freeze([
  "human_participant",
  "simulated_run",
  "developer_authored_synthetic_fixture"
]);

export const VALID_TASK_STATUSES = Object.freeze([
  "completed",
  "completed_with_assistance",
  "failed",
  "skipped",
  "aborted_by_participant",
  "missing"
]);

export const VALID_ASSISTANCE_LEVELS = Object.freeze([
  "L0_none",
  "L1_clarification_only",
  "L2_navigation_hint",
  "L3_observer_intervention"
]);

export const VALID_ERROR_CATEGORIES = Object.freeze([
  "none",
  "ui_navigation_confusion",
  "terminology_misunderstanding",
  "consent_gate_confusion",
  "modality_or_scope_mismatch",
  "snapshot_format_error",
  "unexpected_app_error",
  "data_loss_event",
  "privacy_incident"
]);

export const VALID_COMPREHENSION_SCORES = Object.freeze([0, 1, 2]);

export const PROHIBITED_PERSONAL_KEYS = new Set([
  "name",
  "fullname",
  "full_name",
  "firstname",
  "lastname",
  "email",
  "emailaddress",
  "email_address",
  "phone",
  "phonenumber",
  "ip",
  "ipaddress",
  "ip_address",
  "address",
  "rawstatement",
  "raw_statement",
  "rawphilosophicalstatement",
  "devicefingerprint",
  "device_fingerprint",
  "useragent",
  "user_agent",
  "audiorecording",
  "videorecording",
  "personalid",
  "nationalid",
  "tckn",
  "ssn"
]);

const ALLOWED_RECORD_KEYS = new Set([
  "schemaVersion",
  "participantCode",
  "protocolId",
  "protocolVersion",
  "protocolFingerprint",
  "sessionId",
  "sdkVersion",
  "appVersion",
  "taskId",
  "taskStatus",
  "unassistedCompletion",
  "assistanceLevel",
  "durationMs",
  "errorCategory",
  "comprehensionScore",
  "conditionalEntailmentUnderstood",
  "explicitConsent",
  "freeTextFeedbackConsent",
  "structuredFeedback",
  "evidenceProvenance"
]);

function findProhibitedPersonalKeys(obj, prefix = "") {
  const hits = [];
  if (!obj || typeof obj !== "object") return hits;
  if (Array.isArray(obj)) {
    obj.forEach((item, idx) => hits.push(...findProhibitedPersonalKeys(item, `${prefix}[${idx}]`)));
    return hits;
  }
  for (const [key, val] of Object.entries(obj)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9_]/g, "");
    const full = prefix ? `${prefix}.${key}` : key;
    if (PROHIBITED_PERSONAL_KEYS.has(normalized)) {
      hits.push(full);
    }
    if (val && typeof val === "object") {
      hits.push(...findProhibitedPersonalKeys(val, full));
    }
  }
  return hits;
}

export function validateEvaluationRecord(record, protocol = null) {
  const errors = [];
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    return { valid: false, errors: ["Evaluation record must be a plain object."] };
  }

  const piiHits = findProhibitedPersonalKeys(record);
  if (piiHits.length > 0) {
    errors.push(`Prohibited personal data field(s) rejected: ${piiHits.join(", ")}`);
  }

  for (const key of Object.keys(record)) {
    if (!ALLOWED_RECORD_KEYS.has(key)) {
      errors.push(`Unexpected field in evaluation record: ${key}`);
    }
  }

  if (record.schemaVersion !== RECORD_SCHEMA_VERSION) {
    errors.push(`Unsupported record schemaVersion: ${String(record.schemaVersion)}`);
  }

  if (typeof record.participantCode !== "string" || !/^[A-Z0-9]{2,4}-[A-Z0-9]{4,12}$/.test(record.participantCode)) {
    errors.push(`Invalid pseudonymous participantCode: ${String(record.participantCode)}`);
  }

  if (typeof record.sessionId !== "string" || !/^[a-zA-Z0-9_-]{4,64}$/.test(record.sessionId)) {
    errors.push(`Invalid sessionId: ${String(record.sessionId)}`);
  }

  if (typeof record.sdkVersion !== "string" || !record.sdkVersion.trim()) {
    errors.push("Missing sdkVersion.");
  }
  if (typeof record.appVersion !== "string" || !record.appVersion.trim()) {
    errors.push("Missing appVersion.");
  }

  if (!VALID_PROVENANCE.includes(record.evidenceProvenance)) {
    errors.push(`Invalid evidenceProvenance: ${String(record.evidenceProvenance)}`);
  }

  if (!VALID_TASK_STATUSES.includes(record.taskStatus)) {
    errors.push(`Unsupported taskStatus: ${String(record.taskStatus)}`);
  }

  if (!VALID_ASSISTANCE_LEVELS.includes(record.assistanceLevel)) {
    errors.push(`Invalid assistanceLevel: ${String(record.assistanceLevel)}`);
  }

  if (!VALID_ERROR_CATEGORIES.includes(record.errorCategory)) {
    errors.push(`Invalid errorCategory: ${String(record.errorCategory)}`);
  }

  if (typeof record.unassistedCompletion !== "boolean") {
    errors.push("unassistedCompletion must be a boolean.");
  }

  // Consistency rules between taskStatus, unassistedCompletion, and assistanceLevel
  if (record.taskStatus === "completed" && record.unassistedCompletion !== true) {
    errors.push("Inconsistent completion state: taskStatus 'completed' requires unassistedCompletion=true.");
  }
  if (record.taskStatus === "completed" && record.assistanceLevel !== "L0_none") {
    errors.push("Inconsistent completion state: taskStatus 'completed' requires assistanceLevel='L0_none'.");
  }
  if (record.taskStatus === "completed_with_assistance" && record.unassistedCompletion !== false) {
    errors.push("Inconsistent completion state: 'completed_with_assistance' requires unassistedCompletion=false.");
  }
  if (record.taskStatus === "completed_with_assistance" && record.assistanceLevel === "L0_none") {
    errors.push("Inconsistent completion state: 'completed_with_assistance' cannot use assistanceLevel='L0_none'.");
  }
  if (["failed", "skipped", "aborted_by_participant", "missing"].includes(record.taskStatus) && record.unassistedCompletion === true) {
    errors.push(`Inconsistent completion state: taskStatus '${record.taskStatus}' cannot have unassistedCompletion=true.`);
  }

  // Duration validation
  if (record.taskStatus === "missing" || record.taskStatus === "skipped") {
    if (record.durationMs !== null && (typeof record.durationMs !== "number" || !Number.isFinite(record.durationMs) || record.durationMs < 0)) {
      errors.push("durationMs must be null or a non-negative finite number for missing/skipped tasks.");
    }
  } else if (typeof record.durationMs !== "number" || !Number.isFinite(record.durationMs) || record.durationMs < 0) {
    errors.push(`Invalid task durationMs: ${String(record.durationMs)} (must be non-negative finite number).`);
  }

  if (record.comprehensionScore !== null && record.comprehensionScore !== undefined) {
    if (!VALID_COMPREHENSION_SCORES.includes(record.comprehensionScore)) {
      errors.push(`Invalid comprehensionScore: ${String(record.comprehensionScore)} (allowed: 0, 1, 2, or null).`);
    }
  }

  if (record.conditionalEntailmentUnderstood !== null && record.conditionalEntailmentUnderstood !== undefined) {
    if (typeof record.conditionalEntailmentUnderstood !== "boolean") {
      errors.push("conditionalEntailmentUnderstood must be boolean or null.");
    }
  }

  if (typeof record.explicitConsent !== "boolean") {
    errors.push("explicitConsent must be a boolean.");
  }

  if (record.structuredFeedback !== undefined && record.structuredFeedback !== null) {
    if (record.freeTextFeedbackConsent !== true) {
      errors.push("structuredFeedback requires explicit freeTextFeedbackConsent=true.");
    }
  }

  if (protocol) {
    if (record.protocolId !== protocol.protocolId) {
      errors.push(`Protocol ID mismatch: expected ${protocol.protocolId}, got ${String(record.protocolId)}`);
    }
    if (record.protocolVersion !== protocol.version) {
      errors.push(`Protocol version mismatch: expected ${protocol.version}, got ${String(record.protocolVersion)}`);
    }
    if (record.protocolFingerprint !== protocol.fingerprint) {
      errors.push(`Protocol fingerprint mismatch: expected ${protocol.fingerprint}, got ${String(record.protocolFingerprint)}`);
    }
    const validTaskIds = new Set(protocol.tasks.map((t) => t.taskId));
    if (!validTaskIds.has(record.taskId)) {
      errors.push(`Unknown taskId '${String(record.taskId)}' for protocol ${protocol.protocolId}@${protocol.version}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validates a collection of evaluation records, detecting duplicate/conflicting
 * (participantCode, sessionId, taskId) entries and enforcing consent exclusion.
 */
export function validateEvaluationDataset(records, protocol = null) {
  if (!Array.isArray(records)) {
    return { valid: false, errors: ["Records dataset must be an array."], validRecords: [], excludedWithoutConsent: [], duplicates: [] };
  }

  const errors = [];
  const validRecords = [];
  const excludedWithoutConsent = [];
  const duplicates = [];
  const seenKeyMap = new Map();

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    const check = validateEvaluationRecord(rec, protocol);
    if (!check.valid) {
      errors.push(`Record[${i}]: ${check.errors.join(" | ")}`);
      continue;
    }

    const compositeKey = `${rec.participantCode}::${rec.sessionId}::${rec.taskId}`;
    if (seenKeyMap.has(compositeKey)) {
      duplicates.push({ index: i, key: compositeKey });
      errors.push(`Record[${i}]: Duplicate/conflicting entry for ${compositeKey}`);
      continue;
    }
    seenKeyMap.set(compositeKey, i);

    if (rec.explicitConsent !== true) {
      excludedWithoutConsent.push(rec);
      continue;
    }

    validRecords.push(rec);
  }

  return {
    valid: errors.length === 0,
    errors,
    validRecords,
    excludedWithoutConsent,
    duplicates
  };
}
