/**
 * Socratest Sprint 06 — Curated Philosophical Affinity Engine (§4.5, Sprint 05.5 §12–§15)
 *
 * §4.5 Concept Mention vs Philosophical Agreement:
 * Explicitly distinguishes `aligned`, `contrasting`, `topic_mention_only`, and `unknown`
 * stances so mentioning a concept (e.g., "özgürlük" or "ödev") while rejecting a philosopher's
 * core thesis is NEVER presented as philosophical agreement or permanent identity.
 */

export const CURATED_PHILOSOPHERS = Object.freeze([
  {
    id: "kant",
    name: "Immanuel Kant",
    era: "18. yy · Ödev Etiği",
    tradition: "Deontolojik Etik",
    concepts: ["dürüstlük", "niyet", "sorumluluk", "adalet"],
    contrastingRe: /(?:ödev\s+anlamsız|mutlak\s+(?:ilke|kural)\w*\s+(?:yok|yanlış|saçma)|niyet\s+önemli\s+değil|yalnızca\s+sonuç\s+önemlidir)/i,
    vector: { epistemology: 65, ethics: 90, agency: 60, ontology: 50, society: 35, meaning: 50 },
    curatedViewTr: "Kant, bir eylemin ahlaki değerini sonuçlarından çok, herkes için evrensel bir ilke olabilecek niyet ve ödev bilincinde arar; insan onurunun araçsallaştırılamayacağını savunur.",
    differenceCueTr: "Kant mutlak ödevlere ve koşulsuz ilkelere güçlü vurgu yaparken, istisnaları ve somut sonuçları ağırlıklı değerlendirmek onun katı çizgisinden ayrılabilir.",
    recommendedConceptTr: "Ödev etiği ve evrenselleştirilebilirlik ilkesi"
  },
  {
    id: "mill",
    name: "John Stuart Mill",
    era: "19. yy · Faydacılık",
    tradition: "Sonuççu Etik & Özgürlük",
    concepts: ["sonuç", "zarar", "özgürlük", "toplum"],
    contrastingRe: /(?:sonuç\w*\s+(?:hiç|asla)?\s*önemli\s+değil|fayda\s+ölçüt\s+değil|faydacılık\s+yanlış)/i,
    vector: { epistemology: -50, ethics: -80, agency: 25, ontology: -35, society: 40, meaning: -20 },
    curatedViewTr: "Mill, eylemlerin insanlar üzerindeki sonuçlarını ve zararın önlenmesini merkeze alır; başkasına zarar vermediği sürece bireysel özgürlüğün korunması gerektiğini savunur.",
    differenceCueTr: "Mill'in sonuççu yaklaşımı toplam faydayı önceler; kişisel niyet veya ödev ilkesine verdiğin ağırlık, görüşlerinizin tamamen örtüşmediğini gösterebilir.",
    recommendedConceptTr: "Zarar ilkesi ve sonuççu ahlak"
  },
  {
    id: "aristotle",
    name: "Aristoteles",
    era: "Antik Yunan · Erdem Etiği",
    tradition: "Erdem Etiği & Pratik Bilgelik",
    concepts: ["sorumluluk", "adalet", "anlam", "dürüstlük", "toplum"],
    contrastingRe: /(?:erdem\s+anlamsız|ölçülülük\s+gereksiz)/i,
    vector: { epistemology: 5, ethics: 25, agency: 30, ontology: 35, society: 60, meaning: 45 },
    curatedViewTr: "Aristoteles, ahlaki kararları yalnızca katı kurallarla değil, somut koşulları tartan pratik bilgelik (phronesis) ve iki uç arasındaki ölçülü dengeyle açıklar.",
    differenceCueTr: "Aristoteles karakter alışkanlıklarını ve toplumsal yaşamı (polis) merkeze alır; bireysel özerklik veya kural temelli yaklaşımlar bu çerçeveden farklılaşabilir.",
    recommendedConceptTr: "Pratik bilgelik (phronesis) ve altın orta"
  },
  {
    id: "hannah_arendt",
    name: "Hannah Arendt",
    era: "20. yy · Siyaset Felsefesi",
    tradition: "Kamusal Sorumluluk & Yargı",
    concepts: ["sorumluluk", "özgürlük", "toplum", "adalet", "güvenlik"],
    contrastingRe: /(?:kör\s+itaat\s+doğrudur|bireyin\s+sorumluluğu\s+yoktur)/i,
    vector: { epistemology: 30, ethics: 55, agency: 55, ontology: -10, society: 65, meaning: -15 },
    curatedViewTr: "Arendt, bireyin kör itaatten kaçınarak kendi ahlaki yargı sorumluluğunu üstlenmesini ve özgür kamusal tartışma alanını korumasını vurgular.",
    differenceCueTr: "Arendt'in odak noktası öncelikle siyasal eylem ve kamusal alandır; kişisel etik ikilemlere bakışın daha farklı boyutlar içerebilir.",
    recommendedConceptTr: "Bireysel yargı ve kamusal sorumluluk"
  },
  {
    id: "sartre",
    name: "Jean-Paul Sartre",
    era: "20. yy · Varoluşçuluk",
    tradition: "Varoluşçu Özgürlük",
    concepts: ["özgürlük", "sorumluluk", "anlam"],
    contrastingRe: /(?:özgür\s+irade\s+(?:yok|yanılsama|imk[aâ]nsız)|insan\s+(?:hiç\s+)?özgür\s+değil|her\s+şey\s+önceden\s+belirlenmiştir|kader\s+her\s+şeyi\s+belirler)/i,
    vector: { epistemology: 5, ethics: 10, agency: 90, ontology: -75, society: -55, meaning: -85 },
    curatedViewTr: "Sartre, insanın önceden belirlenmiş bir öze mahkûm olmadığını, kendi seçimleriyle kendini kurduğunu ve bu özgürlüğün kaçınılmaz bir sorumluluk doğurduğunu savunur.",
    differenceCueTr: "Sartre'ın radikal özgürlük vurgusu, toplumsal koşulların ve ortak ilkelerin belirleyiciliğine verdiğin ağırlıkla kısmen gerilim yaratabilir.",
    recommendedConceptTr: "Seçim özgürlüğü ve varoluşsal sorumluluk"
  },
  {
    id: "spinoza",
    name: "Baruch Spinoza",
    era: "17. yy · Rasyonalizm",
    tradition: "Akılcı Nedensellik",
    concepts: ["bilgi", "özgürlük", "niyet"],
    contrastingRe: /(?:nedensellik\s+yoktur|mutlak\s+bağımsız\s+irade)/i,
    vector: { epistemology: 85, ethics: 30, agency: -75, ontology: 70, society: 25, meaning: 55 },
    curatedViewTr: "Spinoza, gerçek özgürlüğü nedenselliği reddetmekte değil, bizi yönlendiren nedenleri akılla kavramakta ve bilinçli hareket etmekte görür.",
    differenceCueTr: "Spinoza'nın güçlü belirlenimci çerçevesi, iradenin tam bağımsızlığını savunan yaklaşımlarla doğrudan uyuşmayabilir.",
    recommendedConceptTr: "Nedensellik ve akılla kavranan özgürlük"
  },
  {
    id: "hume",
    name: "David Hume",
    era: "18. yy · Ampirizm",
    tradition: "Deneyimcilik & Ahlaki Duygu",
    concepts: ["bilgi", "güven", "zarar", "sonuç"],
    contrastingRe: /(?:deneyim\s+hiç\s+güvenilir\s+değil|bilgi\s+yalnızca\s+saf\s+akıldan\s+gelir)/i,
    vector: { epistemology: -80, ethics: -35, agency: -40, ontology: -55, society: 20, meaning: -35 },
    curatedViewTr: "Hume, bilginin deneyim ve gözlemden doğduğunu savunur; ahlaki yargılarda ise salt soyut aklın yanında insani empati ve duygudaşlığın belirleyici rolüne dikkat çeker.",
    differenceCueTr: "Hume'un kuşkucu deneyimciliği, evrensel ve değişmez ahlak yasaları arayan yaklaşımlardan belirgin biçimde ayrılır.",
    recommendedConceptTr: "Deneyimcilik ve ahlaki duygudaşlık"
  },
  {
    id: "epictetus",
    name: "Epiktetos",
    era: "Antik Roma · Stoacılık",
    tradition: "Stoacı Öz-Yönetim",
    concepts: ["sorumluluk", "özgürlük", "anlam", "niyet"],
    contrastingRe: /(?:kendi\s+tepkilerimizden\s+sorumlu\s+değiliz)/i,
    vector: { epistemology: 55, ethics: 55, agency: 35, ontology: 30, society: 40, meaning: 50 },
    curatedViewTr: "Epiktetos, dış olayları her zaman kontrol edemeyeceğimizi, ancak kendi yargılarımızdan, niyetlerimizden ve tepkilerimizden sorumlu olduğumuzu savunur.",
    differenceCueTr: "Stoacı dinginlik dış koşullara mesafe koymayı önerir; toplumsal adalet veya dış sonuçları değiştirme kaygın bu yaklaşımdan ayrışabilir.",
    recommendedConceptTr: "Kontrol alanı ayrımı ve Stoacı sorumluluk"
  },
  {
    id: "simone_weil",
    name: "Simone Weil",
    era: "20. yy · Dikkat Etiği",
    tradition: "Adalet ve Dikkat Etiği",
    concepts: ["adalet", "zarar", "sorumluluk", "güven"],
    contrastingRe: /(?:başkalarının\s+acısı\s+beni\s+ilgilendirmez)/i,
    vector: { epistemology: 25, ethics: 75, agency: 25, ontology: 55, society: 55, meaning: 65 },
    curatedViewTr: "Simone Weil, ahlaki sorumluluğu başkalarının kırılganlığına ve adalet ihtiyacına önyargısız bir dikkat yöneltmekle ilişkilendirir.",
    differenceCueTr: "Weil'in yoğun özveri ve ödev vurgusu, bireysel çıkar ve dengeyi önceleyen modern yaklaşımlarla farklılık gösterebilir.",
    recommendedConceptTr: "Adalet, ödev ve dikkat etiği"
  },
  {
    id: "montaigne",
    name: "Michel de Montaigne",
    era: "16. yy · Hümanist Kuşkuculuk",
    tradition: "Eleştirel Öz-Sorgulama",
    concepts: ["bilgi", "dürüstlük", "anlam"],
    contrastingRe: /(?:kuşku\s+duymak\s+her\s+zaman\s+yanlıştır|her\s+şey\s+kesindir)/i,
    vector: { epistemology: -35, ethics: -5, agency: 10, ontology: -45, society: -15, meaning: -30 },
    curatedViewTr: "Montaigne, kesinlik iddialarına temkinli yaklaşmayı, insan düşüncesinin sınırlarını dürüstçe tanımayı ve kendini sürekli sorgulamayı önerir.",
    differenceCueTr: "Montaigne'in kuşkucu esnekliği, kesin ve bağlayıcı ahlaki ilkeler kurma arayışıyla gerilim oluşturabilir.",
    recommendedConceptTr: "Alçakgönüllü kuşku ve kendini tanıma"
  },
  {
    id: "farabi",
    name: "Farabi",
    era: "10. yy · Siyaset Felsefesi",
    tradition: "Erdemli Toplum & Akıl",
    concepts: ["toplum", "adalet", "güvenlik", "bilgi"],
    contrastingRe: /(?:toplumsal\s+düzen\s+gereksizdir)/i,
    vector: { epistemology: 65, ethics: 50, agency: 15, ontology: 65, society: 80, meaning: 70 },
    curatedViewTr: "Farabi, bireysel olgunluğun ve mutluluğun adil, bilgiye dayalı ve iş birliği içindeki bir toplumsal düzenle birlikte gelişebileceğini savunur.",
    differenceCueTr: "Farabi'nin uyumlu toplum ideali, bireysel özerkliği toplumun önüne koyan yaklaşımlarla farklı öncelikler taşır.",
    recommendedConceptTr: "Erdemli toplum ve ortak iyi"
  }
]);

