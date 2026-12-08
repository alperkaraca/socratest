/**
 * Socratest Sprint 07 (v7.0.0) — Conservative Deterministic Citation & Attribution Engine (§23 + Pre-Merge Review §4)
 *
 * Guarantees:
 *  - Every citation maps 1-to-1 to a verified record in SOURCE_REGISTRY and PHILOSOPHICAL_KNOWLEDGE_UNITS.
 *  - Rejects missing claim text, missing context/source/unit/passage IDs, mismatched unitId/passageId,
 *    fabricated URLs, misattributed authors, and citation laundering.
 *  - Distinguishes `lexicalOverlap` from `semanticEntailmentVerified` (honestly marking deterministic
 *    structured-claim identity vs inconclusive free-text paraphrases).
 *  - Conservative evidence admission: negated claims, reversed philosophical positions, changed quantifiers,
 *    changed modality, misleading paraphrases, and same-vocabulary opposite-meaning claims are REJECTED.
 *  - Unknown or inconclusive semantic support NEVER produces `verified: true`.
 */

import { tokenizeTurkish, stemTurkishToken, normalizeTurkishText } from "./knowledge-model.js";
import { SOURCE_BY_ID } from "./source-registry.js";
import { KNOWLEDGE_UNIT_BY_ID, KNOWLEDGE_UNIT_BY_PASSAGE_ID } from "./philosophical-corpus.js";

export const CITATION_ENGINE_VERSION = "7.0.0";

const STOPWORDS_TR = new Set([
  "ve", "veya", "ile", "bir", "bu", "şu", "o", "için", "gibi", "daha", "çok",
  "en", "da", "de", "ki", "mi", "mı", "mu", "mü", "olarak", "ancak", "fakat",
  "ama", "ise", "olan", "olur", "oldu", "göre", "kadar", "sonra", "kendi", "üzerine"
]);

const NEGATION_MARKERS = [
  /\bdeğil(?:dir|dirler|di|se)?\b/i,
  /\byok(?:tur)?\b/i,
  /\basla\b/i,
  /\bhiç(?:bir)?\b/i,
  /\bredded\w*/i,
  /\bimk[aâ]nsız\w*/i,
  /\byanlış(?:tır)?\b/i,
  /\bkabul\s+etme\w*/i,
  /\bengelleme\w*/i,
  /\bgerektirme\w*/i,
  /\bdayanma\w*/i,
  /\bolamaz\b/i,
  /\bverilemez\b/i,
  /\bsöylenemez\b/i,
  /\bölçülemez\b/i,
  /\bkaçınılamaz\b/i,
  /\bsavunmaz\b/i,
  /\binanmaz\b/i,
  /\bkaldırmaz\b/i,
  /\bmeşru\s+değil/i,
  /\bgeçersiz/i,
  /\banlamsız/i,
  /\bink[aâ]r\b/i,
  /\bkarşı\s+çık/i
];

const UNIVERSAL_QUANTIFIERS = /\b(her|tüm|bütün|daima|mutlaka|her\s+koşulda|istisnasız|kesinlikle|yalnızca|sadece|tek\s+başına)\b/i;
const EXISTENTIAL_QUANTIFIERS = /\b(bazı|kimi|bazen|kısmen|ara\s+sıra|bir\s+kısım|belirli\s+durumlarda|istisna)\b/i;

const NECESSITY_MODALITY = /\b(zorunlu(?:dur|luk)?|mutlak(?:tır|a)?|kesin(?:dir|likle)?|şart(?:tır)?|koşulsuz|kaçınılmaz)\b/i;
const POSSIBILITY_MODALITY = /\b(mümkün(?:dür)?|olabilir|olas[ıi](?:dır|lık)?|göreli(?:dir)?|koşullu|ihtimal|belki|keyfi)\b/i;

