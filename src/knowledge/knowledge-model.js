/**
 * Socratest Sprint 07 (v7.0.0) — Domain-Independent Knowledge & Epistemic Model (§6, §13, §19–§20, §45)
 *
 * Strictly separates three knowledge domains:
 *  - personal_knowledge: user-authored / user-confirmed personal memory
 *  - external_knowledge: curated, source-grounded external corpus
 *  - derived_knowledge: SADE-inferred conclusions with proof dependencies
 *
 * Implements proper Turkish Unicode normalization without collapsing distinct
 * Turkish characters (ö/o, ü/u, ş/s, ı/i, ç/c, ğ/g).
 */

export const KNOWLEDGE_MODEL_VERSION = "7.0.0";

export const KNOWLEDGE_DOMAINS = Object.freeze({
  PERSONAL: "personal_knowledge",
  EXTERNAL: "external_knowledge",
  DERIVED: "derived_knowledge"
});

export const CLAIM_TYPES = Object.freeze([
  "historical_fact",
  "attributed_philosophical_position",
  "conceptual_definition",
  "scholarly_interpretation",
  "disputed_interpretation",
  "normative_claim",
  "empirical_claim",
  "formal_inference",
  "hypothetical_example"
]);

export const EPISTEMIC_STATUSES = Object.freeze({
  source_grounded_attribution: Object.freeze({
    id: "source_grounded_attribution",
    labelTr: "Kaynağa dayalı felsefi atıf",
    reasoningEligibleAsExternal: true,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: true
  }),
  supported_historical_fact: Object.freeze({
    id: "supported_historical_fact",
    labelTr: "Desteklenmiş tarihsel olgu",
    reasoningEligibleAsExternal: true,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: true,
    requiresSource: true
  }),
  supported_conceptual_description: Object.freeze({
    id: "supported_conceptual_description",
    labelTr: "Desteklenmiş kavramsal tanım",
    reasoningEligibleAsExternal: true,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: true
  }),
  scholarly_interpretation: Object.freeze({
    id: "scholarly_interpretation",
    labelTr: "Akademik yorum",
    reasoningEligibleAsExternal: true,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: true
  }),
  disputed_interpretation: Object.freeze({
    id: "disputed_interpretation",
    labelTr: "Tartışmalı yorum",
    reasoningEligibleAsExternal: true,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: true
  }),
  normative_position: Object.freeze({
    id: "normative_position",
    labelTr: "Normatif felsefi konum",
    reasoningEligibleAsExternal: true,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: true
  }),
  verified_formal_inference: Object.freeze({
    id: "verified_formal_inference",
    labelTr: "Doğrulanmış biçimsel çıkarım",
    reasoningEligibleAsExternal: true,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: false
  }),
  tentative_inference: Object.freeze({
    id: "tentative_inference",
    labelTr: "Geçici çıkarım",
    reasoningEligibleAsExternal: false,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: false
  }),
  hypothetical_example: Object.freeze({
    id: "hypothetical_example",
    labelTr: "Varsayımsal örnek",
    reasoningEligibleAsExternal: false,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: false
  }),
  insufficient_evidence: Object.freeze({
    id: "insufficient_evidence",
    labelTr: "Yetersiz kanıt",
    reasoningEligibleAsExternal: false,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: false
  }),
  unsupported_claim: Object.freeze({
    id: "unsupported_claim",
    labelTr: "Desteksiz iddia",
    reasoningEligibleAsExternal: false,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: false
  }),
  conflicting_sources: Object.freeze({
    id: "conflicting_sources",
    labelTr: "Çatışan kaynaklar",
    reasoningEligibleAsExternal: true,
    eligibleAsUserBelief: false,
    eligibleAsEmpiricalFact: false,
    requiresSource: true
  })
});

export const ALLOWED_EPISTEMIC_TRANSITIONS = Object.freeze({
  unsupported_claim: ["insufficient_evidence", "source_grounded_attribution", "supported_historical_fact", "supported_conceptual_description", "scholarly_interpretation", "disputed_interpretation"],
  insufficient_evidence: ["source_grounded_attribution", "supported_historical_fact", "supported_conceptual_description", "scholarly_interpretation", "disputed_interpretation", "conflicting_sources"],
  tentative_inference: ["verified_formal_inference", "insufficient_evidence", "unsupported_claim"],
  scholarly_interpretation: ["disputed_interpretation", "conflicting_sources"],
  source_grounded_attribution: ["disputed_interpretation", "conflicting_sources"],
  supported_conceptual_description: ["disputed_interpretation", "conflicting_sources"],
  supported_historical_fact: ["conflicting_sources"],
  disputed_interpretation: ["conflicting_sources"],
  normative_position: ["disputed_interpretation", "conflicting_sources"],
  verified_formal_inference: ["insufficient_evidence"],
  hypothetical_example: ["hypothetical_example"],
  conflicting_sources: ["disputed_interpretation"]
});

export const DISAGREEMENT_TYPES = Object.freeze([
  "factual_disagreement",
  "interpretive_disagreement",
  "terminological_disagreement",
  "normative_disagreement",
  "formal_inconsistency",
  "historical_context_difference"
]);

