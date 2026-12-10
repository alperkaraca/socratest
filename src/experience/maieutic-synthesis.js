/**
 * Socratest Sprint 05.5 — Personalized Maieutic Synthesis Engine (§6, §8, §10, §11, §22)
 *
 * Synthesizes how the user's thinking unfolded during the dialogue, grounded strictly in
 * verified evidence:
 * - Bounded, evidence-grounded portrait title (never absolute personality labels)
 * - Maieutic progression narrative (initial position -> qualification -> justification -> discovery)
 * - Observed inquiry behaviors without scoring intelligence, morality, or personal worth
 * - Philosophical tensions clearly separated from verified formal contradictions
 */

const TENSION_PAIRS = [
  {
    a: "dürüstlük",
    b: "zarar",
    titleTr: "Dürüstlük ile zararın önlenmesi",
    descriptionTr: "Dürüstlüğü temel bir değer olarak görürken, ağır zarar veya insan hayatını koruma durumunda istisna gerekebileceğini ifade ettin. Bu iki değerin hangi koşullarda nasıl dengeleneceği açık bir felsefi mesele olarak duruyor."
  },
  {
    a: "özgürlük",
    b: "güvenlik",
    titleTr: "Özgürlük ile güvenlik",
    descriptionTr: "Bireysel özgürlük alanı ile güvenlik veya toplumsal düzen ihtiyacı arasında bir denge arayışı belirdi. Sınırın nerede çizileceği daha derin bir sorgulamaya açık."
  },
  {
    a: "özgürlük",
    b: "sorumluluk",
    titleTr: "Bireysel irade ile toplumsal sorumluluk",
    descriptionTr: "Özgür seçim ile bunun doğurduğu sorumluluk arasındaki bağ öne çıktı. Koşullar kararlarımızı etkilerken sorumluluğun sınırları üzerinde düşünülebilir."
  },
  {
    a: "niyet",
    b: "sonuç",
    titleTr: "Niyet ile sonuç",
    descriptionTr: "Bir eylemi değerlendirirken hem arkasındaki niyeti hem de doğurduğu sonuçları dikkate aldın. Bu iki ölçüt çatıştığında hangisinin öncelikli olacağı açık bir soru olarak kalıyor."
  },
  {
    a: "bilgi",
    b: "anlam",
    titleTr: "Bilgi ile kesinlik",
    descriptionTr: "Bilginin sınırları ve kesinlik arayışı üzerine değerlendirmeler yaptın. Kesin bilgiye ulaşamadığımız alanlarda nasıl karar vereceğimiz verimli bir sorgulama alanı sunuyor."
  },
  {
    a: "adalet",
    b: "özgürlük",
    titleTr: "Adalet ile bireysel özgürlük",
    descriptionTr: "Adil bir düzen arayışı ile bireysel özerklik arasında dikkatli bir denge gözettin."
  }
];

function buildPortraitTitle(evidence) {
  const topic = evidence.topic || "Felsefi Sorgulama";
  if (evidence.evidenceQuality === "insufficient" || evidence.confirmedCount === 0) {
    return `${topic} Üzerine Felsefi Keşfin`;
  }
  if (evidence.isShortDialogue) {
    return "Bu konudaki ilk düşünsel keşiflerin";
  }

  const keys = new Set((evidence.concepts || []).map(c => c.key));
  const hasExceptions = evidence.contextualStatements.length > 0;

  if (keys.has("sorumluluk") && keys.has("özgürlük")) {
    return "Özgürlük ve Sorumluluk Arasında Bir Arayıcı";
  }
  if (keys.has("sorumluluk") && (keys.has("dürüstlük") || keys.has("zarar"))) {
    return "Sorumluluğu Önceleyen Düşünür";
  }
  if (hasExceptions && (keys.has("niyet") || keys.has("dürüstlük") || keys.has("adalet"))) {
    return "Ahlaki İlkeleri Koşullarla Birlikte Değerlendiren Düşünür";
  }
  if (hasExceptions) {
    return "İlkesel Fakat Esnek Düşünür";
  }
  if (keys.has("bilgi")) {
    return "Hakikati Arayan Sorgulayıcı";
  }
  if (keys.has("adalet") && keys.has("toplum")) {
    return "Ortak İyiyi ve Adaleti Gözeten Düşünür";
  }
  return `${topic} Üzerine Felsefi Keşfin`;
}

