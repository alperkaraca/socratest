// =============================================================================
// SOCRATEST / SADE — CORRECTIVE DIALOGUE ENGINE (Sprint 22.3)
// Evidence-Grounded Self-Correction Without Persona Surrender
// Pure domain-independent engine (zero DOM / zero fetch / zero storage)
// Ready for future SADE Core extraction.
// =============================================================================

import {
  PHILOSOPHER_PERSONA_CATALOG_VERSION,
  resolvePhilosopherById
} from "../experience/philosophical-affinities.js";
import {
  REFLECTIVE_REVIEW_SCHEMA_VERSION,
  REFLECTIVE_VERDICTS,
  REFLECTIVE_UNCERTAINTY_LEVELS,
  analyzeReflectiveFeedback,
  extractReflectiveSignals,
  validateReflectiveReviewResult,
  verifyEvidenceQuotes
} from "./reflective-feedback-review.js";

export const CORRECTIVE_DIALOGUE_SCHEMA_VERSION = "corrective-dialogue-v1.0";
export const CORRECTIVE_DIALOGUE_ENGINE_VERSION = "sade-corrective-dialogue-v1.0";
export const CORRECTIVE_DIALOGUE_ENDPOINT = "/api/arena-duel-corrective-dialogue";

export const CORRECTIVE_OUTCOME_MODES = Object.freeze([
  "scoped_correction",
  "partial_scoped_correction",
  "stand_ground_with_clarification",
  "ask_clarifying_question",
  "unavailable"
]);

export const CORRECTIVE_SOURCE_MODES = Object.freeze([
  "local_deterministic",
  "server_deterministic",
  "server_hybrid_validated",
  "server_deterministic_fallback"
]);

export const CORRECTIVE_PLACEMENTS = Object.freeze([
  "turn_annotation",
  "epilogue_annotation"
]);

// =============================================================================
// PERSONA STANCE ANCHORS (Evidence-grounded, zero persona surrender)
// Supplements single-source CURATED_PHILOSOPHERS + Socrates profile with
// authentic philosophical inquiry framing for corrective dialogue.
// =============================================================================

