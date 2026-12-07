/**
 * Socratest Sprint 06 — Memory Eligibility Gate (§11, §4.1)
 *
 * Strict gate before any position enters Semantic Philosophical Memory:
 * - Third-party / unresolved attribution NEVER enters active personal belief memory.
 * - Hypothetical statements remain strictly hypothetical (rejected from personal belief memory).
 * - Questions, rejected interpretations, retracted beliefs, and LLM-only unconfirmed inferences
 *   are NEVER promoted to confirmed memory.
 * - Requires valid consent context and supporting evidence references.
 */
import { normalizeWhitespace } from "../core/model.js";
import { classifyAttributionTaxonomy } from "../argumentation/index.js";
import { extractPhilosophicalConcepts } from "../experience/portrait-evidence.js";
import { createSemanticMemoryRecord } from "./memory-model.js";
import { canPersistSemantic } from "./memory-consent.js";

export function evaluateMemoryEligibility(candidate = {}, context = {}) {
  const reasons = [];
  const preferences = context.preferences || null;

  if (preferences && !canPersistSemantic(preferences)) {
    return {
      eligible: false,
      recommendedStatus: "rejected",
      reasons: ["consent_not_granted_for_semantic_memory"],
      record: null
    };
  }

  const wording = normalizeWhitespace(candidate.originalUserWording || candidate.quote || candidate.statement || "");
  if (!wording || wording.length < 4) {
    return {
      eligible: false,
      recommendedStatus: "rejected",
      reasons: ["empty_or_too_short_wording"],
      record: null
    };
  }

  // Reject explicit third-party, hypothetical, rejected, retracted, or deleted items
  if (candidate.attribution === "third_party" || candidate.speaker === "third_party") {
    reasons.push("third_party_attribution_excluded");
  }
  if (candidate.epistemicCategory === "hypothetical_statement" || candidate.isHypothetical === true) {
    reasons.push("hypothetical_statement_excluded");
  }
  if (candidate.status === "rejected" || candidate.status === "retracted" || candidate.status === "deleted") {
    reasons.push(`excluded_status:${candidate.status}`);
  }
  if (candidate.authorshipCategory === "rejected_interpretation" || candidate.authorshipCategory === "retracted_belief") {
    reasons.push(`excluded_authorship:${candidate.authorshipCategory}`);
  }

  // Run Turkish attribution classifier on the wording itself as defense-in-depth
  const tax = classifyAttributionTaxonomy(wording);
  if (tax.taxonomy === "hypothetical_statement") {
    reasons.push("hypothetical_statement_detected");
  } else if (tax.taxonomy === "question") {
    reasons.push("question_not_a_belief");
  } else if (tax.taxonomy === "external_viewpoint" || tax.taxonomy === "unknown_external_viewpoint" || tax.taxonomy === "unresolved_interpretation") {
    reasons.push(`unsafe_attribution:${tax.taxonomy}`);
  }

  const supportingStatementIds = Array.isArray(candidate.supportingStatementIds)
    ? candidate.supportingStatementIds.filter(Boolean)
    : (candidate.statementId ? [candidate.statementId] : []);
  if (supportingStatementIds.length === 0) {
    reasons.push("missing_supporting_statement_id");
  }

  if (reasons.length > 0) {
    return {
      eligible: false,
      recommendedStatus: "rejected",
      reasons: [...new Set(reasons)],
      record: null
    };
  }

  // §11: A memory record must NEVER become confirmed solely because Gemini generated a plausible interpretation.
  const llmGeneratedOnly = Boolean(candidate.llmGeneratedOnly || candidate.source === "gemini_unconfirmed");
  const isExplicitlyConfirmed = !llmGeneratedOnly && (
    candidate.confirmationStatus === "user_confirmed" ||
    candidate.explicitConfirmation === true ||
    candidate.authorshipCategory === "explicitly_endorsed_proposition" ||
    candidate.authorshipCategory === "confirmed_semantic_interpretation" ||
    candidate.authorshipCategory === "confirmed_formal_ast"
  );

  // User-authored personal belief without formal AST confirmation can enter as tentative or confirmed depending on explicit review
  const effectiveWording = tax.userClause || wording;
  const extractedConcepts = extractPhilosophicalConcepts(effectiveWording);
  const conceptKeys = candidate.concepts && candidate.concepts.length > 0
    ? candidate.concepts
    : (extractedConcepts.length > 0 ? extractedConcepts.map(c => c.key) : ["genel"]);

  const recommendedStatus = isExplicitlyConfirmed ? "confirmed" : "tentative";

  const record = createSemanticMemoryRecord({
    memoryId: candidate.memoryId,
    accountScope: context.accountScope || candidate.accountScope || "local_device",
    originatingDialogueId: candidate.originatingDialogueId || context.dialogueId || "",
    supportingStatementIds,
    supportingPropositionIds: candidate.supportingPropositionIds || [],
    originalUserWording: wording,
    normalizedInterpretation: normalizeWhitespace(candidate.normalizedInterpretation || candidate.position || effectiveWording),
    concept: conceptKeys[0] || "genel",
    concepts: conceptKeys,
    position: normalizeWhitespace(candidate.position || effectiveWording),
    context: candidate.context || candidate.contextScope || "genel",
    epistemicCategory: candidate.epistemicCategory || candidate.authorshipCategory || (isExplicitlyConfirmed ? "explicitly_endorsed_proposition" : "user_authored_statement"),
    attribution: "self",
    confirmationStatus: isExplicitlyConfirmed ? "user_confirmed" : (llmGeneratedOnly ? "llm_tentative_unconfirmed" : "tentative_user_statement"),
    relatedValues: candidate.relatedValues || [],
    relatedPrinciples: candidate.relatedPrinciples || [],
    reasoningRevision: candidate.reasoningRevision || context.reasoningRevision || 1,
    consentEventId: candidate.consentEventId || context.consentEventId || preferences?.latestConsentEventId || null,
    validFrom: candidate.validFrom || candidate.createdAt,
    createdAt: candidate.createdAt,
    status: recommendedStatus,
    idempotencyKey: candidate.idempotencyKey || `${candidate.originatingDialogueId || context.dialogueId || "dlg"}:${supportingStatementIds[0]}`
  });

  return {
    eligible: true,
    recommendedStatus,
    reasons: [],
    record
  };
}
