/**
 * SADE Research Console — Hardened Session & Task State Machine + Store (Phase 5G.2.5)
 *
 * Pure ES module (browser + Node compatible, zero DOM dependencies).
 *
 * Security & Integrity Guarantees:
 *   - Safe default evidenceProvenance = "simulated_run" (human_participant requires explicit researcher activation)
 *   - Provenance locks at consent (cannot upgrade simulated_run -> human_participant or mutate after consent)
 *   - Explicit Task Lifecycle: PENDING -> ACTIVE <-> PAUSED -> AWAITING_OBSERVER_REVIEW -> RECORDED | SKIPPED | WITHDRAWN | SAFETY_STOPPED
 *   - Monotonic clock task timing; finishTaskForReview() freezes task duration before observer evaluation
 *   - Strict protocol task order; cannot start out-of-order, restart active/recorded task, or complete session with missing tasks
 *   - Persistent versioned Session Registry (bundleSchemaVersion "2.0.0") with backward-compatible "1.0.0" inspection/merge
 *   - Idempotent safety event tracking by unique eventId (no duplicate inflation on repeated commits)
 *   - Safe bundle inspection, conflict-checked merge, explicit-confirmed atomic replace, and participant deletion tombstones
 */

export const BUNDLE_SCHEMA_VERSION = "2.0.0";

export const VALID_PROVENANCES = Object.freeze([
  "simulated_run",
  "human_participant",
  "developer_authored_synthetic_fixture"
]);

export const SESSION_STATES = Object.freeze({
  AWAITING_CONSENT: "AWAITING_CONSENT",
  CONSENT_DECLINED: "CONSENT_DECLINED",
  READY: "READY",
  IN_PROGRESS: "IN_PROGRESS",
  TASK_PAUSED: "TASK_PAUSED",
  COMPLETED: "COMPLETED",
  WITHDRAWN: "WITHDRAWN",
  SAFETY_STOPPED: "SAFETY_STOPPED"
});

export const TASK_STATES = Object.freeze({
  PENDING: "PENDING",
  ACTIVE: "ACTIVE",
  PAUSED: "PAUSED",
  AWAITING_OBSERVER_REVIEW: "AWAITING_OBSERVER_REVIEW",
  RECORDED: "RECORDED",
  SKIPPED: "SKIPPED",
  WITHDRAWN: "WITHDRAWN",
  SAFETY_STOPPED: "SAFETY_STOPPED"
});

const ALLOWED_TRANSITIONS = Object.freeze({
  AWAITING_CONSENT: new Set(["CONSENT_DECLINED", "READY"]),
  CONSENT_DECLINED: new Set([]),
  READY: new Set(["IN_PROGRESS", "WITHDRAWN", "SAFETY_STOPPED"]),
  IN_PROGRESS: new Set(["TASK_PAUSED", "COMPLETED", "WITHDRAWN", "SAFETY_STOPPED"]),
  TASK_PAUSED: new Set(["IN_PROGRESS", "WITHDRAWN", "SAFETY_STOPPED"]),
  COMPLETED: new Set([]),
  WITHDRAWN: new Set([]),
  SAFETY_STOPPED: new Set([])
});

const TERMINAL_STATES = new Set(["CONSENT_DECLINED", "COMPLETED", "WITHDRAWN", "SAFETY_STOPPED"]);

function defaultMonotonicNow() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

export function generateParticipantCode(index = 1, randomFn = Math.random) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i += 1) {
    suffix += alphabet[Math.floor(randomFn() * alphabet.length) % alphabet.length];
  }
  const prefix = `P${String(Math.max(1, Math.min(99, index))).padStart(2, "0")}`;
  return `${prefix}-${suffix}`;
}

export function generateOrderedSessionId(sequenceNumber = 1, nowMs = Date.now(), randomFn = Math.random) {
  const seq = String(Math.max(1, sequenceNumber)).padStart(2, "0");
  const ts = Math.floor(nowMs / 1000).toString(36);
  const rand = Math.floor(randomFn() * 0xffff)
    .toString(16)
    .padStart(4, "0");
  return `s${seq}_${ts}_${rand}`;
}

export function generateUniqueId(prefix = "evt", nowMs = Date.now(), randomFn = Math.random) {
  const ts = Math.floor(nowMs).toString(36);
  const r1 = Math.floor(randomFn() * 0xffffff).toString(16).padStart(6, "0");
  const r2 = Math.floor(randomFn() * 0xffffff).toString(16).padStart(6, "0");
  return `${prefix}_${ts}_${r1}${r2}`;
}

function stableRecordEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  if (Object.prototype.toString.call(v) !== "[object Object]") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === null || Object.getPrototypeOf(proto) === null;
}

// Pure-JS synchronous FIPS 180-4 SHA-256 (browser + Node compatible, zero external deps)
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function sha256Hex(input) {
  const bytes = new TextEncoder().encode(String(input));
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, "0"))
    .join("");
}

export function tombstoneHash(kind, value) {
  return `sha256:${sha256Hex(`sade:tombstone:${kind}:${String(value)}`)}`;
}

const TOMBSTONE_HASH_RE = /^sha256:[0-9a-f]{64}$/;

export const ALLOWED_SESSION_ENTRY_KEYS = Object.freeze([
  "participantCode",
  "sessionId",
  "sequenceNumber",
  "isPrimarySession",
  "evidenceProvenance",
  "protocolId",
  "protocolVersion",
  "protocolFingerprint",
  "explicitConsent",
  "freeTextFeedbackConsent",
  "state",
  "stopReason",
  "createdAtIso",
  "consentAtIso",
  "endedAtIso",
  "recordedTaskCount",
  "safetyEventCount",
  "taskStates",
  "manualDurationOverrides"
]);

const ALLOWED_SESSION_ENTRY_KEY_SET = new Set(ALLOWED_SESSION_ENTRY_KEYS);
const ALLOWED_OVERRIDE_KEYS = new Set([
  "taskId",
  "measuredDurationMs",
  "overriddenDurationMs",
  "reason",
  "recordedAtIso"
]);
const VALID_SESSION_STATE_SET = new Set(Object.values(SESSION_STATES));
const VALID_TASK_STATE_SET = new Set(Object.values(TASK_STATES));

function isValidIsoTimestamp(v) {
  return typeof v === "string" && v.length >= 10 && !Number.isNaN(Date.parse(v));
}

/**
 * Strict allowlist-based validator for bundle v2.0.0 sessions[] entries (Phase 5G.2.5.1).
 * Rejects unknown/PII fields, invalid enums/types/protocol bindings, and inconsistent states.
 */