function buildPortraitSummary(evidence) {
  if (evidence.evidenceQuality === "insufficient" || evidence.confirmedCount === 0) {
    if (evidence.externalOnlyStatements.length > 0 || evidence.unresolvedAttributionStatements.length > 0) {
      return "Bu oturumda çoğunlukla başkalarına atfedilen veya henüz kime ait olduğu netleşmemiş görüşler gündeme geldi. Senin doğrudan benimsediğin bir konum kesinleşmediği için bu özet bilinçli olarak sınırlı tutulmuştur.";
    }
    return "Bu oturumda henüz kapsamlı bir felsefi portre çıkaracak kadar doğrulanmış kişisel ifade birikmedi. Dilersen konuyu yeni bir diyalogda daha ayrıntılı sorgulayabilirsin.";
  }

  const topConcepts = (evidence.concepts || []).slice(0, 3).map(c => c.labelTr.toLocaleLowerCase("tr-TR"));
  const conceptPhrase = topConcepts.length > 0 ? topConcepts.join(", ") : evidence.topic.toLocaleLowerCase("tr-TR");

  if (evidence.isShortDialogue) {
    return `Bu kısa diyalogda ${conceptPhrase} etrafında ilk düşünsel yönelimlerini paylaştın. Kısa bir sohbet tüm felsefi yaklaşımını tanımlamak için yeterli değildir; bu nedenle aşağıdaki noktalar yalnızca bu oturumda ifade ettiklerini yansıtır.`;
  }

  const parts = [`Bu diyalogda sergilediğin yaklaşım, ${conceptPhrase} kavramlarını merkeze alan bilinçli bir sorgulama çizgisi gösteriyor.`];
  if (evidence.contextualStatements.length > 0) {
    parts.push("Genel ilkeleri dile getirirken özel koşulları ve olası istisnaları da hesaba kattın.");
  }
  if (evidence.hasJustification) {
    parts.push("Görüşlerini yalnızca beyan etmekle kalmayıp dayanaklarıyla birlikte temellendirmeye çalıştın.");
  }
  if (evidence.externalOnlyStatements.length > 0 || evidence.unresolvedAttributionStatements.length > 0) {
    parts.push("Aktardığın üçüncü kişi görüşleri, senin kendi benimsediğin konumların dışında tutuldu.");
  }
  return parts.join(" ");
}

function buildMaieuticProgression(evidence) {
  const stmts = evidence.confirmedUserStatements || [];
  if (stmts.length === 0) {
    return {
      synthesisAchieved: false,
      narrativeTr: "Bu diyalogda kullanıcı tarafından doğrulanmış yeterli aşama oluşmadığı için bir sentez çıkarılmadı; açık kalan noktalar aşağıda dürüstçe listelenmiştir.",
      discoveries: []
    };
  }

  if (stmts.length === 1) {
    return {
      synthesisAchieved: false,
      narrativeTr: `Diyalogda başlangıç niteliğinde tek bir kişisel görüş ifade ettin (“${stmts[0].effectiveText}”). Tek bir adımdan kapsamlı bir düşünsel sentez üretilmez; bu ifade daha derin bir sorgulama için iyi bir başlangıç noktasıdır.`,
      discoveries: []
    };
  }

  const first = stmts[0];
  const last = stmts[stmts.length - 1];
  const qualification = evidence.contextualStatements.find(s => s.statementId !== first.statementId) || null;
  const justification = evidence.justificationStatements.find(s => s.statementId !== first.statementId) || null;

  const segments = [];
  segments.push(`Başlangıçta “${first.effectiveText}” yönünde bir konum ortaya koydun.`);
  if (qualification) {
    segments.push(`Diyalog ilerledikçe “${qualification.effectiveText}” diyerek koşulları ve olası istisnaları da değerlendirmeye kattın.`);
  }
  if (justification && (!qualification || justification.statementId !== qualification.statementId)) {
    segments.push(`Bu yaklaşımını “${justification.effectiveText}” gerekçesiyle temellendirdin.`);
  }
  if (last.statementId !== first.statementId && (!qualification || last.statementId !== qualification.statementId)) {
    segments.push(`Son aşamada “${last.effectiveText}” ifadesiyle düşüncelerini daha belirgin bir çerçeveye oturttun.`);
  }

  const hasProgression = stmts.length >= 3 && (Boolean(qualification) || Boolean(justification) || evidence.hasRevisionBehavior);
  const discoveries = [];
  if (hasProgression) {
    discoveries.push({
      claimId: `disc_progression_${last.statementId}`,
      textTr: qualification
        ? "Genel bir ilkeyi mutlak biçimde sabit tutmak yerine, somut koşullar ve istisnalarla birlikte yeniden değerlendirdin."
        : "İlk görüşünü diyalog boyunca ek gerekçelerle netleştirdin.",
      epistemicCategory: "user_confirmed_position",
      supportingStatementIds: [first.statementId, (qualification || last).statementId],
      supportingQuote: (qualification || last).originalText,
      supportingQuestion: (qualification || last).question,
      relevantContext: "Diyalog içi düşünsel gelişim",
      explicitConfirmation: true,
      isTentative: false
    });
  }

  return {
    synthesisAchieved: hasProgression,
    narrativeTr: segments.join(" "),
    discoveries
  };
}