// Paired directional/philosophical opposition concepts for detecting reversed positions
const DIRECTIONAL_OPPOSITION_PAIRS = Object.freeze([
  { a: /\b(ödev|niyet|koşulsuz\s+buyruk|deontoloj\w*|insan\s+onuru)\b/i, b: /\b(yalnızca\s+sonuç|sonuçlar\s+belirler|toplam\s+fayda|fayda\s+hesab\w*|çoğunluğun\s+mutluluğu|araçsallaştır\w*)\b/i },
  { a: /\b(akıl\s+duyulardan\s+üstün|saf\s+akıl|rasyonaliz\w*|doğuştan)\b/i, b: /\b(deneyimden\s+gelir|duyusal\s+deneyim|ampiriz\w*|gözlem\s+olmadan)\b/i },
  { a: /\b(özgür\s+irade\s+var|radikal\s+özgürlük|özgürlüğe\s+mahk[uû]m|varoluş\s+özden\s+önce)\b/i, b: /\b(özgür\s+irade\s+yanılsama|her\s+şey\s+belirlenmiştir|katı\s+belirlenimcilik|öz\s+varoluştan\s+önce)\b/i },
  { a: /\b(kör\s+itaat\s+yanlış|bireysel\s+yargı\s+sorumluluğu|otorite\s+sorgulanmalı)\b/i, b: /\b(kör\s+itaat\s+doğru|emir\s+altında\s+sorumluluk\s+yok|sorgusuz\s+itaat)\b/i },
  { a: /\b(zarar\s+ilkesi|başkasına\s+zarar\s+vermediği\s+sürece|müdahale\s+etmemeli)\b/i, b: /\b(devlet\s+her\s+alana\s+müdahale|zarar\s+vermese\s+de\s+yasak)\b/i },
  { a: /\b(evrensel\s+ahlak|nesnel\s+hakikat|mutlak\s+değer)\b/i, b: /\b(mutlak\s+hakikat\s+yok|yalnızca\s+yorum|ahlaki\s+görecelik|perspektivizm)\b/i }
]);

function contentStems(text = "") {
  const toks = tokenizeTurkish(text)
    .filter(t => t.length >= 3 && !STOPWORDS_TR.has(t))
    .map(t => stemTurkishToken(t));
  return new Set(toks);
}

function countNegations(text = "") {
  let count = 0;
  for (const re of NEGATION_MARKERS) {
    if (re.test(text)) count++;
  }
  return count;
}

function extractQuantifierProfile(text = "") {
  return {
    universal: UNIVERSAL_QUANTIFIERS.test(text),
    existential: EXISTENTIAL_QUANTIFIERS.test(text)
  };
}

function extractModalityProfile(text = "") {
  return {
    necessity: NECESSITY_MODALITY.test(text),
    possibility: POSSIBILITY_MODALITY.test(text)
  };
}

function hasDirectionalReversal(claimText, unitText) {
  const cLow = claimText.toLocaleLowerCase("tr-TR");
  const uLow = unitText.toLocaleLowerCase("tr-TR");
  for (const pair of DIRECTIONAL_OPPOSITION_PAIRS) {
    const cA = pair.a.test(cLow);
    const cB = pair.b.test(cLow);
    const uA = pair.a.test(uLow);
    const uB = pair.b.test(uLow);
    if ((cA && !cB && uB && !uA) || (cB && !cA && uA && !uB)) {
      return true;
    }
  }
  // Detect reversed priority / dominance ("X yerine Y" or "Y, X'ten üstündür" flipped)
  const priorityRe = /([a-zçğıöşü]+)\s+(?:değil|yerine)\s+([a-zçğıöşü]+)/i;
  const cm = cLow.match(priorityRe);
  const um = uLow.match(priorityRe);
  if (cm && um) {
    const c1 = stemTurkishToken(cm[1]);
    const c2 = stemTurkishToken(cm[2]);
    const u1 = stemTurkishToken(um[1]);
    const u2 = stemTurkishToken(um[2]);
    if (c1 === u2 && c2 === u1 && c1 !== c2) return true;
  }
  return false;
}