export function validateSessionRegistryEntry(entry, protocol, index = 0) {
  const errors = [];
  const prefix = `sessions[${index}]`;
  if (!isPlainObject(entry)) {
    return { valid: false, errors: [`${prefix}: expected a plain object.`] };
  }

  const keys = Object.keys(entry);
  for (const key of keys) {
    if (DANGEROUS_KEYS.has(key) || !ALLOWED_SESSION_ENTRY_KEY_SET.has(key)) {
      errors.push(`${prefix}: unsupported or prohibited field "${key}".`);
    }
  }

  for (const req of ALLOWED_SESSION_ENTRY_KEYS) {
    if (!(req in entry)) {
      errors.push(`${prefix}: missing required field "${req}".`);
    }
  }
  if (errors.length > 0) return { valid: false, errors };

  if (typeof entry.participantCode !== "string" || !entry.participantCode.trim() || /\s/.test(entry.participantCode) || entry.participantCode.length > 64) {
    errors.push(`${prefix}: invalid participantCode.`);
  }
  if (typeof entry.sessionId !== "string" || !entry.sessionId.trim() || /\s/.test(entry.sessionId) || entry.sessionId.length > 128) {
    errors.push(`${prefix}: invalid sessionId.`);
  }
  if (protocol && protocol.status !== "frozen" && entry.evidenceProvenance === "human_participant") {
    errors.push(`${prefix}: human_participant provenance prohibited while protocol status is '${protocol.status}'.`);
  }
  if (!Number.isInteger(entry.sequenceNumber) || entry.sequenceNumber < 1) {
    errors.push(`${prefix}: sequenceNumber must be a positive integer.`);
  }
  if (typeof entry.isPrimarySession !== "boolean") {
    errors.push(`${prefix}: isPrimarySession must be a strict boolean.`);
  }
  if (!VALID_PROVENANCES.includes(entry.evidenceProvenance)) {
    errors.push(`${prefix}: invalid evidenceProvenance.`);
  }
  if (
    entry.protocolId !== protocol.protocolId ||
    entry.protocolVersion !== protocol.version ||
    entry.protocolFingerprint !== protocol.fingerprint
  ) {
    errors.push(`${prefix}: protocol ID, version, or fingerprint mismatch.`);
  }
  if (typeof entry.explicitConsent !== "boolean") {
    errors.push(`${prefix}: explicitConsent must be a strict boolean.`);
  }
  if (typeof entry.freeTextFeedbackConsent !== "boolean") {
    errors.push(`${prefix}: freeTextFeedbackConsent must be a strict boolean.`);
  }
  if (!VALID_SESSION_STATE_SET.has(entry.state)) {
    errors.push(`${prefix}: invalid session state.`);
  }
  if (entry.stopReason !== null && (typeof entry.stopReason !== "string" || !entry.stopReason.trim() || entry.stopReason.length > 280)) {
    errors.push(`${prefix}: stopReason must be null or a non-empty string.`);
  }
  if (!isValidIsoTimestamp(entry.createdAtIso)) {
    errors.push(`${prefix}: createdAtIso must be a valid ISO timestamp.`);
  }
  if (entry.consentAtIso !== null && !isValidIsoTimestamp(entry.consentAtIso)) {
    errors.push(`${prefix}: consentAtIso must be null or a valid ISO timestamp.`);
  }
  if (entry.endedAtIso !== null && !isValidIsoTimestamp(entry.endedAtIso)) {
    errors.push(`${prefix}: endedAtIso must be null or a valid ISO timestamp.`);
  }
  if (!Number.isInteger(entry.recordedTaskCount) || entry.recordedTaskCount < 0) {
    errors.push(`${prefix}: recordedTaskCount must be a non-negative integer.`);
  }
  if (!Number.isInteger(entry.safetyEventCount) || entry.safetyEventCount < 0) {
    errors.push(`${prefix}: safetyEventCount must be a non-negative integer.`);
  }

  const protocolTaskIds = (protocol.tasks || []).map((t) => t.taskId);
  const protocolTaskSet = new Set(protocolTaskIds);

  if (!isPlainObject(entry.taskStates)) {
    errors.push(`${prefix}: taskStates must be a plain object.`);
  } else {
    for (const [tid, tState] of Object.entries(entry.taskStates)) {
      if (!protocolTaskSet.has(tid)) {
        errors.push(`${prefix}: unknown taskId "${tid}" in taskStates.`);
      }
      if (!VALID_TASK_STATE_SET.has(tState)) {
        errors.push(`${prefix}: invalid task state for "${tid}".`);
      }
    }
  }

  if (!Array.isArray(entry.manualDurationOverrides)) {
    errors.push(`${prefix}: manualDurationOverrides must be an array.`);
  } else {
    entry.manualDurationOverrides.forEach((ov, oi) => {
      if (!isPlainObject(ov)) {
        errors.push(`${prefix}.manualDurationOverrides[${oi}]: must be a plain object.`);
        return;
      }
      for (const k of Object.keys(ov)) {
        if (DANGEROUS_KEYS.has(k) || !ALLOWED_OVERRIDE_KEYS.has(k)) {
          errors.push(`${prefix}.manualDurationOverrides[${oi}]: unsupported field "${k}".`);
        }
      }
      if (!protocolTaskSet.has(ov.taskId)) {
        errors.push(`${prefix}.manualDurationOverrides[${oi}]: invalid taskId.`);
      }
      if (typeof ov.measuredDurationMs !== "number" || !Number.isFinite(ov.measuredDurationMs) || ov.measuredDurationMs < 0) {
        errors.push(`${prefix}.manualDurationOverrides[${oi}]: invalid measuredDurationMs.`);
      }
      if (typeof ov.overriddenDurationMs !== "number" || !Number.isFinite(ov.overriddenDurationMs) || ov.overriddenDurationMs < 0) {
        errors.push(`${prefix}.manualDurationOverrides[${oi}]: invalid overriddenDurationMs.`);
      }
      if (typeof ov.reason !== "string" || !ov.reason.trim() || ov.reason.length > 280) {
        errors.push(`${prefix}.manualDurationOverrides[${oi}]: invalid reason.`);
      }
      if (!isValidIsoTimestamp(ov.recordedAtIso)) {
        errors.push(`${prefix}.manualDurationOverrides[${oi}]: invalid recordedAtIso.`);
      }
    });
  }

  // State consistency checks
  if (entry.state === SESSION_STATES.COMPLETED) {
    if (entry.explicitConsent !== true) {
      errors.push(`${prefix}: COMPLETED session requires explicitConsent === true.`);
    }
    if (isPlainObject(entry.taskStates)) {
      for (const tid of protocolTaskIds) {
        const st = entry.taskStates[tid];
        if (st !== TASK_STATES.RECORDED && st !== TASK_STATES.SKIPPED) {
          errors.push(`${prefix}: COMPLETED session has incomplete task "${tid}" (state: ${String(st)}).`);
        }
      }
    }
  }
  if (entry.state === SESSION_STATES.CONSENT_DECLINED && (entry.explicitConsent !== false || entry.recordedTaskCount !== 0)) {
    errors.push(`${prefix}: CONSENT_DECLINED session cannot have explicitConsent or recorded tasks.`);
  }
  if (entry.explicitConsent === false && entry.recordedTaskCount > 0) {
    errors.push(`${prefix}: session without explicitConsent cannot have recordedTaskCount > 0.`);
  }

  return { valid: errors.length === 0, errors };
}

export class ExperimentSessionMachine {
  constructor({
    protocol,
    participantCode,
    sessionId,
    sequenceNumber = 1,
    isPrimarySession = true,
    evidenceProvenance = "simulated_run",
    appVersion = "7.0.0",
    clockFn = defaultMonotonicNow,
    wallClockFn = () => new Date().toISOString(),
    randomFn = Math.random
  }) {
    if (!protocol || !protocol.protocolId || !protocol.version || !protocol.fingerprint) {
      throw new Error("ExperimentSessionMachine requires a verified frozen protocol.");
    }
    const safeProv = VALID_PROVENANCES.includes(evidenceProvenance) ? evidenceProvenance : "simulated_run";
    if (safeProv === "human_participant" && protocol.status !== "frozen") {
      throw new Error(
        `Human participant activation is prohibited for non-frozen protocol (${protocol.protocolId}@${protocol.version}, status=${protocol.status}). Owner review and freeze approval required.`
      );
    }
    this.protocol = protocol;
    this.participantCode = participantCode;
    this.sessionId = sessionId;
    this.sequenceNumber = sequenceNumber;
    this.isPrimarySession = Boolean(isPrimarySession);
    this.evidenceProvenance = safeProv;
    this.provenanceLocked = false;
    this.appVersion = protocol.appVersion || appVersion;
    this._clockFn = clockFn;
    this._wallClockFn = wallClockFn;
    this._randomFn = randomFn;

    this.state = SESSION_STATES.AWAITING_CONSENT;
    this.explicitConsent = false;
    this.freeTextFeedbackConsent = false;
    this.createdAtIso = this._wallClockFn();
    this.consentAtIso = null;
    this.endedAtIso = null;

    this.taskOrder = protocol.tasks.map((t) => t.taskId);
    this.taskStates = Object.fromEntries(this.taskOrder.map((id) => [id, TASK_STATES.PENDING]));
    this.activeTaskId = null;
    this.taskStartedAtMono = null;
    this.taskAccumulatedMs = 0;
    this.frozenTaskDurationMs = null;
    this.reviewStartedAtMono = null;
    this.manualDurationOverrides = [];
    this.taskReopenEvents = [];

    this.completedTaskIds = new Set();
    this.records = [];
    this.safetyEvents = [];
    this.safetyEventIds = new Map(); // event object -> unique eventId
    this.stopReason = null;
    this.invalidatedByDeletion = false;
  }

