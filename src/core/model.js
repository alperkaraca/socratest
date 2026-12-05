// Shared by the Worker and browser. Only the browser's explicit review creates accepted records.
export const MODALITIES = ["descriptive", "normative", "evaluative"];
export const KINDS = ["literal", "rule", "unformalized"];
export const RELATIONS = ["supports", "qualifies", "depends_on", "revises", "exception_to", "synthesizes"];
export const MAX_DRAFTS = 4;
export const MAX_ACCEPTED = 24;
export const MAX_SOURCE = 1200;
export const SCHEMA_VERSION = 1;

const string = { type: "STRING" };
const list = (items, maxItems) => ({ type: "ARRAY", items, maxItems });
export const DRAFT_FIELDS = {
  quote: { ...string, description: "Kaynak metinden birebir alıntı" },
  statement: string,
  concept: string,
  modality: { ...string, enum: MODALITIES },
  scope: { ...string, description: "Somut kapsam etiketi; gerçekten genelse genel, belirsizse belirsiz" },
  kind: { ...string, enum: KINDS },
  atom: { ...string, description: "Olumlu, kısa, aynı anlam için aynı etiket" },
  negated: { type: "BOOLEAN" },
  conditions: list(string, 4),
  exceptions: list(string, 4),
  reasons: list(string, 4),
  values: list(string, 4)
};
export const SEMANTIC_SCHEMA = {
  type: "OBJECT",
  properties: { drafts: list({ type: "OBJECT", properties: DRAFT_FIELDS, required: Object.keys(DRAFT_FIELDS) }, MAX_DRAFTS) },
  required: ["drafts"]
};

export function normalizeWhitespace(text) {
  return String(text || "").normalize("NFC").replace(/[\u00A0\u200B\uFEFF\t\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

export function term(text) {
  return normalizeWhitespace(text).toLocaleLowerCase("tr-TR");
}

function checkedText(value, max, required = true) {
  if (typeof value !== "string") {
    throw new TypeError("Zorunlu alan metin olmalıdır.");
  }
  const normalized = normalizeWhitespace(value);
  if (normalized.length > max || (required && !normalized)) {
    throw new TypeError("Zorunlu alan boş ya da izin verilen uzunluğu aşıyor.");
  }
  return normalized;
}

function checkedList(value) {
  if (!Array.isArray(value) || value.length > 4) throw new TypeError("Bir alanda en fazla dört öğe olabilir.");
  return [...new Set(value.map(item => term(checkedText(item, 90))))];
}

export function validateDraft(raw, source) {
  if (!raw || typeof raw !== "object" || !KINDS.includes(raw.kind) ||
      !MODALITIES.includes(raw.modality) || typeof raw.negated !== "boolean") {
    throw new TypeError("Önerme biçimi geçersiz.");
  }
  const quote = checkedText(raw.quote, MAX_SOURCE);
  if (typeof source !== "string" || !normalizeWhitespace(source).includes(quote)) throw new TypeError("Alıntı kaynak metinde bulunamadı.");
  const conditions = checkedList(raw.conditions);
  const exceptions = checkedList(raw.exceptions);
  if (raw.kind === "rule" && !conditions.length) throw new TypeError("Koşullu önerme en az bir koşul gerektirir.");
  if (raw.kind === "literal" && conditions.length) throw new TypeError("Koşulsuz önermede koşul bulunamaz.");
  const atom = raw.kind === "unformalized" ? "" : term(checkedText(raw.atom, 90));
  if (raw.kind !== "unformalized" && [atom, ...conditions, ...exceptions].some(item => /^[!¬]/u.test(item))) {
    throw new TypeError("Olumsuzluğu ayrı alanda işaretle. Koşul ve istisnalar olumlu etiket olmalıdır.");
  }
  return {
    quote,
    statement: checkedText(raw.statement, MAX_SOURCE),
    concept: term(checkedText(raw.concept, 90, false)),
    modality: raw.modality,
    scope: term(checkedText(raw.scope, 90)),
    kind: raw.kind,
    atom,
    negated: raw.kind !== "unformalized" && raw.negated,
    conditions,
    exceptions,
    reasons: checkedList(raw.reasons),
    values: checkedList(raw.values)
  };
}

export function readDrafts(raw, source) {
  if (!Array.isArray(raw?.drafts) || raw.drafts.length > MAX_DRAFTS) throw new TypeError("Taslak listesi geçersiz.");
  return raw.drafts.map(item => validateDraft(item, source));
}

export function acceptDraft(raw, source, id, origin, revision = 1) {
  return {
    ...validateDraft(raw, source),
    id,
    origin: origin || "local",
    status: "user_confirmed",
    revision,
    version: SCHEMA_VERSION
  };
}

/**
 * Backward-compatible migration helper for legacy frontend proposition objects.
 * Never fabricates missing semantics: if atom/kind cannot be reliably determined,
 * marks the proposition as `unformalized` so it cannot drive false contradictions.
 */
export function normalizeLegacyProposition(legacy, fallbackId = "p1") {
  if (!legacy || typeof legacy !== "object") return null;
  const quote = typeof legacy.quote === "string" && legacy.quote.trim() ? legacy.quote.trim() : "";
  if (!quote) return null;
  const statement = typeof legacy.statement === "string" && legacy.statement.trim() ? legacy.statement.trim() : quote;
  const modality = MODALITIES.includes(legacy.modality) ? legacy.modality : "descriptive";
  const scope = typeof legacy.scope === "string" && legacy.scope.trim() ? term(legacy.scope) : "belirsiz";
  const conditions = Array.isArray(legacy.conditions) ? legacy.conditions.slice(0, 4).map(c => term(c)).filter(Boolean) : [];
  const exceptions = Array.isArray(legacy.exceptions) ? legacy.exceptions.slice(0, 4).map(c => term(c)).filter(Boolean) : [];
  const reasons = Array.isArray(legacy.reasons) ? legacy.reasons.slice(0, 4).map(c => term(c)).filter(Boolean) : [];
  const values = Array.isArray(legacy.values) ? legacy.values.slice(0, 4).map(c => term(c)).filter(Boolean) : [];
  const rawAtom = typeof legacy.atom === "string" ? term(legacy.atom).replace(/^[!¬]+/u, "") : "";
  const kind = KINDS.includes(legacy.kind)
    ? legacy.kind
    : (!rawAtom ? "unformalized" : (conditions.length ? "rule" : "literal"));

  return {
    id: typeof legacy.id === "string" && legacy.id.trim() ? legacy.id.trim() : fallbackId,
    quote,
    statement,
    concept: typeof legacy.concept === "string" ? term(legacy.concept) : "",
    modality,
    scope,
    kind: kind === "rule" && !conditions.length ? "unformalized" : kind,
    atom: kind === "unformalized" ? "" : rawAtom,
    negated: kind !== "unformalized" && Boolean(legacy.negated),
    conditions: kind === "rule" ? conditions : [],
    exceptions,
    reasons,
    values,
    status: legacy.status === "user_confirmed" ? "user_confirmed" : "draft",
    origin: typeof legacy.origin === "string" && legacy.origin.trim() ? legacy.origin.trim() : "legacy_migration",
    revision: Number.isInteger(legacy.revision) && legacy.revision >= 1 ? legacy.revision : 1,
    version: SCHEMA_VERSION
  };
}
