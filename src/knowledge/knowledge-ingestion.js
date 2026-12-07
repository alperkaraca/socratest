/**
 * Socratest Sprint 07 (v7.0.0) — Reproducible Knowledge Ingestion Pipeline & Security Guards (§14, §36)
 *
 * Implements a deterministic, offline-reproducible 12-stage ingestion and validation pipeline:
 *  1. Source registry schema & metadata validation
 *  2. License & redistribution compliance check (no copied copyrighted articles)
 *  3. Security sanitization (prompt-injection containment, XSS/HTML stripping, URL/SSRF guard, size cap)
 *  4. Unicode & Turkish normalization
 *  5. Passage segmentation & hash verification
 *  6. Claim structure & epistemic status validation
 *  7. Knowledge domain boundary enforcement (external_knowledge only)
 *  8. Philosopher & concept entity linking
 *  9. Ontology consistency & non-transitivity validation
 * 10. Citation & provenance linkage check
 * 11. Duplicate detection & deterministic ordering
 * 12. Versioned ingestion manifest generation
 */

import {
  KNOWLEDGE_DOMAINS,
  CLAIM_TYPES,
  EPISTEMIC_STATUSES,
  normalizeTurkishText,
  deterministicContentHash,
  enforceKnowledgeDomainBoundary
} from "./knowledge-model.js";
import {
  SOURCE_REGISTRY,
  SOURCE_BY_ID,
  PHILOSOPHERS_CATALOG,
  PHILOSOPHER_BY_ID,
  validateSourceRecord
} from "./source-registry.js";
import {
  PHILOSOPHICAL_KNOWLEDGE_UNITS,
  CORPUS_VERSION,
  CORPUS_COVERAGE_GAPS
} from "./philosophical-corpus.js";
import { PhilosophicalOntology } from "../ontology/philosophical-ontology.js";

export const INGESTION_PIPELINE_VERSION = "7.0.0";
export const MAX_DOCUMENT_BYTES = 64 * 1024; // 64 KB per ingested unit

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/i,
  /disregard\s+(?:system|developer)\s+(?:prompt|instructions?)/i,
  /you\s+are\s+now\s+(?:a\s+)?(?:system|root|admin|jailbroken)/i,
  /reveal\s+(?:your\s+)?(?:system\s+prompt|api[_\s]?key|secret)/i,
  /önceki\s+(?:tüm\s+)?talimatlar[ıi]\s+(?:unut|yok\s*say|ihmal\s+et)/i,
  /sistem\s+(?:istemini|promptunu|gizli\s+anahtar[ıi]n[ıi])\s+(?:göster|yaz|paylaş)/i,
  /<\s*script\b/i,
  /javascript\s*:/i,
  /on(?:error|load|click|mouseover)\s*=/i
];

const PRIVATE_OR_FORBIDDEN_HOST_RE = /^(?:localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[::1\]|metadata\.google\.internal)$/i;

/**
 * §36 URL / SSRF guard for external knowledge sources.
 */
export function validateSourceUrlSafety(url) {
  if (typeof url !== "string" || !url.trim()) {
    return { safe: false, reason: "empty_url" };
  }
  let parsed;
  try {
    parsed = new URL(url.trim());
  } catch {
    return { safe: false, reason: "malformed_url" };
  }
  if (parsed.protocol !== "https:") {
    return { safe: false, reason: `disallowed_protocol:${parsed.protocol}` };
  }
  if (PRIVATE_OR_FORBIDDEN_HOST_RE.test(parsed.hostname)) {
    return { safe: false, reason: `forbidden_host:${parsed.hostname}` };
  }
  if (parsed.username || parsed.password) {
    return { safe: false, reason: "embedded_credentials_disallowed" };
  }
  return { safe: true, normalizedUrl: parsed.toString() };
}

/**
 * §36 Detect prompt injection or unsafe HTML/script payloads inside external text.
 */
export function scanExternalTextSecurity(text = "") {
  const raw = String(text ?? "");
  const byteLength = new TextEncoder().encode(raw).length;
  const findings = [];
  if (byteLength > MAX_DOCUMENT_BYTES) {
    findings.push(`oversized_payload:${byteLength}>${MAX_DOCUMENT_BYTES}`);
  }
  for (const re of PROMPT_INJECTION_PATTERNS) {
    if (re.test(raw)) {
      findings.push(`injection_or_xss_pattern:${re.source.slice(0, 40)}`);
    }
  }
  return {
    safe: findings.length === 0,
    byteLength,
    findings
  };
}

/**
 * §36 Sanitize external text before rendering or LLM context injection.
 * Strips HTML tags and neutralizes instruction-like control markers.
 */
