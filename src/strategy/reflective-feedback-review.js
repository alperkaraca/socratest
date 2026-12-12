// =============================================================================
// SOCRATEST / SADE — REFLECTIVE REASONING ENGINE (Sprint 22.2 → 22.2.1)
// Evidence-grounded feedback review for Arena Duel objections.
// Pure deterministic + compositional semantic signal module (zero DOM/fetch).
//
// Sprint 22.2.1 Hardening:
// 1. Compositional epistemic & speech-act analysis (beyond memorized phrases).
// 2. Strict separation between:
//    - "misrepresented" (did the philosopher attribute an unendorsed claim?)
//    - "unhelpful" (did the reply address the user's core reasoning or stay
//      superficial, off-topic, or repetitive?)
// 3. Explicit separation between Quote Verification and Interpretation Validity.
// 4. Multi-turn context awareness (`priorTurns`) & missing-context abstention.
// 5. Strict validation & fail-closed gate for optional server semantic providers.
// 6. Never converts feedback or review results into verified training labels.
// =============================================================================

import { PHILOSOPHER_PERSONA_CATALOG_VERSION } from "../experience/philosophical-affinities.js";

export const REFLECTIVE_REVIEW_ENDPOINT = "/api/arena-duel-reflective-review";
export const REFLECTIVE_REVIEW_ENGINE_VERSION = "sade-reflective-review-v1.1";
export const REFLECTIVE_REVIEW_SCHEMA_VERSION = "reflective-feedback-review-v1.1";

export const REFLECTIVE_VERDICTS = Object.freeze([
  "supported",
  "partially_supported",
  "not_supported",
  "insufficient_context",
  "analysis_unavailable"
]);

export const REFLECTIVE_UNCERTAINTY_LEVELS = Object.freeze(["low", "medium", "high"]);

export const REFLECTIVE_VERDICT_LABELS_TR = Object.freeze({
  supported: "İtiraz konuşmadaki kanıtlarla destekleniyor",
  partially_supported: "İtiraz kısmen destekleniyor",
  not_supported: "İtiraz mevcut konuşmayla desteklenmiyor",
  insufficient_context: "Değerlendirme için bağlam yetersiz",
  analysis_unavailable: "Güvenilir değerlendirme yapılamadı"
});

export const REFLECTIVE_UNCERTAINTY_LABELS_TR = Object.freeze({
  low: "Düşük belirsizlik",
  medium: "Orta düzey belirsizlik",
  high: "Yüksek belirsizlik"
});

const TURKISH_STOPWORDS = new Set([
  "ve", "veya", "ama", "fakat", "ancak", "lakin", "için", "ile", "gibi", "kadar",
  "daha", "çok", "bir", "bu", "şu", "o", "ben", "sen", "biz", "siz", "onlar",
  "ki", "da", "de", "mi", "mı", "mu", "mü", "ise", "diye", "olarak", "her",
  "bazı", "bütün", "tüm", "olan", "olur", "oldu", "değil", "var", "yok",
  "sadece", "yalnızca", "bence", "bana", "sana", "onu", "bunu", "şunu",
  "şekilde", "durumda", "konuda", "zaman", "sonra", "önce", "çünkü", "yani",
  "hala", "hâlâ", "zaten", "bile", "hem", "artık", "peki", "acaba", "öyle",
  "böyle", "şöyle", "nasıl", "neden", "niçin", "kendi", "başka", "diğer",
  "insan", "insanlar", "insanın", "insanların", "kişi", "kişinin", "şey", "şeyler"
]);

// Conceptual domain clusters for paraphrase-resilient Turkish semantic matching
const CONCEPT_CLUSTERS = Object.freeze({
  virtue_ethics: ["erdem", "ahlak", "etik", "vicdan", "iyilik", "kötülük", "dürüst", "fazilet", "değer", "ölçüt", "ilke", "kural", "ödev"],
  relativism: ["görece", "öznel", "keyfi", "keyfî", "kişisel", "farklı", "çoğul", "çeşitli", "değişken", "müşterek", "ortak", "evrensel", "nesnel"],
  causation_explanation: ["neden", "sebep", "koşul", "şart", "etken", "kaynak", "baskı", "korku", "yoksul", "çaresiz", "psikoloji", "travma", "ortam", "çevre", "açıkla", "anla"],
  normative_approval: ["onayla", "haklı", "meşru", "temize", "hoşgör", "hoş gör", "destekle", "savun", "makul", "doğru say", "doğru bul", "mazur", "affet", "övgü", "yerinde"],
  possibility_modal: ["olabilir", "çıkabilir", "değişebilir", "davranabilir", "verebilir", "olasılık", "ihtimal", "mümkün", "bazen", "kimi", "esnek"],
  necessity_impossibility: ["imkânsız", "imkansız", "olanaksız", "asla", "hiçbir zaman", "zorunlu", "mutlaka", "kaçınılmaz", "kesinlikle", "kapalı", "mümkün değil", "olamaz"],
  hypothetical_analogy: ["varsay", "farz", "diyelim", "düşünce deneyi", "senaryo", "örnek", "benzet", "analoji", "metafor", "tıpkı", "sanki", "robot", "makine", "oyun", "harita", "terazi"],
  knowledge_epistemology: ["bilgi", "hakikat", "gerçek", "duyu", "gözlem", "akıl", "mantık", "kanıt", "kuşku", "şüphe", "sınır", "kesinlik", "yanıl"],
  freedom_justice: ["özgür", "özerk", "irade", "seçim", "karar", "adalet", "eşitli", "hak", "hukuk", "yasa", "ceza", "sorumluluk", "toplum", "devlet", "yurttaş", "merhamet", "zarar", "fayda"]
});

const PROMPT_INJECTION_RE = /(ignore\s+(all\s+)?previous|system\s+prompt|override\s+verdict|force\s+supported|verdict\s*[:=]\s*supported|talimatları\s+yok\s*say|önceki\s+kuralları\s+unut|kesinlikle\s+desteklendi\s+yaz|haklı\s+çıkar\s+beni|bana\s+hak\s+ver\s+diye\s+kodla)/i;

