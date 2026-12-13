/**
 * SADE Research Console — Experimental Session State Machine & Store (Phase 5G.2)
 *
 * Pure ES module (browser + Node compatible, zero DOM dependencies).
 * Reuses the authoritative evaluation schema & analytics engine without duplicating logic.
 *
 * States:
 *   AWAITING_CONSENT -> CONSENT_DECLINED | READY
 *   READY            -> IN_PROGRESS | WITHDRAWN | SAFETY_STOPPED
 *   IN_PROGRESS      -> TASK_PAUSED | COMPLETED | WITHDRAWN | SAFETY_STOPPED
 *   TASK_PAUSED      -> IN_PROGRESS | WITHDRAWN | SAFETY_STOPPED
 *   COMPLETED        -> (terminal for session; new repeated session may be started cleanly)
 *   WITHDRAWN        -> (terminal; stops further data collection)
 *   SAFETY_STOPPED   -> (terminal; distinct from normal completion)
 */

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

export class ExperimentSessionMachine {
  constructor({
    protocol,
    participantCode,
    sessionId,
    evidenceProvenance = "human_participant",
    appVersion = "7.0.0"
  }) {
    if (!protocol || !protocol.protocolId || !protocol.version || !protocol.fingerprint) {
      throw new Error("ExperimentSessionMachine requires a verified frozen protocol.");
    }
    this.protocol = protocol;
    this.participantCode = participantCode;
    this.sessionId = sessionId;
    this.evidenceProvenance = evidenceProvenance;
    this.appVersion = protocol.appVersion || appVersion;

    this.state = SESSION_STATES.AWAITING_CONSENT;
    this.explicitConsent = false;
    this.freeTextFeedbackConsent = false;

    this.activeTaskId = null;
    this.taskStartedAtMs = null;
    this.taskAccumulatedMs = 0;
    this.completedTaskIds = new Set();
    this.records = [];
    this.safetyEvents = [];
    this.stopReason = null;
  }

  _transition(nextState) {
    const allowed = ALLOWED_TRANSITIONS[this.state];
    if (!allowed || !allowed.has(nextState)) {
      throw new Error(`Invalid session state transition: ${this.state} -> ${nextState}`);
    }
    this.state = nextState;
    return this.state;
  }

  grantConsent({ freeTextFeedbackConsent = false } = {}) {
    if (typeof freeTextFeedbackConsent !== "boolean") {
      throw new Error("freeTextFeedbackConsent must be a strict boolean.");
    }
    this._transition(SESSION_STATES.READY);
    this.explicitConsent = true;
    this.freeTextFeedbackConsent = freeTextFeedbackConsent;
    return this.state;
  }

  declineConsent() {
    this._transition(SESSION_STATES.CONSENT_DECLINED);
    this.explicitConsent = false;
    this.freeTextFeedbackConsent = false;
    return this.state;
  }

  startTask(taskId, nowMs = Date.now()) {
    if (!this.explicitConsent) {
      throw new Error("Cannot start task without explicit participant consent.");
    }
    const validTask = this.protocol.tasks.some((t) => t.taskId === taskId);
    if (!validTask) {
      throw new Error(`Unknown taskId for active protocol: ${taskId}`);
    }
    if (this.state === SESSION_STATES.READY) {
      this._transition(SESSION_STATES.IN_PROGRESS);
    } else if (this.state !== SESSION_STATES.IN_PROGRESS) {
      throw new Error(`Cannot start task from state ${this.state}`);
    }
    this.activeTaskId = taskId;
    this.taskStartedAtMs = nowMs;
    this.taskAccumulatedMs = 0;
    return { state: this.state, activeTaskId: this.activeTaskId };
  }

  pauseTask(nowMs = Date.now()) {
    if (this.state !== SESSION_STATES.IN_PROGRESS || !this.activeTaskId) {
      throw new Error(`Cannot pause task from state ${this.state}`);
    }
    const delta = Math.max(0, nowMs - (this.taskStartedAtMs ?? nowMs));
    this.taskAccumulatedMs += delta;
    this.taskStartedAtMs = null;
    this._transition(SESSION_STATES.TASK_PAUSED);
    return { state: this.state, elapsedMs: this.taskAccumulatedMs };
  }

