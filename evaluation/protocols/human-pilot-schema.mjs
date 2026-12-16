/**
 * SADE Human Pilot Evaluation Record Schema & Strict Validator (Phase 5G.1 / 5G.1.5 / 5G.2)
 *
 * Enforces:
 * - Bounded enums for task status, assistance level, error category, provenance, and structuredFeedback
 * - Zero personal/identifying fields (privacy-first rejection; note: key filtering does not guarantee PII-free free text)
 * - Strict comprehension scoring consistency: BOTH comprehensionScore and conditionalEntailmentUnderstood
 *   must be evaluated together (and consistent with rubric) OR both null/undefined
 * - Exact protocol software version, protocol version, and fingerprint binding (no silent cross-version merging)
 * - Explicit participation consent gate & strict boolean optional consent fields
 * - Independent safety event schema covering all protocol stopping criteria
 * - Redacted validation errors (never echoes potentially sensitive raw values)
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
  "privacy_incident",
  "proof_replay_mismatch"
]);

export const VALID_SAFETY_EVENT_TYPES = Object.freeze([
  "privacy_incident",
  "data_loss_event",
  "unexpected_app_error",
  "proof_replay_mismatch"
]);

export const VALID_SAFETY_SEVERITIES = Object.freeze(["high", "critical"]);

export const VALID_COMPREHENSION_SCORES = Object.freeze([0, 1, 2]);

export const VALID_FEEDBACK_CLARITY_TAGS = Object.freeze([
  "clear",
  "partially_clear",
  "confusing"
]);

export const VALID_FEEDBACK_FRICTION_CATEGORIES = Object.freeze([
  "none",
  "navigation",
  "terminology",
  "consent_gate",
  "snapshot",
  "task_instruction",
  "explanation_clarity",
  "editing_statement",
  "declined",
  "other"
]);

const ALLOWED_STRUCTURED_FEEDBACK_KEYS = new Set([
  "usabilityRating",
  "usabilityDeclined",
  "clarityTag",
  "frictionCategory",
  "shortNote"
]);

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

const ALLOWED_SAFETY_EVENT_KEYS = new Set([
  "schemaVersion",
  "participantCode",
  "protocolId",
  "protocolVersion",
  "protocolFingerprint",
  "sessionId",
  "taskId",
  "eventType",
  "severity",
  "explicitConsent",
  "evidenceProvenance"
]);

const SEMVER_RE = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/;
const MAX_SHORT_NOTE_LEN = 280;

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

export function getDesignatedComprehensionTaskIds(protocol) {
  if (!protocol || !Array.isArray(protocol.tasks)) return null;
  const explicitlyMarked = protocol.tasks.filter((t) => t.comprehensionTask === true).map((t) => t.taskId);
  if (explicitlyMarked.length > 0) {
    return new Set(explicitlyMarked);
  }
  if (protocol.protocolId === "sade-track-a-human-usability") {
    return new Set(["T3_PROOF_INSPECTOR"]);
  }
  return null;
}

function validateStructuredFeedback(fb, errors) {
  if (!fb || typeof fb !== "object" || Array.isArray(fb)) {
    errors.push("structuredFeedback must be a plain bounded object.");
    return;
  }
  for (const [key, val] of Object.entries(fb)) {
    if (!ALLOWED_STRUCTURED_FEEDBACK_KEYS.has(key)) {
      errors.push(`Unexpected nested field in structuredFeedback: ${key}`);
      continue;
    }
    if (val !== null && typeof val === "object") {
      errors.push(`Nested object value rejected in structuredFeedback.${key}.`);
      continue;
    }
    if (key === "usabilityRating") {
      if (val !== null && (!Number.isInteger(val) || val < 1 || val > 5)) {
        errors.push("structuredFeedback.usabilityRating must be an integer between 1 and 5.");
      }
    } else if (key === "usabilityDeclined") {
      if (val !== null && typeof val !== "boolean") {
        errors.push("structuredFeedback.usabilityDeclined must be a boolean or null.");
      }
      if (val === true && fb.usabilityRating !== null && fb.usabilityRating !== undefined) {
        errors.push("structuredFeedback.usabilityDeclined cannot be true when usabilityRating is provided.");
      }
    } else if (key === "clarityTag") {
      if (val !== null && !VALID_FEEDBACK_CLARITY_TAGS.includes(val)) {
        errors.push("Invalid structuredFeedback.clarityTag enum value.");
      }
    } else if (key === "frictionCategory") {
      if (val !== null && !VALID_FEEDBACK_FRICTION_CATEGORIES.includes(val)) {
        errors.push("Invalid structuredFeedback.frictionCategory enum value.");
      }
    } else if (key === "shortNote") {
      if (val !== null && (typeof val !== "string" || val.length > MAX_SHORT_NOTE_LEN)) {
        errors.push(`structuredFeedback.shortNote must be a string up to ${MAX_SHORT_NOTE_LEN} characters.`);
      }
    }
  }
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
    errors.push("Unsupported record schemaVersion.");
  }

  if (
    typeof record.participantCode !== "string" ||
    record.participantCode.length > 24 ||
    !/^[A-Z0-9]{2,4}-[A-Z0-9]{4,12}$/.test(record.participantCode)
  ) {
    errors.push("Invalid pseudonymous participantCode format or length.");
  }

  if (typeof record.sessionId !== "string" || !/^[a-zA-Z0-9_-]{4,64}$/.test(record.sessionId)) {
    errors.push("Invalid sessionId format or length.");
  }

  if (typeof record.sdkVersion !== "string" || record.sdkVersion.length > 32 || !SEMVER_RE.test(record.sdkVersion)) {
    errors.push("Invalid sdkVersion format.");
  }
  if (typeof record.appVersion !== "string" || record.appVersion.length > 32 || !SEMVER_RE.test(record.appVersion)) {
    errors.push("Invalid appVersion format.");
  }

  if (!VALID_PROVENANCE.includes(record.evidenceProvenance)) {
    errors.push("Invalid evidenceProvenance enum value.");
  }
  if (protocol && protocol.status !== "frozen" && record.evidenceProvenance === "human_participant") {
    errors.push(`human_participant records are prohibited while protocol status is '${protocol.status}' (must be 'frozen').`);
  }

  if (!VALID_TASK_STATUSES.includes(record.taskStatus)) {
    errors.push("Unsupported taskStatus enum value.");
  }

  if (!VALID_ASSISTANCE_LEVELS.includes(record.assistanceLevel)) {
    errors.push("Invalid assistanceLevel enum value.");
  }

  if (!VALID_ERROR_CATEGORIES.includes(record.errorCategory)) {
    errors.push("Invalid errorCategory enum value.");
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
    errors.push("Inconsistent completion state: non-completed taskStatus cannot have unassistedCompletion=true.");
  }

  // Duration validation
  if (record.taskStatus === "missing" || record.taskStatus === "skipped") {
    if (record.durationMs !== null && (typeof record.durationMs !== "number" || !Number.isFinite(record.durationMs) || record.durationMs < 0)) {
      errors.push("durationMs must be null or a non-negative finite number for missing/skipped tasks.");
    }
  } else if (typeof record.durationMs !== "number" || !Number.isFinite(record.durationMs) || record.durationMs < 0) {
    errors.push("Invalid task durationMs (must be non-negative finite number).");
  }

  // Comprehension scoring & rubric consistency (Phase 5G.2: BOTH fields required together or both null)
  const hasScore = record.comprehensionScore !== null && record.comprehensionScore !== undefined;
  const hasEntailmentBool = record.conditionalEntailmentUnderstood !== null && record.conditionalEntailmentUnderstood !== undefined;

  if (hasScore && !VALID_COMPREHENSION_SCORES.includes(record.comprehensionScore)) {
    errors.push("Invalid comprehensionScore (allowed: 0, 1, 2, or null).");
  }
  if (hasEntailmentBool && typeof record.conditionalEntailmentUnderstood !== "boolean") {
    errors.push("conditionalEntailmentUnderstood must be boolean or null.");
  }

  if (hasScore !== hasEntailmentBool) {
    errors.push("Inconsistent comprehension scoring: comprehensionScore and conditionalEntailmentUnderstood must either both be evaluated or both be null.");
  } else if (hasScore && hasEntailmentBool) {
    if ((record.comprehensionScore === 0 || record.comprehensionScore === 1) && record.conditionalEntailmentUnderstood === true) {
      errors.push("Inconsistent comprehension scoring: comprehensionScore 0 or 1 contradicts conditionalEntailmentUnderstood=true.");
    }
    if (record.comprehensionScore === 2 && record.conditionalEntailmentUnderstood === false) {
      errors.push("Inconsistent comprehension scoring: comprehensionScore 2 contradicts conditionalEntailmentUnderstood=false.");
    }
  }

  if (["skipped", "missing", "aborted_by_participant", "failed"].includes(record.taskStatus)) {
    if (record.conditionalEntailmentUnderstood === true || record.comprehensionScore === 2) {
      errors.push("Inconsistent comprehension scoring: skipped, missing, aborted, or failed task cannot claim successful comprehension.");
    }
  }

  // Explicit participation consent & strict boolean optional consent
  if (typeof record.explicitConsent !== "boolean") {
    errors.push("explicitConsent must be a boolean.");
  }
  if (record.freeTextFeedbackConsent !== undefined && record.freeTextFeedbackConsent !== null && typeof record.freeTextFeedbackConsent !== "boolean") {
    errors.push("freeTextFeedbackConsent must be a strict boolean when provided.");
  }

  if (record.structuredFeedback !== undefined && record.structuredFeedback !== null) {
    const isBoundedPx = record.protocolId === "sade-track-a-participant-experience";
    const hasShortNote =
      record.structuredFeedback &&
      typeof record.structuredFeedback === "object" &&
      record.structuredFeedback.shortNote !== undefined &&
      record.structuredFeedback.shortNote !== null &&
      record.structuredFeedback.shortNote !== "";
    if (!isBoundedPx && record.freeTextFeedbackConsent !== true) {
      errors.push("structuredFeedback requires explicit freeTextFeedbackConsent=true.");
    } else if (isBoundedPx && hasShortNote && record.freeTextFeedbackConsent !== true) {
      errors.push("structuredFeedback.shortNote requires explicit freeTextFeedbackConsent=true.");
    }
    validateStructuredFeedback(record.structuredFeedback, errors);
  }

  // Protocol binding checks
  if (protocol) {
    if (record.protocolId !== protocol.protocolId) {
      errors.push("Protocol ID mismatch against target protocol.");
    }
    if (record.protocolVersion !== protocol.version) {
      errors.push("Protocol version mismatch against target protocol.");
    }
    if (record.protocolFingerprint !== protocol.fingerprint) {
      errors.push("Protocol fingerprint mismatch against target protocol.");
    }
    if (protocol.sdkVersion && record.sdkVersion !== protocol.sdkVersion) {
      errors.push("Software sdkVersion mismatch against target protocol.");
    }
    if (protocol.appVersion && record.appVersion !== protocol.appVersion) {
      errors.push("Software appVersion mismatch against target protocol.");
    }
    const validTaskIds = new Set(protocol.tasks.map((t) => t.taskId));
    if (!validTaskIds.has(record.taskId)) {
      errors.push("Unknown taskId for target protocol.");
    }
    const comprehensionTaskIds = getDesignatedComprehensionTaskIds(protocol);
    if (comprehensionTaskIds && !comprehensionTaskIds.has(record.taskId)) {
      if (hasScore || hasEntailmentBool) {
        errors.push("Comprehension scoring is only permitted on protocol-designated comprehension task(s).");
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Independent safety/privacy/data-loss/proof-replay event schema so critical stopping
 * criteria can be recorded outside or across task boundaries without being masked.
 */