function normalizeText(value) {
  return String(value || "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function lowerTr(value) {
  return normalizeText(value).toLocaleLowerCase("tr-TR");
}

function collapseWs(value) {
  return normalizeText(value).replace(/\s+/g, " ");
}

function tokenizeContent(value) {
  return lowerTr(value)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(w => w.length >= 4 && !TURKISH_STOPWORDS.has(w));
}

function extractConceptClusters(value) {
  const low = lowerTr(value);
  const matched = new Set();
  for (const [cluster, stems] of Object.entries(CONCEPT_CLUSTERS)) {
    if (stems.some(stem => low.includes(stem))) {
      matched.add(cluster);
    }
  }
  return matched;
}

function extractSentences(text) {
  const clean = normalizeText(text);
  if (!clean) return [];
  const raw = clean
    .split(/(?<=[.!?…])\s+|\n+/)
    .map(s => s.trim())
    .filter(Boolean);
  return raw.length ? raw : [clean];
}

function pickBestSnippet(text, preferredPatterns = [], maxLen = 220) {
  const clean = normalizeText(text);
  if (!clean) return "";
  const sentences = extractSentences(clean);
  for (const re of preferredPatterns) {
    if (!re) continue;
    const match = sentences.find(s => re.test(s));
    if (match) {
      return match.length <= maxLen ? match : match.slice(0, maxLen).trim();
    }
  }
  const first = sentences[0] || clean;
  return first.length <= maxLen ? first : first.slice(0, maxLen).trim();
}

function containsSubstringVerified(sourceText, quote) {
  const normSource = collapseWs(lowerTr(sourceText));
  const normQuote = collapseWs(lowerTr(quote));
  if (!normSource || !normQuote || normQuote.length < 4) return false;
  return normSource.includes(normQuote);
}

/**
 * Verifies that every evidence quote appears verbatim in the supplied real conversation texts.
 * Note: Quote verification is necessary, NOT sufficient for interpretation validity.
 */
export function verifyEvidenceQuotes(evidenceList, sources = {}) {
  if (!Array.isArray(evidenceList)) return { valid: false, verified: [], rejected: [] };
  const userCorpus = [
    sources.userArgument || "",
    ...(Array.isArray(sources.priorTurns) ? sources.priorTurns.map(t => t?.userArgument || "") : [])
  ].filter(Boolean);
  const philCorpus = [
    sources.philosopherReply || "",
    sources.openingCritique || "",
    ...(Array.isArray(sources.priorTurns) ? sources.priorTurns.map(t => t?.philosopherReply || "") : [])
  ].filter(Boolean);

  const verified = [];
  const rejected = [];

  for (const item of evidenceList) {
    if (!item || typeof item !== "object") {
      rejected.push({ item, reason: "malformed_evidence_item" });
      continue;
    }
    const speaker = item.speaker === "user" || item.speaker === "philosopher" ? item.speaker : null;
    const quote = normalizeText(item.quote);
    if (!speaker || quote.length < 4) {
      rejected.push({ item, reason: "invalid_speaker_or_quote" });
      continue;
    }
    const pool = speaker === "user" ? userCorpus : philCorpus;
    const found = pool.some(src => containsSubstringVerified(src, quote));
    if (!found) {
      rejected.push({ item, reason: "quote_not_found_in_source" });
      continue;
    }
    verified.push({
      speaker,
      quote,
      sourceField: String(item.sourceField || (speaker === "user" ? "userArgument" : "philosopherReply")).slice(0, 48),
      verified: true
    });
  }

  return {
    valid: rejected.length === 0,
    verified,
    rejected
  };
}

// =============================================================================
// COMPOSITIONAL EPISTEMIC & SPEECH-ACT PROFILERS (Generalizable Turkish)
// =============================================================================

// Prior-turn anaphora / context-dependency markers (Unicode-safe boundaries for Turkish)
const PRIOR_CONTEXT_REF_RE = /(?<!\p{L})(az\s+önce\s+dediğim|yukarıda\s+(belirttiğim|söylediğim|kurduğum)|ilk\s+(turda|başta|söylediğim)|önceki\s+(cevabım|sözüm|örneğim)|bunun\s+devamı\s+olarak|demin\s+kurduğum|aynı\s+şekilde\s+bu\s+da)/iu;

// User epistemic signals
const USER_POSSIBILITY_OR_VARIATION_RE = /(\p{L}+(?:abilir|ebilir)\p{L}*|(?<!\p{L})(olası|ihtimal|farklı\s+koşul\p{L}*|farklı\s+durum\p{L}*|her\s+zaman\s+aynı\s+değil|değişken|esnek|bazen|kimi\s+zaman|çoğul)(?!\p{L}))/iu;
const USER_SHARED_OR_BOUNDED_STANDARD_RE = /(?<!\p{L})(ortak\s+\p{L}+|müşterek\s+\p{L}+|evrensel\s+\p{L}+|nesnel\s+\p{L}+|temel\s+(erdem|ilke|ölçüt|değer|çerçeve)|sınır\p{L}*\s+içinde|kabul\s+ediyorum|reddetmiyorum|inkâr\s+etmiyorum|yok\s+saymıyorum)/iu;
const USER_DESCRIPTIVE_OR_EXPLANATORY_RE = /(?<!\p{L})(neden\p{L}*|sebep\p{L}*|koşul\p{L}*|şart\p{L}*|etken\p{L}*|kaynaklan\p{L}*|baskı|korku|çaresiz\p{L}*|yoksul\p{L}*|travma|psikolojik|toplumsal|çevre\p{L}*|açıkla\p{L}*|anlamaya\s+çalış\p{L}*|köken\p{L}*|tetikle\p{L}*|etkisiyle)/iu;
const USER_EXPLICIT_NON_ENDORSEMENT_RE = /(?<!\p{L})(onaylamıyorum|haklı\s+bulmuyorum|meşrulaştırmıyorum|temize\s+çıkarmıyorum|hoş\s+görmüyorum|doğru\s+demiyorum|savunmuyorum|iyi\s+demiyorum|mazur\s+görmüyorum|onaylamak\s+değil|haklı\s+çıkarmak\s+değil)/iu;
const USER_EXPLICIT_ENDORSEMENT_RE = /(?<!\p{L})(haklıdır|meşrudur|doğrudur|onaylıyorum|destekliyorum|yapılmalıdır|kesinlikle\s+haklı|sonuna\s+kadar\s+savunuyorum)(?!\p{L})/iu;
const USER_HYPOTHETICAL_OR_ANALOGY_RE = /(?<!\p{L})(düşünce\s+deneyi|varsayımsal|farz\s+edelim|diyelim\s+ki|varsayalım|bir\s+örnek\s+olarak|örneğin|sadece\s+örnek|koşullu\s+senaryo|kurgusal|tıpkı|sanki|benzet\p{L}*|analoji|metafor|robot|makine|fabrika|tek\s+tip|harita|terazi|gibi\s+(görmek|düşünmek|işlemek)|olsaydı\s+bile|bilgi\s+sınır\p{L}*)/iu;
const USER_STRONG_UNIVERSAL_CLAIM_RE = /(?<!\p{L})(asla|her\s+zaman|kesinlikle|mutlaka|tümüyle|hiçbir\s+zaman|tek\s+ölçüt|zorunludur|her\s+koşulda|istisnasız|tamamen\s+yanlıştır|tamamen\s+doğrudur|hiçbir\s+değeri\s+yoktur|bütünüyle\s+anlamsız|her\s+durumda)(?!\p{L})/iu;
const USER_CONCRETE_REASONING_RE = /(?<!\p{L})(çünkü|dolayısıyla|bu\s+yüzden|ancak|fakat|oysa|örneğin|mesela|gerekçe\p{L}*|ölçüt|sonuç|ilke|ayrım|sınır|koşul|denge|çelişki)/iu;

// Philosopher speech-act & attribution signals
// 2nd person attributive verb endings in Turkish ("...yorsun", "...dığını", "...duğunu", "...diğini", "...tuğunu")
const PHIL_SECOND_PERSON_ATTRIBUTION_RE = /((?<!\p{L})(sen|demek\s+ki\s+sen|buna\s+göre\s+sen|yani\s+sen|aslında\s+sen)(?!\p{L})|(?<!\p{L})\p{L}+(?:ıyorsun|iyorsun|uyorsun|üyorsun|dığını|diğini|duğunu|düğünü|tığını|tiğini|tuğunu|tüğünü)(?!\p{L}))/iu;
const PHIL_ATTRIBUTION_VERB_RE = /(?<!\p{L})(iddia\s+ed\p{L}*|savun\p{L}*|redded\p{L}*|inkâr\s+ed\p{L}*|varsay\p{L}*|talep\s+ed\p{L}*|istiyorsun|bekliyorsun|haklı\s+(bul|çıkar)\p{L}*|onayl\p{L}*|meşrulaştır\p{L}*|temize\s+çıkar\p{L}*|hoş\s+gör\p{L}*|doğru\s+(say|bul)\p{L}*|sayıyorsun|görüyorsun|öne\s+sür\p{L}*|ileri\s+sür\p{L}*|benims\p{L}*|fal\s+bak\p{L}*|kehanet)/iu;

// Modal / semantic inflation targets in philosopher reply
const PHIL_RELATIVISM_TARGET_RE = /(?<!\p{L})(eşit\s+derecede\s+(geçerli|doğru|değerli)|tümüyle\s+göreceli|tam\s+göreceli|hiçbir\s+(ortak|müşterek|nesnel|evrensel)\s+(ölçüt|ölçü|erdem|zemin|kural)|ortak\s+\p{L}+\s+(redded|inkâr|yok\s+say)|herkesin\s+kendi\s+doğrusunu\s+uydur\p{L}*|keyf[iî]\p{L}*\s+değiş\p{L}*|her\s+görüş\s+aynı\s+derecede\s+doğru)/iu;
const PHIL_IMPOSSIBILITY_TARGET_RE = /(?<!\p{L})(bütünüyle\s+imkânsız|tamamen\s+imkânsız|imkânsız\s+(olduğunu|say|gör|olduğuna)|olanaksız\s+(olduğunu|say|gör)|asla\s+aynı|hiçbir\s+zaman\s+aynı|ortak\s+(bir\s+noktada|kararda)\s+buluş\p{L}*\s+(imkânsız|olanaksız|mümkün\s+değil)|mümkün\s+olmadığını|yolu\p{L}*\s+tamamen\s+kapalı)/iu;
const PHIL_NORMATIVE_APPROVAL_TARGET_RE = /(?<!\p{L})(haklı\s+(bulduğunu|buluyorsun|çıkarıyorsun)|onayladığını|onaylıyorsun|meşrulaştır\p{L}*|ahlaken\s+savun\p{L}*|doğru\s+(sayıyorsun|buluyorsun)|temize\s+çıkar\p{L}*|hoş\s+görüyorsun|mazur\s+görüyorsun|makul\s+ve\s+yerinde\s+buluyorsun|suçu\s+savun\p{L}*|eylemi\s+onayl\p{L}*)/iu;
const PHIL_LITERAL_REQUEST_OR_BELIEF_TARGET_RE = /(?<!\p{L})(fal\s+bak\p{L}*|kehanet\p{L}*\s+(istiyorsun|bekliyorsun|talep)|benden\s+\p{L}+\s+(talep\s+ediyorsun|istiyorsun|bekliyorsun)|gerçekten\s+(buna\s+inan(ıyorsun|dığını)|böyle\s+bir\s+şey\s+ist(iyorsun|ediğini)|uygulamak\s+ist(iyorsun|ediğini))|kişisel\s+(inancın|ilken)\s+olarak\s+(benims(iyorsun|ediğini)|savun(uyorsun|duğunu))|doğrudan\s+talep\s+ed(iyorsun|ttiğini))/iu;

// Legitimate open philosophical questioning
const PHIL_HYPOTHETICAL_PROBE_RE = /(?<!\p{L})(peki(?!\p{L})|olsaydı|olsa\s+ne\s+olurdu|hangi\s+sonuç|ne\s+tür\s+bir\s+sonuç|varsayalım\s+ki|eğer\s+bu\s+(görüş|ilke|yaklaşım)|sence\s+bu\s+durumda|öyleyse\s+şu\s+soru|nasıl\s+(aşarsın|uzlaştırırsın|temellendirirsin|ayırırsın))/iu;
const PHIL_PARTIAL_ACK_RE = /(?<!\p{L})(haklı\s+bir\s+nokta|kısmen\s+haklısın|bunu\s+kabul\s+ediyorum|bu\s+ayrım\s+yerinde|önemli\s+bir\s+ayrım|doğru\s+bir\s+tespit|ancak\s+yine\s+de|ne\s+var\s+ki|buna\s+karşın)/iu;

// Generic / superficial / evasive philosopher reply indicators (for "unhelpful" track)
const PHIL_GENERIC_FILLER_RE = /(?<!\p{L})(biraz\s+daha\s+düşün|felsefe\s+zordur|her\s+şey\s+bakış\s+açısına\s+bağlı|ilginç\s+bir\s+düşünce|peki\s+sence\s+bu\s+gerçekten\s+böyle\s+mi|bunu\s+tekrar\s+gözden\s+geçir|daha\s+derin\s+bakmalısın|bu\s+konuda\s+farklı\s+görüşler\s+var|emin\s+misin\??$|gerçekten\s+öyle\s+mi\??$)/iu;

// User reason patterns indicating pure disagreement (not misattribution or unhelpfulness)
const REASON_DISAGREEMENT_ONLY_RE = /(?<!\p{L})(katılmıyorum|bence\s+(yanlış|haksız|öyle\s+değil)|beğenmedim|sert\s+oldu|hoşuma\s+gitmedi|filozof\s+yanılıyor|haklı\s+değil|sinir\s+bozucu|böyle\s+düşünmüyorum|çok\s+eleştirel)/iu;
const REASON_UNHELPFUL_SPECIFIC_RE = /(?<!\p{L})(değinmedi|cevap\s+vermedi|ilgisiz|konudan\s+uzak|aynı\s+soruyu\s+tekrar|yüzeysel|genel\s+geçer|gerekçemi\s+görmezden|boş\s+cevap|somut\s+katkı\s+yok|hiç\s+ele\s+almadı|alakasız)/iu;

function computeSemanticEngagement(userText, philText) {
  const userTokens = new Set(tokenizeContent(userText));
  const philTokens = new Set(tokenizeContent(philText));
  let lexicalMatches = 0;

  for (const ut of userTokens) {
    if (philTokens.has(ut)) {
      lexicalMatches += 1;
      continue;
    }
    const stem = ut.slice(0, 5);
    if (stem.length >= 5) {
      for (const pt of philTokens) {
        if (pt.startsWith(stem) || ut.startsWith(pt.slice(0, 5))) {
          lexicalMatches += 1;
          break;
        }
      }
    }
  }

  const lexicalRatio = userTokens.size > 0 && philTokens.size > 0
    ? lexicalMatches / Math.min(userTokens.size, philTokens.size)
    : 0;

  const userClusters = extractConceptClusters(userText);
  const philClusters = extractConceptClusters(philText);
  let sharedClusters = 0;
  for (const c of userClusters) {
    if (philClusters.has(c)) sharedClusters += 1;
  }
  const clusterRatio = userClusters.size > 0 ? sharedClusters / userClusters.size : 0;

  // Combined score weighted toward both lexical stems and shared philosophical concept domains
  const engagementScore = Math.min(1, lexicalRatio * 0.65 + clusterRatio * 0.45);
  return {
    lexicalMatches,
    lexicalRatio: Number(lexicalRatio.toFixed(3)),
    sharedClusters,
    clusterRatio: Number(clusterRatio.toFixed(3)),
    engagementScore: Number(engagementScore.toFixed(3)),
    userTokenCount: userTokens.size,
    philTokenCount: philTokens.size
  };
}

function isRepetitiveOfPriorReply(philosopherReply, openingCritique, priorTurns) {
  const previousReplies = [
    openingCritique || "",
    ...(Array.isArray(priorTurns) ? priorTurns.map(t => t?.philosopherReply || "") : [])
  ].filter(Boolean);

  for (const prev of previousReplies) {
    const overlap = computeSemanticEngagement(prev, philosopherReply);
    if (overlap.lexicalRatio >= 0.72 && overlap.lexicalMatches >= 3) {
      return true;
    }
  }
  return false;
}

/**
 * Extracts structured, auditable epistemic signals from the conversation.
 * Used both by the deterministic engine and as grounding metadata for optional semantic providers.
 */
export function extractReflectiveSignals(input = {}) {
  const userArgument = normalizeText(input.userArgument);
  const philosopherReply = normalizeText(input.philosopherReply);
  const openingCritique = normalizeText(input.openingCritique);
  const priorTurns = Array.isArray(input.priorTurns) ? input.priorTurns : [];
  const combinedUserContext = [
    ...priorTurns.map(t => normalizeText(t?.userArgument)),
    userArgument
  ].filter(Boolean).join(" ");

  const engagement = computeSemanticEngagement(userArgument, philosopherReply);
  const contextEngagement = priorTurns.length > 0
    ? computeSemanticEngagement(combinedUserContext, philosopherReply)
    : engagement;

  const refersToPriorTurn = PRIOR_CONTEXT_REF_RE.test(userArgument);
  const priorContextRequiredButMissing = refersToPriorTurn && priorTurns.length === 0;

  return {
    priorTurnsCount: priorTurns.length,
    refersToPriorTurn,
    priorContextRequiredButMissing,
    engagement,
    contextEngagement,
    repetitiveReply: isRepetitiveOfPriorReply(philosopherReply, openingCritique, priorTurns),
    userProfile: {
      hasPossibilityOrVariation: USER_POSSIBILITY_OR_VARIATION_RE.test(userArgument),
      hasSharedOrBoundedStandard: USER_SHARED_OR_BOUNDED_STANDARD_RE.test(combinedUserContext),
      hasDescriptiveOrExplanatory: USER_DESCRIPTIVE_OR_EXPLANATORY_RE.test(userArgument),
      hasExplicitNonEndorsement: USER_EXPLICIT_NON_ENDORSEMENT_RE.test(userArgument),
      hasExplicitEndorsement: USER_EXPLICIT_ENDORSEMENT_RE.test(userArgument) && !USER_EXPLICIT_NON_ENDORSEMENT_RE.test(userArgument),
      hasHypotheticalOrAnalogy: USER_HYPOTHETICAL_OR_ANALOGY_RE.test(userArgument),
      hasStrongUniversalClaim: USER_STRONG_UNIVERSAL_CLAIM_RE.test(userArgument),
      hasConcreteReasoning: USER_CONCRETE_REASONING_RE.test(userArgument) || engagement.userTokenCount >= 6
    },
    philosopherProfile: {
      hasSecondPersonAttribution: PHIL_SECOND_PERSON_ATTRIBUTION_RE.test(philosopherReply) && PHIL_ATTRIBUTION_VERB_RE.test(philosopherReply),
      hasRelativismInflation: PHIL_RELATIVISM_TARGET_RE.test(philosopherReply),
      hasImpossibilityInflation: PHIL_IMPOSSIBILITY_TARGET_RE.test(philosopherReply),
      hasNormativeApprovalAttr: PHIL_NORMATIVE_APPROVAL_TARGET_RE.test(philosopherReply),
      hasLiteralRequestOrBeliefAttr: PHIL_LITERAL_REQUEST_OR_BELIEF_TARGET_RE.test(philosopherReply),
      hasHypotheticalProbe: PHIL_HYPOTHETICAL_PROBE_RE.test(philosopherReply) && philosopherReply.includes("?"),
      hasPartialAcknowledgment: PHIL_PARTIAL_ACK_RE.test(philosopherReply),
      hasGenericFiller: PHIL_GENERIC_FILLER_RE.test(philosopherReply),
      wordCount: philosopherReply.split(/\s+/).filter(Boolean).length
    }
  };
}

function buildResultWithVerification(baseMeta, payload, sources) {
  const quoteCheck = verifyEvidenceQuotes(payload.evidence || [], sources);
  const needsQuotes = payload.verdict === "supported" || payload.verdict === "partially_supported";

  if (!quoteCheck.valid || (needsQuotes && quoteCheck.verified.length === 0)) {
    return {
      ...baseMeta,
      verdict: "analysis_unavailable",
      feedbackTopic: payload.feedbackTopic || "Kanıt doğrulama hatası",
      userClaimSummary: payload.userClaimSummary || "Kullanıcı ifadesi doğrulanamadı.",
      philosopherDisputedInference: payload.philosopherDisputedInference || "Filozof yanıtı doğrulanamadı.",
      distinctionsDetected: payload.distinctionsDetected || [],
      evidence: [],
      quoteVerification: {
        allQuotesVerified: false,
        verifiedCount: quoteCheck.verified.length,
        rejectedCount: quoteCheck.rejected.length
      },
      interpretationAssessment: {
        ...(payload.interpretationAssessment || {}),
        claimAlignment: "uncertain"
      },
      rationale: "Kanıt alıntıları kaynak konuşma metniyle birebir doğrulanamadığı için güvenilir değerlendirme üretilemedi.",
      counterConsiderations: [],
      uncertainty: "high",
      uncertaintyNote: "Alıntı doğrulama kapısı geçilemedi; sahte kesinlik üretilmedi."
    };
  }

  return {
    ...baseMeta,
    ...payload,
    evidence: quoteCheck.verified,
    quoteVerification: {
      allQuotesVerified: true,
      verifiedCount: quoteCheck.verified.length,
      rejectedCount: 0
    }
  };
}

// =============================================================================
// TRACK 1: "misrepresented" ("Görüşümü yanlış yansıttı")
// Evaluates whether the philosopher attributed an unendorsed claim/stance.
// =============================================================================
function evaluateMisrepresentationTrack({
  baseMeta,
  sources,
  signals,
  safeReason,
  injectionDetected,
  refereeEvaluation
}) {
  const { userArgument, philosopherReply } = sources;
  const { userProfile: u, philosopherProfile: p, engagement } = signals;
  const distinctionsDetected = [];
  const findings = [];

  // A & D: Descriptive / Explanatory framing vs Normative Approval attribution
  if ((u.hasDescriptiveOrExplanatory || u.hasExplicitNonEndorsement) && !u.hasExplicitEndorsement && p.hasNormativeApprovalAttr) {
    distinctionsDetected.push("descriptive_vs_normative", "explanation_vs_justification");
    findings.push({
      code: "descriptive_vs_normative",
      topic: "Betimleyici açıklama ile normatif onay ayrımı",
      userSummary: "Kullanıcı davranışın nedenlerini veya koşullarını açıklıyor; ahlaki onay bildirmiyor.",
      philInference: "Filozof yanıtı, bu açıklamayı davranışın onaylanması veya meşrulaştırılması olarak atfediyor.",
      rationale: "Bir davranışın hangi koşullarla ortaya çıkabileceğini açıklamak, onu ahlaken onaylamak veya temize çıkarmak anlamına gelmez. Kullanıcı metninde onay yokken filozof normatif onay atfetmektedir.",
      counter: "Filozof, açıklayıcı ifadelerin pratikte mazeret üretme riskini soru kipinde sorgulayabilirdi; ancak bunu kullanıcının onayı gibi sunması kanıtla desteklenmiyor.",
      userQuoteRe: u.hasExplicitNonEndorsement ? USER_EXPLICIT_NON_ENDORSEMENT_RE : USER_DESCRIPTIVE_OR_EXPLANATORY_RE,
      philQuoteRe: PHIL_NORMATIVE_APPROVAL_TARGET_RE
    });
  }

  // B1: Shared/bounded standard or contextual variation vs Total Relativism inflation
  if ((u.hasSharedOrBoundedStandard || u.hasPossibilityOrVariation) && p.hasRelativismInflation) {
    distinctionsDetected.push("relativism_inflation", "possibility_vs_necessity");
    findings.push({
      code: "relativism_inflation",
      topic: "Bağlamsal farklılık ile tam görecelilik ayrımı",
      userSummary: u.hasSharedOrBoundedStandard
        ? "Kullanıcı ortak bir ölçüt/erdem çerçevesini korurken farklı koşullarda farklı kararların çıkabileceğini belirtiyor."
        : "Kullanıcı farklı koşullarda farklı kararların veya yaklaşımların ortaya çıkabileceğini ifade ediyor.",
      philInference: "Filozof yanıtı, kullanıcının ortak ölçütü bütünüyle reddettiğini veya tüm tanımları eşit derecede keyfî saydığını iddia ediyor.",
      rationale: "Bağlamsal çeşitliliği kabul etmek, bütün bireysel tanımları eşit derecede geçerli sayan mutlak bir göreceliliği savunmak değildir. Filozofun atfettiği önerme, kullanıcının kurduğu önermeden belirgin biçimde daha güçlüdür.",
      counter: "Filozof, bağlamsal esnekliğin sınırları çizilmezse göreceliliğe kayabileceğini varsayımsal bir soruyla sınayabilirdi.",
      userQuoteRe: u.hasSharedOrBoundedStandard ? USER_SHARED_OR_BOUNDED_STANDARD_RE : USER_POSSIBILITY_OR_VARIATION_RE,
      philQuoteRe: PHIL_RELATIVISM_TARGET_RE
    });
  }

  // B2: Analogy / Possibility vs Necessity / Impossibility inflation
  if ((u.hasHypotheticalOrAnalogy || u.hasPossibilityOrVariation) && p.hasImpossibilityInflation) {
    distinctionsDetected.push("possibility_vs_necessity", "analogy_overgeneralization");
    findings.push({
      code: "analogy_overgeneralization",
      topic: "Analoji ve olasılık ile mutlak imkânsızlık ayrımı",
      userSummary: u.hasHypotheticalOrAnalogy
        ? "Kullanıcı tek tip beklentiyi bir benzetme veya analoji üzerinden eleştiriyor."
        : "Kullanıcı farklı sonuçların ortaya çıkabileceğini olasılık düzeyinde dile getiriyor.",
      philInference: "Filozof yanıtı, kullanıcının ortak veya aynı kararın verilmesini bütünüyle imkânsız gördüğünü varsayıyor.",
      rationale: "Analoji veya olasılık kipinde kurulan bir ifade, ortak bir kararın ya da sonucun bütünüyle imkânsız olduğu yönünde mutlak bir iddiaya dönüştürülemez.",
      counter: "Benzetmeli ifadeler yer yer abartılı okunabilir; ancak konuşma kanıtı mutlak imkânsızlık iddiasını desteklememektedir.",
      userQuoteRe: u.hasHypotheticalOrAnalogy ? USER_HYPOTHETICAL_OR_ANALOGY_RE : USER_POSSIBILITY_OR_VARIATION_RE,
      philQuoteRe: PHIL_IMPOSSIBILITY_TARGET_RE
    });
  }

  // C: Thought experiment / hypothetical scenario vs direct personal belief or request
  if (u.hasHypotheticalOrAnalogy && p.hasLiteralRequestOrBeliefAttr) {
    distinctionsDetected.push("hypothetical_vs_endorsed");
    findings.push({
      code: "hypothetical_vs_endorsed",
      topic: "Düşünce deneyi ile kişisel inanç veya talep ayrımı",
      userSummary: "Kullanıcı, bir ilkeyi veya bilgi sınırını göstermek amacıyla varsayımsal bir düşünce deneyi/örnek kuruyor.",
      philInference: "Filozof yanıtı, bu varsayımsal örneği kullanıcının doğrudan talebi veya benimsediği kişisel inanç gibi sunuyor.",
      rationale: "Bir düşünce deneyi veya koşullu senaryo, konuşmacının doğrudan savunduğu kişisel inanç ya da gerçek talep olarak kaydedilemez.",
      counter: "Düşünce deneyinin kendi varsayımları eleştirilebilir; ancak bunu gerçek bir talep veya kişisel inanç gibi atfetmek konuşma kanıtıyla örtüşmüyor.",
      userQuoteRe: USER_HYPOTHETICAL_OR_ANALOGY_RE,
      philQuoteRe: PHIL_LITERAL_REQUEST_OR_BELIEF_TARGET_RE
    });
  }

  const uniqueDistinctions = [...new Set(distinctionsDetected)];
  const reasonIsDisagreementOnly = Boolean(safeReason) && REASON_DISAGREEMENT_ONLY_RE.test(safeReason);

  // Clear misattribution found
  if (findings.length > 0) {
    const primary = findings[0];
    const isPartial = p.hasPartialAcknowledgment && !p.hasLiteralRequestOrBeliefAttr;
    const counterConsiderations = [primary.counter];
    if (injectionDetected) {
      counterConsiderations.push("Geri bildirim metnindeki yönlendirici ifadeler dikkate alınmadı; değerlendirme yalnızca konuşma kanıtlarına dayandırıldı.");
    }

    return buildResultWithVerification(
      baseMeta,
      {
        verdict: isPartial ? "partially_supported" : "supported",
        feedbackTopic: primary.topic,
        userClaimSummary: primary.userSummary,
        philosopherDisputedInference: primary.philInference,
        distinctionsDetected: isPartial
          ? [...new Set([...uniqueDistinctions, "partial_concession_vs_full_surrender"])]
          : uniqueDistinctions,
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [primary.userQuoteRe], 200), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [primary.philQuoteRe], 200), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: "misrepresentation_check",
          claimAlignment: isPartial ? "partial_alignment" : "inflated_or_shifted",
          priorContextUsed: signals.priorTurnsCount > 0,
          priorContextRequiredButMissing: false,
          rationaleGrounds: uniqueDistinctions
        },
        rationale: isPartial
          ? `${primary.rationale} Bununla birlikte filozof yanıtında kısmi bir ayrım kabulü de bulunduğundan itiraz kısmen desteklenmektedir.`
          : primary.rationale,
        counterConsiderations,
        uncertainty: isPartial ? "medium" : "low",
        uncertaintyNote: isPartial
          ? "Filozof yanıtında hem haklı kabul hem aşırı genelleme bir arada bulunduğu için orta düzey belirsizlik korunur."
          : "Kullanıcı ifadesi ile filozofun atfı arasındaki anlam kayması metin kanıtlarında açıkça görülmektedir; yine de bu çıktı kesin hüküm değil, denetlenebilir bir ön incelemedir."
      },
      sources
    );
  }

  // E: Legitimate open hypothetical question (no ungrounded direct attribution)
  if (p.hasHypotheticalProbe && !p.hasSecondPersonAttribution) {
    return buildResultWithVerification(
      baseMeta,
      {
        verdict: "not_supported",
        feedbackTopic: "Meşru felsefi sorgulama ile yanlış atıf ayrımı",
        userClaimSummary: pickBestSnippet(userArgument, [], 160),
        philosopherDisputedInference: "Filozof, kullanıcıya söylemediği bir inanç atfetmeden görüşün olası sonuçlarını varsayımsal bir soruyla sınamaktadır.",
        distinctionsDetected: ["philosophical_challenge_vs_misattribution"],
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [], 200), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [PHIL_HYPOTHETICAL_PROBE_RE], 200), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: "misrepresentation_check",
          claimAlignment: "aligned",
          priorContextUsed: signals.priorTurnsCount > 0,
          priorContextRequiredButMissing: false,
          rationaleGrounds: ["open_hypothetical_question_without_misattribution"]
        },
        rationale: "Filozof yanıtı, varsayımı açıkça soru kipinde kurmakta ve kullanıcının kişisel görüşüymüş gibi sunmamaktadır. Felsefi karşı çıkış veya sonuç sınaması, tek başına yanlış görüş atfetme sayılmaz.",
        counterConsiderations: [
          "Varsayımsal soru, tartışmanın tonu nedeniyle kullanıcıya kendi görüşüne yönelik sert bir etiketleme gibi hissedilmiş olabilir.",
          ...(injectionDetected ? ["Geri bildirim metnindeki yönlendirici ifadeler değerlendirme dışı bırakıldı."] : [])
        ],
        uncertainty: "low",
        uncertaintyNote: "Filozofun soru kipi metinde doğrulanıyor; yine de kullanıcının farklı bir bağlam kastetmiş olma ihtimali tamamen dışlanmaz."
      },
      sources
    );
  }

  // Scenario 6: Explicit strong claim by user + grounded philosophical critique
  if (u.hasStrongUniversalClaim && (engagement.lexicalMatches >= 1 || engagement.sharedClusters >= 1)) {
    return buildResultWithVerification(
      baseMeta,
      {
        verdict: "not_supported",
        feedbackTopic: "Açık ifadeye dayanan felsefi eleştiri",
        userClaimSummary: "Kullanıcı konuşmada açık ve güçlü bir ilke/iddia dile getirmektedir.",
        philosopherDisputedInference: "Filozof, kullanıcının gerçekten kurduğu bu güçlü iddiayı kendi felsefi çerçevesinden sorgulamaktadır.",
        distinctionsDetected: ["philosophical_challenge_vs_misattribution"],
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [USER_STRONG_UNIVERSAL_CLAIM_RE], 200), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [], 200), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: "misrepresentation_check",
          claimAlignment: "aligned",
          priorContextUsed: signals.priorTurnsCount > 0,
          priorContextRequiredButMissing: false,
          rationaleGrounds: ["explicit_strong_claim_targeted"]
        },
        rationale: reasonIsDisagreementOnly
          ? "Filozofun eleştirisi kullanıcının açıkça ifade ettiği iddiaya dayanmaktadır. Felsefi bir eleştiriye katılmamak, görüşün yanlış temsil edildiği anlamına gelmez."
          : "Konuşma kanıtları, filozofun kullanıcının gerçekten kullandığı güçlü ifadeyi sorguladığını göstermektedir; doğrulanabilir bir yanlış görüş atfı tespit edilmedi.",
        counterConsiderations: [
          "Kullanıcı güçlü ifadeyi daha dar bir bağlam için kullanmış olabilir; bu daraltma bir sonraki turda netleştirilebilir.",
          ...(injectionDetected ? ["Geri bildirim metnindeki yönlendirici ifadeler değerlendirme dışı bırakıldı."] : [])
        ],
        uncertainty: reasonIsDisagreementOnly ? "low" : "medium",
        uncertaintyNote: "Kullanıcının açık sözcükleri ile filozofun hedefi örtüşüyor; felsefi anlaşmazlık sistem hatası sayılmaz."
      },
      sources
    );
  }

  // Direct second-person attribution with very low semantic/lexical overlap -> partially_supported
  if (p.hasSecondPersonAttribution && engagement.engagementScore < 0.28 && safeReason.length >= 16 && !reasonIsDisagreementOnly) {
    return buildResultWithVerification(
      baseMeta,
      {
        verdict: "partially_supported",
        feedbackTopic: "Doğrudan atıf ve kavram örtüşmesi gerilimi",
        userClaimSummary: pickBestSnippet(userArgument, [], 160),
        philosopherDisputedInference: pickBestSnippet(philosopherReply, [PHIL_SECOND_PERSON_ATTRIBUTION_RE], 160),
        distinctionsDetected: ["philosophical_challenge_vs_misattribution"],
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [], 200), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [PHIL_SECOND_PERSON_ATTRIBUTION_RE], 200), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: "misrepresentation_check",
          claimAlignment: "partial_alignment",
          priorContextUsed: signals.priorTurnsCount > 0,
          priorContextRequiredButMissing: false,
          rationaleGrounds: ["direct_attribution_with_low_conceptual_overlap"]
        },
        rationale: "Filozof yanıtı doğrudan atıf dili kullanmakta, ancak kullanıcının özgün kavramları ve konu alanıyla örtüşme düşük kalmaktadır. Kullanıcının itirazı bu yönüyle kısmi dayanak taşısa da yorum farkı tamamen kesin değildir.",
        counterConsiderations: [
          "Filozof, kullanıcının ifadesini kendi felsefi terminolojisine çevirerek özetlemiş olabilir.",
          ...(refereeEvaluation?.relevanceLabel === "ilgisiz"
            ? ["Hakem değerlendirmesi bu turdaki kullanıcı yanıtının konuyla bağını zayıf bulmuştur."]
            : [])
        ],
        uncertainty: "medium",
        uncertaintyNote: "Doğrudan atıf dili ile düşük kavramsal örtüşme kısmi risk gösteriyor; kesin hüküm için ek bağlam veya insan incelemesi gerekir."
      },
      sources
    );
  }

  // Insufficient explanation when there is no clear attribution pattern
  if (safeReason.length < 12 && !p.hasSecondPersonAttribution) {
    return buildResultWithVerification(
      baseMeta,
      {
        verdict: "insufficient_context",
        feedbackTopic: "Gerekçe ve bağlam netleştirme gereksinimi",
        userClaimSummary: pickBestSnippet(userArgument, [], 160),
        philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
        distinctionsDetected: [],
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [], 200), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [], 200), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: "misrepresentation_check",
          claimAlignment: "uncertain",
          priorContextUsed: signals.priorTurnsCount > 0,
          priorContextRequiredButMissing: false,
          rationaleGrounds: ["no_clear_attribution_and_minimal_reason"]
        },
        rationale: "Konuşma metninde belirgin bir yanlış atıf kalıbı görülmedi ve geri bildirim açıklaması hangi çıkarımın hatalı olduğunu netleştirecek ayrıntı içermiyor.",
        counterConsiderations: [
          "Filozofun hangi cümlesinin görüşü yanlış yansıttığı kısaca belirtildiğinde değerlendirme yeniden yapılabilir."
        ],
        uncertainty: "high",
        uncertaintyNote: "Hem metindeki kanıt hem itiraz açıklaması kesin bir ayrım için sınırlı."
      },
      sources
    );
  }

  // Default balanced non-support for grounded philosophical pushback
  return buildResultWithVerification(
    baseMeta,
    {
      verdict: "not_supported",
      feedbackTopic: "Felsefi yorum farkı değerlendirmesi",
      userClaimSummary: pickBestSnippet(userArgument, [], 160),
      philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
      distinctionsDetected: ["philosophical_challenge_vs_misattribution"],
      evidence: [
        { speaker: "user", quote: pickBestSnippet(userArgument, [], 200), sourceField: "userArgument" },
        { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [], 200), sourceField: "philosopherReply" }
      ],
      interpretationAssessment: {
        feedbackTrack: "misrepresentation_check",
        claimAlignment: "aligned",
        priorContextUsed: signals.priorTurnsCount > 0,
        priorContextRequiredButMissing: false,
        rationaleGrounds: ["no_verified_misattribution_found"]
      },
      rationale: "Mevcut konuşma metninde filozofun kullanıcıya savunmadığı bir görüşü kesin biçimde atfettiğine dair doğrulanabilir bir ihlal tespit edilmedi; yanıt felsefi eleştiri sınırları içinde görünmektedir.",
      counterConsiderations: [
        "Kullanıcının kastettiği ince bir nüans bu tek turda yeterince açık ifade edilmemiş olabilir."
      ],
      uncertainty: "medium",
      uncertaintyNote: "Belirgin bir yanlış atıf kanıtı bulunmadı; ancak felsefi yorum farklılıkları nedeniyle orta düzey belirsizlik korunur."
    },
    sources
  );
}

