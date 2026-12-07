/**
 * Socratest Sprint 06 — Memory Record & Payload Validation (§9, §11, §34)
 */
import { MEMORY_STATUSES } from "./memory-model.js";

const UNSAFE_HTML_RE = /<\s*(?:script|iframe|object|embed|svg|img[^>]+onerror|style)[^>]*>|javascript\s*:/i;

export function validateMemoryRecord(record) {
  const errors = [];
  if (!record || typeof record !== "object") {
    return { valid: false, errors: ["memory_record_missing"] };
  }
  if (!record.memoryId || typeof record.memoryId !== "string") errors.push("missing_memory_id");
  if (!record.accountScope || typeof record.accountScope !== "string") errors.push("missing_account_scope");
  if (!record.originatingDialogueId || typeof record.originatingDialogueId !== "string") errors.push("missing_originating_dialogue_id");
  if (!Array.isArray(record.supportingStatementIds) || record.supportingStatementIds.length === 0) {
    errors.push("missing_supporting_statement_ids");
  }
  if (!record.originalUserWording || typeof record.originalUserWording !== "string") {
    errors.push("missing_original_user_wording");
  }
  if (!MEMORY_STATUSES.includes(record.status)) {
    errors.push(`invalid_status:${record.status}`);
  }
  if (record.attribution === "third_party" && record.status === "confirmed") {
    errors.push("third_party_cannot_be_confirmed");
  }
  if (record.confirmationStatus === "llm_tentative_unconfirmed" && record.status === "confirmed") {
    errors.push("llm_only_cannot_be_confirmed");
  }
  if (record.representsObjectiveTruth === true) {
    errors.push("memory_cannot_claim_objective_truth");
  }
  for (const field of [record.originalUserWording, record.normalizedInterpretation, record.position, record.context]) {
    if (typeof field === "string" && UNSAFE_HTML_RE.test(field)) {
      errors.push("unsafe_html_in_memory_field");
      break;
    }
  }
  return {
    valid: errors.length === 0,
    errors: [...new Set(errors)]
  };
}
