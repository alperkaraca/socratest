import { readExplicitReason } from "./answer-grounded-followup.js";

const REASON_LABELS = {
  evidence: "Kanıt ve gözlem",
  consequence: "Sonuç ve etkiler",
  principle: "İlke ve haklar",
  mixed: "Birden çok gerekçe türü"
};

function readDialogueReason(turn) {
  if (turn?.isCustom !== true || typeof turn.rawText !== "string"
    || !Number.isInteger(turn.stage) || turn.stage < 1) return null;

  const reason = readExplicitReason(turn.rawText);
  if (!reason?.types.length) return null;

  const type = reason.types.length === 1 ? reason.types[0] : "mixed";
  return { type, stage: turn.stage, quote: reason.quote };
}

function normalizeReasonQuote(quote) {
  return quote.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");
}

export function buildDialogueReasoningProfile(transcript) {
  const groups = new Map();

  for (const turn of transcript) {
    const reason = readDialogueReason(turn);
    if (!reason) continue;

    const { type, stage, quote } = reason;
    if (!groups.has(type)) {
      groups.set(type, { label: REASON_LABELS[type], evidence: [], ...(type === "mixed" ? { mixed: true } : {}) });
    }
    groups.get(type).evidence.push({ stage, quote });
  }

  return [...groups.values()];
}

export function hasRecurringReasons(evidence) {
  const stages = new Set(evidence.map(item => item.stage));
  if (stages.size < 2) return false;

  const quotes = new Set(evidence.map(item => normalizeReasonQuote(item.quote)));
  return quotes.size >= 2;
}

export function getRecurringReasonPair(transcript) {
  const latest = readDialogueReason(transcript.at(-1));
  if (!latest || latest.type === "mixed") return null;

  const earlier = transcript.slice(0, -1)
    .map(readDialogueReason)
    .filter(reason => reason && reason.type === latest.type && reason.stage < latest.stage);
  const normalizedLatest = normalizeReasonQuote(latest.quote);
  if (earlier.some(reason => normalizeReasonQuote(reason.quote) === normalizedLatest)) return null;

  const previous = earlier.at(-1);
  return previous ? {
    type: latest.type,
    sources: [previous, latest].map(({ stage, quote }) => ({ stage, quote }))
  } : null;
}
