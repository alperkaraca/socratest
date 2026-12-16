/**
 * SADE Shared Scientific Verdict Module (Phase 5G.2.5)
 *
 * Pure ES module (browser + Node compatible, zero Node built-ins).
 * Single authoritative source for human pilot verdict computation shared by:
 *   - CLI: evaluation/protocols/pilot-report-generator.mjs
 *   - Browser: pilots/sade-research-console/ (bundled via eval-engine.js)
 */

export const HUMAN_PILOT_VERDICTS = Object.freeze({
  NOT_CONDUCTED: "NOT_CONDUCTED",
  IN_PROGRESS_INSUFFICIENT_SAMPLE: "IN_PROGRESS_INSUFFICIENT_SAMPLE",
  PILOT_GATES_FAILED: "PILOT_GATES_FAILED",
  EXPLORATORY_PILOT_PASSED: "EXPLORATORY_PILOT_PASSED",
  INVALID_DATASET: "INVALID_DATASET"
});

/**
 * Computes the authoritative human pilot verdict from the output of
 * `analyzePilotEvaluationDataset(...)`.
 *
 * Never throws on invalid datasets or null subsets.
 * Never counts synthetic/simulated records toward HUMAN_PILOT_EVIDENCE.
 */
export function computeHumanPilotVerdict(analysis) {
  if (!analysis || analysis.valid !== true || !analysis.human) {
    return {
      verdict: HUMAN_PILOT_VERDICTS.INVALID_DATASET,
      valid: false,
      humanParticipantCount: 0,
      anyHumanSafetyIncident: false,
      overallPilotGate: "INVALID"
    };
  }

  const h = analysis.human;
  const humanCount = Number(h.participantCount) || 0;
  if (analysis.protocolStatus && analysis.protocolStatus !== "frozen") {
    const anyHumanSafety =
      (Number(h.privacyIncidentCount) || 0) > 0 ||
      (Number(h.dataLossEventCount) || 0) > 0 ||
      (Number(h.unhandledAppErrorCount) || 0) > 0 ||
      (Number(h.proofReplayMismatchCount) || 0) > 0;
    if (humanCount > 0 || anyHumanSafety) {
      return {
        verdict: HUMAN_PILOT_VERDICTS.INVALID_DATASET,
        valid: false,
        humanParticipantCount: humanCount,
        anyHumanSafetyIncident: anyHumanSafety,
        overallPilotGate: "INVALID"
      };
    }
    return {
      verdict: HUMAN_PILOT_VERDICTS.NOT_CONDUCTED,
      valid: true,
      humanParticipantCount: 0,
      anyHumanSafetyIncident: false,
      overallPilotGate: "NOT_EVALUATED"
    };
  }
  const anyHumanSafetyIncident =
    (Number(h.privacyIncidentCount) || 0) > 0 ||
    (Number(h.dataLossEventCount) || 0) > 0 ||
    (Number(h.unhandledAppErrorCount) || 0) > 0 ||
    (Number(h.proofReplayMismatchCount) || 0) > 0;

  const gate = h.acceptanceGates?.overallPilotGate || "NOT_EVALUATED";
  let verdict = HUMAN_PILOT_VERDICTS.NOT_CONDUCTED;

  if (humanCount > 0 || anyHumanSafetyIncident) {
    if (gate === "EXPLORATORY_PILOT_GATES_MET") {
      verdict = HUMAN_PILOT_VERDICTS.EXPLORATORY_PILOT_PASSED;
    } else if (gate === "FAIL") {
      verdict = HUMAN_PILOT_VERDICTS.PILOT_GATES_FAILED;
    } else {
      verdict = HUMAN_PILOT_VERDICTS.IN_PROGRESS_INSUFFICIENT_SAMPLE;
    }
  }

  return {
    verdict,
    valid: true,
    humanParticipantCount: humanCount,
    anyHumanSafetyIncident,
    overallPilotGate: gate
  };
}
