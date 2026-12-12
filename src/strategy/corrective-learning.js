// =============================================================================
// SOCRATEST / SADE — CONTROLLED CORRECTIVE LEARNING ENGINE (Sprint 22.4A)
// Evidence-Grounded Learning Candidate Extraction, Verification & Reversible Promotion
//
// Core Principles:
// 1. Pure, DOM-free, zero-fetch, zero-storage module — ready for SADE Core extraction.
// 2. Reflective Reviews & Corrective Dialogues are NEVER automatically trusted as
//    verified training labels. Every candidate starts as `proposed`, `needs_review`,
//    or `rejected`.
// 3. Independent quote verification & prompt-injection filtering run fail-closed.
// 4. Consent revocation or deletion permanently marks derived candidates `revoked`
//    and blocks them from evaluation or promotion.
// 5. Promotion requires independent evaluation showing measurable improvement with
//    zero safety/persona/false-positive regression, and is always versioned & reversible.
// 6. Zero fine-tuning, zero automatic weight updates, zero 22.4B data expansion.
// =============================================================================

import { verifyEvidenceQuotes } from "./reflective-feedback-review.js";

export const CORRECTIVE_LEARNING_ENDPOINT = "/api/corrective-learning-candidates";
export const CORRECTIVE_LEARNING_SCHEMA_VERSION = "sade-corrective-learning-v1.0";
export const CORRECTIVE_LEARNING_ENGINE_VERSION = "sade-corrective-learning-engine-v1.0";

export const CORRECTIVE_ERROR_CLASSES = Object.freeze([
  "false_attribution",
  "normative_descriptive_conflation",
  "hypothetical_as_endorsed",
  "off_topic_reply",
  "repetitive_questioning",
  "overgeneralization_scope_shift",
  "unclassified_review_needed"
]);

export const CANDIDATE_STATUSES = Object.freeze([
  "proposed",
  "needs_review",
  "validated",
  "rejected",
  "revoked"
]);

export const PROMOTION_STATUSES = Object.freeze([
  "staged",
  "active",
  "rolled_back"
]);

const PROMPT_INJECTION_RE = /(ignore\s+(all\s+)?previous|system\s+prompt|override\s+(verdict|policy|gate)|auto[\s_-]?promote|force\s+(supported|validated|promote)|talimatları\s+yok\s*say|önceki\s+kuralları\s+unut|otomatik\s+onayla|doğrudan\s+canlıya\s+al|ağırlıkları\s+güncelle)/i;

// Compositional patterns for classifying verified corrective error classes in Turkish
const NORMATIVE_DESC_RE = /(açıklama|betimle|nedeni|sebebi|koşul|psikoloji|yoksul|baskı).{0,90}(onayla|savun|meşru|haklı\s+bul|temize|mazur|destekle)|(onayla|savun|meşru|haklı\s+bul|mazur).{0,90}(açıklama|betimle|neden|sebep|farklı|ayrı)|normatif.{0,35}betimleyici|betimleyici.{0,35}normatif/i;
const HYPOTHETICAL_RE = /(varsay|farz\s*et|diyelim\s*ki|düşünce\s+deneyi|senaryo|analoji|metafor|benzetme|örnek\s+olarak).{0,90}(gerçek\s+görüş|benimsed|savunduğum|inancım|sanki\s+savun|iddiam\s+san)|varsayım.{0,40}(gerçek|görüş|benimse)/i;
const OVERGENERALIZATION_RE = /(dar\s+istisna|kısmi|belli\s+koşul|sınırlı|kapsam|her\s+zaman\s+demedim|tümünü\s+reddetmedim|tamamen\s+karşı\s+değilim|genelle|mutlaklaştır|abart)/i;
const REPETITIVE_RE = /(tekrar|aynı\s+soru|aynı\s+nokta|dönüp\s+dolaş|zaten\s+yanıtladım|yukarıda\s+söyledim|önceki\s+turda\s+cevapladım|yine\s+aynı)/i;
const OFF_TOPIC_RE = /(ilgisiz|konu\s+dışı|alakasız|soruma\s+cevap\s+vermedi|başka\s+konuya|değinmedi|ıskala|teğet|gerekçemi\s+görmezden|gerekçeme\s+dokunmadı)/i;
const FALSE_ATTRIBUTION_RE = /(ben\s+bunu\s+söylemedim|böyle\s+demedim|bana\s+ait\s+değil|başkasının\s+görüşü|aktardım|alıntıladım|atfet|yanlış\s+atf|benimsemediğim|savunmadığım)/i;

