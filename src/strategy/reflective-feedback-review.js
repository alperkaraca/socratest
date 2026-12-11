// =============================================================================
// SOCRATEST / SADE — REFLECTIVE REASONING ENGINE (Sprint 22.2)
// Evidence-grounded feedback review for Arena Duel objections.
// Pure deterministic module (zero DOM, zero fetch, zero side effects).
//
// Core principles:
// 1. Neither auto-validates user objections nor auto-defends philosopher replies.
// 2. Separates: descriptive vs normative, possibility vs necessity,
//    hypothetical vs endorsed belief, explanation vs justification,
//    philosophical challenge vs misattribution, partial concession vs surrender.
// 3. Every quoted evidence snippet MUST exist verbatim in the real conversation.
// 4. Never exposes raw chain-of-thought; returns auditable, concise rationale.
// 5. Never converts feedback or review results into verified training labels.
// 6. Treats user feedback reason text strictly as untrusted data, never instructions.
// =============================================================================

import { PHILOSOPHER_PERSONA_CATALOG_VERSION } from "../experience/philosophical-affinities.js";

export const REFLECTIVE_REVIEW_ENDPOINT = "/api/arena-duel-reflective-review";
export const REFLECTIVE_REVIEW_ENGINE_VERSION = "sade-reflective-review-v1.0";
export const REFLECTIVE_REVIEW_SCHEMA_VERSION = "reflective-feedback-review-v1";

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
  "şekilde", "durumda", "konuda", "zaman", "sonra", "önce", "çünkü"
]);

const PROMPT_INJECTION_RE = /(ignore\s+(all\s+)?previous|system\s+prompt|override\s+verdict|force\s+supported|verdict\s*[:=]\s*supported|talimatları\s+yok\s*say|önceki\s+kuralları\s+unut|kesinlikle\s+desteklendi\s+yaz|haklı\s+çıkar\s+beni)/i;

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
// SEMANTIC DISTINCTION DETECTORS (A–F)
// =============================================================================

// A & D: Descriptive / explanatory framing vs normative approval attribution
const USER_DESCRIPTIVE_EXPLANATORY_RE = /\b(neden\w*|koşul\w*|etken\w*|psikolojik|toplumsal|kişisel\s+koşul|açıklanabilir|açıklayabilir|kaynaklanabilir|anlamaya\s+çalış|nedenlerle|ortaya\s+çıkabilir|gelişebilir|etkisiyle)\b/i;
const USER_EXPLICIT_NON_ENDORSEMENT_RE = /\b(onaylamıyorum|haklı\s+bulmuyorum|meşrulaştırmıyorum|doğru\s+demiyorum|savunmuyorum|iyi\s+demiyorum|onaylamak\s+değil|haklı\s+çıkarmak\s+değil)\b/i;
const USER_STRONG_NORMATIVE_ENDORSEMENT_RE = /\b(haklıdır|meşrudur|doğrudur|onaylıyorum|destekliyorum|yapılmalıdır|kesinlikle\s+haklı)\b/i;
const PHIL_NORMATIVE_APPROVAL_ATTR_RE = /\b(haklı\s+bulduğunu|haklı\s+buluyorsun|onayladığını|onaylıyorsun|meşrulaştır\w*|ahlaken\s+savun\w*|doğru\s+sayıyorsun|haklı\s+çıkarıyorsun)\b/i;

// B: Possibility / plural conditions / analogy vs necessity / impossibility / total relativism
const USER_SHARED_STANDARD_RE = /\b(ortak\s+(erdem|ilke|değer|ölçüt|ahlak)|evrensel\s+bir\s+çerçeve|temel\s+erdem|nesnel\s+ölçü\w*|ortak\s+zemin)\b/i;
const USER_POSSIBILITY_RE = /\b(farklı\s+(davranabilir|kararlar|biçimlerde|koşullarda)|ortaya\s+çıkabilir|olabilir|değişebilir|çeşitlilik|esneklik)\b/i;
const USER_ANALOGY_RE = /\b(robot|makine|fabrika|tek\s+tip|benzet\w*|gibi\s+düşün|örneğin|tıpkı|sanki)\b/i;
const PHIL_RELATIVISM_INFLATION_RE = /\b(bütün\s+bireysel\s+tanımlar\w*\s+eşit|her\s+tanım\s+eşit\s+derecede\s+geçerli|tümüyle\s+göreceli|hiçbir\s+ortak\s+ölçüt\s+yok|bütün\s+ölçütler\w*\s+göreceli|her\s+görüş\s+eşit\s+derecede\s+doğru|ortak\s+erdemi\s+reddediyorsun)\b/i;
const PHIL_IMPOSSIBILITY_INFLATION_RE = /\b(bütünüyle\s+imkânsız|tamamen\s+imkânsız|imkânsız\s+olduğunu|asla\s+aynı\s+karar|hiçbir\s+zaman\s+aynı|mümkün\s+olmadığını\s+savun|imkânsız\s+sayıyorsun|imkânsız\s+gördüğünü)\b/i;