export function validateSafetyEvent(event, protocol = null) {
  const errors = [];
  if (!event || typeof event !== "object" || Array.isArray(event)) {
    return { valid: false, errors: ["Safety event must be a plain object."] };
  }
  const piiHits = findProhibitedPersonalKeys(event);
  if (piiHits.length > 0) {
    errors.push(`Prohibited personal data field(s) rejected in safety event: ${piiHits.join(", ")}`);
  }
  for (const key of Object.keys(event)) {
    if (!ALLOWED_SAFETY_EVENT_KEYS.has(key)) {
      errors.push(`Unexpected field in safety event: ${key}`);
    }
  }
  if (event.schemaVersion !== RECORD_SCHEMA_VERSION) {
    errors.push("Unsupported safety event schemaVersion.");
  }
  if (typeof event.participantCode !== "string" || !/^[A-Z0-9]{2,4}-[A-Z0-9]{4,12}$/.test(event.participantCode)) {
    errors.push("Invalid participantCode in safety event.");
  }
  if (typeof event.sessionId !== "string" || !/^[a-zA-Z0-9_-]{4,64}$/.test(event.sessionId)) {
    errors.push("Invalid sessionId in safety event.");
  }
  if (!VALID_SAFETY_EVENT_TYPES.includes(event.eventType)) {
    errors.push("Invalid safety eventType.");
  }
  if (!VALID_SAFETY_SEVERITIES.includes(event.severity)) {
    errors.push("Invalid safety event severity.");
  }
  if (typeof event.explicitConsent !== "boolean") {
    errors.push("Safety event explicitConsent must be boolean.");
  }
  if (!VALID_PROVENANCE.includes(event.evidenceProvenance)) {
    errors.push("Invalid evidenceProvenance in safety event.");
  }
  if (protocol && protocol.status !== "frozen" && event.evidenceProvenance === "human_participant") {
    errors.push(`human_participant safety events are prohibited while protocol status is '${protocol.status}' (must be 'frozen').`);
  }
  if (protocol) {
    if (event.protocolId !== protocol.protocolId || event.protocolVersion !== protocol.version || event.protocolFingerprint !== protocol.fingerprint) {
      errors.push("Safety event protocol binding mismatch.");
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Validates a collection of evaluation records, detecting duplicate/conflicting
 * (participantCode, sessionId, taskId) entries, preventing cross-version protocol mixing,
 * and enforcing consent exclusion.
 */
export function validateEvaluationDataset(records, protocol = null, { safetyEvents = [] } = {}) {
  if (!Array.isArray(records)) {
    return {
      valid: false,
      errors: ["Records dataset must be an array."],
      validRecords: [],
      validSafetyEvents: [],
      excludedWithoutConsent: [],
      duplicates: []
    };
  }
  if (!Array.isArray(safetyEvents)) {
    return {
      valid: false,
      errors: ["safetyEvents must be an array."],
      validRecords: [],
      validSafetyEvents: [],
      excludedWithoutConsent: [],
      duplicates: []
    };
  }

  const errors = [];
  const validRecords = [];
  const validSafetyEvents = [];
  const excludedWithoutConsent = [];
  const duplicates = [];
  const seenKeyMap = new Map();
  let observedProtocolKey = protocol ? `${protocol.protocolId}@${protocol.version}@${protocol.fingerprint}` : null;

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    const check = validateEvaluationRecord(rec, protocol);
    if (!check.valid) {
      errors.push(`Record[${i}]: ${check.errors.join(" | ")}`);
      continue;
    }

    const recProtoKey = `${rec.protocolId}@${rec.protocolVersion}@${rec.protocolFingerprint}`;
    if (!observedProtocolKey) {
      observedProtocolKey = recProtoKey;
    } else if (recProtoKey !== observedProtocolKey) {
      errors.push(`Record[${i}]: Mixed protocol versions/fingerprints cannot be silently merged.`);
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

  for (let i = 0; i < safetyEvents.length; i += 1) {
    const ev = safetyEvents[i];
    const check = validateSafetyEvent(ev, protocol);
    if (!check.valid) {
      errors.push(`SafetyEvent[${i}]: ${check.errors.join(" | ")}`);
      continue;
    }
    validSafetyEvents.push(ev);
  }

  return {
    valid: errors.length === 0,
    errors,
    validRecords,
    validSafetyEvents,
    excludedWithoutConsent,
    duplicates
  };
}