  _transition(nextState) {
    if (this.invalidatedByDeletion) {
      throw new Error("Session was invalidated by participant deletion or reset.");
    }
    const allowed = ALLOWED_TRANSITIONS[this.state];
    if (!allowed || !allowed.has(nextState)) {
      throw new Error(`Invalid session state transition: ${this.state} -> ${nextState}`);
    }
    this.state = nextState;
    if (TERMINAL_STATES.has(nextState)) {
      this.endedAtIso = this._wallClockFn();
    }
    return this.state;
  }

  setEvidenceProvenance(nextProvenance) {
    if (!VALID_PROVENANCES.includes(nextProvenance)) {
      throw new Error(`Unsupported evidenceProvenance: ${String(nextProvenance)}`);
    }
    if (nextProvenance === "human_participant" && this.protocol.status !== "frozen") {
      throw new Error(
        `Human participant activation is prohibited for non-frozen protocol (${this.protocol.protocolId}@${this.protocol.version}, status=${this.protocol.status}). Owner review and freeze approval required.`
      );
    }
    if (this.provenanceLocked || this.explicitConsent || this.records.length > 0 || this.safetyEvents.length > 0) {
      throw new Error("Cannot change evidenceProvenance after consent, task recording, or safety event logging.");
    }
    if (
      (this.evidenceProvenance === "simulated_run" || this.evidenceProvenance === "developer_authored_synthetic_fixture") &&
      nextProvenance === "human_participant" &&
      this.state !== SESSION_STATES.AWAITING_CONSENT
    ) {
      throw new Error("A simulation or synthetic session cannot be upgraded to human_participant.");
    }
    this.evidenceProvenance = nextProvenance;
    return this.evidenceProvenance;
  }

  getNextExpectedTaskId() {
    for (const id of this.taskOrder) {
      if (this.taskStates[id] === TASK_STATES.PENDING) return id;
    }
    return null;
  }

  isWorkbenchUnlocked() {
    return (
      !this.invalidatedByDeletion &&
      this.explicitConsent &&
      this.state === SESSION_STATES.IN_PROGRESS &&
      Boolean(this.activeTaskId) &&
      this.taskStates[this.activeTaskId] === TASK_STATES.ACTIVE
    );
  }

  grantConsent({ freeTextFeedbackConsent = false } = {}) {
    if (typeof freeTextFeedbackConsent !== "boolean") {
      throw new Error("freeTextFeedbackConsent must be a strict boolean.");
    }
    this._transition(SESSION_STATES.READY);
    this.explicitConsent = true;
    this.freeTextFeedbackConsent = freeTextFeedbackConsent;
    this.provenanceLocked = true;
    this.consentAtIso = this._wallClockFn();
    return this.state;
  }

  declineConsent() {
    this._transition(SESSION_STATES.CONSENT_DECLINED);
    this.explicitConsent = false;
    this.freeTextFeedbackConsent = false;
    this.provenanceLocked = true;
    return this.state;
  }

  startTask(taskId, nowMono = this._clockFn()) {
    if (this.invalidatedByDeletion) {
      throw new Error("Session was invalidated by deletion.");
    }
    if (!this.explicitConsent) {
      throw new Error("Cannot start task without explicit participant consent.");
    }
    if (!this.taskOrder.includes(taskId)) {
      throw new Error(`Unknown taskId for active protocol: ${taskId}`);
    }
    if (this.activeTaskId !== null) {
      throw new Error(`Cannot start ${taskId}: task ${this.activeTaskId} is currently ${this.taskStates[this.activeTaskId]}.`);
    }
    if (this.taskStates[taskId] !== TASK_STATES.PENDING) {
      throw new Error(`Cannot restart task ${taskId} from state ${this.taskStates[taskId]}.`);
    }
    const nextExpected = this.getNextExpectedTaskId();
    if (nextExpected !== taskId) {
      throw new Error(`Protocol task order violation: expected ${nextExpected}, got ${taskId}.`);
    }

    if (this.state === SESSION_STATES.READY) {
      this._transition(SESSION_STATES.IN_PROGRESS);
    } else if (this.state !== SESSION_STATES.IN_PROGRESS) {
      throw new Error(`Cannot start task from session state ${this.state}`);
    }

    this.activeTaskId = taskId;
    this.taskStates[taskId] = TASK_STATES.ACTIVE;
    this.taskStartedAtMono = nowMono;
    this.taskAccumulatedMs = 0;
    this.frozenTaskDurationMs = null;
    this.reviewStartedAtMono = null;
    return { state: this.state, activeTaskId: this.activeTaskId, taskState: TASK_STATES.ACTIVE };
  }

  pauseTask(nowMono = this._clockFn()) {
    if (this.state !== SESSION_STATES.IN_PROGRESS || !this.activeTaskId || this.taskStates[this.activeTaskId] !== TASK_STATES.ACTIVE) {
      throw new Error(`Cannot pause task from session state ${this.state}`);
    }
    const delta = Math.max(0, nowMono - (this.taskStartedAtMono ?? nowMono));
    this.taskAccumulatedMs += delta;
    this.taskStartedAtMono = null;
    this.taskStates[this.activeTaskId] = TASK_STATES.PAUSED;
    this._transition(SESSION_STATES.TASK_PAUSED);
    return { state: this.state, elapsedMs: Math.round(this.taskAccumulatedMs) };
  }

  resumeTask(nowMono = this._clockFn()) {
    if (this.state !== SESSION_STATES.TASK_PAUSED || !this.activeTaskId || this.taskStates[this.activeTaskId] !== TASK_STATES.PAUSED) {
      throw new Error(`Cannot resume task from session state ${this.state}`);
    }
    this.taskStartedAtMono = nowMono;
    this.taskStates[this.activeTaskId] = TASK_STATES.ACTIVE;
    this._transition(SESSION_STATES.IN_PROGRESS);
    return { state: this.state, elapsedMs: Math.round(this.taskAccumulatedMs) };
  }

  /**
   * Freezes the participant task timer immediately so observer evaluation time
   * is NEVER included in the measured task duration.
   */
  finishTaskForReview(nowMono = this._clockFn()) {
    if (!this.activeTaskId || this.taskStates[this.activeTaskId] !== TASK_STATES.ACTIVE) {
      throw new Error("Cannot finish task for review: no active running task.");
    }
    const delta = Math.max(0, nowMono - (this.taskStartedAtMono ?? nowMono));
    this.taskAccumulatedMs += delta;
    this.taskStartedAtMono = null;
    this.frozenTaskDurationMs = Math.max(0, Math.round(this.taskAccumulatedMs));
    this.reviewStartedAtMono = nowMono;
    this.taskStates[this.activeTaskId] = TASK_STATES.AWAITING_OBSERVER_REVIEW;
    return {
      taskId: this.activeTaskId,
      taskState: TASK_STATES.AWAITING_OBSERVER_REVIEW,
      frozenDurationMs: this.frozenTaskDurationMs
    };
  }