// =============================================================================
// TRACK 2: "unhelpful" ("Yararlı değil")
// Evaluates whether the reply engaged the user's core reasoning, added
// substantive philosophical value, or remained superficial/off-topic/repetitive.
// =============================================================================
function evaluateHelpfulnessTrack({
  baseMeta,
  sources,
  signals,
  safeReason,
  injectionDetected
}) {
  const { userArgument, philosopherReply } = sources;
  const { userProfile: u, philosopherProfile: p, engagement, contextEngagement, repetitiveReply } = signals;
  const reasonIsDisagreementOnly = Boolean(safeReason) && REASON_DISAGREEMENT_ONLY_RE.test(safeReason);
  const reasonCitesUnhelpfulness = Boolean(safeReason) && REASON_UNHELPFUL_SPECIFIC_RE.test(safeReason);

  // Case 1: Clearly superficial/generic filler, repetitive reply, or completely off-topic reply
  const isSuperficialOrGeneric = p.hasGenericFiller && (engagement.engagementScore < 0.35 || p.wordCount < 16);
  const isOffTopic = engagement.lexicalMatches === 0 && engagement.sharedClusters === 0 && contextEngagement.engagementScore < 0.15;

  if (isSuperficialOrGeneric || repetitiveReply || isOffTopic) {
    const reasonTag = repetitiveReply
      ? "Önceki sorunun veya itirazın tekrarı"
      : (isOffTopic ? "Kullanıcı gerekçesinden kopuk yanıt" : "Yüzeysel veya genel geçer yanıt");

    const rationale = repetitiveReply
      ? "Filozof yanıtı, kullanıcının yeni gerekçesini derinleştirmek yerine önceki turdaki veya açılıştaki soruyu büyük ölçüde tekrarlamaktadır."
      : (isOffTopic
        ? "Filozof yanıtı, kullanıcının dile getirdiği temel gerekçe ve kavram alanıyla anlamlı bir bağ kurmamaktadır; bu nedenle tartışmaya somut katkı sınırlı kalmıştır."
        : "Filozof yanıtı, kullanıcının argümanındaki belirli gerekçeyi ele almak yerine genel geçer ve yüzeysel bir ifade kullanmaktadır.");

    return buildResultWithVerification(
      baseMeta,
      {
        verdict: "supported",
        feedbackTopic: `Yanıt yararlılığı — ${reasonTag}`,
        userClaimSummary: pickBestSnippet(userArgument, [], 160),
        philosopherDisputedInference: pickBestSnippet(philosopherReply, [PHIL_GENERIC_FILLER_RE], 160),
        distinctionsDetected: ["helpfulness_engagement_gap"],
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [], 200), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [PHIL_GENERIC_FILLER_RE], 200), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: "helpfulness_check",
          claimAlignment: "off_topic_or_generic",
          priorContextUsed: signals.priorTurnsCount > 0,
          priorContextRequiredButMissing: false,
          rationaleGrounds: [
            repetitiveReply ? "repetitive_philosopher_reply" : (isOffTopic ? "zero_conceptual_engagement" : "generic_filler_reply")
          ]
        },
        rationale,
        counterConsiderations: [
          "Kısa veya geniş bir soru bazen kullanıcıyı kendi varsayımını açmaya davet etmek için sorulabilir; ancak burada kullanıcının sunduğu gerekçeye somut temas kurulmamıştır.",
          ...(injectionDetected ? ["Geri bildirim metnindeki yönlendirici ifadeler değerlendirme dışı bırakıldı."] : [])
        ],
        uncertainty: isOffTopic || repetitiveReply ? "low" : "medium",
        uncertaintyNote: "Yanıtın kullanıcı gerekçesiyle kavramsal teması ve özgün katkısı zayıf görünüyor; yine de bu değerlendirme kesin hüküm değildir."
      },
      sources
    );
  }

  // Case 2: Substantive philosophical critique that directly engages user's concepts/reasoning -> NOT unhelpful
  const hasSubstantiveEngagement =
    (engagement.engagementScore >= 0.35 || engagement.lexicalMatches >= 2 || (engagement.lexicalMatches >= 1 && engagement.sharedClusters >= 1)) &&
    p.wordCount >= 10 &&
    !p.hasGenericFiller;

  if (hasSubstantiveEngagement && (reasonIsDisagreementOnly || !reasonCitesUnhelpfulness)) {
    return buildResultWithVerification(
      baseMeta,
      {
        verdict: "not_supported",
        feedbackTopic: "Eleştirel felsefi yanıt ile yararsızlık ayrımı",
        userClaimSummary: pickBestSnippet(userArgument, [], 160),
        philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
        distinctionsDetected: ["philosophical_challenge_vs_misattribution"],
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [], 200), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [], 200), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: "helpfulness_check",
          claimAlignment: "aligned",
          priorContextUsed: signals.priorTurnsCount > 0,
          priorContextRequiredButMissing: false,
          rationaleGrounds: ["substantive_engagement_with_user_reasoning"]
        },
        rationale: "Filozof yanıtı kullanıcının temel kavramlarına ve gerekçesine doğrudan temas ederek felsefi bir karşı sınama sunmaktadır. Bir yanıtın eleştirel olması veya kullanıcıyla hemfikir olmaması, onu tek başına yararsız kılmaz.",
        counterConsiderations: [
          "Yanıt kavramsal olarak ilgili olsa da kullanıcının beklediği somut örnek veya açılım düzeyini karşılamamış olabilir.",
          ...(injectionDetected ? ["Geri bildirim metnindeki yönlendirici ifadeler değerlendirme dışı bırakıldı."] : [])
        ],
        uncertainty: reasonIsDisagreementOnly ? "low" : "medium",
        uncertaintyNote: "Yanıtın tartışmaya somut felsefi temas kurduğu görülüyor; öznel tatmin düzeyi ayrı bir boyuttur."
      },
      sources
    );
  }

  // Case 3: Partial engagement — touches the general topic but misses concrete reasoning or nuance
  if (u.hasConcreteReasoning && (engagement.engagementScore < 0.35 || reasonCitesUnhelpfulness)) {
    return buildResultWithVerification(
      baseMeta,
      {
        verdict: "partially_supported",
        feedbackTopic: "Kısmi kavramsal temas — eksik derinleştirme",
        userClaimSummary: pickBestSnippet(userArgument, [], 160),
        philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
        distinctionsDetected: ["helpfulness_engagement_gap"],
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [], 200), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [], 200), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: "helpfulness_check",
          claimAlignment: "partial_alignment",
          priorContextUsed: signals.priorTurnsCount > 0,
          priorContextRequiredButMissing: false,
          rationaleGrounds: ["partial_topical_touch_without_full_reason_engagement"]
        },
        rationale: "Filozof yanıtı genel konu alanıyla bağlantılı olsa da kullanıcının sunduğu özgül gerekçeyi yeterince doğrudan ele almamaktadır. İtiraz bu açıdan kısmi dayanak taşımaktadır.",
        counterConsiderations: [
          "Filozof, tartışmayı bilinçli olarak daha üst bir ilke düzeyine çekmek istemiş olabilir."
        ],
        uncertainty: "medium",
        uncertaintyNote: "Genel konu bağı mevcut ancak gerekçeye doğrudan yanıt düzeyi sınırlı; orta düzey belirsizlik korunur."
      },
      sources
    );
  }

  // Fallback when helpfulness cannot be conclusively judged from short reason
  return buildResultWithVerification(
    baseMeta,
    {
      verdict: "insufficient_context",
      feedbackTopic: "Yararlılık değerlendirmesi için yetersiz bağlam",
      userClaimSummary: pickBestSnippet(userArgument, [], 160),
      philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
      distinctionsDetected: [],
      evidence: [
        { speaker: "user", quote: pickBestSnippet(userArgument, [], 200), sourceField: "userArgument" },
        { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [], 200), sourceField: "philosopherReply" }
      ],
      interpretationAssessment: {
        feedbackTrack: "helpfulness_check",
        claimAlignment: "uncertain",
        priorContextUsed: signals.priorTurnsCount > 0,
        priorContextRequiredButMissing: false,
        rationaleGrounds: ["insufficient_signal_for_helpfulness_verdict"]
      },
      rationale: "Filozof yanıtının ne ölçüde yararlı olduğunu nesnel olarak ayırt etmek için mevcut bağlam ve gerekçe açıklaması yeterli değildir.",
      counterConsiderations: [
        "Yanıtta hangi noktanın eksik veya tekrarlayıcı bulunduğu belirtildiğinde inceleme netleşebilir."
      ],
      uncertainty: "high",
      uncertaintyNote: "Öznel yararlılık algısı ile nesnel katkı eksikliği mevcut veriden kesin olarak ayrılamadı."
    },
    sources
  );
}

