// Shared dialogue mode & stage configuration for Frontend and Cloudflare Worker backend.
// Single Source of Truth for stage counts, names, final stage semantics, and option counts.

export const DIALOGUE_MODES = Object.freeze([
  Object.freeze({
    id: "quick",
    label: "Hızlı Sorgu",
    stages: 3,
    desc: "3 aşamalı yoğun felsefi tarama",
    badge: "3 Aşama"
  }),
  Object.freeze({
    id: "classic",
    label: "Klasik Sokratik",
    stages: 5,
    desc: "5 aşamalı tam elenchus ve sentez",
    badge: "5 Aşama"
  }),
  Object.freeze({
    id: "devils_advocate",
    label: "Devil's Advocate",
    stages: 7,
    desc: "Karşıt tez odaklı derin sorgulama",
    badge: "Derin"
  })
]);

export const DIALOGUE_MODE_IDS = Object.freeze(DIALOGUE_MODES.map(m => m.id));

export const STAGES_META = Object.freeze([
  Object.freeze({ id: 1, roman: "I", name: "Tez", desc: "İlk konumun" }),
  Object.freeze({ id: 2, roman: "II", name: "Sorgu", desc: "Varsayım analizi" }),
  Object.freeze({ id: 3, roman: "III", name: "Sınır", desc: "Düşünce deneyi" }),
  Object.freeze({ id: 4, roman: "IV", name: "Elenchus", desc: "Tutarlılık sınavı" }),
  Object.freeze({ id: 5, roman: "V", name: "Sentez", desc: "Maiotik sonuç" }),
  Object.freeze({ id: 6, roman: "VI", name: "Derinleşme", desc: "Karşıt tez sınaması" }),
  Object.freeze({ id: 7, roman: "VII", name: "Son Sentez", desc: "Diyalektik kapanış" })
]);

export function normalizeDialogueMode(modeId) {
  return DIALOGUE_MODE_IDS.includes(modeId) ? modeId : "classic";
}

export function getDialogueMode(modeId) {
  const id = normalizeDialogueMode(modeId);
  return DIALOGUE_MODES.find(m => m.id === id) || DIALOGUE_MODES[1];
}

export function getMaxStages(modeId) {
  return getDialogueMode(modeId).stages;
}

export function isFinalStage(modeId, stage) {
  const max = getMaxStages(modeId);
  return Number(stage) >= max;
}

export function getOptionCount(modeId, stage) {
  return isFinalStage(modeId, stage) ? 4 : 3;
}

export function getStageMeta(modeId, stage) {
  const id = normalizeDialogueMode(modeId);
  const st = Math.max(1, Math.min(getMaxStages(id), Number(stage) || 1));
  if (id === "quick" && st === 3) {
    return { id: 3, roman: "III", name: "Sentez", desc: "Maiotik sonuç" };
  }
  return STAGES_META[st - 1] || { id: st, roman: String(st), name: "Sorgu", desc: "Derinleşme" };
}
