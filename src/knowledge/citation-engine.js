/**
 * Socratest Sprint 07 (v7.0.0) — Deterministic Citation & Attribution Engine (§23)
 *
 * Guarantees:
 *  - Every citation maps 1-to-1 to a verified record in SOURCE_REGISTRY and PHILOSOPHICAL_KNOWLEDGE_UNITS.
 *  - Rejects fabricated sourceIds, fabricated passageIds, fabricated URLs, and misattributed authors.
 *  - Detects citation laundering (attaching a real citation to an unsupported or unrelated claim).
 *  - Distinguishes primary philosophical works vs academic references vs original Turkish analytical summaries.
 */

import { tokenizeTurkish, stemTurkishToken } from "./knowledge-model.js";
import { SOURCE_BY_ID } from "./source-registry.js";
import { KNOWLEDGE_UNIT_BY_ID, KNOWLEDGE_UNIT_BY_PASSAGE_ID } from "./philosophical-corpus.js";

export const CITATION_ENGINE_VERSION = "7.0.0";

const STOPWORDS_TR = new Set([
  "ve", "veya", "ile", "bir", "bu", "şu", "o", "için", "gibi", "daha", "çok",
  "en", "da", "de", "ki", "mi", "mı", "mu", "mü", "olarak", "ancak", "fakat",
  "ama", "ise", "her", "hiç", "olan", "olur", "oldu", "göre", "kadar", "sonra"
]);

function contentStems(text = "") {
  const toks = tokenizeTurkish(text)
    .filter(t => t.length >= 3 && !STOPWORDS_TR.has(t))
    .map(t => stemTurkishToken(t));
  return new Set(toks);
}

/**
 * §23 Verify whether a specific claim text is genuinely supported by the cited passage/unit.
 * Rejects fabricated IDs, URL mismatches, author misattribution, and citation laundering.
 */
export function verifyCitationSupport({ claimText, sourceId, passageId, unitId, claimedAuthor, claimedUrl }) {
  const errors = [];

  const src = SOURCE_BY_ID[sourceId];
  if (!src) {
    errors.push(`fabricated_or_unknown_sourceId:${sourceId}`);
  }

  const unit = (unitId && KNOWLEDGE_UNIT_BY_ID[unitId]) ||
    (passageId && KNOWLEDGE_UNIT_BY_PASSAGE_ID[passageId]) ||
    null;

  if (!unit) {
    errors.push(`fabricated_or_unknown_passage:${passageId || unitId || "missing"}`);
  }

  if (src && unit && unit.sourceId !== src.sourceId) {
    errors.push(`source_passage_mismatch:${unit.sourceId}!=${src.sourceId}`);
  }

  if (src && claimedUrl && claimedUrl.trim() !== src.canonicalUrl) {
    errors.push(`fabricated_or_mismatched_url:${claimedUrl}`);
  }

  if (unit && claimedAuthor) {
    const normClaimed = claimedAuthor.toLocaleLowerCase("tr-TR").trim();
    const normActual = String(unit.attributedAuthor || "").toLocaleLowerCase("tr-TR").trim();
    if (normClaimed && normActual && !normActual.includes(normClaimed) && !normClaimed.includes(normActual)) {
      errors.push(`misattributed_author:${claimedAuthor}!=${unit.attributedAuthor}`);
    }
  }

  let semanticOverlap = 0;
  if (unit && claimText) {
    const claimStems = contentStems(claimText);
    const supportStems = contentStems(`${unit.statement} ${unit.passageText}`);
    if (claimStems.size > 0) {
      let overlapCount = 0;
      for (const s of claimStems) {
        if (supportStems.has(s)) overlapCount++;
      }
      semanticOverlap = Number((overlapCount / claimStems.size).toFixed(4));
      if (semanticOverlap < 0.22) {
        errors.push(`citation_laundering_low_support:${semanticOverlap}`);
      }
    }
  }

  return {
    verified: errors.length === 0,
    semanticOverlap,
    errors,
    sourceType: src?.sourceType || null,
    translationStatus: unit?.translationStatus || null
  };
}

/**
 * Build verified, user-readable citation objects for a list of retrieved knowledge units.
 */
export function buildVerifiedCitations(retrievedUnits = []) {
  const citations = [];
  const rejected = [];

  for (const item of retrievedUnits) {
    const src = SOURCE_BY_ID[item.sourceId];
    const unit = KNOWLEDGE_UNIT_BY_ID[item.unitId];
    if (!src || !unit) {
      rejected.push({ unitId: item.unitId, reason: "unverified_source_or_unit" });
      continue;
    }

    const support = verifyCitationSupport({
      claimText: item.statement || unit.statement,
      sourceId: src.sourceId,
      passageId: unit.passageId,
      unitId: unit.unitId,
      claimedAuthor: unit.attributedAuthor,
      claimedUrl: src.canonicalUrl
    });

    if (!support.verified) {
      rejected.push({ unitId: unit.unitId, errors: support.errors });
      continue;
    }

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
      publicationDate: src.publicationDate,
      chapter: unit.chapter,
      pageOrLocation: unit.pageOrLocation,
      sourceType: src.sourceType,
      sourceTypeLabelTr: src.sourceType === "primary_philosophical_work"
        ? "Birincil felsefi eser"
        : "Akademik ansiklopedi referansı",
      translationStatus: unit.translationStatus,
      summaryDisclosureTr: "Doğrulanmış esere dayalı özgün Türkçe analitik özet (doğrudan telifli alıntı değildir).",
      canonicalUrl: src.canonicalUrl,
      licenseStatus: src.licenseStatus,
      epistemicStatus: unit.epistemicStatus,
      verified: true,
      semanticOverlap: support.semanticOverlap
    });
  }

  return {
    citations,
    rejected,
    allVerified: rejected.length === 0
  };
}
