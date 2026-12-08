import { readExplicitReason } from "./answer-grounded-followup.js";

const REASON_LABELS = {
  evidence: "Kanıt ve gözlem",
  consequence: "Sonuç ve etkiler",
  principle: "İlke ve haklar"
};

export function buildDialogueReasoningProfile(transcript) {
  const groups = new Map();

  for (const turn of transcript) {
    if (turn?.isCustom !== true || typeof turn.rawText !== "string"
      || !Number.isInteger(turn.stage) || turn.stage < 1) continue;

    const reason = readExplicitReason(turn.rawText);
    if (reason?.types.length !== 1) continue;

    const [type] = reason.types;
    if (!groups.has(type)) {
      groups.set(type, { label: REASON_LABELS[type], evidence: [] });
    }
    groups.get(type).evidence.push({ stage: turn.stage, quote: reason.quote });
  }

  return [...groups.values()];
}
