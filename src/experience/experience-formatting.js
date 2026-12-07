/**
 * Socratest Sprint 05.5 — Plain-Language Experience Formatting (§26, §34)
 *
 * Translates internal SADE reasoning findings into natural, jargon-free Turkish Socratic questions
 * so ordinary users never need to know Formal AST, Toulmin, Dung semantics, Mamdani, or TMS.
 */

export const PLAIN_FINDING_QUESTIONS_TR = Object.freeze({
  conditional_exception: "Bu ilkenin hangi koşullarda geçerli olmadığını düşünüyorsun?",
  unresolved_attribution: "Bu görüşü sen de benimsiyor musun, yoksa tartışmak için mi aktarıyorsun?",
  value_tension: "Bu iki değer karşı karşıya geldiğinde hangisinin daha önemli olduğunu nasıl belirliyorsun?",
  implicit_assumption: "Bu sonuca ulaşırken arka planda kabul ettiğin temel varsayım sence nedir?",
  vagueness_clarification: "Bu kavramı hangi sınırlar içinde kullandığını biraz daha netleştirebilir misin?",
  formal_contradiction: "İki ifaden aynı koşulda birbirini dışlıyor gibi görünüyor; hangisini kendi görüşün olarak korumak istersin?",
  counterexample_probe: "Farklı bir sınır durumu düşündüğümüzde bu ilke sence yine de aynı şekilde geçerli olur mu?",
  evidence_request: "Bu görüşünü destekleyen en güçlü gerekçe veya somut deneyim sence nedir?"
});

export function translateInternalFindingToPlainTurkish(findingType) {
  return PLAIN_FINDING_QUESTIONS_TR[findingType] ||
    "Bu düşüncenin arkasındaki temel gerekçeyi biraz daha açabilir misin?";
}

/**
 * Formats a concise plain-text export of the Philosophical Portrait for clipboard copy (§25, §34).
 * Never includes private developer diagnostics or raw internal IDs.
 */
export function formatPortraitPlainText(portrait) {
  if (!portrait) return "";
  const lines = [];
  lines.push(`Socratest — Senin Felsefi Portren`);
  lines.push(`Başlık: ${portrait.portraitTitle}`);
  if (portrait.portraitSummary) lines.push(`\n${portrait.portraitSummary}`);
  if (portrait.maieuticNarrativeTr) lines.push(`\nDiyalogda Ortaya Çıkan Akış:\n${portrait.maieuticNarrativeTr}`);
  if (portrait.philosophicalAffinities?.length) {
    lines.push(`\nDüşünsel Yakınlıkların (sezgisel kavramsal benzeşim):`);
    for (const a of portrait.philosophicalAffinities) {
      lines.push(`- ${a.philosopherName} (${a.affinityBandTr}): ${a.briefSimilarityTr}`);
    }
  }
  if (portrait.finalQuestion?.questionText) {
    lines.push(`\nSokrates'in Sana Bıraktığı Son Soru (İsteğe Bağlı):\n${portrait.finalQuestion.questionText}`);
  }
  lines.push(`\nNot: ${portrait.disagreementNoticeTr}`);
  return lines.join("\n");
}