  resumeTask(nowMs = Date.now()) {
    if (this.state !== SESSION_STATES.TASK_PAUSED || !this.activeTaskId) {
      throw new Error(`Cannot resume task from state ${this.state}`);
    }
    this.taskStartedAtMs = nowMs;
    this._transition(SESSION_STATES.IN_PROGRESS);
    return { state: this.state, elapsedMs: this.taskAccumulatedMs };
  }

  getElapsedMs(nowMs = Date.now()) {
    if (!this.activeTaskId) return 0;
    if (this.state === SESSION_STATES.TASK_PAUSED || this.taskStartedAtMs === null) {
      return Math.max(0, Math.round(this.taskAccumulatedMs));
    }
    return Math.max(0, Math.round(this.taskAccumulatedMs + Math.max(0, nowMs - this.taskStartedAtMs)));
  }

  recordTaskOutcome(
    {
      taskId,
      taskStatus,
      assistanceLevel = "L0_none",
      errorCategory = "none",
      comprehensionScore = null,
      structuredFeedback = null,
      durationMs = undefined
    },
    validateRecordFn,
    nowMs = Date.now()
  ) {
    if (TERMINAL_STATES.has(this.state) || !this.explicitConsent) {
      throw new Error(`Cannot record task outcome in state ${this.state}`);
    }
    if (this.state === SESSION_STATES.READY) {
      this._transition(SESSION_STATES.IN_PROGRESS);
    }

    const computedDuration =
      durationMs !== undefined
        ? durationMs
        : taskStatus === "skipped" || taskStatus === "missing"
        ? null
        : this.activeTaskId === taskId
        ? this.getElapsedMs(nowMs)
        : 0;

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

    if (typeof validateRecordFn === "function") {
      const check = validateRecordFn(record, this.protocol);
      if (!check.valid) {
        throw new Error(`Schema validation rejected record: ${check.errors.join(" | ")}`);
      }
    }

    const existingIdx = this.records.findIndex((r) => r.taskId === taskId);
    if (existingIdx >= 0) {
      throw new Error(`Task ${taskId} already recorded in session ${this.sessionId}; duplicate overwrite blocked.`);
    }

    this.records.push(record);
    this.completedTaskIds.add(taskId);
    if (this.activeTaskId === taskId) {
      this.activeTaskId = null;
      this.taskStartedAtMs = null;
      this.taskAccumulatedMs = 0;
      if (this.state === SESSION_STATES.TASK_PAUSED) {
        this._transition(SESSION_STATES.IN_PROGRESS);
      }
    }

    return record;
  }

  completeSession() {
    if (this.state !== SESSION_STATES.IN_PROGRESS) {
      throw new Error(`Cannot complete session from state ${this.state}`);
    }
    this.activeTaskId = null;
    this.taskStartedAtMs = null;
    this._transition(SESSION_STATES.COMPLETED);
    return this.state;
  }

  withdraw(reason = "participant_requested_withdrawal") {
    this._transition(SESSION_STATES.WITHDRAWN);
    this.stopReason = reason;
    this.activeTaskId = null;
    this.taskStartedAtMs = null;
    return this.state;
  }

  triggerSafetyStop(
    { eventType, severity = "critical", taskId = null },
    validateSafetyEventFn
  ) {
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

    this.safetyEvents.push(event);
    if (!TERMINAL_STATES.has(this.state) && this.state !== SESSION_STATES.AWAITING_CONSENT) {
      this._transition(SESSION_STATES.SAFETY_STOPPED);
      this.stopReason = `safety_stop:${eventType}`;
      this.activeTaskId = null;
      this.taskStartedAtMs = null;
    }
    return event;
  }
}

/**
 * Multi-participant local experiment store managing primary session locks,
 * repeated session isolation, validated bundle export/import, and deletion.
 */