function buildObservedStrengths(evidence) {
  const strengths = [];
  const firstStmt = evidence.confirmedUserStatements[0];
  if (!firstStmt) return strengths;

  if (evidence.contextualStatements.length > 0) {
    const ref = evidence.contextualStatements[0];
    strengths.push({
      claimId: `str_context_${ref.statementId}`,
      textTr: "Bu diyalogda bir ilkenin farklı koşullarda nasıl uygulanabileceğini değerlendirdin.",
      epistemicCategory: "inferred_tendency",
      supportingStatementIds: [ref.statementId],
      supportingQuote: ref.originalText,
      supportingQuestion: ref.question,
      relevantContext: "Koşullu değerlendirme",
      explicitConfirmation: false,
      isTentative: true
    });
  }

  if (evidence.hasRevisionBehavior) {
    const ref = evidence.confirmedUserStatements[evidence.confirmedUserStatements.length - 1];
    strengths.push({
      claimId: `str_revision_${ref.statementId}`,
      textTr: "Yeni bir bakış açısını veya karşı örneği dikkate alarak önceki görüşünü yeniden ifade ettin.",
      epistemicCategory: "inferred_tendency",
      supportingStatementIds: [ref.statementId],
      supportingQuote: ref.originalText,
      supportingQuestion: ref.question,
      relevantContext: "Görüş güncelleme",
      explicitConfirmation: false,
      isTentative: true
    });
  }

  if (evidence.hasDualValueRecognition || (evidence.concepts || []).length >= 2) {
    const ref = evidence.confirmedUserStatements[evidence.confirmedUserStatements.length - 1];
    strengths.push({
      claimId: `str_dual_value_${ref.statementId}`,
      textTr: "Birden fazla değerin aynı anda önemli olabileceğini dikkate alarak dengeli bir çerçeve aradın.",
      epistemicCategory: "inferred_tendency",
      supportingStatementIds: [ref.statementId],
      supportingQuote: ref.originalText,
      supportingQuestion: ref.question,
      relevantContext: "Değer dengesi",
      explicitConfirmation: false,
      isTentative: true
    });
  }

  if (evidence.hasJustification) {
    const ref = evidence.justificationStatements[0];
    strengths.push({
      claimId: `str_justification_${ref.statementId}`,
      textTr: "Konumunu yalnızca belirtmekle yetinmeyip arkasındaki gerekçeyi açıkça dile getirdin.",
      epistemicCategory: "inferred_tendency",
      supportingStatementIds: [ref.statementId],
      supportingQuote: ref.originalText,
      supportingQuestion: ref.question,
      relevantContext: "Gerekçelendirme",
      explicitConfirmation: false,
      isTentative: true
    });
  }

  return strengths.slice(0, 3);
}

