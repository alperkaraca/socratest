/**
 * SADE Phase 5G.1.5 — Adversarial Experimental Integrity & Evidence Reliability Suite
 *
 * Covers all 22 mandatory adversarial test gates:
 *   P5G15-EVIDENCE-01..04, P5G15-SAFETY-01..02, P5G15-SESSION-01..03,
 *   P5G15-SCORE-01..03, P5G15-REPORT-01..03, P5G15-PROTOCOL-01..03,
 *   P5G15-PRIVACY-01..03, P5G15-REGRESSION-01
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { computeProtocolFingerprint } from "../evaluation/protocols/canonical.mjs";
import {
  loadProtocolRegistry,
  loadApprovedProtocolManifest,
  validateProtocol,
  verifyProtocolAgainstManifest
} from "../evaluation/protocols/registry.mjs";
import { validateEvaluationRecord } from "../evaluation/protocols/human-pilot-schema.mjs";
import { analyzePilotEvaluationDataset } from "../evaluation/protocols/pilot-analytics.mjs";
import { generatePilotEvaluationReport } from "../evaluation/protocols/pilot-report-generator.mjs";
import {
  findTrackedParticipantExports,
  auditRepositoryParticipantExportHygiene
} from "../evaluation/protocols/repo-hygiene.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const ALL_TRACK_A_TASKS = [
  "T1_CONFIRM_PREMISE",
  "T2_CONDITIONAL_INFERENCE",
  "T3_PROOF_INSPECTOR",
  "T4_AMBIGUOUS_STATEMENT",
  "T5_CONTRADICTION_REVISION",
  "T6_SNAPSHOT_RESTORE"
];

function getTrackA(version = "1.1.0") {
  const registry = loadProtocolRegistry();
  const p = registry.get("sade-track-a-human-usability", version);
  assert.ok(p, `Expected Track A ${version} in registry`);
  return p;
}

function makeRec(protocol, pCode, sessionId, taskId, overrides = {}) {
  const isComp = taskId === "T3_PROOF_INSPECTOR";
  return {
    schemaVersion: "1.0.0",
    participantCode: pCode,
    protocolId: protocol.protocolId,
    protocolVersion: protocol.version,
    protocolFingerprint: protocol.fingerprint,
    sessionId,
    sdkVersion: protocol.sdkVersion,
    appVersion: "7.0.0",
    taskId,
    taskStatus: "completed",
    unassistedCompletion: true,
    assistanceLevel: "L0_none",
    durationMs: 22000,
    errorCategory: "none",
    comprehensionScore: isComp ? 2 : null,
    conditionalEntailmentUnderstood: isComp ? true : null,
    explicitConsent: true,
    freeTextFeedbackConsent: false,
    structuredFeedback: null,
    evidenceProvenance: "human_participant",
    ...overrides
  };
}

function makeFullPassingParticipant(protocol, pCode, sessionId, overridesByTask = {}) {
  return ALL_TRACK_A_TASKS.map((tid) =>
    makeRec(protocol, pCode, sessionId, tid, overridesByTask[tid] || {})
  );
}

// ---------------------------------------------------------------------------
// EVIDENCE & DENOMINATOR INTEGRITY (P5G15-EVIDENCE-01..04)
// ---------------------------------------------------------------------------

test("P5G15-EVIDENCE-01: Only 1 fully evaluated participant out of 3 nominal participants CANNOT pass pilot gates", () => {
  const trackA = getTrackA("1.1.0");
  const records = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_a01"),
    // B and C have only non-critical T4 (no critical tasks, no comprehension)
    makeRec(trackA, "HUM-B002", "sess_b01", "T4_AMBIGUOUS_STATEMENT"),
    makeRec(trackA, "HUM-C003", "sess_c01", "T4_AMBIGUOUS_STATEMENT")
  ];

  const report = generatePilotEvaluationReport({ protocolVersion: "1.1.0", records });
  assert.equal(report.humanResults.participantAccounting.enrolledParticipants, 3);
  assert.equal(report.humanResults.participantAccounting.evaluableForCriticalTasks, 1);
  assert.equal(report.humanResults.participantAccounting.evaluableForConditionalEntailment, 1);
  assert.equal(report.humanResults.acceptanceGates.criticalTaskCompletionGate80Pct, "INSUFFICIENT_EVIDENCE");
  assert.equal(report.humanResults.acceptanceGates.conditionalEntailmentGate100Pct, "INSUFFICIENT_EVIDENCE");
  assert.equal(report.humanResults.acceptanceGates.overallPilotGate, "INCOMPLETE_SAMPLE");
  assert.notEqual(report.verdicts.HUMAN_PILOT_EVIDENCE, "EXPLORATORY_PILOT_PASSED");
});

test("P5G15-EVIDENCE-02: Missing comprehension evaluation blocks overall pilot success even with 3 participants completing other tasks", () => {
  const trackA = getTrackA("1.1.0");
  const records = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_a01"),
    ...makeFullPassingParticipant(trackA, "HUM-B002", "sess_b01"),
    // C misses T3 comprehension
    ...ALL_TRACK_A_TASKS.filter((t) => t !== "T3_PROOF_INSPECTOR").map((t) =>
      makeRec(trackA, "HUM-C003", "sess_c01", t)
    )
  ];

  const analysis = analyzePilotEvaluationDataset(records, trackA);
  assert.equal(analysis.valid, true);
  assert.equal(analysis.human.participantAccounting.evaluableForConditionalEntailment, 2);
  assert.equal(analysis.human.acceptanceGates.conditionalEntailmentGate100Pct, "INSUFFICIENT_EVIDENCE");
  assert.notEqual(analysis.human.acceptanceGates.overallPilotGate, "EXPLORATORY_PILOT_GATES_MET");
});

test("P5G15-EVIDENCE-03: Skipped critical tasks conservatively count as non-unassisted failure and cannot inflate completion rate", () => {
  const trackA = getTrackA("1.1.0");
  const records = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_a01"),
    ...makeFullPassingParticipant(trackA, "HUM-B002", "sess_b01"),
    ...makeFullPassingParticipant(trackA, "HUM-C003", "sess_c01", {
      T6_SNAPSHOT_RESTORE: {
        taskStatus: "skipped",
        unassistedCompletion: false,
        durationMs: null
      }
    })
  ];

  const analysis = analyzePilotEvaluationDataset(records, trackA);
  assert.equal(analysis.valid, true);
  // 2/3 = 66.7% < 80% -> FAIL (never 2/2 = 100%)
  assert.equal(analysis.human.criticalTasksParticipantCompletion.numerator, 2);
  assert.equal(analysis.human.criticalTasksParticipantCompletion.denominator, 3);
  assert.equal(analysis.human.acceptanceGates.criticalTaskCompletionGate80Pct, "FAIL");
  assert.equal(analysis.human.acceptanceGates.overallPilotGate, "FAIL");
});

test("P5G15-EVIDENCE-04: Sufficient, complete, and valid evidence from 3 participants passes exploratory pilot gates", () => {
  const trackA = getTrackA("1.1.0");
  const records = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_a01"),
    ...makeFullPassingParticipant(trackA, "HUM-B002", "sess_b01"),
    ...makeFullPassingParticipant(trackA, "HUM-C003", "sess_c01")
  ];

  const report = generatePilotEvaluationReport({ protocolVersion: "1.1.0", records });
  assert.equal(report.humanResults.participantAccounting.completedParticipants, 3);
  assert.equal(report.humanResults.acceptanceGates.criticalTaskCompletionGate80Pct, "PASS");
  assert.equal(report.humanResults.acceptanceGates.conditionalEntailmentGate100Pct, "PASS");
  assert.equal(report.humanResults.acceptanceGates.zeroPrivacyIncidentsGate, "PASS");
  assert.equal(report.humanResults.acceptanceGates.zeroDataLossGate, "PASS");
  assert.equal(report.humanResults.acceptanceGates.zeroUnhandledErrorsGate, "PASS");
  assert.equal(report.humanResults.acceptanceGates.overallPilotGate, "EXPLORATORY_PILOT_GATES_MET");
  assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, "EXPLORATORY_PILOT_PASSED");
});

// ---------------------------------------------------------------------------
// SAFETY & PRIVACY GATES (P5G15-SAFETY-01..02)
// ---------------------------------------------------------------------------

test("P5G15-SAFETY-01: A single privacy incident immediately fails overall pilot acceptance despite 100% task/comprehension scores", () => {
  const trackA = getTrackA("1.1.0");
  const records = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_a01", {
      T4_AMBIGUOUS_STATEMENT: { errorCategory: "privacy_incident" }
    }),
    ...makeFullPassingParticipant(trackA, "HUM-B002", "sess_b01"),
    ...makeFullPassingParticipant(trackA, "HUM-C003", "sess_c01")
  ];

  const report = generatePilotEvaluationReport({ protocolVersion: "1.1.0", records });
  assert.equal(report.humanResults.privacyIncidentCount, 1);
  assert.equal(report.humanResults.acceptanceGates.zeroPrivacyIncidentsGate, "FAIL");
  assert.equal(report.humanResults.acceptanceGates.overallPilotGate, "FAIL");
  assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, "PILOT_GATES_FAILED");
});

test("P5G15-SAFETY-02: Data-loss and unhandled app errors in skipped tasks, repeated sessions, or independent safetyEvents cannot be masked", () => {
  const trackA = getTrackA("1.1.0");
  const base = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_a01"),
    ...makeFullPassingParticipant(trackA, "HUM-B002", "sess_b01"),
    ...makeFullPassingParticipant(trackA, "HUM-C003", "sess_c01")
  ];

  // Repeated session has a data_loss_event even though primary session succeeded
  const withRepeatedLoss = [
    ...base,
    makeRec(trackA, "HUM-A001", "sess_a02_retry", "T6_SNAPSHOT_RESTORE", {
      errorCategory: "data_loss_event"
    })
  ];
  const repLoss = generatePilotEvaluationReport({ protocolVersion: "1.1.0", records: withRepeatedLoss });
  assert.equal(repLoss.humanResults.dataLossEventCount, 1);
  assert.equal(repLoss.humanResults.acceptanceGates.zeroDataLossGate, "FAIL");
  assert.equal(repLoss.humanResults.acceptanceGates.overallPilotGate, "FAIL");

  // Independent safetyEvent records an unexpected_app_error outside task completion
  const repSafety = generatePilotEvaluationReport({
    protocolVersion: "1.1.0",
    records: base,
    safetyEvents: [
      {
        schemaVersion: "1.0.0",
        participantCode: "HUM-B002",
        protocolId: trackA.protocolId,
        protocolVersion: trackA.version,
        protocolFingerprint: trackA.fingerprint,
        sessionId: "sess_b01",
        taskId: null,
        eventType: "unexpected_app_error",
        severity: "critical",
        explicitConsent: true,
        evidenceProvenance: "human_participant"
      }
    ]
  });
  assert.equal(repSafety.humanResults.unhandledAppErrorCount, 1);
  assert.equal(repSafety.humanResults.acceptanceGates.zeroUnhandledErrorsGate, "FAIL");
  assert.equal(repSafety.humanResults.acceptanceGates.overallPilotGate, "FAIL");
});

// ---------------------------------------------------------------------------
// REPEATED SESSION INTEGRITY (P5G15-SESSION-01..03)
// ---------------------------------------------------------------------------

test("P5G15-SESSION-01: Repeated sessions cannot overwrite failed primary session evidence", () => {
  const trackA = getTrackA("1.1.0");
  const records = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_01_primary", {
      T3_PROOF_INSPECTOR: {
        taskStatus: "failed",
        unassistedCompletion: false,
        comprehensionScore: 0,
        conditionalEntailmentUnderstood: false
      }
    }),
    // Retry session passes everything, but must remain isolated
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_02_retry"),
    ...makeFullPassingParticipant(trackA, "HUM-B002", "sess_01_primary"),
    ...makeFullPassingParticipant(trackA, "HUM-C003", "sess_01_primary")
  ];

  const report = generatePilotEvaluationReport({ protocolVersion: "1.1.0", records });
  assert.equal(report.humanResults.repeatedSessionSummary.participantsWithRepeatedSessions, 1);
  assert.equal(report.humanResults.repeatedSessionSummary.repeatedSessionCount, 1);
  assert.equal(report.humanResults.acceptanceGates.conditionalEntailmentGate100Pct, "FAIL");
  assert.equal(report.humanResults.acceptanceGates.overallPilotGate, "FAIL");
});

test("P5G15-SESSION-02: Input ordering of records NEVER changes acceptance decisions", () => {
  const trackA = getTrackA("1.1.0");
  const records = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_01_primary", {
      T3_PROOF_INSPECTOR: {
        taskStatus: "failed",
        unassistedCompletion: false,
        comprehensionScore: 0,
        conditionalEntailmentUnderstood: false
      }
    }),
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_02_retry"),
    ...makeFullPassingParticipant(trackA, "HUM-B002", "sess_01_primary"),
    ...makeFullPassingParticipant(trackA, "HUM-C003", "sess_01_primary")
  ];

  const forward = generatePilotEvaluationReport({ protocolVersion: "1.1.0", records });
  const reversed = generatePilotEvaluationReport({ protocolVersion: "1.1.0", records: [...records].reverse() });
  assert.deepEqual(forward.humanResults.acceptanceGates, reversed.humanResults.acceptanceGates);
  assert.deepEqual(forward.verdicts, reversed.verdicts);
});

test("P5G15-SESSION-03: One participant completing 3 repeated sessions counts as N=1, not N=3", () => {
  const trackA = getTrackA("1.1.0");
  const records = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_01"),
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_02"),
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_03")
  ];

  const report = generatePilotEvaluationReport({ protocolVersion: "1.1.0", records });
  assert.equal(report.humanResults.participantCount, 1);
  assert.equal(report.humanResults.repeatedSessionSummary.repeatedSessionCount, 2);
  assert.equal(report.humanResults.acceptanceGates.overallPilotGate, "INCOMPLETE_SAMPLE");
});

// ---------------------------------------------------------------------------
// COMPREHENSION SCORING CONSISTENCY (P5G15-SCORE-01..03)
// ---------------------------------------------------------------------------

test("P5G15-SCORE-01: Contradictory comprehensionScore and conditionalEntailmentUnderstood values are rejected", () => {
  const trackA = getTrackA("1.1.0");
  const r0True = validateEvaluationRecord(
    makeRec(trackA, "HUM-A001", "sess_01", "T3_PROOF_INSPECTOR", {
      comprehensionScore: 0,
      conditionalEntailmentUnderstood: true
    }),
    trackA
  );
  assert.equal(r0True.valid, false);

  const r1True = validateEvaluationRecord(
    makeRec(trackA, "HUM-A001", "sess_01", "T3_PROOF_INSPECTOR", {
      comprehensionScore: 1,
      conditionalEntailmentUnderstood: true
    }),
    trackA
  );
  assert.equal(r1True.valid, false);

  const r2False = validateEvaluationRecord(
    makeRec(trackA, "HUM-A001", "sess_01", "T3_PROOF_INSPECTOR", {
      comprehensionScore: 2,
      conditionalEntailmentUnderstood: false
    }),
    trackA
  );
  assert.equal(r2False.valid, false);
});

test("P5G15-SCORE-02: Unrelated non-comprehension tasks cannot supply comprehension success", () => {
  const trackA = getTrackA("1.1.0");
  const unrelated = validateEvaluationRecord(
    makeRec(trackA, "HUM-A001", "sess_01", "T4_AMBIGUOUS_STATEMENT", {
      comprehensionScore: 2,
      conditionalEntailmentUnderstood: true
    }),
    trackA
  );
  assert.equal(unrelated.valid, false);
  assert.ok(unrelated.errors.some((e) => e.includes("designated comprehension task")));
});

test("P5G15-SCORE-03: Skipped, missing, aborted, or failed tasks cannot claim successful comprehension", () => {
  const trackA = getTrackA("1.1.0");
  for (const status of ["skipped", "missing", "aborted_by_participant", "failed"]) {
    const res = validateEvaluationRecord(
      makeRec(trackA, "HUM-A001", "sess_01", "T3_PROOF_INSPECTOR", {
        taskStatus: status,
        unassistedCompletion: false,
        durationMs: status === "skipped" || status === "missing" ? null : 5000,
        comprehensionScore: 2,
        conditionalEntailmentUnderstood: true
      }),
      trackA
    );
    assert.equal(res.valid, false, `Status ${status} must not allow successful comprehension`);
  }
});

// ---------------------------------------------------------------------------
// EVIDENCE-BASED REPORTING (P5G15-REPORT-01..03)
// ---------------------------------------------------------------------------

test("P5G15-REPORT-01: Without verificationEvidence, ENGINEERING_READINESS and EXPERIMENTAL_INFRASTRUCTURE_READINESS MUST be UNVERIFIED", () => {
  const report = generatePilotEvaluationReport({ protocolVersion: "1.1.0", records: [] });
  assert.equal(report.verdicts.ENGINEERING_READINESS, "UNVERIFIED");
  assert.equal(report.verdicts.EXPERIMENTAL_INFRASTRUCTURE_READINESS, "UNVERIFIED");
  assert.equal(report.verificationBasis.verified, false);
});

test("P5G15-REPORT-02: Unsupported channel verdict strings are strictly rejected", () => {
  assert.throws(
    () => generatePilotEvaluationReport({ records: [], developerEvidenceStatus: "INVENTED_STATUS" }),
    /Unsupported developerEvidenceStatus/
  );
  assert.throws(
    () => generatePilotEvaluationReport({ records: [], comparativeEvidenceStatus: "MAGIC_WIN" }),
    /Unsupported comparativeEvidenceStatus/
  );
  assert.throws(
    () => generatePilotEvaluationReport({ records: [], publicDistributionStatus: "AUTO_SHIP" }),
    /Unsupported publicDistributionStatus/
  );
});

test("P5G15-REPORT-03: Passing local verification or passing human pilot never auto-promotes developer, comparative, or distribution verdicts", () => {
  const trackA = getTrackA("1.1.0");
  const records = [
    ...makeFullPassingParticipant(trackA, "HUM-A001", "sess_a01"),
    ...makeFullPassingParticipant(trackA, "HUM-B002", "sess_b01"),
    ...makeFullPassingParticipant(trackA, "HUM-C003", "sess_c01")
  ];
  const report = generatePilotEvaluationReport({
    protocolVersion: "1.1.0",
    records,
    verificationEvidence: {
      commitSha: "6ac12a6",
      sdkArtifactHash: trackA.sdkArtifactHash,
      protocolFingerprint: trackA.fingerprint,
      environment: "local-linux-sandbox",
      ciVerificationStatus: "LOCAL_ONLY",
      evidenceSource: "independently_verified_by_runner",
      testRunSummary: { total: 598, passed: 598, failed: 0 }
    }
  });
  assert.equal(report.verdicts.ENGINEERING_READINESS, "READY_FOR_CONTROLLED_HUMAN_PILOT_LOCAL_ONLY");
  assert.equal(report.verdicts.EXPERIMENTAL_INFRASTRUCTURE_READINESS, "EXPERIMENTAL_INTEGRITY_LOCALLY_VERIFIED");
  assert.equal(report.verdicts.INDEPENDENT_DEVELOPER_EVIDENCE, "NOT_CONDUCTED");
  assert.equal(report.verdicts.COMPARATIVE_REASONING_EVIDENCE, "NOT_ESTABLISHED");
  assert.equal(report.verdicts.PUBLIC_DISTRIBUTION_READINESS, "OWNER_DECISION_PENDING");
});

// ---------------------------------------------------------------------------
// PROTOCOL INTEGRITY & MANIFEST (P5G15-PROTOCOL-01..03)
// ---------------------------------------------------------------------------

test("P5G15-PROTOCOL-01: Mutated frozen protocol is rejected", () => {
  const trackA = structuredClone(getTrackA("1.1.0"));
  trackA.targetSampleSize.min = 1;
  assert.equal(validateProtocol(trackA).valid, false);
});

test("P5G15-PROTOCOL-02: Mutated protocol with RECOMPUTED embedded SHA-256 is rejected by approved manifest", () => {
  const manifest = loadApprovedProtocolManifest();
  const tampered = structuredClone(getTrackA("1.1.0"));
  tampered.targetSampleSize.min = 1;
  tampered.fingerprint = computeProtocolFingerprint(tampered);

  const mCheck = verifyProtocolAgainstManifest(tampered, manifest);
  assert.equal(mCheck.valid, false);
  assert.equal(mCheck.reason, "manifest_fingerprint_mismatch");

  const fullCheck = validateProtocol(tampered, { manifest });
  assert.equal(fullCheck.valid, false);
});

test("P5G15-PROTOCOL-03: Historical 1.0.0 protocols and fingerprints remain preserved alongside 1.1.0", () => {
  const registry = loadProtocolRegistry();
  const v1 = registry.get("sade-track-a-human-usability", "1.0.0");
  const v11 = registry.get("sade-track-a-human-usability", "1.1.0");
  assert.equal(v1.fingerprint, "a3965a0e3f43388eda3032ac1ca7dceb85269e1fc14e0c075281652178a2d3e8");
  assert.equal(v11.amendmentHistory[1].previousFingerprint, v1.fingerprint);
  assert.equal(v11.amendmentHistory[1].humanDataCollectedBeforeAmendment, 0);
});

// ---------------------------------------------------------------------------
// PRIVACY & HYGIENE HARDENING (P5G15-PRIVACY-01..03)
// ---------------------------------------------------------------------------

test("P5G15-PRIVACY-01: Unexpected nested structuredFeedback fields and non-boolean optional consent are rejected without echoing sensitive values", () => {
  const trackA = getTrackA("1.1.0");
  const res = validateEvaluationRecord(
    makeRec(trackA, "HUM-A001", "sess_01", "T1_CONFIRM_PREMISE", {
      freeTextFeedbackConsent: true,
      structuredFeedback: {
        usabilityRating: 4,
        hiddenExtraField: "TOP_SECRET_VALUE_999"
      }
    }),
    trackA
  );
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes("Unexpected nested field")));
  assert.equal(res.errors.join(" ").includes("TOP_SECRET_VALUE_999"), false);

  const badConsent = validateEvaluationRecord(
    makeRec(trackA, "HUM-A001", "sess_01", "T1_CONFIRM_PREMISE", {
      freeTextFeedbackConsent: "yes"
    }),
    trackA
  );
  assert.equal(badConsent.valid, false);
});

test("P5G15-PRIVACY-02: Mismatched sdkVersion or invalid appVersion against protocol is rejected", () => {
  const trackA = getTrackA("1.1.0");
  const badSdk = validateEvaluationRecord(
    makeRec(trackA, "HUM-A001", "sess_01", "T1_CONFIRM_PREMISE", { sdkVersion: "9.9.9" }),
    trackA
  );
  assert.equal(badSdk.valid, false);
  assert.ok(badSdk.errors.some((e) => e.includes("sdkVersion mismatch")));

  const badApp = validateEvaluationRecord(
    makeRec(trackA, "HUM-A001", "sess_01", "T1_CONFIRM_PREMISE", { appVersion: "0.0.1-wrong" }),
    trackA
  );
  assert.equal(badApp.valid, false);
  assert.ok(badApp.errors.some((e) => e.includes("appVersion mismatch")));
});

test("P5G15-PRIVACY-03: Git-tracked participant export detector flags force-added exports and confirms current repo is clean", () => {
  const simulatedTracked = [
    "README.md",
    "evaluation/participant-exports/p01-session.json",
    "tmp/leak.participant-export.json"
  ];
  const violations = findTrackedParticipantExports(simulatedTracked);
  assert.deepEqual(violations, [
    "evaluation/participant-exports/p01-session.json",
    "tmp/leak.participant-export.json"
  ]);

  const repoAudit = auditRepositoryParticipantExportHygiene(ROOT);
  assert.equal(repoAudit.clean, true, `Unexpected tracked participant exports: ${repoAudit.violations.join(", ")}`);
});

// ---------------------------------------------------------------------------
// GENERAL REGRESSION (P5G15-REGRESSION-01)
// ---------------------------------------------------------------------------

test("P5G15-REGRESSION-01: Synthetic verification data NEVER promotes HUMAN_PILOT_EVIDENCE", () => {
  const fixturePath = path.join(ROOT, "evaluation", "protocols", "fixtures", "synthetic-human-pilot-fixture.json");
  const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const report = generatePilotEvaluationReport({ protocolVersion: "1.0.0", records: fixture });
  assert.equal(report.evidenceSummary.humanParticipantCount, 0);
  assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED");
  assert.equal(report.humanResults.acceptanceGates.zeroPrivacyIncidentsGate, "NOT_EVALUATED");
  assert.equal(report.humanResults.acceptanceGates.overallPilotGate, "NOT_CONDUCTED");
});
