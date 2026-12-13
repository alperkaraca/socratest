/**
 * SADE Pilot Evaluation Analytics Engine (Phase 5G.1 / 5G.1.5)
 *
 * Reuses existing Wilson CI and descriptive statistics from
 * `evaluation/scientific/statistical-analysis.mjs` and `metric-registry.mjs`.
 *
 * Strict experimental integrity invariants:
 * - Never mixes `human_participant` with `simulated_run` or `developer_authored_synthetic_fixture`
 * - Never treats multiple tasks from the same participant as independent observations
 * - Deterministic, input-order-independent primary session selection (earliest sessionId);
 *   repeated sessions are isolated and never overwrite primary results or inflate sample size
 * - Per-endpoint minimum evaluable sample check prevents missing-evidence false positives
 * - Skipped/missing critical tasks are treated conservatively and never inflate completion rates
 * - Zero privacy incidents, zero data loss, and zero unhandled app errors are ALL mandatory
 *   independent acceptance gates scanned across ALL sessions (primary + repeated) and safetyEvents
 * - Zero denominators always yield `null` (`NOT_EVALUATED`), never `0` or `NaN`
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

function aggregateSubset(records, protocol, safetyEvents = []) {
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
        evaluableForCriticalTasks: 0,
        evaluableForConditionalEntailment: 0
      },
      repeatedSessionSummary: {
        participantsWithRepeatedSessions: 0,
        repeatedSessionCount: 0,
        repeatedRecordCount: 0,
        policy: "earliest_deterministic_session_id_primary_only"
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
  for (const r of sortedRecords) {
    if (r.errorCategory === "data_loss_event") dataLossEventCount += 1;
    if (r.errorCategory === "unexpected_app_error") unhandledAppErrorCount += 1;
    if (r.errorCategory === "privacy_incident") privacyIncidentCount += 1;
  }
  for (const ev of safetyEvents) {
    if (ev.eventType === "data_loss_event") dataLossEventCount += 1;
    if (ev.eventType === "unexpected_app_error") unhandledAppErrorCount += 1;
    if (ev.eventType === "privacy_incident") privacyIncidentCount += 1;
  }

  // Participant-level primary aggregation (proper unit of independence)
  let observedParticipants = 0;
  let completedParticipants = 0;
  let withdrawnParticipants = 0;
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
    // Deterministic primary session policy: earliest lexicographic sessionId (never best-attempt!)
    const distinctSessionIds = Array.from(new Set(pRecs.map((r) => r.sessionId))).sort((a, b) => a.localeCompare(b));
    const primarySessionId = distinctSessionIds[0];
    const primaryRecs = pRecs.filter((r) => r.sessionId === primarySessionId);
    const repeatedRecs = pRecs.filter((r) => r.sessionId !== primarySessionId);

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

      // Conservative critical-task handling: skipped critical tasks count in denominator as NOT passed
      // so skipping a critical task can NEVER artificially inflate completion rate.
      if (criticalTaskIds.has(tid)) {
        criticalAttemptedOrSkipped += 1;
        if (r.taskStatus === "skipped") {
          criticalSkippedCount += 1;
        } else if (r.taskStatus === "completed" && r.unassistedCompletion === true) {
          criticalUnassistedPass += 1;
        }
      }

      // Comprehension evidence MUST come strictly from protocol-designated comprehension task(s)
      // and never from skipped/missing/aborted records.
      if (
        comprehensionTaskIds.has(tid) &&
        !["skipped", "missing"].includes(r.taskStatus) &&
        typeof r.conditionalEntailmentUnderstood === "boolean"
      ) {
        entailmentValues.push(r.conditionalEntailmentUnderstood);
      }
    }

    if (observedNonMissing > 0) observedParticipants += 1;
    if (withdrawn) withdrawnParticipants += 1;
    if (observedNonMissing === allTaskIds.length && !withdrawn) {
      completedParticipants += 1;
    }

    const allCriticalCompletedUnassisted =
      criticalTaskIds.size > 0 &&
      criticalAttemptedOrSkipped === criticalTaskIds.size &&
      criticalSkippedCount === 0 &&
      criticalUnassistedPass === criticalTaskIds.size;

    // Only participants with at least one observed/skipped critical task are evaluable for critical tasks;
    // participants who only did non-critical tasks (e.g. T4) or had all missing critical tasks are NOT counted
    // as passing, AND they leave `participantsEvaluatedCritical` below `minSample`.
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
      observedTasks: observedNonMissing,
      withdrawn,
      criticalTasksObservedOrSkipped: criticalAttemptedOrSkipped,
      criticalTasksSkipped: criticalSkippedCount,
      criticalTasksUnassistedPass: criticalUnassistedPass,
      evaluableForCriticalTasks: evaluableCritical,
      allCriticalCompletedUnassisted,
      evaluableForConditionalEntailment: evaluableEntailment,
      conditionalEntailmentUnderstood: evaluableEntailment ? understoodEntailment : null
    });
  }

  // Task-level summary (descriptive only — tasks within a participant are clustered, not independent)
  const taskLevelSummary = {};
  for (const [tid, list] of taskBuckets.entries()) {
    // For critical tasks, include skipped in denominator conservatively; for non-critical, exclude skipped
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

  // Distinguish NOT_EVALUATED vs FAIL vs INSUFFICIENT_EVIDENCE vs PASS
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

  let overallPilotGate = "INCOMPLETE_SAMPLE";
  if (
    critGate === "FAIL" ||
    entGate === "FAIL" ||
    zeroPrivacyIncidentsGate === "FAIL" ||
    zeroDataLossGate === "FAIL" ||
    zeroUnhandledErrorsGate === "FAIL"
  ) {
    overallPilotGate = "FAIL";
  } else if (
    sufficientAllPrimary &&
    critGate === "PASS" &&
    entGate === "PASS" &&
    zeroPrivacyIncidentsGate === "PASS" &&
    zeroDataLossGate === "PASS" &&
    zeroUnhandledErrorsGate === "PASS"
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
      evaluableForCriticalTasks: participantsEvaluatedCritical,
      evaluableForConditionalEntailment: participantsEvaluatedEntailment
    },
    repeatedSessionSummary: {
      participantsWithRepeatedSessions,
      repeatedSessionCount,
      repeatedRecordCount,
      policy: "earliest_deterministic_session_id_primary_only"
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
export function analyzePilotEvaluationDataset(records, protocol, { safetyEvents = [] } = {}) {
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

  const humanRecords = validation.validRecords.filter((r) => r.evidenceProvenance === "human_participant");
  const syntheticRecords = validation.validRecords.filter((r) => r.evidenceProvenance !== "human_participant");
  const humanSafetyEvents = validation.validSafetyEvents.filter((e) => e.evidenceProvenance === "human_participant");
  const syntheticSafetyEvents = validation.validSafetyEvents.filter((e) => e.evidenceProvenance !== "human_participant");

  return {
    valid: true,
    errors: [],
    excludedWithoutConsentCount: validation.excludedWithoutConsent.length,
    human: aggregateSubset(humanRecords, protocol, humanSafetyEvents),
    syntheticOrSimulated: aggregateSubset(syntheticRecords, protocol, syntheticSafetyEvents)
  };
}