  reopenTaskFromReview(nowMono = this._clockFn()) {
    if (this.invalidatedByDeletion) {
      throw new Error("Cannot reopen task: session was invalidated by deletion.");
    }
    if (this.state !== SESSION_STATES.IN_PROGRESS || !this.activeTaskId) {
      throw new Error("No task awaiting observer review to reopen.");
    }
    if (this.taskStates[this.activeTaskId] !== TASK_STATES.AWAITING_OBSERVER_REVIEW) {
      throw new Error(`Cannot reopen task ${this.activeTaskId} from state ${this.taskStates[this.activeTaskId]}.`);
    }
    const priorAccumulatedMs = Math.max(0, Math.round(this.taskAccumulatedMs));
    this.taskStates[this.activeTaskId] = TASK_STATES.ACTIVE;
    this.frozenTaskDurationMs = null;
    this.reviewStartedAtMono = null;
    this.taskStartedAtMono = nowMono;
    const reopenEvent = {
      taskId: this.activeTaskId,
      reopenedAtIso: this._wallClockFn(),
      priorAccumulatedMs
    };
    this.taskReopenEvents.push(reopenEvent);
    return {
      taskId: this.activeTaskId,
      taskState: TASK_STATES.ACTIVE,
      priorAccumulatedMs,
      reopenCount: this.taskReopenEvents.filter((e) => e.taskId === this.activeTaskId).length
    };
  }

  getElapsedMs(nowMono = this._clockFn()) {
    if (!this.activeTaskId) return 0;
    const tState = this.taskStates[this.activeTaskId];
    if (tState === TASK_STATES.AWAITING_OBSERVER_REVIEW && this.frozenTaskDurationMs !== null) {
      return this.frozenTaskDurationMs;
    }
    if (tState === TASK_STATES.PAUSED || this.taskStartedAtMono === null) {
      return Math.max(0, Math.round(this.taskAccumulatedMs));
    }
    return Math.max(0, Math.round(this.taskAccumulatedMs + Math.max(0, nowMono - this.taskStartedAtMono)));
  }

  recordTaskOutcome(
    {
      taskId,
      taskStatus,
      assistanceLevel = "L0_none",
      errorCategory = "none",
      comprehensionScore = null,
      structuredFeedback = null,
      durationMs = undefined,
      manualDurationOverrideReason = null,
      taskEvidence = null
    },
    validateRecordFn,
    nowMono = this._clockFn()
  ) {
    if (this.invalidatedByDeletion) {
      throw new Error("Cannot record task outcome: session was invalidated by deletion.");
    }
    if (TERMINAL_STATES.has(this.state) || !this.explicitConsent) {
      throw new Error(`Cannot record task outcome in state ${this.state}`);
    }
    if (!this.taskOrder.includes(taskId)) {
      throw new Error(`Unknown taskId: ${taskId}`);
    }

    const existingIdx = this.records.findIndex((r) => r.taskId === taskId);
    if (existingIdx >= 0 || this.taskStates[taskId] === TASK_STATES.RECORDED || this.taskStates[taskId] === TASK_STATES.SKIPPED) {
      throw new Error(`Task ${taskId} already recorded in session ${this.sessionId}; duplicate overwrite blocked.`);
    }

    const currentTaskState = this.taskStates[taskId];
    const isSkipOrMissing = taskStatus === "skipped" || taskStatus === "missing";
    const isStartedState =
      this.activeTaskId === taskId &&
      (currentTaskState === TASK_STATES.ACTIVE ||
        currentTaskState === TASK_STATES.PAUSED ||
        currentTaskState === TASK_STATES.AWAITING_OBSERVER_REVIEW);

    // Enforce task lifecycle integrity: cannot record completed/failed/aborted for a task that was never started!
    if (!isSkipOrMissing && !isStartedState) {
      throw new Error(
        `Cannot record "${taskStatus}" for ${taskId}: task was not started (current state: ${currentTaskState}).`
      );
    }

    // Enforce protocol order even for skipped/missing tasks
    if (isSkipOrMissing && !isStartedState) {
      if (this.activeTaskId !== null) {
        throw new Error(`Cannot mark ${taskId} as ${taskStatus} while ${this.activeTaskId} is active.`);
      }
      const nextExpected = this.getNextExpectedTaskId();
      if (nextExpected !== taskId) {
        throw new Error(`Protocol task order violation: expected ${nextExpected}, got ${taskId}.`);
      }
    }

    const taskDefForCriteria = this.protocol.tasks.find((t) => t.taskId === taskId);
    const requiredEvidence = taskDefForCriteria?.objectiveCompletionCriteria?.requiredEvidence;
    if (
      Array.isArray(requiredEvidence) &&
      requiredEvidence.length > 0 &&
      (taskStatus === "completed" || taskStatus === "completed_with_assistance")
    ) {
      const evFlags =
        taskEvidence && typeof taskEvidence === "object" && !Array.isArray(taskEvidence)
          ? taskEvidence
          : null;
      const missingEvidence = requiredEvidence.filter((key) => !evFlags || evFlags[key] !== true);
      if (missingEvidence.length > 0) {
        throw new Error(
          `Objective completion criteria not met for ${taskId}: missing ${missingEvidence.join(", ")}. Cannot record "${taskStatus}" without genuine SDK action evidence.`
        );
      }
    }

    const measuredDuration = isSkipOrMissing ? null : this.getElapsedMs(nowMono);
    let computedDuration = measuredDuration;

    if (durationMs !== undefined && durationMs !== null) {
      if (!Number.isFinite(durationMs) || durationMs < 0) {
        throw new Error("durationMs must be a non-negative finite number.");
      }
      computedDuration = Math.round(durationMs);
      if (!isSkipOrMissing && computedDuration !== measuredDuration) {
        this.manualDurationOverrides.push({
          taskId,
          measuredDurationMs: measuredDuration,
          overriddenDurationMs: computedDuration,
          reason: manualDurationOverrideReason || "observer_manual_entry",
          recordedAtIso: this._wallClockFn()
        });
      }
    }

    const unassistedCompletion = taskStatus === "completed" && assistanceLevel === "L0_none";
    const isComprehensionTask = this.protocol.tasks.some(
      (t) => t.taskId === taskId && t.comprehensionTask === true
    );
    const derivedEntailment =
      isComprehensionTask && comprehensionScore !== null && comprehensionScore !== undefined
        ? comprehensionScore === 2
        : null;

    const record = {
      schemaVersion: "1.0.0",
      participantCode: this.participantCode,
      protocolId: this.protocol.protocolId,
      protocolVersion: this.protocol.version,
      protocolFingerprint: this.protocol.fingerprint,
      sessionId: this.sessionId,
      sdkVersion: this.protocol.sdkVersion,
      appVersion: this.appVersion,
      taskId,
      taskStatus,
      unassistedCompletion,
      assistanceLevel,
      durationMs: computedDuration,
      errorCategory,
      comprehensionScore: isComprehensionTask ? comprehensionScore : null,
      conditionalEntailmentUnderstood: derivedEntailment,
      explicitConsent: this.explicitConsent,
      freeTextFeedbackConsent: this.freeTextFeedbackConsent,
      structuredFeedback: this.freeTextFeedbackConsent
        ? structuredFeedback
        : this.protocol.protocolId === "sade-track-a-participant-experience" &&
            structuredFeedback &&
            typeof structuredFeedback === "object" &&
            !Array.isArray(structuredFeedback)
          ? {
              usabilityRating: structuredFeedback.usabilityRating ?? null,
              ...(typeof structuredFeedback.usabilityDeclined === "boolean"
                ? { usabilityDeclined: structuredFeedback.usabilityDeclined }
                : {}),
              clarityTag: structuredFeedback.clarityTag ?? null,
              frictionCategory: structuredFeedback.frictionCategory ?? null,
              shortNote: null
            }
          : null,
      evidenceProvenance: this.evidenceProvenance
    };

    // Atomic validation before mutating machine state
    if (typeof validateRecordFn === "function") {
      const check = validateRecordFn(record, this.protocol);
      if (!check.valid) {
        throw new Error(`Schema validation rejected record: ${check.errors.join(" | ")}`);
      }
    }

    if (this.state === SESSION_STATES.READY) {
      this._transition(SESSION_STATES.IN_PROGRESS);
    } else if (this.state === SESSION_STATES.TASK_PAUSED) {
      this._transition(SESSION_STATES.IN_PROGRESS);
    }

    this.records.push(record);
    this.completedTaskIds.add(taskId);
    this.taskStates[taskId] = isSkipOrMissing ? TASK_STATES.SKIPPED : TASK_STATES.RECORDED;

    if (this.activeTaskId === taskId) {
      this.activeTaskId = null;
      this.taskStartedAtMono = null;
      this.taskAccumulatedMs = 0;
      this.frozenTaskDurationMs = null;
      this.reviewStartedAtMono = null;
    }

    return record;
  }

