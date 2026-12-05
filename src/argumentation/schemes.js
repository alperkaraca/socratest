/**
 * Socratest Sprint 04 — Controlled Argumentation Schemes Recognition
 *
 * Recognizes 9 argumentation schemes and attaches non-accusatory critical questions.
 * Recognizing a scheme NEVER automatically flags a fallacy.
 */
import { normalizeWhitespace } from "../core/model.js";
import { getCriticalQuestionsForScheme } from "./critical-questions.js";

export const ARGUMENTATION_SCHEMES = Object.freeze([
  "deductive",
  "analogy",
  "example",
  "consequences",
  "authority",
  "causal",
  "practical_reasoning",
  "generalization",
  "definition"
]);

const SCHEME_RULES = [
  {
    schemeId: "authority",
    labelTr: "Otoriteye / Uzman Görüşüne Dayalı Argüman",
    re: /(?:uzman[a-zçğıöşü]*|profesör|bilim\s+insan[a-zçğıöşü]*|doktor|otorite|kurum|araştırmacılar|filozof[a-zçğıöşü]*)\s+.*?(?:dedi|diyor|göre|belirtiyor|savunuyor|kanıtladı|açıkladı)/i
  },
  {
    schemeId: "analogy",
    labelTr: "Benzetmeye (Analoji) Dayalı Argüman",
    re: /(?:tıpkı\s+.*?\s+gibi|benzer\s+şekilde|aynı\s+şekilde|nasıl\s+ki\s+.*?öyle\s+de|benzetilebilir|gibi\s+düşünülebilir)/i
  },
  {
    schemeId: "example",
    labelTr: "Örneğe Dayalı Argüman",
    re: /(?:örneğin|mesela|örnek\s+olarak|bir\s+örnek\s+vermek\s+gerekirse|geçen\s+gün\s+gördüğüm)/i
  },
  {
    schemeId: "consequences",
    labelTr: "Sonuçlara Dayalı Argüman",
    re: /(?:sonucunda|yol\s+açar|neden\s+olursa\s+kötü|felaket[a-zçğıöşü]*|zarar[a-zçğıöşü]*\s+verir|kaos[a-zçğıöşü]*|fayda\s+sağlar|istenmeyen\s+sonuç)/i
  },
  {
    schemeId: "causal",
    labelTr: "Nedensel Argüman",
    re: /(?:neden\s+olur|sebep\s+olur|yol\s+açtığı\s+için|yüzünden\s+oluştu|sonrasında\s+olduğu\s+için|etkisiyle\s+ortaya\s+çıktı|arttıkça\s+.*?artar)/i
  },
  {
    schemeId: "practical_reasoning",
    labelTr: "Pratik Akıl Yürütme (Amaç-Araç)",
    re: /(?:ulaşmak\s+için|amacıyla|hedef[a-zçğıöşü]*\s+için\s+.*?(?:[a-zçğıöşü]*malı[a-zçğıöşü]*|[a-zçğıöşü]*meli[a-zçğıöşü]*|gerekir|lazım)|istiyorsak\s+.*?(?:[a-zçğıöşü]*malı[a-zçğıöşü]*|[a-zçğıöşü]*meli[a-zçğıöşü]*|gerekir|lazım))/i
  },
  {
    schemeId: "definition",
    labelTr: "Tanıma Dayalı Argüman",
    re: /(?:tanımı\s+gereği|demektir|anlamına\s+gelir|olarak\s+tanımlanır|özü\s+gereği)/i
  },
  {
    schemeId: "generalization",
    labelTr: "Genelleme Argümanı",
    re: /(?:bütün\s+insanlar|herkes\s+|hiç\s+kimse|tüm\s+\w+|hepsi\s+|daima\s+|her\s+zaman\s+|hiçbir\s+zaman)/i
  },
  {
    schemeId: "deductive",
    labelTr: "Tümdengelimli (Dedüktif) Argüman",
    re: /(?:eğer\s+.*?ise\s+.*?(?:o\s+halde|dolayısıyla)|bütün\s+.*?dir.*?(?:o\s+halde|dolayısıyla))/i
  }
];

export function detectArgumentationSchemes(text) {
  const norm = normalizeWhitespace(text || "");
  if (!norm) return [];
  const matches = [];
  for (const rule of SCHEME_RULES) {
    const m = norm.toLocaleLowerCase("tr-TR").match(rule.re);
    if (m) {
      matches.push({
        schemeId: rule.schemeId,
        labelTr: rule.labelTr,
        matchedCue: m[0],
        isFallacy: false, // Scheme presence is NEVER automatically a fallacy
        criticalQuestions: getCriticalQuestionsForScheme(rule.schemeId)
      });
    }
  }
  return matches;
}
