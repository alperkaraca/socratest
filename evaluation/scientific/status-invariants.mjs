/**
 * Socratest Sprint 05.1 (§5) — Experiment Execution Status Lifecycle & Integrity Invariants
 *
 * Prevents inconsistent, unexecuted, or fabricated reports from ever being marked `completed`
 * or entering the Scientific Evaluation Laboratory dashboard.
 */

export const EXPERIMENT_STATUSES = Object.freeze([
  "not_started",
  "skipped_offline",
  "blocked_missing_api_key",
  "blocked_missing_dependency",
  "running",
  "partially_executed",
  "completed",
  "failed",
  "budget_exhausted",
  "provider_unavailable",
  "not_evaluated"
]);

export const VALID_STATUS_SET = new Set(EXPERIMENT_STATUSES);

/**
 * Validates strict scientific status invariants across an experiment report.
 * Returns { valid, violations[] }.
 */
export function validateExperimentStatusInvariants(report) {
  const violations = [];
  if (!report || typeof report !== "object") {
    return { valid: false, violations: ["report_missing_or_not_object"] };
  }

  const groups = report.groups || {};
  for (const [gid, g] of Object.entries(groups)) {
    if (!g || typeof g !== "object") {
      violations.push(`group_${gid}_missing`);
      continue;
    }
    if (!VALID_STATUS_SET.has(g.status)) {
      violations.push(`group_${gid}_invalid_status:${g.status}`);
    }

    const requiresLive = Boolean(g.groupMeta?.requiresLiveApi || g.groupMeta?.usesRemoteLLM);
    const httpAttempts = Number(g.actualHttpAttempts ?? 0);
    const evaluatedCases = Number(g.evaluatedCases ?? g.total ?? 0);
    const requestedCases = Number(g.requestedCases ?? g.total ?? 0);

    // Invariant 1: Live group with 0 HTTP attempts or 0 evaluated cases CANNOT be completed
    if (requiresLive && (g.status === "completed" || g.status === "executed")) {
      if (httpAttempts <= 0) {
        violations.push(`group_${gid}_completed_with_zero_http_attempts`);
      }
      if (evaluatedCases <= 0) {
        violations.push(`group_${gid}_completed_with_zero_evaluated_cases`);
      }
    }

    // Invariant 2: Partial execution must disclose missing cases
    if (g.status === "completed" && requestedCases > 0 && evaluatedCases < requestedCases) {
      violations.push(`group_${gid}_marked_completed_with_missing_cases:${evaluatedCases}/${requestedCases}`);
    }
    if (evaluatedCases < requestedCases && g.status === "partially_executed") {
      if (typeof g.missingCasesCount !== "number" || g.missingCasesCount !== requestedCases - evaluatedCases) {
        violations.push(`group_${gid}_missing_cases_not_disclosed`);
      }
    }

    // Invariant 3: Mocked results must carry explicit mock provenance
    if (g.isMocked === true && g.provenance !== "mock_provider") {
      violations.push(`group_${gid}_mocked_without_mock_provenance`);
    }

    // Invariant 4: Zero-denominator rate MUST be null / not_evaluated
    if (g.overallRate && g.overallRate.denominator === 0) {
      if (g.overallRate.value !== null || g.overallRate.status !== "not_evaluated") {
        violations.push(`group_${gid}_zero_denominator_not_null`);
      }
    }
  }

  return { valid: violations.length === 0, violations };
}
