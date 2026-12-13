/**
 * SADE Phase 5G.1 — Experimental Protocol & Evaluation Infrastructure Test Suite
 *
 * Covers all 26 required Phase 5G.1 verification gates:
 *   P5G1-PROTOCOL-01..05, P5G1-METHOD-01..03, P5G1-DATA-01..06,
 *   P5G1-EVIDENCE-01..04, P5G1-STATS-01..03, P5G1-REPORT-01..02,
 *   P5G1-PRIVACY-01..02, P5G1-REGRESSION-01
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  canonicalJsonStringify,
  computeProtocolFingerprint,
  verifyProtocolIntegrity
} from "../evaluation/protocols/canonical.mjs";
import {
  loadProtocolRegistry,
  validateProtocol
} from "../evaluation/protocols/registry.mjs";
import {
  validateEvaluationRecord,
  validateEvaluationDataset
} from "../evaluation/protocols/human-pilot-schema.mjs";
import { analyzePilotEvaluationDataset } from "../evaluation/protocols/pilot-analytics.mjs";
import {
  generatePilotEvaluationReport,
  renderPilotReportMarkdown
} from "../evaluation/protocols/pilot-report-generator.mjs";
import {
  EXPERIMENT_GROUPS,
  RESEARCH_HYPOTHESES
} from "../evaluation/scientific/experiment-config.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const SYNTHETIC_FIXTURE_PATH = path.join(
  ROOT,
  "evaluation",
  "protocols",
  "fixtures",
  "synthetic-human-pilot-fixture.json"
);

function makeValidRecord(protocol, overrides = {}) {
  return {
    schemaVersion: "1.0.0",
    participantCode: "P01-A7K9",
    protocolId: protocol.protocolId,
    protocolVersion: protocol.version,
    protocolFingerprint: protocol.fingerprint,
    sessionId: "sess-p01-001",
    sdkVersion: "0.1.0-rc.1",
    appVersion: "0.1.0-pilot",
    taskId: "T1_CONFIRM_PREMISE",
    taskStatus: "completed",
    unassistedCompletion: true,
    assistanceLevel: "L0_none",
    durationMs: 42000,
    errorCategory: "none",
    comprehensionScore: overrides.taskId === "T3_PROOF_INSPECTOR" ? 2 : null,
    conditionalEntailmentUnderstood: overrides.taskId === "T3_PROOF_INSPECTOR" ? true : null,
    explicitConsent: true,
    freeTextFeedbackConsent: false,
    evidenceProvenance: "developer_authored_synthetic_fixture",
    ...overrides
  };
}

// ---------------------------------------------------------------------------
// PROTOCOL REGISTRY TESTS (P5G1-PROTOCOL-01..05)
// ---------------------------------------------------------------------------

test("P5G1-PROTOCOL-01: Protocol registry loads Track A, B, and C protocols cleanly with valid fingerprints", () => {
  const registry = loadProtocolRegistry();
  assert.equal(registry.list().length, 4);
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const trackB = registry.get("sade-track-b-developer-eval", "1.0.0");
  const trackC = registry.get("sade-track-c-comparative-reasoning", "1.0.0");
  assert.ok(trackA && trackB && trackC);
  for (const p of [trackA, trackB, trackC]) {
    assert.equal(p.status, "frozen");
    assert.equal(p.sdkVersion, "0.1.0-rc.1");
    assert.equal(verifyProtocolIntegrity(p).valid, true);
  }
});

test("P5G1-PROTOCOL-02: Canonical JSON serialization is deterministic across key reorderings", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const reversed = {};
  for (const k of Object.keys(trackA).reverse()) {
    reversed[k] = trackA[k];
  }
  assert.equal(canonicalJsonStringify(trackA), canonicalJsonStringify(reversed));
  assert.equal(computeProtocolFingerprint(trackA), computeProtocolFingerprint(reversed));
  assert.equal(computeProtocolFingerprint(reversed), trackA.fingerprint);
});

test("P5G1-PROTOCOL-03: Frozen protocol mutation is detected and rejected", () => {
  const registry = loadProtocolRegistry();
  const trackA = structuredClone(registry.get("sade-track-a-human-usability", "1.0.0"));
  trackA.targetSampleSize.max = 99;
  const integrity = verifyProtocolIntegrity(trackA);
  assert.equal(integrity.valid, false);
  assert.equal(integrity.reason, "frozen_protocol_tampered");

  const validation = validateProtocol(trackA);
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some((e) => e.includes("integrity violation")));
});

test("P5G1-PROTOCOL-04: Protocol validator rejects missing required fields, bad SemVer, invalid track, and duplicate tasks", () => {
  const bad = validateProtocol({
    schemaVersion: "1.0.0",
    protocolId: "Bad ID!",
    version: "v1",
    track: "unknown_track",
    status: "draft",
    primaryEndpoints: [],
    secondaryEndpoints: [],
    tasks: [
      { taskId: "T1_CONFIRM_PREMISE", title: "One" },
      { taskId: "T1_CONFIRM_PREMISE", title: "Dup" }
    ],
    amendmentHistory: []
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.some((e) => e.includes("Invalid protocolId")));
  assert.ok(bad.errors.some((e) => e.includes("Invalid SemVer")));
  assert.ok(bad.errors.some((e) => e.includes("Invalid research track")));
  assert.ok(bad.errors.some((e) => e.includes("Duplicate taskId")));
});

test("P5G1-PROTOCOL-05: Track A, B, and C are distinct and Track C maps accurately to authoritative Groups A-F", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const trackB = registry.get("sade-track-b-developer-eval", "1.0.0");
  const trackC = registry.get("sade-track-c-comparative-reasoning", "1.0.0");

  assert.equal(trackA.track, "track_a_human_usability");
  assert.equal(trackB.track, "track_b_developer_eval");
  assert.equal(trackC.track, "track_c_comparative_reasoning");

  assert.equal(trackA.tasks.length, 6);
  assert.equal(trackB.tasks.length, 7);
  const gm = trackC.participantEligibility.groupMapping;
  assert.ok(gm.sadeOnlyReasoning.includes("Group A"));
  assert.ok(gm.llmOnlyBaseline.includes("Group B"));
  assert.equal(gm.sadePlusLlm.length, 3);
  assert.ok(gm.oracleAssistedDiagnostic.includes("Group F") && gm.oracleAssistedDiagnostic.includes("NOT ordinary end-user performance"));
  assert.ok(EXPERIMENT_GROUPS.F.name.includes("Oracle") || EXPERIMENT_GROUPS.F.diagnosticOnly === true);
});

// ---------------------------------------------------------------------------
// SCIENTIFIC METHODOLOGY RECONCILIATION TESTS (P5G1-METHOD-01..03)
// ---------------------------------------------------------------------------

test("P5G1-METHOD-01: docs/research-methodology.md has zero empty metric identifiers and zero undefined tokens", () => {
  const md = fs.readFileSync(path.join(ROOT, "docs", "research-methodology.md"), "utf8");
  assert.equal(md.includes("Ölçüt: ``"), false, "Must not contain empty Ölçüt backticks");
  assert.equal(/\bundefined\b/.test(md), false, "Must not contain literal undefined token");
  for (const h of RESEARCH_HYPOTHESES) {
    assert.ok(md.includes(`**${h.id} (`), `Missing hypothesis ${h.id}`);
    assert.ok(md.includes(h.primaryMetric), `Missing primaryMetric ${h.primaryMetric} for ${h.id}`);
  }
  for (const g of Object.values(EXPERIMENT_GROUPS)) {
    assert.ok(md.includes(`Grup ${g.groupId}`), `Missing Group ${g.groupId}`);
  }
});

test("P5G1-METHOD-02: report-generator.mjs binds directly to authoritative EXPERIMENT_GROUPS (groupId, usesRemoteLLM) and RESEARCH_HYPOTHESES (primaryMetric)", () => {
  const src = fs.readFileSync(path.join(ROOT, "evaluation", "scientific", "report-generator.mjs"), "utf8");
  assert.equal(src.includes("g.groupId"), true, "report-generator must reference g.groupId");
  assert.equal(src.includes("g.usesRemoteLLM"), true, "report-generator must reference g.usesRemoteLLM");
  assert.equal(src.includes("h.primaryMetric"), true, "report-generator must reference h.primaryMetric");
  assert.equal(src.includes("g.requiresLiveApi"), false, "stale g.requiresLiveApi field must be removed");
  for (const h of RESEARCH_HYPOTHESES) {
    assert.ok(typeof h.primaryMetric === "string" && h.primaryMetric.length > 0);
    assert.ok(typeof h.comparison === "string" && h.comparison.length > 0);
  }
});

test("P5G1-METHOD-03: evaluation/scientific-summary.md matches authoritative Group A-F definitions without legacy drift", () => {
  const summary = fs.readFileSync(path.join(ROOT, "evaluation", "scientific-summary.md"), "utf8");
  assert.equal(summary.includes("Grup B — LLM-Only (Raw)"), false, "Legacy Group B label must be removed");
  assert.equal(summary.includes("Grup C — LLM-Only (Socratic Prompt)"), false, "Legacy Group C label must be removed");
  assert.ok(summary.includes("Grup A — Local Semantic + SADE"));
  assert.ok(summary.includes("Grup B — Gemini Only (Neutral Socratic Baseline)"));
  assert.ok(summary.includes("Grup F — Gold Input + SADE (Oracle-Assisted Diagnostic)"));
  assert.ok(summary.includes("Skipped (Offline)"));
});

// ---------------------------------------------------------------------------
// STRICT DATA SCHEMA & VALIDATION TESTS (P5G1-DATA-01..06)
// ---------------------------------------------------------------------------

test("P5G1-DATA-01: Schema accepts valid pseudonymous evaluation records conforming to Track A", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const rec = makeValidRecord(trackA);
  const res = validateEvaluationRecord(rec, trackA);
  assert.equal(res.valid, true, res.errors.join("; "));
});

test("P5G1-DATA-02: Schema rejects prohibited personal data fields (top-level and nested)", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const piiSamples = [
    { name: "Ali Veli" },
    { email: "ali@example.com" },
    { phone: "+905551112233" },
    { ipAddress: "127.0.0.1" },
    { rawStatement: "Benim kisisel beyanim" },
    { deviceFingerprint: "fp-123" },
    { freeTextFeedbackConsent: true, structuredFeedback: { tckn: "12345678901" } }
  ];
  for (const extra of piiSamples) {
    const res = validateEvaluationRecord(makeValidRecord(trackA, extra), trackA);
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.includes("Prohibited personal data")));
  }
});

test("P5G1-DATA-03: Schema rejects negative/NaN durations and invalid enum values", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const badDuration = validateEvaluationRecord(makeValidRecord(trackA, { durationMs: -5 }), trackA);
  assert.equal(badDuration.valid, false);
  const nanDuration = validateEvaluationRecord(makeValidRecord(trackA, { durationMs: Number.NaN }), trackA);
  assert.equal(nanDuration.valid, false);
  const badEnum = validateEvaluationRecord(
    makeValidRecord(trackA, {
      taskStatus: "mostly_ok",
      assistanceLevel: "L9_magic",
      errorCategory: "cosmic_ray",
      evidenceProvenance: "trust_me"
    }),
    trackA
  );
  assert.equal(badEnum.valid, false);
  assert.ok(badEnum.errors.length >= 4);
});

test("P5G1-DATA-04: Schema rejects inconsistent completion and assistance combinations", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");

  const c1 = validateEvaluationRecord(makeValidRecord(trackA, { taskStatus: "completed", unassistedCompletion: false }), trackA);
  assert.equal(c1.valid, false);
  const c2 = validateEvaluationRecord(makeValidRecord(trackA, { taskStatus: "completed", assistanceLevel: "L1_clarification_only" }), trackA);
  assert.equal(c2.valid, false);
  const c3 = validateEvaluationRecord(makeValidRecord(trackA, { taskStatus: "completed_with_assistance", unassistedCompletion: false, assistanceLevel: "L0_none" }), trackA);
  assert.equal(c3.valid, false);
  const c4 = validateEvaluationRecord(makeValidRecord(trackA, { taskStatus: "failed", unassistedCompletion: true }), trackA);
  assert.equal(c4.valid, false);
});

test("P5G1-DATA-05: Schema rejects protocol version mismatch, fingerprint mismatch, and unknown taskId", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");

  const badVer = validateEvaluationRecord(makeValidRecord(trackA, { protocolVersion: "0.9.0" }), trackA);
  assert.equal(badVer.valid, false);
  const badFp = validateEvaluationRecord(makeValidRecord(trackA, { protocolFingerprint: "deadbeef" }), trackA);
  assert.equal(badFp.valid, false);
  const badTask = validateEvaluationRecord(makeValidRecord(trackA, { taskId: "T99" }), trackA);
  assert.equal(badTask.valid, false);
});

test("P5G1-DATA-06: Dataset validator rejects conflicting duplicates, excludes non-consented records, and gates free-text feedback", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");

  const r1 = makeValidRecord(trackA, { taskId: "T1_CONFIRM_PREMISE" });
  const rDup = makeValidRecord(trackA, { taskId: "T1_CONFIRM_PREMISE", durationMs: 99999 });
  const dupRes = validateEvaluationDataset([r1, rDup], trackA);
  assert.equal(dupRes.valid, false);
  assert.equal(dupRes.duplicates.length, 1);

  const rNoConsent = makeValidRecord(trackA, { taskId: "T2_CONDITIONAL_INFERENCE", explicitConsent: false });
  const consentRes = validateEvaluationDataset([r1, rNoConsent], trackA);
  assert.equal(consentRes.valid, true);
  assert.equal(consentRes.validRecords.length, 1);
  assert.equal(consentRes.excludedWithoutConsent.length, 1);

  const rBadFeedback = makeValidRecord(trackA, {
    taskId: "T3_PROOF_INSPECTOR",
    freeTextFeedbackConsent: false,
    structuredFeedback: { shortNote: "clear UI" }
  });
  assert.equal(validateEvaluationRecord(rBadFeedback, trackA).valid, false);
});

// ---------------------------------------------------------------------------
// EVIDENCE PROVENANCE & VERDICT SEPARATION TESTS (P5G1-EVIDENCE-01..04)
// ---------------------------------------------------------------------------

test("P5G1-EVIDENCE-01: Synthetic verification fixture NEVER enters human metrics or promotes HUMAN_PILOT_EVIDENCE", () => {
  const fixture = JSON.parse(fs.readFileSync(SYNTHETIC_FIXTURE_PATH, "utf8"));
  const report = generatePilotEvaluationReport({ protocolVersion: "1.0.0", records: fixture });
  assert.equal(report.evidenceSummary.humanParticipantCount, 0);
  assert.equal(report.evidenceSummary.syntheticOrSimulatedParticipantCount, 3);
  assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED");
  assert.equal(report.humanResults.acceptanceGates.overallPilotGate, "NOT_CONDUCTED");
  assert.equal(report.syntheticFixtureResults.acceptanceGates.overallPilotGate, "EXPLORATORY_PILOT_GATES_MET");
});

test("P5G1-EVIDENCE-02: Zero records report strictly outputs NOT_CONDUCTED and null rates", () => {
  const report = generatePilotEvaluationReport({ records: [] });
  assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED");
  assert.equal(report.humanResults.participantCount, 0);
  assert.equal(report.humanResults.criticalTasksParticipantCompletion.rate, null);
  assert.equal(report.humanResults.conditionalEntailmentParticipantComprehension.rate, null);
  assert.equal(report.syntheticFixtureResults, null);
});

test("P5G1-EVIDENCE-03: Report exposes all 6 separated verdicts without conflating engineering and human/distribution readiness", () => {
  const unverified = generatePilotEvaluationReport({ records: [] });
  assert.deepEqual(Object.keys(unverified.verdicts), [
    "ENGINEERING_READINESS",
    "EXPERIMENTAL_INFRASTRUCTURE_READINESS",
    "HUMAN_PILOT_EVIDENCE",
    "INDEPENDENT_DEVELOPER_EVIDENCE",
    "COMPARATIVE_REASONING_EVIDENCE",
    "PUBLIC_DISTRIBUTION_READINESS"
  ]);
  assert.equal(unverified.verdicts.ENGINEERING_READINESS, "UNVERIFIED");
  assert.equal(unverified.verdicts.EXPERIMENTAL_INFRASTRUCTURE_READINESS, "UNVERIFIED");
  assert.equal(unverified.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED");
  assert.equal(unverified.verdicts.INDEPENDENT_DEVELOPER_EVIDENCE, "NOT_CONDUCTED");
  assert.equal(unverified.verdicts.COMPARATIVE_REASONING_EVIDENCE, "NOT_ESTABLISHED");
  assert.equal(unverified.verdicts.PUBLIC_DISTRIBUTION_READINESS, "OWNER_DECISION_PENDING");
});

test("P5G1-EVIDENCE-04: Mixed dataset isolates human and synthetic cohorts without denominator contamination", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const syntheticFixture = JSON.parse(fs.readFileSync(SYNTHETIC_FIXTURE_PATH, "utf8"));
  const oneCompleteHuman = [
    "T1_CONFIRM_PREMISE",
    "T2_CONDITIONAL_INFERENCE",
    "T3_PROOF_INSPECTOR",
    "T4_AMBIGUOUS_STATEMENT",
    "T5_CONTRADICTION_REVISION",
    "T6_SNAPSHOT_RESTORE"
  ].map((taskId) =>
    makeValidRecord(trackA, {
      participantCode: "HUM-9901",
      sessionId: "sess-hum-1",
      taskId,
      conditionalEntailmentUnderstood: taskId === "T3_PROOF_INSPECTOR" ? true : null,
      evidenceProvenance: "human_participant"
    })
  );

  const report = generatePilotEvaluationReport({ protocolVersion: "1.0.0", records: [...syntheticFixture, ...oneCompleteHuman] });
  assert.equal(report.evidenceSummary.humanParticipantCount, 1);
  assert.equal(report.evidenceSummary.syntheticOrSimulatedParticipantCount, 3);
  assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, "IN_PROGRESS_INSUFFICIENT_SAMPLE");
});

// ---------------------------------------------------------------------------
// STATISTICAL INTEGRITY TESTS (P5G1-STATS-01..03)
// ---------------------------------------------------------------------------

test("P5G1-STATS-01: Zero denominators return null (never 0 or NaN) and missing tasks are explicitly counted", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const empty = analyzePilotEvaluationDataset([], trackA);
  assert.equal(empty.valid, true);
  assert.equal(empty.human.criticalTasksParticipantCompletion.rate, null);
  assert.equal(Number.isNaN(empty.human.criticalTasksParticipantCompletion.rate), false);

  // Single participant with only T1 observed -> T2..T6 are missing (5 missing tasks)
  const partial = analyzePilotEvaluationDataset([makeValidRecord(trackA, { taskId: "T1_CONFIRM_PREMISE" })], trackA);
  assert.equal(partial.syntheticOrSimulated.missingTaskCount, 5);
  assert.equal(partial.syntheticOrSimulated.criticalTasksParticipantCompletion.numerator, 0);
  assert.equal(partial.syntheticOrSimulated.criticalTasksParticipantCompletion.denominator, 1);
});

test("P5G1-STATS-02: Participant-level aggregation is primary (6 tasks from 1 participant yield denominator 1, not 6)", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const sixTasks = ["T1_CONFIRM_PREMISE", "T2_CONDITIONAL_INFERENCE", "T3_PROOF_INSPECTOR", "T4_AMBIGUOUS_STATEMENT", "T5_CONTRADICTION_REVISION", "T6_SNAPSHOT_RESTORE"].map((taskId) =>
    makeValidRecord(trackA, {
      taskId,
      conditionalEntailmentUnderstood: taskId === "T3_PROOF_INSPECTOR" ? true : null
    })
  );
  const res = analyzePilotEvaluationDataset(sixTasks, trackA);
  assert.equal(res.syntheticOrSimulated.participantCount, 1);
  assert.equal(res.syntheticOrSimulated.recordCount, 6);
  assert.equal(res.syntheticOrSimulated.criticalTasksParticipantCompletion.denominator, 1);
  assert.equal(res.syntheticOrSimulated.conditionalEntailmentParticipantComprehension.denominator, 1);
  assert.ok(res.syntheticOrSimulated.criticalTasksParticipantCompletion.wilson95.lower >= 0);
  assert.ok(res.syntheticOrSimulated.statisticalInterpretationNote.includes("clustered"));
});

test("P5G1-STATS-03: Acceptance gates fail immediately on conditional entailment misunderstanding or data-loss event", () => {
  const registry = loadProtocolRegistry();
  const trackA = registry.get("sade-track-a-human-usability", "1.0.0");
  const fixture = JSON.parse(fs.readFileSync(SYNTHETIC_FIXTURE_PATH, "utf8"));
  // Flip one participant's T3 conditional entailment to false
  const mutated = structuredClone(fixture);
  const t3 = mutated.find((r) => r.taskId === "T3_PROOF_INSPECTOR");
  t3.comprehensionScore = 0;
  t3.conditionalEntailmentUnderstood = false;

  const res = analyzePilotEvaluationDataset(mutated, trackA);
  assert.equal(res.syntheticOrSimulated.acceptanceGates.conditionalEntailmentGate100Pct, "FAIL");
  assert.equal(res.syntheticOrSimulated.acceptanceGates.overallPilotGate, "FAIL");
});

// ---------------------------------------------------------------------------
// REPRODUCIBLE REPORT GENERATION TESTS (P5G1-REPORT-01..02)
// ---------------------------------------------------------------------------

test("P5G1-REPORT-01: JSON and Markdown report output is deterministic and complete", () => {
  const fixture = JSON.parse(fs.readFileSync(SYNTHETIC_FIXTURE_PATH, "utf8"));
  const r1 = generatePilotEvaluationReport({ protocolVersion: "1.0.0", records: fixture });
  const r2 = generatePilotEvaluationReport({ protocolVersion: "1.0.0", records: fixture });
  assert.deepEqual(r1, r2);

  const md1 = renderPilotReportMarkdown(r1);
  const md2 = renderPilotReportMarkdown(r2);
  assert.equal(md1, md2);
  assert.ok(md1.includes(r1.protocol.fingerprint));
  assert.ok(md1.includes("`HUMAN_PILOT_EVIDENCE` | `NOT_CONDUCTED`"));
  assert.ok(md1.includes("DO NOT constitute human evidence"));
});

test("P5G1-REPORT-02: CLI pilot-report-generator runs cleanly for empty and synthetic fixture inputs", () => {
  const script = path.join(ROOT, "evaluation", "protocols", "pilot-report-generator.mjs");
  const emptyOut = execFileSync(process.execPath, [script, "--format", "json"], { encoding: "utf8" });
  const emptyJson = JSON.parse(emptyOut);
  assert.equal(emptyJson.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED");

  const synthOut = execFileSync(
    process.execPath,
    [script, "--protocol-version", "1.0.0", "--records", SYNTHETIC_FIXTURE_PATH, "--format", "json"],
    { encoding: "utf8" }
  );
  const synthJson = JSON.parse(synthOut);
  assert.equal(synthJson.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED");
  assert.equal(synthJson.evidenceSummary.syntheticOrSimulatedParticipantCount, 3);
});

// ---------------------------------------------------------------------------
// PRIVACY & PILOT KIT TESTS (P5G1-PRIVACY-01..02)
// ---------------------------------------------------------------------------

test("P5G1-PRIVACY-01: .gitignore and .assetsignore both exclude raw participant exports", () => {
  const gitignore = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
  const assetsignore = fs.readFileSync(path.join(ROOT, ".assetsignore"), "utf8");
  for (const content of [gitignore, assetsignore]) {
    assert.ok(content.includes("evaluation/participant-exports/"));
    assert.ok(content.includes("*.participant-export.json"));
  }
});

test("P5G1-PRIVACY-02: Pilot preparation kit exists with separated non-leading Turkish tasks and observer rubric", () => {
  const kitDir = path.join(ROOT, "docs", "pilot-kit");
  const consent = fs.readFileSync(path.join(kitDir, "participant-information-and-consent-tr.md"), "utf8");
  const tasks = fs.readFileSync(path.join(kitDir, "participant-tasks-tr.md"), "utf8");
  const observer = fs.readFileSync(path.join(kitDir, "observer-guide-and-rubric.md"), "utf8");
  const devChecklist = fs.readFileSync(path.join(kitDir, "developer-evaluation-checklist.md"), "utf8");

  assert.ok(consent.includes("katılımcı kodu") || consent.includes("Katılımcı Kodu"));
  assert.ok(tasks.includes("T1_CONFIRM_PREMISE") && tasks.includes("T6_SNAPSHOT_RESTORE"));
  // Participant sheet must not leak observer rubric levels or scoring keys
  assert.equal(tasks.includes("L3_observer_intervention"), false);
  assert.ok(observer.includes("L0_none") && observer.includes("L3_observer_intervention"));
  assert.ok(devChecklist.includes("D1") && devChecklist.includes("D7"));
});

// ---------------------------------------------------------------------------
// REGRESSION GUARD (P5G1-REGRESSION-01)
// ---------------------------------------------------------------------------

test("P5G1-REGRESSION-01: Root package remains private, no LICENSE file was created, and Workbench has zero internal src/ imports", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.private, true);
  assert.equal(fs.existsSync(path.join(ROOT, "LICENSE")), false, "LICENSE must not be created without owner decision");

  const workbenchApp = fs.readFileSync(
    path.join(ROOT, "pilots", "sade-argument-workbench", "app.js"),
    "utf8"
  );
  assert.equal(workbenchApp.includes("../../src/"), false);
  assert.equal(workbenchApp.includes("../../../src/"), false);
});