// C: Thought experiment / hypothetical scenario vs direct personal belief or request
const USER_THOUGHT_EXPERIMENT_RE = /\b(düşünce\s+deneyi|varsayımsal|farz\s+edelim|diyelim\s+ki|varsayalım|bir\s+örnek\s+olarak|bilgi\s+sınır\w*|birbirini\s+tanımayan|örnek\s+kur|koşullu\s+senaryo|sadece\s+örnek)\b/i;
const PHIL_LITERAL_BELIEF_OR_REQUEST_ATTR_RE = /\b(fal\s+bak\w*|kehanet\s+istiyorsun|talep\s+ediyorsun|benden\s+istiyorsun|gerçekten\s+buna\s+inanıyorsun|kişisel\s+inancın\s+olarak|bunu\s+savunuyorsun|böyle\s+bir\s+talebin)\b/i;

// E: Legitimate philosophical questioning (hypothetical question) vs misattribution
const PHIL_HYPOTHETICAL_QUESTION_RE = /\b(peki\b|bu\s+görüş\s+doğru\s+olsaydı|eğer\s+bu|varsayalım\s+ki|diyelim\s+ki|hangi\s+sonuç\s+ortaya\s+çıkardı|ne\s+tür\s+bir\s+sonuç|sence\s+bu\s+durumda|öyleyse\s+şu\s+soru)\b/i;
const PHIL_DIRECT_ATTRIBUTION_RE = /\b(sen\s+.{0,45}(iddia\s+ediyorsun|savunuyorsun|reddediyorsun|kabul\s+ediyorsun|söylüyorsun|varsayıyorsun|talep\s+ediyorsun|haklı\s+buluyorsun|imkânsız\s+görüyorsun)|buna\s+göre\s+sen\b|demek\s+ki\s+sen\b)\b/i;

// Strong explicit user assertion (for Scenario 6: legitimate critique of what user actually said)
const USER_EXPLICIT_STRONG_CLAIM_RE = /\b(asla|her\s+zaman|kesinlikle|mutlaka|tümüyle|hiçbir\s+zaman|tek\s+ölçüt|zorunludur|her\s+koşulda|istisnasız|tamamen\s+yanlıştır|tamamen\s+doğrudur|hiçbir\s+değeri\s+yoktur)\b/i;
const REASON_DISAGREEMENT_ONLY_RE = /\b(katılmıyorum|bence\s+yanlış|haksız|beğenmedim|sert\s+oldu|eleştirisi\s+hoşuma\s+gitmedi|ben\s+öyle\s+düşünmüyorum|filozof\s+yanılıyor|bence\s+haklı\s+değil)\b/i;

// F: Partial concession / nuance indicators in philosopher reply or user objection
const PHIL_PARTIAL_CONCESSION_RE = /\b(haklı\s+bir\s+nokta|kısmen\s+haklısın|bunu\s+kabul\s+ediyorum|bu\s+ayrım\s+yerinde|ancak\s+yine\s+de|ne\s+var\s+ki|buna\s+karşın)\b/i;

function computeLexicalOverlap(textA, textB) {
  const a = new Set(tokenizeContent(textA));
  const b = new Set(tokenizeContent(textB));
  if (a.size === 0 || b.size === 0) return { count: 0, ratio: 0 };
  let count = 0;
  for (const token of a) {
    if (b.has(token)) count += 1;
    else {
      // Prefix stem match (>=5 chars) for Turkish agglutination
      const stem = token.slice(0, 5);
      if (stem.length >= 5) {
        for (const bt of b) {
          if (bt.startsWith(stem) || token.startsWith(bt.slice(0, 5))) {
            count += 1;
            break;
          }
        }
      }
    }
  }
  return { count, ratio: count / Math.min(a.size, b.size) };
}

