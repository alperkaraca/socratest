/**
 * Sprint 02 Semantic Validation & Grounding Pipeline.
 *
 * Shared by BOTH server-side Gemini Semantic Parser and client-side LocalSemanticProvider.
 * Guarantees:
 * - Every extracted draft has a verbatim `quote` grounded in NFC/whitespace-normalized `source`.
 * - Exact Unicode-safe `sourceSpan: { start, end }` is attached.
 * - Unsupported logical structures (attributions, questions, wishes, hypotheses, possibilities,
 *   epistemic uncertainty, quantifiers, obligation-negations) are deterministically kept
 *   `unformalized` so they NEVER enter SADE's formal inference or contradiction engine.
 * - Prompt injection / control characters / HTML tags are stripped or neutralized.
 * - Conditional antecedents are never promoted to standalone literal facts.
 */
import {
  MAX_DRAFTS,
  MAX_SOURCE,
  MODALITIES,
  KINDS,
  SEMANTIC_CATEGORIES,
  POLARITIES,
  NEGATION_SCOPES,
  QUANTIFIERS,
  SPEAKERS,
  EPISTEMIC_STATUSES,
  SPEECH_ACTS,
  normalizeWhitespace,
  term,
  computeSourceSpan,
  normalizeQuantifier,
  validateDraft,
  TURKISH_ASCII_AMBIGUITY_PAIRS
} from "../core/model.js";
import { buildFormalAstCandidate } from "./semantic-to-ast.js";
import { analyzeTurkishGradedExpression } from "../reasoning/fuzzy/linguistic-terms.js";

const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function cleanSafeString(value, maxLen = 220) {
  if (typeof value !== "string") return "";
  return normalizeWhitespace(value.replace(CONTROL_CHARS_RE, " ")).slice(0, maxLen);
}

export const SEMANTIC_CATEGORY_LABELS_TR = Object.freeze({
  descriptive_assertion: "Durum tespiti",
  normative_obligation: "Normatif ilke / yükümlülük",
  normative_permission: "Normatif izin",
  normative_prohibition: "Normatif yasak",
  evaluative_judgment: "Değer yargısı",
  possibility: "Olasılık ifadesi",
  epistemic_uncertainty: "Epistemik belirsizlik",
  hypothesis: "Varsayım / koşul",
  question: "Soru",
  quotation: "Alıntı",
  attributed_belief: "Başkasına atfedilen görüş",
  wish: "Dilek / temenni"
});

export function summarizeSemanticDraftsTr(drafts) {
  if (!Array.isArray(drafts) || !drafts.length) {
    return "Bu ifadede biçimsel olarak kesinleştirilebilecek ayrı bir önerme tespit edilemedi.";
  }
  const counts = {
    norm: 0,
    conditional: 0,
    concernOrUncertain: 0,
    attributed: 0,
    descriptive: 0,
    evaluative: 0,
    nonAssertive: 0
  };
  for (const d of drafts) {
    if (d.speaker === "other" || d.semanticCategory === "attributed_belief" || d.semanticCategory === "quotation") {
      counts.attributed += 1;
    } else if (d.speechAct === "concern" || d.semanticCategory === "possibility" || d.semanticCategory === "epistemic_uncertainty") {
      counts.concernOrUncertain += 1;
    } else if (d.kind === "rule" || (Array.isArray(d.conditions) && d.conditions.length > 0) || d.semanticCategory === "normative_permission") {
      counts.conditional += 1;
    } else if (d.semanticCategory === "question" || d.semanticCategory === "wish" || d.semanticCategory === "hypothesis") {
      counts.nonAssertive += 1;
    } else if (d.modality === "normative") {
      counts.norm += 1;
    } else if (d.modality === "evaluative") {
      counts.evaluative += 1;
    } else {
      counts.descriptive += 1;
    }
  }
  const parts = [];
  if (counts.norm) parts.push(`${counts.norm} normatif ilke`);
  if (counts.conditional) parts.push(`${counts.conditional} koşullu kural/izin`);
  if (counts.descriptive) parts.push(`${counts.descriptive} durum tespiti`);
  if (counts.evaluative) parts.push(`${counts.evaluative} değer yargısı`);
  if (counts.concernOrUncertain) parts.push(`${counts.concernOrUncertain} endişe/olasılık`);
  if (counts.attributed) parts.push(`${counts.attributed} başkasına atfedilen görüş`);
  if (counts.nonAssertive) parts.push(`${counts.nonAssertive} soru/varsayım/dilek`);

  if (!parts.length) {
    return `Bu düşüncende ${drafts.length} ayrı ifade tespit ettim.`;
  }
  const joined = parts.length > 1
    ? `${parts.slice(0, -1).join(", ")} ve ${parts[parts.length - 1]}`
    : parts[0];
  return `Bu düşüncende ${joined} tespit ettim.`;
}

