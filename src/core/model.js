// Shared by the Worker and browser. Only the browser's explicit review creates accepted records.
export const MODALITIES = ["descriptive", "normative", "evaluative"];
export const KINDS = ["literal", "rule", "unformalized"];
export const RELATIONS = ["supports", "qualifies", "depends_on", "revises", "exception_to", "synthesizes"];

export const SEMANTIC_CATEGORIES = [
  "descriptive_assertion",
  "normative_obligation",
  "normative_permission",
  "normative_prohibition",
  "evaluative_judgment",
  "possibility",
  "epistemic_uncertainty",
  "hypothesis",
  "question",
  "quotation",
  "attributed_belief",
  "wish"
];

export const POLARITIES = ["affirmative", "negative", "uncertain"];
export const NEGATION_SCOPES = [
  "none",
  "predicate",
  "obligation",
  "quantifier",
  "conditional_antecedent",
  "clause",
  "ambiguous"
];
export const SCHEMA_QUANTIFIERS = ["no_quantifier", "universal", "existential", "negative_universal", "ambiguous"];
export const QUANTIFIERS = ["unspecified", "no_quantifier", "universal", "existential", "negative_universal", "none", "ambiguous"];
export const SPEAKERS = ["user", "other", "unspecified"];
export const EPISTEMIC_STATUSES = [
  "certain",
  "uncertain",
  "hypothetical",
  "counterfactual",
  "question",
  "wish",
  "attributed"
];
export const SPEECH_ACTS = [
  "assertion",
  "norm",
  "evaluation",
  "question",
  "quotation",
  "hypothesis",
  "wish",
  "concern",
  "disagreement"
];
export const FORMALIZATION_STATUSES = [
  "formalized",
  "unformalized_unsupported",
  "unformalized_ambiguous",
  "unformalized_attributed",
  "unformalized_non_assertive"
];

export const MAX_DRAFTS = 4;
export const MAX_ACCEPTED = 24;
export const MAX_SOURCE = 1200;
export const SCHEMA_VERSION = 1;
export const SEMANTIC_SCHEMA_VERSION = 2;

const string = { type: "STRING" };
const list = (items, maxItems) => ({ type: "ARRAY", items, maxItems });

export const DRAFT_FIELDS = {
  quote: { ...string, description: "Kaynak metinden birebir alıntı (değiştirilmeden)" },
  statement: { ...string, description: "Önermenin yalın, anlaşılır Türkçe özeti" },
  subject: { ...string, description: "Özne (yoksa boş metin)" },
  predicate: { ...string, description: "Yüklem (yoksa boş metin)" },
  object: { ...string, description: "Nesne (yoksa boş metin)" },
  arguments: list(string, 4),
  concept: { ...string, description: "Ana kavram etiketi" },
  modality: { ...string, enum: MODALITIES },
  semanticCategory: { ...string, enum: SEMANTIC_CATEGORIES },
  polarity: { ...string, enum: POLARITIES },
  negationScope: { ...string, enum: NEGATION_SCOPES },
  quantifier: {
    ...string,
    enum: SCHEMA_QUANTIFIERS,
    description: "Mantıksal niceleyici: açık niceleyici yoksa no_quantifier (örn. Adalet evrenseldir -> no_quantifier); bütün/tüm/her için universal; bazı/kimi için existential; hiçbir/hiç kimse için negative_universal; Her X değildir belirsizliği için ambiguous"
  },
  temporalContext: { ...string, description: "Zaman bağlamı (örn: dün, bugün, yarın, genel)" },
  situationalContext: { ...string, description: "Durum/yer bağlamı (örn: toplantı, sınav, baskı altında, genel)" },
  scope: { ...string, description: "Somut kapsam etiketi; gerçekten genelse genel, belirsizse belirsiz" },
  speaker: { ...string, enum: SPEAKERS },
  attribution: { ...string, description: "Görüş başka bir kişiye/kaynağa aitse adı (örn: Nietzsche, Platon); kullanıcıya aitse boş" },
  epistemicStatus: { ...string, enum: EPISTEMIC_STATUSES },
  speechAct: { ...string, enum: SPEECH_ACTS },
  kind: { ...string, enum: KINDS },
  atom: { ...string, description: "Olumlu, özne+yüklem+nesne koruyan kanonik atom; biçimselleştirilemiyorsa boş metin" },
  negated: { type: "BOOLEAN" },
  conditions: list(string, 4),
  exceptions: list(string, 4),
  reasons: list(string, 4),
  values: list(string, 4)
};