  completeSession() {
    if (this.state !== SESSION_STATES.IN_PROGRESS) {
      throw new Error(`Cannot complete session from state ${this.state}`);
    }
    if (this.activeTaskId !== null) {
      throw new Error(`Cannot complete session while task ${this.activeTaskId} is still open.`);
    }
    const missingTasks = this.taskOrder.filter(
      (id) => this.taskStates[id] !== TASK_STATES.RECORDED && this.taskStates[id] !== TASK_STATES.SKIPPED
    );
    if (missingTasks.length > 0) {
      throw new Error(
        `Cannot complete session with unrecorded tasks: ${missingTasks.join(", ")}. Record or explicitly mark them skipped/missing first.`
      );
    }
    this._transition(SESSION_STATES.COMPLETED);
    return this.state;
  }

  withdraw(reason = "participant_requested_withdrawal") {
    this._transition(SESSION_STATES.WITHDRAWN);
    this.stopReason = reason;
    if (this.activeTaskId) {
      this.taskStates[this.activeTaskId] = TASK_STATES.WITHDRAWN;
    }
    this.activeTaskId = null;
    this.taskStartedAtMono = null;
    this.frozenTaskDurationMs = null;
    return this.state;
  }

  triggerSafetyStop(
    { eventType, severity = "critical", taskId = null },
    validateSafetyEventFn
  ) {
    if (this.invalidatedByDeletion) {
      throw new Error("Cannot log safety event on deleted session.");
    }
    const event = {
      schemaVersion: "1.0.0",
      participantCode: this.participantCode,
      protocolId: this.protocol.protocolId,
      protocolVersion: this.protocol.version,
      protocolFingerprint: this.protocol.fingerprint,
      sessionId: this.sessionId,
      taskId: taskId || this.activeTaskId || null,
      eventType,
      severity,
      explicitConsent: this.explicitConsent,
      evidenceProvenance: this.evidenceProvenance
    };

    if (typeof validateSafetyEventFn === "function") {
      const check = validateSafetyEventFn(event, this.protocol);
      if (!check.valid) {
        throw new Error(`Safety event validation failed: ${check.errors.join(" | ")}`);
      }
    }

    const eventId = generateUniqueId("sev", Date.now(), this._randomFn);
    this.safetyEventIds.set(event, eventId);
    this.safetyEvents.push(event);
    this.provenanceLocked = true;

    if (!TERMINAL_STATES.has(this.state) && this.state !== SESSION_STATES.AWAITING_CONSENT) {
      if (this.activeTaskId) {
        this.taskStates[this.activeTaskId] = TASK_STATES.SAFETY_STOPPED;
      }
      this._transition(SESSION_STATES.SAFETY_STOPPED);
      this.stopReason = `safety_stop:${eventType}`;
      this.activeTaskId = null;
      this.taskStartedAtMono = null;
      this.frozenTaskDurationMs = null;
    }
    return { event, eventId };
  }

  toSessionRegistryEntry() {
    return {
      participantCode: this.participantCode,
      sessionId: this.sessionId,
      sequenceNumber: this.sequenceNumber,
      isPrimarySession: this.isPrimarySession,
      evidenceProvenance: this.evidenceProvenance,
      protocolId: this.protocol.protocolId,
      protocolVersion: this.protocol.version,
      protocolFingerprint: this.protocol.fingerprint,
      explicitConsent: this.explicitConsent,
      freeTextFeedbackConsent: this.freeTextFeedbackConsent,
      state: this.state,
      stopReason: this.stopReason,
      createdAtIso: this.createdAtIso,
      consentAtIso: this.consentAtIso,
      endedAtIso: this.endedAtIso,
      recordedTaskCount: this.records.length,
      safetyEventCount: this.safetyEvents.length,
      taskStates: { ...this.taskStates },
      manualDurationOverrides: [...this.manualDurationOverrides]
    };
  }
}

/**
 * Multi-participant local experiment store with:
 *   - Persistent versioned session registry (bundleSchemaVersion "2.0.0")
 *   - Primary session lock persistence across reloads (never silently promotes retry to primary)
 *   - Safety event idempotency by unique eventId
 *   - Safe bundle inspection, conflict-checked merge, atomic confirmed replace
 *   - Deletion tombstones preventing stale active sessions from re-creating deleted records
 */
export class ResearchConsoleStore {
  constructor(protocol, { studySeriesId = null } = {}) {
    if (!protocol) throw new Error("ResearchConsoleStore requires an active protocol.");
    this.protocol = protocol;
    this.studySeriesId = studySeriesId || generateUniqueId("series");
    this.storageRevision = 0;
    this.records = [];
    this.safetyEvents = [];
    this.safetyEventRegistry = []; // [{ eventId, event }]
    this.sessions = [];
    this.primarySessionByParticipant = {};
    this.sessionSequenceByParticipant = {};
    this.deletedParticipants = new Set();
    this.deletedSessionIds = new Set();
    this.deletedParticipantHashes = new Set();
    this.deletedSessionHashes = new Set();
  }

  isParticipantDeleted(participantCode) {
    if (!participantCode) return false;
    return (
      this.deletedParticipants.has(participantCode) ||
      this.deletedParticipantHashes.has(tombstoneHash("participant", participantCode))
    );
  }

  isSessionDeleted(sessionId) {
    if (!sessionId) return false;
    return (
      this.deletedSessionIds.has(sessionId) ||
      this.deletedSessionHashes.has(tombstoneHash("session", sessionId))
    );
  }

  allocateSession(participantCode, nowMs = Date.now(), randomFn = Math.random) {
    const nextSeq = (this.sessionSequenceByParticipant[participantCode] || 0) + 1;
    this.sessionSequenceByParticipant[participantCode] = nextSeq;
    const sessionId = generateOrderedSessionId(nextSeq, nowMs, randomFn);
    let isPrimarySession = false;
    if (nextSeq === 1 && !this.primarySessionByParticipant[participantCode]) {
      this.primarySessionByParticipant[participantCode] = sessionId;
      isPrimarySession = true;
    } else if (this.primarySessionByParticipant[participantCode] === sessionId) {
      isPrimarySession = true;
    }
    return {
      sessionId,
      sequenceNumber: nextSeq,
      isPrimarySession
    };
  }

  commitSession(machine) {
    if (
      machine.invalidatedByDeletion ||
      this.isParticipantDeleted(machine.participantCode) ||
      this.isSessionDeleted(machine.sessionId)
    ) {
      return { committedRecords: 0, committedSafetyEvents: 0, ignoredDeleted: true };
    }

    // Declined consent creates ZERO personal experiment records
    if (machine.state === SESSION_STATES.CONSENT_DECLINED) {
      return { committedRecords: 0, committedSafetyEvents: 0, ignoredDeclined: true };
    }

    // Lock primary session only when sequence === 1 (never silently promote a retry to primary)
    if (
      machine.explicitConsent &&
      machine.sequenceNumber === 1 &&
      !this.primarySessionByParticipant[machine.participantCode]
    ) {
      this.primarySessionByParticipant[machine.participantCode] = machine.sessionId;
    }

    let committedRecords = 0;
    for (const rec of machine.records) {
      const exists = this.records.some(
        (r) =>
          r.participantCode === rec.participantCode &&
          r.sessionId === rec.sessionId &&
          r.taskId === rec.taskId
      );
      if (!exists) {
        this.records.push(rec);
        committedRecords += 1;
      }
    }

    let committedSafetyEvents = 0;
    for (const ev of machine.safetyEvents) {
      const eventId = machine.safetyEventIds.get(ev) || generateUniqueId("sev");
      machine.safetyEventIds.set(ev, eventId);
      const alreadyTracked = this.safetyEventRegistry.some((entry) => entry.eventId === eventId);
      if (!alreadyTracked) {
        this.safetyEventRegistry.push({ eventId, event: ev });
        this.safetyEvents.push(ev);
        committedSafetyEvents += 1;
      }
    }

    // Upsert persistent session lifecycle entry whenever consent was granted or a safety event occurred
    if (machine.explicitConsent || machine.safetyEvents.length > 0) {
      const entry = machine.toSessionRegistryEntry();
      const idx = this.sessions.findIndex((s) => s.sessionId === entry.sessionId);
      if (idx >= 0) this.sessions[idx] = entry;
      else this.sessions.push(entry);
    }

    this.storageRevision += 1;
    return { committedRecords, committedSafetyEvents };
  }

