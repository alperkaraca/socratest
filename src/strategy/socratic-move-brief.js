/**
 * Socratic Move Brief / Sokratik Hamle Brifingi
 * EN: Extracts a structured, privacy-safe coaching brief (move type, concrete anchor terms,
 *     fluid tone register, guided style preference, learned SADE hint, logical tension,
 *     and deterministic fallback) from a custom answer so the hybrid Socrates layer can
 *     improvise relevant questions and options.
 * TR: Kullanıcının serbest yanıtından yapısal bir Sokratik hamle brifingi (hamle türü,
 *     somut kanca kavramlar, akışkan konuşma tonu, rehberli stil tercihi, SADE deneyim
 *     ipucu, mantıksal gerginlik ve yerel yedek soru) çıkarır; böylece hibrit Sokrates
 *     cevaba özel soru ve şıklar doğaçlayabilir.
 */
import { readExplicitReason } from "./answer-grounded-followup.js";
import { detectLongRangeTension } from "./dialectical-tension.js";
import { SADE_BRAIN_MODEL, scoreMoveWithBrain, inferTopicBucket } from "./sade-brain-model.js";

const STOP_WORDS = new Set([
  "ama", "ancak", "aslında", "ayrıca", "bazı", "belki", "ben", "bence", "beni", "benim",
  "beri", "bile", "bir", "biri", "birkaç", "böyle", "bu", "bunu", "bunun", "burada",
  "çok", "çünkü", "daha", "dahi", "de", "da", "değil", "diye", "dolayısıyla", "eğer",
  "en", "fakat", "gibi", "göre", "hangi", "hatta", "hem", "hemen", "hep", "her",
  "herkes", "hiç", "hiçbir", "için", "ile", "ise", "işte", "kadar", "karşı", "kendi",
  "ki", "kim", "kimse", "mı", "mi", "mu", "mü", "nasıl", "ne", "neden", "nedeniyle",
  "nerede", "niye", "o", "olan", "olarak", "olduğu", "olsa", "olur", "olursa", "ona",
  "onu", "onun", "orada", "oysa", "öyle", "pek", "sadece", "sanki", "sebebiyle", "sen",
  "senin", "siz", "şey", "şeyi", "şu", "şunu", "tabii", "tüm", "ve", "veya", "ya",
  "ya da", "yani", "yine", "yok", "yoksa", "yüzden", "zaten", "zira"
]);

const PHILOSOPHICAL_TERMS = /(?:epistem|ontoloj|etik|ahlak|normatif|deontoloj|faydacı|utilitar|determiniz|irade|özgürlük|özerklik|aksiyom|önerme|tümdengelim|tümevarım|diyalektik|varoluş|özne|nesnel|öznel|evrensel|göreceli|hakikat|meşruiyet|adalet|ilke|kavram|varsayım|çelişki|paradoks|safsata|kategorik)/giu;

const GUIDED_PREFERENCE_NOTES = {
  example: "Kullanıcı somut örnek istedi; sorunun içine kısa ve gündelik bir 'Diyelim ki...' varsayımsal senaryosu yerleştir.",
  simple: "Kullanıcı daha yalın soru istedi; tek, çok kısa, gündelik ve felsefi jargonsuz bir soru sor.",
  deep: "Kullanıcı derinleştirmek istiyor; savunduğu fikrin örtük varsayımını, kör noktasını veya bozulacağı sınır koşulunu keskin bir soruyla sına."
};