const TR_STOPWORDS = new Set([
  "ve", "veya", "ile", "bir", "bu", "şu", "o", "da", "de", "ki", "mi", "mı", "mu", "mü",
  "için", "gibi", "daha", "en", "çok", "az", "her", "hiç", "ama", "fakat", "ancak", "lakin",
  "çünkü", "ise", "olarak", "kadar", "olan", "olanlar", "üzere", "göre", "karşı", "nedir",
  "nasıl", "neden", "niçin", "hangi", "kim", "ne", "var", "yok", "olur", "olmaz", "olabilir",
  "sadece", "yalnızca", "bile", "hem", "ya", "the", "of", "and", "or", "in", "on", "to", "is",
  "are", "for", "with", "what", "how", "why", "about", "does", "between"
]);

/**
 * Proper Unicode Turkish normalization preserving Turkish diacritics (ı/i, ö/o, ü/u, ş/s, ç/c, ğ/g).
 * NEVER collapses ölümlü -> olumlu or sık -> şık.
 */
export function normalizeTurkishText(text = "") {
  return String(text || "")
    .normalize("NFC")
    .toLocaleLowerCase("tr-TR")
    .replace(/[’'`"“”‘]/g, " ")
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Conservative Turkish morphological stemmer preserving Unicode identity.
 * Strips only common inflectional suffixes when stem length remains >= 4.
 */
export function stemTurkishToken(token = "") {
  const t = String(token || "").normalize("NFC").toLocaleLowerCase("tr-TR");
  if (t.length <= 4) return t;
  const suffixes = [
    "larından", "lerinden", "larımız", "lerimiz", "larınız", "leriniz",
    "larında", "lerinde", "larını", "lerini", "lardan", "lerden",
    "ların", "lerin", "lara", "lere", "ları", "leri",
    "ından", "inden", "undan", "ünden", "ndan", "nden",
    "ında", "inde", "unda", "ünde", "nda", "nde",
    "ının", "inin", "unun", "ünün",
    "ımız", "imiz", "umuz", "ümüz",
    "ınız", "iniz", "unuz", "ünüz",
    "lık", "lik", "luk", "lük", "lığı", "liği", "luğu", "lüğü",
    "dan", "den", "tan", "ten",
    "lar", "ler", "yla", "yle",
    "nın", "nin", "nun", "nün",
    "sız", "siz", "suz", "süz",
    "dır", "dir", "dur", "dür", "tır", "tir", "tur", "tür",
    "da", "de", "ta", "te",
    "ın", "in", "un", "ün",
    "ya", "ye", "yı", "yi", "yu", "yü",
    "ı", "i", "u", "ü", "a", "e"
  ];
  for (const sfx of suffixes) {
    if (t.endsWith(sfx) && t.length - sfx.length >= 4) {
      let stem = t.slice(0, t.length - sfx.length);
      // Turkish consonant softening reversal for common stems (özgürlüğ -> özgürlük, dürüstlüğ -> dürüstlük)
      if (stem.endsWith("ğ")) stem = stem.slice(0, -1) + "k";
      return stem;
    }
  }
  return t;
}

export function tokenizeTurkish(text = "", { includeStems = true, removeStopwords = true } = {}) {
  const norm = normalizeTurkishText(text);
  if (!norm) return [];
  const rawTokens = norm.split(/\s+/).filter(t => t.length >= 2);
  const out = [];
  for (const tok of rawTokens) {
    if (removeStopwords && TR_STOPWORDS.has(tok)) continue;
    out.push(tok);
    if (includeStems) {
      const stemmed = stemTurkishToken(tok);
      if (stemmed && stemmed !== tok && stemmed.length >= 3) {
        out.push(stemmed);
      }
    }
  }
  return out;
}

/**
 * Deterministic lightweight hash (FNV-1a 64-bit hex) usable in browser & Workers without async crypto.
 */
export function deterministicContentHash(input = "") {
  const str = String(input || "");
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0"));
}

/**
 * §6 Domain Isolation Guard: External philosophical claims can NEVER be silently
 * promoted into personal user beliefs or confirmed formal user premises.
 */
export function enforceKnowledgeDomainBoundary(record, targetDomain) {
  if (!record || typeof record !== "object") {
    return { allowed: false, reason: "invalid_record" };
  }
  const sourceDomain = record.knowledgeDomain || KNOWLEDGE_DOMAINS.EXTERNAL;
  if (sourceDomain === KNOWLEDGE_DOMAINS.EXTERNAL && targetDomain === KNOWLEDGE_DOMAINS.PERSONAL) {
    return {
      allowed: false,
      reason: "external_knowledge_cannot_become_personal_belief_without_explicit_user_endorsement"
    };
  }
  if (sourceDomain === KNOWLEDGE_DOMAINS.PERSONAL && targetDomain === KNOWLEDGE_DOMAINS.EXTERNAL) {
    return {
      allowed: false,
      reason: "private_personal_memory_cannot_enter_public_knowledge_corpus"
    };
  }
  return { allowed: true, reason: "domain_boundary_respected" };
}
