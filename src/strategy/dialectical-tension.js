/**
 * Socratest Sprint 16 / 16.1 — Long-Range Dialectical Tension & Adaptive Deepening
 * Uzun Menzilli Diyalektik Gerilim Tespiti ve Adaptif Derinleşme
 *
 * Architectural invariant / Mimari değişmez:
 * - Pure, deterministic, browser/Node agnostic (ZERO browser storage or UI coupling).
 * - Requires genuine topical/conceptual grounding between turns (no cross-topic false positives).
 * - Distinguishes operational elaboration (e.g., naming a review mechanism) from principle reversal.
 * - Anchors formal contradictions strictly to their real source turn (never blindly Turn 1).
 */
import { readExplicitReason } from "./answer-grounded-followup.js";

const ABSOLUTIST_OR_PRINCIPLE_RE = /(?:her zaman|asla|mutlaka|kesinlikle|her koşulda|istisnasız|hiçbir zaman|daima|koşulsuz|dokunulmaz|vazgeçilmez|evrensel|ilke|kural|hak|ödev|sorumluluk)/iu;
const STRONG_ABSOLUTIST_RE = /(?:her zaman|asla|mutlaka|kesinlikle|her koşulda|istisnasız|hiçbir zaman|daima|koşulsuz)/iu;
const EXCEPTION_OR_RELAXATION_RE = /(?<![a-zçğıöşü])(?:istisna|esnet|duruma göre|bazen|hariç|dışında|boz|çiğne|vazgeç|terk et|geçersiz|askıya|sınırla|sınır kon|değişir|şartıyla|koşulda|ama|ancak|fakat)(?![a-zçğıöşü])/iu;
const EXPLICIT_RELAXATION_RE = /(?<![a-zçğıöşü])(?:istisna|esnet|duruma göre|bazen|hariç|dışında|boz|çiğne|vazgeç|terk et|geçersiz|askıya|sınırla|sınır kon|değişir)/iu;
const NEGATED_EXCEPTION_OR_REAFFIRMATION_RE = /(?:hiçbir\s+istisna|istisna\s+(?:tanımam|tanımıyorum|tanımıyor|kabul\s+etmem|kabul\s+etmiyorum|vermem|vermiyorum|yok|olamaz|olmaz|tanınmaz)|istisnasız|aynı\s+ilkenin\s+(?:birbirini\s+tamamlayan|parça|uygulama)|ilkemi\s+değiştir(?:medim|miyorum))/iu;
const OPERATIONAL_ELABORATION_RE = /(?:denetim|mekanizma|usul|prosedür|süreç|mahkeme|yargı|bağımsız|şeffaf|kim karar|nasıl değerlendir|ölçüt|denetlen|hata payı|itiraz yolu)/iu;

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
  "yani", "yine", "yok", "yoksa", "yüzden", "zaten", "zira", "gerekir", "gerek", "önemli",
  "olmalı", "olmalıdır", "vardır", "yoktur", "zaman"
]);

const CONCEPT_CLUSTERS = [
  ["adalet", "adil", "hukuk", "yasa", "kural", "mahkeme", "hakim", "ceza", "hak", "ilke"],
  ["hak", "görev", "ödev", "fayda", "sonuç", "ahlak", "etik", "değer", "ilke", "kural", "karar"],
  ["özgür", "ifade", "sansür", "söz", "konuş", "söyle", "düşünce", "basın", "yasak", "sınır", "zarar", "dokunulmaz"],
  ["zarar", "tehlike", "tehdit", "koru", "hayat", "can", "güven", "şiddet", "saldır"],
  ["yalan", "dürüst", "doğru", "sır", "aldat", "gizle", "sakla", "gerçek"],
  ["yapay", "algoritma", "makine", "otomatik", "irade", "karar", "insan", "teknoloj"],
  ["toplum", "birey", "devlet", "düzen", "eşit", "kamu", "ortak", "komşu", "huzur"],
  ["bilgi", "kanıt", "deney", "akıl", "gözlem", "bilim", "hakikat", "kuşku"],
  ["emek", "not", "ekip", "grup", "paylaş", "ödül", "başarı", "çalış"]
];

