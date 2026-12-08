const REASON_MARKER = /(?<!\p{L})(?:(?<after>(?:çünkü|zira)(?!\p{L})\s*:?|gerekçem(?:\s+şu)?\s*:)|(?<before>bu yüzden|dolayısıyla|nedeniyle|sebebiyle)|(?<suffix>\p{L}+[dt][ıiuü](?:ğ[ıiuü]\p{L}*|kl[ae]r[ıi])\s+için))(?!\p{L})\s*/giu;
const WORD = /\p{L}+/gu;
const ATTRIBUTED_CLAUSE = /(?:\p{L}+['’][ae]|(?<!\p{L})(?:ona|onlara|kendisine|filozofa|yazara|rapora|makaleye|metne|teoriye|görüşe))\s+göre(?!\p{L})|(?<!\p{L})(?:diyor|dedi|savunuyor|savunur)(?!\p{L})/u;
const REPORTED_SPEECH = /(?:dedi|diyor|der|söyler|söylüyor|savunur|savunuyor|öne sürer|ileri sürer|iddia eder)[\s,:;]*$/u;

const CLARIFICATION = {
  kind: "clarification",
  question: "Bu görüşü savunmanın temel gerekçesi nedir?",
  explanation: "Son yanıtındaki gerekçeyi netleştirmek için soruyorum."
};

const REASON_PATTERNS = {
  evidence: /(?:gözlem|deneyim|kanıt|(?<!\p{L})veri(?:yi|ye|nin|den|de|ler\p{L}*)?(?!\p{L})|araştırma|ölçüm)/u,
  consequence: /(?:zarar|yarar|sonuç|risk|üzül|üzm|güven|acı çek)/u,
  principle: /(?:dürüst|ahlak|adalet|ödev|ilke|yükümlülük|sorumluluk|insan onuru|(?<!\p{L})hak(?!\p{L})|hakk(?!ında)|haklar)/u
};

function findExplicitReason(answer) {
  const markers = [...answer.toLocaleLowerCase("tr-TR").matchAll(REASON_MARKER)];
  if (markers.length !== 1) return null;

  const [marker] = markers;
  const precedingText = answer.slice(0, marker.index);
  if (/“[^”]*$/u.test(precedingText)
    || /‘[^’]*$/u.test(precedingText)
    || /«[^»]*$/u.test(precedingText)
    || /(?:^|[^\p{L}])'[^']*$/u.test(precedingText)
    || (precedingText.match(/"/g)?.length || 0) % 2 !== 0
    || REPORTED_SPEECH.test(precedingText.toLocaleLowerCase("tr-TR"))) {
    return null;
  }

  const followingText = answer.slice(marker.index + marker[0].length);
  let quote;
  if (marker.groups.after) {
    quote = followingText.split(/[.!?;\n]/u, 1)[0].trim();
  } else {
    // A preceding cause must be followed by a conclusion in the same answer.
    if (!/^\p{L}/u.test(followingText.replace(/^[,:;]\s*/u, ""))) return null;
    const before = precedingText.trim().replace(/[.,;]+$/u, "").trimEnd();
    if (before.endsWith("?")) return null;
    const clause = before.split(/[.!?;\n,]/u).at(-1).trim();
    const causalVerbLength = marker.groups.suffix?.match(/^\p{L}+/u)?.[0].length ?? 0;
    quote = causalVerbLength
      ? answer.slice(clause ? precedingText.lastIndexOf(clause) : marker.index, marker.index + causalVerbLength).trim()
      : clause;
    if (/[“”‘"«»]/u.test(quote)
      || ATTRIBUTED_CLAUSE.test(quote.toLocaleLowerCase("tr-TR"))) {
      return null;
    }
  }
  const normalized = quote.toLocaleLowerCase("tr-TR");
  if ((quote.match(WORD)?.length || 0) < 2 || /^[“"‘]/u.test(quote)
    || /^(?:öyle|böyle|bence|herkes öyle|bilmiyorum)(?:\s|$)/u.test(normalized)) {
    return null;
  }
  const types = Object.keys(REASON_PATTERNS).filter(type => REASON_PATTERNS[type].test(normalized));
  return { quote, types };
}

export function readExplicitReason(answerText) {
  return findExplicitReason(answerText.normalize("NFC").trim());
}

export function buildAnswerGroundedFollowUp(answerText, { clarifyUnmarked = false } = {}) {
  const answer = String(answerText || "").normalize("NFC").trim();
  if (!answer) return null;

  const reason = findExplicitReason(answer);
  if (!reason) {
    const hasMarker = answer.toLocaleLowerCase("tr-TR").search(REASON_MARKER) !== -1;
    return hasMarker || clarifyUnmarked || (answer.match(WORD)?.length ?? 0) <= 4 ? CLARIFICATION : null;
  }

  const { quote, types: [type] } = reason;
  const basis = `“${quote}”`;
  if (reason.types.length > 1) {
    return {
      kind: "reason",
      quote,
      question: `${basis} gerekçendeki farklı dayanaklar kararını nasıl etkiliyor?`,
      explanation: "Yanıtındaki farklı dayanakların kararında nasıl rol oynadığını anlamak için soruyorum."
    };
  }
  if (type === "evidence") {
    return {
      kind: "reason",
      quote,
      question: `${basis} gerekçeni zayıflatacak bir gözlem nasıl olurdu?`,
      explanation: "Gerekçeni hangi gözlemin sınayabileceğini anlamak için soruyorum."
    };
  }
  if (type === "consequence") {
    return {
      kind: "reason",
      quote,
      question: `${basis} gerekçenle beklediğin sonuç gerçekleşmezse görüşün nasıl değişir?`,
      explanation: "Beklediğin sonuç değişirse görüşünün sürüp sürmeyeceğini sınamak için soruyorum."
    };
  }
  if (type === "principle") {
    return {
      kind: "reason",
      quote,
      question: `${basis} gerekçen başka bir ilkeyle çatışırsa hangisine öncelik verirsin?`,
      explanation: "Dayandığın ilkenin başka bir ilkeyle çatıştığında nasıl uygulanacağını sınamak için soruyorum."
    };
  }
  return {
    kind: "reason",
    quote,
    question: `${basis} gerekçenin geçerli kalmayacağı somut bir durum ne olurdu?`,
    explanation: "Söylediğin gerekçenin hangi koşullarda geçerliliğini yitirebileceğini anlamak için soruyorum."
  };
}
