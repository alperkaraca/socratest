/**
 * SADE Pilot Evaluation Analytics Engine (Phase 5G.1 / 5G.1.5 / 5G.2)
 *
 * Reuses existing Wilson CI and descriptive statistics from
 * `evaluation/scientific/statistical-analysis.mjs` and `metric-registry.mjs`.
 */
import { wilsonInterval, descriptiveStats } from "../scientific/statistical-analysis.mjs";
import { safeRate } from "../scientific/metric-registry.mjs";
import { validateEvaluationDataset, getDesignatedComprehensionTaskIds } from "./human-pilot-schema.mjs";

function deterministicSortRecords(records) {
  return [...records].sort((a, b) => {
    const pCmp = a.participantCode.localeCompare(b.participantCode);
    if (pCmp !== 0) return pCmp;
    const sCmp = a.sessionId.localeCompare(b.sessionId);
    if (sCmp !== 0) return sCmp;
    return a.taskId.localeCompare(b.taskId);
  });
}

function aggregateSubset(records, protocol, safetyEvents = [], primarySessionByParticipant = null, sessions = []) {
  const sortedRecords = deterministicSortRecords(records);
  const criticalTaskIds = new Set(
    (protocol?.tasks || []).filter((t) => t.critical).map((t) => t.taskId)
  );
  const comprehensionTaskIds = getDesignatedComprehensionTaskIds(protocol) || new Set(["T3_PROOF_INSPECTOR"]);
  const allTaskIds = (protocol?.tasks || []).map((t) => t.taskId);
  const minSample =
    protocol?.targetSampleSize?.minEvaluableParticipantsPerPrimaryEndpoint ??
    protocol?.targetSampleSize?.min ??
    3;

  const byParticipant = new Map();
  for (const r of sortedRecords) {
    if (!byParticipant.has(r.participantCode)) {
      byParticipant.set(r.participantCode, []);
    }
    byParticipant.get(r.participantCode).push(r);
  }

  const sessionsByParticipant = new Map();
  const sessionById = new Map();
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (!s || typeof s !== "object" || !s.participantCode || !s.sessionId) continue;
    if (s.state === "CONSENT_DECLINED" || s.explicitConsent !== true) continue;
    sessionById.set(s.sessionId, s);
    if (!sessionsByParticipant.has(s.participantCode)) {
      sessionsByParticipant.set(s.participantCode, []);
    }
    sessionsByParticipant.get(s.participantCode).push(s);
    if (!byParticipant.has(s.participantCode)) {
      byParticipant.set(s.participantCode, []);
    }
  }

  const participantCount = byParticipant.size;
  if (participantCount === 0 && safetyEvents.length === 0) {
    return {
      participantCount: 0,
      recordCount: 0,
      missingTaskCount: 0,
      participantAccounting: {
        enrolledParticipants: 0,
        observedParticipants: 0,
        completedParticipants: 0,
        withdrawnParticipants: 0,
        safetyStoppedParticipants: 0,
        consentedWithoutTasksParticipants: 0,
        incompleteParticipants: 0,
        legacyUnknownLifecycleSessions: 0,
        evaluableForCriticalTasks: 0,
        evaluableForConditionalEntailment: 0
      },
      repeatedSessionSummary: {
        participantsWithRepeatedSessions: 0,
        repeatedSessionCount: 0,
        repeatedRecordCount: 0,
        policy: primarySessionByParticipant
          ? "explicit_primary_session_lock"
          : "earliest_deterministic_session_id_primary_only"
      },
      criticalTasksParticipantCompletion: {
        numerator: 0,
        denominator: 0,
        minRequiredEvaluableSample: minSample,
        coverageRate: null,
        rate: null,
        wilson95: wilsonInterval(0, 0)
      },
      conditionalEntailmentParticipantComprehension: {
        numerator: 0,
        denominator: 0,
        minRequiredEvaluableSample: minSample,
        coverageRate: null,
        rate: null,
        wilson95: wilsonInterval(0, 0)
      },
      dataLossEventCount: 0,
      unhandledAppErrorCount: 0,
      privacyIncidentCount: 0,
      proofReplayMismatchCount: 0,
      assistanceSummary: {},
      errorSummary: {},
      taskLevelSummary: {},
      durationStatsMs: descriptiveStats([]),
      participantSummaries: [],
      acceptanceGates: {
        criticalTaskCompletionGate80Pct: "NOT_EVALUATED",
        conditionalEntailmentGate100Pct: "NOT_EVALUATED",
        zeroPrivacyIncidentsGate: "NOT_EVALUATED",
        zeroDataLossGate: "NOT_EVALUATED",
        zeroUnhandledErrorsGate: "NOT_EVALUATED",
        zeroProofReplayMismatchGate: "NOT_EVALUATED",
        sufficientSampleForExploratoryPilot: false,
        sufficientEvaluableSampleAllPrimaryEndpoints: false,
        overallPilotGate: "NOT_CONDUCTED"
      }
    };
  }

  // Count safety/security incidents across ALL records (primary + repeated + skipped + missing) AND independent safetyEvents
  let dataLossEventCount = 0;
  let unhandledAppErrorCount = 0;
  let privacyIncidentCount = 0;
  let proofReplayMismatchCount = 0;
  for (const r of sortedRecords) {
    if (r.errorCategory === "data_loss_event") dataLossEventCount += 1;
    if (r.errorCategory === "unexpected_app_error") unhandledAppErrorCount += 1;
    if (r.errorCategory === "privacy_incident") privacyIncidentCount += 1;
    if (r.errorCategory === "proof_replay_mismatch") proofReplayMismatchCount += 1;
  }
  for (const ev of safetyEvents) {
    if (ev.eventType === "data_loss_event") dataLossEventCount += 1;
    if (ev.eventType === "unexpected_app_error") unhandledAppErrorCount += 1;
    if (ev.eventType === "privacy_incident") privacyIncidentCount += 1;
    if (ev.eventType === "proof_replay_mismatch") proofReplayMismatchCount += 1;
  }

  let observedParticipants = 0;
  let completedParticipants = 0;
  let withdrawnParticipants = 0;
  let safetyStoppedParticipants = 0;
  let consentedWithoutTasksParticipants = 0;
  let incompleteParticipants = 0;
  let legacyUnknownLifecycleSessions = 0;
  let participantsPassingAllCritical = 0;
  let participantsEvaluatedCritical = 0;
  let participantsUnderstoodEntailment = 0;
  let participantsEvaluatedEntailment = 0;
  let missingTaskCount = 0;

  let participantsWithRepeatedSessions = 0;
  let repeatedSessionCount = 0;
  let repeatedRecordCount = 0;

  const assistanceSummary = {};
  const errorSummary = {};
  const taskBuckets = new Map(allTaskIds.map((id) => [id, []]));
  const allDurations = [];
  const participantSummaries = [];

  for (const [participantCode, pRecs] of Array.from(byParticipant.entries()).sort(([a], [b]) => a.localeCompare(b))) {
    const pSessions = sessionsByParticipant.get(participantCode) || [];
    const distinctSessionIds = Array.from(
      new Set([...pRecs.map((r) => r.sessionId), ...pSessions.map((s) => s.sessionId)])
    ).sort((a, b) => a.localeCompare(b));
    const explicitPrimary =
      primarySessionByParticipant &&
      typeof primarySessionByParticipant[participantCode] === "string" &&
      distinctSessionIds.includes(primarySessionByParticipant[participantCode])
        ? primarySessionByParticipant[participantCode]
        : null;
    const primarySessionId = explicitPrimary || distinctSessionIds[0] || null;
    const primarySessionEntry = primarySessionId ? sessionById.get(primarySessionId) || null : null;
    for (const sid of distinctSessionIds) {
      if (!sessionById.has(sid)) {
        legacyUnknownLifecycleSessions += 1;
      }
    }
    const primaryRecs = primarySessionId ? pRecs.filter((r) => r.sessionId === primarySessionId) : [];
    const repeatedRecs = primarySessionId ? pRecs.filter((r) => r.sessionId !== primarySessionId) : [];

    if (distinctSessionIds.length > 1) {
      participantsWithRepeatedSessions += 1;
      repeatedSessionCount += distinctSessionIds.length - 1;
      repeatedRecordCount += repeatedRecs.length;
    }

    const recByTask = new Map(primaryRecs.map((r) => [r.taskId, r]));
    let observedNonMissing = 0;
    let withdrawn = false;
    let criticalAttemptedOrSkipped = 0;
    let criticalUnassistedPass = 0;
    let criticalSkippedCount = 0;
    const entailmentValues = [];

    for (const tid of allTaskIds) {
      const r = recByTask.get(tid);
      if (!r || r.taskStatus === "missing") {
        missingTaskCount += 1;
        continue;
      }
      observedNonMissing += 1;
      if (r.taskStatus === "aborted_by_participant") {
        withdrawn = true;
      }
      if (!taskBuckets.has(tid)) taskBuckets.set(tid, []);
      taskBuckets.get(tid).push(r);

      assistanceSummary[r.assistanceLevel] = (assistanceSummary[r.assistanceLevel] || 0) + 1;
      errorSummary[r.errorCategory] = (errorSummary[r.errorCategory] || 0) + 1;
      if (typeof r.durationMs === "number") allDurations.push(r.durationMs);

      if (criticalTaskIds.has(tid)) {
        criticalAttemptedOrSkipped += 1;
        if (r.taskStatus === "skipped") {
          criticalSkippedCount += 1;
        } else if (r.taskStatus === "completed" && r.unassistedCompletion === true) {
          criticalUnassistedPass += 1;
        }
      }

      if (
        comprehensionTaskIds.has(tid) &&
        !["skipped", "missing"].includes(r.taskStatus) &&
        typeof r.conditionalEntailmentUnderstood === "boolean" &&
        typeof r.comprehensionScore === "number"
      ) {
        entailmentValues.push(r.conditionalEntailmentUnderstood);
      }
    }

    const sessionState = primarySessionEntry ? primarySessionEntry.state : null;
    const safetyStopped = sessionState === "SAFETY_STOPPED";
    if (sessionState === "WITHDRAWN") {
      withdrawn = true;
    }
    if (observedNonMissing > 0) {
      observedParticipants += 1;
    } else {
      consentedWithoutTasksParticipants += 1;
    }
    if (withdrawn) {
      withdrawnParticipants += 1;
    } else if (safetyStopped) {
      safetyStoppedParticipants += 1;
    } else if (
      observedNonMissing === allTaskIds.length &&
      (!sessionState || sessionState === "COMPLETED")
    ) {
      completedParticipants += 1;
    } else {
      incompleteParticipants += 1;
    }

    const allCriticalCompletedUnassisted =
      criticalTaskIds.size > 0 &&
      criticalAttemptedOrSkipped === criticalTaskIds.size &&
      criticalSkippedCount === 0 &&
      criticalUnassistedPass === criticalTaskIds.size;

    const evaluableCritical = criticalAttemptedOrSkipped > 0;
    if (evaluableCritical) {
      participantsEvaluatedCritical += 1;
      if (allCriticalCompletedUnassisted) participantsPassingAllCritical += 1;
    }

    const evaluableEntailment = entailmentValues.length > 0;
    const understoodEntailment = evaluableEntailment && entailmentValues.every(Boolean);
    if (evaluableEntailment) {
      participantsEvaluatedEntailment += 1;
      if (understoodEntailment) participantsUnderstoodEntailment += 1;
    }

    participantSummaries.push({
      participantCode,
      primarySessionId,
      repeatedSessionCount: distinctSessionIds.length - 1,
      sessionState,
      observedTasks: observedNonMissing,
      withdrawn,
      safetyStopped,
      criticalTasksObservedOrSkipped: criticalAttemptedOrSkipped,
      criticalTasksSkipped: criticalSkippedCount,
      criticalTasksUnassistedPass: criticalUnassistedPass,
      evaluableForCriticalTasks: evaluableCritical,
      allCriticalCompletedUnassisted,
      evaluableForConditionalEntailment: evaluableEntailment,
      conditionalEntailmentUnderstood: evaluableEntailment ? understoodEntailment : null
    });
  }

  const taskLevelSummary = {};
  for (const [tid, list] of taskBuckets.entries()) {
    const isCrit = criticalTaskIds.has(tid);
    const evaluated = list.filter((r) => r.taskStatus !== "missing" && (isCrit || r.taskStatus !== "skipped"));
    const unassisted = evaluated.filter((r) => r.taskStatus === "completed" && r.unassistedCompletion === true).length;
    const rate = safeRate(unassisted, evaluated.length);
    const durations = evaluated.map((r) => r.durationMs).filter((d) => typeof d === "number");
    taskLevelSummary[tid] = {
      observedCount: list.length,
      evaluatedDenominator: evaluated.length,
      unassistedCount: unassisted,
      unassistedRate: rate.value,
      durationStatsMs: descriptiveStats(durations)
    };
  }

  const critRate = safeRate(participantsPassingAllCritical, participantsEvaluatedCritical);
  const entRate = safeRate(participantsUnderstoodEntailment, participantsEvaluatedEntailment);
  const critCoverage = safeRate(participantsEvaluatedCritical, participantCount);
  const entCoverage = safeRate(participantsEvaluatedEntailment, participantCount);

  const sufficientEnrolled = participantCount >= minSample;
  const sufficientCrit = participantsEvaluatedCritical >= minSample;
  const sufficientEnt = participantsEvaluatedEntailment >= minSample;
  const sufficientAllPrimary = sufficientEnrolled && sufficientCrit && sufficientEnt;

  const critGate =
    participantsEvaluatedCritical === 0
      ? "NOT_EVALUATED"
      : critRate.value < 0.8
      ? "FAIL"
      : !sufficientCrit
      ? "INSUFFICIENT_EVIDENCE"
      : "PASS";

  const entGate =
    participantsEvaluatedEntailment === 0
      ? "NOT_EVALUATED"
      : entRate.value < 1
      ? "FAIL"
      : !sufficientEnt
      ? "INSUFFICIENT_EVIDENCE"
      : "PASS";

  const zeroPrivacyIncidentsGate =
    privacyIncidentCount > 0 ? "FAIL" : participantCount === 0 ? "NOT_EVALUATED" : "PASS";
  const zeroDataLossGate =
    dataLossEventCount > 0 ? "FAIL" : participantCount === 0 ? "NOT_EVALUATED" : "PASS";
  const zeroUnhandledErrorsGate =
    unhandledAppErrorCount > 0 ? "FAIL" : participantCount === 0 ? "NOT_EVALUATED" : "PASS";
  const zeroProofReplayMismatchGate =
    proofReplayMismatchCount > 0 ? "FAIL" : participantCount === 0 ? "NOT_EVALUATED" : "PASS";

  let overallPilotGate = "INCOMPLETE_SAMPLE";
  if (
    critGate === "FAIL" ||
    entGate === "FAIL" ||
    zeroPrivacyIncidentsGate === "FAIL" ||
    zeroDataLossGate === "FAIL" ||
    zeroUnhandledErrorsGate === "FAIL" ||
    zeroProofReplayMismatchGate === "FAIL"
  ) {
    overallPilotGate = "FAIL";
  } else if (
    sufficientAllPrimary &&
    critGate === "PASS" &&
    entGate === "PASS" &&
    zeroPrivacyIncidentsGate === "PASS" &&
    zeroDataLossGate === "PASS" &&
    zeroUnhandledErrorsGate === "PASS" &&
    zeroProofReplayMismatchGate === "PASS"
  ) {
    overallPilotGate = "EXPLORATORY_PILOT_GATES_MET";
  }

  return {
    participantCount,
    recordCount: sortedRecords.length,
    missingTaskCount,
    participantAccounting: {
      enrolledParticipants: participantCount,
      observedParticipants,
      completedParticipants,
      withdrawnParticipants,
      safetyStoppedParticipants,
      consentedWithoutTasksParticipants,
      incompleteParticipants,
      legacyUnknownLifecycleSessions,
      evaluableForCriticalTasks: participantsEvaluatedCritical,
      evaluableForConditionalEntailment: participantsEvaluatedEntailment
    },
    repeatedSessionSummary: {
      participantsWithRepeatedSessions,
      repeatedSessionCount,
      repeatedRecordCount,
      policy: primarySessionByParticipant
        ? "explicit_primary_session_lock"
        : "earliest_deterministic_session_id_primary_only"
    },
    criticalTasksParticipantCompletion: {
      numerator: participantsPassingAllCritical,
      denominator: participantsEvaluatedCritical,
      minRequiredEvaluableSample: minSample,
      coverageRate: critCoverage.value,
      rate: critRate.value,
      wilson95: wilsonInterval(participantsPassingAllCritical, participantsEvaluatedCritical)
    },
    conditionalEntailmentParticipantComprehension: {
      numerator: participantsUnderstoodEntailment,
      denominator: participantsEvaluatedEntailment,
      minRequiredEvaluableSample: minSample,
      coverageRate: entCoverage.value,
      rate: entRate.value,
      wilson95: wilsonInterval(participantsUnderstoodEntailment, participantsEvaluatedEntailment)
    },
    dataLossEventCount,
    unhandledAppErrorCount,
    privacyIncidentCount,
    proofReplayMismatchCount,
    assistanceSummary,
    errorSummary,
    taskLevelSummary,
    durationStatsMs: descriptiveStats(allDurations),
    participantSummaries,
    acceptanceGates: {
      criticalTaskCompletionGate80Pct: critGate,
      conditionalEntailmentGate100Pct: entGate,
      zeroPrivacyIncidentsGate,
      zeroDataLossGate,
      zeroUnhandledErrorsGate,
      zeroProofReplayMismatchGate,
      sufficientSampleForExploratoryPilot: sufficientEnrolled,
      sufficientEvaluableSampleAllPrimaryEndpoints: sufficientAllPrimary,
      overallPilotGate
    },
    statisticalInterpretationNote:
      "Participant-level primary session metrics are primary; task-level metrics are clustered within participants and never treated as independent observations. Repeated sessions are isolated and never overwrite primary results. Every primary endpoint requires at least minRequiredEvaluableSample evaluable participants. Small exploratory usability studies (N=3–5) do not establish statistically significant population-level claims."
  };
}

