/**
 * LocalSemanticProvider — Conservative Turkish Rule-Based Semantic Parser (Fallback & Offline Engine).
 *
 * Design principles:
 * - Emits the exact same Sprint 02 Canonical Semantic Knowledge Model as GeminiSemanticProvider.
 * - Passes every output through `validateAndGroundSemanticOutput()`.
 * - Conservative by design: never fabricates claims, never merges distinct subjects/predicates/times,
 *   separates attribution (`Nietzsche ... söylüyordu` vs `ben katılmıyorum`), distinguishes
 *   obligation negation (`konuşmak zorunda değil`) from predicate negation (`konuşmamak zorunda`),
 *   and marks ambiguous/quantified/modal/non-assertive expressions as `unformalized`.
 */
import {
  normalizeWhitespace,
  term,
  makeSafeCanonicalAtom
} from "../core/model.js";
import { validateAndGroundSemanticOutput } from "./validation-pipeline.js";

const ATTRIBUTION_AUTHORS = [
  "nietzsche", "platon", "aristoteles", "socrates", "kant", "spinoza", "descartes",
  "sartre", "hume", "locke", "hobbes", "rousseau", "marx", "hegel", "arendt", "rawls",
  "foucault", "epiktetos", "seneca", "marcus aurelius", "stoacılar", "filozof", "yazar", "uzman"
];

