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
  validateDraft
} from "../core/model.js";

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

function coerceCandidateDraft(raw, source) {
  if (!raw || typeof raw !== "object") return { error: "Geçersiz taslak nesnesi." };
  const quote = cleanSafeString(raw.quote, MAX_SOURCE);
  if (!quote) return { error: "Alıntı (quote) alanı boş." };

  const span = computeSourceSpan(source, quote);
  if (!span) {
    return { error: `Alıntı kaynak metinde birebir bulunamadı: "${quote.slice(0, 60)}"` };
  }

  const modality = MODALITIES.includes(raw.modality) ? raw.modality : "descriptive";
  const semanticCategory = SEMANTIC_CATEGORIES.includes(raw.semanticCategory)
    ? raw.semanticCategory
    : (modality === "normative" ? "normative_obligation" : (modality === "evaluative" ? "evaluative_judgment" : "descriptive_assertion"));
  const polarity = POLARITIES.includes(raw.polarity) ? raw.polarity : (raw.negated ? "negative" : "affirmative");
  const negationScope = NEGATION_SCOPES.includes(raw.negationScope) ? raw.negationScope : (raw.negated ? "predicate" : "none");
  const quantifier = QUANTIFIERS.includes(raw.quantifier) ? raw.quantifier : "unspecified";
  const speaker = SPEAKERS.includes(raw.speaker) ? raw.speaker : "user";
  const attribution = cleanSafeString(raw.attribution, 90);
  const epistemicStatus = EPISTEMIC_STATUSES.includes(raw.epistemicStatus) ? raw.epistemicStatus : "certain";
  const speechAct = SPEECH_ACTS.includes(raw.speechAct) ? raw.speechAct : "assertion";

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

  let kind = KINDS.includes(raw.kind) ? raw.kind : "unformalized";
  let atom = kind === "unformalized" ? "" : cleanSafeString(raw.atom, 180).replace(/^[!¬]+/u, "");
  if (kind === "rule" && !conditions.length) {
    kind = "unformalized";
    atom = "";
  }
  if (kind === "literal" && conditions.length) {
    kind = "rule";
  }
  if (kind !== "unformalized" && !atom) {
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
    temporalContext: cleanSafeString(raw.temporalContext, 60) || "genel",
    situationalContext: cleanSafeString(raw.situationalContext, 80) || "genel",
    scope: cleanSafeString(raw.scope, 90) || "genel",
    speaker,
    attribution,
    epistemicStatus,
    speechAct,
    kind,
    atom,
    negated: kind !== "unformalized" && Boolean(raw.negated),
    conditions: kind === "rule" ? conditions : [],
    exceptions,
    reasons,
    values,
    formalizationReason: cleanSafeString(raw.formalizationReason, 220),
    relationCandidates: Array.isArray(raw.relationCandidates) ? raw.relationCandidates.slice(0, 4) : []
  };

  try {
    const validated = validateDraft(candidate, source);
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
    const res = coerceCandidateDraft(item, normSource);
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