function detectSemanticContradiction(claimText, unit) {
  const reasons = [];
  const unitRef = `${unit.statement}`;

  // 1. Negation polarity mismatch
  const cNeg = countNegations(claimText);
  const uNeg = countNegations(unitRef);
  if ((cNeg > 0) !== (uNeg > 0)) {
    reasons.push("polarity_or_negation_mismatch");
  }

  // 2. Quantifier flip (universal <-> existential)
  const cQ = extractQuantifierProfile(claimText);
  const uQ = extractQuantifierProfile(unitRef);
  if ((cQ.universal && !cQ.existential && uQ.existential && !uQ.universal) ||
      (cQ.existential && !cQ.universal && uQ.universal && !uQ.existential)) {
    reasons.push("quantifier_shift_mismatch");
  }

  // 3. Modality flip (necessity <-> possibility)
  const cM = extractModalityProfile(claimText);
  const uM = extractModalityProfile(unitRef);
  if ((cM.necessity && !cM.possibility && uM.possibility && !uM.necessity) ||
      (cM.possibility && !cM.necessity && uM.necessity && !uM.possibility)) {
    reasons.push("modality_shift_mismatch");
  }

  // 4. Reversed philosophical position / priority
  if (hasDirectionalReversal(claimText, `${unit.statement} ${unit.passageText}`)) {
    reasons.push("reversed_philosophical_position");
  }

  return reasons;
}

/**
 * Restricted deterministic realization of a verified structured corpus claim.
 * Preferred whenever reliable independent semantic NLI verification is unavailable.
 */
export function realizeVerifiedClaim(unit) {
  if (!unit || !unit.unitId || !unit.statement) return null;
  const src = SOURCE_BY_ID[unit.sourceId];
  if (!src) return null;
  return {
    unitId: unit.unitId,
    claimId: unit.claimId,
    passageId: unit.passageId,
    sourceId: src.sourceId,
    realizedTextTr: unit.statement,
    realizationMode: "restricted_deterministic_structured_claim",
    evidenceLayer: unit.evidenceLayer || (src.sourceType === "primary_philosophical_work" ? "primary_work_analytical_summary" : "secondary_encyclopedia_analytical_summary")
  };
}

/**
 * §23 + Pre-Merge Review §4: Conservative citation support verification.
 *
 * - Rejects missing claimText, missing sourceId/unitId/passageId, mismatched unitId vs passageId,
 *   misattributed authors, fabricated URLs, negated/reversed/quantifier-shifted/modality-shifted claims,
 *   and unverified free-text paraphrases.
 * - Unknown or inconclusive semantic support NEVER returns `verified: true`.
 */
