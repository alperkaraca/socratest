/**
 * SADE Reproducible Experimental Pilot Report Generator (Phase 5G.1)
 *
 * Generates scientifically honest JSON and Markdown reports with six separate
 * verdicts. Automated engineering tests or synthetic fixtures can NEVER promote
 * human evidence or public distribution verdicts.
 *
 * Usage:
 *   node evaluation/protocols/pilot-report-generator.mjs [--records path/to/records.json] [--format markdown|json]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadProtocolRegistry } from "./registry.mjs";
import { analyzePilotEvaluationDataset } from "./pilot-analytics.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function generatePilotEvaluationReport({
  protocolId = "sade-track-a-human-usability",
  protocolVersion = "1.0.0",
  records = [],
  engineeringVerified = true,
  developerEvidenceStatus = "NOT_CONDUCTED",
  comparativeEvidenceStatus = "NOT_ESTABLISHED",
  publicDistributionStatus = "OWNER_DECISION_PENDING",
  registryDir = __dirname
} = {}) {
  const registry = loadProtocolRegistry(registryDir);
  const protocol = registry.get(protocolId, protocolVersion);
  if (!protocol) {
    throw new Error(`Protocol not found in registry: ${protocolId}@${protocolVersion}`);
  }

  const analysis = analyzePilotEvaluationDataset(records, protocol);
  if (!analysis.valid) {
    throw new Error(`Invalid evaluation dataset: ${analysis.errors.join("; ")}`);
  }

  const humanCount = analysis.human.participantCount;
  const syntheticCount = analysis.syntheticOrSimulated.participantCount;

  // Human pilot verdict depends STRICTLY on human_participant records (never synthetic/simulated!)
  let humanPilotVerdict = "NOT_CONDUCTED";
  if (humanCount > 0) {
    const gate = analysis.human.acceptanceGates.overallPilotGate;
    if (gate === "EXPLORATORY_PILOT_GATES_MET") humanPilotVerdict = "EXPLORATORY_PILOT_PASSED";
    else if (gate === "FAIL") humanPilotVerdict = "PILOT_GATES_FAILED";
    else humanPilotVerdict = "IN_PROGRESS_INSUFFICIENT_SAMPLE";
  }

  const verdicts = {
    ENGINEERING_READINESS: engineeringVerified ? "READY_FOR_CONTROLLED_HUMAN_PILOT" : "NOT_READY",
    EXPERIMENTAL_INFRASTRUCTURE_READINESS: "EXPERIMENTAL_INFRASTRUCTURE_READY",
    HUMAN_PILOT_EVIDENCE: humanPilotVerdict,
    INDEPENDENT_DEVELOPER_EVIDENCE: developerEvidenceStatus,
    COMPARATIVE_REASONING_EVIDENCE: comparativeEvidenceStatus,
    PUBLIC_DISTRIBUTION_READINESS: publicDistributionStatus
  };

  const report = {
    reportSchemaVersion: "1.0.0",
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
      "Exploratory 3–5 volunteer usability studies cannot establish statistically significant population-level usability.",
      "Multiple tasks performed by the same participant are clustered observations and are not treated as statistically independent.",
      "Deterministic proof replay verifies logical consistency under confirmed premises, not external real-world truth.",
      "Pseudonymous participant codes provide pseudonymity, not guaranteed anonymity if unreviewed free text is shared."
    ],
    unresolvedResearchQuestions: [
      "Real-world comprehension of conditional entailment among non-technical human users (pending Track A execution).",
      "Independent external developer integration friction using only the packed SDK tarball (pending Track B execution).",
      "Live comparative performance of SADE+LLM vs LLM-only under identical prompt budgets (pending Track C live execution)."
    ]
  };

  return report;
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
    ``,
    `## Verdicts (Strictly Separated)`,
    ``,
    `| Dimension | Verdict |`,
    `| :--- | :--- |`,
    ...Object.entries(report.verdicts).map(([k, v]) => `| \`${k}\` | \`${v}\` |`),
    ``,
    `## Human Participant Evidence (\`human_participant\`)`,
    ``,
    `- **Human Participants:** ${h.participantCount}`,
    `- **Excluded Without Explicit Consent:** ${report.evidenceSummary.excludedWithoutConsentCount}`,
    `- **Missing Tasks:** ${h.missingTaskCount}`,
    `- **Critical Tasks Unassisted (Participant-Level):** ${fmtRate(h.criticalTasksParticipantCompletion)}`,
    `- **Conditional Entailment Understood (Participant-Level):** ${fmtRate(h.conditionalEntailmentParticipantComprehension)}`,
    `- **Data-Loss Events / Unhandled Errors / Privacy Incidents:** ${h.dataLossEventCount} / ${h.unhandledAppErrorCount} / ${h.privacyIncidentCount}`,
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
      `- **Data-Loss / Unhandled Errors / Privacy Incidents:** ${s.dataLossEventCount} / ${s.unhandledAppErrorCount} / ${s.privacyIncidentCount}`,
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
  let format = "markdown";
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--records" && args[i + 1]) {
      recordsPath = args[i + 1];
      i += 1;
    } else if (args[i] === "--format" && args[i + 1]) {
      format = args[i + 1];
      i += 1;
    }
  }
  const records = recordsPath ? JSON.parse(fs.readFileSync(path.resolve(recordsPath), "utf8")) : [];
  const report = generatePilotEvaluationReport({ records });
  if (format === "json") {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(renderPilotReportMarkdown(report));
  }
}
