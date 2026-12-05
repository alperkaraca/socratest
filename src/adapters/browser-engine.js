/**
 * Thin Browser Adapter between index.html UI and SADE Core (src/core/*).
 *
 * Architectural invariant:
 * - ZERO independent contradiction or inference logic lives here.
 * - ALL acceptance, revision, removal, relation, inference (Modus Ponens / Hypothetical Syllogism),
 *   tension detection, and graph generation are delegated strictly to src/core/*.
 */
import {
  MODALITIES,
  KINDS,
  RELATIONS,
  SCHEMA_VERSION,
  term,
  normalizeWhitespace,
  MAX_ACCEPTED,
  validateDraft,
  normalizeLegacyProposition
} from "../core/model.js";
import { createSession } from "../core/session.js";
import { buildSocraticFollowUpHints, getRelationLabelTr } from "../core/followups.js";
import {
  DIALOGUE_MODES,
  STAGES_META,
  getDialogueMode,
  getMaxStages,
  isFinalStage,
  getOptionCount,
  getStageMeta
} from "../core/dialogue-config.js";

export {
  MODALITIES,
  KINDS,
  RELATIONS,
  SCHEMA_VERSION,
  term,
  normalizeWhitespace,
  MAX_ACCEPTED,
  validateDraft,
  normalizeLegacyProposition,
  buildSocraticFollowUpHints,
  getRelationLabelTr,
  DIALOGUE_MODES,
  STAGES_META,
  getDialogueMode,
  getMaxStages,
  isFinalStage,
  getOptionCount,
  getStageMeta
};

export function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeUrl(url) {
  if (typeof url !== "string") return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch (e) {
    return "";
  }
  return "";
}