export function foldTrAscii(str) {
  return String(str || "")
    .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i")
    .replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u");
}

function tokenizeForAlignment(text) {
  return foldTrAscii(term(String(text || "")))
    .replace(/[^a-z0-9\s_]/g, " ")
    .split(/[\s_]+/)
    .filter(w => w.length >= 2);
}

const IMPLICIT_PRODROP_SUBJECTS = new Set(["ben", "sen", "biz", "siz", "genel", "kullanici", "kisi"]);
const TRAILING_NEGATION_TOKENS = new Set(["degil", "degildir", "yok", "yoktur"]);

const SHORT_VERB_ENDINGS_RE = /(arim|erim|irim|urum|mam|mem|mak|mek|maz|mez|ar|er)$/;
const GENERAL_PREDICATE_ENDINGS_RE = /(mamalidir|memelidir|mamistir|memistir|malidir|melidir|madir|medir|miyor|muyor|madi|medi|arim|erim|irim|urum|rim|maz|mez|mam|mem|mak|mek|tir|tur|dir|dur|yor|di|du|ti|tu)$/;

function stemCanonicalPredicateAscii(word) {
  if (!word || word.length <= 3) return word;
  // Handle short 2-char Turkish verb stems (e.g. uyar/uyarim/uymam/uymak -> uy)
  if (word.length <= 6 && SHORT_VERB_ENDINGS_RE.test(word)) {
    const shortStem = word.replace(SHORT_VERB_ENDINGS_RE, "");
    if (shortStem.length >= 2 && /^(uy|ol|et|al|at|ac|ak|de|ye|kal|gel|git|ver|gor|bil|yap|bak|tut|dur|sor|sev|bul|sec|yaz|oku|konus)$/.test(shortStem)) {
      return shortStem;
    }
  }
  if (word.length <= 4) return word;
  // Single longest-match pass for Turkish copula / tense / person / negation / infinitive endings.
  // Never strips participial stems like "dogrulanmis" or adjectives like "evrensel" / "guvenilir".
  const stemmed = word.replace(GENERAL_PREDICATE_ENDINGS_RE, "");
  return stemmed.length >= 3 ? stemmed : word;
}

/**
 * Detects whether two distinct Turkish surface atoms would falsely collide under ASCII folding
 * (e.g. "olur" vs "ölür", "kus" vs "kuş", "yas" vs "yaş").
 */
export function hasTurkishAsciiCollisionRisk(turkishAtomA, turkishAtomB) {
  const a = term(String(turkishAtomA || ""));
  const b = term(String(turkishAtomB || ""));
  if (!a || !b || a === b) return false;
  return foldTrAscii(a) === foldTrAscii(b);
}