function buildPhilosophicalTensions(evidence) {
  const tensions = [];
  const conceptKeys = new Set((evidence.concepts || []).map(c => c.key));
  const supportingIds = evidence.confirmedUserStatements.slice(0, 3).map(s => s.statementId);

  // 1. Verified formal contradictions (strictly distinguished!)
  for (const fc of evidence.verifiedFormalContradictions || []) {
    tensions.push({
      claimId: `tens_formal_${fc.id}`,
      textTr: `Doğrulanmış mantıksal gerilim: ${fc.rationaleTr}`,
      epistemicCategory: "unresolved_question",
      tensionKind: "verified_formal_contradiction",
      isFormalContradiction: true,
      supportingStatementIds: supportingIds,
      relevantContext: "Aynı kapsamda biçimsel çelişki",
      explicitConfirmation: false,
      isTentative: false
    });
  }

  // 2. Meaningful philosophical value tensions (NOT errors!)
  for (const pair of TENSION_PAIRS) {
    if (conceptKeys.has(pair.a) && conceptKeys.has(pair.b)) {
      tensions.push({
        claimId: `tens_val_${pair.a}_${pair.b}`,
        textTr: `${pair.titleTr}: ${pair.descriptionTr}`,
        epistemicCategory: "unresolved_question",
        tensionKind: "value_tension",
        isFormalContradiction: false,
        poleA: pair.a,
        poleB: pair.b,
        supportingStatementIds: supportingIds,
        relevantContext: "Değer dengesi ve felsefi gerilim",
        explicitConfirmation: false,
        isTentative: true
      });
    }
  }

  // 3. Universal principle vs conditional exception tension
  if (evidence.contextualStatements.length > 0 && evidence.confirmedUserStatements.length >= 2 && tensions.length < 3) {
    const ref = evidence.contextualStatements[0];
    tensions.push({
      claimId: `tens_exception_${ref.statementId}`,
      textTr: "Evrensel ilke ile koşula bağlı istisna: Genel bir ilkeyi savunurken belirli koşullarda istisna tanıdın. İstisnanın sınırlarını hangi ölçütün belirleyeceği verimli bir düşünme alanı olarak açık kalıyor.",
      epistemicCategory: "unresolved_question",
      tensionKind: "contextual_exception",
      isFormalContradiction: false,
      poleA: "evrensel_ilke",
      poleB: "kosullu_istisna",
      supportingStatementIds: [ref.statementId],
      supportingQuote: ref.originalText,
      relevantContext: "İstisna sınırları",
      explicitConfirmation: false,
      isTentative: true
    });
  }

  return tensions.slice(0, 4);
}