  deleteParticipant(participantCode, { preserveSafetyEvents = true, activeMachine = null } = {}) {
    const beforeRecords = this.records.length;
    const beforeSessions = this.sessions.length;
    const participantSessionIds = new Set(
      this.sessions.filter((s) => s.participantCode === participantCode).map((s) => s.sessionId)
    );
    for (const r of this.records) {
      if (r.participantCode === participantCode) participantSessionIds.add(r.sessionId);
    }
    if (activeMachine && activeMachine.participantCode === participantCode) {
      participantSessionIds.add(activeMachine.sessionId);
      activeMachine.invalidatedByDeletion = true;
    }

    this.deletedParticipants.add(participantCode);
    this.deletedParticipantHashes.add(tombstoneHash("participant", participantCode));
    for (const sid of participantSessionIds) {
      this.deletedSessionIds.add(sid);
      this.deletedSessionHashes.add(tombstoneHash("session", sid));
    }

    this.records = this.records.filter((r) => r.participantCode !== participantCode);
    this.sessions = this.sessions.filter((s) => s.participantCode !== participantCode);
    delete this.primarySessionByParticipant[participantCode];
    delete this.sessionSequenceByParticipant[participantCode];

    if (!preserveSafetyEvents) {
      this.safetyEventRegistry = this.safetyEventRegistry.filter(
        (e) => e.event.participantCode !== participantCode
      );
      this.safetyEvents = this.safetyEventRegistry.map((e) => e.event);
    }

    this.storageRevision += 1;
    return {
      removedRecords: beforeRecords - this.records.length,
      removedSessions: beforeSessions - this.sessions.length,
      preservedSafetyEvents: this.safetyEvents.filter((e) => e.participantCode === participantCode).length
    };
  }

  resetAll({ activeMachine = null, newStudySeries = true } = {}) {
    if (activeMachine) {
      activeMachine.invalidatedByDeletion = true;
    }
    this.records = [];
    this.safetyEvents = [];
    this.safetyEventRegistry = [];
    this.sessions = [];
    this.primarySessionByParticipant = {};
    this.sessionSequenceByParticipant = {};
    this.deletedParticipants.clear();
    this.deletedSessionIds.clear();
    this.deletedParticipantHashes.clear();
    this.deletedSessionHashes.clear();
    if (newStudySeries) {
      this.studySeriesId = generateUniqueId("series");
    }
    this.storageRevision += 1;
  }

  exportBundle() {
    return {
      bundleSchemaVersion: BUNDLE_SCHEMA_VERSION,
      studySeriesId: this.studySeriesId,
      storageRevision: this.storageRevision,
      exportedAt: new Date().toISOString(),
      protocol: {
        protocolId: this.protocol.protocolId,
        version: this.protocol.version,
        fingerprint: this.protocol.fingerprint,
        status: this.protocol.status
      },
      primarySessionByParticipant: { ...this.primarySessionByParticipant },
      sessionSequenceByParticipant: { ...this.sessionSequenceByParticipant },
      sessions: this.sessions.map((s) => ({
        ...s,
        taskStates: { ...s.taskStates },
        manualDurationOverrides: Array.isArray(s.manualDurationOverrides)
          ? s.manualDurationOverrides.map((ov) => ({ ...ov }))
          : []
      })),
      records: [...this.records],
      safetyEvents: [...this.safetyEvents],
      safetyEventIds: this.safetyEventRegistry.map((e) => e.eventId),
      deletionTombstones: {
        participantCodeHashes: Array.from(this.deletedParticipantHashes).sort(),
        sessionIdHashes: Array.from(this.deletedSessionHashes).sort()
      }
    };
  }

