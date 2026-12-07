/**
 * Socratest Sprint 05.5 — Portrait Evidence & Safety Validator (§7, §9, §10, §15, §24, §34)
 *
 * Validates both deterministic and hybrid-realized Philosophical Portraits against:
 * 1. Evidence grounding (every confirmed claim links to an active, non-stale statement/proposition ID).
 * 2. Attribution safety (third-party / unresolved / hypothetical statements never appear as confirmed user beliefs).
 * 3. Quotation fidelity (no paraphrased text disguised as a direct user quote).
 * 4. Anti-diagnostic & non-scoring guard (blocks intelligence/morality scores, absolute personality labels, probability claims).
 * 5. XSS / HTML safety check for untrusted text fields.
 */
import { validatePortraitEvidenceGrounding } from "../contracts/philosophical-portrait-contract.js";

const BANNED_DIAGNOSTIC_PATTERNS = [
  { code: "absolute_personality_claim", re: /\b(?:sen\s+her\s+zaman|gerçek\s+kişiliğin|sen\s+kesinlikle\s+bir|kişilik\s+tipin\s+kesin)\b/i },
  { code: "intelligence_or_morality_score", re: /\b(?:zek[aâ]n\s+yüksek|ahlaken\s+gelişmiş\s+birisin|diğer\s+insanlardan\s+daha\s+mantıklısın|felsefi\s+olgunluk\s+puanın|zeka\s+puanın|ahlak\s+puanın)\b/i },
  { code: "probability_philosopher_claim", re: /%\s*\d{1,3}\s+oranında\s+[A-ZÇĞİÖŞÜa-zçğıöşü]+['’]?(?:sın|sin|sun|sün)/i },
  { code: "historical_socrates_quote_fabrication", re: /\bSokrates\s+tarihte\s+şöyle\s+demiştir\b/i }
];

const UNSAFE_HTML_RE = /<\s*(?:script|iframe|object|embed|svg|img[^>]+onerror|style)[^>]*>|javascript\s*:/i;

function normalizeQuoteForCheck(s) {
  return String(s || "").replace(/\s+/g, " ").trim();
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
    const verbatimSet = new Set(
      (verifiedEvidence.verbatimQuotes || []).map(normalizeQuoteForCheck)
    );

    for (const pos of portrait.confirmedPositions || []) {
      const ids = pos.supportingStatementIds || pos.evidenceIds || [];
      if (pos.epistemicCategory === "user_confirmed_position") {
        if (ids.length === 0) {
          errors.push(`missing_evidence_id:${pos.claimId}`);
        }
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
        }
      }
      if (pos.supportingQuote) {
        const q = normalizeQuoteForCheck(pos.supportingQuote);
        if (verbatimSet.size > 0 && !verbatimSet.has(q)) {
          errors.push(`fabricated_or_paraphrased_quote:${pos.claimId}`);
        }
      }
    }

    // Check philosopher affinities do not claim calibrated probabilities and stay bounded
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