// Genuine Turkish quantifier tokens (distinct from predicate adjectives like 'evrensel', 'mutlak', 'genel')
const GENUINE_TR_QUANTIFIER_RE = /(?:^|[\s,.;:!?()'"“”‘’])(her|herkes\w*|tüm\w*|tum\w*|bütün\w*|butun\w*|heps\w*|daima|hep|hiçbir\w*|hicbir\w*|hiçkimse\w*|hickimse\w*|asla|bazı\w*|bazi\w*|kimi\w*|birçok|bircok|çoğu\w*|cogu\w*|genelde|genellikle|çoğunlukla|cogunlukla|nadiren|bazen|sıkça|sikca|en\s+az\s+bir|her\s+zaman|hiç\s+bir\w*|hic\s+bir\w*)(?=$|[\s,.;:!?()'"“”‘’])/i;
const PREDICATE_NEGATION_MARKER_RE = /(?:^|[\s,.;:!?])(değil|değildir|degil|degildir|yok|yoktur)(?=$|[\s,.;:!?])|(?:mıyor|miyor|muyor|müyor|maz|mez|mam|mem|madım|medim|madı|medi)(?:[.!?]?)$/i;
const TR_CASE_SUFFIXES = ["", "a", "e", "i", "u", "da", "de", "ta", "te", "dan", "den", "tan", "ten", "la", "le", "ya", "ye", "yi", "yu", "in", "un", "nin", "nun"];

/**
 * Quote-grounded Turkish morphological alignment for non-predicate atom tokens (Sprint 03.1).
 * Restores literal plural/singular surface form present in the quote when an external LLM
 * drops or adds Turkish plural (-lar/-ler) inconsistently (e.g., quote has "kurallara",
 * LLM emitted "kurala" -> restores "kurallara"), while NEVER blindly merging genuinely
 * different singular vs plural quotes and preserving ASCII collision guards.
 */
export function alignAtomTokensWithQuote(tokens, quote, foldAscii = false) {
  if (!Array.isArray(tokens) || tokens.length < 2 || !quote) return tokens;
  const rawQuoteWords = term(String(quote))
    .replace(/[^a-zçğıöşü0-9\s]/g, " ")
    .split(/\s+/)
    .filter(w => w.length >= 3);
  if (!rawQuoteWords.length) return tokens;

  const foldedQuoteMap = new Map();
  for (const qw of rawQuoteWords) {
    const fq = foldTrAscii(qw);
    if (!foldedQuoteMap.has(fq)) foldedQuoteMap.set(fq, qw);
  }

  return tokens.map((tok, idx) => {
    // Only align non-final argument/object/subject tokens; final predicate verb is handled by stemCanonicalPredicateAscii
    if (idx === tokens.length - 1 || tok.length < 4) return tok;
    const fTok = foldTrAscii(tok);
    if (foldedQuoteMap.has(fTok)) return tok;

    // 1. Check if LLM dropped plural -lar/-ler that literally exists in quote (e.g. kurala -> kurallara)
    for (const suf of TR_CASE_SUFFIXES) {
      if (suf && !fTok.endsWith(suf)) continue;
      const stem = suf ? fTok.slice(0, -suf.length) : fTok;
      if (stem.length < 3) continue;
      for (const pl of ["lar", "ler"]) {
        const pluralForm = `${stem}${pl}${suf}`;
        if (foldedQuoteMap.has(pluralForm)) {
          const origQuoteTok = foldedQuoteMap.get(pluralForm);
          if (!hasTurkishAsciiCollisionRisk(tok, origQuoteTok)) {
            return foldAscii ? pluralForm : origQuoteTok;
          }
        }
      }
    }

    // 2. Check reverse: if LLM invented plural -lar/-ler while quote literally has the singular form
    for (const suf of TR_CASE_SUFFIXES) {
      if (suf && !fTok.endsWith(suf)) continue;
      const withoutSuf = suf ? fTok.slice(0, -suf.length) : fTok;
      for (const pl of ["lar", "ler"]) {
        if (withoutSuf.endsWith(pl) && withoutSuf.length - pl.length >= 3) {
          const singularForm = `${withoutSuf.slice(0, -pl.length)}${suf}`;
          if (foldedQuoteMap.has(singularForm)) {
            const origQuoteTok = foldedQuoteMap.get(singularForm);
            if (!hasTurkishAsciiCollisionRisk(tok, origQuoteTok)) {
              return foldAscii ? singularForm : origQuoteTok;
            }
          }
        }
      }
    }

    return tok;
  });
}

const DEONTIC_MARKER_RE = /(malı|meli|zorunda|gerekir|gereklidir|gerekmez|şarttır|yasaktır|yasak|ödevdir|mecbur|izinli|haklı|ahlaken|etik olarak|olmalı|etmeli)(?=$|[\s.,!?;:])/i;
const HABITUAL_DESCRIPTIVE_VERB_RE = /(arım|erim|ırım|irim|urum|ürüm|mam|mem|yorum|mıyorum|miyorum|müyorum|muyorum)(?:[.!?]?)$/i;

function tokenMatchesContext(tok, ctxValues) {
  for (const ctx of ctxValues) {
    if (!ctx || ctx === "genel" || ctx === "belirsiz") continue;
    const c = foldTrAscii(term(ctx)).replace(/[^a-z0-9]/g, "");
    if (c.length < 2) continue;
    if (tok === c) return true;
    // Match Turkish locative forms: ev -> evde, toplanti -> toplantida, sinav -> sinavda, ofis -> ofiste
    if (tok.startsWith(c) && /^(de|da|te|ta|nde|nda|deki|daki|teki|taki)$/.test(tok.slice(c.length))) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministic, controlled canonical atom normalization for semantic drafts.
 * - Keeps positive base proposition identity (strips trailing negation tokens when negated=true)
 * - Separates proposition identity (atom) from context identity (scope / situationalContext / temporalContext)
 * - Strips implicit pro-drop pronouns (ben/biz) ONLY when not explicitly written in quote
 * - Applies identical normalization to both literal/rule atoms and rule conditions so P -> Q and P align
 * - Never merges distinct explicit subjects, predicates, or objects.
 */
export function canonicalizeSemanticAtom(rawAtom, options = {}) {
  const cleaned = term(String(rawAtom || ""))
    .replace(/^[!¬]+/u, "")
    .replace(/[^a-zçğıöşü0-9\s_-]/g, " ")
    .replace(/[\s-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return "";

  const foldAscii = Boolean(options.foldAscii);
  let tokens = cleaned.split("_").filter(Boolean);
  if (!tokens.length) return "";

  if (foldAscii) {
    // Sprint 03.5 Pre-flight 3.1: NEVER fold tokens that have Turkish Unicode minimal-pair collision risk
    const quoteWords = options.quote
      ? term(String(options.quote)).replace(/[^a-zçğıöşü0-9\s]/gu, " ").split(/\s+/).filter(Boolean)
      : [];
    tokens = tokens.map(t => {
      const folded = foldTrAscii(t);
      if (TURKISH_ASCII_AMBIGUITY_PAIRS[folded]) {
        if (/[çğıöşü]/.test(t)) return t;
        const pair = TURKISH_ASCII_AMBIGUITY_PAIRS[folded];
        const quoteHit = pair.filter(cand => quoteWords.some(qw => qw === cand || qw.startsWith(cand)));
        if (quoteHit.length === 1) return quoteHit[0];
        return t;
      }
      return folded;
    });
  }

  // Strip trailing standalone negation token if negation is already represented separately
  if (options.negated && tokens.length > 1 && TRAILING_NEGATION_TOKENS.has(foldTrAscii(tokens[tokens.length - 1]))) {
    tokens.pop();
  }

  // Strip leading implicit pro-drop pronoun ONLY if it does not literally appear in the quote
  if (tokens.length > 1 && options.quote) {
    const firstFold = foldTrAscii(tokens[0]);
    if (firstFold === "ben" || firstFold === "biz") {
      const quoteTokens = new Set(tokenizeForAlignment(options.quote));
      if (!quoteTokens.has(firstFold)) {
        tokens.shift();
      }
    }
  }

  // Strip leading context locative token if it duplicates scope / situationalContext / temporalContext
  const ctxList = [options.scope, options.situationalContext, options.temporalContext].filter(Boolean);
  if (tokens.length > 1 && ctxList.length > 0 && tokenMatchesContext(foldTrAscii(tokens[0]), ctxList)) {
    tokens.shift();
  }

  // Align non-predicate noun/object tokens with literal surface morphology in quote (e.g. kurala -> kurallara)
  if (options.quote && tokens.length > 1) {
    tokens = alignAtomTokensWithQuote(tokens, options.quote, foldAscii);
  }

  // Normalize final predicate inflection for external providers so positive/negative and rule/fact align
  if (foldAscii && tokens.length > 0) {
    const lastIdx = tokens.length - 1;
    tokens[lastIdx] = stemCanonicalPredicateAscii(tokens[lastIdx]);
  }

  return tokens.filter(Boolean).join("_");
}

export function alignSemanticScope(rawScope, situationalContext, temporalContext) {
  const scope = term(cleanSafeString(rawScope, 90)) || "genel";
  const sit = term(cleanSafeString(situationalContext, 80)) || "genel";
  const temp = term(cleanSafeString(temporalContext, 60)) || "genel";
  if (scope !== "genel" && scope !== "belirsiz") {
    return scope;
  }
  if (scope === "belirsiz") return "belirsiz";
  if (sit !== "genel" && temp !== "genel" && sit !== temp) {
    return `${temp}_${sit}`;
  }
  if (sit !== "genel") return sit;
  if (temp !== "genel") return temp;
  return "genel";
}

function isAtomSemanticallyConsistent(atom, draft) {
  if (!atom) return true;
  const atomTokens = tokenizeForAlignment(atom);
  if (!atomTokens.length) return false;
  const refTokens = new Set([
    ...tokenizeForAlignment(draft.subject),
    ...tokenizeForAlignment(draft.predicate),
    ...tokenizeForAlignment(draft.object),
    ...tokenizeForAlignment(draft.quote),
    ...tokenizeForAlignment(draft.statement)
  ]);
  if (!refTokens.size) return false;
  // Require at least one stem overlap (>=3 char prefix) between atom and quote/subject/predicate/object
  const hasOverlap = atomTokens.some(at => {
    const aPrefix = at.slice(0, Math.min(4, at.length));
    for (const rt of refTokens) {
      const rPrefix = rt.slice(0, Math.min(4, rt.length));
      if (at === rt || (aPrefix.length >= 3 && (rt.startsWith(aPrefix) || at.startsWith(rPrefix)))) {
        return true;
      }
    }
    return false;
  });
  if (!hasOverlap) return false;

  // Verify explicit non-pronoun subject present in quote is not silently substituted or dropped.
  // Implicit Turkish pro-drop pronouns (e.g. subject="ben" inferred from "-ırım"/"-mam" when "ben" is not in quote)
  // are NOT required to appear inside the canonical atom.
  const quoteTokens = new Set(tokenizeForAlignment(draft.quote));
  const subjTokens = tokenizeForAlignment(draft.subject).filter(t => {
    if (t.length < 3) return false;
    if (IMPLICIT_PRODROP_SUBJECTS.has(t) && !quoteTokens.has(t)) return false;
    return quoteTokens.has(t) || [...quoteTokens].some(qt => qt.startsWith(t.slice(0, Math.min(4, t.length))));
  });
  if (subjTokens.length > 0 && draft.kind === "literal") {
    const subjPresent = subjTokens.some(st => {
      const sp = st.slice(0, Math.min(4, st.length));
      return atomTokens.some(at => at === st || at.startsWith(sp) || st.startsWith(at.slice(0, Math.min(4, at.length))));
    });
    if (!subjPresent) return false;
  }
  return true;
}

function coerceCandidateDraft(raw, source, providerName = "local") {
  if (!raw || typeof raw !== "object") return { error: "Geçersiz taslak nesnesi." };
  const quote = cleanSafeString(raw.quote, MAX_SOURCE);
  if (!quote) return { error: "Alıntı (quote) alanı boş." };

  const span = computeSourceSpan(source, quote);
  if (!span) {
    return { error: `Alıntı kaynak metinde birebir bulunamadı: "${quote.slice(0, 60)}"` };
  }

  let modality = MODALITIES.includes(raw.modality) ? raw.modality : "descriptive";
  let semanticCategory = SEMANTIC_CATEGORIES.includes(raw.semanticCategory)
    ? raw.semanticCategory
    : (modality === "normative" ? "normative_obligation" : (modality === "evaluative" ? "evaluative_judgment" : "descriptive_assertion"));
  const preGuards = [];
  // General modality consistency rule: 1st-person habitual behavioral statements without any deontic marker
  // (e.g., "Okulda kurallara uyarım.") describe speaker behavior rather than normative obligation.
  if (modality === "normative" && semanticCategory === "normative_obligation" &&
      !DEONTIC_MARKER_RE.test(quote) && HABITUAL_DESCRIPTIVE_VERB_RE.test(term(quote))) {
    modality = "descriptive";
    semanticCategory = "descriptive_assertion";
    preGuards.push("behavioral_descriptive_modality_alignment");
  }
  const isExternal = providerName !== "local";
  const polarity = POLARITIES.includes(raw.polarity)
    ? raw.polarity
    : (isExternal ? "uncertain" : (raw.negated ? "negative" : "affirmative"));
  let negationScope = NEGATION_SCOPES.includes(raw.negationScope)
    ? raw.negationScope
    : (isExternal ? "ambiguous" : (raw.negated ? "predicate" : "none"));
  let quantifier = normalizeQuantifier(raw.quantifier, quote);
  // General quantifier stability guard (Sprint 03.1):
  // Predicate adjectives like 'evrensel', 'mutlak', 'genel' are NOT formal quantifiers.
  // If no genuine Turkish quantifier token appears in the quote, clear false quantifier/ambiguity labels.
  if (quantifier !== "no_quantifier" && quantifier !== "unspecified" && !GENUINE_TR_QUANTIFIER_RE.test(quote)) {
    quantifier = "unspecified";
    preGuards.push("non_quantifier_predicate_guard");
    if (negationScope === "quantifier" || (negationScope === "ambiguous" && (raw.negated || polarity === "negative" || PREDICATE_NEGATION_MARKER_RE.test(quote)))) {
      negationScope = "predicate";
      preGuards.push("predicate_negation_scope_alignment");
    }
  }
  // Fail-safe security rule: missing/invalid speaker on external LLM output NEVER defaults to "user"
  const speaker = SPEAKERS.includes(raw.speaker)
    ? raw.speaker
    : (isExternal || raw.speaker !== undefined ? "unspecified" : "user");
  const attribution = cleanSafeString(raw.attribution, 90);
  // Fail-safe security rule: missing/invalid epistemicStatus on external LLM output NEVER defaults to "certain"
  const epistemicStatus = EPISTEMIC_STATUSES.includes(raw.epistemicStatus)
    ? raw.epistemicStatus
    : (isExternal || raw.epistemicStatus !== undefined ? "uncertain" : "certain");
  // Fail-safe security rule: missing/invalid speechAct on external LLM output NEVER defaults to "assertion"
  const speechAct = SPEECH_ACTS.includes(raw.speechAct)
    ? raw.speechAct
    : (isExternal || raw.speechAct !== undefined ? "concern" : "assertion");

  const conditions = Array.isArray(raw.conditions)
    ? raw.conditions.map(c => cleanSafeString(c, 90)).filter(Boolean).slice(0, 4)
    : [];
  const exceptions = Array.isArray(raw.exceptions)
    ? raw.exceptions.map(e => cleanSafeString(e, 90)).filter(Boolean).slice(0, 4)
    : [];
  const reasons = Array.isArray(raw.reasons)
    ? raw.reasons.map(r => cleanSafeString(r, 90)).filter(Boolean).slice(0, 4)
    : [];
  const values = Array.isArray(raw.values)
    ? raw.values.map(v => cleanSafeString(v, 90)).filter(Boolean).slice(0, 4)
    : [];
  const args = Array.isArray(raw.arguments)
    ? raw.arguments.map(a => cleanSafeString(a, 90)).filter(Boolean).slice(0, 4)
    : [];

  const temporalContext = cleanSafeString(raw.temporalContext, 60) || "genel";
  const situationalContext = cleanSafeString(raw.situationalContext, 80) || "genel";
  const scope = alignSemanticScope(raw.scope, situationalContext, temporalContext);
  const triggeredGuards = [...preGuards];

  let kind = KINDS.includes(raw.kind) ? raw.kind : "unformalized";
  const isNegated = kind !== "unformalized" && (Boolean(raw.negated) || polarity === "negative");
  const atomOpts = {
    scope,
    situationalContext,
    temporalContext,
    quote,
    negated: isNegated,
    foldAscii: isExternal
  };
  let atom = kind === "unformalized" ? "" : canonicalizeSemanticAtom(cleanSafeString(raw.atom, 180), atomOpts);
  const normConditions = conditions
    .map(c => canonicalizeSemanticAtom(c, { ...atomOpts, negated: false }))
    .filter(Boolean);
  const normExceptions = exceptions
    .map(e => canonicalizeSemanticAtom(e, { ...atomOpts, negated: false }))
    .filter(Boolean);

  if (kind === "rule" && !normConditions.length) {
    triggeredGuards.push("rule_without_conditions_guard");
    kind = "unformalized";
    atom = "";
  }
  if (kind === "literal" && normConditions.length) {
    kind = "rule";
  }
  if (kind !== "unformalized" && !atom) {
    triggeredGuards.push("empty_atom_guard");
    kind = "unformalized";
  }

  const candidate = {
    quote,
    statement: cleanSafeString(raw.statement, MAX_SOURCE) || quote,
    subject: cleanSafeString(raw.subject, 90),
    predicate: cleanSafeString(raw.predicate, 90),
    object: cleanSafeString(raw.object, 90),
    arguments: args,
    concept: cleanSafeString(raw.concept, 90),
    modality,
    semanticCategory,
    polarity,
    negationScope,
    quantifier,
    temporalContext,
    situationalContext,
    scope,
    speaker,
    attribution,
    epistemicStatus,
    speechAct,
    kind,
    atom,
    negated: kind !== "unformalized" && Boolean(raw.negated),
    conditions: kind === "rule" ? normConditions : [],
    exceptions: normExceptions,
    reasons,
    values,
    formalizationReason: cleanSafeString(raw.formalizationReason, 220),
    relationCandidates: Array.isArray(raw.relationCandidates) ? raw.relationCandidates.slice(0, 4) : [],
    triggeredGuards
  };

  // Valid quote alone is not proof of semantic correctness: verify canonical atom aligns with subject/predicate/object/quote
  if (candidate.kind !== "unformalized" && !isAtomSemanticallyConsistent(candidate.atom, candidate)) {
    candidate.triggeredGuards.push("atom_semantic_consistency_guard");
    candidate.kind = "unformalized";
    candidate.atom = "";
    candidate.negated = false;
    candidate.conditions = [];
    candidate.formalizationStatus = "unformalized_ambiguous";
    candidate.formalizationReason = "Kanonik atom özne/yüklem/kaynak metinle tutarlı olmadığı için güvenli biçimde unformalized tutuldu.";
  }

  try {
    const validated = validateDraft(candidate, source);
    const fuzzyCandidate = analyzeTurkishGradedExpression(validated.quote, {
      context: validated.situationalContext && validated.situationalContext !== "genel" ? validated.situationalContext : undefined,
      scope: validated.scope && validated.scope !== "genel" ? validated.scope : undefined
    });
    if (fuzzyCandidate && fuzzyCandidate.isFuzzyCandidate) {
      validated.fuzzyCandidate = {
        ...fuzzyCandidate,
        sourceText: validated.quote
      };
      validated.kind = "unformalized";
      validated.atom = "";
      validated.negated = false;
      validated.conditions = [];
      validated.formalizationStatus = "unformalized_ambiguous";
      validated.formalizationReason = "Dereceli kavramsal ifade koşulsuz kesin önermeye indirgenmedi; önce sade netleştirme ve isteğe bağlı bulanık modelleme adayı olarak taşındı.";
      validated.triggeredGuards = Array.isArray(validated.triggeredGuards)
        ? [...new Set([...validated.triggeredGuards, "fuzzy_graded_crisp_reduction_guard"])]
        : ["fuzzy_graded_crisp_reduction_guard"];
      validated.confirmFormalAst = false;
    } else {
      const formalAstCandidate = buildFormalAstCandidate(validated, source);
      if (formalAstCandidate) {
        validated.formalAstCandidate = formalAstCandidate;
      }
    }
    return { draft: validated };
  } catch (err) {
    return { error: err?.message || "Şema doğrulaması başarısız." };
  }
}

/**
 * Validates, grounds, deduplicates, and enforces formalization boundaries
 * on raw semantic extraction output from either Gemini or LocalSemanticProvider.
 */
export function validateAndGroundSemanticOutput(rawOutput, sourceText, providerName = "local") {
  const normSource = normalizeWhitespace(sourceText).slice(0, MAX_SOURCE);
  const rawList = Array.isArray(rawOutput?.drafts)
    ? rawOutput.drafts.slice(0, MAX_DRAFTS)
    : (Array.isArray(rawOutput) ? rawOutput.slice(0, MAX_DRAFTS) : []);

  const drafts = [];
  const rejectionReasons = [];
  const seenQuotes = new Set();

  for (const item of rawList) {
    const res = coerceCandidateDraft(item, normSource, providerName);
    if (res.error) {
      rejectionReasons.push(res.error);
      continue;
    }
    const dedupKey = `${term(res.draft.quote)}::${res.draft.speaker}::${res.draft.semanticCategory}`;
    if (seenQuotes.has(dedupKey)) continue;
    seenQuotes.add(dedupKey);
    drafts.push({
      ...res.draft,
      origin: providerName,
      status: "draft",
      draftIndex: drafts.length
    });
  }

  return {
    provider: providerName,
    drafts,
    rejectedCount: rejectionReasons.length,
    rejectionReasons,
    summary: summarizeSemanticDraftsTr(drafts)
  };
}