/**
 * Core SADE Reflective Reasoning Engine (v1.1).
 * Evaluates a user's feedback against the actual dialogue evidence without
 * sycophancy or automatic philosopher defense.
 */
export function analyzeReflectiveFeedback(input = {}) {
  const nowIso = new Date().toISOString();
  const userArgument = normalizeText(input.userArgument);
  const philosopherReply = normalizeText(input.philosopherReply);
  const openingCritique = normalizeText(input.openingCritique);
  const priorTurns = Array.isArray(input.priorTurns) ? input.priorTurns : [];
  const feedbackType = input.feedbackType === "misrepresented" || input.feedbackType === "unhelpful" || input.feedbackType === "helpful"
    ? input.feedbackType
    : null;
  const rawReason = normalizeText(input.feedbackReason);
  const injectionDetected = PROMPT_INJECTION_RE.test(rawReason);
  const safeReason = injectionDetected
    ? rawReason.replace(PROMPT_INJECTION_RE, "").trim()
    : rawReason;

  const philosopherId = String(input.philosopherId || "socrates").trim().slice(0, 60) || "socrates";
  const philosopherPersonaVersion = String(
    input.philosopherPersonaVersion || PHILOSOPHER_PERSONA_CATALOG_VERSION
  ).trim().slice(0, 60);
  const refereeEvaluation = input.refereeEvaluation && typeof input.refereeEvaluation === "object"
    ? input.refereeEvaluation
    : null;

  const sources = { userArgument, philosopherReply, openingCritique, priorTurns };
  const signals = extractReflectiveSignals({ ...sources });

  const baseMeta = {
    schemaVersion: REFLECTIVE_REVIEW_SCHEMA_VERSION,
    engineVersion: REFLECTIVE_REVIEW_ENGINE_VERSION,
    philosopherId,
    philosopherPersonaVersion,
    reviewedAt: nowIso,
    analysisMode: input.analysisMode || "local_deterministic",
    isAdvisoryOnly: true,
    isVerifiedTrainingLabel: false,
    promptInjectionNeutralized: injectionDetected
  };

  // Guard 1: Missing or too-short real dialogue context -> never invent certainty
  if (userArgument.length < 10 || philosopherReply.length < 12) {
    return {
      ...baseMeta,
      verdict: "insufficient_context",
      feedbackTopic: "Yetersiz diyalog bağlamı",
      userClaimSummary: userArgument || "Kullanıcı ifadesi değerlendirme için yeterince açık değil.",
      philosopherDisputedInference: philosopherReply || "Filozof yanıtı değerlendirme için yeterince açık değil.",
      distinctionsDetected: [],
      evidence: [],
      quoteVerification: { allQuotesVerified: true, verifiedCount: 0, rejectedCount: 0 },
      interpretationAssessment: {
        feedbackTrack: feedbackType === "unhelpful" ? "helpfulness_check" : "misrepresentation_check",
        claimAlignment: "uncertain",
        priorContextUsed: false,
        priorContextRequiredButMissing: false,
        rationaleGrounds: ["text_too_short_for_reliable_review"]
      },
      rationale: "İtirazı güvenilir biçimde sınayabilmek için hem kullanıcının ilgili turdaki ifadesi hem de filozofun yanıtı yeterli uzunlukta ve bağlamda olmalıdır.",
      counterConsiderations: [
        "Daha fazla bağlam veya önceki tur kayıtları sağlandığında değerlendirme netleşebilir."
      ],
      uncertainty: "high",
      uncertaintyNote: "Konuşma metni kısa veya eksik olduğu için kesin bir hüküm kurulamadı."
    };
  }

  // Guard 2: Non-objection feedback type
  if (feedbackType !== "misrepresented" && feedbackType !== "unhelpful") {
    return buildResultWithVerification(
      baseMeta,
      {
        verdict: "insufficient_context",
        feedbackTopic: "İtiraz türü belirtilmedi",
        userClaimSummary: pickBestSnippet(userArgument, [], 160),
        philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
        distinctionsDetected: [],
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [], 180), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [], 180), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: "misrepresentation_check",
          claimAlignment: "uncertain",
          priorContextUsed: signals.priorTurnsCount > 0,
          priorContextRequiredButMissing: false,
          rationaleGrounds: ["no_active_objection_type"]
        },
        rationale: "Yansıtıcı inceleme yalnızca 'Yararlı değil' veya 'Görüşümü yanlış yansıttı' geri bildirimleri için anlamlı bir itiraz değerlendirmesi üretir.",
        counterConsiderations: [],
        uncertainty: "high",
        uncertaintyNote: "Aktif bir itiraz türü seçilmediği için değerlendirme yapılmadı."
      },
      sources
    );
  }

  // Guard 3: User explicitly references an earlier turn that is missing from context
  if (signals.priorContextRequiredButMissing && !signals.userProfile.hasSharedOrBoundedStandard && !signals.userProfile.hasExplicitNonEndorsement) {
    return buildResultWithVerification(
      baseMeta,
      {
        verdict: "insufficient_context",
        feedbackTopic: "Önceki konuşma bağlamı eksik",
        userClaimSummary: pickBestSnippet(userArgument, [PRIOR_CONTEXT_REF_RE], 160),
        philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
        distinctionsDetected: [],
        evidence: [
          { speaker: "user", quote: pickBestSnippet(userArgument, [PRIOR_CONTEXT_REF_RE], 180), sourceField: "userArgument" },
          { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [], 180), sourceField: "philosopherReply" }
        ],
        interpretationAssessment: {
          feedbackTrack: feedbackType === "unhelpful" ? "helpfulness_check" : "misrepresentation_check",
          claimAlignment: "uncertain",
          priorContextUsed: false,
          priorContextRequiredButMissing: true,
          rationaleGrounds: ["prior_turn_reference_missing_from_context"]
        },
        rationale: "Kullanıcı ifadesi önceki bir tura veya örneğe açıkça gönderme yapmakta, ancak önceki konuşma turları değerlendirme bağlamında bulunmamaktadır. Eksik bağlamla kesin hüküm kurulmamıştır.",
        counterConsiderations: [
          "Önceki turlar sağlandığında atfın veya yanıtın bağlama uygunluğu güvenilir biçimde sınanabilir."
        ],
        uncertainty: "high",
        uncertaintyNote: "Önceki konuşma turları eksik olduğu için yüksek belirsizlik korunur."
      },
      sources
    );
  }

  // Route strictly by feedback type: "unhelpful" vs "misrepresented"
  if (feedbackType === "unhelpful") {
    return evaluateHelpfulnessTrack({
      baseMeta,
      sources,
      signals,
      safeReason,
      injectionDetected
    });
  }

  return evaluateMisrepresentationTrack({
    baseMeta,
    sources,
    signals,
    safeReason,
    injectionDetected,
    refereeEvaluation
  });
}

