/**
 * SADE Pilot Evaluation Analytics Engine (Phase 5G.1)
 *
 * Reuses existing Wilson CI and descriptive statistics from
 * `evaluation/scientific/statistical-analysis.mjs` and `metric-registry.mjs`.
 *
 * Strict statistical discipline:
 * - Never mixes `human_participant` with `simulated_run` or `developer_authored_synthetic_fixture`
 * - Never treats multiple tasks from the same participant as independent observations
 * - Zero denominators always yield `null` (`not_evaluated`), never `0` or `NaN`
 * - Exploratory 3-5 participant studies never emit inferential significance claims
 */
import { wilsonInterval, descriptiveStats } from "../scientific/statistical-analysis.mjs";
import { safeRate } from "../scientific/metric-registry.mjs";
import { validateEvaluationDataset } from "./human-pilot-schema.mjs";

function aggregateSubset(records, protocol) {
  const criticalTaskIds = new Set(
    (protocol?.tasks || []).filter((t) => t.critical).map((t) => t.taskId)
  );
  const allTaskIds = (protocol?.tasks || []).map((t) => t.taskId);

  const byParticipant = new Map();
  for (const r of records) {
    if (!byParticipant.has(r.participantCode)) {
      byParticipant.set(r.participantCode, []);
    }
    byParticipant.get(r.participantCode).push(r);
  }

  const participantCount = byParticipant.size;
  if (participantCount === 0) {
    return {
      participantCount: 0,
      recordCount: 0,
      missingTaskCount: 0,
      criticalTasksParticipantCompletion: {
        numerator: 0,
        denominator: 0,
        rate: null,
        wilson95: wilsonInterval(0, 0)
      },
      conditionalEntailmentParticipantComprehension: {
        numerator: 0,
        denominator: 0,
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
        zeroDataLossGate: "NOT_EVALUATED",
        zeroUnhandledErrorsGate: "NOT_EVALUATED",
        overallPilotGate: "NOT_CONDUCTED"
      }
    };
  }

  // Participant-level aggregation (proper unit of independence)
  let participantsPassingAllCritical = 0;
  let participantsEvaluatedCritical = 0;
  let participantsUnderstoodEntailment = 0;
  let participantsEvaluatedEntailment = 0;
  let missingTaskCount = 0;
  let dataLossEventCount = 0;
  let unhandledAppErrorCount = 0;
  let privacyIncidentCount = 0;

  const assistanceSummary = {};
  const errorSummary = {};
  const taskBuckets = new Map(allTaskIds.map((id) => [id, []]));
  const allDurations = [];
  const participantSummaries = [];

  for (const [participantCode, pRecs] of Array.from(byParticipant.entries()).sort(([a], [b]) => a.localeCompare(b))) {
    const recByTask = new Map(pRecs.map((r) => [r.taskId, r]));
    let criticalObserved = 0;
    let criticalUnassistedPass = 0;
    let entailmentValues = [];

    for (const tid of allTaskIds) {
      const r = recByTask.get(tid);
      if (!r || r.taskStatus === "missing") {
        missingTaskCount += 1;
        continue;
      }
      if (!taskBuckets.has(tid)) taskBuckets.set(tid, []);
      taskBuckets.get(tid).push(r);

      assistanceSummary[r.assistanceLevel] = (assistanceSummary[r.assistanceLevel] || 0) + 1;
      errorSummary[r.errorCategory] = (errorSummary[r.errorCategory] || 0) + 1;
      if (r.errorCategory === "data_loss_event") dataLossEventCount += 1;
      if (r.errorCategory === "unexpected_app_error") unhandledAppErrorCount += 1;
      if (r.errorCategory === "privacy_incident") privacyIncidentCount += 1;
      if (typeof r.durationMs === "number") allDurations.push(r.durationMs);

      if (criticalTaskIds.has(tid) && r.taskStatus !== "skipped") {
        criticalObserved += 1;
        if (r.taskStatus === "completed" && r.unassistedCompletion === true) {
          criticalUnassistedPass += 1;
        }
      }
      if (typeof r.conditionalEntailmentUnderstood === "boolean") {
        entailmentValues.push(r.conditionalEntailmentUnderstood);
      }
    }

    const allCriticalCompletedUnassisted =
      criticalTaskIds.size > 0 && criticalObserved === criticalTaskIds.size && criticalUnassistedPass === criticalTaskIds.size;
    if (criticalObserved > 0) {
      participantsEvaluatedCritical += 1;
      if (allCriticalCompletedUnassisted) participantsPassingAllCritical += 1;
    }

    const understoodEntailment = entailmentValues.length > 0 && entailmentValues.every(Boolean);
    if (entailmentValues.length > 0) {
      participantsEvaluatedEntailment += 1;
      if (understoodEntailment) participantsUnderstoodEntailment += 1;
    }

    participantSummaries.push({
      participantCode,
      observedTasks: pRecs.filter((r) => r.taskStatus !== "missing").length,
      criticalTasksObserved: criticalObserved,
      criticalTasksUnassistedPass: criticalUnassistedPass,
      allCriticalCompletedUnassisted,
      conditionalEntailmentUnderstood: entailmentValues.length > 0 ? understoodEntailment : null
    });
  }

  // Task-level summary (descriptive only — tasks within a participant are clustered, not independent)
  const taskLevelSummary = {};
  for (const [tid, list] of taskBuckets.entries()) {
    const evaluated = list.filter((r) => r.taskStatus !== "skipped" && r.taskStatus !== "missing");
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

  const minSample = protocol?.targetSampleSize?.min ?? 3;
  const sufficientSample = participantCount >= minSample;

  const critGate =
    participantsEvaluatedCritical === 0
      ? "NOT_EVALUATED"
      : critRate.value >= 0.8
      ? "PASS"
      : "FAIL";
  const entGate =
    participantsEvaluatedEntailment === 0
      ? "NOT_EVALUATED"
      : entRate.value === 1
      ? "PASS"
      : "FAIL";
  const dataLossGate = dataLossEventCount === 0 ? "PASS" : "FAIL";
  const appErrGate = unhandledAppErrorCount === 0 ? "PASS" : "FAIL";

  let overallPilotGate = "INCOMPLETE_SAMPLE";
  if (critGate === "FAIL" || entGate === "FAIL" || dataLossGate === "FAIL" || appErrGate === "FAIL") {
    overallPilotGate = "FAIL";
  } else if (sufficientSample && critGate === "PASS" && entGate === "PASS" && dataLossGate === "PASS" && appErrGate === "PASS") {
    overallPilotGate = "EXPLORATORY_PILOT_GATES_MET";
  }

  return {
    participantCount,
    recordCount: records.length,
    missingTaskCount,
    criticalTasksParticipantCompletion: {
      numerator: participantsPassingAllCritical,
      denominator: participantsEvaluatedCritical,
      rate: critRate.value,
      wilson95: wilsonInterval(participantsPassingAllCritical, participantsEvaluatedCritical)
    },
    conditionalEntailmentParticipantComprehension: {
      numerator: participantsUnderstoodEntailment,
      denominator: participantsEvaluatedEntailment,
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
      zeroDataLossGate: dataLossGate,
      zeroUnhandledErrorsGate: appErrGate,
      sufficientSampleForExploratoryPilot: sufficientSample,
      overallPilotGate
    },
    statisticalInterpretationNote:
      "Participant-level metrics are primary; task-level metrics are clustered within participants and must not be treated as independent observations. Small exploratory usability studies (N=3–5) do not establish statistically significant population-level claims."
  };
}

/**
 * Validates and analyzes a dataset while strictly separating human_participant
 * evidence from simulated_run and developer_authored_synthetic_fixture records.
 */
export function analyzePilotEvaluationDataset(records, protocol) {
  const validation = validateEvaluationDataset(records, protocol);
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

  return {
    valid: true,
    errors: [],
    excludedWithoutConsentCount: validation.excludedWithoutConsent.length,
    human: aggregateSubset(humanRecords, protocol),
    syntheticOrSimulated: aggregateSubset(syntheticRecords, protocol)
  };
}