const MOVE_BY_REASON = {
  consequence: {
    moveType: "consequence_tradeoff",
    logicalTension: "Kullanıcı beklenen bir sonuca dayandı; aynı somut örnek içinde bu sonuç gerçekleşmezse veya başka bir değerle çatışırsa kararının değişip değişmeyeceğini sorgula.",
    fallbackQuestion: "Beklediğin sonuç gerçekleşmezse kararın değişir mi?",
    explanation: "Yanıtında öne çıkardığın sonuç gerekçesini doğrudan kendi örneğin üzerinden sınamak için soruyorum."
  },
  evidence: {
    moveType: "evidence_test",
    logicalTension: "Kullanıcı gözlem, deneyim veya kanıta dayandı; bu dayanağı zayıflatacak veya yeniden değerlendirtmeye yetecek somut karşı-gözlemi sorgula.",
    fallbackQuestion: "Hangi yeni gözlem veya bilgi bu görüşünü yeniden düşünmene yol açardı?",
    explanation: "Yanıtındaki bilgi veya deneyim dayanağının hangi koşullarda geçerli kaldığını sınamak için soruyorum."
  },
  principle: {
    moveType: "principle_conflict",
    logicalTension: "Kullanıcı bir ilke, hak veya kurala dayandı; aynı somut bağlamda bu ilkenin başka bir güçlü ilkeyle çatıştığı sınır durumu sorgula.",
    fallbackQuestion: "Dayandığın ilke başka bir temel ilkeyle çatışırsa hangisine öncelik verirsin?",
    explanation: "Yanıtındaki ilkesel dayanağın zor bir çatışma anında nasıl işleyeceğini anlamak için soruyorum."
  },
  mixed: {
    moveType: "mixed_priority",
    logicalTension: "Kullanıcı birden çok gerekçe türünü (ör. ilke ve sonuç) birlikte kullandı; bu iki dayanak farklı yönleri gösterdiğinde hangisinin ağır basacağını sorgula.",
    fallbackQuestion: "Söylediğin dayanaklar farklı kararları desteklerse aralarında nasıl öncelik kurarsın?",
    explanation: "Yanıtındaki farklı dayanakların çakıştığı noktada hangisinin belirleyici olduğunu anlamak için soruyorum."
  },
  general: {
    moveType: "assumption_probe",
    logicalTension: "Kullanıcı açık bir gerekçe sundu; bu gerekçenin arkasındaki örtük varsayımı ve geçersiz kalacağı somut istisnayı kullanıcının kendi örneği üzerinden sorgula.",
    fallbackQuestion: "Söylediğin gerekçenin tek başına yetmeyeceği somut bir durum nasıl olurdu?",
    explanation: "Yanıtındaki gerekçenin sınırını ve dayandığı varsayımı netleştirmek için soruyorum."
  },
  unmarked: {
    moveType: "clarify_basis",
    logicalTension: "Kullanıcı bir tutum belirtti ancak temel gerekçesini açıkça ayırmadı; kendi cümlesindeki somut ifadeye değinerek bu tutumun arkasındaki asıl ölçütü sor.",
    fallbackQuestion: "Bu görüşü savunurken senin için en belirleyici olan ölçüt nedir?",
    explanation: "Yanıtındaki tutumun arkasındaki temel ölçütü netleştirmek için soruyorum."
  }
};

export function extractAnchorTerms(text, limit = 5) {
  const normalized = String(text || "").normalize("NFC").toLocaleLowerCase("tr-TR");
  const words = normalized.match(/\p{L}{4,}/gu) || [];
  const seen = new Set();
  const anchors = [];
  for (const w of words) {
    if (STOP_WORDS.has(w) || seen.has(w)) continue;
    seen.add(w);
    anchors.push(w);
    if (anchors.length >= limit) break;
  }
  return anchors;
}

export function inferDialogueRegister(transcript = [], currentAnswer = "") {
  const customTexts = [
    ...(Array.isArray(transcript) ? transcript.filter(t => t?.isCustom && typeof t.rawText === "string").map(t => t.rawText) : []),
    ...(typeof currentAnswer === "string" && currentAnswer.trim() ? [currentAnswer] : [])
  ].slice(-3);

  if (!customTexts.length) return "balanced";

  const combined = customTexts.join(" ").normalize("NFC");
  const words = combined.match(/\p{L}+/gu) || [];
  const avgWords = words.length / customTexts.length;
  const philMatches = (combined.match(PHILOSOPHICAL_TERMS) || []).length;
  const hasStructuredClause = /(?:ancak|dolayısıyla|öte yandan|koşulda|bağlamda|aksine|varsayım)/iu.test(combined);

  if (philMatches >= 2 || (avgWords >= 22 && (philMatches >= 1 || hasStructuredClause))) {
    return "philosophical";
  }
  if (avgWords <= 11 && philMatches === 0 && !hasStructuredClause) {
    return "everyday";
  }
  return "balanced";
}

