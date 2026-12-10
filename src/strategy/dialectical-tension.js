/**
 * Socratest Sprint 16 — Long-Range Dialectical Tension & Adaptive Deepening
 * Uzun Menzilli Diyalektik Gerilim Tespiti ve Adaptif Derinleşme
 *
 * Architectural invariant / Mimari değişmez:
 * - Pure, deterministic, browser/Node agnostic (ZERO browser storage or UI coupling).
 * - Operates strictly on the active dialogue's transcript, vectors, and formal findings.
 */
import { readExplicitReason } from "./answer-grounded-followup.js";

const ABSOLUTIST_OR_PRINCIPLE_RE = /(?:her zaman|asla|mutlaka|kesinlikle|her koşulda|istisnasız|hiçbir zaman|daima|koşulsuz|dokunulmaz|vazgeçilmez|evrensel|ilke|kural|hak|ödev|sorumluluk)/iu;
const STRONG_ABSOLUTIST_RE = /(?:her zaman|asla|mutlaka|kesinlikle|her koşulda|istisnasız|hiçbir zaman|daima|koşulsuz)/iu;
const EXCEPTION_OR_CONCESSION_RE = /(?:ama|ancak|fakat|istisna|duruma göre|koşul|bazen|esnet|zarar|koru|tehlike|insan|hayat|somut|pratik|çoğunlukla|hariç|dışında|sınır|değişir|şart)/iu;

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

/**
 * Detects a cross-turn dialectical tension between an earlier turn and the current turn.
 *
 * Supports two calling conventions:
 * 1) Mid-turn (before current answer is pushed): `transcript` has prior turns, `currentAnswer` is the active reply.
 * 2) End-of-turn / post-push (e.g. inside finishDialogue): `currentAnswer` is omitted and the last item of `transcript` is treated as the current turn.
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
    // Check if the last transcript turn is already identical to currentAnswer (e.g. post-push call)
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

  // 1. Direct formal contradiction or recorded axiom tension across turns
  const formalContradiction = Array.isArray(formalFindings)
    ? formalFindings.find(f => f && (f.kind === "direct_contradiction" || f.type === "direct_contradiction"))
    : null;
  const recordedTension = Array.isArray(tensionsDetected) && tensionsDetected.length > 0
    ? tensionsDetected[0]
    : null;

  if ((formalContradiction || recordedTension) && earlierTurns.length >= 1) {
    const anchorTurn = earlierTurns[0];
    const earlierStage = Number(anchorTurn.stage) || 1;
    const earlierQuote = cleanSnippet(getTurnText(anchorTurn), 110);
    const title = formalContradiction?.title || recordedTension?.title || "İlke ve Uygulama Gerilimi";
    if (earlierQuote && normalizeForCompare(earlierQuote) !== activeNorm) {
      return {
        kind: "formal_tension",
        severity: "high",
        earlierStage,
        currentStage,
        earlierQuote,
        currentQuote,
        axisOrBasis: title,
        summaryTr: `${earlierStage}. turdaki duruşun ile ${currentStage}. turdaki yanıtın arasında “${title}” ekseninde doğrudan bir diyalektik gerilim oluştu.`,
        confrontationPromptTr: `${earlierStage}. turda “${earlierQuote}” çizgisini savunmuştun; şimdi ise “${currentQuote}” diyorsun. Bu ikisi arasında kırılma çizgisini tam olarak nereye koyuyorsun?`,
        explanationTr: `SADE ${earlierStage}. turdaki ilken ile son yanıtın arasındaki gerilimi yüzleştiriyor.`
      };
    }
  }

  // 2. Absolutist / universal principle in an earlier turn vs. concrete exception or concession now
  if (EXCEPTION_OR_CONCESSION_RE.test(activeText)) {
    // Prefer the earliest turn with a strong absolutist or principle stance
    let bestEarlier = null;
    let bestStrong = false;
    for (let i = 0; i < earlierTurns.length; i += 1) {
      const turn = earlierTurns[i];
      const text = getTurnText(turn);
      if (!text || normalizeForCompare(text) === activeNorm) continue;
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
      const severity = (bestStrong || stageGap >= 2) ? "high" : "medium";
      return {
        kind: "principle_exception",
        severity,
        earlierStage,
        currentStage,
        earlierQuote,
        currentQuote,
        axisOrBasis: "İlke ve İstisna Sınırı",
        summaryTr: `${earlierStage}. turda genel bir ilke ortaya koydun; ${currentStage}. turda ise bu ilkeyi esneten bir istisna veya sınır getirdin.`,
        confrontationPromptTr: `${earlierStage}. turda “${earlierQuote}” diyerek güçlü bir ilke kurmuştun; az önce ise “${currentQuote}” diyerek bunu esnettin. İlkenin geçerliliğini yitirdiği sınır tam olarak nerede başlıyor?`,
        explanationTr: `SADE ${earlierStage}. turdaki genel ilken ile son yanıtındaki istisna arasındaki sınırı sınamak için bu soruyu seçti.`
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
          summaryTr: `“${axisLabel}” ekseninde ${earlierStage}. turdaki yönelimin ile ${currentStage}. turdaki tercihin karşıt kutuplara kaydı.`,
          confrontationPromptTr: `${axisLabel} konusunda ${earlierStage}. turda “${earlierQuote}” yönünde dururken şimdi “${currentQuote}” tarafına kaydın. Bu iki durumu birbirinden ayıran temel ölçüt ne?`,
          explanationTr: `SADE ${axisLabel} eksenindeki yön değişimini netleştirmek için uzun menzilli bir sınır sorusu üretti.`
        };
      }
    }
  }

  // 4. Reason-basis shift (e.g., principle in an earlier turn vs. consequence now, or vice versa)
  const currentReason = readExplicitReason(activeText);
  const curType = currentReason?.types?.length === 1 ? currentReason.types[0] : null;
  if (curType === "principle" || curType === "consequence") {
    const oppositeType = curType === "principle" ? "consequence" : "principle";
    for (let i = 0; i < earlierTurns.length; i += 1) {
      const turn = earlierTurns[i];
      const text = getTurnText(turn);
      if (!text || normalizeForCompare(text) === activeNorm) continue;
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
          summaryTr: `${earlierStage}. turda ${oppositeType === "principle" ? "ilke" : "sonuç"} temelli bir gerekçe sunarken, ${currentStage}. turda ${curType === "principle" ? "ilke" : "sonuç"} odaklı bir gerekçeye geçtin.`,
          confrontationPromptTr: `${earlierStage}. turda ${oppositeType === "principle" ? "ilkeleri" : "sonuçları"} öne çıkarırken az önce ${curType === "principle" ? "ilkelere" : "sonuçlara"} dayandın. Bu ikisi gerçekten çakıştığında son sözü hangisi söylemeli?`,
          explanationTr: `SADE önceki turlardaki gerekçe dayanağın ile son yanıtındaki dayanak arasındaki geçişi sınamak istedi.`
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
    invitationTitleTr: "SADE Keskin Bir Sınır Gerilimi Yakaladı",
    invitationBodyTr: `${tension.summaryTr} İstersen tek bir ek turla bu iki düşünce arasındaki sınırı netleştirip felsefi portreni derinleştirebilirsin.`,
    buttonLabelTr: "1 Tur Daha Derinleş →"
  };
}