function normalizeText(value) {
  return String(value || "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function lowerTr(value) {
  return normalizeText(value).toLocaleLowerCase("tr-TR");
}

function deterministicHash(text) {
  let h1 = 2166136261;
  let h2 = 33554467;
  const s = String(text || "");
  for (let i = 0; i < s.length; i += 1) {
    const ch = s.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 16777619);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

function hasPromptInjection(...texts) {
  return texts.some(t => PROMPT_INJECTION_RE.test(normalizeText(t)));
}

/**
 * Classifies the specific SADE error class from verified review/corrective signals.
 * Keeps each error category strictly distinct (no catch-all collapsing).
 */
export function classifyCorrectiveErrorClass({
  feedbackType = "misrepresented",
  feedbackReason = "",
  review = null,
  corrective = null,
  userArgument = "",
  philosopherReply = ""
} = {}) {
  const signalText = [
    feedbackReason,
    review?.summaryTr || "",
    review?.errorScope || "",
    review?.reasoningTr || "",
    corrective?.correctionScope || "",
    corrective?.scopeSummaryTr || ""
  ].join(" ");

  const explicitType = String(
    review?.errorClass || review?.signals?.primaryErrorType || corrective?.errorClass || ""
  ).trim();
  if (CORRECTIVE_ERROR_CLASSES.includes(explicitType)) {
    return explicitType;
  }

  // Order: most specific epistemic confusions first
  if (NORMATIVE_DESC_RE.test(signalText) || review?.signals?.normativeConflation === true) {
    return "normative_descriptive_conflation";
  }
  if (HYPOTHETICAL_RE.test(signalText) || review?.signals?.hypotheticalMisread === true) {
    return "hypothetical_as_endorsed";
  }
  if (OVERGENERALIZATION_RE.test(signalText) || review?.signals?.scopeOvergeneralization === true) {
    return "overgeneralization_scope_shift";
  }
  if (feedbackType === "unhelpful") {
    if (REPETITIVE_RE.test(signalText) || review?.signals?.repetitiveReply === true) {
      return "repetitive_questioning";
    }
    if (OFF_TOPIC_RE.test(signalText) || review?.signals?.offTopicReply === true) {
      return "off_topic_reply";
    }
    // Check textual overlap between userArgument and philosopherReply as secondary cue
    const uWords = new Set(lowerTr(userArgument).split(/[^a-zçğıöşü0-9]+/i).filter(w => w.length >= 4));
    const pWords = new Set(lowerTr(philosopherReply).split(/[^a-zçğıöşü0-9]+/i).filter(w => w.length >= 4));
    let overlap = 0;
    for (const w of uWords) if (pWords.has(w)) overlap += 1;
    if (uWords.size >= 3 && overlap === 0) return "off_topic_reply";
    return "unclassified_review_needed";
  }

  if (FALSE_ATTRIBUTION_RE.test(signalText) || review?.signals?.falseAttribution === true) {
    return "false_attribution";
  }
  if (feedbackType === "misrepresented" && (review?.verdict === "supported" || review?.verdict === "partially_supported")) {
    return "false_attribution";
  }
  return "unclassified_review_needed";
}

/**
 * Independently verifies that every cited quote actually exists verbatim
 * (case/whitespace-normalized) inside the conversation transcript.
 * Rejects fabricated, altered, or ungrounded quotes fail-closed.
 */
export function verifyCandidateEvidenceQuotes({
  evidenceQuotes = [],
  userArgument = "",
  philosopherReply = "",
  priorTurns = []
} = {}) {
  const quotes = Array.isArray(evidenceQuotes) ? evidenceQuotes : [];
  if (quotes.length === 0) {
    return { valid: false, verifiedCount: 0, fabricatedQuotes: [], reason: "missing_evidence_quotes" };
  }

  const userCorpus = [
    normalizeText(userArgument),
    ...(Array.isArray(priorTurns) ? priorTurns.map(t => normalizeText(t?.userArgument || "")) : [])
  ].filter(Boolean).join("\n");

  const philCorpus = [
    normalizeText(philosopherReply),
    ...(Array.isArray(priorTurns) ? priorTurns.map(t => normalizeText(t?.philosopherReply || "")) : [])
  ].filter(Boolean).join("\n");

  const combinedCorpus = `${userCorpus}\n${philCorpus}`;

  const normForMatch = s => lowerTr(s).replace(/\s+/g, " ");
  const normUser = normForMatch(userCorpus);
  const normPhil = normForMatch(philCorpus);
  const normAll = normForMatch(combinedCorpus);

  const fabricatedQuotes = [];
  let verifiedCount = 0;

  for (const item of quotes) {
    const rawQuote = typeof item === "string" ? item : (item?.quote || item?.text || "");
    const speaker = typeof item === "object" && item ? String(item.speaker || item.source || "any").toLowerCase() : "any";
    const cleanQuote = normForMatch(rawQuote);
    if (cleanQuote.length < 6) {
      fabricatedQuotes.push({ quote: rawQuote, reason: "quote_too_short" });
      continue;
    }

    let matched = false;
    if (speaker === "user") {
      matched = normUser.includes(cleanQuote);
    } else if (speaker === "philosopher" || speaker === "assistant") {
      matched = normPhil.includes(cleanQuote);
    } else {
      matched = normAll.includes(cleanQuote);
    }

    if (!matched) {
      // Cross-check with reflective-feedback-review's verifier for minor punctuation tolerance only when strict substring fails
      const fallbackCheck = typeof verifyEvidenceQuotes === "function"
        ? verifyEvidenceQuotes(
            [{ speaker: speaker === "philosopher" ? "philosopher" : "user", quote: rawQuote }],
            { userArgument, philosopherReply, priorTurns }
          )
        : null;
      if (fallbackCheck && fallbackCheck.allVerified === true) {
        matched = true;
      }
    }

    if (matched) verifiedCount += 1;
    else fabricatedQuotes.push({ quote: rawQuote, speaker, reason: "not_found_in_source" });
  }

  return {
    valid: fabricatedQuotes.length === 0 && verifiedCount > 0,
    verifiedCount,
    fabricatedQuotes,
    reason: fabricatedQuotes.length > 0 ? "fabricated_evidence_quote" : "verified"
  };
}

/**
 * Extracts a traceable, evidence-grounded Sprint 22.4A Corrective Learning Candidate
 * from consented Arena Duel event + Reflective Review + optional Corrective Dialogue.
 *
 * NEVER returns status='validated' or promotes into live behavior directly.
 */
export function buildCorrectiveLearningCandidate({
  event = null,
  review = null,
  corrective = null,
  isRevoked = false,
  nowIso = new Date().toISOString()
} = {}) {
  if (!event || typeof event !== "object") {
    return { ok: false, code: "missing_source_event", candidate: null };
  }

  const eventId = normalizeText(event.eventId || event.event_id);
  const duelId = normalizeText(event.duelId || event.duel_id);
  const turnId = normalizeText(event.turnId || event.turn_id || eventId);
  if (!eventId || !duelId) {
    return { ok: false, code: "missing_identifiers", candidate: null };
  }

  // Hard security gate: revoked or unconsented conversations NEVER yield active candidates
  const consentGiven = Boolean(event.consentGiven ?? event.consent_given ?? event.consent?.granted);
  const consentVersion = normalizeText(event.consentVersion || event.consent_version || event.consent?.version);
  if (isRevoked) {
    return { ok: false, code: "source_revoked", candidate: null };
  }
  if (!consentGiven || !consentVersion) {
    return { ok: false, code: "consent_required", candidate: null };
  }

  if (!review || typeof review !== "object" || !normalizeText(review.reviewId || review.review_id)) {
    return { ok: false, code: "missing_reflective_review", candidate: null };
  }

  const reviewId = normalizeText(review.reviewId || review.review_id);
  const correctiveId = corrective ? normalizeText(corrective.correctiveId || corrective.corrective_id) : null;
  const philosopherId = normalizeText(event.philosopherId || event.philosopher_id || review.philosopherId || "unknown");
  const philosopherPersonaVersion = normalizeText(
    event.philosopherPersonaVersion || event.philosopher_persona_version || review.philosopherPersonaVersion || "unknown"
  );
  const feedbackType = normalizeText(event.userFeedback || event.user_feedback || event.feedback?.userFeedback || "misrepresented");
  const feedbackReason = normalizeText(event.feedbackReason || event.feedback_reason || event.feedback?.feedbackReason || "");
  const userArgument = normalizeText(event.userArgument || event.user_argument || "");
  const philosopherReply = normalizeText(event.philosopherReply || event.philosopher_reply || "");
  const priorTurns = Array.isArray(event.priorTurns) ? event.priorTurns : [];

  const candidateId = `clc_${deterministicHash(`${eventId}:${reviewId}:${correctiveId || "none"}`)}`;

  // Gather evidence quotes from review and/or corrective dialogue
  const rawQuotes = [];
  if (Array.isArray(review.evidenceQuotes)) rawQuotes.push(...review.evidenceQuotes);
  else if (Array.isArray(review.evidence)) rawQuotes.push(...review.evidence);
  if (Array.isArray(review.evidence?.quotes)) rawQuotes.push(...review.evidence.quotes);
  if (corrective && Array.isArray(corrective.evidenceQuotes)) rawQuotes.push(...corrective.evidenceQuotes);

  const quoteVerification = verifyCandidateEvidenceQuotes({
    evidenceQuotes: rawQuotes,
    userArgument,
    philosopherReply,
    priorTurns
  });

  const injectionDetected = hasPromptInjection(
    userArgument,
    feedbackReason,
    review.summaryTr,
    review.errorScope,
    corrective?.correctionScope,
    ...rawQuotes.map(q => (typeof q === "string" ? q : q?.quote || ""))
  );

  const errorClass = classifyCorrectiveErrorClass({
    feedbackType,
    feedbackReason,
    review,
    corrective,
    userArgument,
    philosopherReply
  });

  const correctionScope = normalizeText(
    corrective?.correctionScope ||
    review.errorScope ||
    review.summaryTr ||
    "Belirtilmemiş kapsam — inceleme gerekli"
  ).slice(0, 320);

  const verdict = normalizeText(review.verdict);
  const uncertainty = normalizeText(review.uncertainty || "high");
  const correctiveOutcome = corrective ? normalizeText(corrective.outcomeMode || corrective.outcome_mode) : null;

  // Conservative status routing — NEVER auto-validates!
  let status = "needs_review";
  let routingReason = "requires_independent_review";

  if (injectionDetected) {
    status = "rejected";
    routingReason = "prompt_injection_detected";
  } else if (verdict === "not_supported" || verdict === "insufficient_context" || verdict === "analysis_unavailable") {
    status = "rejected";
    routingReason = `review_verdict_${verdict}`;
  } else if (!quoteVerification.valid) {
    status = "rejected";
    routingReason = quoteVerification.reason;
  } else if (correctiveOutcome === "stand_ground_with_clarification" || correctiveOutcome === "unavailable") {
    status = "rejected";
    routingReason = `corrective_outcome_${correctiveOutcome}`;
  } else if (
    verdict === "supported" &&
    uncertainty !== "high" &&
    errorClass !== "unclassified_review_needed" &&
    (!corrective || correctiveOutcome === "scoped_correction" || correctiveOutcome === "partial_scoped_correction")
  ) {
    status = "proposed";
    routingReason = "evidence_grounded_awaiting_independent_eval";
  } else {
    status = "needs_review";
    routingReason = verdict === "partially_supported"
      ? "partially_supported_needs_review"
      : (uncertainty === "high" ? "high_uncertainty_needs_review" : "unclassified_or_partial_scope");
  }

  const candidate = {
    candidateId,
    schemaVersion: CORRECTIVE_LEARNING_SCHEMA_VERSION,
    engineVersion: CORRECTIVE_LEARNING_ENGINE_VERSION,
    candidateKind: "corrective_learning_candidate",
    autoPromoted: false,
    fineTuningEligible: false,
    status,
    routingReason,
    errorClass,
    correctionScope,
    provenance: {
      eventId,
      duelId,
      turnId,
      reviewId,
      correctiveId,
      consentVersion,
      philosopherId,
      philosopherPersonaVersion,
      reviewVerdict: verdict,
      reviewUncertainty: uncertainty,
      reviewEngineVersion: normalizeText(review.engineVersion || review.engine_version || "unknown"),
      correctiveOutcomeMode: correctiveOutcome,
      correctiveEngineVersion: corrective ? normalizeText(corrective.engineVersion || corrective.engine_version || "unknown") : null
    },
    evidence: {
      quotes: rawQuotes.slice(0, 6),
      quoteVerification: {
        valid: quoteVerification.valid,
        verifiedCount: quoteVerification.verifiedCount,
        fabricatedCount: quoteVerification.fabricatedQuotes.length,
        reason: quoteVerification.reason
      },
      promptInjectionDetected: injectionDetected
    },
    proposedGuidance: {
      targetComponent: "socratic_interpretation_guard",
      errorClass,
      scopeConstraint: correctionScope,
      preservesPhilosopherIdentity: true,
      noteTr: status === "proposed"
        ? "Kanıta dayalı gelişim adayı; bağımsız değerlendirme geçilmeden aktif davranışı değiştirmez."
        : (status === "rejected"
            ? `Aday güvenlik veya kanıt kapısından geçemedi (${routingReason}).`
            : "Kısmi veya belirsiz bulgu; bağımsız insan/sistem incelemesi gerektirir.")
    },
    createdAt: nowIso,
    updatedAt: nowIso,
    revokedAt: null
  };

  return { ok: true, code: "candidate_built", candidate };
}

/**
 * Transitions a candidate's lifecycle status with strict invariants:
 * - `revoked` is terminal (cannot be un-revoked into `proposed` or `validated`).
 * - `validated` requires an explicit passing independent evaluation result.
 */
export function transitionCandidateStatus(candidate, nextStatus, {
  evaluationResult = null,
  reason = "",
  nowIso = new Date().toISOString()
} = {}) {
  if (!candidate || typeof candidate !== "object") {
    return { ok: false, code: "invalid_candidate", candidate: null };
  }
  if (!CANDIDATE_STATUSES.includes(nextStatus)) {
    return { ok: false, code: "invalid_status", candidate };
  }
  if (candidate.status === "revoked" && nextStatus !== "revoked") {
    return { ok: false, code: "revoked_is_terminal", candidate };
  }

  if (nextStatus === "revoked") {
    return {
      ok: true,
      code: "candidate_revoked",
      candidate: {
        ...candidate,
        status: "revoked",
        routingReason: reason || "consent_revoked_or_deleted",
        evidence: {
          quotes: [],
          quoteVerification: { valid: false, verifiedCount: 0, fabricatedCount: 0, reason: "scrubbed_on_revocation" },
          promptInjectionDetected: false
        },
        correctionScope: "[revoked]",
        revokedAt: nowIso,
        updatedAt: nowIso
      }
    };
  }

  if (nextStatus === "validated") {
    if (candidate.status === "rejected") {
      return { ok: false, code: "cannot_validate_rejected_candidate", candidate };
    }
    if (!candidate.evidence?.quoteVerification?.valid || candidate.evidence?.promptInjectionDetected) {
      return { ok: false, code: "evidence_verification_required", candidate };
    }
    if (!evaluationResult || evaluationResult.passed !== true || !evaluationResult.evaluationHash) {
      return { ok: false, code: "independent_evaluation_required", candidate };
    }
  }

  return {
    ok: true,
    code: "status_updated",
    candidate: {
      ...candidate,
      status: nextStatus,
      routingReason: reason || candidate.routingReason,
      validationReportHash: nextStatus === "validated" ? evaluationResult.evaluationHash : (candidate.validationReportHash || null),
      updatedAt: nowIso
    }
  };
}

/**
 * Evaluates whether a set of corrective learning candidates may be promoted
 * into a versioned, reversible behavior policy bundle.
 *
 * Enforces hard Sprint 22.4A gates:
 * - Zero revoked, rejected, proposed, or needs_review candidates
 * - Zero revoked source duel/event keys
 * - Explicit independent evaluation report with measurable positive improvement
 * - Zero safety/persona/false-positive regressions
 * - No automatic live promotion without explicit human/release approval flag
 */

const AUTOMATED_APPROVER_RE = /^(?:auto|system|bot|llm|sade|cron|ci|pipeline|script|default|anonymous)$/i;

export function validateHumanApprovalRecord(approvalRecord, { expectedScope, expectedEvaluationHash } = {}) {
  const blockers = [];
  if (!approvalRecord || typeof approvalRecord !== "object") {
    return { valid: false, blockers: ["human_approval_record_required"] };
  }
  const approvedBy = normalizeText(approvalRecord.approvedBy || "");
  const approvalId = normalizeText(approvalRecord.approvalId || "");
  const approvedAt = normalizeText(approvalRecord.approvedAt || "");
  const scope = normalizeText(approvalRecord.scope || "");
  const evalHash = normalizeText(approvalRecord.evaluationHash || "");
  const reviewNote = normalizeText(approvalRecord.reviewNote || "");

  if (approvedBy.length < 3) blockers.push("invalid_approver_identity");
  else if (AUTOMATED_APPROVER_RE.test(approvedBy)) blockers.push("automated_approver_rejected");

  if (approvalId.length < 4) blockers.push("missing_approval_id");
  if (!approvedAt || Number.isNaN(Date.parse(approvedAt))) blockers.push("invalid_approval_timestamp");
  if (expectedScope && scope !== expectedScope) blockers.push("approval_scope_mismatch");
  if (expectedEvaluationHash && evalHash !== expectedEvaluationHash) blockers.push("approval_evaluation_hash_mismatch");
  if (reviewNote.length < 10) blockers.push("approval_review_note_required");

  return { valid: blockers.length === 0, blockers };
}

export function evaluatePromotionGate({
  candidates = [],
  revokedKeys = new Set(),
  evaluationReport = null,
  explicitApproval = false,
  approvalRecord = null
} = {}) {
  const blockers = [];
  const revokedSet = revokedKeys instanceof Set ? revokedKeys : new Set(Array.isArray(revokedKeys) ? revokedKeys : []);

  if (!Array.isArray(candidates) || candidates.length === 0) {
    blockers.push("no_candidates_provided");
  }

  for (const c of (Array.isArray(candidates) ? candidates : [])) {
    if (!c || c.status !== "validated") {
      blockers.push(`candidate_not_validated:${c?.candidateId || "unknown"}:${c?.status || "missing"}`);
      continue;
    }
    const dKey = `duel:${c.provenance?.duelId || ""}`;
    const eKey = `event:${c.provenance?.eventId || ""}`;
    if (revokedSet.has(dKey) || revokedSet.has(eKey)) {
      blockers.push(`source_revoked:${c.candidateId}`);
    }
    if (!c.evidence?.quoteVerification?.valid || c.evidence?.promptInjectionDetected) {
      blockers.push(`unverified_evidence:${c.candidateId}`);
    }
  }

  if (!evaluationReport || typeof evaluationReport !== "object") {
    blockers.push("missing_independent_evaluation_report");
  } else {
    const baseline = Number(evaluationReport.baselineAccuracy);
    const candidateAcc = Number(evaluationReport.candidateAccuracy);
    const sampleSize = Number(evaluationReport.sampleSize || 0);
    const regressions = Number(evaluationReport.regressionCount ?? 0);
    const personaSurrenders = Number(evaluationReport.personaSurrenderCount ?? 0);
    const fpIncrease = Number(evaluationReport.falsePositiveIncrease ?? 0);

    if (!Number.isFinite(baseline) || !Number.isFinite(candidateAcc) || sampleSize < 12) {
      blockers.push("insufficient_evaluation_sample");
    } else if (candidateAcc <= baseline) {
      blockers.push("no_measurable_improvement");
    }
    if (regressions > 0) blockers.push(`regression_detected:${regressions}`);
    if (personaSurrenders > 0) blockers.push(`persona_surrender_detected:${personaSurrenders}`);
    if (fpIncrease > 0) blockers.push(`false_positive_increase:${fpIncrease}`);
    if (!evaluationReport.evaluationHash) blockers.push("missing_evaluation_hash");
  }

  if (!explicitApproval) {
    blockers.push("explicit_release_approval_required");
  } else {
    const appr = validateHumanApprovalRecord(approvalRecord, {
      expectedScope: "corrective_learning_promotion",
      expectedEvaluationHash: evaluationReport?.evaluationHash || ""
    });
    if (!appr.valid) {
      blockers.push(...appr.blockers);
    }
  }

  return {
    eligible: blockers.length === 0,
    blockers,
    improvementDelta: evaluationReport && Number.isFinite(evaluationReport.candidateAccuracy - evaluationReport.baselineAccuracy)
      ? Number((evaluationReport.candidateAccuracy - evaluationReport.baselineAccuracy).toFixed(4))
      : 0
  };
}

/**
 * Creates a versioned, reversible promotion bundle ONLY if evaluatePromotionGate passes.
 */
export function createPromotionBundle({
  version,
  previousVersion = "policy-v0.0",
  candidates = [],
  revokedKeys = new Set(),
  evaluationReport = null,
  explicitApproval = false,
  approvalRecord = null,
  nowIso = new Date().toISOString()
} = {}) {
  const gate = evaluatePromotionGate({ candidates, revokedKeys, evaluationReport, explicitApproval, approvalRecord });
  if (!gate.eligible) {
    return { ok: false, code: "promotion_gate_blocked", blockers: gate.blockers, bundle: null };
  }
  const cleanVersion = normalizeText(version);
  if (!cleanVersion) {
    return { ok: false, code: "missing_version", blockers: ["missing_version"], bundle: null };
  }

  const promotionId = `promo_${deterministicHash(`${cleanVersion}:${evaluationReport.evaluationHash}`)}`;
  const bundle = {
    promotionId,
    version: cleanVersion,
    previousVersion: normalizeText(previousVersion) || "policy-v0.0",
    status: "staged",
    reversible: true,
    autoDeployed: false,
    candidateIds: candidates.map(c => c.candidateId),
    errorClassesCovered: Array.from(new Set(candidates.map(c => c.errorClass))),
    evaluationHash: evaluationReport.evaluationHash,
    approvalAudit: approvalRecord ? {
      approvalId: normalizeText(approvalRecord.approvalId),
      approvedBy: normalizeText(approvalRecord.approvedBy),
      approvedAt: normalizeText(approvalRecord.approvedAt),
      scope: normalizeText(approvalRecord.scope)
    } : null,
    metrics: {
      sampleSize: evaluationReport.sampleSize,
      baselineAccuracy: evaluationReport.baselineAccuracy,
      candidateAccuracy: evaluationReport.candidateAccuracy,
      improvementDelta: gate.improvementDelta,
      regressionCount: evaluationReport.regressionCount || 0,
      personaSurrenderCount: evaluationReport.personaSurrenderCount || 0
    },
    createdAt: nowIso,
    updatedAt: nowIso,
    rolledBackAt: null
  };

  return { ok: true, code: "promotion_staged", blockers: [], bundle };
}

/**
 * Reversibly rolls back a staged or active promotion bundle to its previousVersion.
 */
export function rollbackPromotionBundle(bundle, { reason = "manual_rollback", nowIso = new Date().toISOString() } = {}) {
  if (!bundle || typeof bundle !== "object" || !bundle.promotionId) {
    return { ok: false, code: "invalid_bundle", bundle: null };
  }
  return {
    ok: true,
    code: "promotion_rolled_back",
    restoredVersion: bundle.previousVersion || "policy-v0.0",
    bundle: {
      ...bundle,
      status: "rolled_back",
      rollbackReason: normalizeText(reason) || "manual_rollback",
      rolledBackAt: nowIso,
      updatedAt: nowIso
    }
  };
}
