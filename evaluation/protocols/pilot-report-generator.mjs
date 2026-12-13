/**
 * SADE Reproducible Experimental Pilot Report Generator (Phase 5G.1 / 5G.1.5 / 5G.2)
 *
 * Generates scientifically honest JSON and Markdown reports with six strictly
 * separated verdicts and four-tier verification evidence discipline:
 *   1. OWNER_REPORTED
 *   2. SCHEMA_VALIDATED_RECORD
 *   3. LOCALLY_EXECUTED_TEST_EVIDENCE
 *   4. INDEPENDENTLY_VERIFIED_REMOTE_CI
 *
 * Defaults Track A to active protocol `1.1.0` (historical `1.0.0` explicitly selectable).
 * CLI accepts `--records <path>` (array or full Research Console export bundle) and `--safety-events <path>`.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProtocolRegistry, ACTIVE_PROTOCOL_VERSIONS } from "./registry.mjs";
import { analyzePilotEvaluationDataset } from "./pilot-analytics.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const EXPECTED_REPOSITORY = "alperkaraca/socratest";
export const MIN_REQUIRED_REGRESSION_TESTS = 500;

export const VALID_DEVELOPER_EVIDENCE_STATUSES = Object.freeze([
  "NOT_CONDUCTED",
  "IN_PROGRESS",
  "EVIDENCE_COLLECTED_WITH_ISSUES",
  "PASSED"
]);

export const VALID_COMPARATIVE_EVIDENCE_STATUSES = Object.freeze([
  "NOT_ESTABLISHED",
  "OFFLINE_ONLY_DIAGNOSTIC",
  "LIVE_EXECUTION_IN_PROGRESS",
  "ESTABLISHED_WITH_PAIRED_LIVE_EVIDENCE"
]);

export const VALID_PUBLIC_DISTRIBUTION_STATUSES = Object.freeze([
  "OWNER_DECISION_PENDING",
  "PRIVATE_PILOT_ONLY",
  "APPROVED_FOR_PUBLIC_RELEASE"
]);

export const VALID_CI_VERIFICATION_STATUSES = Object.freeze([
  "LOCAL_ONLY",
  "PENDING_NEW_VERIFICATION",
  "REMOTE_CI_VERIFIED"
]);

export const VALID_EVIDENCE_SOURCES = Object.freeze([
  "owner_provided",
  "independently_verified_by_runner"
]);

function evaluateVerificationEvidence(verificationEvidence, protocol) {
  if (!verificationEvidence || typeof verificationEvidence !== "object") {
    return {
      verified: false,
      verificationLevel: "UNVERIFIED",
      engineeringReadiness: "UNVERIFIED",
      infrastructureReadiness: "UNVERIFIED",
      reason: "No verificationEvidence object supplied.",
      ownerProvidedEvidence: null,
      independentlyVerifiedEvidence: null
    };
  }

  const errors = [];
  if (typeof verificationEvidence.commitSha !== "string" || !/^[0-9a-f]{7,40}$/i.test(verificationEvidence.commitSha)) {
    errors.push("Invalid or missing commitSha.");
  }
  if (typeof verificationEvidence.sdkArtifactHash !== "string" || verificationEvidence.sdkArtifactHash !== protocol.sdkArtifactHash) {
    errors.push("sdkArtifactHash missing or does not match protocol sdkArtifactHash.");
  }
  if (verificationEvidence.protocolFingerprint !== protocol.fingerprint) {
    errors.push("protocolFingerprint missing or does not match loaded protocol fingerprint.");
  }
  if (typeof verificationEvidence.environment !== "string" || !verificationEvidence.environment.trim()) {
    errors.push("Missing verification environment description.");
  }
  if (!VALID_CI_VERIFICATION_STATUSES.includes(verificationEvidence.ciVerificationStatus)) {
    errors.push("Invalid ciVerificationStatus.");
  }
  if (!VALID_EVIDENCE_SOURCES.includes(verificationEvidence.evidenceSource)) {
    errors.push("Invalid evidenceSource.");
  }
  const summary = verificationEvidence.testRunSummary;
  if (
    !summary ||
    typeof summary !== "object" ||
    !Number.isInteger(summary.total) ||
    !Number.isInteger(summary.passed) ||
    !Number.isInteger(summary.failed) ||
    summary.total < MIN_REQUIRED_REGRESSION_TESTS ||
    summary.failed !== 0 ||
    summary.passed !== summary.total
  ) {
    errors.push(`testRunSummary must report total >= ${MIN_REQUIRED_REGRESSION_TESTS}, failed === 0, and passed === total.`);
  }

  const normalizedRecord = {
    commitSha: verificationEvidence.commitSha || null,
    sdkArtifactHash: verificationEvidence.sdkArtifactHash || null,
    protocolFingerprint: verificationEvidence.protocolFingerprint || null,
    environment: verificationEvidence.environment || null,
    ciVerificationStatus: verificationEvidence.ciVerificationStatus || null,
    remoteCiRunId: verificationEvidence.remoteCiRunId || null,
    remoteCiVerification: verificationEvidence.remoteCiVerification || null,
    evidenceSource: verificationEvidence.evidenceSource || null,
    testRunSummary: verificationEvidence.testRunSummary || null,
    validationErrors: errors
  };

  const ownerProvidedEvidence =
    verificationEvidence.evidenceSource === "owner_provided" ? normalizedRecord : null;
  const independentlyVerifiedEvidence =
    verificationEvidence.evidenceSource === "independently_verified_by_runner" ? normalizedRecord : null;

  if (errors.length > 0) {
    return {
      verified: false,
      verificationLevel: "UNVERIFIED",
      engineeringReadiness: "UNVERIFIED",
      infrastructureReadiness: "UNVERIFIED",
      reason: errors.join(" "),
      ownerProvidedEvidence,
      independentlyVerifiedEvidence
    };
  }

  // Owner-provided claims cannot self-certify as independent verification
  if (verificationEvidence.evidenceSource === "owner_provided") {
    return {
      verified: false,
      verificationLevel: "OWNER_REPORTED",
      engineeringReadiness: "OWNER_REPORTED_UNVERIFIED",
      infrastructureReadiness: "OWNER_REPORTED_UNVERIFIED",
      reason: "Evidence record is owner-reported and has not been independently verified by the runner or GitHub Actions.",
      ownerProvidedEvidence,
      independentlyVerifiedEvidence
    };
  }

  // Independently verified remote CI requires full 40-hex commit SHA and verified remote CI proof
  if (verificationEvidence.ciVerificationStatus === "REMOTE_CI_VERIFIED") {
    const rci = verificationEvidence.remoteCiVerification;
    const remoteValid =
      rci &&
      typeof rci === "object" &&
      rci.independentlyFetched === true &&
      rci.repository === EXPECTED_REPOSITORY &&
      /^[0-9a-f]{40}$/i.test(verificationEvidence.commitSha) &&
      rci.headSha === verificationEvidence.commitSha &&
      typeof rci.runId === "string" &&
      /^\d+$/.test(rci.runId) &&
      rci.status === "completed" &&
      rci.conclusion === "success" &&
      rci.requiredJobsPassed === true;

    if (!remoteValid) {
      return {
        verified: false,
        verificationLevel: "SCHEMA_VALIDATED_RECORD",
        engineeringReadiness: "UNVERIFIED",
        infrastructureReadiness: "UNVERIFIED",
        reason: "Remote CI claim lacks independent GitHub Actions verification (repo, 40-hex commit match, completed success, and mandatory jobs).",
        ownerProvidedEvidence,
        independentlyVerifiedEvidence
      };
    }

    return {
      verified: true,
      verificationLevel: "INDEPENDENTLY_VERIFIED_REMOTE_CI",
      engineeringReadiness: "READY_FOR_CONTROLLED_HUMAN_PILOT",
      infrastructureReadiness: "EXPERIMENTAL_INTEGRITY_CI_VERIFIED",
      reason: `Independently verified against GitHub Actions run ${rci.runId} for ${EXPECTED_REPOSITORY}@${rci.headSha.slice(0, 7)}.`,
      ownerProvidedEvidence,
      independentlyVerifiedEvidence
    };
  }

  // Locally executed runner evidence
  return {
    verified: true,
    verificationLevel: "LOCALLY_EXECUTED_TEST_EVIDENCE",
    engineeringReadiness: "READY_FOR_CONTROLLED_HUMAN_PILOT_LOCAL_ONLY",
    infrastructureReadiness: "EXPERIMENTAL_INTEGRITY_LOCALLY_VERIFIED",
    reason: "Verified locally by runner; remote GitHub Actions verification is pending.",
    ownerProvidedEvidence,
    independentlyVerifiedEvidence
  };
}

export function generatePilotEvaluationReport({
  protocolId = "sade-track-a-human-usability",
  protocolVersion = ACTIVE_PROTOCOL_VERSIONS[protocolId] || "1.0.0",
  records = [],
  safetyEvents = [],
  primarySessionByParticipant = null,
  verificationEvidence = null,
  developerEvidenceStatus = "NOT_CONDUCTED",
  comparativeEvidenceStatus = "NOT_ESTABLISHED",
  publicDistributionStatus = "OWNER_DECISION_PENDING",
  registryDir = __dirname
} = {}) {
  if (!VALID_DEVELOPER_EVIDENCE_STATUSES.includes(developerEvidenceStatus)) {
    throw new Error(`Unsupported developerEvidenceStatus: ${String(developerEvidenceStatus)}`);
  }
  if (!VALID_COMPARATIVE_EVIDENCE_STATUSES.includes(comparativeEvidenceStatus)) {
    throw new Error(`Unsupported comparativeEvidenceStatus: ${String(comparativeEvidenceStatus)}`);
  }
  if (!VALID_PUBLIC_DISTRIBUTION_STATUSES.includes(publicDistributionStatus)) {
    throw new Error(`Unsupported publicDistributionStatus: ${String(publicDistributionStatus)}`);
  }

  const registry = loadProtocolRegistry(registryDir);
  const protocol = registry.get(protocolId, protocolVersion);
  if (!protocol) {
    throw new Error(`Protocol not found in registry: ${protocolId}@${protocolVersion}`);
  }

  const analysis = analyzePilotEvaluationDataset(records, protocol, {
    safetyEvents,
    primarySessionByParticipant
  });
  if (!analysis.valid) {
    throw new Error(`Invalid evaluation dataset: ${analysis.errors.join("; ")}`);
  }

  const verification = evaluateVerificationEvidence(verificationEvidence, protocol);

  const humanCount = analysis.human.participantCount;
  const syntheticCount = analysis.syntheticOrSimulated.participantCount;
  const anyHumanSafetyIncident =
    analysis.human.privacyIncidentCount > 0 ||
    analysis.human.dataLossEventCount > 0 ||
    analysis.human.unhandledAppErrorCount > 0 ||
    analysis.human.proofReplayMismatchCount > 0;

  let humanPilotVerdict = "NOT_CONDUCTED";
  if (humanCount > 0 || anyHumanSafetyIncident) {
    const gate = analysis.human.acceptanceGates.overallPilotGate;
    if (gate === "EXPLORATORY_PILOT_GATES_MET") humanPilotVerdict = "EXPLORATORY_PILOT_PASSED";
    else if (gate === "FAIL") humanPilotVerdict = "PILOT_GATES_FAILED";
    else humanPilotVerdict = "IN_PROGRESS_INSUFFICIENT_SAMPLE";
  }

  const verdicts = {
    ENGINEERING_READINESS: verification.engineeringReadiness,
    EXPERIMENTAL_INFRASTRUCTURE_READINESS: verification.infrastructureReadiness,
    HUMAN_PILOT_EVIDENCE: humanPilotVerdict,
    INDEPENDENT_DEVELOPER_EVIDENCE: developerEvidenceStatus,
    COMPARATIVE_REASONING_EVIDENCE: comparativeEvidenceStatus,
    PUBLIC_DISTRIBUTION_READINESS: publicDistributionStatus
  };

  return {
    reportSchemaVersion: "1.2.0",
    protocol: {
      protocolId: protocol.protocolId,
      version: protocol.version,
      status: protocol.status,
      fingerprint: protocol.fingerprint,
      track: protocol.track
    },
    softwareBaseline: {
      baselineCommit: protocol.baselineCommit,
      sdkVersion: protocol.sdkVersion,
      sdkArtifactHash: protocol.sdkArtifactHash,
      socraTestAppVersion: "7.0.0"
    },
    verificationBasis: {
      verified: verification.verified,
      verificationLevel: verification.verificationLevel,
      reason: verification.reason,
      ownerProvidedEvidence: verification.ownerProvidedEvidence,
      independentlyVerifiedEvidence: verification.independentlyVerifiedEvidence
    },
    verdicts,
    evidenceSummary: {
      humanParticipantCount: humanCount,
      syntheticOrSimulatedParticipantCount: syntheticCount,
      excludedWithoutConsentCount: analysis.excludedWithoutConsentCount,
      provenancePolicy:
        "Synthetic and simulated records are isolated for automated pipeline verification only and never contribute to HUMAN_PILOT_EVIDENCE."
    },
    humanResults: analysis.human,
    syntheticFixtureResults: syntheticCount > 0 ? analysis.syntheticOrSimulated : null,
    methodologicalLimitations: [
      "Zero observed safety incidents with N=0 human participants is NOT evidence of human safety.",
      "Exploratory 3–5 volunteer usability studies cannot establish statistically significant population-level usability.",
      "Multiple tasks performed by the same participant are clustered observations and are not treated as statistically independent.",
      "Field-name PII filtering does not guarantee that free-text field values contain no personal information.",
      "A Git-tracked protocol manifest with SHA-256 hashes detects local drift, not cryptographic digital signatures.",
      "Deterministic proof replay verifies logical consistency under confirmed premises, not external real-world truth."
    ],
    unresolvedResearchQuestions: [
      "Real-world comprehension of conditional entailment among non-technical human users (pending Track A execution).",
      "Independent external developer integration friction using only the packed SDK tarball (pending Track B execution).",
      "Live comparative performance of SADE+LLM vs LLM-only under identical prompt budgets (pending Track C live execution)."
    ]
  };
}

export function renderPilotReportMarkdown(report) {
  const h = report.humanResults;
  const s = report.syntheticFixtureResults;
  const fmtRate = (obj) =>
    obj && obj.rate !== null ? `${obj.numerator}/${obj.denominator} (${(obj.rate * 100).toFixed(1)}%)` : "Not evaluated (N=0)";

  const lines = [
    `# SADE Experimental Evaluation Report`,
    ``,
    `- **Protocol:** \`${report.protocol.protocolId}@${report.protocol.version}\` (\`${report.protocol.status}\`)`,
    `- **Protocol Fingerprint (SHA-256):** \`${report.protocol.fingerprint}\``,
    `- **Baseline:** Commit \`${report.softwareBaseline.baselineCommit}\` · SDK \`${report.softwareBaseline.sdkVersion}\` · SocraTest \`${report.softwareBaseline.socraTestAppVersion}\``,
    `- **Verification Basis (\`${report.verificationBasis.verificationLevel}\`):** ${report.verificationBasis.reason}`,
    ``,
    `## Verdicts (Strictly Separated)`,
    ``,
    `| Dimension | Verdict |`,
    `| :--- | :--- |`,
    ...Object.entries(report.verdicts).map(([k, v]) => `| \`${k}\` | \`${v}\` |`),
    ``,
    `## Human Participant Evidence (\`human_participant\`)`,
    ``,
    `- **Enrolled / Observed / Completed / Withdrawn:** ${h.participantAccounting.enrolledParticipants} / ${h.participantAccounting.observedParticipants} / ${h.participantAccounting.completedParticipants} / ${h.participantAccounting.withdrawnParticipants}`,
    `- **Evaluable (Critical Tasks / Conditional Entailment):** ${h.participantAccounting.evaluableForCriticalTasks} / ${h.participantAccounting.evaluableForConditionalEntailment}`,
    `- **Excluded Without Explicit Consent:** ${report.evidenceSummary.excludedWithoutConsentCount}`,
    `- **Missing Tasks (Primary Sessions):** ${h.missingTaskCount}`,
    `- **Repeated Sessions Isolated:** ${h.repeatedSessionSummary.repeatedSessionCount} (${h.repeatedSessionSummary.repeatedRecordCount} records)`,
    `- **Critical Tasks Unassisted (Participant-Level):** ${fmtRate(h.criticalTasksParticipantCompletion)} [Gate: \`${h.acceptanceGates.criticalTaskCompletionGate80Pct}\`]`,
    `- **Conditional Entailment Understood (Participant-Level):** ${fmtRate(h.conditionalEntailmentParticipantComprehension)} [Gate: \`${h.acceptanceGates.conditionalEntailmentGate100Pct}\`]`,
    `- **Privacy / Data-Loss / Unhandled Errors / Proof-Replay Mismatch:** ${h.privacyIncidentCount} / ${h.dataLossEventCount} / ${h.unhandledAppErrorCount} / ${h.proofReplayMismatchCount}`,
    `- **Overall Human Pilot Gate:** \`${h.acceptanceGates.overallPilotGate}\``
  ];

  if (s) {
    lines.push(
      ``,
      `## Synthetic / Simulated Verification Fixture (NON-HUMAN — ISOLATED)`,
      ``,
      `> *Warning: The figures below come strictly from \`developer_authored_synthetic_fixture\` / \`simulated_run\` records for automated pipeline verification and DO NOT constitute human evidence.*`,
      ``,
      `- **Synthetic Participants:** ${s.participantCount}`,
      `- **Critical Tasks Unassisted (Synthetic Participant-Level):** ${fmtRate(s.criticalTasksParticipantCompletion)}`,
      `- **Conditional Entailment Understood (Synthetic Participant-Level):** ${fmtRate(s.conditionalEntailmentParticipantComprehension)}`,
      `- **Privacy / Data-Loss / Unhandled Errors / Proof-Replay Mismatch:** ${s.privacyIncidentCount} / ${s.dataLossEventCount} / ${s.unhandledAppErrorCount} / ${s.proofReplayMismatchCount}`,
      `- **Synthetic Gate Check:** \`${s.acceptanceGates.overallPilotGate}\``
    );
  }

  lines.push(
    ``,
    `## Methodological Limitations`,
    ...report.methodologicalLimitations.map((m) => `- ${m}`)
  );

  return lines.join("\n") + "\n";
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  let recordsPath = null;
  let safetyEventsPath = null;
  let format = "markdown";
  let protocolVersion = null;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--records" && args[i + 1]) {
      recordsPath = args[i + 1];
      i += 1;
    } else if (args[i] === "--safety-events" && args[i + 1]) {
      safetyEventsPath = args[i + 1];
      i += 1;
    } else if (args[i] === "--format" && args[i + 1]) {
      format = args[i + 1];
      i += 1;
    } else if (args[i] === "--protocol-version" && args[i + 1]) {
      protocolVersion = args[i + 1];
      i += 1;
    }
  }

  let records = [];
  let safetyEvents = [];
  let primarySessionByParticipant = null;

  if (recordsPath) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(recordsPath), "utf8"));
    if (Array.isArray(raw)) {
      records = raw;
    } else if (raw && typeof raw === "object") {
      records = Array.isArray(raw.records) ? raw.records : [];
      if (Array.isArray(raw.safetyEvents)) {
        safetyEvents.push(...raw.safetyEvents);
      }
      if (raw.primarySessionByParticipant && typeof raw.primarySessionByParticipant === "object") {
        primarySessionByParticipant = raw.primarySessionByParticipant;
      }
      if (!protocolVersion && raw.protocol?.version) {
        protocolVersion = raw.protocol.version;
      }
    }
  }

  if (safetyEventsPath) {
    const extraSafety = JSON.parse(fs.readFileSync(path.resolve(safetyEventsPath), "utf8"));
    if (Array.isArray(extraSafety)) {
      safetyEvents.push(...extraSafety);
    }
  }

  const report = generatePilotEvaluationReport({
    protocolVersion: protocolVersion || ACTIVE_PROTOCOL_VERSIONS["sade-track-a-human-usability"],
    records,
    safetyEvents,
    primarySessionByParticipant
  });
  if (format === "json") {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(renderPilotReportMarkdown(report));
  }
}
