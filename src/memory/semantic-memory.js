/**
 * Socratest Sprint 06 — Semantic Philosophical Memory Lifecycle (§6.3, §11, §26)
 */
import { evaluateMemoryEligibility } from "./memory-eligibility.js";
import { validateMemoryRecord } from "./memory-validation.js";
import { normalizeWhitespace } from "../core/model.js";

/**
 * Extracts eligible semantic philosophical positions from a completed dialogue + portrait.
 */
export function extractSemanticMemoriesFromDialogue(dialogueInput = {}, preferences = null, accountScope = "local_device") {
  const accepted = [];
  const rejected = [];
  const portrait = dialogueInput.portrait || null;
  const dialogueId = dialogueInput.dialogueId || portrait?.dialogueId || `dlg_${Date.now().toString(36)}`;

  const rawCandidates = [];

  // 1. From verified portrait confirmedPositions (never from third-party/hypothetical lists)
  if (portrait && Array.isArray(portrait.confirmedPositions)) {
    for (const pos of portrait.confirmedPositions) {
      rawCandidates.push({
        originatingDialogueId: dialogueId,
        supportingStatementIds: pos.supportingStatementIds || pos.evidenceIds || [],
        supportingPropositionIds: pos.supportingPropositionIds || [],
        originalUserWording: pos.supportingQuote || pos.textTr,
        normalizedInterpretation: pos.textTr,
        position: pos.textTr,
        context: pos.relevantContext || pos.contextScope || "genel",
        epistemicCategory: pos.authorshipCategory || "user_authored_statement",
        authorshipCategory: pos.authorshipCategory || "user_authored_statement",
        attribution: pos.attribution || "self",
        explicitConfirmation: Boolean(pos.explicitConfirmation && portrait.userVerificationStatus === "user_confirmed"),
        reasoningRevision: pos.sourceRevision || dialogueInput.reasoningRevision || 1,
        createdAt: dialogueInput.date || portrait.createdAt
      });
    }
  } else if (Array.isArray(dialogueInput.candidates)) {
    for (const c of dialogueInput.candidates) {
      rawCandidates.push({
        originatingDialogueId: dialogueId,
        ...c
      });
    }
  }

  for (const cand of rawCandidates) {
    const evalRes = evaluateMemoryEligibility(cand, {
      preferences,
      accountScope,
      dialogueId,
      reasoningRevision: dialogueInput.reasoningRevision || 1,
      consentEventId: dialogueInput.consentEventId || preferences?.latestConsentEventId || null
    });
    if (evalRes.eligible && evalRes.record) {
      const val = validateMemoryRecord(evalRes.record);
      if (val.valid) {
        accepted.push(evalRes.record);
      } else {
        rejected.push({ candidate: cand, reasons: val.errors });
      }
    } else {
      rejected.push({ candidate: cand, reasons: evalRes.reasons });
    }
  }

  return {
    dialogueId,
    accepted,
    rejected
  };
}

/**
 * User confirms a tentative semantic memory (§26).
 */
export function confirmSemanticMemory(record) {
  if (!record || record.status === "deleted" || record.attribution === "third_party") {
    return { ok: false, reason: "cannot_confirm_invalid_or_third_party_record", record: null };
  }
  return {
    ok: true,
    record: {
      ...record,
      status: "confirmed",
      confirmationStatus: "user_confirmed",
      memoryRevision: (record.memoryRevision || 1) + 1,
      updatedAt: new Date().toISOString(),
      lastReaffirmedAt: new Date().toISOString()
    }
  };
}

/**
 * User corrects a semantic memory interpretation while preserving original wording (§13, §26).
 */
export function correctSemanticMemory(record, correctedPositionText, newContext = null) {
  if (!record || record.status === "deleted") {
    return { ok: false, reason: "cannot_correct_deleted_record", record: null };
  }
  const clean = normalizeWhitespace(correctedPositionText || "");
  if (!clean || clean.length < 3) {
    return { ok: false, reason: "empty_correction", record: null };
  }
  return {
    ok: true,
    record: {
      ...record,
      normalizedInterpretation: clean,
      position: clean,
      context: newContext ? normalizeWhitespace(newContext) : record.context,
      status: "confirmed",
      confirmationStatus: "user_corrected_and_confirmed",
      memoryRevision: (record.memoryRevision || 1) + 1,
      updatedAt: new Date().toISOString()
    }
  };
}

/**
 * §13 Retraction vs Deletion:
 * Retracting marks the position as no longer endorsed while preserving historical evidence.
 */
export function retractSemanticMemory(record, reason = "user_retracted") {
  if (!record) return { ok: false, reason: "missing_record", record: null };
  return {
    ok: true,
    record: {
      ...record,
      status: "retracted",
      revisionStatus: "retracted",
      retractionReason: reason,
      memoryRevision: (record.memoryRevision || 1) + 1,
      updatedAt: new Date().toISOString()
    }
  };
}