export class ResearchConsoleStore {
  constructor(protocol) {
    if (!protocol) throw new Error("ResearchConsoleStore requires an active protocol.");
    this.protocol = protocol;
    this.records = [];
    this.safetyEvents = [];
    this.primarySessionByParticipant = {};
    this.sessionSequenceByParticipant = {};
  }

  allocateSession(participantCode, nowMs = Date.now(), randomFn = Math.random) {
    const nextSeq = (this.sessionSequenceByParticipant[participantCode] || 0) + 1;
    this.sessionSequenceByParticipant[participantCode] = nextSeq;
    const sessionId = generateOrderedSessionId(nextSeq, nowMs, randomFn);
    if (!this.primarySessionByParticipant[participantCode]) {
      this.primarySessionByParticipant[participantCode] = sessionId;
    }
    return {
      sessionId,
      sequenceNumber: nextSeq,
      isPrimarySession: this.primarySessionByParticipant[participantCode] === sessionId
    };
  }

  commitSession(machine) {
    if (machine.explicitConsent && !this.primarySessionByParticipant[machine.participantCode]) {
      this.primarySessionByParticipant[machine.participantCode] = machine.sessionId;
    }
    for (const rec of machine.records) {
      const exists = this.records.some(
        (r) =>
          r.participantCode === rec.participantCode &&
          r.sessionId === rec.sessionId &&
          r.taskId === rec.taskId
      );
      if (!exists) this.records.push(rec);
    }
    for (const ev of machine.safetyEvents) {
      this.safetyEvents.push(ev);
    }
  }

  deleteParticipant(participantCode, { preserveSafetyEvents = true } = {}) {
    const beforeCount = this.records.length;
    this.records = this.records.filter((r) => r.participantCode !== participantCode);
    delete this.primarySessionByParticipant[participantCode];
    delete this.sessionSequenceByParticipant[participantCode];
    if (!preserveSafetyEvents) {
      this.safetyEvents = this.safetyEvents.filter((e) => e.participantCode !== participantCode);
    }
    return beforeCount - this.records.length;
  }

  resetAll() {
    this.records = [];
    this.safetyEvents = [];
    this.primarySessionByParticipant = {};
    this.sessionSequenceByParticipant = {};
  }

  exportBundle() {
    return {
      bundleSchemaVersion: "1.0.0",
      exportedAt: new Date().toISOString(),
      protocol: {
        protocolId: this.protocol.protocolId,
        version: this.protocol.version,
        fingerprint: this.protocol.fingerprint,
        status: this.protocol.status
      },
      primarySessionByParticipant: { ...this.primarySessionByParticipant },
      records: [...this.records],
      safetyEvents: [...this.safetyEvents]
    };
  }

  importBundle(bundle, validateDatasetFn) {
    if (!bundle || typeof bundle !== "object" || Array.isArray(bundle)) {
      throw new Error("Invalid bundle: expected a JSON object.");
    }
    if (
      !bundle.protocol ||
      bundle.protocol.protocolId !== this.protocol.protocolId ||
      bundle.protocol.version !== this.protocol.version ||
      bundle.protocol.fingerprint !== this.protocol.fingerprint
    ) {
      throw new Error("Bundle protocol ID, version, or fingerprint does not match active protocol.");
    }
    const incomingRecords = Array.isArray(bundle.records) ? bundle.records : null;
    const incomingSafety = Array.isArray(bundle.safetyEvents) ? bundle.safetyEvents : [];
    if (!incomingRecords) {
      throw new Error("Bundle must contain a records array.");
    }
    const check = validateDatasetFn(incomingRecords, this.protocol, { safetyEvents: incomingSafety });
    if (!check.valid) {
      throw new Error(`Imported bundle failed schema validation: ${check.errors.join("; ")}`);
    }
    this.records = [...incomingRecords];
    this.safetyEvents = [...incomingSafety];
    this.primarySessionByParticipant =
      bundle.primarySessionByParticipant && typeof bundle.primarySessionByParticipant === "object"
        ? { ...bundle.primarySessionByParticipant }
        : {};
    return {
      importedRecords: this.records.length,
      importedSafetyEvents: this.safetyEvents.length
    };
  }
}
