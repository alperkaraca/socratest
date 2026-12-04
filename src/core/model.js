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

export function term(text) {
  return text.normalize("NFC").toLocaleLowerCase("tr-TR").trim().replace(/\s+/g, " ");
}

function checkedText(value, max, required = true) {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) {
    throw new TypeError("Zorunlu alan boş ya da izin verilen uzunluğu aşıyor.");
  }
  return value.trim();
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
  if (typeof source !== "string" || !source.includes(quote)) throw new TypeError("Alıntı kaynak metinde bulunamadı.");
  const conditions = checkedList(raw.conditions);
  const exceptions = checkedList(raw.exceptions);
  if (raw.kind === "rule" && !conditions.length) throw new TypeError("Koşullu önerme en az bir koşul gerektirir.");
  if (raw.kind === "literal" && conditions.length) throw new TypeError("Koşulsuz önermede koşul bulunamaz.");
  const atom = raw.kind === "unformalized" ? "" : term(checkedText(raw.atom, 90));
  if (raw.kind !== "unformalized" && [atom, ...conditions, ...exceptions].some(item => /^[!¬]/u.test(item))) {
    throw new TypeError("Olumsuzluğu ayrı alanda işaretle. Koşul ve istisnalar olumlu etiket olmalıdır.");
  }
  return {
    quote, statement: checkedText(raw.statement, MAX_SOURCE), concept: term(checkedText(raw.concept, 90, false)),
    modality: raw.modality, scope: term(checkedText(raw.scope, 90)), kind: raw.kind,
    atom,
    negated: raw.kind !== "unformalized" && raw.negated,
    conditions, exceptions, reasons: checkedList(raw.reasons), values: checkedList(raw.values)
  };
}

export function readDrafts(raw, source) {
  if (!Array.isArray(raw?.drafts) || raw.drafts.length > MAX_DRAFTS) throw new TypeError("Taslak listesi geçersiz.");
  return raw.drafts.map(item => validateDraft(item, source));
}

export function acceptDraft(raw, source, id, origin) {
  return { ...validateDraft(raw, source), id, origin, status: "user_confirmed", version: SCHEMA_VERSION };
}