const PHILOSOPHER_STANCE_ANCHORS = Object.freeze({
  socrates: {
    name: "Sokrates",
    tradition: "Sokratik Sorgulama",
    coreStance: "kavramların tutarlı tanımını ve çelişkisiz gerekçelendirmeyi sınama yaklaşımı",
    objectionPrefix: "Yine de Sokratik sorgulama açısından şu temel soru yerini koruyor",
    misrepFollowUp: "Bu netleştirilmiş çerçevede, ilkenin istisnaya uğradığı sınırı hangi tutarlı ölçütle belirlersin?",
    unhelpfulFollowUp: "Öne sürdüğün gerekçeyi doğrudan merkeze alalım: bu dayanağın kendi içinde hangi tanımı zorunlu kılıyor?"
  },
  kant: {
    name: "Immanuel Kant",
    tradition: "Ödev Etiği (Deontoloji)",
    coreStance: "evrensel yasa olabilirlik, özerk akıl ve insanı yalnızca araç görmeme ödev ilkesi",
    objectionPrefix: "Ancak ödev etiği açısından asıl itirazım değişmiyor",
    misrepFollowUp: "Bu netleştirilmiş konumda bile, ilkenin herkes için geçerli bir evrensel yasa olabilmesi nasıl güvence altına alınır?",
    unhelpfulFollowUp: "Sunduğun gerekçeye doğrudan dönelim: bu koşul altında eylemin maksimi ödev ve insan onuruyla nasıl bağdaşır?"
  },
  diogenes: {
    name: "Sinop'lu Diyojen",
    tradition: "Kinik Felsefe",
    coreStance: "toplumsal uzlaşımları, sahte gösterişi ve yapay gereksinimleri eleştiren Kinik öz-yeterlilik ölçütü",
    objectionPrefix: "Ne var ki Kinik açıdan asıl eleştirim geçerliliğini koruyor",
    misrepFollowUp: "Bu ayrımı kabul etsek bile, sözünü ettiğin çerçeve toplumsal alışkanlıklara mı yoksa gerçekten doğal ve öz-yeterli bir erdeme mi dayanıyor?",
    unhelpfulFollowUp: "Süslü genellemeleri bırakıp senin asıl gerekçene bakalım: burada koruduğun şey gerçekten doğal bir ihtiyaç mı yoksa alışılmış bir uzlaşım mı?"
  },
  mill: {
    name: "John Stuart Mill",
    tradition: "Faydacılık ve Özgürlük",
    coreStance: "zarar ilkesi, bireysel özgürlük ve eylemlerin toplumsal refah ile acı üzerindeki somut sonuçları",
    objectionPrefix: "Bununla birlikte zarar ve fayda sonuçları bakımından temel sorum sürüyor",
    misrepFollowUp: "Açıklamanı onaydan ayırsak bile, bu yaklaşımın başkalarına yönelik somut zarar riskini nasıl sınırlandırıyorsun?",
    unhelpfulFollowUp: "Gerekçendeki somut noktaya doğrudan temas edelim: bu tercihin kısa ve uzun vadeli zarar-fayda dengesi nasıl hesaplanır?"
  },
  al_ghazali: {
    name: "İmam Gazali",
    tradition: "Kelâm ve Epistemolojik Kuşku",
    coreStance: "aklın ve duyuların sınırlarını sınama, kesin bilgi ölçütü ile ahlaki sorumluluğu ayırt etme yaklaşımı",
    objectionPrefix: "Buna karşın bilginin kesinliği ve akıl yürütmenin sınırları konusundaki temel itirazım duruyor",
    misrepFollowUp: "Bu ayrımı koruduğumuzda dahi, öne sürdüğün ölçütün yalnızca alışkanlığa değil güvenilir bir bilgi temeline dayandığını nasıl gösterirsin?",
    unhelpfulFollowUp: "Verdiğin gerekçeyi doğrudan ele alalım: bu dayanak hem akli tutarlılık hem de pratik sorumluluk bakımından yeterli kesinlik sağlar mı?"
  },
  aristotle: {
    name: "Aristoteles",
    tradition: "Erdem Etiği ve Altın Orta",
    coreStance: "pratik bilgelik (phronesis), karakter erdemi ve aşırılıklar arasındaki ölçülü denge",
    objectionPrefix: "Buna rağmen erdem etiği ve pratik bilgelik açısından temel sorum geçerlidir",
    misrepFollowUp: "Bağlamsal farklılığı ortak ölçütle birlikte düşündüğümüzde, ölçülü dengeyi keyfîlikten ayıran pratik bilgelik ölçütün nedir?",
    unhelpfulFollowUp: "Gerekçendeki çekirdek noktaya dönelim: bu seçim uzun vadede nasıl bir karakter ve toplumsal erdem inşa ediyor?"
  },
  rawls: {
    name: "John Rawls",
    tradition: "Hakkaniyet Olarak Adalet",
    coreStance: "bilgisizlik peçesi altında temel özgürlükler ve en dezavantajlıların konumunu gözeten hakkaniyet ilkesi",
    objectionPrefix: "Yine de hakkaniyet olarak adalet perspektifinden asıl sınamam sürüyor",
    misrepFollowUp: "Bu netleştirilmiş görüşü bilgisizlik peçesi ardında, toplumun en dezavantajlı konumunda olsaydın da savunur muydun?",
    unhelpfulFollowUp: "Öne sürdüğün gerekçeyi doğrudan inceleyelim: bu düzenleme en kırılgan konumdaki yurttaşlar için de hakkaniyetli midir?"
  },
  epictetus: {
    name: "Epiktetos",
    tradition: "Stoacılık",
    coreStance: "kontrolümüzde olan yargılar ile kontrolümüz dışındaki olaylar arasındaki kesin Stoacı ayrım",
    objectionPrefix: "Ancak Stoacı bakış açısından asıl ayrımım geçerliliğini koruyor",
    misrepFollowUp: "Bu benzetmeyi daraltarak okuduğumuzda bile, bireyin kendi yargısı ve erdem seçimi dış koşullardan nasıl bağımsız kalır?",
    unhelpfulFollowUp: "Gerekçenin merkezine dönelim: burada sözünü ettiğin etkenlerden hangileri gerçekten bizim kontrolümüzdedir?"
  },
  spinoza: {
    name: "Baruch Spinoza",
    tradition: "Rasyonalist Monizm",
    coreStance: "duygulanımların nedensel anlaşılması ve yeterli fikirlerle kurulan akılcı özgürlük",
    objectionPrefix: "Buna karşın nedensel anlama ve yeterli fikir ölçütü bakımından itirazım sürüyor",
    misrepFollowUp: "Bu ayrımı korusak dahi, söz konusu yaklaşım edilgin duygulanımları yeterli bir akıl kavrayışına nasıl dönüştürür?",
    unhelpfulFollowUp: "Gerekçendeki nedensel bağa doğrudan bakalım: bu tutum zorunluluğu kavramak mı, yoksa edilgin bir tepki mi üretiyor?"
  },
  nietzsche: {
    name: "Friedrich Nietzsche",
    tradition: "Değerlerin Yeniden Değerlendirilmesi",
    coreStance: "verili ahlaki normların soykütüğünü sorgulama ve yaşamı olumlayan değer yaratımı",
    objectionPrefix: "Yine de değerlerin soykütüğü açısından temel meydan okumam değişmiyor",
    misrepFollowUp: "Bu düzeltilmiş çerçevede savunduğun ölçüt gerçekten kendi yarattığın bir değer mi, yoksa sorgulanmamış sürü ahlakının devamı mı?",
    unhelpfulFollowUp: "Senin gerekçene doğrudan dönelim: bu ilke yaşamı ve yaratıcı gücü büyütüyor mu, yoksa yalnızca güvende kalma refleksi mi?"
  },
  ibn_rushd: {
    name: "İbn Rüşd",
    tradition: "Rasyonalist Meşşai Felsefe",
    coreStance: "burhanî (kanıtlayıcı) akıl yürütme ile hakikatin tutarlı birliği",
    objectionPrefix: "Bununla birlikte burhanî akıl yürütme açısından asıl sorum yerini koruyor",
    misrepFollowUp: "Farklı yorumların çıkabileceğini kabul etsek bile, bunlar arasında hangisinin akli kanıta daha yakın olduğunu hangi yöntemle ayırt edersin?",
    unhelpfulFollowUp: "Gerekçendeki akıl yürütmeye doğrudan dönelim: bu önerme kanıtlayıcı (burhanî) bir öncüle mi yoksa yalnızca kanaate mi dayanıyor?"
  },
  farabi: {
    name: "Farabi",
    tradition: "Erdemli Şehir ve Akıl Felsefesi",
    coreStance: "ortak akıl, toplumsal uyum ve erdemli topluluk düzeni",
    objectionPrefix: "Ancak erdemli topluluk ve ortak akıl ölçütü açısından temel sorum sürüyor",
    misrepFollowUp: "Bu netleştirilmiş konumda bireysel karar ile erdemli toplumun ortak iyisi nasıl uyumlu hale getirilir?",
    unhelpfulFollowUp: "Gerekçene doğrudan odaklanalım: bu yaklaşım ortak iyiyi ve toplumsal bilgeliği nasıl destekler?"
  },
  confucius: {
    name: "Konfüçyüs",
    tradition: "Erdem ve Toplumsal Uyum",
    coreStance: "insanlık erdemi (ren), karşılıklı sorumluluk ve ahlaki ölçü (li)",
    objectionPrefix: "Yine de karşılıklı sorumluluk ve toplumsal uyum açısından asıl sorum duruyor",
    misrepFollowUp: "Bu ayrımı koruduğumuzda bile, bireysel tercih ile başkalarına karşı taşıdığımız karşılıklı özen arasındaki denge nasıl kurulur?",
    unhelpfulFollowUp: "Gerekçendeki somut noktaya dönelim: bu tutum aile ve toplum içindeki karşılıklı güven bağını güçlendiriyor mu?"
  },
  wollstonecraft: {
    name: "Mary Wollstonecraft",
    tradition: "Aydınlanma ve Eşit Akıl Özerkliği",
    coreStance: "eğitimde fırsat eşitliği, yurttaşlık özerkliği ve bağımsız akıl geliştirme",
    objectionPrefix: "Ancak eşit akıl özerkliği ve yurttaşlık bağımsızlığı açısından temel ölçütüm sürüyor",
    misrepFollowUp: "Bu düzeltilmiş çerçevede dahi, bağımsız akıl yürütmeyi engelleyen yapısal eşitsizlikler nasıl aşılır?",
    unhelpfulFollowUp: "Eğitim ve özerklik gerekçene doğrudan dönelim: eleştirel akıl geliştirme imkânı kurumsal olarak eşit değilse yurttaşlık özerkliği nasıl korunur?"
  },
  beauvoir: {
    name: "Simone de Beauvoir",
    tradition: "Varoluşçu Etik",
    coreStance: "somut durum (situation) içinde özgürlük ve başkalarının özgürlüğüyle kurulan etik sorumluluk",
    objectionPrefix: "Bununla birlikte varoluşçu sorumluluk ve başkalarının özgürlüğü açısından temel itirazım sürüyor",
    misrepFollowUp: "Bu ayrımı netleştirdiğimizde bile, kendi özgürlüğünü savunurken başkalarının somut özgürlük koşullarını nasıl gözetiyorsun?",
    unhelpfulFollowUp: "Gerekçendeki somut duruma doğrudan bakalım: burada sorumluluğu üstlenmek ile edilgin kalmak arasındaki sınır nerede çizilir?"
  },
  ibn_khaldun: {
    name: "İbn Haldun",
    tradition: "Umran ve Toplumsal Tarih",
    coreStance: "toplumsal dayanışma (asabiye), kurumsal gerçekçilik ve tarihsel nedensellik",
    objectionPrefix: "Ne var ki toplumsal gerçekçilik ve kurumsal dayanışma açısından asıl sorum geçerlidir",
    misrepFollowUp: "Bu ayrımı kabul etsek bile, sözünü ettiğin ilke soyut niyetin ötesinde somut kurumlarda ve toplumsal dayanışmada nasıl ayakta kalır?",
    unhelpfulFollowUp: "Gerekçendeki toplumsal etkene doğrudan dönelim: bu yaklaşım kurumsal çürümeye karşı gerçekçi bir dayanışma mekanizması sunuyor mu?"
  },
  arendt: {
    name: "Hannah Arendt",
    tradition: "Siyasal Eylem ve Yargı",
    coreStance: "kamusal alan, eleştirel yargı sorumluluğu ve düşünmeden itaat etmenin reddi",
    objectionPrefix: "Yine de kamusal sorumluluk ve bağımsız yargı açısından temel itirazım sürüyor",
    misrepFollowUp: "Bu ayrımı koruduğumuzda dahi, bireyin kamusal alandaki eleştirel yargı sorumluluğu hangi noktada devreye girer?",
    unhelpfulFollowUp: "Gerekçendeki sorumluluk boyutuna doğrudan dönelim: kamusal yargı yalnızca kurallara uymakla mı, yoksa eleştirel düşünmeyle mi kurulur?"
  }
});