export function buildMaieuticSynthesis(evidence) {
  const portraitTitle = buildPortraitTitle(evidence);
  const portraitSummary = buildPortraitSummary(evidence);
  const progression = buildMaieuticProgression(evidence);
  const philosophicalStrengths = buildObservedStrengths(evidence);
  const philosophicalTensions = buildPhilosophicalTensions(evidence);

  // Confirmed positions directly grounded in user's active statements
  const confirmedPositions = (evidence.confirmedUserStatements || []).map((s, idx) => ({
    claimId: `pos_${s.statementId || idx + 1}`,
    statementId: s.statementId,
    textTr: s.effectiveText,
    epistemicCategory: s.wasUserCorrected ? "user_confirmed_position" : (s.isTentative ? "context_dependent_belief" : "user_confirmed_position"),
    supportingStatementIds: [s.statementId],
    supportingPropositionIds: [],
    supportingQuote: s.originalText,
    supportingQuestion: s.question,
    relevantContext: s.stageLabel || "Diyalog yanıtı",
    sourceRevision: s.sourceRevision,
    explicitConfirmation: !s.isTentative || s.wasUserCorrected,
    isTentative: Boolean(s.isTentative && !s.wasUserCorrected),
    attribution: "self"
  }));

  // Contextual positions
  const contextualPositions = (evidence.contextualStatements || []).map((s, idx) => ({
    claimId: `ctx_${s.statementId || idx + 1}`,
    statementId: s.statementId,
    textTr: s.effectiveText,
    epistemicCategory: "context_dependent_belief",
    supportingStatementIds: [s.statementId],
    supportingQuote: s.originalText,
    supportingQuestion: s.question,
    relevantContext: "Koşula bağlı ayrım veya istisna",
    sourceRevision: s.sourceRevision,
    explicitConfirmation: true,
    isTentative: false,
    attribution: "self"
  }));

  // Reasoning principles & value priorities grounded in observed concepts + statements
  const principleTemplates = [
    (label) => `Bu oturumda ${label} kavramı, değerlendirmelerinin ana ekseni olarak öne çıktı.`,
    (label) => `Yanıtların ilerledikçe ${label} meselesi, ölçütlerini belirleyen ikinci temel dayanak hâline geldi.`,
    (label) => `Düşünce çizgini kurarken ${label} boyutunu da tartışmanın merkezinde tuttun.`,
    (label) => `Farklı açılardan baktığında ${label} vurgusu, yaklaşımını tamamlayan bir başka temel unsur oldu.`
  ];
  const reasoningPrinciples = (evidence.concepts || []).slice(0, 4).map((c, idx) => {
    const matchingStmt = (evidence.confirmedUserStatements || []).find(s => (s.concepts || []).includes(c.key))
      || evidence.confirmedUserStatements[0];
    const conceptLower = c.labelTr.toLocaleLowerCase("tr-TR");
    const renderPrinciple = principleTemplates[idx % principleTemplates.length];
    return {
      claimId: `prin_${c.key}_${idx + 1}`,
      textTr: renderPrinciple(conceptLower),
      epistemicCategory: "inferred_tendency",
      supportingStatementIds: matchingStmt ? [matchingStmt.statementId] : [],
      supportingQuote: matchingStmt?.originalText || null,
      supportingQuestion: matchingStmt?.question || null,
      relevantContext: c.labelTr,
      sourceRevision: evidence.reasoningRevision,
      explicitConfirmation: false,
      isTentative: true
    };
  }).filter(p => p.supportingStatementIds.length > 0);

  // Unresolved issues (from tensions + unresolved attribution + user questions)
  const unresolvedIssues = [
    ...philosophicalTensions.map(t => ({
      claimId: `unres_${t.claimId}`,
      textTr: t.textTr,
      epistemicCategory: "unresolved_question",
      supportingStatementIds: t.supportingStatementIds,
      relevantContext: t.relevantContext,
      explicitConfirmation: false,
      isTentative: true
    }))
  ];

  if (evidence.unresolvedAttributionStatements.length > 0) {
    const firstUnres = evidence.unresolvedAttributionStatements[0];
    unresolvedIssues.push({
      claimId: `unres_attr_${firstUnres.statementId}`,
      textTr: `Aktarılan bir görüşün (“${firstUnres.quote}”) senin kişisel konumun olup olmadığı henüz netleşmediği için kesinleştirilmeden bırakıldı.`,
      epistemicCategory: "unresolved_question",
      supportingStatementIds: [firstUnres.statementId],
      relevantContext: "Netleşmemiş atıf",
      explicitConfirmation: false,
      isTentative: true
    });
  }

  const hypotheticalInterpretations = (evidence.hypotheticalStatements || []).map((h, idx) => ({
    claimId: `hyp_${h.statementId || idx + 1}`,
    textTr: `Varsayımsal düşünce deneyi olarak ele alındı (kişisel inanç olarak kaydedilmedi): “${h.quote}”`,
    epistemicCategory: "hypothetical_interpretation",
    supportingStatementIds: [h.statementId],
    supportingQuote: h.quote,
    relevantContext: "Varsayımsal senaryo",
    explicitConfirmation: false,
    isTentative: true
  }));

  return {
    portraitTitle,
    portraitSummary,
    maieuticNarrativeTr: progression.narrativeTr,
    synthesisAchieved: progression.synthesisAchieved,
    maieuticDiscoveries: progression.discoveries,
    confirmedPositions,
    contextualPositions,
    reasoningPrinciples,
    valuePriorities: contextualPositions.slice(0, 3),
    philosophicalStrengths,
    philosophicalTensions,
    unresolvedIssues,
    hypotheticalInterpretations
  };
}