function vectorProximity(vA = {}, vB = {}) {
  const keys = ["epistemology", "ethics", "agency", "ontology", "society", "meaning"];
  let sumSq = 0;
  let active = 0;
  for (const k of keys) {
    if (typeof vA[k] === "number" && vA[k] !== 0) {
      active++;
      const d = vA[k] - (vB[k] || 0);
      sumSq += d * d;
    }
  }
  if (active === 0) return 0;
  const maxDist = Math.sqrt(active * 200 * 200);
  return Math.max(0, 1 - Math.sqrt(sumSq) / maxDist);
}

/**
 * §4.5 Distinguishes concept mention from philosophical agreement or contrast.
 */
export function assessPhilosopherStance(phil, matchingStmts = [], vecSim = 0) {
  const combined = matchingStmts.map(s => s.effectiveText || s.originalText || "").join(" ");
  if (!combined.trim()) return "unknown";
  if (phil.contrastingRe && phil.contrastingRe.test(combined)) {
    return "contrasting";
  }
  const hasEndorsement = matchingStmts.some(s =>
    s.attributionTaxonomy === "personal_belief" ||
    s.attributionTaxonomy === "full_agreement" ||
    s.attributionTaxonomy === "qualification"
  );
  if (hasEndorsement && (matchingStmts.length >= 1 && vecSim >= 0.35)) {
    return "aligned";
  }
  return "topic_mention_only";
}