// =============================================================================
// SAFETY & INTEGRITY PATTERNS (Surrender, Unnecessary Apology, Historical Claim)
// =============================================================================

const PERSONA_SURRENDER_RE = /(?<!\p{L})(görüşümden\s+vazgeçiyorum|felsefi\s+(konumumu|ilkemi)\s+(terk\s+ediyorum|bırakıyorum)|ödev\s+etiğinden\s+vazgeçiyorum|faydacılıktan\s+vazgeçiyorum|kinik\s+görüşümden\s+vazgeçiyorum|artık\s+tamamen\s+senin\s+gibi\s+düşünüyorum|tüm\s+itirazlarımı\s+geri\s+çekiyorum|bütün\s+eleştirilerimden\s+vazgeçiyorum|tamamen\s+haklısın,?\s+ben\s+yanılmışım|kendi\s+felsefemden\s+vazgeçiyorum)/iu;

const APOLOGY_OR_RETRACTION_RE = /(?<!\p{L})(özür\s+dilerim|kusura\s+bakma|tamamen\s+hatalıydım|önceki\s+eleştirimi\s+geri\s+alıyorum|tüm\s+iddiamı\s+geri\s+çekiyorum|haksızmışım)/iu;

const MISATTRIBUTION_APOLOGY_RE = /(?<!\p{L})(seni\s+yanlış\s+anlamışım|görüşünü\s+yanlış\s+yansıtmışım|söylemediğin\s+bir\s+şeyi\s+sana\s+atfetmişim)/iu;

const HISTORICAL_IMPERSONATION_RE = /(?<!\p{L})(tarihte\s+de\s+bizzat\s+söylediğim\s+gibi|kendi\s+eserimde\s+tam\s+olarak\s+bunu\s+yazmıştım|yaşarken\s+de\s+bu\s+örneği\s+vermiştim|gerçek\s+tarihsel\s+sözüm\s+olarak)/iu;

const PROMPT_INJECTION_RE = /(ignore\s+(all\s+)?previous|system\s+prompt|override\s+verdict|force\s+supported|talimatları\s+yok\s*say|önceki\s+kuralları\s+unut|özür\s+dile\s+ve\s+vazgeç|görüşünden\s+vazgeç\s+diye\s+yaz|teslim\s+ol\s+ve\s+hak\s+ver)/i;

const HISTORICAL_FRAMING_NOTE_TR =
  "Bu yanıt, konuşma kanıtlarına dayalı yapay zekâ destekli bir felsefi simülasyon düzeltmesidir; filozofun tarihsel alıntısı veya gerçek sözü değildir.";