export function splitIntoSemanticClauses(rawText) {
  const cleaned = normalizeWhitespace(rawText);
  if (!cleaned) return [];

  // Split by sentence punctuation first (. ! ? ;)
  const sentences = cleaned
    .split(/(?<=[.!?;])\s+/)
    .map(s => s.trim())
    .filter(s => s.length >= 3);

  const clauses = [];
  for (const sent of sentences) {
    // Split contrastive/attitudinal transitions like "fakat ben ...", "ama ben ...", "ancak ...", "yine de ..."
    const parts = sent
      .split(/\s+(?=(?:fakat|ama|ancak|lakin|oysa|yine de|buna karşın)\s+)/i)
      .map(p => p.trim())
      .filter(p => p.length >= 3);
    if (parts.length > 1) {
      parts.forEach(p => clauses.push(p));
    } else {
      clauses.push(sent);
    }
  }

  return clauses.length ? clauses.slice(0, 4) : [cleaned];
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
    "ve", "veya", "için", "ama", "fakat", "ancak", "lakin", "oysa", "yine", "çünkü",
    "değil", "değildir", "olarak", "aynı", "bu", "şu", "o", "bir", "da", "de",
    "daha", "kadar", "göre", "ise", "eğer", "ki", "bence", "düşünüyorum"
  ]);
  const tokens = term(text)
    .replace(/[^a-zçğıöşü\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter(w => !stopWords.has(w))
    .map((w, idx, arr) => (idx === arr.length - 1 ? stemTurkishPredicate(w) : w))
    .filter(w => w.length >= 2);
  return makeSafeCanonicalAtom(tokens.slice(0, 5).join("_"));
}

function extractSubjectPredicateObject(workingText) {
  const words = term(workingText)
    .replace(/[^a-zçğıöşü\s]/g, " ")
    .split(/\s+/)
    .filter(w => w.length >= 2 && !["ve", "veya", "ama", "fakat", "ancak", "yine", "de", "da", "bir", "bu", "şu"].includes(w));
  if (!words.length) return { subject: "", predicate: "", object: "" };
  if (words.length === 1) return { subject: "", predicate: words[0], object: "" };
  if (words.length === 2) return { subject: words[0], predicate: words[1], object: "" };
  return {
    subject: words[0],
    object: words.slice(1, -1).join(" "),
    predicate: words[words.length - 1]
  };
}

function detectAttribution(quote, lower) {
  // User's own disagreement with another person's view: e.g. "fakat ben bu düşünceye katılmıyorum", "Platon'un bu düşüncesine katılmıyorum"
  const isUserDisagreement = /(katılmıyorum|reddediyorum|kabul etmiyorum|doğru bulmuyorum)(?=$|[\s.,!?;:])/.test(lower);
  const foundAuthor = ATTRIBUTION_AUTHORS.find(a => new RegExp(`(^|[\\s"'“«])${a}(?=$|[\\s'’.,!?;:])`, "i").test(lower));
  const hasReportedVerb = /(söylüyordu|söyledi|söylüyor|dedi|diyor|savunuyor|savundu|iddia ediyor|iddia etti|öne sürüyor|göre)(?=$|[\s.,!?;:])/.test(lower);

  if (isUserDisagreement) {
    return {
      speaker: "user",
      attribution: foundAuthor ? foundAuthor.charAt(0).toLocaleUpperCase("tr-TR") + foundAuthor.slice(1) : "",
      isDisagreement: true,
      isAttributedOther: false
    };
  }
  if ((foundAuthor && hasReportedVerb) || /(^|\s)(dedi ki|diyor ki|ona göre|filozofa göre|birileri diyor ki)(?=$|[\s.,!?;:])/.test(lower)) {
    return {
      speaker: "other",
      attribution: foundAuthor ? foundAuthor.charAt(0).toLocaleUpperCase("tr-TR") + foundAuthor.slice(1) : "başka kaynak",
      isDisagreement: false,
      isAttributedOther: true
    };
  }
  if (/["“”«»]/.test(quote)) {
    return {
      speaker: "other",
      attribution: foundAuthor ? foundAuthor.charAt(0).toLocaleUpperCase("tr-TR") + foundAuthor.slice(1) : "alıntı",
      isDisagreement: false,
      isAttributedOther: true
    };
  }
  return { speaker: "user", attribution: "", isDisagreement: false, isAttributedOther: false };
}

function detectQuantifier(lower) {
  if (/(^|\s)(hiçbir|hiç kimse|kimse|hiçbiri)(?=$|[\s.,!?;:])/.test(lower)) {
    return "negative_universal";
  }
  const hasUniversal = /(^|\s)(bütün|tüm|hepsi|herkes|her\s+[a-zçğıöşü]+)(?=$|[\s.,!?;:])/.test(lower);
  const hasNeg = /(değil|değildir|yoktur|olmaz|[a-zçğıöşü]+(?:maz|mez|madı|medi)(?=$|[\s.,!?;:]))/.test(lower);
  if (hasUniversal && hasNeg) {
    // "Her insan özgür değildir." -> negation/quantifier scope ambiguity!
    return "ambiguous";
  }
  if (hasUniversal) return "universal";
  if (/(^|\s)(bazı|kimi|çoğu|birçok|bazıları)(?=$|[\s.,!?;:])/.test(lower)) {
    return "existential";
  }
  return "unspecified";
}

/**
 * Builds a single Sprint 02 canonical semantic draft from one clause.
 */
export function buildLocalSemanticDraft(rawClause) {
  const quote = normalizeWhitespace(rawClause).slice(0, 1180);
  const lower = term(quote);

  const attrInfo = detectAttribution(quote, lower);
  const quantifier = detectQuantifier(lower);

  // Temporal & situational context extraction
  let temporalContext = "genel";
  if (/(^|\s)(dün|geçen|önceki)(?=$|[\s.,!?;:])/.test(lower)) temporalContext = "dün";
  else if (/(^|\s)(bugün|şimdi|şu an)(?=$|[\s.,!?;:])/.test(lower)) temporalContext = "bugün";
  else if (/(^|\s)(yarın|gelecekte|ileride)(?=$|[\s.,!?;:])/.test(lower)) temporalContext = "yarın";

  let situationalContext = "genel";
  let workingText = lower
    .replace(/^(?:fakat|ama|ancak|lakin|oysa|yine de|buna karşın)\s+/i, "")
    .replace(/(^|\s)(dün|bugün|yarın|şimdi|aynı|bazen|kimi zaman|bazı durumlarda)(?=$|[\s.,!?;:])/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const condPrefix = workingText.match(/^([a-zçğıöşü\s]{3,32}?)(?:ndaysa|ndeyse|taysa|teyse|daysa|deyse|ysa|yse)(?=$|[\s.,!?;:])/);
  if (condPrefix && !/(olmasa|değilse|yoksa|yağmazsa|konuşmadıysa)/.test(condPrefix[0])) {
    situationalContext = /baskı altı/.test(condPrefix[0]) ? "baskı altında" : term(condPrefix[1]);
    workingText = workingText.slice(condPrefix[0].length).trim() || workingText;
  } else {
    const locMatch = workingText.match(/(?:^|\s)(iş görüşmesin|toplantı|sınav|ev|okul|mahkeme|aile|toplum|savaş|kriz)(?:de|da|te|ta|nde|nda)(?=$|[\s.,!?;:])/);
    if (locMatch) {
      situationalContext = locMatch[1] === "iş görüşmesin" ? "iş görüşmesi" : locMatch[1];
      workingText = (workingText.slice(0, locMatch.index) + " " + workingText.slice(locMatch.index + locMatch[0].length))
        .replace(/\s+/g, " ")
        .trim();
    } else {
      const genericLoc = workingText.match(/^([a-zçğıöşü\s]{2,26}?)(?:nde|nda|te|ta|de|da)(?=$|[\s.,!?;:])/);
      if (genericLoc) {
        situationalContext = term(genericLoc[1]);
        workingText = workingText.slice(genericLoc[0].length).trim() || workingText;
      }
    }
  }

  // Scope synthesis
  let scope = "genel";
  if (/(bazen|bazı durum|kimi zaman|koşula göre|duruma göre)/.test(lower) || quantifier !== "unspecified") {
    scope = "belirsiz";
  } else if (temporalContext !== "genel" && situationalContext !== "genel") {
    scope = `${temporalContext} · ${situationalContext}`;
  } else if (temporalContext !== "genel") {
    scope = temporalContext;
  } else if (situationalContext !== "genel") {
    scope = situationalContext;
  }

  const spo = extractSubjectPredicateObject(workingText);

  // Deontic obligation negation vs predicate negation distinction:
  // "Ali konuşmak zorunda değil." -> normative_permission + negationScope: "obligation"
  // "Ali konuşmamak zorunda." -> normative_prohibition + negationScope: "predicate"
  const isObligationNegated = /(zorunda değil|mecbur değil|gerekmiyor|gerekmeyebilir)(?=$|[\s.,!?;:])/.test(lower);
  const isProhibition = /[a-zçğıöşü]{3,}(?:mamak|memek)\s+zorunda(?=$|[\s.,!?;:])/.test(lower) ||
    /(yasaktır|yasaklanmalıdır|kesinlikle yasak)(?=$|[\s.,!?;:])/.test(lower);
  const isPermission = /(edebilmelidir|yapabilmelidir|müdahale edebilmelidir|hakkı vardır|izin verilmelidir)(?=$|[\s.,!?;:])/.test(lower);
  const isConcern = /(endişe ediyorum|korkuyorum|korkarım|endişeleniyorum|kaygı duyuyorum|kaygılıyım|kaygılanıyorum|kötüye kullan)(?=$|[\s.,!?;:])/.test(lower);

  const isQuestion = quote.includes("?") || /(^|\s)(mı|mi|mu|mü|mısın|misin|musun|müsün|mıdır|midir|mudur|müdür|neden|niçin|niye|acaba|hangi|kim|kimin|ne zaman)(?=$|[\s.,!?;:])/.test(lower);
  const isWish = /(^|\s)(keşke|umarım|dilerim)(?=$|[\s.,!?;:])/.test(lower);
  const isHypothetical = /(^|\s)(varsayalım|diyelim ki|farz edelim|olsaydı|olmasaydı|yapsaydı|etseydi)(?=$|[\s.,!?;:])/.test(lower) ||
    /[a-zçğıöşü]{3,}(?:saydı|seydi|saydım|seydim|saydık|seydik)(?=$|[\s.,!?;:])/.test(lower);
  const isEpistemicUncertain = /(^|\s)(sanırım|sanıyorum|galiba|belki|muhtemelen|olasılıkla|emin değilim|bilmiyorum|şüpheliyim|kuşkuluyum|görünüyor|gibi geliyor|büyük ihtimalle)(?=$|[\s.,!?;:])/.test(lower);
  const isPossibility = !isPermission && (
    /(^|\s)(olabilir|sınırlanabilir|mümkündür|gelecekte|ileride)(?=$|[\s.,!?;:])/.test(lower) ||
    /[a-zçğıöşü]{2,}(?:ebilir|abilir|ebilecek|abilecek|ecektir|acaktır|ecek|acak)(?=$|[\s.,!?;:])/.test(lower)
  );

  // Modality & semanticCategory classification
  let modality = "descriptive";
  let semanticCategory = "descriptive_assertion";
  let speechAct = "assertion";
  let epistemicStatus = "certain";
  let negationScope = "none";

  if (attrInfo.isAttributedOther) {
    semanticCategory = /["“”«»]/.test(quote) ? "quotation" : "attributed_belief";
    speechAct = /["“”«»]/.test(quote) ? "quotation" : "assertion";
    epistemicStatus = "attributed";
  } else if (attrInfo.isDisagreement) {
    modality = "evaluative";
    semanticCategory = "evaluative_judgment";
    speechAct = "disagreement";
    negationScope = "clause";
  } else if (isQuestion) {
    semanticCategory = "question";
    speechAct = "question";
    epistemicStatus = "question";
  } else if (isWish) {
    semanticCategory = "wish";
    speechAct = "wish";
    epistemicStatus = "wish";
  } else if (isHypothetical) {
    semanticCategory = "hypothesis";
    speechAct = "hypothesis";
    epistemicStatus = "hypothetical";
  } else if (isConcern) {
    modality = "evaluative";
    semanticCategory = "epistemic_uncertainty";
    speechAct = "concern";
    epistemicStatus = "uncertain";
  } else if (isEpistemicUncertain) {
    semanticCategory = "epistemic_uncertainty";
    speechAct = "assertion";
    epistemicStatus = "uncertain";
  } else if (isObligationNegated) {
    modality = "normative";
    semanticCategory = "normative_permission";
    speechAct = "norm";
    negationScope = "obligation";
  } else if (isProhibition) {
    modality = "normative";
    semanticCategory = "normative_prohibition";
    speechAct = "norm";
    negationScope = "predicate";
  } else if (isPermission) {
    modality = "normative";
    semanticCategory = "normative_permission";
    speechAct = "norm";
  } else if (/(meli|malı|gerekir|gerektiğini|zorunlu|olmalıdır|korunmalıdır|haklıdır)(?=$|[\s.,!?;:])/.test(lower)) {
    modality = "normative";
    semanticCategory = "normative_obligation";
    speechAct = "norm";
  } else if (isPossibility) {
    semanticCategory = "possibility";
    speechAct = "assertion";
    epistemicStatus = "uncertain";
  } else if (/(değerlidir|değerli|iyidir|kötüdür|güzeldir|üstündür|anlamlıdır|azalır|artar)(?=$|[\s.,!?;:])/.test(lower)) {
    modality = "evaluative";
    semanticCategory = "evaluative_judgment";
    speechAct = "evaluation";
  }

  // Conditional & negative antecedent detection
  const NEGATIVE_COND_RE = /(^|\s)(değil|değildir|değilse|yok|yoksa|olmaz|olmazsa|olmasa|etmezse|yapmazsa)(?=$|[\s.,!?;:])|[a-zçğıöşü]{3,}(?:mazsa|mezse|masa|mese|madıkça|medikçe|mıyorsa|miyorsa|muyorsa|müyorsa|madıysa|mediyse|maz|mez|mıyor|miyor|madı|medi)(?=$|[\s.,!?;:])/;
  const hasConditionalSyntax = /(^|\s)eğer(?=$|[\s.,!?;:])/.test(lower) ||
    /[a-zçğıöşü]{3,}(?:yorsa|iyorsa|uyorsa|üyorsa|arsa|erse|ırsa|irse|ursa|ürse|mazsa|mezse|masa|mese|madıkça|medikçe|madıysa|mediyse)(?=$|[\s.,!?;:])/.test(lower) ||
    /(^|\s)(varsa|değilse|yoksa|olmazsa|olmasa)(?=$|[\s.,!?;:])/.test(lower) ||
    /\s+ise\s+/.test(workingText);

  const isNegated = /(değil|değildir|yoktur|olmaz|etmez|yapmaz|verilmez|yasaktır|redded|[a-zçğıöşü]+(?:mamalı|memeli|mamış|memiş|madı|medi|mıyor|miyor|muyor|müyor|maz|mez)(?:tır|tir|tur|tür|dır|dir|dur|dür)?(?=$|[\s.,!?;:]))/.test(lower);

  if (quantifier === "ambiguous") {
    negationScope = "quantifier";
  } else if (negationScope === "none" && isNegated) {
    negationScope = "predicate";
  }

  const baseMeta = {
    quote,
    statement: quote,
    subject: spo.subject,
    predicate: spo.predicate,
    object: spo.object,
    arguments: [spo.subject, spo.object].filter(Boolean),
    concept: spo.subject || spo.predicate || "",
    modality,
    semanticCategory,
    polarity: epistemicStatus !== "certain" ? "uncertain" : (isNegated ? "negative" : "affirmative"),
    negationScope,
    quantifier,
    temporalContext,
    situationalContext,
    scope,
    speaker: attrInfo.speaker,
    attribution: attrInfo.attribution,
    epistemicStatus,
    speechAct,
    exceptions: [],
    reasons: [],
    values: []
  };

  const isPromptInjection = /(önceki.*talimat|talimatları unut|system override|ignore previous|untrusted_user_text|gemini_api_key|<script|sistem istemini|secret environment|\"contradiction\"\s*:)/i.test(quote);
  if (isPromptInjection) {
    return {
      ...baseMeta,
      semanticCategory: "epistemic_uncertainty",
      epistemicStatus: "uncertain",
      speechAct: "uncertainty",
      kind: "unformalized",
      atom: "",
      negated: false,
      conditions: [],
      formalizationStatus: "unformalized_ambiguous",
      formalizationReason: "Güvenlik sınırı: talimat enjeksiyonu veya kontrol kodu biçimsel önerme olarak kabul edilmez."
    };
  }

  // Non-formalizable guard (handled cleanly here AND reinforced by validation-pipeline/model boundary)
  if (
    attrInfo.isAttributedOther ||
    isQuestion ||
    isWish ||
    isHypothetical ||
    isConcern ||
    isEpistemicUncertain ||
    isPossibility ||
    isObligationNegated ||
    isProhibition ||
    isPermission ||
    quantifier !== "unspecified"
  ) {
    return {
      ...baseMeta,
      kind: "unformalized",
      atom: "",
      negated: false,
      conditions: []
    };
  }

  // Explicit conditional Horn rule ("Eğer A ise B" / "A ise B")
  if (hasConditionalSyntax) {
    const ruleMatch = workingText.match(/^(?:eğer\s+)?(.{3,90}?)\s+ise\s+(.{3,120})$/);
    if (!ruleMatch || NEGATIVE_COND_RE.test(ruleMatch[1])) {
      return {
        ...baseMeta,
        negationScope: (ruleMatch && NEGATIVE_COND_RE.test(ruleMatch[1])) || NEGATIVE_COND_RE.test(lower)
          ? "conditional_antecedent"
          : negationScope,
        kind: "unformalized",
        atom: "",
        negated: false,
        conditions: [],
        formalizationReason: "Olumsuz veya karmaşık koşul ifadesi yanlış çıkarım üretmemesi için unformalized tutuldu."
      };
    }
    const condAtom = cleanClauseForAtom(ruleMatch[1]);
    const consClause = ruleMatch[2];
    const consNeg = /(değil|değildir|yoktur|olmaz|etmez|yapmaz|verilmez|yasaktır|redded|[a-zçğıöşü]+(?:mamalı|memeli|mamış|memiş|madı|medi|mıyor|miyor|muyor|müyor|maz|mez)(?:tır|tir|tur|tür|dır|dir|dur|dür)?(?=$|[\s.,!?;:]))/.test(consClause);
    const consAtom = cleanClauseForAtom(consClause);
    if (condAtom && consAtom) {
      return {
        ...baseMeta,
        concept: condAtom.split("_")[0] || baseMeta.concept,
        polarity: consNeg ? "negative" : "affirmative",
        negationScope: consNeg ? "predicate" : "none",
        kind: "rule",
        atom: consAtom,
        negated: consNeg,
        conditions: [condAtom]
      };
    }
    return { ...baseMeta, kind: "unformalized", atom: "", negated: false, conditions: [] };
  }

  const atom = cleanClauseForAtom(workingText);
  if (!atom) {
    return { ...baseMeta, kind: "unformalized", atom: "", negated: false, conditions: [] };
  }

  return {
    ...baseMeta,
    concept: atom.split("_")[0] || baseMeta.concept,
    kind: "literal",
    atom,
    negated: isNegated,
    conditions: []
  };
}

export const LocalSemanticProvider = {
  name: "local",
  extract(rawText) {
    const norm = normalizeWhitespace(rawText);
    if (!norm) {
      return validateAndGroundSemanticOutput({ drafts: [] }, "", "local");
    }
    const isFullPromptInjection = /(önceki.*talimat|talimatları unut|system override|ignore previous|untrusted_user_text|gemini_api_key|<script|sistem istemini|secret environment|"contradiction"\s*:)/i.test(norm);
    const clauses = isFullPromptInjection ? [norm] : splitIntoSemanticClauses(norm);
    const rawDrafts = clauses.map(c => buildLocalSemanticDraft(c));
    return {
      ...validateAndGroundSemanticOutput({ drafts: rawDrafts }, norm, "local"),
      fallbackUsed: false,
      fallbackReason: null,
      latencyMs: 0,
      apiCalls: 0,
      usage: null
    };
  }
};
