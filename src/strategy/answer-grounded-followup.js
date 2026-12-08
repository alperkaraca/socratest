const REASON_MARKER = /(?:^|[^\p{L}])(?:(?:çünkü|zira)(?!\p{L})\s*:?|gerekçem(?:\s+şu)?\s*:)\s*/giu;
const WORD = /\p{L}+/gu;
const REPORTED_SPEECH = /(?:dedi|diyor|der|söyler|söylüyor|savunur|savunuyor|öne sürer|ileri sürer|iddia eder)[\s,:;]*$/u;

const CLARIFICATION = {
  kind: "clarification",
  question: "Bu görüşü savunmanın temel gerekçesi nedir?",
  explanation: "Son yanıtındaki gerekçeyi netleştirmek için soruyorum."
};

export function buildAnswerGroundedFollowUp(answerText, { clarifyUnmarked = false } = {}) {
  const answer = String(answerText || "").normalize("NFC").trim();
  if (!answer) return null;

  const markers = [...answer.matchAll(REASON_MARKER)];
  if (!markers.length) {
    return clarifyUnmarked || (answer.match(WORD)?.length ?? 0) <= 4 ? CLARIFICATION : null;
  }
  if (markers.length !== 1) return CLARIFICATION;

  const [marker] = markers;
  const precedingText = answer.slice(0, marker.index + 1);
  if (/“[^”]*$/u.test(precedingText)
    || (precedingText.match(/"/g)?.length || 0) % 2 !== 0
    || REPORTED_SPEECH.test(precedingText.toLocaleLowerCase("tr-TR"))) {
    return CLARIFICATION;
  }
  const quote = answer.slice(marker.index + marker[0].length).split(/[.!?;\n]/u, 1)[0].trim();
  const normalized = quote.toLocaleLowerCase("tr-TR");
  if ((quote.match(WORD)?.length || 0) < 2 || /^[“"‘]/u.test(quote)
    || /^(?:öyle|böyle|bence|herkes öyle|bilmiyorum)(?:\s|$)/u.test(normalized)) {
    return CLARIFICATION;
  }

  const basis = `“${quote}”`;
  if (/(?:gözlem|deneyim|kanıt|veri|araştırma|ölçüm)/u.test(normalized)) {
    return {
      kind: "reason",
      quote,
      question: `${basis} gerekçeni zayıflatacak bir gözlem nasıl olurdu?`,
      explanation: "Gerekçeni hangi gözlemin sınayabileceğini anlamak için soruyorum."
    };
  }
  if (/(?:zarar|yarar|sonuç|risk|üzül|üzm|güven|acı çek)/u.test(normalized)) {
    return {
      kind: "reason",
      quote,
      question: `${basis} gerekçenle beklediğin sonuç gerçekleşmezse görüşün nasıl değişir?`,
      explanation: "Beklediğin sonuç değişirse görüşünün sürüp sürmeyeceğini sınamak için soruyorum."
    };
  }
  if (/(?:dürüst|ahlak|adalet|ödev|ilke|yükümlülük|sorumluluk|insan onuru|hakk|haklar)/u.test(normalized)) {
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