export function verifyCitationSupport({
  claimText,
  sourceId,
  passageId,
  unitId,
  claimedAuthor,
  claimedUrl,
  requireExactStructuredMatch = false
} = {}) {
  const errors = [];

  if (!claimText || typeof claimText !== "string" || !claimText.trim()) {
    errors.push("missing_claim_text");
  }
  if (!sourceId || typeof sourceId !== "string") {
    errors.push("missing_sourceId");
  }
  if (!unitId && !passageId) {
    errors.push("missing_unitId_and_passageId");
  }

  const src = sourceId ? SOURCE_BY_ID[sourceId] : null;
  if (sourceId && !src) {
    errors.push(`fabricated_or_unknown_sourceId:${sourceId}`);
  }

  const unitById = unitId ? KNOWLEDGE_UNIT_BY_ID[unitId] : null;
  const unitByPassage = passageId ? KNOWLEDGE_UNIT_BY_PASSAGE_ID[passageId] : null;

  if (unitId && !unitById) {
    errors.push(`fabricated_or_unknown_unitId:${unitId}`);
  }
  if (passageId && !unitByPassage) {
    errors.push(`fabricated_or_unknown_passageId:${passageId}`);
  }
  if (unitById && unitByPassage && unitById.unitId !== unitByPassage.unitId) {
    errors.push(`mismatched_unitId_and_passageId:${unitById.unitId}!=${unitByPassage.unitId}`);
  }

  const unit = unitById || unitByPassage || null;

  if (src && unit && unit.sourceId !== src.sourceId) {
    errors.push(`source_passage_mismatch:${unit.sourceId}!=${src.sourceId}`);
  }

  if (src && claimedUrl && claimedUrl.trim() !== src.canonicalUrl) {
    errors.push(`fabricated_or_mismatched_url:${claimedUrl}`);
  }

  if (unit && claimedAuthor !== undefined && claimedAuthor !== null) {
    const normClaimed = String(claimedAuthor).toLocaleLowerCase("tr-TR").trim();
    const normActual = String(unit.attributedAuthor || "").toLocaleLowerCase("tr-TR").trim();
    const normSrcAuthor = String(src?.author || "").toLocaleLowerCase("tr-TR").trim();
    if (!normClaimed) {
      errors.push("empty_claimed_author");
    } else if (
      normActual &&
      !normActual.includes(normClaimed) &&
      !normClaimed.includes(normActual) &&
      !(normSrcAuthor && (normSrcAuthor.includes(normClaimed) || normClaimed.includes(normSrcAuthor)))
    ) {
      errors.push(`misattributed_author:${claimedAuthor}!=${unit.attributedAuthor}`);
    }
  }

  let lexicalOverlap = 0;
  let supportStatus = "rejected";
  let supportType = "none";
  const semanticEntailmentVerified = false; // Honest disclosure: deterministic engine has no neural NLI entailment prover

  if (unit && claimText && claimText.trim()) {
    const normClaim = normalizeTurkishText(claimText);
    const normStatement = normalizeTurkishText(unit.statement);
    const normPassage = normalizeTurkishText(unit.passageText);

    const claimStems = contentStems(claimText);
    const supportStems = contentStems(`${unit.statement} ${unit.passageText}`);
    if (claimStems.size > 0) {
      let overlapCount = 0;
      for (const s of claimStems) {
        if (supportStems.has(s)) overlapCount++;
      }
      lexicalOverlap = Number((overlapCount / claimStems.size).toFixed(4));
    }

    const isExactStructuredMatch = normClaim === normStatement || normClaim === normPassage;

    if (isExactStructuredMatch) {
      supportType = "structured_corpus_claim_exact";
      supportStatus = errors.length === 0 ? "admitted_structured_claim" : "rejected";
    } else {
      // Check for semantic contradictions first (negation, quantifier, modality, reversed position)
      const contradictions = detectSemanticContradiction(claimText, unit);
      if (contradictions.length > 0) {
        for (const c of contradictions) {
          errors.push(`semantic_contradiction:${c}`);
        }
        supportType = "contradicted_free_text";
        supportStatus = "contradicted";
      } else if (lexicalOverlap < 0.45) {
        errors.push(`citation_laundering_low_lexical_support:${lexicalOverlap}`);
        supportType = "unsupported_free_text";
        supportStatus = "unsupported";
      } else {
        // Conservative admission: high lexical overlap alone is NOT semantic entailment.
        // Free-text paraphrases cannot be verified deterministically without an NLI prover.
        errors.push(`inconclusive_semantic_support_paraphrase_not_entailed:lexical=${lexicalOverlap}`);
        supportType = "inconclusive_paraphrase";
        supportStatus = "inconclusive_requires_structured_realization";
      }
    }

    if (requireExactStructuredMatch && !isExactStructuredMatch && !errors.some(e => e.startsWith("inconclusive") || e.startsWith("semantic_contradiction"))) {
      errors.push("exact_structured_claim_required");
    }
  }

  const verified = errors.length === 0 && supportStatus === "admitted_structured_claim";

  return {
    verified,
    supportStatus,
    supportType,
    lexicalOverlap,
    // Keep semanticOverlap alias for backward compatibility while clearly distinguishing it from entailment
    semanticOverlap: lexicalOverlap,
    semanticEntailmentVerified,
    errors,
    sourceType: src?.sourceType || null,
    evidenceClassification: src?.sourceType === "primary_philosophical_work"
      ? "primary_source_record"
      : (src ? "secondary_academic_reference" : null),
    translationStatus: unit?.translationStatus || null
  };
}