export function buildSocraticMoveBrief({
  answerText = "",
  transcript = [],
  domain = "",
  customTopic = "",
  strategy = null,
  guidedPreference = null,
  learnedHint = null,
  currentEffects = null,
  tensionsDetected = [],
  formalFindings = [],
  experienceStore = null,
  brainModel = SADE_BRAIN_MODEL
} = {}) {
  const cleanAnswer = String(answerText || "").normalize("NFC").trim();
  if (!cleanAnswer) return null;

  const reason = readExplicitReason(cleanAnswer);
  const anchorTerms = extractAnchorTerms(reason?.quote || cleanAnswer, 5);
  const wordCount = (cleanAnswer.match(/\p{L}+/gu) || []).length;

  // Even without an explicit "çünkü", a substantive multi-concept answer deserves an assumption probe
  // rather than a generic "why?" template.
  let reasonType = !reason
    ? (wordCount >= 6 && anchorTerms.length >= 3 ? "general" : "unmarked")
    : (reason.types.length > 1 ? "mixed" : reason.types[0] || "general");

  const template = MOVE_BY_REASON[reasonType] || MOVE_BY_REASON.unmarked;
  const userQuote = (reason?.quote || cleanAnswer).slice(0, 180);
  const toneRegister = inferDialogueRegister(transcript, cleanAnswer);
  const cleanPref = (guidedPreference && GUIDED_PREFERENCE_NOTES[guidedPreference]) ? guidedPreference : null;

  const longRangeTension = detectLongRangeTension({
    transcript,
    currentAnswer: cleanAnswer,
    currentEffects,
    tensionsDetected,
    formalFindings
  });

  const CANDIDATE_MOVES_BY_REASON = {
    general: ["assumption_probe", "principle_conflict", "consequence_tradeoff", "evidence_test"],
    mixed: ["mixed_priority", "principle_conflict", "consequence_tradeoff"],
    unmarked: ["clarify_basis", "assumption_probe"],
    consequence: ["consequence_tradeoff", "assumption_probe"],
    evidence: ["evidence_test", "assumption_probe"],
    principle: ["principle_conflict", "assumption_probe"]
  };

  const topicBucket = inferTopicBucket({
    topic: customTopic,
    domain,
    answerText: cleanAnswer,
    anchorTerms
  });

  let effectiveMoveType = template.moveType;
  let brainDecision = null;
  if (longRangeTension && (longRangeTension.severity === "high" || reasonType === "unmarked" || reasonType === "general")) {
    effectiveMoveType = "boundary_confrontation";
    const score = scoreMoveWithBrain("boundary_confrontation", experienceStore, brainModel, topicBucket);
    brainDecision = {
      modelVersion: brainModel?.modelVersion || SADE_BRAIN_MODEL.modelVersion,
      topicBucket,
      contextualWeightUsed: typeof brainModel?.moveWeightsByTopic?.[topicBucket]?.boundary_confrontation === "number",
      selectedMove: "boundary_confrontation",
      selectedScore: score,
      reason: "long_range_tension"
    };
  } else {
    const eligible = CANDIDATE_MOVES_BY_REASON[reasonType] || [template.moveType];
    const scored = eligible.map(move => ({
      move,
      score: scoreMoveWithBrain(move, experienceStore, brainModel, topicBucket)
    }));
    scored.sort((a, b) => b.score - a.score);
    const defaultEntry = scored.find(s => s.move === template.moveType) || scored[0];
    const topEntry = scored[0];
    const allowBrainOverride = reasonType === "general" || reasonType === "mixed";
    const chosen = allowBrainOverride ? topEntry : defaultEntry;
    effectiveMoveType = chosen.move;
    brainDecision = {
      modelVersion: brainModel?.modelVersion || SADE_BRAIN_MODEL.modelVersion,
      topicBucket,
      contextualWeightUsed: typeof brainModel?.moveWeightsByTopic?.[topicBucket]?.[chosen.move] === "number",
      selectedMove: chosen.move,
      selectedScore: chosen.score,
      candidates: scored
    };
  }

  const moveTemplatesByType = {
    consequence_tradeoff: MOVE_BY_REASON.consequence,
    evidence_test: MOVE_BY_REASON.evidence,
    principle_conflict: MOVE_BY_REASON.principle,
    mixed_priority: MOVE_BY_REASON.mixed,
    assumption_probe: MOVE_BY_REASON.general,
    clarify_basis: MOVE_BY_REASON.unmarked
  };
  const activeTemplate = moveTemplatesByType[effectiveMoveType] || template;

  const tensionParts = [activeTemplate.logicalTension];
  if (longRangeTension) {
    tensionParts.push(
      `UZUN MENZİLLİ GERİLİM (${longRangeTension.earlierStage}. tur vs. ${longRangeTension.currentStage}. tur): ${longRangeTension.summaryTr} Kullanıcıya daha önce "${longRangeTension.earlierQuote}" çizgisini savunduğunu hatırlatıp şu anki yanıtıyla aradaki kesin sınırı sor.`
    );
  }
  if (anchorTerms.length > 0 && !reason) {
    tensionParts.push(`Kullanıcı özellikle şu kavramları öne çıkardı: ${anchorTerms.slice(0, 4).join(", ")}. Genel bir "neden?" sorusu yerine doğrudan bu fikrin örtük varsayımını veya kırılma noktasını sorgula.`);
  }
  if (cleanPref) {
    tensionParts.push(GUIDED_PREFERENCE_NOTES[cleanPref]);
  }

  return {
    moveType: effectiveMoveType,
    reasonType,
    toneRegister,
    guidedPreference: cleanPref,
    learnedHint: learnedHint && typeof learnedHint === "object"
      ? {
          totalInteractions: Number(learnedHint.totalInteractions) || 0,
          dominantRegister: learnedHint.dominantRegister || null,
          preferredStyle: learnedHint.preferredStyle || null,
          topPerformingMove: learnedHint.topPerformingMove || null
        }
      : null,
    longRangeTension,
    brainDecision,
    topicBucket,
    topicFocus: String(customTopic || domain || "").trim().slice(0, 140),
    userQuote,
    anchorTerms,
    logicalTension: tensionParts.join(" "),
    fallbackQuestion: strategy?.questionText || (longRangeTension ? longRangeTension.confrontationPromptTr : activeTemplate.fallbackQuestion),
    explanation: longRangeTension ? longRangeTension.explanationTr : activeTemplate.explanation
  };
}
