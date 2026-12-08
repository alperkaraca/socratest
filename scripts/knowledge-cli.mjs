#!/usr/bin/env node
/**
 * Socratest Sprint 07 (v7.0.0) — Deterministic Knowledge Validation, Source Ledger & Index CLI
 *
 * Usage:
 *   node scripts/knowledge-cli.mjs validate
 *   node scripts/knowledge-cli.mjs index
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runKnowledgeIngestionPipeline } from "../src/knowledge/knowledge-ingestion.js";
import { DeterministicKnowledgeIndex } from "../src/knowledge/knowledge-index.js";
import { SOURCE_REGISTRY, getSourceCoverageSummary } from "../src/knowledge/source-registry.js";
import { PHILOSOPHICAL_KNOWLEDGE_UNITS } from "../src/knowledge/philosophical-corpus.js";
import { PhilosophicalOntology } from "../src/ontology/philosophical-ontology.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const mode = process.argv[2] || "validate";

const ontology = new PhilosophicalOntology();
const pipeline = runKnowledgeIngestionPipeline({ ontology });

if (mode === "validate") {
  const coverage = getSourceCoverageSummary();
  const ledger = {
    ledgerVersion: "7.0.0",
    auditDate: "2026-12-08",
    auditMethod: "web_metadata_audit_search_verified",
    coverageSummary: coverage,
    provenanceDisclosure: {
      bibliographicMetadataHashed: true,
      originalFullTextsMirroredOrHashed: false,
      verbatimPassagesHashed: false,
      analyticalSummariesHashed: true,
      noteTr: "Kaynak kayıtlarındaki bibliographicMetadataHash yalnızca bibliyografik üst verinin özetidir; sourceDocumentHash ve sourcePassageHash dürüstçe null bırakılmıştır çünkü tam metinler yerel olarak barındırılmamış ve hashlenmemiştir."
    },
    sources: SOURCE_REGISTRY.map(s => ({
      sourceId: s.sourceId,
      title: s.title,
      titleTr: s.titleTr,
      author: s.author,
      translator: s.translator,
      editor: s.editor,
      publisher: s.publisher,
      publicationDate: s.publicationDate,
      edition: s.edition,
      sourceType: s.sourceType,
      canonicalUrl: s.canonicalUrl,
      licenseStatus: s.licenseStatus,
      redistributionPermission: s.redistributionPermission,
      verificationStatus: s.verificationStatus,
      referencedPrimaryWork: s.referencedPrimaryWork,
      consultedEvidenceSource: s.consultedEvidenceSource,
      bibliographicMetadataHash: s.bibliographicMetadataHash,
      sourceDocumentHash: s.sourceDocumentHash,
      originalTextInspected: s.originalTextInspected,
      verificationLimitations: s.verificationLimitations,
      linkedUnitCount: PHILOSOPHICAL_KNOWLEDGE_UNITS.filter(u => u.sourceId === s.sourceId).length
    }))
  };

  const ledgerPath = path.join(rootDir, "evaluation", "source-verification-ledger.json");
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + "\n", "utf8");

  const summary = {
    command: "knowledge:validate",
    valid: pipeline.valid,
    pipelineVersion: pipeline.pipelineVersion,
    corpusVersion: pipeline.corpusVersion,
    corpusDigest: pipeline.corpusDigest,
    ledgerPath: "evaluation/source-verification-ledger.json",
    sourceCoverage: coverage,
    counts: pipeline.counts,
    stagesPassed: pipeline.stages.filter(s => s.passed).length,
    totalStages: pipeline.stages.length,
    errors: pipeline.errors,
    warnings: pipeline.warnings
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!pipeline.valid) {
    process.exitCode = 1;
  }
} else if (mode === "index") {
  const index = new DeterministicKnowledgeIndex({ ontology, ingestion: pipeline });
  const manifest = index.toManifest();
  const outPath = path.join(rootDir, "evaluation", "knowledge-index-manifest.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(JSON.stringify({
    command: "knowledge:index",
    manifestPath: "evaluation/knowledge-index-manifest.json",
    ...manifest
  }, null, 2));
  if (!manifest.validationPassed) {
    process.exitCode = 1;
  }
} else {
  console.error(`Unknown mode: ${mode}. Use 'validate' or 'index'.`);
  process.exitCode = 1;
}