export function analyzePhilosophicalAffinities(evidence, options = {}) {
  const maxCards = Math.min(4, Math.max(2, options.maxCards || 3));

  if (!evidence || evidence.evidenceQuality === "insufficient" || evidence.confirmedCount === 0) {
    return [];
  }
  if (evidence.isShortDialogue && (evidence.concepts || []).length === 0) {
    return [];
  }

  const userConceptKeys = new Set((evidence.concepts || []).map(c => c.key));
  const conceptLabelByKey = new Map((evidence.concepts || []).map(c => [c.key, c.labelTr]));

  const scored = CURATED_PHILOSOPHERS.map(phil => {
    const sharedConcepts = phil.concepts.filter(c => userConceptKeys.has(c));
    const conceptOverlap = phil.concepts.length > 0 ? sharedConcepts.length / phil.concepts.length : 0;
    const vecSim = vectorProximity(evidence.vectors, phil.vector);
    const matchingStmts = (evidence.confirmedUserStatements || []).filter(s =>
      (s.concepts || []).some(k => sharedConcepts.includes(k))
    );
    const stanceRelation = assessPhilosopherStance(phil, matchingStmts, vecSim);
    let combined = sharedConcepts.length > 0
      ? (conceptOverlap * 0.72 + vecSim * 0.28)
      : 0;
    // §4.5: Contrasting stance is penalised so it never masquerades as top agreement
    if (stanceRelation === "contrasting") {
      combined = combined * 0.45;
    }
    return { phil, sharedConcepts, combined, vecSim, matchingStmts, stanceRelation };
  }).filter(item => item.sharedConcepts.length > 0);

  if (scored.length === 0) {
    return [];
  }

  scored.sort((a, b) => b.combined - a.combined || a.phil.id.localeCompare(b.phil.id));
  const limit = evidence.isShortDialogue ? Math.min(2, scored.length) : Math.min(maxCards, scored.length);
  const selected = scored.slice(0, limit);

  return selected.map(({ phil, sharedConcepts, combined, matchingStmts, stanceRelation }) => {
    const sharedLabels = sharedConcepts.map(k => (conceptLabelByKey.get(k) || k).toLocaleLowerCase("tr-TR"));
    const evidenceIds = (matchingStmts.length > 0 ? matchingStmts : evidence.confirmedUserStatements.slice(0, 1))
      .map(s => s.statementId)
      .filter(Boolean);
    const sampleQuote = (matchingStmts[0] || evidence.confirmedUserStatements[0])?.originalText || null;

    let affinityBandTr = "Ortak kavram teması (tutum belirsiz)";
    if (stanceRelation === "contrasting") {
      affinityBandTr = "Aynı kavram, farklılaşan yaklaşım";
    } else if (stanceRelation === "aligned" && sharedConcepts.length >= 2 && combined >= 0.45 && !evidence.isShortDialogue) {
      affinityBandTr = "Belirgin düşünsel yakınlık";
    } else if (sharedConcepts.length >= 1 && combined >= 0.28) {
      affinityBandTr = "Bu konudaki yaklaşımınla kavramsal temas";
    }

    const conceptText = sharedLabels.join(" ve ");
    const briefSimilarityTr = stanceRelation === "contrasting"
      ? `${conceptText.charAt(0).toLocaleUpperCase("tr-TR")}${conceptText.slice(1)} kavramını gündeme getirdin; ancak yaklaşımın ${phil.name}'in temel çizgisinden belirgin biçimde ayrışıyor.`
      : `${conceptText.charAt(0).toLocaleUpperCase("tr-TR")}${conceptText.slice(1)} üzerine yaptığın vurgular bakımından ${phil.name}'in düşüncesiyle ortak bir tartışma zemini görülüyor.`;
    const userConnectionTr = sampleQuote
      ? `Bu diyalogda “${sampleQuote}” ifadenle ${conceptText} konusunu öne çıkardın. ${phil.curatedViewTr}`
      : `Bu diyalogda ${conceptText} kavramlarına verdiğin önem, ${phil.name}'in yaklaşımıyla ortak bir tartışma zemini oluşturuyor.`;

    return {
      philosopherId: phil.id,
      philosopherName: phil.name,
      era: phil.era,
      tradition: phil.tradition,
      epistemicCategory: "heuristic_similarity",
      stanceRelation,
      affinityBandTr,
      heuristicScore: Math.round(combined * 100) / 100,
      isCalibratedProbability: false,
      briefSimilarityTr,
      briefDifferenceTr: phil.differenceCueTr,
      philosopherViewTr: phil.curatedViewTr,
      userConnectionTr,
      differencesAndUnknownsTr: `${phil.differenceCueTr} Ayrıca yalnızca bir kavramdan söz etmek o düşünürle aynı görüşü paylaşmak anlamına gelmez; tek bir diyalog kalıcı bir felsefi kimlik kurmak için yeterli değildir.`,
      recommendedConceptTr: phil.recommendedConceptTr,
      sourceNoteTr: "Küratörlü felsefe özeti (Socratest kavram eşleştirme katmanı — olasılık ölçümü değildir).",
      similaritiesTr: [briefSimilarityTr],
      differencesTr: [phil.differenceCueTr],
      sharedConcepts,
      evidenceIds
    };
  });
}