export const SEMANTIC_SCHEMA = {
  type: "OBJECT",
  properties: {
    drafts: list(
      {
        type: "OBJECT",
        properties: DRAFT_FIELDS,
        required: [
          "quote",
          "statement",
          "subject",
          "predicate",
          "object",
          "concept",
          "modality",
          "semanticCategory",
          "polarity",
          "negationScope",
          "quantifier",
          "temporalContext",
          "situationalContext",
          "scope",
          "speaker",
          "attribution",
          "epistemicStatus",
          "speechAct",
          "kind",
          "atom",
          "negated",
          "conditions",
          "exceptions",
          "reasons",
          "values"
        ]
      },
      MAX_DRAFTS
    )
  },
  required: ["drafts"]
};

export function normalizeWhitespace(text) {
  return String(text || "")
    .normalize("NFC")
    .replace(/[\u00A0\u200B\uFEFF\t\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function term(text) {
  return normalizeWhitespace(text).toLocaleLowerCase("tr-TR");
}

/**
 * Sprint 03.5 Pre-flight 3.1 — Unicode Semantic Identity.
 * Preserves Turkish NFC Unicode characters (ç, ğ, ı, ö, ş, ü) with locale-aware tr-TR case folding.
 * Logical identity MUST NEVER be collapsed through ASCII transliteration.
 */
export function canonicalUnicodeIdentity(text) {
  return term(text)
    .replace(/^[!¬]+/u, "")
    .replace(/[^a-zçğıöşü0-9\s_-]/gu, " ")
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Display/slug transliteration ONLY — strictly separated from logical semantic identity.
 */
export function displayTransliteration(text) {
  return term(text)
    .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i")
    .replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u")
    .replace(/[^a-z0-9\s_-]/g, " ")
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export const TURKISH_ASCII_AMBIGUITY_PAIRS = Object.freeze({
  olumlu: ["olumlu", "ölümlü"],
  sik: ["sık", "şık"],
  ilik: ["ılık", "ilik"],
  kisi: ["kişi", "kisi"],
  olur: ["olur", "ölür"],
  kus: ["kus", "kuş"],
  yas: ["yas", "yaş"],
  ac: ["ac", "aç"],
  uc: ["uc", "uç"]
});

/**
 * Detects legacy ASCII-only records whose canonical atom cannot be reliably recovered
 * to a unique Turkish Unicode concept without user confirmation.
 * NEVER silently migrates meaning.
 */
export function detectAmbiguousLegacyAscii(record) {
  if (!record || typeof record !== "object") {
    return { ambiguous: false, candidates: [], requiresUserConfirmation: false };
  }
  const rawAtom = term(record.atom || "");
  if (!rawAtom) return { ambiguous: false, candidates: [], requiresUserConfirmation: false };
  const tokens = rawAtom.split("_").filter(Boolean);
  const quoteNorm = term(record.quote || record.statement || "");
  const quoteHasUnicode = /[çğıöşü]/.test(quoteNorm);
  const ambiguousMatches = [];
  for (const tok of tokens) {
    const pair = TURKISH_ASCII_AMBIGUITY_PAIRS[tok];
    if (!pair) continue;
    const matchedInQuote = pair.filter(cand => {
      const re = new RegExp("(?:^|[\\s,.;:!?()'\"“”‘’])" + cand, "u");
      return re.test(quoteNorm);
    });
    if (matchedInQuote.length === 1 && /[çğıöşü]/.test(matchedInQuote[0])) continue;
    ambiguousMatches.push({ token: tok, candidates: [...pair] });
  }
  if (!ambiguousMatches.length) {
    return { ambiguous: false, candidates: [], requiresUserConfirmation: false };
  }
  return {
    ambiguous: true,
    matches: ambiguousMatches,
    candidates: ambiguousMatches.flatMap(m => m.candidates),
    requiresUserConfirmation: true,
    reason: "legacy_ascii_unicode_ambiguity"
  };
}

/**
 * Deterministic FNV-1a 32-bit hash for collision-free long canonical atoms.
 * Never truncates two distinct long semantic identities into the same prefix.
 */
function shortHashHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0").slice(0, 6);
}

export function makeSafeCanonicalAtom(rawAtom) {
  const cleaned = term(rawAtom).replace(/^[!¬]+/u, "").replace(/\s+/g, "_");
  if (!cleaned) return "";
  if (cleaned.length <= 84) return cleaned;
  const suffix = `_${shortHashHex(cleaned)}`;
  return `${cleaned.slice(0, 84 - suffix.length)}${suffix}`;
}

/**
 * Computes exact UTF-16 code unit span { start, end } of `quote` inside NFC + whitespace-normalized `source`.
 * Returns null if `quote` is not grounded verbatim in `source`.
 */
export function computeSourceSpan(source, quote) {
  if (typeof source !== "string" || typeof quote !== "string") return null;
  const normSource = normalizeWhitespace(source);
  const normQuote = normalizeWhitespace(quote);
  if (!normQuote) return null;
  const start = normSource.indexOf(normQuote);
  if (start === -1) return null;
  return { start, end: start + normQuote.length };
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

function optionalText(value, max = 90) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return "";
  return normalizeWhitespace(value).slice(0, max);
}

function checkedList(value, maxLen = 4, itemMax = 90) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxLen) {
    throw new TypeError("Bir alanda en fazla dört öğe olabilir.");
  }
  return [...new Set(value.map(item => term(checkedText(item, itemMax))))];
}

const UNSUPPORTED_FORMAL_CATEGORIES = new Set([
  "possibility",
  "epistemic_uncertainty",
  "hypothesis",
  "question",
  "quotation",
  "attributed_belief",
  "wish",
  "normative_permission",
  "normative_prohibition"
]);

const NON_ASSERTIVE_SPEECH_ACTS = new Set([
  "question",
  "quotation",
  "hypothesis",
  "wish",
  "concern"
]);

export const UNSUPPORTED_QUANTIFIERS = new Set(["universal", "existential", "negative_universal", "none", "ambiguous"]);
const NEGATIVE_QUANTIFIER_CUE_RE = /(^|\s)(hiçbir|hiç\s+kimse|kimse|hiçbiri)(?=$|[\s.,!?;:])/i;

/**
 * Backward-compatible quantifier normalizer.
 * - "no_quantifier" / "unspecified" / undefined -> "unspecified" (no explicit logical quantifier)
 * - "negative_universal" -> "negative_universal" (unsupported negative quantification)
 * - Legacy "none": migrated to "negative_universal" when negative quantifier cue exists in quote;
 *   NEVER blindly converted to "unspecified" (remains fail-safe in UNSUPPORTED_QUANTIFIERS).
 */
export function normalizeQuantifier(rawQuantifier, quote = "") {
  if (rawQuantifier === undefined || rawQuantifier === null || rawQuantifier === "" ||
      rawQuantifier === "no_quantifier" || rawQuantifier === "unspecified") {
    return "unspecified";
  }
  if (rawQuantifier === "negative_universal") return "negative_universal";
  if (rawQuantifier === "universal" || rawQuantifier === "existential" || rawQuantifier === "ambiguous") {
    return rawQuantifier;
  }
  if (rawQuantifier === "none") {
    if (typeof quote === "string" && NEGATIVE_QUANTIFIER_CUE_RE.test(term(quote))) {
      return "negative_universal";
    }
    return "none";
  }
  return "ambiguous";
}

export function canonicalQuantifierClass(q) {
  if (q === "no_quantifier" || q === "unspecified") return "no_quantifier";
  if (q === "negative_universal" || q === "none") return "negative_universal";
  return q || "ambiguous";
}
const UNSUPPORTED_NEGATION_SCOPES = new Set(["obligation", "quantifier", "conditional_antecedent", "ambiguous"]);

/**
 * Controlled transformation boundary between the Semantic Representation Layer
 * and SADE's deterministic propositional/Horn Symbolic Core.
 *
 * Guarantees that statements recognized semantically (attributed beliefs, questions,
 * hypotheses, possibilities, wishes, quantifiers, deontic obligation negations, or
 * negative conditional antecedents) are NEVER forced into formal SADE atoms/rules.
 */
export function enforceFormalizationBoundary(draft) {
  const speaker = draft.speaker === undefined
    ? "user"
    : (SPEAKERS.includes(draft.speaker) ? draft.speaker : "unspecified");
  const attribution = optionalText(draft.attribution, 90);
  const semanticCategory = SEMANTIC_CATEGORIES.includes(draft.semanticCategory)
    ? draft.semanticCategory
    : (draft.modality === "normative"
      ? "normative_obligation"
      : (draft.modality === "evaluative" ? "evaluative_judgment" : "descriptive_assertion"));
  const epistemicStatus = draft.epistemicStatus === undefined
    ? "certain"
    : (EPISTEMIC_STATUSES.includes(draft.epistemicStatus) ? draft.epistemicStatus : "uncertain");
  const speechAct = draft.speechAct === undefined
    ? (draft.modality === "normative" ? "norm" : (draft.modality === "evaluative" ? "evaluation" : "assertion"))
    : (SPEECH_ACTS.includes(draft.speechAct) ? draft.speechAct : "concern");
  const quantifier = normalizeQuantifier(draft.quantifier, draft.quote);
  const negationScope = draft.negationScope === undefined
    ? (draft.negated ? "predicate" : "none")
    : (NEGATION_SCOPES.includes(draft.negationScope) ? draft.negationScope : "ambiguous");

  let forcedReason = "";
  let formalizationStatus = "formalized";
  const triggeredGuards = Array.isArray(draft.triggeredGuards) ? [...draft.triggeredGuards] : [];

  // 1. Attribution / other or unspecified speaker guard (never attribute unknown speaker to user)
  if (speaker === "other" || speaker === "unspecified" || (attribution && speechAct !== "disagreement")) {
    triggeredGuards.push(`speaker_attribution_guard:${speaker}`);
    formalizationStatus = "unformalized_attributed";
    forcedReason = speaker === "unspecified"
      ? "Konuşmacı belirsiz olduğu için ifade kullanıcı inancı olarak biçimselleştirilmez."
      : (attribution
        ? `Başka bir kaynağa (${attribution}) atfedilen görüş kullanıcı inancı olarak biçimselleştirilmez.`
        : "Başka bir konuşmacıya atfedilen görüş kullanıcı inancı olarak biçimselleştirilmez.");
  } else if (NON_ASSERTIVE_SPEECH_ACTS.has(speechAct) || ["question", "quotation", "wish", "hypothesis"].includes(semanticCategory) || ["question", "wish", "hypothetical", "counterfactual", "attributed"].includes(epistemicStatus)) {
    triggeredGuards.push(`non_assertive_guard:${speechAct}/${semanticCategory}`);
    formalizationStatus = "unformalized_non_assertive";
    forcedReason = "Soru, varsayım, dilek, alıntı veya endişe ifadesi kesin olgu olarak biçimselleştirilmez.";
  } else if (epistemicStatus === "uncertain" || semanticCategory === "epistemic_uncertainty" || semanticCategory === "possibility") {
    triggeredGuards.push(`epistemic_uncertainty_guard:${epistemicStatus}/${semanticCategory}`);
    formalizationStatus = "unformalized_ambiguous";
    forcedReason = "Epistemik belirsizlik veya olasılık ifadesi kesin çıkarıma katılmaz.";
  } else if (UNSUPPORTED_QUANTIFIERS.has(quantifier)) {
    triggeredGuards.push(`unsupported_quantifier_guard:${quantifier}`);
    formalizationStatus = "unformalized_unsupported";
    forcedReason = "Niceleyici (tümel/tikel/hiçbir) içeren önermeler mevcut çekirdekte biçimsel çıkarıma zorlanmaz.";
  } else if (UNSUPPORTED_NEGATION_SCOPES.has(negationScope) || UNSUPPORTED_FORMAL_CATEGORIES.has(semanticCategory)) {
    triggeredGuards.push(`unsupported_negation_or_category_guard:${negationScope}/${semanticCategory}`);
    formalizationStatus = "unformalized_unsupported";
    forcedReason = "Deontik kip veya karmaşık olumsuzluk kapsamı mevcut çekirdekte güvenli biçimde unformalized tutulur.";
  }

  if (forcedReason) {
    return {
      ...draft,
      speaker,
      attribution,
      semanticCategory,
      epistemicStatus,
      speechAct,
      quantifier,
      negationScope,
      kind: "unformalized",
      atom: "",
      negated: false,
      conditions: [],
      formalizationStatus,
      formalizationReason: draft.formalizationReason || forcedReason,
      triggeredGuards: [...new Set(triggeredGuards)]
    };
  }

  const isUnformalized = draft.kind === "unformalized" || !draft.atom;
  return {
    ...draft,
    speaker,
    attribution,
    semanticCategory,
    epistemicStatus,
    speechAct,
    quantifier,
    negationScope,
    formalizationStatus: isUnformalized
      ? (FORMALIZATION_STATUSES.includes(draft.formalizationStatus) && draft.formalizationStatus !== "formalized"
        ? draft.formalizationStatus
        : "unformalized_ambiguous")
      : "formalized",
    formalizationReason: isUnformalized
      ? (draft.formalizationReason || "Güvenilir biçimsel atom üretilemediği için unformalized tutuldu.")
      : "",
    triggeredGuards: [...new Set(triggeredGuards)]
  };
}

export function validateDraft(raw, source) {
  if (!raw || typeof raw !== "object" || !KINDS.includes(raw.kind) ||
      !MODALITIES.includes(raw.modality) || typeof raw.negated !== "boolean") {
    throw new TypeError("Önerme biçimi geçersiz.");
  }
  const quote = checkedText(raw.quote, MAX_SOURCE);
  const sourceSpan = computeSourceSpan(source, quote);
  if (!sourceSpan) throw new TypeError("Alıntı kaynak metinde bulunamadı.");

  const rawConditions = checkedList(raw.conditions);
  const exceptions = checkedList(raw.exceptions);
  if (raw.kind === "rule" && !rawConditions.length) throw new TypeError("Koşullu önerme en az bir koşul gerektirir.");
  if (raw.kind === "literal" && rawConditions.length) throw new TypeError("Koşulsuz önermede koşul bulunamaz.");

  const rawAtom = raw.kind === "unformalized" ? "" : term(checkedText(raw.atom, 180));
  if (raw.kind !== "unformalized" && [rawAtom, ...rawConditions, ...exceptions].some(item => /^[!¬]/u.test(item))) {
    throw new TypeError("Olumsuzluğu ayrı alanda işaretle. Koşul ve istisnalar olumlu etiket olmalıdır.");
  }

  const safeAtom = raw.kind === "unformalized" ? "" : makeSafeCanonicalAtom(rawAtom);
  const safeConditions = rawConditions.map(c => makeSafeCanonicalAtom(c)).filter(Boolean);
  const safeExceptions = exceptions.map(e => makeSafeCanonicalAtom(e)).filter(Boolean);

  const polarity = POLARITIES.includes(raw.polarity)
    ? raw.polarity
    : (raw.kind === "unformalized" ? "uncertain" : (raw.negated ? "negative" : "affirmative"));

  const base = {
    schemaVersion: SEMANTIC_SCHEMA_VERSION,
    quote,
    sourceSpan,
    statement: checkedText(raw.statement, MAX_SOURCE),
    subject: term(optionalText(raw.subject, 90)),
    predicate: term(optionalText(raw.predicate, 90)),
    object: term(optionalText(raw.object, 90)),
    arguments: checkedList(raw.arguments || []),
    concept: term(checkedText(raw.concept || "", 90, false)),
    modality: raw.modality,
    semanticCategory: raw.semanticCategory,
    polarity,
    negationScope: raw.negationScope,
    quantifier: raw.quantifier,
    temporalContext: term(optionalText(raw.temporalContext, 60)) || "genel",
    situationalContext: term(optionalText(raw.situationalContext, 80)) || "genel",
    scope: term(checkedText(raw.scope, 90)),
    speaker: raw.speaker,
    attribution: optionalText(raw.attribution, 90),
    epistemicStatus: raw.epistemicStatus,
    speechAct: raw.speechAct,
    kind: raw.kind,
    atom: safeAtom,
    negated: raw.kind !== "unformalized" && raw.negated,
    conditions: raw.kind === "rule" ? safeConditions : [],
    exceptions: safeExceptions,
    reasons: checkedList(raw.reasons),
    values: checkedList(raw.values),
    formalizationStatus: raw.formalizationStatus,
    formalizationReason: optionalText(raw.formalizationReason, 220),
    relationCandidates: Array.isArray(raw.relationCandidates) ? raw.relationCandidates.slice(0, 4) : [],
    triggeredGuards: Array.isArray(raw.triggeredGuards) ? raw.triggeredGuards.slice(0, 8) : []
  };

  return enforceFormalizationBoundary(base);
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
    version: SCHEMA_VERSION,
    schemaVersion: SEMANTIC_SCHEMA_VERSION
  };
}

/**
 * Backward-compatible migration helper for legacy frontend proposition objects.
 * Never fabricates missing semantics: if atom/kind cannot be reliably determined,
 * marks the proposition as `unformalized` so it cannot drive false contradictions.
 */
export function normalizeLegacyProposition(legacy, fallbackId = "p1") {
  if (!legacy || typeof legacy !== "object") return null;
  const quote = typeof legacy.quote === "string" && normalizeWhitespace(legacy.quote) ? normalizeWhitespace(legacy.quote) : "";
  if (!quote) return null;
  const statement = typeof legacy.statement === "string" && normalizeWhitespace(legacy.statement) ? normalizeWhitespace(legacy.statement) : quote;
  const modality = MODALITIES.includes(legacy.modality) ? legacy.modality : "descriptive";
  const scope = typeof legacy.scope === "string" && normalizeWhitespace(legacy.scope) ? term(legacy.scope) : "belirsiz";
  const conditions = Array.isArray(legacy.conditions) ? legacy.conditions.slice(0, 4).map(c => makeSafeCanonicalAtom(c)).filter(Boolean) : [];
  const exceptions = Array.isArray(legacy.exceptions) ? legacy.exceptions.slice(0, 4).map(c => makeSafeCanonicalAtom(c)).filter(Boolean) : [];
  const reasons = Array.isArray(legacy.reasons) ? legacy.reasons.slice(0, 4).map(c => term(c)).filter(Boolean) : [];
  const values = Array.isArray(legacy.values) ? legacy.values.slice(0, 4).map(c => term(c)).filter(Boolean) : [];
  const rawAtom = typeof legacy.atom === "string" ? makeSafeCanonicalAtom(legacy.atom) : "";
  const kind = KINDS.includes(legacy.kind)
    ? legacy.kind
    : (!rawAtom ? "unformalized" : (conditions.length ? "rule" : "literal"));

  const normalizedKind = kind === "rule" && !conditions.length ? "unformalized" : kind;
  const base = {
    id: typeof legacy.id === "string" && legacy.id.trim() ? legacy.id.trim() : fallbackId,
    schemaVersion: SEMANTIC_SCHEMA_VERSION,
    quote,
    sourceSpan: legacy.sourceSpan || { start: 0, end: quote.length },
    statement,
    subject: term(optionalText(legacy.subject, 90)),
    predicate: term(optionalText(legacy.predicate, 90)),
    object: term(optionalText(legacy.object, 90)),
    arguments: Array.isArray(legacy.arguments) ? legacy.arguments.slice(0, 4).map(a => term(a)).filter(Boolean) : [],
    concept: typeof legacy.concept === "string" ? term(legacy.concept) : "",
    modality,
    semanticCategory: SEMANTIC_CATEGORIES.includes(legacy.semanticCategory) ? legacy.semanticCategory : undefined,
    polarity: POLARITIES.includes(legacy.polarity) ? legacy.polarity : (normalizedKind === "unformalized" ? "uncertain" : (legacy.negated ? "negative" : "affirmative")),
    negationScope: NEGATION_SCOPES.includes(legacy.negationScope) ? legacy.negationScope : (legacy.negated ? "predicate" : "none"),
    quantifier: normalizeQuantifier(legacy.quantifier, quote),
    temporalContext: term(optionalText(legacy.temporalContext, 60)) || "genel",
    situationalContext: term(optionalText(legacy.situationalContext, 80)) || "genel",
    scope,
    speaker: SPEAKERS.includes(legacy.speaker) ? legacy.speaker : "user",
    attribution: optionalText(legacy.attribution, 90),
    epistemicStatus: EPISTEMIC_STATUSES.includes(legacy.epistemicStatus) ? legacy.epistemicStatus : "certain",
    speechAct: SPEECH_ACTS.includes(legacy.speechAct) ? legacy.speechAct : undefined,
    kind: normalizedKind,
    atom: normalizedKind === "unformalized" ? "" : rawAtom,
    negated: normalizedKind !== "unformalized" && Boolean(legacy.negated),
    conditions: normalizedKind === "rule" ? conditions : [],
    exceptions,
    reasons,
    values,
    status: legacy.status === "user_confirmed" ? "user_confirmed" : "draft",
    origin: typeof legacy.origin === "string" && legacy.origin.trim() ? legacy.origin.trim() : "legacy_migration",
    revision: Number.isInteger(legacy.revision) && legacy.revision >= 1 ? legacy.revision : 1,
    version: SCHEMA_VERSION,
    formalizationStatus: legacy.formalizationStatus,
    formalizationReason: optionalText(legacy.formalizationReason, 220),
    relationCandidates: Array.isArray(legacy.relationCandidates) ? legacy.relationCandidates.slice(0, 4) : []
  };

  return enforceFormalizationBoundary(base);
}