  /**
   * Read-only inspection and validation of an incoming bundle without mutating store state.
   */
  inspectBundle(bundle, validateDatasetFn) {
    const errors = [];
    const warnings = [];
    if (!isPlainObject(bundle)) {
      return { valid: false, errors: ["Invalid bundle: expected a JSON object."], warnings, summary: null };
    }
    const schemaVersion = bundle.bundleSchemaVersion || "1.0.0";
    if (schemaVersion !== "1.0.0" && schemaVersion !== "2.0.0") {
      errors.push(`Unsupported bundleSchemaVersion: ${String(schemaVersion)}`);
    }
    if (
      !bundle.protocol ||
      bundle.protocol.protocolId !== this.protocol.protocolId ||
      bundle.protocol.version !== this.protocol.version ||
      bundle.protocol.fingerprint !== this.protocol.fingerprint
    ) {
      errors.push("Bundle protocol ID, version, or fingerprint does not match active protocol.");
    }
    if (!Array.isArray(bundle.records)) {
      errors.push("Bundle must contain a records array.");
    }
    if (!Array.isArray(bundle.safetyEvents)) {
      errors.push("Bundle must explicitly contain a safetyEvents array (missing safetyEvents cannot be assumed empty).");
    }
    if (schemaVersion === "2.0.0" && !Array.isArray(bundle.sessions)) {
      errors.push("Bundle v2.0.0 must contain a sessions array.");
    }
    if (bundle.sessions !== undefined && !Array.isArray(bundle.sessions)) {
      errors.push("Bundle sessions field must be an array when present.");
    }
    if (bundle.primarySessionByParticipant !== undefined && !isPlainObject(bundle.primarySessionByParticipant)) {
      errors.push("Bundle primarySessionByParticipant must be a plain object when present.");
    }
    if (bundle.sessionSequenceByParticipant !== undefined && !isPlainObject(bundle.sessionSequenceByParticipant)) {
      errors.push("Bundle sessionSequenceByParticipant must be a plain object when present.");
    }
    if (errors.length > 0) {
      return { valid: false, errors, warnings, summary: null };
    }

    if (schemaVersion === "1.0.0" && !Array.isArray(bundle.sessions)) {
      warnings.push("Legacy bundle v1.0.0 does not include session lifecycle records; unknown lifecycle fields will not be fabricated.");
    }

    // Validate safetyEventIds strict 1:1 pairing & uniqueness when present
    const incomingSafetyIds = bundle.safetyEventIds;
    if (incomingSafetyIds !== undefined) {
      if (!Array.isArray(incomingSafetyIds)) {
        errors.push("Bundle safetyEventIds must be an array when present.");
      } else {
        if (incomingSafetyIds.length !== bundle.safetyEvents.length) {
          errors.push(
            `Bundle safetyEventIds length (${incomingSafetyIds.length}) must match safetyEvents length (${bundle.safetyEvents.length}).`
          );
        }
        const seenEvIds = new Set();
        incomingSafetyIds.forEach((evId, idx) => {
          if (typeof evId !== "string" || !evId.trim() || /\s/.test(evId)) {
            errors.push(`safetyEventIds[${idx}] must be a non-empty string without whitespace.`);
          } else if (seenEvIds.has(evId)) {
            errors.push(`Duplicate safetyEventId inside bundle: ${evId}`);
          } else {
            seenEvIds.add(evId);
          }
        });
      }
    }

    // Validate deletionTombstones structure when present
    if (bundle.deletionTombstones !== undefined) {
      if (!isPlainObject(bundle.deletionTombstones)) {
        errors.push("Bundle deletionTombstones must be a plain object when present.");
      } else {
        const pHashes = bundle.deletionTombstones.participantCodeHashes;
        const sHashes = bundle.deletionTombstones.sessionIdHashes;
        if (pHashes !== undefined && (!Array.isArray(pHashes) || pHashes.some((h) => typeof h !== "string" || !TOMBSTONE_HASH_RE.test(h)))) {
          errors.push("deletionTombstones.participantCodeHashes must be an array of sha256 hashes.");
        }
        if (sHashes !== undefined && (!Array.isArray(sHashes) || sHashes.some((h) => typeof h !== "string" || !TOMBSTONE_HASH_RE.test(h)))) {
          errors.push("deletionTombstones.sessionIdHashes must be an array of sha256 hashes.");
        }
      }
    }

    // Validate sessions[] with strict allowlist schema + uniqueness + referential integrity
    const incomingSessionsById = new Map();
    if (Array.isArray(bundle.sessions)) {
      bundle.sessions.forEach((s, idx) => {
        const res = validateSessionRegistryEntry(s, this.protocol, idx);
        if (!res.valid) {
          errors.push(...res.errors);
          return;
        }
        if (incomingSessionsById.has(s.sessionId)) {
          errors.push(`Duplicate sessionId in bundle.sessions: ${s.sessionId}`);
          return;
        }
        incomingSessionsById.set(s.sessionId, s);
      });
    }

    // Referential integrity: records <-> sessions, primarySessionByParticipant <-> sessions
    if (incomingSessionsById.size > 0) {
      for (const rec of bundle.records) {
        if (rec && typeof rec === "object" && incomingSessionsById.has(rec.sessionId)) {
          const sess = incomingSessionsById.get(rec.sessionId);
          if (sess.participantCode !== rec.participantCode) {
            errors.push(`Referential mismatch: record sessionId ${rec.sessionId} participantCode differs from sessions[].`);
          }
          if (sess.evidenceProvenance !== rec.evidenceProvenance) {
            errors.push(`Referential mismatch: record sessionId ${rec.sessionId} evidenceProvenance differs from sessions[].`);
          }
        }
      }
    }

    const incomingPrimary =
      bundle.primarySessionByParticipant && isPlainObject(bundle.primarySessionByParticipant)
        ? bundle.primarySessionByParticipant
        : {};
    for (const [pCode, sid] of Object.entries(incomingPrimary)) {
      if (DANGEROUS_KEYS.has(pCode) || !pCode.trim() || /\s/.test(pCode)) {
        errors.push(`Invalid participantCode key in primarySessionByParticipant.`);
      } else if (typeof sid !== "string" || !sid.trim() || /\s/.test(sid)) {
        errors.push(`Invalid sessionId in primarySessionByParticipant for ${pCode}.`);
      } else if (incomingSessionsById.has(sid) && incomingSessionsById.get(sid).participantCode !== pCode) {
        errors.push(`Referential mismatch: primarySessionByParticipant[${pCode}] points to session owned by another participant.`);
      }
    }

    if (errors.length > 0) {
      return { valid: false, errors, warnings, summary: null };
    }

    const check = validateDatasetFn(bundle.records, this.protocol, { safetyEvents: bundle.safetyEvents });
    if (!check.valid) {
      return {
        valid: false,
        errors: [`Schema validation failed: ${check.errors.join("; ")}`],
        warnings,
        summary: null
      };
    }

    // Check conflicts against existing records, sessions, primary locks, provenance, safety events, and deletion tombstones
    const recordConflicts = [];
    let identicalRecordCount = 0;
    let newRecordCount = 0;
    for (const rec of bundle.records) {
      const existing = this.records.find(
        (r) =>
          r.participantCode === rec.participantCode &&
          r.sessionId === rec.sessionId &&
          r.taskId === rec.taskId
      );
      if (existing) {
        if (stableRecordEqual(existing, rec)) identicalRecordCount += 1;
        else recordConflicts.push(`${rec.participantCode}/${rec.sessionId}/${rec.taskId}`);
      } else {
        newRecordCount += 1;
      }
    }

    const sessionConflicts = [];
    if (Array.isArray(bundle.sessions)) {
      for (const s of bundle.sessions) {
        const existing = this.sessions.find((es) => es.sessionId === s.sessionId);
        if (existing && !stableRecordEqual(existing, s)) {
          sessionConflicts.push(`${s.sessionId} (${s.participantCode})`);
        }
      }
    }

    const primaryConflicts = [];
    for (const [pCode, sid] of Object.entries(incomingPrimary)) {
      if (this.primarySessionByParticipant[pCode] && this.primarySessionByParticipant[pCode] !== sid) {
        primaryConflicts.push(`${pCode}: existing=${this.primarySessionByParticipant[pCode]} vs incoming=${sid}`);
      }
    }

    const provenanceConflicts = [];
    const existingProvByParticipant = new Map();
    for (const r of this.records) existingProvByParticipant.set(r.participantCode, r.evidenceProvenance);
    for (const s of this.sessions) existingProvByParticipant.set(s.participantCode, s.evidenceProvenance);
    for (const r of bundle.records) {
      const prevProv = existingProvByParticipant.get(r.participantCode);
      if (prevProv && prevProv !== r.evidenceProvenance) {
        provenanceConflicts.push(`${r.participantCode}: existing=${prevProv} vs incoming=${r.evidenceProvenance}`);
      }
    }
    if (Array.isArray(bundle.sessions)) {
      for (const s of bundle.sessions) {
        const prevProv = existingProvByParticipant.get(s.participantCode);
        if (prevProv && prevProv !== s.evidenceProvenance) {
          const msg = `${s.participantCode}: existing=${prevProv} vs incoming=${s.evidenceProvenance}`;
          if (!provenanceConflicts.includes(msg)) provenanceConflicts.push(msg);
        }
      }
    }

    // Safety event eventId collision check: same eventId + identical content = idempotent; different content = conflict
    const safetyEventConflicts = [];
    const idsList = Array.isArray(bundle.safetyEventIds) ? bundle.safetyEventIds : [];
    bundle.safetyEvents.forEach((ev, idx) => {
      const evId = idsList[idx] || null;
      if (evId) {
        const existing = this.safetyEventRegistry.find((e) => e.eventId === evId);
        if (existing && !stableRecordEqual(existing.event, ev)) {
          safetyEventConflicts.push(`${evId}: existing=${existing.event.eventType} vs incoming=${ev.eventType}`);
        }
      }
    });

    // Deletion tombstone resurrection check (blocks re-importing previously deleted participants/sessions via merge)
    const deletedResurrectionConflicts = [];
    const seenResurrected = new Set();
    const checkDeleted = (pCode, sid) => {
      if (pCode && this.isParticipantDeleted(pCode) && !seenResurrected.has(`p:${pCode}`)) {
        seenResurrected.add(`p:${pCode}`);
        deletedResurrectionConflicts.push(`Deleted participant cannot be resurrected via merge: ${pCode}`);
      }
      if (sid && this.isSessionDeleted(sid) && !seenResurrected.has(`s:${sid}`)) {
        seenResurrected.add(`s:${sid}`);
        deletedResurrectionConflicts.push(`Deleted session cannot be resurrected via merge: ${sid}`);
      }
    };
    for (const rec of bundle.records) checkDeleted(rec.participantCode, rec.sessionId);
    if (Array.isArray(bundle.sessions)) {
      for (const s of bundle.sessions) checkDeleted(s.participantCode, s.sessionId);
    }
    for (const [pCode, sid] of Object.entries(incomingPrimary)) checkDeleted(pCode, sid);

    return {
      valid: true,
      errors: [],
      warnings,
      conflicts: {
        recordConflicts,
        sessionConflicts,
        primaryConflicts,
        provenanceConflicts,
        safetyEventConflicts,
        deletedResurrectionConflicts,
        hasConflicts:
          recordConflicts.length > 0 ||
          sessionConflicts.length > 0 ||
          primaryConflicts.length > 0 ||
          provenanceConflicts.length > 0 ||
          safetyEventConflicts.length > 0 ||
          deletedResurrectionConflicts.length > 0
      },
      summary: {
        bundleSchemaVersion: schemaVersion,
        existingRecords: this.records.length,
        incomingRecords: bundle.records.length,
        newRecordCount,
        identicalRecordCount,
        existingSafetyEvents: this.safetyEvents.length,
        incomingSafetyEvents: bundle.safetyEvents.length,
        existingSessions: this.sessions.length,
        incomingSessions: Array.isArray(bundle.sessions) ? bundle.sessions.length : 0
      }
    };
  }