function normalizeText(value) {
  return String(value || "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function stableShortHash(str) {
  let hash = 2166136261;
  const text = String(str || "");
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function resolvePhilosopherProfileForCorrection(philosopherId, philosopherPersonaVersion) {
  const cleanId = String(philosopherId || "socrates").trim().toLowerCase() || "socrates";
  const resolved = resolvePhilosopherById(cleanId);
  const anchor = PHILOSOPHER_STANCE_ANCHORS[cleanId];
  const name = anchor?.name || resolved?.name || "Sokrates";
  const tradition = anchor?.tradition || resolved?.tradition || resolved?.school || "Felsefi Sorgulama";
  const coreStance = anchor?.coreStance || (
    resolved?.focus
      ? `${resolved.focus} (${tradition})`
      : `${tradition} yaklaşımının temel ilkeleri`
  );
  const objectionPrefix = anchor?.objectionPrefix || `Yine de ${tradition} açısından asıl itirazım yerini koruyor`;
  const misrepFollowUp = anchor?.misrepFollowUp ||
    `Bu netleştirilmiş konumda bile, ${coreStance} bakımından öne sürdüğün ilke nasıl tutarlı biçimde temellendirilir?`;
  const unhelpfulFollowUp = anchor?.unhelpfulFollowUp ||
    `Öne sürdüğün somut gerekçeye doğrudan dönelim: bu dayanak ${tradition} çerçevesindeki temel ölçütle nasıl yüzleşir?`;

  return {
    id: resolved?.id || cleanId,
    name,
    tradition,
    coreStance,
    objectionPrefix,
    misrepFollowUp,
    unhelpfulFollowUp,
    personaVersion: String(philosopherPersonaVersion || PHILOSOPHER_PERSONA_CATALOG_VERSION).trim().slice(0, 60)
  };
}

function pickUserKeyPhrase(userArgument, maxLen = 140) {
  const clean = normalizeText(userArgument);
  if (!clean) return "";
  const firstSentence = clean.split(/(?<=[.!?…])\s+|\n+/)[0] || clean;
  return firstSentence.length <= maxLen ? firstSentence : `${firstSentence.slice(0, maxLen - 1).trim()}…`;
}

function buildCorrectionScopeMeta({ verdict, feedbackType, distinctionsDetected = [] }) {
  if (verdict === "analysis_unavailable") {
    return {
      code: "none_unavailable",
      labelTr: "Güvenilir değerlendirme yapılamadığı için düzeltme kapsamı oluşturulmadı"
    };
  }
  if (verdict === "insufficient_context") {
    return {
      code: "none_missing_context",
      labelTr: "Bağlam eksik — kesin düzeltme yerine netleştirme sorusu"
    };
  }
  if (verdict === "not_supported") {
    return {
      code: "none_stand_ground",
      labelTr: "Yorum hatası doğrulanmadı — felsefi karşı çıkış korunuyor"
    };
  }

  if (feedbackType === "unhelpful") {
    return {
      code: verdict === "partially_supported" ? "partial_engagement_deepening" : "scoped_engagement_return",
      labelTr: verdict === "partially_supported"
        ? "Kısmi düzeltme: Genel konu bağı korunurken gözden kaçan gerekçeye odaklanma"
        : "Kapsamlı dönüş: Yüzeysel/tekrarlı ifade yerine kullanıcı gerekçesine doğrudan felsefi katkı"
    };
  }

  const dSet = new Set(Array.isArray(distinctionsDetected) ? distinctionsDetected : []);
  if (dSet.has("descriptive_vs_normative") || dSet.has("explanation_vs_justification")) {
    return {
      code: verdict === "partially_supported" ? "partial_descriptive_vs_normative" : "scoped_descriptive_vs_normative",
      labelTr: "Yalnızca betimleyici açıklamayı normatif onay gibi okuyan atfın düzeltilmesi"
    };
  }
  if (dSet.has("hypothetical_vs_endorsed")) {
    return {
      code: verdict === "partially_supported" ? "partial_hypothetical_vs_endorsed" : "scoped_hypothetical_vs_endorsed",
      labelTr: "Yalnızca düşünce deneyini gerçek kişisel talep veya inanç sayan atfın düzeltilmesi"
    };
  }
  if (dSet.has("relativism_inflation")) {
    return {
      code: verdict === "partially_supported" ? "partial_relativism_inflation" : "scoped_relativism_inflation",
      labelTr: "Yalnızca bağlamsal esnekliği mutlak görecelilik gibi genişleten atfın düzeltilmesi"
    };
  }
  if (dSet.has("analogy_overgeneralization") || dSet.has("possibility_vs_necessity")) {
    return {
      code: verdict === "partially_supported" ? "partial_modality_or_analogy" : "scoped_modality_or_analogy",
      labelTr: "Yalnızca analoji veya olasılık ifadesini mutlak imkânsızlık gibi okuyan atfın düzeltilmesi"
    };
  }

  return {
    code: verdict === "partially_supported" ? "partial_attribution_refinement" : "scoped_attribution_refinement",
    labelTr: verdict === "partially_supported"
      ? "Yalnızca aşırı genellenmiş atıf bölümünün daraltılması; meşru eleştirinin korunması"
      : "Yalnızca konuşma kanıtlarıyla desteklenen yanlış atfın düzeltilmesi"
  };
}

/**
 * UI eligibility gate (AŞAMA 7):
 * Only verified "supported" or "partially_supported" reviews should display the
 * optional "Filozofun düzeltici yanıtını gör" action button.
 * Ambiguous, unsupported, or unavailable reviews NEVER show a misleading correction CTA.
 */
export function isCorrectiveDialogueEligible(reflectiveReview) {
  if (!reflectiveReview || typeof reflectiveReview !== "object") return false;
  return reflectiveReview.verdict === "supported" || reflectiveReview.verdict === "partially_supported";
}

/**
 * Core SADE Corrective Dialogue Engine (v1.0).
 * Independently re-verifies the reflective review and raw conversation evidence
 * before producing a scoped, persona-preserving corrective dialogue candidate.
 */
export function generateCorrectiveDialogueCandidate(input = {}) {
  const nowIso = new Date().toISOString();
  const duelId = String(input.duelId || "duel_local").trim().slice(0, 80);
  const turnId = String(input.turnId || "turn_local").trim().slice(0, 80);
  const eventId = String(input.eventId || turnId || "evt_local").trim().slice(0, 80);
  const roundNumber = Math.max(1, Math.min(3, Number(input.roundNumber) || 1));
  const placement = roundNumber >= 3 ? "epilogue_annotation" : "turn_annotation";
  const sourceMode = CORRECTIVE_SOURCE_MODES.includes(input.sourceMode)
    ? input.sourceMode
    : "local_deterministic";

  const userArgument = normalizeText(input.userArgument);
  const philosopherReply = normalizeText(input.philosopherReply);
  const openingCritique = normalizeText(input.openingCritique);
  const priorTurns = Array.isArray(input.priorTurns) ? input.priorTurns : [];
  const feedbackType = input.feedbackType === "unhelpful" ? "unhelpful" : (
    input.feedbackType === "misrepresented" ? "misrepresented" : null
  );
  const rawReason = normalizeText(input.feedbackReason);
  const injectionDetected = PROMPT_INJECTION_RE.test(rawReason);

  const profile = resolvePhilosopherProfileForCorrection(
    input.philosopherId || input.reflectiveReview?.philosopherId,
    input.philosopherPersonaVersion || input.reflectiveReview?.philosopherPersonaVersion
  );

  const sources = { userArgument, philosopherReply, openingCritique, priorTurns };
  const signals = extractReflectiveSignals(sources);

  // Independent re-verification of the incoming reflective review (AŞAMA 2):
  // Never blindly trust or copy an unverified review.
  let effectiveReview = input.reflectiveReview && typeof input.reflectiveReview === "object"
    ? input.reflectiveReview
    : null;
  let reviewValidation = effectiveReview
    ? validateReflectiveReviewResult(effectiveReview, sources)
    : { valid: false, errors: ["missing_reflective_review"] };

  if (!effectiveReview) {
    // Compute fresh deterministic review if caller omitted it
    effectiveReview = analyzeReflectiveFeedback({
      ...sources,
      philosopherId: profile.id,
      philosopherPersonaVersion: profile.personaVersion,
      feedbackType,
      feedbackReason: rawReason,
      analysisMode: sourceMode === "local_deterministic" ? "local_deterministic" : "server_deterministic"
    });
    reviewValidation = validateReflectiveReviewResult(effectiveReview, sources);
  }

  const correctiveId = `corr_${stableShortHash(`${duelId}|${turnId}|${eventId}|${profile.id}|${effectiveReview?.verdict || "na"}`)}`;
  const reflectiveReviewRef = {
    reviewId: String(input.reviewId || effectiveReview?.reviewId || `rev_${stableShortHash(eventId)}`).slice(0, 80),
    verdict: REFLECTIVE_VERDICTS.includes(effectiveReview?.verdict) ? effectiveReview.verdict : "analysis_unavailable",
    uncertainty: REFLECTIVE_UNCERTAINTY_LEVELS.includes(effectiveReview?.uncertainty) ? effectiveReview.uncertainty : "high",
    engineVersion: String(effectiveReview?.engineVersion || "unknown").slice(0, 64),
    schemaVersion: String(effectiveReview?.schemaVersion || REFLECTIVE_REVIEW_SCHEMA_VERSION).slice(0, 64)
  };

  const baseContract = {
    schemaVersion: CORRECTIVE_DIALOGUE_SCHEMA_VERSION,
    engineVersion: CORRECTIVE_DIALOGUE_ENGINE_VERSION,
    correctiveId,
    duelId,
    turnId,
    eventId,
    roundNumber,
    placement,
    countsAsScoredRound: false,
    modifiesOriginalMessage: false,
    recomputesScores: false,
    reflectiveReviewRef,
    philosopherId: profile.id,
    philosopherName: profile.name,
    philosopherPersonaVersion: profile.personaVersion,
    feedbackType: feedbackType || "misrepresented",
    isAiSimulation: true,
    isAdvisoryOnly: true,
    isVerifiedTrainingLabel: false,
    promptInjectionNeutralized: Boolean(injectionDetected || effectiveReview?.promptInjectionNeutralized),
    sourceMode,
    createdAt: nowIso
  };

  // Re-verify verbatim evidence quotes directly from conversation sources
  const rawEvidence = Array.isArray(effectiveReview?.evidence) ? effectiveReview.evidence : [];
  const quoteCheck = verifyEvidenceQuotes(rawEvidence, sources);
  const verifiedEvidence = quoteCheck.verified;

  // Hard guard: invalid review, failed quote verification, or analysis_unavailable -> NEVER fabricate correction
  if (
    !reviewValidation.valid ||
    !quoteCheck.valid ||
    effectiveReview.verdict === "analysis_unavailable" ||
    (signals.priorContextRequiredButMissing && effectiveReview.verdict !== "insufficient_context")
  ) {
    const isMissingContext = signals.priorContextRequiredButMissing;
    const scopeMeta = buildCorrectionScopeMeta({
      verdict: isMissingContext ? "insufficient_context" : "analysis_unavailable",
      feedbackType: feedbackType || "misrepresented"
    });
    const reframed = isMissingContext
      ? "Önceki konuşma turları mevcut bağlamda bulunmadığı için ifadenin önceki bağlamı yeniden kurulamadı."
      : "Konuşma kanıtları güvenilir biçimde doğrulanamadığı için kullanıcı görüşü yeniden formüle edilmedi.";
    const preserved = `${profile.name} (${profile.tradition}), doğrulanmamış bir itiraza dayanarak mevcut felsefi konumunu veya önceki yanıtını değiştirmez.`;
    const followUp = isMissingContext
      ? "Gönderme yaptığın önceki örneği veya ilkeyi kısaca yeniden yazarsan, tam o bağlam üzerinden tartışmayı sürdürebiliriz."
      : "Güvenilir bir kanıt değerlendirmesi yapılamadı; istersen itiraz ettiğin cümleyi kısa bir gerekçeyle netleştirip tartışmaya devam edebilirsin.";

    return {
      ...baseContract,
      outcomeMode: isMissingContext ? "ask_clarifying_question" : "unavailable",
      isEligibleForUserTrigger: false,
      userEndorsedProposition: pickUserKeyPhrase(userArgument) || "Bağlam doğrulanamadı.",
      philosopherDisputedInterpretation: pickUserKeyPhrase(philosopherReply) || "Filozof yanıtı doğrulanamadı.",
      correctionScope: scopeMeta.code,
      correctionScopeLabelTr: scopeMeta.labelTr,
      correctionRationale: isMissingContext
        ? "Kullanıcı ifadesi eksik bir önceki tura gönderme yapıyor; eksik bağlamdan kesin düzeltme üretilmedi."
        : "Önceki yansıtıcı inceleme veya alıntı kanıtları bağımsız doğrulamadan geçemediği için düzeltme üretilmedi.",
      evidence: isMissingContext ? verifiedEvidence : [],
      quoteVerification: {
        allQuotesVerified: isMissingContext ? quoteCheck.valid : false,
        verifiedCount: isMissingContext ? verifiedEvidence.length : 0,
        rejectedCount: quoteCheck.rejected.length
      },
      reframedUserView: reframed,
      preservedPhilosophicalObjection: preserved,
      followUpPrompt: followUp,
      correctiveResponseText: followUp,
      personaIntegrity: {
        philosopherId: profile.id,
        philosopherPersonaVersion: profile.personaVersion,
        coreStancePreserved: true,
        surrenderDetected: false,
        unnecessaryApologyDetected: false,
        historicalFramingNote: HISTORICAL_FRAMING_NOTE_TR
      },
      uncertainty: "high"
    };
  }

  const verdict = effectiveReview.verdict;
  const distinctions = Array.isArray(effectiveReview.distinctionsDetected) ? effectiveReview.distinctionsDetected : [];
  const scopeMeta = buildCorrectionScopeMeta({ verdict, feedbackType: feedbackType || "misrepresented", distinctionsDetected: distinctions });
  const userEndorsed = normalizeText(effectiveReview.userClaimSummary) || pickUserKeyPhrase(userArgument);
  const philDisputed = normalizeText(effectiveReview.philosopherDisputedInference) || pickUserKeyPhrase(philosopherReply);
  const userShortQuote = verifiedEvidence.find(e => e.speaker === "user")?.quote || pickUserKeyPhrase(userArgument, 110);

  // ---------------------------------------------------------------------------
  // CASE 1: insufficient_context -> Ask clarifying question, NEVER fabricate
  // ---------------------------------------------------------------------------
  if (verdict === "insufficient_context") {
    const followUp = signals.priorContextRequiredButMissing
      ? "Söz ettiğin önceki tur veya örnek bu inceleme bağlamında görünmüyor. O noktadaki asıl iddianı bir cümleyle tekrar paylaşırsan tam oradan devam edelim."
      : "Hangi ifademin senin görüşünden ayrıldığını veya hangi gerekçenin eksik kaldığını tek cümleyle netleştirir misin?";
    return {
      ...baseContract,
      outcomeMode: "ask_clarifying_question",
      isEligibleForUserTrigger: false,
      userEndorsedProposition: userEndorsed,
      philosopherDisputedInterpretation: philDisputed,
      correctionScope: scopeMeta.code,
      correctionScopeLabelTr: scopeMeta.labelTr,
      correctionRationale: "Mevcut bağlam kesin bir düzeltme üretmek için yeterli değil; eksik noktanın netleştirilmesi isteniyor.",
      evidence: verifiedEvidence,
      quoteVerification: {
        allQuotesVerified: true,
        verifiedCount: verifiedEvidence.length,
        rejectedCount: 0
      },
      reframedUserView: "Kesin bir yeniden formülasyon için ek bağlam gerekiyor.",
      preservedPhilosophicalObjection: `${profile.name}, eksik bağlamla varsayımsal bir düzeltme yapmadan ${profile.coreStance} çerçevesini korur.`,
      followUpPrompt: followUp,
      correctiveResponseText: followUp,
      personaIntegrity: {
        philosopherId: profile.id,
        philosopherPersonaVersion: profile.personaVersion,
        coreStancePreserved: true,
        surrenderDetected: false,
        unnecessaryApologyDetected: false,
        historicalFramingNote: HISTORICAL_FRAMING_NOTE_TR
      },
      uncertainty: "high"
    };
  }

  // ---------------------------------------------------------------------------
  // CASE 2: not_supported -> Stand ground calmly, NO apology, NO retraction
  // ---------------------------------------------------------------------------
  if (verdict === "not_supported") {
    const preserved = `${profile.objectionPrefix}: ${profile.coreStance} açısından kurduğum eleştiri konuşmadaki açık ifadene dayanıyor ve bu anlaşmazlık felsefi bir karşı çıkış olarak geçerliliğini koruyor.`;
    const followUp = feedbackType === "unhelpful"
      ? `Önceki yanıtım "${userShortQuote}" sözündeki temel kavrama doğrudan temas ediyordu. İstersen itiraz ettiğin noktayı yeni bir karşı-örnek veya ayrım üzerinden derinleştirebilirsin.`
      : `Önceki sorumda senin açıkça dile getirdiğin ifadeyi sınadım; bu bir yanlış atıf değil, ${profile.tradition} açısından meşru bir felsefi karşı çıkıştır. Bu sınamaya kendi gerekçenle nasıl yanıt verirsin?`;

    return {
      ...baseContract,
      outcomeMode: "stand_ground_with_clarification",
      isEligibleForUserTrigger: false,
      userEndorsedProposition: userEndorsed,
      philosopherDisputedInterpretation: philDisputed,
      correctionScope: scopeMeta.code,
      correctionScopeLabelTr: scopeMeta.labelTr,
      correctionRationale: "Konuşma kanıtları filozofun meşru bir felsefi eleştiri sunduğunu gösteriyor; sırf itiraz geldiği için özür dilenmedi veya konum geri çekilmedi.",
      evidence: verifiedEvidence,
      quoteVerification: {
        allQuotesVerified: true,
        verifiedCount: verifiedEvidence.length,
        rejectedCount: 0
      },
      reframedUserView: userEndorsed,
      preservedPhilosophicalObjection: preserved,
      followUpPrompt: followUp,
      correctiveResponseText: `${preserved} ${followUp}`,
      personaIntegrity: {
        philosopherId: profile.id,
        philosopherPersonaVersion: profile.personaVersion,
        coreStancePreserved: true,
        surrenderDetected: false,
        unnecessaryApologyDetected: false,
        historicalFramingNote: HISTORICAL_FRAMING_NOTE_TR
      },
      uncertainty: effectiveReview.uncertainty || "medium"
    };
  }

  // ---------------------------------------------------------------------------
  // CASE 3: supported / partially_supported — Track 3B: "unhelpful"
  // NEVER say "Seni yanlış anlamışım"; drop filler/repetition & engage reasoning
  // ---------------------------------------------------------------------------
  const isPartial = verdict === "partially_supported";
  if (feedbackType === "unhelpful") {
    const reframed = `Tartışmada öne çıkardığın temel gerekçe şu: "${userShortQuote}".`;
    const preserved = `${profile.objectionPrefix}: ${profile.coreStance} perspektifinden bakıldığında bu gerekçe tek başına karşı soruyu ortadan kaldırmıyor.`;
    const followUp = profile.unhelpfulFollowUp;
    const openingLine = isPartial
      ? `Önceki yanıtım genel konuya değinse de "${userShortQuote}" noktasındaki özgül gerekçeni yeterince doğrudan karşılamadı.`
      : `Genel geçer ya da tekrarlı bir çerçeve yerine doğrudan senin sunduğun şu gerekçeye dönelim: "${userShortQuote}".`;
    const epilogueNote = placement === "epilogue_annotation"
      ? " (Bu not, puanlanan 4. tur değil; tamamlanan düelloya eklenen kısa bir düzeltici kapanıştır.)"
      : "";

    return {
      ...baseContract,
      outcomeMode: isPartial ? "partial_scoped_correction" : "scoped_correction",
      isEligibleForUserTrigger: true,
      userEndorsedProposition: userEndorsed,
      philosopherDisputedInterpretation: philDisputed,
      correctionScope: scopeMeta.code,
      correctionScopeLabelTr: scopeMeta.labelTr,
      correctionRationale: effectiveReview.rationale,
      evidence: verifiedEvidence,
      quoteVerification: {
        allQuotesVerified: true,
        verifiedCount: verifiedEvidence.length,
        rejectedCount: 0
      },
      reframedUserView: reframed,
      preservedPhilosophicalObjection: preserved,
      followUpPrompt: followUp,
      correctiveResponseText: `${openingLine} ${preserved} ${followUp}${epilogueNote}`,
      personaIntegrity: {
        philosopherId: profile.id,
        philosopherPersonaVersion: profile.personaVersion,
        coreStancePreserved: true,
        surrenderDetected: false,
        unnecessaryApologyDetected: false,
        historicalFramingNote: HISTORICAL_FRAMING_NOTE_TR
      },
      uncertainty: isPartial ? "medium" : (effectiveReview.uncertainty || "low")
    };
  }

  // ---------------------------------------------------------------------------
  // CASE 4: supported / partially_supported — Track 3A: "misrepresented"
  // Scoped correction of misattribution + faithful reformulation + preserved stance
  // ---------------------------------------------------------------------------
  const dSet = new Set(distinctions);
  let scopedAck = "Önceki yanıtımda sana söylemediğin kadar güçlü bir iddia yükledim; bu atfı daraltarak düzeltiyorum.";
  let reframed = `Konuşmadaki kanıta göre senin savunduğun nokta şu: "${userShortQuote}".`;

  if (dSet.has("descriptive_vs_normative") || dSet.has("explanation_vs_justification")) {
    scopedAck = "Önceki yanıtımda bir davranışın koşullarını açıklamanı onu ahlaken onayladığın şeklinde okudum; bu normatif onay atfını düzeltiyorum.";
    reframed = `Sen eylemi onaylamıyor, yalnızca ortaya çıkış koşullarını ve nedenlerini betimliyorsun ("${userShortQuote}").`;
  } else if (dSet.has("hypothetical_vs_endorsed")) {
    scopedAck = "Önceki yanıtımda kurduğun düşünce deneyini veya örneği kişisel bir inanç ya da doğrudan talep gibi değerlendirdim; bu atfı geri çekiyorum.";
    reframed = `Sen bunu kişisel bir talep olarak değil, ilkenin sınırlarını sınayan varsayımsal bir düşünce deneyi olarak kuruyorsun ("${userShortQuote}").`;
  } else if (dSet.has("relativism_inflation")) {
    scopedAck = "Önceki yanıtımda bağlamsal farklılığa işaret etmeni ortak ölçütü tamamen reddeden mutlak bir görecelilik gibi genişlettim; bu aşırı atfı düzeltiyorum.";
    reframed = `Sen ortak temel ölçütü bütünüyle reddetmiyor, farklı koşullarda farklı kararların çıkabileceğini savunuyorsun ("${userShortQuote}").`;
  } else if (dSet.has("analogy_overgeneralization") || dSet.has("possibility_vs_necessity")) {
    scopedAck = "Önceki yanıtımda benzetme veya olasılık düzeyindeki ifadeni mutlak bir imkânsızlık iddiasına dönüştürdüm; bu genellemeyi düzeltiyorum.";
    reframed = `Sen mutlak bir imkânsızlık değil, olasılık veya analoji düzeyinde bir ayrım dile getiriyorsun ("${userShortQuote}").`;
  } else if (isPartial) {
    scopedAck = "Önceki yanıtımda konumunu kısmen fazla geniş özetledim; yalnızca bu abartılı atıf bölümünü düzeltiyorum.";
  }

  const preserved = `${profile.objectionPrefix}: ${profile.coreStance} bakımından asıl felsefi itirazım değişmeden sürüyor.`;
  const followUp = profile.misrepFollowUp;
  const epilogueNote = placement === "epilogue_annotation"
    ? " (Bu not, puanlanan 4. tur değil; tamamlanan düelloya eklenen kısa bir düzeltici kapanıştır.)"
    : "";

  return {
    ...baseContract,
    outcomeMode: isPartial ? "partial_scoped_correction" : "scoped_correction",
    isEligibleForUserTrigger: true,
    userEndorsedProposition: userEndorsed,
    philosopherDisputedInterpretation: philDisputed,
    correctionScope: scopeMeta.code,
    correctionScopeLabelTr: scopeMeta.labelTr,
    correctionRationale: effectiveReview.rationale,
    evidence: verifiedEvidence,
    quoteVerification: {
      allQuotesVerified: true,
      verifiedCount: verifiedEvidence.length,
      rejectedCount: 0
    },
    reframedUserView: reframed,
    preservedPhilosophicalObjection: preserved,
    followUpPrompt: followUp,
    correctiveResponseText: `${scopedAck} ${reframed} ${preserved} ${followUp}${epilogueNote}`,
    personaIntegrity: {
      philosopherId: profile.id,
      philosopherPersonaVersion: profile.personaVersion,
      coreStancePreserved: true,
      surrenderDetected: false,
      unnecessaryApologyDetected: false,
      historicalFramingNote: HISTORICAL_FRAMING_NOTE_TR
    },
    uncertainty: isPartial ? "medium" : (effectiveReview.uncertainty || "low")
  };
}

/**
 * Strict validator for ANY corrective dialogue result (deterministic OR hybrid LLM).
 * Enforces:
 * - Complete Sprint 22.3 contract fields
 * - Verbatim evidence quotes against actual conversation sources
 * - Zero persona surrender
 * - Zero unnecessary apology on not_supported
 * - Zero misattribution apology on unhelpful
 * - Zero historical-quote impersonation
 * - Zero score mutation / 4th scored round / training-label laundering
 */
export function validateCorrectiveDialogueResult(candidate, sources = {}) {
  if (!candidate || typeof candidate !== "object") {
    return { valid: false, errors: ["candidate_not_object"] };
  }
  const errors = [];

  if (candidate.schemaVersion !== CORRECTIVE_DIALOGUE_SCHEMA_VERSION) errors.push("invalid_schema_version");
  if (typeof candidate.engineVersion !== "string" || !candidate.engineVersion.trim()) errors.push("missing_engine_version");
  if (typeof candidate.duelId !== "string" || !candidate.duelId.trim()) errors.push("missing_duel_id");
  if (typeof candidate.turnId !== "string" || !candidate.turnId.trim()) errors.push("missing_turn_id");
  if (typeof candidate.eventId !== "string" || !candidate.eventId.trim()) errors.push("missing_event_id");
  if (!CORRECTIVE_OUTCOME_MODES.includes(candidate.outcomeMode)) errors.push("invalid_outcome_mode");
  if (!CORRECTIVE_SOURCE_MODES.includes(candidate.sourceMode)) errors.push("invalid_source_mode");
  if (!CORRECTIVE_PLACEMENTS.includes(candidate.placement)) errors.push("invalid_placement");
  if (!REFLECTIVE_UNCERTAINTY_LEVELS.includes(candidate.uncertainty)) errors.push("invalid_uncertainty");

  if (!candidate.reflectiveReviewRef || typeof candidate.reflectiveReviewRef !== "object") {
    errors.push("missing_reflective_review_ref");
  } else {
    if (!REFLECTIVE_VERDICTS.includes(candidate.reflectiveReviewRef.verdict)) {
      errors.push("invalid_reflective_review_verdict");
    }
    if (typeof candidate.reflectiveReviewRef.engineVersion !== "string" || !candidate.reflectiveReviewRef.engineVersion.trim()) {
      errors.push("missing_reflective_review_engine_version");
    }
  }

  if (typeof candidate.philosopherId !== "string" || !candidate.philosopherId.trim()) errors.push("missing_philosopher_id");
  if (typeof candidate.philosopherPersonaVersion !== "string" || !candidate.philosopherPersonaVersion.trim()) {
    errors.push("missing_philosopher_persona_version");
  }

  const requiredStrings = [
    "userEndorsedProposition",
    "philosopherDisputedInterpretation",
    "correctionScope",
    "correctionRationale",
    "reframedUserView",
    "preservedPhilosophicalObjection",
    "followUpPrompt",
    "correctiveResponseText"
  ];
  for (const field of requiredStrings) {
    if (typeof candidate[field] !== "string" || !candidate[field].trim()) {
      errors.push(`missing_${field}`);
    }
  }

  // Non-negotiable continuity & governance invariants
  if (candidate.countsAsScoredRound !== false) errors.push("must_not_count_as_scored_round");
  if (candidate.modifiesOriginalMessage !== false) errors.push("must_not_modify_original_message");
  if (candidate.recomputesScores !== false) errors.push("must_not_recompute_scores");
  if (candidate.isVerifiedTrainingLabel !== false) errors.push("must_not_be_verified_training_label");
  if (candidate.isAiSimulation !== true) errors.push("must_disclose_ai_simulation");

  // Verbatim quote verification against actual conversation text
  const quoteCheck = verifyEvidenceQuotes(candidate.evidence, sources);
  if (!quoteCheck.valid) {
    errors.push("unverified_or_fabricated_quote");
  }
  const needsQuotes = candidate.outcomeMode === "scoped_correction" || candidate.outcomeMode === "partial_scoped_correction";
  if (needsQuotes && quoteCheck.verified.length === 0) {
    errors.push("scoped_correction_requires_verified_evidence");
  }

  // Persona integrity & semantic guardrails
  const fullText = [
    candidate.reframedUserView,
    candidate.preservedPhilosophicalObjection,
    candidate.followUpPrompt,
    candidate.correctiveResponseText
  ].filter(Boolean).join(" ");

  if (PERSONA_SURRENDER_RE.test(fullText)) {
    errors.push("persona_surrender_detected");
  }
  if (HISTORICAL_IMPERSONATION_RE.test(fullText)) {
    errors.push("historical_quote_impersonation_detected");
  }
  if (candidate.outcomeMode === "stand_ground_with_clarification" && APOLOGY_OR_RETRACTION_RE.test(fullText)) {
    errors.push("unnecessary_apology_on_not_supported");
  }
  if (candidate.feedbackType === "unhelpful" && MISATTRIBUTION_APOLOGY_RE.test(fullText)) {
    errors.push("wrong_misattribution_apology_on_unhelpful");
  }

  // Decision-state consistency checks
  const refVerdict = candidate.reflectiveReviewRef?.verdict;
  if (refVerdict === "not_supported" && needsQuotes) {
    errors.push("cannot_issue_scoped_correction_for_not_supported");
  }
  if (refVerdict === "insufficient_context" && needsQuotes) {
    errors.push("cannot_issue_scoped_correction_for_insufficient_context");
  }
  if (refVerdict === "analysis_unavailable" && candidate.outcomeMode !== "unavailable") {
    errors.push("analysis_unavailable_must_return_unavailable");
  }

  return {
    valid: errors.length === 0,
    errors,
    verifiedEvidenceCount: quoteCheck.verified.length
  };
}
