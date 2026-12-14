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
      manualDurationOverrideReason = null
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
      structuredFeedback: this.freeTextFeedbackConsent ? structuredFeedback : null,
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
      this.deletedParticipants.has(machine.participantCode) ||
      this.deletedSessionIds.has(machine.sessionId)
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
    for (const sid of participantSessionIds) this.deletedSessionIds.add(sid);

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
      sessions: this.sessions.map((s) => ({ ...s, taskStates: { ...s.taskStates } })),
      records: [...this.records],
      safetyEvents: [...this.safetyEvents],
      safetyEventIds: this.safetyEventRegistry.map((e) => e.eventId)
    };
  }

  /**
   * Read-only inspection and validation of an incoming bundle without mutating store state.
   */
  inspectBundle(bundle, validateDatasetFn) {
    const errors = [];
    const warnings = [];
    if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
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
    if (errors.length > 0) {
      return { valid: false, errors, warnings, summary: null };
    }

    if (schemaVersion === "1.0.0" && !Array.isArray(bundle.sessions)) {
      warnings.push("Legacy bundle v1.0.0 does not include session lifecycle records; unknown lifecycle fields will not be fabricated.");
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

    // Check conflicts against existing records and primary session locks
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

    const primaryConflicts = [];
    const incomingPrimary =
      bundle.primarySessionByParticipant && typeof bundle.primarySessionByParticipant === "object"
        ? bundle.primarySessionByParticipant
        : {};
    for (const [pCode, sid] of Object.entries(incomingPrimary)) {
      if (this.primarySessionByParticipant[pCode] && this.primarySessionByParticipant[pCode] !== sid) {
        primaryConflicts.push(`${pCode}: existing=${this.primarySessionByParticipant[pCode]} vs incoming=${sid}`);
      }
    }

    const provenanceConflicts = [];
    const existingProvByParticipant = new Map();
    for (const r of this.records) existingProvByParticipant.set(r.participantCode, r.evidenceProvenance);
    for (const r of bundle.records) {
      const prevProv = existingProvByParticipant.get(r.participantCode);
      if (prevProv && prevProv !== r.evidenceProvenance) {
        provenanceConflicts.push(`${r.participantCode}: existing=${prevProv} vs incoming=${r.evidenceProvenance}`);
      }
    }

    return {
      valid: true,
      errors: [],
      warnings,
      conflicts: {
        recordConflicts,
        primaryConflicts,
        provenanceConflicts,
        hasConflicts:
          recordConflicts.length > 0 || primaryConflicts.length > 0 || provenanceConflicts.length > 0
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
   * Conflict-checked, idempotent merge. Never deletes existing safety events or mutates state on error.
   */
  mergeBundle(bundle, validateDatasetFn) {
    const inspection = this.inspectBundle(bundle, validateDatasetFn);
    if (!inspection.valid) {
      throw new Error(inspection.errors.join(" "));
    }
    if (inspection.conflicts.hasConflicts) {
      const parts = [
        ...inspection.conflicts.recordConflicts.map((c) => `Record conflict: ${c}`),
        ...inspection.conflicts.primaryConflicts.map((c) => `Primary session conflict: ${c}`),
        ...inspection.conflicts.provenanceConflicts.map((c) => `Provenance conflict: ${c}`)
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
        ? this.safetyEventRegistry.some((e) => e.eventId === evId)
        : this.safetyEventRegistry.some((e) => stableRecordEqual(e.event, ev));
      if (!alreadyExists) {
        const finalId = evId || generateUniqueId("sev");
        this.safetyEventRegistry.push({ eventId: finalId, event: ev });
        this.safetyEvents.push(ev);
        addedSafetyEvents += 1;
      }
    });

    if (bundle.primarySessionByParticipant && typeof bundle.primarySessionByParticipant === "object") {
      for (const [pCode, sid] of Object.entries(bundle.primarySessionByParticipant)) {
        if (!this.primarySessionByParticipant[pCode]) {
          this.primarySessionByParticipant[pCode] = sid;
        }
      }
    }

    if (bundle.sessionSequenceByParticipant && typeof bundle.sessionSequenceByParticipant === "object") {
      for (const [pCode, seq] of Object.entries(bundle.sessionSequenceByParticipant)) {
        if (Number.isInteger(seq) && seq > (this.sessionSequenceByParticipant[pCode] || 0)) {
          this.sessionSequenceByParticipant[pCode] = seq;
        }
      }
    }

    if (Array.isArray(bundle.sessions)) {
      for (const s of bundle.sessions) {
        const idx = this.sessions.findIndex((existing) => existing.sessionId === s.sessionId);
        if (idx === -1) this.sessions.push({ ...s });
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
   * Explicit-confirmed atomic replacement (backup restore). Validates completely before swapping state.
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
    this.sessions = Array.isArray(bundle.sessions) ? bundle.sessions.map((s) => ({ ...s })) : [];
    this.primarySessionByParticipant =
      bundle.primarySessionByParticipant && typeof bundle.primarySessionByParticipant === "object"
        ? { ...bundle.primarySessionByParticipant }
        : {};
    this.sessionSequenceByParticipant =
      bundle.sessionSequenceByParticipant && typeof bundle.sessionSequenceByParticipant === "object"
        ? { ...bundle.sessionSequenceByParticipant }
        : {};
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
