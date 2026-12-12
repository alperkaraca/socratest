/**
 * SocraTest Static Dialogue Taxonomy & Axis Metadata (Phase 5B).
 * Product-layer static catalog — not part of general-purpose SADE Core.
 */

export const AXES = [
  { key: "epistemology", label: "Bilgi Kaynağı", neg: "Deneyimcilik", pos: "Akılcılık", short: "Akıl", compatLabel: "Eleştirel Sentezci (Akıl + Deneyim)" },
  { key: "ethics",       label: "Ahlak Temeli",  neg: "Sonuççuluk",   pos: "Ödev Etiği", short: "Ödev", compatLabel: "Eşiksel Etikçi (İlke + Sonuç)" },
  { key: "agency",       label: "İrade & Kader", neg: "Belirlenim",   pos: "Özgür İrade", short: "İrade", compatLabel: "Bağdaştırıcı (Compatibilist)" },
  { key: "ontology",     label: "Gerçeklik",     neg: "İnşacılık",    pos: "Evrensel Öz", short: "Öz", compatLabel: "Eleştirel Gerçekçi" },
  { key: "society",      label: "Birey & Polis", neg: "Bireysel Özerklik", pos: "Toplumsal Uyum", short: "Polis", compatLabel: "Dengeli Cumhuriyetçi" },
  { key: "meaning",      label: "Anlam Arayışı", neg: "Yaratılan Anlam",   pos: "İçkin Amaç", short: "Anlam", compatLabel: "Diyalektik Arayıcı" }
];

export const TAXONOMY_META = {
  logical_contradiction: {
    label: "Doğrudan Mantıksal Çelişki",
    short: "Mantıksal Çelişki",
    color: "var(--terracotta)",
    bg: "var(--terracotta-soft)",
    desc: "Aynı bağlamda birbirini dışlayan iki ontolojik veya nedensel önerme."
  },
  value_tension: {
    label: "Değer Çatışması",
    short: "Değer Gerilimi",
    color: "var(--gold)",
    bg: "var(--gold-soft)",
    desc: "İkisi de savunulabilir iki normatif değer arasında öncelik gerilimi."
  },
  conditional_exception: {
    label: "Koşullu İstisna",
    short: "Koşullu İstisna",
    color: "var(--gold)",
    bg: "var(--gold-soft)",
    desc: "Genel ilke korunurken belirli toplumsal veya pratik sınırlara izin verilmesi."
  },
  contextual_shift: {
    label: "Bağlamsal Farklılık",
    short: "Bağlamsal Farklılık",
    color: "var(--olive)",
    bg: "var(--olive-soft)",
    desc: "Farklı alanlarda farklı bilgi veya değerlendirme yöntemlerinin birlikte kullanılması."
  }
};

export const MODE_ICONS = { quick: "zap", classic: "columns-3", devils_advocate: "flame" };

export const GREEK_LETTERS = ["α", "β", "γ", "δ"];

export const STAGE_NAMES = [
  { roman: "I", name: "Tez" },
  { roman: "II", name: "Sorgu" },
  { roman: "III", name: "Deney" },
  { roman: "IV", name: "Elenchus" },
  { roman: "V", name: "Sentez" }
];