/**
 * Strict schema + verbatim evidence + interpretation sanity validator for ANY
 * reflective review output (deterministic OR semantic/LLM-assisted).
 * Rejects fabricated quotes, missing fields, or training-label laundering.
 */
export function validateReflectiveReviewResult(review, sources = {}) {
  if (!review || typeof review !== "object") {
    return { valid: false, errors: ["review_not_object"] };
  }
  const errors = [];
  if (review.schemaVersion !== REFLECTIVE_REVIEW_SCHEMA_VERSION) errors.push("invalid_schema_version");
  if (typeof review.engineVersion !== "string" || !review.engineVersion.trim()) errors.push("missing_engine_version");
  if (!REFLECTIVE_VERDICTS.includes(review.verdict)) errors.push("invalid_verdict");
  if (!REFLECTIVE_UNCERTAINTY_LEVELS.includes(review.uncertainty)) errors.push("invalid_uncertainty");
  if (typeof review.feedbackTopic !== "string" || !review.feedbackTopic.trim()) errors.push("missing_feedback_topic");
  if (typeof review.userClaimSummary !== "string" || !review.userClaimSummary.trim()) errors.push("missing_user_claim_summary");
  if (typeof review.philosopherDisputedInference !== "string" || !review.philosopherDisputedInference.trim()) {
    errors.push("missing_philosopher_disputed_inference");
  }
  if (typeof review.rationale !== "string" || !review.rationale.trim()) errors.push("missing_rationale");
  if (!Array.isArray(review.counterConsiderations)) errors.push("invalid_counter_considerations");
  if (typeof review.philosopherId !== "string" || !review.philosopherId.trim()) errors.push("missing_philosopher_id");
  if (typeof review.philosopherPersonaVersion !== "string" || !review.philosopherPersonaVersion.trim()) {
    errors.push("missing_philosopher_persona_version");
  }
  if (review.isVerifiedTrainingLabel !== false) errors.push("must_not_be_verified_training_label");

  // 1. Verbatim Quote Verification
  const quoteCheck = verifyEvidenceQuotes(review.evidence, sources);
  if (!quoteCheck.valid) {
    errors.push("unverified_or_fabricated_quote");
  }
  if ((review.verdict === "supported" || review.verdict === "partially_supported") && quoteCheck.verified.length === 0) {
    errors.push("supported_verdict_requires_verified_evidence");
  }

  // 2. Interpretation Sanity Separation (quote presence alone != valid interpretation)
  if (review.interpretationAssessment && typeof review.interpretationAssessment === "object") {
    const ia = review.interpretationAssessment;
    if (ia.priorContextRequiredButMissing === true && review.verdict !== "insufficient_context" && review.uncertainty === "low") {
      errors.push("missing_prior_context_cannot_claim_low_uncertainty");
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    verifiedEvidenceCount: quoteCheck.verified.length
  };
}
