/**
 * Socratest Sprint 05.5 — Socrates' Final Question Engine (§19)
 *
 * Generates one reflective, non-accusatory, optional closing question grounded in the most
 * central unresolved issue of the dialogue.
 * - Explicitly marked `isHistoricalSocratesQuote: false` (never presented as a historical quote).
 * - Explicitly marked `isOptional: true` (never an obligation to continue).
 * - Ready to launch its exact question in a new dialogue when clicked.
 */

export function buildSocratesFinalQuestion(evidence, explorationQuestions = []) {
  const concepts = new Set((evidence?.concepts || []).map(c => c.key));
  const topic = evidence?.topic || "bu konu";

  let questionText = "";
  let relatedConcept = topic;
  let relatedUnresolvedIssue = "Diyalogda açık kalan temel felsefi mesele";

  if (concepts.has("sorumluluk") && (concepts.has("niyet") || concepts.has("sonuç") || concepts.has("dürüstlük"))) {
    questionText = "Bir insanın ahlaki sorumluluğu, yaptığı eylemle mi başlar, yoksa o eylemi gerçekleştirmeden önce düşünmesi gerekenlerle mi?";
    relatedConcept = "Ahlaki Sorumluluk";
    relatedUnresolvedIssue = "Eylem anı ile ön-düşünme sorumluluğu arasındaki bağ";
  } else if (concepts.has("dürüstlük") && concepts.has("zarar")) {
    questionText = "Bir insanı korumak için gerçeği gizlediğinde, koruduğun şey o insan mıdır, yoksa gerçeği taşıyabilecek güven ilişkisi mi zedelenir?";
    relatedConcept = "Dürüstlük ve Güven";
    relatedUnresolvedIssue = "Gerçeği söyleme ödevi ile zararı önleme sorumluluğu";
  } else if (concepts.has("özgürlük") && (concepts.has("güvenlik") || concepts.has("sorumluluk"))) {
    questionText = "Başkalarının zarar görmemesi için koyduğumuz sınırlar özgürlüğümüzü daraltır mı, yoksa onu anlamlı kılan zemini mi oluşturur?";
    relatedConcept = "Özgürlük ve Sorumluluk";
    relatedUnresolvedIssue = "Özgürlük ile sınırların ilişkisi";
  } else if (concepts.has("adalet")) {
    questionText = "Bir karar yasaya tamamen uygun olsa da vicdanen haksız hissettiriyorsa, adaletin asıl ölçütünü nerede aramalıyız?";
    relatedConcept = "Adalet ve Vicdan";
    relatedUnresolvedIssue = "Yasal uygunluk ile ahlaki adalet arasındaki gerilim";
  } else if (concepts.has("bilgi")) {
    questionText = "Kesin olarak bildiğimizi sandığımız bir inançtan vazgeçmeye hazır değilsek, onu gerçekten sorgulamış sayılır mıyız?";
    relatedConcept = "Bilgi ve Öz-Sorgulama";
    relatedUnresolvedIssue = "Kesinlik duygusu ile eleştirel açıklık arasındaki ilişki";
  } else if (explorationQuestions.length > 0) {
    // Choose a distinct reflective angle rather than verbatim duplicating the first exploration card
    const candidate = explorationQuestions[explorationQuestions.length - 1];
    questionText = candidate.questionText;
    relatedConcept = candidate.originatingConcept || topic;
    relatedUnresolvedIssue = candidate.relatedUnresolvedIssue || relatedUnresolvedIssue;
  } else {
    questionText = `${topic} hakkında bugün doğru bulduğun bir ilkeyi, tüm koşullar tersine döndüğünde de aynı biçimde savunabilir misin?`;
  }

  return {
    questionId: `final_q_${evidence?.dialogueId || "session"}`,
    headingTr: "Sokrates'in Sana Bıraktığı Son Soru",
    questionText,
    originatingConcept: relatedConcept,
    relatedUnresolvedIssue,
    actionLabelTr: "Bu soruyla yeni bir diyalog başlat",
    isOptional: true,
    isHistoricalSocratesQuote: false,
    disclaimerTr: "Bu soru tarihsel bir Sokrates alıntısı değil, az önceki diyaloğundan türetilmiş isteğe bağlı bir düşünme davetidir."
  };
}
