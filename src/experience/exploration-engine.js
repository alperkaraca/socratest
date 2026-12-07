/**
 * Socratest Sprint 05.5 — Philosophical Exploration Engine (§16)
 *
 * Generates 1–3 grounded, jargon-free exploration questions from genuine unresolved issues,
 * tensions, or adjacent philosophical concepts surfaced in the dialogue.
 * Each question is ready for one-click new dialogue initiation (§17).
 */

const CONCEPT_EXPLORATION_BANK = {
  dürüstlük: {
    titleTr: "Ahlaki istisnaların sınırı",
    questionText: "Bir ahlaki ilkenin istisnalarını hangi ölçütler belirlemeli?",
    concept: "Dürüstlük ve İstisnalar",
    unresolvedIssue: "Dürüstlük ilkesi ile istisna koşulları arasındaki sınır"
  },
  niyet: {
    titleTr: "Niyet ve sonuç",
    questionText: "İyi niyetli bir eylem kötü sonuçlandığında insan ne ölçüde sorumludur?",
    concept: "Niyet ve Sonuç",
    unresolvedIssue: "Niyet ile sonucun ahlaki ağırlığı"
  },
  sonuç: {
    titleTr: "Sonuçların öngörülemezliği",
    questionText: "Eylemlerimizin tüm sonuçlarını önceden bilemiyorsak, doğru kararı neye göre vermeliyiz?",
    concept: "Sonuççu Etik",
    unresolvedIssue: "Belirsiz sonuçlar karşısında ahlaki karar ölçütü"
  },
  özgürlük: {
    titleTr: "Özgür irade ve koşullar",
    questionText: "Kararlarımız koşullar tarafından şekillendiriliyorsa özgürlük ne anlama gelir?",
    concept: "Özgür İrade",
    unresolvedIssue: "Koşulluluk altında bireysel özgürlüğün anlamı"
  },
  sorumluluk: {
    titleTr: "Sorumluluğun sınırları",
    questionText: "İnsan yalnızca kendi seçtiklerinden mi, yoksa sessiz kaldığı durumlardan da mı sorumludur?",
    concept: "Ahlaki Sorumluluk",
    unresolvedIssue: "Bireysel ve toplumsal sorumluluğun sınırı"
  },
  adalet: {
    titleTr: "Eşitlik ve hakkaniyet",
    questionText: "Herkese aynı şeyi vermek mi adildir, yoksa herkesin ihtiyacına göre davranmak mı?",
    concept: "Adalet ve Hakkaniyet",
    unresolvedIssue: "Eşitlik ile hakkaniyet arasındaki denge"
  },
  güvenlik: {
    titleTr: "Özgürlük ve güvenlik dengesi",
    questionText: "Toplumsal güvenlik uğruna bireysel özgürlüklerin ne kadarı sınırlandırılabilir?",
    concept: "Özgürlük ve Güvenlik",
    unresolvedIssue: "Güvenlik ihtiyacı ile özgürlük alanı arasındaki sınır"
  },
  bilgi: {
    titleTr: "Kesinlik olmadan karar vermek",
    questionText: "Mutlak kesinliğe ulaşamadığımız konularda haklı gerekçeyi nasıl ayırt edebiliriz?",
    concept: "Bilgi ve Kesinlik",
    unresolvedIssue: "Kesin olmayan bilgiyle akılcı karar verme"
  },
  güven: {
    titleTr: "Güvenin temeli",
    questionText: "Toplumsal güveni ayakta tutan şey kurallar mı, yoksa bireylerin içsel sorumluluğu mudur?",
    concept: "Güven ve Ahlak",
    unresolvedIssue: "Kurallar ile içsel ahlaki sorumluluk arasındaki ilişki"
  },
  zarar: {
    titleTr: "Zararı önlemenin ölçütü",
    questionText: "Daha büyük bir zararı önlemek için daha küçük bir kuralı çiğnemek ne zaman meşru sayılır?",
    concept: "Zarar İlkesi",
    unresolvedIssue: "Zararın önlenmesi ile kural bağlılığı arasındaki gerilim"
  },
  toplum: {
    titleTr: "Birey ve ortak iyi",
    questionText: "Bireysel tercihler ortak iyiyle çatıştığında hangisi öncelik taşımalıdır?",
    concept: "Birey ve Toplum",
    unresolvedIssue: "Bireysel özerklik ile ortak iyi arasındaki denge"
  },
  anlam: {
    titleTr: "Anlamın kaynağı",
    questionText: "Hayata anlam veren şey ulaştığımız hedefler mi, yoksa seçtiğimiz ilkeler midir?",
    concept: "Anlam ve Değer",
    unresolvedIssue: "Anlamın dışsal başarı mı yoksa içsel ilke mi olduğu"
  }
};

export function buildExplorationQuestions(evidence, options = {}) {
  const maxQuestions = Math.min(3, Math.max(1, options.maxQuestions || 3));
  const questions = [];
  const usedTexts = new Set();

  const pushUnique = (item) => {
    if (!item || usedTexts.has(item.questionText) || questions.length >= maxQuestions) return;
    usedTexts.add(item.questionText);
    questions.push({
      questionId: `exp_q_${questions.length + 1}`,
      titleTr: item.titleTr,
      questionText: item.questionText,
      originatingConcept: item.concept,
      relatedUnresolvedIssue: item.unresolvedIssue,
      rationaleTr: item.rationaleTr || "Bu soru, diyalogda açık kalan düşünsel düğümü derinleştirmek için seçildi.",
      actionLabelTr: "Bu konuyu keşfet",
      isOptional: true
    });
  };

  // 1. Prioritize questions directly tied to dialogue tensions
  for (const c of evidence?.concepts || []) {
    const entry = CONCEPT_EXPLORATION_BANK[c.key];
    if (entry) {
      pushUnique({
        ...entry,
        rationaleTr: `Diyalogda ${c.labelTr.toLocaleLowerCase("tr-TR")} üzerine dile getirdiğin düşüncelerden doğan açık soru.`
      });
    }
  }

  // 2. If user had contextual exceptions, ensure moral/principle exception question is included
  if (evidence?.contextualStatements?.length > 0 && questions.length < maxQuestions) {
    pushUnique({
      ...CONCEPT_EXPLORATION_BANK.dürüstlük,
      rationaleTr: "Diyalogda genel ilkeler ile özel koşullar arasında kurduğun ayrımdan doğuyor."
    });
  }

  // 3. Fallback grounded in dialogue topic (still 1–2 gentle, jargon-free questions)
  if (questions.length === 0) {
    const topic = evidence?.topic || "felsefi değerler";
    pushUnique({
      titleTr: `${topic} üzerine derinleşme`,
      questionText: `${topic} konusunda savunduğun bir görüşü en çok hangi somut durum zorlayabilir?`,
      concept: topic,
      unresolvedIssue: `${topic} alanında sınır durumlarının değerlendirilmesi`,
      rationaleTr: "Bu oturumdaki konuyu farklı bir açıdan sınamak için isteğe bağlı bir başlangıç sorusu."
    });
  }

  return questions.slice(0, maxQuestions);
}
