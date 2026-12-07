#!/usr/bin/env node
/**
 * Socratest Sprint 07 (v7.0.0) — Deterministic Knowledge Validation & Index CLI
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
import { PhilosophicalOntology } from "../src/ontology/philosophical-ontology.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const mode = process.argv[2] || "validate";

const ontology = new PhilosophicalOntology();
const pipeline = runKnowledgeIngestionPipeline({ ontology });

if (mode === "validate") {
  const summary = {
    command: "knowledge:validate",
    valid: pipeline.valid,
    pipelineVersion: pipeline.pipelineVersion,
    corpusVersion: pipeline.corpusVersion,
    corpusDigest: pipeline.corpusDigest,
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