  /**
   * Conflict-checked, idempotent merge. Never deletes existing safety events,
   * never resurrects deleted participants, and never mutates state on error.
   */
  mergeBundle(bundle, validateDatasetFn) {
    const inspection = this.inspectBundle(bundle, validateDatasetFn);
    if (!inspection.valid) {
      throw new Error(inspection.errors.join(" "));
    }
    if (inspection.conflicts.hasConflicts) {
      const parts = [
        ...inspection.conflicts.recordConflicts.map((c) => `Record conflict: ${c}`),
        ...inspection.conflicts.sessionConflicts.map((c) => `Session conflict: ${c}`),
        ...inspection.conflicts.primaryConflicts.map((c) => `Primary session conflict: ${c}`),
        ...inspection.conflicts.provenanceConflicts.map((c) => `Provenance conflict: ${c}`),
        ...inspection.conflicts.safetyEventConflicts.map((c) => `Safety event conflict: ${c}`),
        ...inspection.conflicts.deletedResurrectionConflicts.map((c) => `Deletion tombstone conflict: ${c}`)
      ];
      throw new Error(`Merge rejected due to conflicts: ${parts.join("; ")}`);
    }

    let addedRecords = 0;
    for (const rec of bundle.records) {
      const exists = this.records.some(
        (r) =>
          r.participantCode === rec.participantCode &&
          r.sessionId === rec.sessionId &&
          r.taskId === rec.taskId
      );
      if (!exists) {
        this.records.push(rec);
        addedRecords += 1;
      }
    }

    let addedSafetyEvents = 0;
    const incomingIds = Array.isArray(bundle.safetyEventIds) ? bundle.safetyEventIds : [];
    bundle.safetyEvents.forEach((ev, idx) => {
      const evId = incomingIds[idx] || null;
      const alreadyExists = evId
        ? this.safetyEventRegistry.some((e) => e.eventId === evId && stableRecordEqual(e.event, ev))
        : this.safetyEventRegistry.some((e) => stableRecordEqual(e.event, ev));
      if (!alreadyExists) {
        const finalId = evId || generateUniqueId("sev");
        this.safetyEventRegistry.push({ eventId: finalId, event: ev });
        this.safetyEvents.push(ev);
        addedSafetyEvents += 1;
      }
    });

    if (bundle.primarySessionByParticipant && isPlainObject(bundle.primarySessionByParticipant)) {
      for (const [pCode, sid] of Object.entries(bundle.primarySessionByParticipant)) {
        if (!this.primarySessionByParticipant[pCode]) {
          this.primarySessionByParticipant[pCode] = sid;
        }
      }
    }

    if (bundle.sessionSequenceByParticipant && isPlainObject(bundle.sessionSequenceByParticipant)) {
      for (const [pCode, seq] of Object.entries(bundle.sessionSequenceByParticipant)) {
        if (Number.isInteger(seq) && seq > (this.sessionSequenceByParticipant[pCode] || 0)) {
          this.sessionSequenceByParticipant[pCode] = seq;
        }
      }
    }

    if (Array.isArray(bundle.sessions)) {
      for (const s of bundle.sessions) {
        const idx = this.sessions.findIndex((existing) => existing.sessionId === s.sessionId);
        if (idx === -1) {
          this.sessions.push({
            ...s,
            taskStates: { ...s.taskStates },
            manualDurationOverrides: Array.isArray(s.manualDurationOverrides)
              ? s.manualDurationOverrides.map((ov) => ({ ...ov }))
              : []
          });
        }
      }
    }

    if (bundle.deletionTombstones && isPlainObject(bundle.deletionTombstones)) {
      for (const h of bundle.deletionTombstones.participantCodeHashes || []) {
        this.deletedParticipantHashes.add(h);
      }
      for (const h of bundle.deletionTombstones.sessionIdHashes || []) {
        this.deletedSessionHashes.add(h);
      }
    }

    this.storageRevision += 1;
    return {
      mode: "merge",
      addedRecords,
      addedSafetyEvents,
      totalRecords: this.records.length,
      totalSafetyEvents: this.safetyEvents.length,
      warnings: inspection.warnings
    };
  }

  /**
   * Explicit-confirmed atomic replacement (authorized backup restore).
   * Validates completely before swapping state; restores deletionTombstones from backup.
   */
  replaceBundle(bundle, validateDatasetFn, { explicitReplaceConfirmed = false } = {}) {
    if (explicitReplaceConfirmed !== true) {
      throw new Error("Replacing existing store data requires explicitReplaceConfirmed: true.");
    }
    const inspection = this.inspectBundle(bundle, validateDatasetFn);
    if (!inspection.valid) {
      throw new Error(inspection.errors.join(" "));
    }

    const incomingIds = Array.isArray(bundle.safetyEventIds) ? bundle.safetyEventIds : [];
    const nextRegistry = bundle.safetyEvents.map((ev, idx) => ({
      eventId: incomingIds[idx] || generateUniqueId("sev"),
      event: ev
    }));

    this.records = [...bundle.records];
    this.safetyEventRegistry = nextRegistry;
    this.safetyEvents = nextRegistry.map((e) => e.event);
    this.sessions = Array.isArray(bundle.sessions)
      ? bundle.sessions.map((s) => ({
          ...s,
          taskStates: { ...s.taskStates },
          manualDurationOverrides: Array.isArray(s.manualDurationOverrides)
            ? s.manualDurationOverrides.map((ov) => ({ ...ov }))
            : []
        }))
      : [];
    this.primarySessionByParticipant =
      bundle.primarySessionByParticipant && isPlainObject(bundle.primarySessionByParticipant)
        ? { ...bundle.primarySessionByParticipant }
        : {};
    this.sessionSequenceByParticipant =
      bundle.sessionSequenceByParticipant && isPlainObject(bundle.sessionSequenceByParticipant)
        ? { ...bundle.sessionSequenceByParticipant }
        : {};
    this.deletedParticipants.clear();
    this.deletedSessionIds.clear();
    this.deletedParticipantHashes = new Set(bundle.deletionTombstones?.participantCodeHashes || []);
    this.deletedSessionHashes = new Set(bundle.deletionTombstones?.sessionIdHashes || []);

    if (bundle.studySeriesId) this.studySeriesId = bundle.studySeriesId;
    this.storageRevision = Number.isInteger(bundle.storageRevision)
      ? bundle.storageRevision + 1
      : this.storageRevision + 1;

    return {
      mode: "replace",
      importedRecords: this.records.length,
      importedSafetyEvents: this.safetyEvents.length,
      warnings: inspection.warnings
    };
  }

  /**
   * Safe default importBundle(): defaults to conflict-checked merge (never silently overwrites!).
   */
  importBundle(bundle, validateDatasetFn, options = {}) {
    if (options.mode === "replace") {
      return this.replaceBundle(bundle, validateDatasetFn, options);
    }
    return this.mergeBundle(bundle, validateDatasetFn);
  }
}