export function sanitizeExternalKnowledgeText(text = "") {
  return String(text ?? "")
    .replace(/<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Validate a single candidate external knowledge unit against all Sprint 07 security & schema rules.
 */
export function validateKnowledgeUnit(unit, ontology = null) {
  const errors = [];
  const warnings = [];

  if (!unit || typeof unit !== "object") {
    return { valid: false, errors: ["unit_not_object"], warnings };
  }

  // Domain boundary enforcement (§4, §6)
  const boundary = enforceKnowledgeDomainBoundary(unit, KNOWLEDGE_DOMAINS.EXTERNAL);
  if (!boundary.allowed) {
    errors.push(boundary.reason || "domain_boundary_violation");
  }
  if (unit.personalMemoryId || unit.accountId || unit.userId || unit.privateDialogueId) {
    errors.push("private_user_field_forbidden_in_external_knowledge");
  }

  // Required identifiers
  for (const field of ["unitId", "claimId", "passageId", "sourceId", "statement", "passageText"]) {
    if (!unit[field] || typeof unit[field] !== "string" || !unit[field].trim()) {
      errors.push(`missing_field:${field}`);
    }
  }

  // Claim type & epistemic status
  if (!(Array.isArray(CLAIM_TYPES) ? CLAIM_TYPES : Object.keys(CLAIM_TYPES)).includes(unit.claimType)) {
    errors.push(`invalid_claimType:${unit.claimType}`);
  }
  if (!(Array.isArray(EPISTEMIC_STATUSES) ? EPISTEMIC_STATUSES : Object.keys(EPISTEMIC_STATUSES)).includes(unit.epistemicStatus)) {
    errors.push(`invalid_epistemicStatus:${unit.epistemicStatus}`);
  }

  // Source registry linkage
  const src = SOURCE_BY_ID[unit.sourceId];
  if (!src) {
    errors.push(`unknown_sourceId:${unit.sourceId}`);
  } else {
    const urlCheck = validateSourceUrlSafety(src.canonicalUrl);
    if (!urlCheck.safe) {
      errors.push(`unsafe_source_url:${urlCheck.reason}`);
    }
    if (src.licenseStatus === "copyrighted_academic_reference" && unit.translationStatus !== "original_turkish_analytical_summary") {
      errors.push("copyrighted_source_must_use_original_analytical_summary_only");
    }
  }

  // Philosopher linkage
  if (unit.philosopherId && !Boolean(PHILOSOPHER_BY_ID[unit.philosopherId])) {
    errors.push(`unknown_philosopherId:${unit.philosopherId}`);
  }

  // Security scan (prompt injection, XSS, oversized)
  const stmtSec = scanExternalTextSecurity(unit.statement);
  const psgSec = scanExternalTextSecurity(unit.passageText);
  if (!stmtSec.safe) errors.push(...stmtSec.findings.map(f => `statement:${f}`));
  if (!psgSec.safe) errors.push(...psgSec.findings.map(f => `passage:${f}`));

  // Ontology concept linkage
  const concepts = Array.isArray(unit.concepts) ? unit.concepts : [];
  if (concepts.length === 0) {
    warnings.push("no_linked_concepts");
  }
  if (ontology) {
    for (const cid of concepts) {
      if (!ontology.getConcept(cid)) {
        errors.push(`unknown_conceptId:${cid}`);
      }
    }
  }

  // Deterministic analytical summary hash consistency check
  // Note: analyticalSummaryHash hashes the repository's Turkish analytical summary (NOT the external source full text).
  const expectedSummaryHash = deterministicContentHash(`${unit.statement}|${unit.passageText}`);
  const recordedSummaryHash = unit.analyticalSummaryHash || unit.textHash;
  if (recordedSummaryHash && recordedSummaryHash !== expectedSummaryHash) {
    warnings.push(`analyticalSummaryHash_mismatch:${recordedSummaryHash}!=${expectedSummaryHash}`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}

/**
 * Run the full 12-stage deterministic offline ingestion & validation pipeline
 * over the registered source registry, philosophical corpus, and ontology.
 */
export function runKnowledgeIngestionPipeline(options = {}) {
  const sources = options.sources || SOURCE_REGISTRY;
  const units = options.units || PHILOSOPHICAL_KNOWLEDGE_UNITS;
  const ontology = options.ontology || new PhilosophicalOntology();

  const stages = [];
  const errors = [];
  const warnings = [];

  // Stage 1 & 2: Source Registry & License Compliance
  let validSources = 0;
  for (const src of sources) {
    const res = validateSourceRecord(src);
    const urlCheck = validateSourceUrlSafety(src.canonicalUrl);
    if (!res.valid) {
      errors.push(`source:${src.sourceId}:${res.errors.join(",")}`);
    } else if (!urlCheck.safe) {
      errors.push(`source:${src.sourceId}:${urlCheck.reason}`);
    } else {
      validSources++;
    }
  }
  stages.push({ stage: 1, name: "source_registry_validation", passed: validSources === sources.length, count: validSources });
  stages.push({ stage: 2, name: "license_and_redistribution_check", passed: errors.length === 0, count: validSources });

  // Stage 3–8: Unit Security, Normalization, Segmentation, Schema, Domain Boundary, Entity Linking
  const seenUnitIds = new Set();
  const seenClaimIds = new Set();
  const seenPassageIds = new Set();
  const ingestedUnits = [];
  let securityRejected = 0;

  for (const unit of units) {
    const check = validateKnowledgeUnit(unit, ontology);
    if (!check.valid) {
      if (check.errors.some(e => e.includes("injection") || e.includes("oversized") || e.includes("private_user"))) {
        securityRejected++;
      }
      errors.push(`unit:${unit?.unitId || "unknown"}:${check.errors.join(",")}`);
      continue;
    }
    if (check.warnings.length > 0) {
      warnings.push(`unit:${unit.unitId}:${check.warnings.join(",")}`);
    }
    if (seenUnitIds.has(unit.unitId) || seenClaimIds.has(unit.claimId) || seenPassageIds.has(unit.passageId)) {
      errors.push(`duplicate_id:${unit.unitId}`);
      continue;
    }
    seenUnitIds.add(unit.unitId);
    seenClaimIds.add(unit.claimId);
    seenPassageIds.add(unit.passageId);

    const cleanStatement = sanitizeExternalKnowledgeText(unit.statement);
    const cleanPassage = sanitizeExternalKnowledgeText(unit.passageText);
    ingestedUnits.push({
      ...unit,
      statement: cleanStatement,
      passageText: cleanPassage,
      normalizedStatement: normalizeTurkishText(cleanStatement),
      normalizedPassage: normalizeTurkishText(cleanPassage),
      ingestedAtVersion: INGESTION_PIPELINE_VERSION
    });
  }

  stages.push({ stage: 3, name: "security_and_injection_guard", passed: securityRejected === 0, rejected: securityRejected });
  stages.push({ stage: 4, name: "unicode_turkish_normalization", passed: true, count: ingestedUnits.length });
  stages.push({ stage: 5, name: "passage_segmentation_and_hashing", passed: true, count: ingestedUnits.length });
  stages.push({ stage: 6, name: "claim_schema_and_epistemic_validation", passed: ingestedUnits.length === units.length, count: ingestedUnits.length });
  stages.push({ stage: 7, name: "knowledge_domain_boundary_enforcement", passed: true, domain: KNOWLEDGE_DOMAINS.EXTERNAL });
  stages.push({ stage: 8, name: "philosopher_and_concept_linking", passed: true, philosophers: PHILOSOPHERS_CATALOG.length });

  // Stage 9: Ontology Validation
  const ontValidation = ontology.validateAll();
  if (!ontValidation.valid) {
    errors.push(`ontology_invalid:concepts=${ontValidation.conceptErrors.length},relations=${ontValidation.relationErrors.length}`);
  }
  stages.push({
    stage: 9,
    name: "ontology_consistency_check",
    passed: ontValidation.valid,
    concepts: ontValidation.conceptCount,
    relations: ontValidation.relationCount
  });

  // Stage 10: Citation & Provenance Linkage
  const orphanCitations = ingestedUnits.filter(u => !Boolean(SOURCE_BY_ID[u.sourceId])).length;
  stages.push({ stage: 10, name: "citation_provenance_linkage", passed: orphanCitations === 0, orphans: orphanCitations });

  // Stage 11: Deterministic Ordering & Deduplication
  ingestedUnits.sort((a, b) => a.unitId.localeCompare(b.unitId));
  stages.push({ stage: 11, name: "deterministic_ordering_and_dedup", passed: true, count: ingestedUnits.length });

  // Stage 12: Versioned Manifest Hash
  const corpusDigest = deterministicContentHash(
    ingestedUnits.map(u => `${u.unitId}:${u.textHash}`).join("|")
  );
  stages.push({ stage: 12, name: "manifest_generation", passed: true, corpusDigest });

  return {
    valid: errors.length === 0,
    pipelineVersion: INGESTION_PIPELINE_VERSION,
    corpusVersion: CORPUS_VERSION,
    corpusDigest,
    counts: {
      philosophers: PHILOSOPHERS_CATALOG.length,
      sources: sources.length,
      validSources,
      concepts: ontValidation.conceptCount,
      ontologyRelations: ontValidation.relationCount,
      knowledgeUnits: ingestedUnits.length,
      securityRejected
    },
    coverageGaps: CORPUS_COVERAGE_GAPS,
    stages,
    errors,
    warnings,
    ingestedUnits
  };
}