const AXIS_LABELS_TR = Object.freeze({
  epistemology: "Bilgi Kaynağı",
  ethics: "Ahlak Temeli",
  society: "Birey ve Toplum",
  freedom: "Özgürlük ve Determinizm",
  ontology: "Varlık ve Anlam",
  justice: "Adalet ve Düzen"
});

function cleanSnippet(text, maxLen = 115) {
  const s = String(text || "")
    .normalize("NFC")
    .replace(/^[“"']+|[”"']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s) return "";
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 1).trim()}…`;
}

function getTurnText(entry) {
  if (!entry || typeof entry !== "object") return "";
  return cleanSnippet(entry.rawText || entry.chosenLabel || "", 180);
}

function normalizeForCompare(text) {
  return String(text || "")
    .normalize("NFC")
    .toLocaleLowerCase("tr-TR")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractContentTokens(text) {
  const norm = normalizeForCompare(text);
  const words = norm.match(/\p{L}{4,}/gu) || [];
  const tokens = [];
  for (const w of words) {
    if (STOP_WORDS.has(w)) continue;
    tokens.push(w);
  }
  return tokens;
}

function getClusterIndices(tokens) {
  const clusters = new Set();
  for (let i = 0; i < CONCEPT_CLUSTERS.length; i += 1) {
    const roots = CONCEPT_CLUSTERS[i];
    if (tokens.some(t => roots.some(r => t.startsWith(r)))) {
      clusters.add(i);
    }
  }
  return clusters;
}

/**
 * Checks whether two turns genuinely share a topic or conceptual domain.
 * Prevents false positives between unrelated statements (e.g., math vs. protecting human life).
 */
export function hasTopicalOverlap(textA, textB) {
  const tokensA = extractContentTokens(textA);
  const tokensB = extractContentTokens(textB);
  if (!tokensA.length || !tokensB.length) return false;

  const stemsA = new Set(tokensA.map(t => t.slice(0, 5)));
  for (const t of tokensB) {
    if (stemsA.has(t.slice(0, 5))) return true;
  }

  const clustersA = getClusterIndices(tokensA);
  const clustersB = getClusterIndices(tokensB);
  for (const c of clustersA) {
    if (clustersB.has(c)) return true;
  }
  return false;
}

function isNegatedExceptionOrReaffirmation(text) {
  return NEGATED_EXCEPTION_OR_REAFFIRMATION_RE.test(text);
}

function isOperationalElaborationOnly(text) {
  return OPERATIONAL_ELABORATION_RE.test(text) && !EXPLICIT_RELAXATION_RE.test(text);
}

/**
 * Finds the actual earlier turn that grounds a formal contradiction or axiom tension.
 * Returns null if no earlier turn genuinely matches (never blindly defaults to Turn 1).
 */
function findMatchingAnchorTurn(earlierTurns, finding, recordedTension, activeNorm) {
  const candidateHints = [];
  if (finding) {
    if (typeof finding.sourceQuote === "string") candidateHints.push(finding.sourceQuote);
    if (typeof finding.premiseQuote === "string") candidateHints.push(finding.premiseQuote);
    if (typeof finding.quote === "string") candidateHints.push(finding.quote);
    if (typeof finding.title === "string") candidateHints.push(finding.title);
    if (typeof finding.rationale === "string") candidateHints.push(finding.rationale);
    if (Array.isArray(finding.propositions)) {
      for (const prop of finding.propositions) {
        if (typeof prop === "string") candidateHints.push(prop);
        else if (prop && typeof prop.sourceQuote === "string") candidateHints.push(prop.sourceQuote);
        else if (prop && typeof prop.text === "string") candidateHints.push(prop.text);
      }
    }
  }
  if (recordedTension) {
    if (typeof recordedTension.title === "string") candidateHints.push(recordedTension.title);
    if (typeof recordedTension.a === "string") candidateHints.push(recordedTension.a);
    if (typeof recordedTension.b === "string") candidateHints.push(recordedTension.b);
  }

  const combinedHints = candidateHints.filter(Boolean).join(" ");
  let bestTurn = null;
  let bestScore = 0;

  for (let i = earlierTurns.length - 1; i >= 0; i -= 1) {
    const turn = earlierTurns[i];
    const text = getTurnText(turn);
    if (!text) continue;
    const norm = normalizeForCompare(text);
    if (norm === activeNorm) continue;

    let score = 0;
    // Exact or substring quote match from formal finding
    for (const h of candidateHints) {
      const hNorm = normalizeForCompare(h);
      if (hNorm.length >= 6 && (norm.includes(hNorm) || hNorm.includes(norm))) {
        score += 5;
      }
    }
    // Axiom match with recordedTension
    if (recordedTension && Array.isArray(turn.inferredAxioms) && turn.inferredAxioms.length) {
      const axJoined = normalizeForCompare(turn.inferredAxioms.join(" "));
      if (recordedTension.a && axJoined.includes(normalizeForCompare(recordedTension.a))) score += 4;
      if (recordedTension.b && axJoined.includes(normalizeForCompare(recordedTension.b))) score += 4;
    }
    // Topical overlap with the finding hints
    if (combinedHints && hasTopicalOverlap(text, combinedHints)) {
      score += 2;
    }

    if (score > bestScore) {
      bestScore = score;
      bestTurn = turn;
    }
  }

  return bestScore >= 2 ? bestTurn : null;
}

/**
 * Detects a cross-turn dialectical tension between an earlier turn and the current turn.
 */
export function detectLongRangeTension({
  transcript = [],
  currentAnswer = "",
  currentEffects = null,
  tensionsDetected = [],
  formalFindings = []
} = {}) {
  const turns = Array.isArray(transcript) ? transcript.filter(Boolean) : [];
  let earlierTurns = [];
  let activeText = cleanSnippet(currentAnswer, 180);
  let activeEffects = currentEffects && typeof currentEffects === "object" ? currentEffects : null;
  let currentStage = turns.length + 1;

  if (activeText) {
    const lastTurn = turns[turns.length - 1];
    const lastText = getTurnText(lastTurn);
    if (lastTurn && normalizeForCompare(lastText) === normalizeForCompare(activeText)) {
      earlierTurns = turns.slice(0, -1);
      activeEffects = activeEffects || lastTurn.effects || null;
      currentStage = Number(lastTurn.stage) || turns.length;
    } else {
      earlierTurns = turns;
      currentStage = turns.length + 1;
    }
  } else if (turns.length >= 2) {
    const lastTurn = turns[turns.length - 1];
    earlierTurns = turns.slice(0, -1);
    activeText = getTurnText(lastTurn);
    activeEffects = activeEffects || lastTurn.effects || null;
    currentStage = Number(lastTurn.stage) || turns.length;
  }

  if (earlierTurns.length === 0 || !activeText) return null;

  const activeNorm = normalizeForCompare(activeText);
  const currentQuote = cleanSnippet(activeText, 110);

  // 1. Direct formal contradiction or recorded axiom tension — anchored to its REAL source turn
  const FORMAL_CONTRADICTION_TYPES = new Set(["direct_contradiction", "contradicts", "formal_contradiction"]);
  const formalContradiction = Array.isArray(formalFindings)
    ? formalFindings.find(f => f && (FORMAL_CONTRADICTION_TYPES.has(f.kind) || FORMAL_CONTRADICTION_TYPES.has(f.type)))
    : null;
  const recordedTension = Array.isArray(tensionsDetected) && tensionsDetected.length > 0
    ? tensionsDetected[0]
    : null;

  if ((formalContradiction || recordedTension) && earlierTurns.length >= 1) {
    const anchorTurn = findMatchingAnchorTurn(earlierTurns, formalContradiction, recordedTension, activeNorm);
    if (anchorTurn) {
      const earlierStage = Number(anchorTurn.stage) || 1;
      const earlierQuote = cleanSnippet(getTurnText(anchorTurn), 110);
      const title = formalContradiction?.title || recordedTension?.title || "İlke ve Uygulama Gerilimi";
      return {
        kind: "formal_tension",
        severity: "high",
        earlierStage,
        currentStage,
        earlierQuote,
        currentQuote,
        axisOrBasis: title,
        summaryTr: `${earlierStage}. turdaki ifaden ile ${currentStage}. turdaki yanıtın arasında “${title}” ekseninde bir gerilim görünüyor.`,
        confrontationPromptTr: `${earlierStage}. turda “${earlierQuote}” çizgisini savunmuştun; şimdi ise “${currentQuote}” diyorsun. Sence bu iki ifade birbiriyle çelişiyor mu, yoksa aynı ilkenin farklı koşullardaki uygulaması mı?`,
        explanationTr: `SADE ${earlierStage}. turdaki ilgili ifaden ile son yanıtın arasındaki olası gerilimi seninle birlikte doğrulamak için soruyor.`
      };
    }
  }

  // 2. Absolutist / universal principle in an earlier turn vs. concrete exception now (with topic overlap, negation & elaboration guard)
  if (EXCEPTION_OR_RELAXATION_RE.test(activeText) && !isNegatedExceptionOrReaffirmation(activeText) && !isOperationalElaborationOnly(activeText)) {
    let bestEarlier = null;
    let bestStrong = false;
    for (let i = 0; i < earlierTurns.length; i += 1) {
      const turn = earlierTurns[i];
      const text = getTurnText(turn);
      if (!text || normalizeForCompare(text) === activeNorm) continue;
      if (!hasTopicalOverlap(text, activeText)) continue;
      const isStrong = STRONG_ABSOLUTIST_RE.test(text);
      const isPrinciple = isStrong || ABSOLUTIST_OR_PRINCIPLE_RE.test(text);
      if (isPrinciple) {
        if (!bestEarlier || (isStrong && !bestStrong)) {
          bestEarlier = turn;
          bestStrong = isStrong;
        }
      }
    }

    if (bestEarlier) {
      const earlierStage = Number(bestEarlier.stage) || 1;
      const stageGap = currentStage - earlierStage;
      const earlierQuote = cleanSnippet(getTurnText(bestEarlier), 110);
      const hasExplicitRelax = EXPLICIT_RELAXATION_RE.test(activeText);
      const severity = (bestStrong && hasExplicitRelax) || (hasExplicitRelax && stageGap >= 2) ? "high" : "medium";
      return {
        kind: "principle_exception",
        severity,
        earlierStage,
        currentStage,
        earlierQuote,
        currentQuote,
        axisOrBasis: "İlke ve İstisna Sınırı",
        summaryTr: `${earlierStage}. turda genel bir ilke ortaya koyduğun görünüyor; ${currentStage}. turda ise aynı meselede bir sınır veya istisna ekledin.`,
        confrontationPromptTr: `${earlierStage}. turda “${earlierQuote}” diyerek genel bir ilke kurmuştun; az önce ise “${currentQuote}” dedin. Bunu önceki ilkeye bir istisna olarak mı görüyorsun, yoksa ilkenin zaten içinde olan bir sınır mı?`,
        explanationTr: `SADE ${earlierStage}. turdaki ilken ile son yanıtındaki sınır arasındaki ilişkiyi netleştirmek için bu soruyu seçti.`
      };
    }
  }

  // 3. Axis vector reversal across turns (opposite signs on the same philosophical axis)
  if (activeEffects && typeof activeEffects === "object") {
    let bestReversal = null;
    for (let i = 0; i < earlierTurns.length; i += 1) {
      const turn = earlierTurns[i];
      const earlierEffects = turn?.effects;
      if (!earlierEffects || typeof earlierEffects !== "object") continue;
      for (const [axis, curValRaw] of Object.entries(activeEffects)) {
        const curVal = Number(curValRaw) || 0;
        const prevVal = Number(earlierEffects[axis]) || 0;
        if (Math.abs(prevVal) >= 7 && Math.abs(curVal) >= 6 && prevVal * curVal < 0) {
          const swing = Math.abs(prevVal) + Math.abs(curVal);
          if (!bestReversal || swing > bestReversal.swing) {
            bestReversal = { turn, axis, prevVal, curVal, swing };
          }
        }
      }
    }

    if (bestReversal) {
      const earlierStage = Number(bestReversal.turn.stage) || 1;
      const earlierQuote = cleanSnippet(getTurnText(bestReversal.turn), 110);
      const axisLabel = AXIS_LABELS_TR[bestReversal.axis] || bestReversal.axis;
      if (earlierQuote && normalizeForCompare(earlierQuote) !== activeNorm) {
        return {
          kind: "axis_reversal",
          severity: bestReversal.swing >= 16 ? "high" : "medium",
          earlierStage,
          currentStage,
          earlierQuote,
          currentQuote,
          axisOrBasis: axisLabel,
          summaryTr: `“${axisLabel}” ekseninde ${earlierStage}. turdaki yönelimin ile ${currentStage}. turdaki tercihin farklı kutuplara yaklaşmış görünüyor.`,
          confrontationPromptTr: `${axisLabel} konusunda ${earlierStage}. turda “${earlierQuote}” yönünde dururken şimdi “${currentQuote}” tarafına yaklaştın. Bu iki durumu birbirinden ayıran temel ölçüt sence ne?`,
          explanationTr: `SADE ${axisLabel} eksenindeki yön değişimini senin ölçütünle netleştirmek için bu sınır sorusunu üretti.`
        };
      }
    }
  }

  // 4. Reason-basis shift (principle vs. consequence) on related topics
  const currentReason = readExplicitReason(activeText);
  const curType = currentReason?.types?.length === 1 ? currentReason.types[0] : null;
  if (curType === "principle" || curType === "consequence") {
    const oppositeType = curType === "principle" ? "consequence" : "principle";
    for (let i = 0; i < earlierTurns.length; i += 1) {
      const turn = earlierTurns[i];
      const text = getTurnText(turn);
      if (!text || normalizeForCompare(text) === activeNorm) continue;
      if (!hasTopicalOverlap(text, activeText)) continue;
      const prevReason = readExplicitReason(text);
      if (prevReason?.types?.includes(oppositeType)) {
        const earlierStage = Number(turn.stage) || 1;
        const earlierQuote = cleanSnippet(text, 110);
        const shiftLabel = curType === "consequence"
          ? "İlkeden Sonuca Kayma"
          : "Sonuçtan İlkeye Kayma";
        return {
          kind: "basis_shift",
          severity: currentStage - earlierStage >= 2 ? "high" : "medium",
          earlierStage,
          currentStage,
          earlierQuote,
          currentQuote,
          axisOrBasis: shiftLabel,
          summaryTr: `${earlierStage}. turda ${oppositeType === "principle" ? "ilke" : "sonuç"} temelli bir gerekçe sunarken, ${currentStage}. turda ${curType === "principle" ? "ilke" : "sonuç"} odaklı bir gerekçeye geçmiş görünüyorsun.`,
          confrontationPromptTr: `${earlierStage}. turda ${oppositeType === "principle" ? "ilkeleri" : "sonuçları"} öne çıkarırken az önce ${curType === "principle" ? "ilkelere" : "sonuçlara"} dayandın. Bu ikisi gerçekten çakıştığında son sözü hangisi söylemeli?`,
          explanationTr: `SADE önceki turlardaki gerekçe dayanağın ile son yanıtındaki dayanak arasındaki önceliği netleştirmek istedi.`
        };
      }
    }
  }

  return null;
}

/**
 * Evaluates whether SADE should invite the user to a single adaptive deepening turn (+1 sharp turn)
 * at the end of a dialogue when a high-value cross-turn tension remains open.
 */
export function evaluateAdaptiveDeepening({
  transcript = [],
  tensionsDetected = [],
  formalFindings = [],
  adaptiveDeepeningUsed = false
} = {}) {
  if (adaptiveDeepeningUsed) {
    return {
      shouldOffer: false,
      reason: "already_used",
      tension: null,
      invitationTitleTr: "",
      invitationBodyTr: "",
      buttonLabelTr: ""
    };
  }

  const turns = Array.isArray(transcript) ? transcript.filter(Boolean) : [];
  if (turns.length < 2) {
    return {
      shouldOffer: false,
      reason: "too_short",
      tension: null,
      invitationTitleTr: "",
      invitationBodyTr: "",
      buttonLabelTr: ""
    };
  }

  const tension = detectLongRangeTension({
    transcript: turns,
    tensionsDetected,
    formalFindings
  });

  if (!tension || tension.severity !== "high") {
    return {
      shouldOffer: false,
      reason: tension ? "medium_tension_only" : "no_tension",
      tension: tension || null,
      invitationTitleTr: "",
      invitationBodyTr: "",
      buttonLabelTr: ""
    };
  }

  return {
    shouldOffer: true,
    reason: tension.kind,
    tension,
    invitationTitleTr: "SADE Bir Sınır Sorusu Yakaladı",
    invitationBodyTr: `${tension.summaryTr} İstersen tek bir ek turla bu iki düşünce arasındaki sınırı birlikte netleştirip portreni güncelleyebilirsin.`,
    buttonLabelTr: "1 Tur Daha Derinleş →"
  };
}