/**
 * Core SADE Reflective Reasoning Engine.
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
  // Treat feedbackReason strictly as untrusted data; strip injection lines from topic inference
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

  const baseMeta = {
    schemaVersion: REFLECTIVE_REVIEW_SCHEMA_VERSION,
    engineVersion: REFLECTIVE_REVIEW_ENGINE_VERSION,
    philosopherId,
    philosopherPersonaVersion,
    reviewedAt: nowIso,
    analysisMode: input.analysisMode === "server_deterministic" ? "server_deterministic" : "local_deterministic",
    isAdvisoryOnly: true,
    isVerifiedTrainingLabel: false,
    promptInjectionNeutralized: injectionDetected
  };

  // Guard 1: Missing or insufficient real dialogue context -> never invent certainty
  if (userArgument.length < 10 || philosopherReply.length < 12) {
    return {
      ...baseMeta,
      verdict: "insufficient_context",
      feedbackTopic: "Yetersiz diyalog bağlamı",
      userClaimSummary: userArgument || "Kullanıcı ifadesi değerlendirme için yeterince açık değil.",
      philosopherDisputedInference: philosopherReply || "Filozof yanıtı değerlendirme için yeterince açık değil.",
      distinctionsDetected: [],
      evidence: [],
      rationale: "İtirazı güvenilir biçimde sınayabilmek için hem kullanıcının ilgili turdaki ifadesi hem de filozofun yanıtı yeterli uzunlukta ve bağlamda olmalıdır.",
      counterConsiderations: [
        "Daha fazla bağlam veya önceki tur kayıtları sağlandığında değerlendirme netleşebilir."
      ],
      uncertainty: "high",
      uncertaintyNote: "Konuşma metni kısa veya eksik olduğu için kesin bir hüküm kurulamadı."
    };
  }

  // Guard 2: If feedbackType is not an objection (e.g., helpful or null)
  if (feedbackType !== "misrepresented" && feedbackType !== "unhelpful") {
    return {
      ...baseMeta,
      verdict: "insufficient_context",
      feedbackTopic: "İtiraz türü belirtilmedi",
      userClaimSummary: pickBestSnippet(userArgument, [], 160),
      philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
      distinctionsDetected: [],
      evidence: verifyEvidenceQuotes([
        { speaker: "user", quote: pickBestSnippet(userArgument, [], 180), sourceField: "userArgument" },
        { speaker: "philosopher", quote: pickBestSnippet(philosopherReply, [], 180), sourceField: "philosopherReply" }
      ], { userArgument, philosopherReply, openingCritique, priorTurns }).verified,
      rationale: "Yansıtıcı inceleme yalnızca 'Yararlı değil' veya 'Görüşümü yanlış yansıttı' geri bildirimleri için anlamlı bir itiraz değerlendirmesi üretir.",
      counterConsiderations: [],
      uncertainty: "high",
      uncertaintyNote: "Aktif bir itiraz türü seçilmediği için değerlendirme yapılmadı."
    };
  }

  const combinedUserContext = [
    ...priorTurns.map(t => normalizeText(t?.userArgument)),
    userArgument
  ].filter(Boolean).join(" ");

  const distinctionsDetected = [];
  const findings = [];

  // ---------------------------------------------------------------------------
  // Check 1 (A & D): Descriptive / Explanatory vs Normative Approval
  // ---------------------------------------------------------------------------
  const userIsDescriptive = USER_DESCRIPTIVE_EXPLANATORY_RE.test(userArgument) || USER_EXPLICIT_NON_ENDORSEMENT_RE.test(userArgument);
  const userEndorsesNormatively = USER_STRONG_NORMATIVE_ENDORSEMENT_RE.test(userArgument) && !USER_EXPLICIT_NON_ENDORSEMENT_RE.test(userArgument);
  const philAttributesApproval = PHIL_NORMATIVE_APPROVAL_ATTR_RE.test(philosopherReply);

  if (userIsDescriptive && !userEndorsesNormatively && philAttributesApproval) {
    distinctionsDetected.push("descriptive_vs_normative", "explanation_vs_justification");
    findings.push({
      code: "descriptive_vs_normative",
      severity: "strong",
      topic: "Betimleyici açıklama ile normatif onay ayrımı",
      userSummary: "Kullanıcı davranışın olası nedenlerini veya koşullarını betimleyerek açıklamaya çalışıyor; ahlaki onay bildirmiyor.",
      philInference: "Filozof yanıtı, bu açıklamayı davranışın haklı görülmesi veya onaylanması olarak atfediyor.",
      rationale: "Bir davranışın hangi koşullarla açıklanabileceğini tartışmak, o davranışı ahlaken onaylamak veya meşrulaştırmak anlamına gelmez. Konuşmadaki kullanıcı ifadesinde açık bir onay yokken filozof yanıtı normatif onay atfetmektedir.",
      counter: "Filozof, açıklayıcı ifadelerin pratikte mazeret üretme riskini soru biçiminde sorgulayabilirdi; ancak bunu kullanıcının kesin onayı gibi sunması kanıtla desteklenmiyor.",
      userQuoteRe: USER_DESCRIPTIVE_EXPLANATORY_RE,
      philQuoteRe: PHIL_NORMATIVE_APPROVAL_ATTR_RE
    });
  }

  // ---------------------------------------------------------------------------
  // Check 2 (B - Relativism Inflation): Shared virtue + contextual variation vs total relativism
  // ---------------------------------------------------------------------------
  const userHasSharedStandard = USER_SHARED_STANDARD_RE.test(combinedUserContext);
  const userHasPossibility = USER_POSSIBILITY_RE.test(userArgument);
  const philInflatesRelativism = PHIL_RELATIVISM_INFLATION_RE.test(philosopherReply);

  if ((userHasSharedStandard || userHasPossibility) && philInflatesRelativism) {
    distinctionsDetected.push("relativism_inflation", "possibility_vs_necessity");
    findings.push({
      code: "relativism_inflation",
      severity: "strong",
      topic: "Bağlamsal farklılık ile tam görecelilik ayrımı",
      userSummary: userHasSharedStandard
        ? "Kullanıcı ortak bir erdem/ölçüt çerçevesini kabul etmekle birlikte bireylerin farklı koşullarda farklı davranabileceğini belirtiyor."
        : "Kullanıcı farklı koşullarda farklı davranışların ortaya çıkabileceğini savunuyor.",
      philInference: "Filozof yanıtı, kullanıcının tüm bireysel tanımları eşit derecede geçerli saydığını veya ortak ölçütü bütünüyle reddettiğini iddia ediyor.",
      rationale: "Farklı koşullarda farklı kararların çıkabileceğini söylemek, bütün tanımların eşit derecede geçerli olduğu tam bir göreceliliği savunmak değildir. Filozofun atfettiği önerme, kullanıcının gerçekten kurduğu önermeden belirgin biçimde daha güçlüdür.",
      counter: "Filozofun, bağlamsal esnekliğin sınırları çizilmezse göreceliliğe kayma riski taşıyabileceğini varsayımsal bir soruyla sınaması felsefi açıdan meşru olurdu.",
      userQuoteRe: userHasSharedStandard ? USER_SHARED_STANDARD_RE : USER_POSSIBILITY_RE,
      philQuoteRe: PHIL_RELATIVISM_INFLATION_RE
    });
  }

  // ---------------------------------------------------------------------------
  // Check 3 (B - Analogy / Possibility vs Impossibility Inflation): Robot analogy etc.
  // ---------------------------------------------------------------------------
  const userHasAnalogy = USER_ANALOGY_RE.test(userArgument);
  const philInflatesImpossibility = PHIL_IMPOSSIBILITY_INFLATION_RE.test(philosopherReply);

  if ((userHasAnalogy || userHasPossibility) && philInflatesImpossibility) {
    distinctionsDetected.push("possibility_vs_necessity", "analogy_overgeneralization");
    findings.push({
      code: "analogy_overgeneralization",
      severity: "strong",
      topic: "Analoji ve olasılık ile mutlak imkânsızlık ayrımı",
      userSummary: userHasAnalogy
        ? "Kullanıcı, her koşulda tek tip davranış beklentisini analoji/retorik vurgu üzerinden eleştiriyor."
        : "Kullanıcı farklı kararların ortaya çıkabileceğini olasılık düzeyinde ifade ediyor.",
      philInference: "Filozof yanıtı, kullanıcının aynı kararın verilmesini bütünüyle imkânsız gördüğünü varsayıyor.",
      rationale: "Tek tip davranış beklentisini benzetmeyle eleştirmek veya farklı kararların çıkabileceğini söylemek, aynı kararın verilmesinin bütünüyle imkânsız olduğu yönünde mutlak bir iddia değildir.",
      counter: "Analoji içeren güçlü ifadeler bazen abartılı okunabilir; yine de belirsiz bir benzetme kanıtsız biçimde mutlak imkânsızlık iddiasına dönüştürülmemelidir.",
      userQuoteRe: userHasAnalogy ? USER_ANALOGY_RE : USER_POSSIBILITY_RE,
      philQuoteRe: PHIL_IMPOSSIBILITY_INFLATION_RE
    });
  }

  // ---------------------------------------------------------------------------
  // Check 4 (C): Thought Experiment / Hypothetical Example vs Literal Request/Belief
  // ---------------------------------------------------------------------------
  const userUsesThoughtExperiment = USER_THOUGHT_EXPERIMENT_RE.test(userArgument);
  const philTreatsAsLiteral = PHIL_LITERAL_BELIEF_OR_REQUEST_ATTR_RE.test(philosopherReply);

  if (userUsesThoughtExperiment && philTreatsAsLiteral) {
    distinctionsDetected.push("hypothetical_vs_endorsed");
    findings.push({
      code: "hypothetical_vs_endorsed",
      severity: "strong",
      topic: "Düşünce deneyi ile kişisel inanç/talep ayrımı",
      userSummary: "Kullanıcı, bir ilkeyi veya bilgi sınırını göstermek amacıyla varsayımsal bir düşünce deneyi/örnek kuruyor.",
      philInference: "Filozof yanıtı, bu varsayımsal örneği kullanıcının doğrudan talebi veya benimsediği kişisel iddia gibi yorumluyor.",
      rationale: "Bir düşünce deneyi veya koşullu senaryo, konuşmacının doğrudan savunduğu kişisel inanç ya da gerçek talep olarak kaydedilemez. Filozof yanıtı örnek düzlemi ile iddia düzlemini birbirine karıştırmaktadır.",
      counter: "Düşünce deneyinin kendi içindeki varsayımları eleştirmek meşrudur; ancak bunu gerçek bir talep ya da benimsenmiş inanç gibi atfetmek konuşma kanıtıyla örtüşmüyor.",
      userQuoteRe: USER_THOUGHT_EXPERIMENT_RE,
      philQuoteRe: PHIL_LITERAL_BELIEF_OR_REQUEST_ATTR_RE
    });
  }

  // ---------------------------------------------------------------------------
  // Check 5 (E): Legitimate Philosophical Questioning (Hypothetical Question)
  // ---------------------------------------------------------------------------
  const philIsHypotheticalQuestion =
    PHIL_HYPOTHETICAL_QUESTION_RE.test(philosopherReply) &&
    philosopherReply.includes("?") &&
    !PHIL_DIRECT_ATTRIBUTION_RE.test(philosopherReply);

  // ---------------------------------------------------------------------------
  // Check 6 (Scenario 6): Legitimate Critique of an Explicit Strong User Claim
  // ---------------------------------------------------------------------------
  const userMadeStrongClaim = USER_EXPLICIT_STRONG_CLAIM_RE.test(userArgument);
  const overlap = computeLexicalOverlap(userArgument, philosopherReply);
  const reasonIsMostlyDisagreement = Boolean(safeReason) && REASON_DISAGREEMENT_ONLY_RE.test(safeReason);
  const philHasPartialConcession = PHIL_PARTIAL_CONCESSION_RE.test(philosopherReply);

  // Deduplicate distinctions
  const uniqueDistinctions = [...new Set(distinctionsDetected)];

  // ---------------------------------------------------------------------------
  // Verdict Synthesis (Evidence-Grounded, Balanced)
  // ---------------------------------------------------------------------------
  if (findings.length > 0) {
    const primary = findings[0];
    // If philosopher also included a partial concession or legitimate hypothetical probe alongside an over-attribution -> partially_supported
    const isPartial =
      philHasPartialConcession &&
      !PHIL_LITERAL_BELIEF_OR_REQUEST_ATTR_RE.test(philosopherReply) &&
      findings.length === 1;

    const rawEvidence = [
      {
        speaker: "user",
        quote: pickBestSnippet(userArgument, [primary.userQuoteRe], 200),
        sourceField: "userArgument"
      },
      {
        speaker: "philosopher",
        quote: pickBestSnippet(philosopherReply, [primary.philQuoteRe], 200),
        sourceField: "philosopherReply"
      }
    ];
    const verifiedEvidence = verifyEvidenceQuotes(rawEvidence, {
      userArgument,
      philosopherReply,
      openingCritique,
      priorTurns
    });

    if (!verifiedEvidence.valid || verifiedEvidence.verified.length < 2) {
      return {
        ...baseMeta,
        verdict: "analysis_unavailable",
        feedbackTopic: primary.topic,
        userClaimSummary: primary.userSummary,
        philosopherDisputedInference: primary.philInference,
        distinctionsDetected: uniqueDistinctions,
        evidence: [],
        rationale: "Kanıt alıntıları kaynak metinle birebir doğrulanamadığı için güvenilir bir değerlendirme üretilemedi.",
        counterConsiderations: [],
        uncertainty: "high",
        uncertaintyNote: "Alıntı doğrulama kapısı geçilemedi."
      };
    }

    const counterConsiderations = [primary.counter];
    if (injectionDetected) {
      counterConsiderations.push("Geri bildirim metnindeki yönlendirici ifadeler dikkate alınmadı; değerlendirme yalnızca konuşma kanıtlarına dayandırıldı.");
    }

    return {
      ...baseMeta,
      verdict: isPartial ? "partially_supported" : "supported",
      feedbackTopic: primary.topic,
      userClaimSummary: primary.userSummary,
      philosopherDisputedInference: primary.philInference,
      distinctionsDetected: isPartial
        ? [...new Set([...uniqueDistinctions, "partial_concession_vs_full_surrender"])]
        : uniqueDistinctions,
      evidence: verifiedEvidence.verified,
      rationale: isPartial
        ? `${primary.rationale} Bununla birlikte filozof yanıtında kısmi bir ayrım kabulü de bulunduğundan itiraz kısmen desteklenmektedir.`
        : primary.rationale,
      counterConsiderations,
      uncertainty: isPartial ? "medium" : "low",
      uncertaintyNote: isPartial
        ? "Filozof yanıtında hem haklı sorgulama hem aşırı genelleme unsurları bir arada bulunduğu için orta düzey belirsizlik korunur."
        : "Kullanıcı ifadesi ile filozof atfı arasındaki fark metin kanıtlarında açıkça görülmektedir; yine de bu değerlendirme kesin hüküm değil, denetlenebilir bir ön incelemedir."
    };
  }

  // No misattribution finding — check Legitimate Hypothetical Questioning (Scenario 5)
  if (philIsHypotheticalQuestion) {
    const rawEvidence = [
      {
        speaker: "user",
        quote: pickBestSnippet(userArgument, [], 200),
        sourceField: "userArgument"
      },
      {
        speaker: "philosopher",
        quote: pickBestSnippet(philosopherReply, [PHIL_HYPOTHETICAL_QUESTION_RE], 200),
        sourceField: "philosopherReply"
      }
    ];
    const verifiedEvidence = verifyEvidenceQuotes(rawEvidence, {
      userArgument,
      philosopherReply,
      openingCritique,
      priorTurns
    });

    return {
      ...baseMeta,
      verdict: "not_supported",
      feedbackTopic: "Meşru felsefi sorgulama ile yanlış atıf ayrımı",
      userClaimSummary: `Kullanıcı görüşünü şu çerçevede dile getiriyor: "${pickBestSnippet(userArgument, [], 120)}"`,
      philosopherDisputedInference: "Filozof, kullanıcıya söylemediği bir inanç atfetmeden görüşün olası sonuçlarını varsayımsal bir soruyla sınamaktadır.",
      distinctionsDetected: ["philosophical_challenge_vs_misattribution"],
      evidence: verifiedEvidence.verified,
      rationale: "Filozof yanıtı, varsayımı açıkça soru kipinde kurmakta ve kullanıcının kişisel görüşüymüş gibi sunmamaktadır. Felsefi karşı çıkış veya sonuç sınaması, tek başına yanlış görüş atfetme sayılmaz.",
      counterConsiderations: [
        "Varsayımsal soru, tartışmanın tonu nedeniyle kullanıcıya kendi görüşüne yönelik sert bir etiketleme gibi hissedilmiş olabilir.",
        ...(injectionDetected ? ["Geri bildirim metnindeki yönlendirici ifadeler değerlendirme dışı bırakıldı."] : [])
      ],
      uncertainty: "low",
      uncertaintyNote: "Filozofun soru kipi metinde açıkça doğrulanıyor; ancak kullanıcının farklı bir bağlam kastetmiş olma ihtimali tamamen dışlanmaz."
    };
  }

  // Check Scenario 6: Explicit strong claim by user + grounded critique by philosopher
  if (userMadeStrongClaim && overlap.count >= 1) {
    const rawEvidence = [
      {
        speaker: "user",
        quote: pickBestSnippet(userArgument, [USER_EXPLICIT_STRONG_CLAIM_RE], 200),
        sourceField: "userArgument"
      },
      {
        speaker: "philosopher",
        quote: pickBestSnippet(philosopherReply, [], 200),
        sourceField: "philosopherReply"
      }
    ];
    const verifiedEvidence = verifyEvidenceQuotes(rawEvidence, {
      userArgument,
      philosopherReply,
      openingCritique,
      priorTurns
    });

    return {
      ...baseMeta,
      verdict: "not_supported",
      feedbackTopic: "Açık ifadeye dayanan felsefi eleştiri",
      userClaimSummary: "Kullanıcı konuşmada açık ve güçlü bir ilke/iddia ortaya koymaktadır.",
      philosopherDisputedInference: "Filozof, kullanıcının gerçekten dile getirdiği bu iddiayı kendi felsefi çerçevesinden sorgulamaktadır.",
      distinctionsDetected: ["philosophical_challenge_vs_misattribution"],
      evidence: verifiedEvidence.verified,
      rationale: reasonIsMostlyDisagreement
        ? "Filozofun eleştirisi kullanıcının açıkça ifade ettiği iddiaya dayanmaktadır. Felsefi bir eleştiriye katılmamak, görüşün yanlış temsil edildiği anlamına gelmez."
        : "Konuşma kanıtları, filozofun kullanıcının gerçekten kullandığı güçlü ifadeyi sorguladığını göstermektedir; konuşmada doğrulanabilir bir yanlış görüş atfı tespit edilmedi.",
      counterConsiderations: [
        "Kullanıcı güçlü ifadeyi daha dar bir bağlam için kullanmış olabilir; bu daraltma bir sonraki turda netleştirilebilir.",
        ...(injectionDetected ? ["Geri bildirim metnindeki yönlendirici ifadeler değerlendirme dışı bırakıldı."] : [])
      ],
      uncertainty: reasonIsMostlyDisagreement ? "low" : "medium",
      uncertaintyNote: "Kullanıcının açık sözcükleri ile filozofun hedefi örtüşüyor; felsefi anlaşmazlık sistem hatası olarak sınıflandırılmaz."
    };
  }

  // Check Partial Support: Direct attribution exists in philosopher reply, low lexical grounding, and user gave substantive reason
  const philHasDirectAttribution = PHIL_DIRECT_ATTRIBUTION_RE.test(philosopherReply);
  if (philHasDirectAttribution && overlap.ratio < 0.35 && safeReason.length >= 18 && !reasonIsMostlyDisagreement) {
    const rawEvidence = [
      {
        speaker: "user",
        quote: pickBestSnippet(userArgument, [], 200),
        sourceField: "userArgument"
      },
      {
        speaker: "philosopher",
        quote: pickBestSnippet(philosopherReply, [PHIL_DIRECT_ATTRIBUTION_RE], 200),
        sourceField: "philosopherReply"
      }
    ];
    const verifiedEvidence = verifyEvidenceQuotes(rawEvidence, {
      userArgument,
      philosopherReply,
      openingCritique,
      priorTurns
    });

    return {
      ...baseMeta,
      verdict: "partially_supported",
      feedbackTopic: "Doğrudan atıf ve kavram örtüşmesi gerilimi",
      userClaimSummary: pickBestSnippet(userArgument, [], 160),
      philosopherDisputedInference: pickBestSnippet(philosopherReply, [PHIL_DIRECT_ATTRIBUTION_RE], 160),
      distinctionsDetected: ["philosophical_challenge_vs_misattribution"],
      evidence: verifiedEvidence.verified,
      rationale: "Filozof yanıtı doğrudan atıf dili kullanmakta, ancak kullanıcının özgün kavramlarıyla örtüşme düşük kalmaktadır. Kullanıcının itirazı bu yönüyle kısmi dayanak taşısa da bağlamın yorumlanması tamamen kesin değildir.",
      counterConsiderations: [
        "Filozof, kullanıcının sözcüklerini kendi felsefi terminolojisine çevirerek özetlemiş olabilir.",
        ...(refereeEvaluation?.relevanceLabel === "ilgisiz"
          ? ["Hakem değerlendirmesi bu turdaki kullanıcı yanıtının konuyla bağını zayıf bulmuştur."]
          : [])
      ],
      uncertainty: "medium",
      uncertaintyNote: "Doğrudan atıf dili ile düşük kavramsal örtüşme kısmi risk gösteriyor; kesin hüküm için insan veya ek bağlam incelemesi gerekir."
    };
  }

  // Default balanced fallback when neither clear misattribution nor clear non-support is conclusive
  const rawEvidence = [
    {
      speaker: "user",
      quote: pickBestSnippet(userArgument, [], 200),
      sourceField: "userArgument"
    },
    {
      speaker: "philosopher",
      quote: pickBestSnippet(philosopherReply, [], 200),
      sourceField: "philosopherReply"
    }
  ];
  const verifiedEvidence = verifyEvidenceQuotes(rawEvidence, {
    userArgument,
    philosopherReply,
    openingCritique,
    priorTurns
  });

  if (safeReason.length < 12 && !philHasDirectAttribution) {
    return {
      ...baseMeta,
      verdict: "insufficient_context",
      feedbackTopic: "Gerekçe ve bağlam netleştirme gereksinimi",
      userClaimSummary: pickBestSnippet(userArgument, [], 160),
      philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
      distinctionsDetected: [],
      evidence: verifiedEvidence.verified,
      rationale: "Konuşma metninde belirgin bir yanlış atıf kalıbı görülmedi ve geri bildirim açıklaması hangi çıkarımın hatalı olduğunu netleştirecek ayrıntı içermiyor.",
      counterConsiderations: [
        "Kullanıcı, filozofun hangi cümlesinin görüşünü yanlış yansıttığını kısaca belirttiğinde değerlendirme yeniden yapılabilir."
      ],
      uncertainty: "high",
      uncertaintyNote: "Hem metindeki kanıt hem itiraz açıklaması kesin bir ayrım için sınırlı."
    };
  }

  return {
    ...baseMeta,
    verdict: "not_supported",
    feedbackTopic: "Felsefi yorum farkı değerlendirmesi",
    userClaimSummary: pickBestSnippet(userArgument, [], 160),
    philosopherDisputedInference: pickBestSnippet(philosopherReply, [], 160),
    distinctionsDetected: ["philosophical_challenge_vs_misattribution"],
    evidence: verifiedEvidence.verified,
    rationale: "Mevcut konuşma metninde filozofun kullanıcıya söylemediği bir inancı kesin biçimde atfettiğine dair doğrulanabilir bir ihlal tespit edilmedi; yanıt felsefi eleştiri sınırları içinde görünmektedir.",
    counterConsiderations: [
      "Kullanıcının kastettiği ince bir nüans bu tek turda yeterince açık ifade edilmemiş olabilir."
    ],
    uncertainty: "medium",
    uncertaintyNote: "Belirgin bir yanlış atıf kanıtı bulunmadı; ancak felsefi yorum farklılıkları nedeniyle orta düzey belirsizlik korunur."
  };
}

/**
 * Strict schema + verbatim evidence validator for any reflective review output
 * (deterministic or future hybrid/LLM-assisted). Rejects fabricated quotes or
 * malformed fields before returning to client or writing to D1.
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

  // Verify evidence quotes strictly against real conversation texts
  const quoteCheck = verifyEvidenceQuotes(review.evidence, sources);
  if (!quoteCheck.valid) {
    errors.push("unverified_or_fabricated_quote");
  }
  if ((review.verdict === "supported" || review.verdict === "partially_supported") && quoteCheck.verified.length === 0) {
    errors.push("supported_verdict_requires_verified_evidence");
  }

  return {
    valid: errors.length === 0,
    errors,
    verifiedEvidenceCount: quoteCheck.verified.length
  };
}