/**
 * Build fail-closed, verified, user-readable citation objects for a list of retrieved knowledge units.
 * Uses restricted deterministic realization from the verified corpus unit.
 */
export function buildVerifiedCitations(retrievedUnits = []) {
  const citations = [];
  const rejected = [];

  for (const item of retrievedUnits) {
    const src = item ? SOURCE_BY_ID[item.sourceId] : null;
    const unit = item ? KNOWLEDGE_UNIT_BY_ID[item.unitId] : null;
    if (!src || !unit) {
      rejected.push({ unitId: item?.unitId || null, reason: "unverified_source_or_unit" });
      continue;
    }

    const realized = realizeVerifiedClaim(unit);
    const candidateClaimText = item.statement !== undefined ? item.statement : realized?.realizedTextTr;

    const support = verifyCitationSupport({
      claimText: candidateClaimText,
      sourceId: src.sourceId,
      passageId: item.passageId || unit.passageId,
      unitId: unit.unitId,
      claimedAuthor: item.attributedAuthor || unit.attributedAuthor,
      claimedUrl: item.canonicalUrl || src.canonicalUrl,
      requireExactStructuredMatch: true
    });

    if (!support.verified) {
      rejected.push({
        unitId: unit.unitId,
        supportStatus: support.supportStatus,
        errors: support.errors
      });
      continue;
    }

    const isPrimary = src.sourceType === "primary_philosophical_work";
    citations.push({
      citationId: `cit_${unit.unitId}`,
      unitId: unit.unitId,
      claimId: unit.claimId,
      passageId: unit.passageId,
      sourceId: src.sourceId,
      author: src.author,
      attributedPhilosopherTr: unit.attributedAuthor,
      workTitleTr: src.titleTr,
      workTitleOriginal: src.title,
      referencedPrimaryWork: src.referencedPrimaryWork || null,
      consultedEvidenceSource: src.consultedEvidenceSource || null,
      publicationDate: src.publicationDate,
      chapter: unit.chapter,
      pageOrLocation: unit.pageOrLocation,
      sourceType: src.sourceType,
      sourceTypeLabelTr: isPrimary
        ? "Birincil felsefi eser (kamu malı sürüm)"
        : "İkincil akademik ansiklopedi referansı (SEP)",
      evidenceLayer: unit.evidenceLayer,
      translationStatus: unit.translationStatus,
      summaryDisclosureTr: isPrimary
        ? "Doğrulanmış kamu malı birincil esere dayalı özgün Türkçe analitik özet (doğrudan metin alıntısı değildir)."
        : "Telifli/modern baskı birincil esere gönderme yapan ikincil akademik ansiklopedi (SEP) kaydına dayalı özgün Türkçe analitik özet.",
      canonicalUrl: src.canonicalUrl,
      licenseStatus: src.licenseStatus,
      epistemicStatus: unit.epistemicStatus,
      verified: true,
      supportStatus: support.supportStatus,
      supportType: support.supportType,
      lexicalOverlap: support.lexicalOverlap,
      semanticOverlap: support.lexicalOverlap,
      semanticEntailmentVerified: false,
      statement: unit.statement,
      philosopherNameTr: unit.attributedAuthor,
      philosophicalSchool: unit.philosophicalSchool,
      concepts: [...(unit.concepts || [])]
    });
  }

  return {
    citations,
    rejected,
    allVerified: rejected.length === 0,
    admissibleCount: citations.length
  };
}
