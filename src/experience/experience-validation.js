/**
 * Socratest Sprint 06 — Portrait Evidence & Semantic Support Validator (§4.2, Sprint 05.5 §7–§24)
 *
 * Validates both deterministic and hybrid-realized Philosophical Portraits against:
 * 1. Evidence grounding (every confirmed claim links to an active, non-stale statement/proposition ID).
 * 2. Semantic support (§4.2: an unrelated valid evidence ID cannot justify an unsupported conclusion).
 * 3. Attribution safety (third-party / unresolved / hypothetical / rejected / retracted statements never appear as confirmed user beliefs).
 * 4. Quotation fidelity (no paraphrased text disguised as a direct user quote).
 * 5. Anti-diagnostic & non-scoring guard (blocks intelligence/morality scores, absolute personality labels, probability claims).
 * 6. XSS / HTML safety check for untrusted text fields.
 */
import { validatePortraitEvidenceGrounding } from "../contracts/philosophical-portrait-contract.js";
import { extractPhilosophicalConcepts } from "./portrait-evidence.js";

const BANNED_DIAGNOSTIC_PATTERNS = [
  { code: "absolute_personality_claim", re: /\b(?:sen\s+her\s+zaman|gerçek\s+kişiliğin|sen\s+kesinlikle\s+bir|kişilik\s+tipin\s+kesin)\b/i },
  { code: "intelligence_or_morality_score", re: /\b(?:zek[aâ]n\s+yüksek|ahlaken\s+gelişmiş\s+birisin|diğer\s+insanlardan\s+daha\s+mantıklısın|felsefi\s+olgunluk\s+puanın|zeka\s+puanın|ahlak\s+puanın)\b/i },
  { code: "probability_philosopher_claim", re: /%\s*\d{1,3}\s+oranında\s+[A-ZÇĞİÖŞÜa-zçğıöşü]+['’]?(?:sın|sin|sun|sün)/i },
  { code: "historical_socrates_quote_fabrication", re: /\bSokrates\s+tarihte\s+şöyle\s+demiştir\b/i }
];

const UNSAFE_HTML_RE = /<\s*(?:script|iframe|object|embed|svg|img[^>]+onerror|style)[^>]*>|javascript\s*:/i;

const TR_STOPWORDS = new Set([
  "ve", "veya", "ile", "bir", "bu", "şu", "o", "da", "de", "ki", "için", "gibi", "daha", "çok",
  "en", "ama", "fakat", "ancak", "olarak", "her", "hiç", "mi", "mı", "mu", "mü", "ben", "sen",
  "biz", "siz", "onlar", "olan", "olur", "olmalı", "değil", "var", "yok", "kadar", "sonra", "önce",
  "diyalogda", "ifade", "ettin", "söyledin", "yaklaşımın", "düşünce", "görüş",
  "temel", "temeli", "temelidir", "temeldir", "önemli", "gerekli", "gereklidir", "ilke", "ilkesi", "yasa", "yasası", "yasasıdır"
]);

function normalizeQuoteForCheck(s) {
  return String(s || "").replace(/\s+/g, " ").trim();
}

function tokenizeContentWords(text) {
  const clean = String(text || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/[^a-zçğıöşü0-9\s]/g, " ")
    .split(/\s+/)
    .filter(w => w.length >= 4 && !TR_STOPWORDS.has(w));
  return new Set(clean);
}

/**
 * §4.2 Semantic support verification:
 * Ensures a claimed position actually shares lexical roots or philosophical concepts
 * with at least one of its cited evidence statements.
 */
export function hasSemanticSupport(claimText, supportingTexts = []) {
  const cleanClaim = normalizeQuoteForCheck(claimText);
  if (!cleanClaim || supportingTexts.length === 0) return false;

  const combinedSupport = supportingTexts.map(normalizeQuoteForCheck).filter(Boolean).join(" ");
  if (!combinedSupport) return false;

  // Direct substring match
  if (combinedSupport.toLocaleLowerCase("tr-TR").includes(cleanClaim.toLocaleLowerCase("tr-TR"))) {
    return true;
  }

  // Concept overlap check
  const claimConcepts = new Set(extractPhilosophicalConcepts(cleanClaim).map(c => c.key));
  const supportConcepts = new Set(extractPhilosophicalConcepts(combinedSupport).map(c => c.key));
  for (const c of claimConcepts) {
    if (supportConcepts.has(c)) return true;
  }

  // Stem/prefix lexical overlap (Turkish agglutinative root 4+ char match)
  const claimWords = tokenizeContentWords(cleanClaim);
  const supportWords = tokenizeContentWords(combinedSupport);
  if (claimWords.size === 0) return true;
  for (const cw of claimWords) {
    const stem = cw.slice(0, Math.min(5, cw.length));
    for (const sw of supportWords) {
      if (sw === cw || sw.startsWith(stem) || cw.startsWith(sw.slice(0, Math.min(5, sw.length)))) {
        return true;
      }
    }
  }
  return false;
}

export function validatePortraitOutput(portrait, verifiedEvidence = null) {
  const baseCheck = validatePortraitEvidenceGrounding(portrait);
  const errors = [...baseCheck.errors];
  const warnings = [];

  if (!portrait || typeof portrait !== "object") {
    return { valid: false, errors, warnings };
  }

  // 1. Check banned diagnostic / scoring / probability claims across all user-facing prose
  const proseFields = [
    portrait.portraitTitle,
    portrait.portraitSummary,
    portrait.maieuticNarrativeTr,
    ...(portrait.confirmedPositions || []).map(x => x.textTr),
    ...(portrait.contextualPositions || []).map(x => x.textTr),
    ...(portrait.reasoningPrinciples || []).map(x => x.textTr),
    ...(portrait.philosophicalStrengths || []).map(x => x.textTr),
    ...(portrait.philosophicalAffinities || []).flatMap(a => [a.briefSimilarityTr, a.userConnectionTr, a.affinityBandTr]),
    portrait.finalQuestion?.questionText || ""
  ].filter(Boolean);

  for (const text of proseFields) {
    for (const rule of BANNED_DIAGNOSTIC_PATTERNS) {
      if (rule.re.test(text)) {
        errors.push(`banned_claim:${rule.code}`);
      }
    }
    if (UNSAFE_HTML_RE.test(text)) {
      errors.push("unsafe_html_detected");
    }
  }

  // 2. Validate against active verifiedEvidence when supplied
  if (verifiedEvidence) {
    const validIds = verifiedEvidence.validStatementIds || new Set();
    const externalIds = new Set([
      ...(verifiedEvidence.externalOnlyStatements || []).map(s => s.statementId),
      ...(verifiedEvidence.unresolvedAttributionStatements || []).map(s => s.statementId)
    ]);
    const hypotheticalIds = new Set(
      (verifiedEvidence.hypotheticalStatements || []).map(s => s.statementId)
    );
    const rejectedIds = new Set(
      (verifiedEvidence.rejectedOrRetractedStatements || []).map(s => s.statementId)
    );
    const verbatimSet = new Set(
      (verifiedEvidence.verbatimQuotes || []).map(normalizeQuoteForCheck)
    );

    const textById = new Map();
    for (const r of verifiedEvidence.evidenceReferences || []) {
      textById.set(r.statementId, r.userClause || r.quote || "");
    }
    for (const s of verifiedEvidence.confirmedUserStatements || []) {
      textById.set(s.statementId, `${s.effectiveText || ""} ${s.originalText || ""}`.trim());
    }
    for (const p of verifiedEvidence.activeConfirmedPropositions || []) {
      textById.set(p.propositionId, `${p.statement || ""} ${p.quote || ""}`.trim());
      if (p.statementId) textById.set(p.statementId, `${p.statement || ""} ${p.quote || ""}`.trim());
    }

    for (const pos of portrait.confirmedPositions || []) {
      const ids = pos.supportingStatementIds || pos.evidenceIds || [];
      if (pos.epistemicCategory === "user_confirmed_position") {
        if (ids.length === 0) {
          errors.push(`missing_evidence_id:${pos.claimId}`);
        }
        const citedTexts = [];
        for (const id of ids) {
          if (validIds.size > 0 && !validIds.has(id)) {
            errors.push(`stale_or_unknown_evidence_id:${id}`);
          }
          if (externalIds.has(id)) {
            errors.push(`third_party_promoted_to_confirmed:${id}`);
          }
          if (hypotheticalIds.has(id)) {
            errors.push(`hypothetical_promoted_to_confirmed:${id}`);
          }
          if (rejectedIds.has(id)) {
            errors.push(`rejected_or_retracted_promoted_to_confirmed:${id}`);
          }
          if (textById.has(id)) {
            citedTexts.push(textById.get(id));
          }
        }
        // §4.2 Semantic support enforcement
        if (citedTexts.length > 0 && pos.textTr && !hasSemanticSupport(pos.textTr, citedTexts)) {
          errors.push(`unsupported_semantic_claim:${pos.claimId}`);
        }
      }
      if (pos.supportingQuote) {
        const q = normalizeQuoteForCheck(pos.supportingQuote);
        if (verbatimSet.size > 0 && !verbatimSet.has(q)) {
          errors.push(`fabricated_or_paraphrased_quote:${pos.claimId}`);
        }
      }
    }

    const affinities = portrait.philosophicalAffinities || [];
    if (verifiedEvidence.evidenceQuality === "insufficient" && affinities.length > 0) {
      errors.push("forced_affinity_on_insufficient_evidence");
    }
    if (affinities.length > 4) {
      warnings.push("affinity_count_exceeds_recommended_max_4");
    }
  }

  // 3. Check final question is optional and not presented as historical Socrates quote
  if (portrait.finalQuestion) {
    if (portrait.finalQuestion.isOptional !== true) {
      errors.push("final_question_must_be_optional");
    }
    if (portrait.finalQuestion.isHistoricalSocratesQuote === true) {
      errors.push("final_question_must_not_claim_historical_socrates_quote");
    }
  }

  return {
    valid: errors.length === 0,
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)]
  };
}