export function splitIntoClaims(rawText) {
  const cleaned = String(rawText || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return [];
  const sentences = cleaned
    .split(/(?<=[.!?;])\s+/)
    .map(s => s.trim())
    .filter(s => s.length >= 4);
  const result = [];
  sentences.forEach(s => {
    const pivotParts = s
      .split(/\s*,\s*(?=(?:ancak|ama|fakat|öte yandan|buna karşın|lakin)\b)/i)
      .map(x => x.trim())
      .filter(Boolean);
    if (pivotParts.length > 1 && pivotParts.every(x => x.length >= 8)) {
      pivotParts.forEach(part => result.push(part));
    } else {
      result.push(s);
    }
  });
  return result.length ? result.slice(0, 4) : [cleaned];
}

function stemTurkishPredicate(word) {
  let w = term(word).replace(/[^a-zçğıöşü]/g, "");
  if (w.length <= 4) return w;
  w = w.replace(
    /(mamalıdır|memelidir|mamalı|memeli|malıdır|melidir|malı|meli|mamıştır|memiştir|mamış|memiş|madır|medir|madı|medi|maz|mez|mıyor|miyor|muyor|müyor|mıştır|miştir|muştur|müştür|mış|miş|muş|müş|tır|tir|tur|tür|dır|dir|dur|dür|dı|di|du|dü|tı|ti|tu|tü|yor|ecek|acak|ır|ir|ur|ür)$/,
    ""
  );
  return w.length >= 3 ? w : term(word).replace(/[^a-zçğıöşü]/g, "");
}

function cleanClauseForAtom(text) {
  const stopWords = new Set([
    "ve", "veya", "için", "ama", "fakat", "ancak", "çünkü", "değil", "değildir", "olarak",
    "aynı", "bu", "şu", "o", "bir", "da", "de", "daha", "kadar", "göre", "ise", "eğer"
  ]);
  const tokens = term(text)
    .replace(/[^a-zçğıöşü\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter(w => !stopWords.has(w))
    .map((w, idx, arr) => (idx === arr.length - 1 ? stemTurkishPredicate(w) : w))
    .filter(w => w.length >= 2);
  return tokens.slice(0, 4).join("_").slice(0, 84);
}

/**
 * Conservative Turkish draft extraction (candidate proposal only — never accepted
 * until explicit user review & session.accept()).
 *
 * - Preserves subject + predicate in atom so distinct subjects ("Ali" vs "Ahmet")
 *   and distinct predicates ("çalıştı" vs "uyumadı", "özgür" vs "ölümsüz") NEVER collide.
 * - Preserves temporal & situational qualifiers ("dün" vs "bugün", "sınav" vs "iş görüşmesi",
 *   "baskı altında") in scope.
 * - Detects universal/existential quantifiers ("bütün/tüm/her" vs "bazı/kimi") and marks
 *   them as unformalized / belirsiz instead of naively collapsing to P / ¬P.
 * - Recognizes explicit conditional ("Eğer X ise Y" / "X ise Y") for Horn rules.
 */
function makeUnformalizedDraft(quote, modality, scope, concept = "", unformalizedReason = "") {
  const safeScope = term(scope || "belirsiz").slice(0, 84) || "belirsiz";
  const safeConcept = term(concept || "").slice(0, 84);
  return {
    quote,
    statement: quote,
    concept: safeConcept,
    modality,
    scope: safeScope,
    kind: "unformalized",
    atom: "",
    negated: false,
    conditions: [],
    exceptions: [],
    reasons: [],
    values: [],
    ...(unformalizedReason ? { unformalizedReason } : {})
  };
}

export function buildPropositionDraft(rawText) {
  const quote = normalizeWhitespace(rawText).slice(0, 1180);
  const lower = term(quote);

  const modality = /(meli|malı|gerekir|zorunlu|olmalıdır|yasak|korunmalıdır|haklıdır)(?=$|[\s.,!?;:])/.test(lower)
    ? "normative"
    : /(değerlidir|değerli|iyidir|kötüdür|güzeldir|üstündür|anlamlıdır|azalır|artar)(?=$|[\s.,!?;:])/.test(lower)
      ? "evaluative"
      : "descriptive";

  // Conservative semantic guards: never force unreliable surface forms into formal atoms/rules
  const isQuestion = quote.includes("?") || /(^|\s)(mı|mi|mu|mü|mısın|misin|musun|müsün|mıdır|midir|mudur|müdür|neden|niçin|niye|acaba|hangi|kim|kimin|ne zaman)(?=$|[\s.,!?;:])/.test(lower);
  if (isQuestion) {
    return makeUnformalizedDraft(quote, modality, "belirsiz", "", "question");
  }

  const isQuotation = /["“”«»]/.test(quote) || /(^|\s)(dedi ki|diyor ki|söyledi|iddia ediyor|iddia etti|ona göre|filozofa göre|socrates'e göre|kant'a göre|platon'a göre)(?=$|[\s.,!?;:])/.test(lower);
  if (isQuotation) {
    return makeUnformalizedDraft(quote, modality, "belirsiz", "", "quotation");
  }

  const isHypothetical = /(^|\s)(varsayalım|diyelim ki|farz edelim|keşke|olsaydı|olmasaydı|yapsaydı|etseydi|gelseydi)(?=$|[\s.,!?;:])/.test(lower) ||
    /[a-zçğıöşü]{3,}(?:saydı|seydi|saydım|seydim|saydık|seydik|saydın|seydin)(?=$|[\s.,!?;:])/.test(lower);
  if (isHypothetical) {
    return makeUnformalizedDraft(quote, modality, "belirsiz", "", "hypothetical");
  }

  const isEpistemicUncertain = /(^|\s)(sanırım|sanıyorum|galiba|belki|muhtemelen|olasılıkla|olabilir|olamaz mı|emin değilim|bilmiyorum|şüpheliyim|kuşkuluyum|görünüyor|gibi geliyor|büyük ihtimalle)(?=$|[\s.,!?;:])/.test(lower);
  if (isEpistemicUncertain) {
    return makeUnformalizedDraft(quote, modality, "belirsiz", "", "epistemic_uncertainty");
  }

  const isFutureOrPossibility = /(^|\s)(gelecekte|ileride|muhtemel)(?=$|[\s.,!?;:])/.test(lower) ||
    /[a-zçğıöşü]{3,}(?:ebilir|abilir|ebilecek|abilecek|ecektir|acaktır|ecek|acak)(?=$|[\s.,!?;:])/.test(lower);
  if (isFutureOrPossibility) {
    return makeUnformalizedDraft(quote, modality, "belirsiz", "", "future_or_possibility");
  }

  const hasQuantifier = /(^|\s)(bütün|tüm|hepsi|herkes|her\s+[a-zçğıöşü]+|bazı|kimi|çoğu|birçok|hiçbir|hiç kimse|kimse)(?=$|[\s.,!?;:])/.test(lower);
  const temporalTokens = [];
  if (/(^|\s)(dün|geçen|önceki)(?=$|[\s.,!?;:])/.test(lower)) temporalTokens.push("dün");
  if (/(^|\s)(bugün|şimdi|şu an)(?=$|[\s.,!?;:])/.test(lower)) temporalTokens.push("bugün");
  if (/(^|\s)(yarın|gelecekte)(?=$|[\s.,!?;:])/.test(lower)) temporalTokens.push("yarın");

  // Extract explicit situational/locative scope without stripping subject
  let locScope = "";
  let workingText = lower;

  // Remove temporal markers from workingText so atom reflects subject+predicate
  workingText = workingText.replace(/(^|\s)(dün|bugün|yarın|şimdi|aynı|bazen|kimi zaman|bazı durumlarda)(?=$|[\s.,!?;:])/g, " ").replace(/\s+/g, " ").trim();

  const condPrefix = workingText.match(/^([a-zçğıöşü\s]{3,32}?)(?:ndaysa|ndeyse|taysa|teyse|daysa|deyse|ysa|yse)(?=$|[\s.,!?;:])/);
  if (condPrefix) {
    locScope = /baskı altı/.test(condPrefix[0]) ? "baskı altında" : term(condPrefix[1]);
    workingText = workingText.slice(condPrefix[0].length).trim() || workingText;
  } else {
    // Match locative phrase anywhere: e.g. "iş görüşmesinde", "toplantıda", "sınavda", "evde"
    const locMatch = workingText.match(/\b(iş görüşmesin|toplantı|sınav|ev|okul|mahkeme|aile|toplum|savaş|kriz)(?:de|da|te|ta|nde|nda)(?=$|[\s.,!?;:])/);
    if (locMatch) {
      locScope = locMatch[1] === "iş görüşmesin" ? "iş görüşmesi" : locMatch[1];
      workingText = (workingText.slice(0, locMatch.index) + " " + workingText.slice(locMatch.index + locMatch[0].length))
        .replace(/\s+/g, " ")
        .trim();
    } else {
      const genericLoc = workingText.match(/^([a-zçğıöşü\s]{2,26}?)(?:nde|nda|te|ta|de|da)(?=$|[\s.,!?;:])/);
      if (genericLoc) {
        locScope = term(genericLoc[1]);
        workingText = workingText.slice(genericLoc[0].length).trim() || workingText;
      }
    }
  }

  let scope = "genel";
  if (/(bazen|bazı durum|kimi zaman|koşula göre|duruma göre)/.test(lower) || hasQuantifier) {
    scope = "belirsiz";
  } else if (temporalTokens.length && locScope) {
    scope = `${temporalTokens[0]} · ${locScope}`;
  } else if (temporalTokens.length) {
    scope = temporalTokens[0];
  } else if (locScope) {
    scope = locScope;
  }

  // Check explicit conditional rule: "Eğer A ise B" or "A ise B"
  const NEGATIVE_COND_RE = /(^|\s)(değil|değildir|değilse|yok|yoksa|olmaz|olmazsa|olmasa|etmezse|yapmazsa)(?=$|[\s.,!?;:])|[a-zçğıöşü]{3,}(?:mazsa|mezse|masa|mese|madıkça|medikçe|mıyorsa|miyorsa|muyorsa|müyorsa|madıysa|mediyse|maz|mez|mıyor|miyor|madı|medi)(?=$|[\s.,!?;:])/;

  // Guard standalone negative conditional clauses like "Eğer yağmur yağmazsa..." or "Özgür değilse..."
  if (/(^|\s)eğer(?=$|[\s.,!?;:])/.test(lower) || /[a-zçğıöşü]{3,}(?:mazsa|mezse|masa|mese|madıkça|medikçe|madıysa|mediyse)(?=$|[\s.,!?;:])/.test(lower) || /(^|\s)(değilse|yoksa|olmazsa|olmasa)(?=$|[\s.,!?;:])/.test(lower)) {
    const ruleMatch = workingText.match(/^(?:eğer\s+)?(.{3,90}?)\s+ise\s+(.{3,120})$/);
    if (!ruleMatch) {
      // Negative or complex conditional without safe positive Horn form
      return makeUnformalizedDraft(quote, modality, "belirsiz", "", "negative_or_complex_condition");
    }
    if (NEGATIVE_COND_RE.test(ruleMatch[1])) {
      return makeUnformalizedDraft(quote, modality, "belirsiz", "", "negative_condition");
    }
  }

  const ruleMatch = workingText.match(/^(?:eğer\s+)?(.{3,90}?)\s+ise\s+(.{3,120})$/);
  if (ruleMatch && !hasQuantifier) {
    if (NEGATIVE_COND_RE.test(ruleMatch[1])) {
      return makeUnformalizedDraft(quote, modality, "belirsiz", "", "negative_condition");
    }
    const condAtom = cleanClauseForAtom(ruleMatch[1]);
    const consClause = ruleMatch[2];
    const consNeg = /(değil|değildir|yoktur|olmaz|etmez|yapmaz|verilmez|yasaktır|redded|[a-zçğıöşü]+(?:mamalı|memeli|mamış|memiş|madı|medi|mıyor|miyor|muyor|müyor|maz|mez)(?:tır|tir|tur|tür|dır|dir|dur|dür)?(?=$|[\s.,!?;:]))/.test(consClause);
    const consAtom = cleanClauseForAtom(consClause);
    if (condAtom && consAtom) {
      return {
        quote,
        statement: quote,
        concept: (condAtom.split("_")[0] || "").slice(0, 84),
        modality,
        scope: term(scope).slice(0, 84) || "genel",
        kind: "rule",
        atom: consAtom.slice(0, 84),
        negated: consNeg,
        conditions: [condAtom.slice(0, 84)],
        exceptions: [],
        reasons: [],
        values: []
      };
    }
  }

  const negated = /(değil|değildir|yoktur|olmaz|etmez|yapmaz|verilmez|yasaktır|redded|[a-zçğıöşü]+(?:mamalı|memeli|mamış|memiş|madı|medi|mıyor|miyor|muyor|müyor|maz|mez)(?:tır|tir|tur|tür|dır|dir|dur|dür)?(?=$|[\s.,!?;:]))/.test(lower);

  if (hasQuantifier) {
    return {
      quote,
      statement: quote,
      concept: cleanClauseForAtom(workingText).split("_")[0] || "",
      modality,
      scope: "belirsiz",
      kind: "unformalized",
      atom: "",
      negated: false,
      conditions: [],
      exceptions: [],
      reasons: [],
      values: []
    };
  }

  const atom = cleanClauseForAtom(workingText);
  if (!atom) {
    return {
      quote,
      statement: quote,
      concept: "",
      modality,
      scope,
      kind: "unformalized",
      atom: "",
      negated: false,
      conditions: [],
      exceptions: [],
      reasons: [],
      values: []
    };
  }

  return {
    quote,
    statement: quote,
    concept: (atom.split("_")[0] || "").slice(0, 84),
    modality,
    scope: term(scope).slice(0, 84) || "genel",
    kind: "literal",
    atom: atom.slice(0, 84),
    negated,
    conditions: [],
    exceptions: [],
    reasons: [],
    values: []
  };
}

export function buildClaimDrafts(rawText) {
  return splitIntoClaims(rawText).map((claimText, idx) => ({
    ...buildPropositionDraft(claimText),
    draftIndex: idx
  }));
}

export function createBrowserSadeAdapter() {
  const session = createSession();

  function getAnalysis() {
    const graph = session.graph();
    const hints = buildSocraticFollowUpHints(graph);
    const propositions = session.list();
    const derived = graph.nodes.filter(n => n.status === "derived");
    return { graph, hints, propositions, derived };
  }

  return {
    session,
    draftSingle: buildPropositionDraft,
    draftClaims: buildClaimDrafts,
    accept(draft, source, origin = "local", replaceId) {
      const record = session.accept(draft, source, origin, replaceId);
      return { record, ...getAnalysis() };
    },
    acceptMany(items) {
      const records = session.acceptMany(items);
      return { records, ...getAnalysis() };
    },
    revise(id, patch) {
      const record = session.revise(id, patch);
      return { record, ...getAnalysis() };
    },
    reject(draft, reason) {
      return session.reject(draft, reason);
    },
    remove(id) {
      session.remove(id);
      return getAnalysis();
    },
    relate(source, target, relation) {
      session.relate(source, target, relation);
      return getAnalysis();
    },
    unrelate(source, target, relation) {
      session.unrelate(source, target, relation);
      return getAnalysis();
    },
    snapshot() {
      return session.snapshot();
    },
    restore(snap) {
      session.restore(snap);
      return getAnalysis();
    },
    clear() {
      session.clear();
      return getAnalysis();
    },
    analyze: getAnalysis,
    /**
     * Evaluates an ad-hoc array of user-confirmed propositions strictly through a temporary
     * SADE session (Single Source of Truth — zero parallel contradiction logic).
     */
    evaluateBatch(records) {
      const temp = createSession();
      for (const item of records || []) {
        if (!item || item.status !== "user_confirmed") continue;
        const normalized = normalizeLegacyProposition(item, item.id || undefined);
        if (!normalized) continue;
        const accepted = temp.accept(normalized, normalized.quote, normalized.origin);
        if (item.stageLabel) accepted.stageLabel = item.stageLabel;
      }
      const graph = temp.graph();
      return {
        graph,
        hints: buildSocraticFollowUpHints(graph),
        derived: graph.nodes.filter(n => n.status === "derived")
      };
    }
  };
}