/**
 * Validates and analyzes a dataset while strictly separating human_participant
 * evidence from simulated_run and developer_authored_synthetic_fixture records.
 */
export function analyzePilotEvaluationDataset(
  records,
  protocol,
  { safetyEvents = [], primarySessionByParticipant = null, sessions = [] } = {}
) {
  const validation = validateEvaluationDataset(records, protocol, { safetyEvents });
  if (!validation.valid) {
    return {
      valid: false,
      errors: validation.errors,
      excludedWithoutConsentCount: validation.excludedWithoutConsent.length,
      human: null,
      syntheticOrSimulated: null
    };
  }

  const validSessions = Array.isArray(sessions) ? sessions : [];
  if (
    protocol &&
    protocol.status !== "frozen" &&
    validSessions.some((s) => s && s.evidenceProvenance === "human_participant")
  ) {
    return {
      valid: false,
      protocolStatus: protocol.status,
      errors: [`human_participant sessions are prohibited while protocol status is '${protocol.status}' (must be 'frozen').`],
      excludedWithoutConsentCount: validation.excludedWithoutConsent.length,
      human: null,
      syntheticOrSimulated: null
    };
  }
  const humanRecords = validation.validRecords.filter((r) => r.evidenceProvenance === "human_participant");
  const syntheticRecords = validation.validRecords.filter((r) => r.evidenceProvenance !== "human_participant");
  const humanSafetyEvents = validation.validSafetyEvents.filter((e) => e.evidenceProvenance === "human_participant");
  const syntheticSafetyEvents = validation.validSafetyEvents.filter((e) => e.evidenceProvenance !== "human_participant");
  const humanSessions = validSessions.filter((s) => s && s.evidenceProvenance === "human_participant");
  const syntheticSessions = validSessions.filter((s) => s && s.evidenceProvenance !== "human_participant");

  return {
    valid: true,
    protocolStatus: protocol?.status || "unknown",
    errors: [],
    excludedWithoutConsentCount: validation.excludedWithoutConsent.length,
    human: aggregateSubset(humanRecords, protocol, humanSafetyEvents, primarySessionByParticipant, humanSessions),
    syntheticOrSimulated: aggregateSubset(
      syntheticRecords,
      protocol,
      syntheticSafetyEvents,
      primarySessionByParticipant,
      syntheticSessions
    )
  };
}
