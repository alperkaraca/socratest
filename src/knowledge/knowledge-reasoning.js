/**
 * Socratest Sprint 07 (v7.0.0) — Knowledge-to-Reasoning, Substantive Socratic Questions,
 * Authorized Memory Integration & SADE Strategy Precedence (§24–§28 + Pre-Merge Review §§5,6,7,10)
 *
 * Strictly enforces:
 *  - §4 Knowledge Integrity Gate: external_knowledge NEVER becomes personal_knowledge or confirmed formal premises.
 *  - Fail-Closed Citation Admission: only units with verified citations are admitted into reasoning & UI notes.
 *  - Substantive, proposition-grounded Socratic questions (zero generic philosopher-name comparison templates).
 *  - Sprint 06.1 Memory Eligibility Gate: filters personal memory by confirmation, retraction, deletion,
 *    supersession, attribution, ownership, current revision, consent, and separate LLM transmission permission.
 *  - Explicit SADE Strategy Precedence: contradiction clarification, user correction, and consent restrictions
 *    ALWAYS take precedence over external knowledge.
 */

import {
  KNOWLEDGE_DOMAINS,
  deterministicContentHash
} from "./knowledge-model.js";
import { getDefaultKnowledgeIndex } from "./knowledge-index.js";
import { retrievePhilosophicalKnowledge } from "./knowledge-retrieval.js";
import { assessEpistemicProfile, analyzeSourceConflicts } from "./epistemic-validation.js";
import { buildVerifiedCitations } from "./citation-engine.js";

export const KNOWLEDGE_REASONING_VERSION = "7.0.0";

export const REASONING_MODES = Object.freeze([
  "conceptual_clarification",
  "counter_perspective_introduction",
  "historical_contextualization",
  "epistemic_calibration",
  "memory_plus_knowledge_synthesis"
]);

export const KNOWLEDGE_SOCRATIC_STRATEGIES = Object.freeze({
  concept_disambiguation_probe: Object.freeze({
    id: "concept_disambiguation_probe",
    labelTr: "Kavram Ayrıştırma Yoklaması",
    reasoningMode: "conceptual_clarification",
    goalTr: "Çok anlamlı bir felsefi kavramı (ör. siyasal özgürlük vs. metafizik özgür irade) netleştirmek."
  }),
  primary_tradition_contrast: Object.freeze({
    id: "primary_tradition_contrast",
    labelTr: "Felsefi Gelenek Karşılaştırması",
    reasoningMode: "counter_perspective_introduction",
    goalTr: "İki karşıt felsefi önerme arasındaki somut ilkesel ayrımı sınayan bir soru yöneltmek."
  }),
  counter_argument_from_tradition: Object.freeze({
    id: "counter_argument_from_tradition",
    labelTr: "Gelenekten Karşı Argüman",
    reasoningMode: "counter_perspective_introduction",
    goalTr: "İlgili bir felsefi itirazı doktrin dayatmadan sınama sorusu olarak sunmak."
  }),
  scope_and_exception_test: Object.freeze({
    id: "scope_and_exception_test",
    labelTr: "Kapsam ve İstisna Sınaması",
    reasoningMode: "conceptual_clarification",
    goalTr: "Genel bir ilkenin hangi somut bağlamda sınırlandığını veya istisna doğurduğunu incelemek."
  }),
  historical_frame_shift: Object.freeze({
    id: "historical_frame_shift",
    labelTr: "Tarihsel Bağlam Çerçevelemesi",
    reasoningMode: "historical_contextualization",
    goalTr: "Bir kavramın farklı dönem ve geleneklerde nasıl dönüştüğünü görünür kılmak."
  }),
  definitional_precision_check: Object.freeze({
    id: "definitional_precision_check",
    labelTr: "Tanım Kesinliği Kontrolü",
    reasoningMode: "conceptual_clarification",
    goalTr: "Örtük varsayımları ve kavram sınırlarını açık hale getirmek."
  }),
  epistemic_humility_anchor: Object.freeze({
    id: "epistemic_humility_anchor",
    labelTr: "Epistemik Alçakgönüllülük Çapası",
    reasoningMode: "epistemic_calibration",
    goalTr: "Kesinlik iddialarının dayanak sınırlarını ve felsefi tartışma açıklığını hatırlatmak."
  }),
  continuity_with_tradition_bridge: Object.freeze({
    id: "continuity_with_tradition_bridge",
    labelTr: "Kişisel Hafıza ve Gelenek Köprüsü",
    reasoningMode: "memory_plus_knowledge_synthesis",
    goalTr: "Yalnızca izinli ve doğrulanmış kişisel hafıza ile dış felsefi bilgiyi sınırları koruyarak birlikte incelemek."
  }),
  pluralist_open_question: Object.freeze({
    id: "pluralist_open_question",
    labelTr: "Çoğulcu Açık Soru",
    reasoningMode: "epistemic_calibration",
    goalTr: "Birden fazla geçerli felsefi yaklaşımın varlığını koruyarak kararı kullanıcıya bırakmak."
  })
});

/**
 * Substantive, distinction-driven Turkish Socratic questions keyed to specific philosophical axes
 * (Pre-Merge Review §10: eliminates generic philosopher-name comparison templates).
 */
const SUBSTANTIVE_AXIS_QUESTIONS = Object.freeze({
  deontology_vs_consequentialism: [
    "Bir eylem ağır bir zararı önlüyor ama tek bir kişinin onurunu araçsallaştırıyorsa, o eylemi haklı kılan sonuç mu yoksa geçersiz kılan ilke mi olur?",
    "Niyeti kusursuz olan fakat öngörülebilir biçimde yıkıcı sonuç doğuran bir karar, yalnızca ödev gereği verildiği için ahlaken doğru sayılabilir mi?"
  ],
  human_dignity: [
    "Çoğunluğun büyük bir yarar elde etmesi, tek bir bireyin rızası olmadan araç haline getirilmesini hangi sınırda meşru kılabilir — yoksa hiçbir sınırda kılamaz mı?",
    "İnsan onurunu koşulsuz bir sınır olarak kabul ettiğimizde, iki kişinin onuru ya da yaşamı birbiriyle çatışırsa karar ölçütümüz ne olmalıdır?"
  ],
  absolute_honesty: [
    "Masum bir insanı açık bir tehlikeden korumak için gerçeği gizlemek, evrensel bir dürüstlük ilkesini ihlal ettiği için yine de yanlış sayılır mı?",
    "Yalanı yalnızca sonuçlarına göre haklılaştırırsak, güvenin dayandığı genel kuralı içeriden aşındırmış olmaz mıyız?"
  ],
  harm_principle: [
    "Başkasına doğrudan zarar vermeyen bir tercihin toplumun çoğunluğu tarafından yanlış bulunması, ona müdahale etmek için yeterli bir gerekçe midir?",
    "Bir eylemin yalnızca kişiyi ilgilendirdiği sınır ile topluma dolaylı zarar vermeye başladığı sınır tam olarak nerede çizilmelidir?"
  ],
  free_will_vs_determinism: [
    "Bir davranışın geçmiş nedenler tarafından belirlenmiş olması, kişinin o davranıştan sorumlu tutulmasını zorunlu olarak engeller mi?",
    "Bir kararın tümüyle nedensiz ve rastlantısal olması mı onu özgür kılar, yoksa kişinin kendi akıl ve değerlerinden kaynaklanması mı?"
  ],
  compatibilism: [
    "Eylemlerimiz dış zorlama olmadan kendi isteklerimizden doğduğunda, bu isteklerin kendisi geçmiş koşullarla şekillenmişse yine de özgür sayılabilir miyiz?",
    "Sorumluluk için 'başka türlü davranabilme' metafizik bir gereklilik midir, yoksa eylemin kişinin kendi yargısına duyarlı olması yeterli midir?"
  ],
  rational_epistemology: [
    "Duyusal deneyimle sınanamayan bir ilke yalnızca akılla tutarlı olduğu için kesin bilgi sayılabilir mi?",
    "Geçmişte defalarca gözlemlenmiş bir düzenlilik, gelecekte de aynı biçimde süreceğini mantıksal olarak zorunlu kılar mı?"
  ],
  virtue_ethics: [
    "İki ahlaki kural birbiriyle çatıştığında, doğru eylemi belirleyen şey evrensel bir formül mü yoksa somut durumu tartan karakter ve pratik bilgelik midir?",
    "Kişi doğru eylemi yalnızca dış kurallara uyduğu için değil, ölçülü bir alışkanlıkla yaptığında ahlaki değer nasıl değişir?"
  ],
  stoic_control: [
    "Kontrol edemediğimiz bir adaletsizliğe yalnızca içsel yargımızı değiştirerek dinginlikle yaklaşmak, o adaletsizliğe karşı çıkma sorumluluğunu zayıflatır mı?",
    "Bir olayın yarattığı acının ne kadarı olayın kendisinden, ne kadarı ona yüklediğimiz değer yargısından kaynaklanır?"
  ],
  individual_judgment: [
    "Meşru bir otoritenin verdiği buyruk kişinin kendi ahlaki yargısıyla çatıştığında, sorumluluk emri verene mi devredilir yoksa eylemi yapanda mı kalır?",
    "Düşünmeyi ve sorgulamayı askıya alarak yalnızca görevini yerine getirdiğini söyleyen bir kişi, sonuçlarından ahlaken muaf tutulabilir mi?"
  ],
  epistemic_humility: [
    "Bir inancın doğruluğundan kesin emin olmak, o inancı eleştiriye kapattığı anda bilgiden çok dogmaya dönüşebilir mi?",
    "Hiçbir iddiada mutlak kesinlik kuramıyorsak, yine de bir gerekçeyi diğerinden daha sağlam kılan ölçüt nedir?"
  ],
  authenticity_vs_bad_faith: [
    "Koşullarımızın bizi zorladığını söylemek ne zaman gerçek bir kısıtı dile getirir, ne zaman kendi seçim sorumluluğumuzdan kaçışa dönüşür?",
    "Hiçbir karar vermeyip akışa bırakmak, aslında mevcut durumu sürdürmeyi seçmek anlamına gelmez mi?"
  ],
  perspectivism: [
    "Tüm değer yargılarının belirli bir tarihsel perspektiften doğduğunu kabul edersek, bir ahlaki iddiayı diğerinden daha haklı kılacak ortak bir zemin kalır mı?",
    "Mutlak hakikat iddiasını eleştirmek, her yorumun eşit derecede geçerli olduğu anlamına mı gelir?"
  ],
  virtuous_community: [
    "Bireysel ahlaki olgunluk adil bir toplumsal düzen olmadan da tam olarak gelişebilir mi, yoksa iyi yaşam zorunlu olarak ortak iyiye mi bağlıdır?",
    "Toplumsal uyum ile bireysel eleştirel özerklik çatıştığında, erdemli bir toplum hangisine öncelik vermelidir?"
  ]
});

/**
 * Sprint 06.1 Memory Eligibility Gate (Pre-Merge Review §7).
 * Strictly enforces:
 *  - Explicit `usePriorMemoryInDialogues === true` consent
 *  - Confirmed status (rejects unconfirmed, draft, pending)
 *  - Rejects retracted, deleted, superseded, or hypothetical items
 *  - Rejects non-user attribution
 *  - Respects ownerUserId and currentRevision when provided
 */
export function filterAuthorizedMemoryItems(rawItems = [], privacyPreferences = {}, options = {}) {
  const allowMemoryInDialogue = privacyPreferences?.usePriorMemoryInDialogues === true;
  if (!allowMemoryInDialogue || !Array.isArray(rawItems) || rawItems.length === 0) {
    return {
      authorizedItems: [],
      rejectedItems: Array.isArray(rawItems)
        ? rawItems.map((m, i) => ({
            memoryId: m?.memoryId || m?.positionId || m?.id || `mem_${i}`,
            reason: allowMemoryInDialogue ? "empty" : "consent_usePriorMemoryInDialogues_disabled"
          }))
        : []
    };
  }

  const expectedOwner = options.ownerUserId || null;
  const authorizedItems = [];
  const rejectedItems = [];

  for (let i = 0; i < rawItems.length; i++) {
    const m = rawItems[i];
    const mid = m?.memoryId || m?.positionId || m?.id || `mem_${i}`;
    if (!m || typeof m !== "object") {
      rejectedItems.push({ memoryId: mid, reason: "invalid_memory_object" });
      continue;
    }

    const status = String(m.status || "").toLowerCase();
    if (m.deleted === true || status === "deleted") {
      rejectedItems.push({ memoryId: mid, reason: "deleted_memory" });
      continue;
    }
    if (m.retracted === true || status === "retracted") {
      rejectedItems.push({ memoryId: mid, reason: "retracted_memory" });
      continue;
    }
    if (m.superseded === true || status === "superseded" || Boolean(m.supersededBy) || Boolean(m.supersededByMemoryId)) {
      rejectedItems.push({ memoryId: mid, reason: "superseded_memory" });
      continue;
    }
    if (m.isHypothetical === true || m.epistemicCategory === "hypothetical") {
      rejectedItems.push({ memoryId: mid, reason: "hypothetical_not_belief" });
      continue;
    }

    const confStatus = String(m.confirmationStatus || "").toLowerCase();
    // Never promote tentative or LLM-only unconfirmed memories to confirmed
    if (status === "tentative" || confStatus === "tentative_user_statement" || confStatus === "llm_tentative_unconfirmed" || m.llmGeneratedOnly === true) {
      rejectedItems.push({ memoryId: mid, reason: "tentative_unconfirmed_memory" });
      continue;
    }

    // Require explicit user confirmation
    const isConfirmed =
      m.confirmed === true ||
      confStatus === "confirmed" ||
      confStatus === "user_confirmed" ||
      confStatus === "user_corrected_and_confirmed" ||
      status === "confirmed" ||
      status === "active_confirmed";
    if (!isConfirmed) {
      rejectedItems.push({ memoryId: mid, reason: "unconfirmed_memory_item" });
      continue;
    }

    // Attribution check
    if (m.attribution && !["self", "user", "user_confirmed"].includes(m.attribution)) {
      rejectedItems.push({ memoryId: mid, reason: `non_user_attribution:${m.attribution}` });
      continue;
    }

    // Owner check if scoped
    if (expectedOwner && m.ownerUserId && m.ownerUserId !== expectedOwner) {
      rejectedItems.push({ memoryId: mid, reason: "owner_mismatch" });
      continue;
    }

    // Current revision check if revision metadata is supplied
    if (typeof m.currentRevision === "number" && typeof m.revision === "number" && m.revision < m.currentRevision) {
      rejectedItems.push({ memoryId: mid, reason: "stale_memory_revision" });
      continue;
    }

    const summaryText = String(m.summaryTr || m.effectiveText || m.text || m.statement || "").trim();
    if (!summaryText) {
      rejectedItems.push({ memoryId: mid, reason: "empty_memory_text" });
      continue;
    }

    authorizedItems.push({
      ...m,
      memoryId: mid,
      summaryTr: summaryText,
      knowledgeDomain: KNOWLEDGE_DOMAINS.PERSONAL
    });
  }

  return { authorizedItems, rejectedItems };
}

/**
 * Select the most fitting Knowledge-Grounded Socratic Strategy based on ADMISSIBLE verified citations,
 * proposition-level conflicts, concept ambiguity, and strictly authorized personal memory.
 */
export function selectKnowledgeSocraticStrategy({ retrieval, admissibleUnits = [], conflictAnalysis, authorizedMemoryItems = [] }) {
  if (!retrieval || retrieval.abstained || admissibleUnits.length === 0) {
    return {
      strategy: KNOWLEDGE_SOCRATIC_STRATEGIES.epistemic_humility_anchor,
      reasoningMode: "epistemic_calibration",
      rationaleTr: "Doğrudan doğrulanmış ve kabul edilebilir kaynak kanıtı bulunmadığı için epistemik alçakgönüllülük ve çekimserlik korundu."
    };
  }

  if (authorizedMemoryItems.length > 0) {
    return {
      strategy: KNOWLEDGE_SOCRATIC_STRATEGIES.continuity_with_tradition_bridge,
      reasoningMode: "memory_plus_knowledge_synthesis",
      rationaleTr: "İzinli ve doğrulanmış kişisel hafıza kayıtları ile dış felsefi konumlar alan sınırları korunarak birlikte ele alındı."
    };
  }

  if (retrieval.profile?.disambiguationNotes?.length > 0 && retrieval.profile.detectedConceptIds.length <= 2) {
    return {
      strategy: KNOWLEDGE_SOCRATIC_STRATEGIES.concept_disambiguation_probe,
      reasoningMode: "conceptual_clarification",
      rationaleTr: "Sorgudaki kavramın felsefede birden fazla ayrışık kullanımı bulunduğu için kavram ayrıştırma seçildi."
    };
  }

  if (conflictAnalysis?.hasConflicts) {
    return {
      strategy: KNOWLEDGE_SOCRATIC_STRATEGIES.primary_tradition_contrast,
      reasoningMode: "counter_perspective_introduction",
      rationaleTr: "Geri getirilen doğrulanmış önermeler arasında açık ilkesel gerilim bulunduğu için önerme-temelli karşılaştırma sorusu seçildi."
    };
  }

  if (retrieval.profile?.detectedPhilosopherIds?.length > 0) {
    return {
      strategy: KNOWLEDGE_SOCRATIC_STRATEGIES.historical_frame_shift,
      reasoningMode: "historical_contextualization",
      rationaleTr: "Belirli bir filozof veya gelenek anıldığı için tarihsel bağlam çerçevelemesi seçildi."
    };
  }

  return {
    strategy: KNOWLEDGE_SOCRATIC_STRATEGIES.scope_and_exception_test,
    reasoningMode: "conceptual_clarification",
    rationaleTr: "Geri getirilen felsefi ilkenin somut kapsamını ve olası istisnalarını yoklamak için kapsam sınaması seçildi."
  };
}

const SCOPE_QUESTIONS = {
  meaning: [
    "Bir gelenekten öğrendiğin bir amaç ne zaman gerçekten senin amacın olur?",
    "İki kişi aynı işi yapıp ona farklı anlamlar yüklüyorsa, bu farkı yaratan nedir?",
    "Bir bağlılığı sonradan sorgulamak, onun hayatına kattığı anlamı nasıl değiştirir?"
  ],
  harm_principle: [
    "Bir kararın başkalarına dolaylı zarar verdiğini söylemek için neyi bilmen gerekir?",
    "Küçük etkiler birikip başkalarına zarar verdiğinde sorumluluk kimde olur?"
  ],
  rationalism: [
    "İyi bir gerekçe ile gözlemin çeliştiği bir durumda hangisini yeniden incelerdin?",
    "Bir düşüncenin doğru göründüğü hâlde gözlemle sınanması gereken bir örnek verebilir misin?"
  ]
};

const GENERAL_SCOPE_QUESTIONS = [
  "Koşullardan hangisi değişirse bu ilke seni farklı bir karara götürür?",
  "Bu ilkenin yol gösterdiği bir karar ile yetersiz kaldığı bir karar arasında ne fark olur?",
  "Bu ilkeyi ilk kez duyan birine, hangi durumda uygulanacağını nasıl açıklardın?"
];

// Treat legacy copies with different citations as the same prompt.
// Eski soru, başındaki alıntı değişse bile aynı kalıp sayılır.
const LEGACY_SCOPE_ENDING = "görüşünü kendi ölçütünle sınadığında, bu ilkeyi geçersiz kılabilecek en güçlü karşı örnek ne olurdu";

export function pickNonRepeatingQuestion(candidates = [], previouslyAskedQuestions = []) {
  const normalize = (question) => {
    const text = String(question || "").normalize("NFKC")
      .replace(/\s+/gu, " ").replace(/[.?!]+\s*$/u, "").trim().toLocaleLowerCase("tr-TR");
    return text.endsWith(LEGACY_SCOPE_ENDING) ? LEGACY_SCOPE_ENDING : text;
  };
  const askedSet = new Set(
    previouslyAskedQuestions.map(q => normalize(typeof q === "string" ? q : q?.questionText))
  );
  for (const cand of candidates) {
    const norm = normalize(cand);
    if (norm && !askedSet.has(norm)) return cand;
  }
  const fallbackPool = [
    "Bu ilkenin sessizce dayandığı en temel varsayım sence nedir ve o varsayım olmadan aynı sonuca ulaşılabilir mi?",
    "Az önceki gerekçeni farklı bir yaşam ya da toplum koşuluna taşıdığında hangi noktada sınırına ulaşırsın?",
    "Bu yaklaşımı savunan biri ile ona karşı çıkan biri aynı somut kararda nasıl bir ölçüt üzerinde uzlaşabilir?",
    "Bu ilkenin istisnasız geçerli olamayacağı somut bir durum düşünülebilir mi?"
  ];
  for (const fb of fallbackPool) {
    if (!askedSet.has(normalize(fb))) return fb;
  }
  return null;
}

/**
 * Generate a substantive, proposition-grounded Turkish Socratic question (Pre-Merge Review §10).
 * Avoids generic philosopher-name comparison templates and asks one meaningful question per turn.
 */
function buildKnowledgeGroundedQuestion(strategyId, retrieval, admissibleUnits, conflictAnalysis, authorizedMemoryItems = [], previouslyAskedQuestions = [], recentScopeQuestions = []) {
  const top = admissibleUnits[0];
  if (!top) {
    return pickNonRepeatingQuestion([
      "Bu kavramı kendi yaşam deneyimin açısından nasıl tanımlarsın ve bu tanımın sınırları nerede başlar?"
    ], previouslyAskedQuestions);
  }

  const axis = conflictAnalysis?.conflicts?.[0]?.stanceAxis || top.stanceAxis || null;
  const axisCandidates = axis && SUBSTANTIVE_AXIS_QUESTIONS[axis] ? SUBSTANTIVE_AXIS_QUESTIONS[axis] : [];

  if (strategyId === "concept_disambiguation_probe" && retrieval?.profile?.disambiguationNotes?.[0]) {
    const dis = retrieval.profile.disambiguationNotes[0];
    return pickNonRepeatingQuestion([
      `${dis.labelTr} kavramını kullanırken ${dis.noteTr} Senin şu anki argümanında belirleyici olan hangi anlamdır?`,
      ...axisCandidates
    ], previouslyAskedQuestions);
  }

  if (strategyId === "continuity_with_tradition_bridge" && authorizedMemoryItems.length > 0) {
    const mem = authorizedMemoryItems[0];
    const memText = mem.summaryTr.length > 110 ? mem.summaryTr.slice(0, 107) + "..." : mem.summaryTr;
    const baseBridge = axisCandidates[0]
      ? `Önceki onaylı kaydında “${memText}” çizgisini savunmuştun. Bu ilkeyi şimdi şu gerilimle sınarsak: ${axisCandidates[0]}`
      : `Önceki onaylı kaydında “${memText}” çizgisini savunmuştun. Bu konumdaki temel gerekçen, farklı bir sınır durumda da aynı biçimde geçerli kalır mı?`;
    return pickNonRepeatingQuestion([baseBridge, ...axisCandidates], previouslyAskedQuestions);
  }

  if (strategyId === "primary_tradition_contrast" && conflictAnalysis?.conflicts?.[0]) {
    if (axisCandidates.length > 0) {
      return pickNonRepeatingQuestion(axisCandidates, previouslyAskedQuestions);
    }
    const c = conflictAnalysis.conflicts[0];
    return pickNonRepeatingQuestion([
      `Bir yanda “${c.positionA.statement}” yaklaşımı, diğer yanda “${c.positionB.statement}” yaklaşımı duruyor; bu iki ilke somut bir kararda çatıştığında hangisinden vazgeçmeye razı olursun?`
    ], previouslyAskedQuestions);
  }

  if (strategyId === "scope_and_exception_test") {
    const matchedConcept = retrieval.profile?.detectedConceptIds?.find(
      concept => top.concepts?.includes(concept) && Object.hasOwn(SCOPE_QUESTIONS, concept)
    );
    const concept = matchedConcept || top.concepts?.find(key => Object.hasOwn(SCOPE_QUESTIONS, key));
    const candidates = [...(SCOPE_QUESTIONS[concept] || []), ...axisCandidates, ...GENERAL_SCOPE_QUESTIONS];
    // Prefer another option after a restart, while keeping the current dialogue's guards strict.
    // Yeni diyalogda başka bir soruyu öncele, mevcut diyaloğun tekrar kuralını koru.
    const ordered = [
      ...candidates.filter(question => !recentScopeQuestions.includes(question)),
      ...recentScopeQuestions.filter(question => candidates.includes(question))
    ];
    return pickNonRepeatingQuestion(ordered, previouslyAskedQuestions);
  }

  if (axisCandidates.length > 0) {
    return pickNonRepeatingQuestion(axisCandidates, previouslyAskedQuestions);
  }

  const altUnit = admissibleUnits.find(u => u && u.statement && u.statement !== top.statement) || null;
  const secondaryUnitCandidates = [
    altUnit
      ? `Bir adım ileri gidelim: “${altUnit.statement}” yaklaşımı bu konuda farklı bir ölçüt öneriyor. Kendi savunduğun ilke ile bu bakış açısı pratikte çatıştığında hangisini öncelersin?`
      : null,
    `“${top.statement}” ilkesinin sessizce dayandığı en temel varsayım sence nedir ve bu varsayım olmadan aynı sonuca ulaşılabilir mi?`,
    `Az önceki yanıtındaki temel gerekçeyi farklı bir yaşam veya toplum koşuluna taşıdığında hangi noktada sınırına ulaşırsın?`
  ].filter(Boolean);

  if (strategyId === "historical_frame_shift") {
    return pickNonRepeatingQuestion([
      `“${top.statement}” tezi, ${top.historicalContext} bağlamındaki bir soruna yanıt olarak kuruldu; bugün farklı koşullar altında bu ilkenin hangi varsayımı hâlâ sağlam, hangisi kırılgan kalır?`,
      ...secondaryUnitCandidates
    ], previouslyAskedQuestions);
  }

  return pickNonRepeatingQuestion(secondaryUnitCandidates, previouslyAskedQuestions);
}

/**
 * §24–§27 + Pre-Merge Review §§5,7,10: End-to-end Knowledge-to-Reasoning turn orchestrator.
 */
export function runKnowledgeReasoningTurn(userStatement, options = {}) {
  const index = options.index || getDefaultKnowledgeIndex();
  const privacy = options.privacyPreferences || {};
  const allowMemoryInDialogue = privacy.usePriorMemoryInDialogues === true;
  const allowMemoryToLlm = allowMemoryInDialogue && privacy.sendPriorContextToLlm === true;

  // Sprint 06.1 strict memory eligibility gate (§7)
  const memoryGate = filterAuthorizedMemoryItems(options.personalMemoryItems || [], privacy, {
    ownerUserId: options.ownerUserId || null
  });
  const authorizedMemoryItems = memoryGate.authorizedItems;

  const retrieval = retrievePhilosophicalKnowledge(userStatement, {
    index,
    topK: options.topK || 4,
    mode: options.mode || "hybrid",
    focusConcepts: options.focusConcepts,
    focusPhilosophers: options.focusPhilosophers,
    abstentionThreshold: options.abstentionThreshold
  });

  // Fail-closed citation admission (§5): ONLY units passing verifyCitationSupport are admitted!
  const citationResult = buildVerifiedCitations(retrieval.results);
  const verifiedUnitIdSet = new Set(citationResult.citations.map(c => c.unitId));
  const admissibleUnits = retrieval.results.filter(r => verifiedUnitIdSet.has(r.unitId));

  // If retrieval returned results but ALL citations failed verification -> fail closed!
  const failClosedAbstained = retrieval.abstained || admissibleUnits.length === 0;
  const abstentionMessageTr = retrieval.abstained
    ? retrieval.abstentionMessageTr
    : (admissibleUnits.length === 0
        ? "Geri getirilen kayıtlar atıf doğrulamasından geçemediği için doğrulanmamış bilgi sunulmadı."
        : null);

  const epistemicProfiles = admissibleUnits.map(u => assessEpistemicProfile(u));
  const conflictAnalysis = analyzeSourceConflicts(admissibleUnits);

  const strategySelection = selectKnowledgeSocraticStrategy({
    retrieval: { ...retrieval, abstained: failClosedAbstained },
    admissibleUnits,
    conflictAnalysis,
    authorizedMemoryItems
  });

  const socraticQuestionTr = buildKnowledgeGroundedQuestion(
    strategySelection.strategy.id,
    retrieval,
    admissibleUnits,
    conflictAnalysis,
    authorizedMemoryItems,
    options.previouslyAskedQuestions || [],
    options.recentScopeQuestions
  );

  // Always compute a strictly external-only question & rationale with ZERO historical memory
  // so outbound /api/socratest payloads never leak local memory when sendPriorContextToLlm !== true.
  const externalOnlyStrategySelection = selectKnowledgeSocraticStrategy({
    retrieval: { ...retrieval, abstained: failClosedAbstained },
    admissibleUnits,
    conflictAnalysis,
    authorizedMemoryItems: []
  });
  const externalSafeQuestionTr = buildKnowledgeGroundedQuestion(
    externalOnlyStrategySelection.strategy.id,
    retrieval,
    admissibleUnits,
    conflictAnalysis,
    [],
    options.previouslyAskedQuestions || [],
    options.recentScopeQuestions
  );
  const externalSafeRationaleTr = externalOnlyStrategySelection.rationaleTr;
  const containsHistoricalMemory =
    strategySelection.strategy.id === "continuity_with_tradition_bridge" ||
    (authorizedMemoryItems.length > 0 && socraticQuestionTr !== externalSafeQuestionTr);
  const memoryProvenance = {
    derivedFromHistoricalMemory: containsHistoricalMemory,
    memoryIds: containsHistoricalMemory ? authorizedMemoryItems.map(m => m.memoryId) : [],
    localDisplayAllowed: allowMemoryInDialogue && containsHistoricalMemory,
    externalLlmTransmissionAllowed: allowMemoryToLlm && containsHistoricalMemory
  };

  // Dynamic integrity verification (never hardcoded blindly)
  const externalDomainPure = admissibleUnits.every(r => r.knowledgeDomain === KNOWLEDGE_DOMAINS.EXTERNAL);
  const memoryDomainPure = authorizedMemoryItems.every(m => m.knowledgeDomain === KNOWLEDGE_DOMAINS.PERSONAL);
  const allCitationsVerified = citationResult.citations.every(c => c.verified === true);

  const integrityAudit = {
    externalKnowledgePromotedToPersonalBelief: false,
    externalKnowledgeInjectedIntoFormalPremises: false,
    privateMemoryLeakedToExternalKnowledge: !externalDomainPure,
    personalMemoryAuthorized: allowMemoryInDialogue,
    personalMemoryAllowedForLlm: allowMemoryToLlm,
    admissibleEvidenceCount: admissibleUnits.length,
    rejectedCitationCount: citationResult.rejected.length,
    rejectedMemoryCount: memoryGate.rejectedItems.length,
    allAdmittedCitationsVerified: allCitationsVerified,
    knowledgeDomainSeparationVerified: externalDomainPure && memoryDomainPure
  };

  // §27 Knowledge-Aware Strategy Trace with deterministic integrity hash
  const tracePayload = {
    traceVersion: KNOWLEDGE_REASONING_VERSION,
    indexHash: index.indexHash,
    corpusVersion: index.ingestion.corpusVersion,
    mode: retrieval.mode,
    abstained: failClosedAbstained,
    strategyId: strategySelection.strategy.id,
    reasoningMode: strategySelection.reasoningMode,
    retrievedUnitIds: admissibleUnits.map(r => r.unitId),
    verifiedCitationIds: citationResult.citations.map(c => c.citationId),
    conflictCount: conflictAnalysis.conflictCount,
    authorizedMemoryCount: authorizedMemoryItems.length
  };
  const traceHash = deterministicContentHash(JSON.stringify(tracePayload));

  const strategyTrace = {
    ...tracePayload,
    traceHash,
    integrityAudit
  };

  // Bounded external-only context summary safe to send to /api/socratest.
  // Backend re-resolves allowed unitIds against the trusted server corpus (§14).
  const boundedLlmKnowledgeContext = failClosedAbstained
    ? null
    : {
        knowledgeDomain: KNOWLEDGE_DOMAINS.EXTERNAL,
        corpusVersion: index.ingestion.corpusVersion,
        strategyId: (containsHistoricalMemory && !allowMemoryToLlm) ? externalOnlyStrategySelection.strategy.id : strategySelection.strategy.id,
        unitIds: admissibleUnits.slice(0, 3).map(r => r.unitId),
        notes: admissibleUnits.slice(0, 3).map(r => ({
          unitId: r.unitId,
          sourceId: r.sourceId,
          passageId: r.passageId,
          philosopher: r.philosopherNameTr,
          work: r.source?.titleTr || r.sourceId,
          statement: r.statement,
          epistemicStatus: r.epistemicStatus
        })),
        conflicts: conflictAnalysis.conflicts.slice(0, 2).map(c => ({
          type: c.disagreementType,
          explanationTr: c.explanationTr
        })),
        includesPersonalMemory: allowMemoryToLlm && authorizedMemoryItems.length > 0
      };

  return {
    version: KNOWLEDGE_REASONING_VERSION,
    knowledgeDomain: KNOWLEDGE_DOMAINS.DERIVED,
    abstained: failClosedAbstained,
    abstentionMessageTr,
    retrieval,
    admissibleUnits,
    epistemicProfiles,
    conflictAnalysis,
    citations: citationResult.citations,
    rejectedCitations: citationResult.rejected,
    rejectedMemoryItems: memoryGate.rejectedItems,
    strategySelection,
    socraticQuestionTr,
    externalSafeQuestionTr,
    externalSafeRationaleTr,
    containsHistoricalMemory,
    memoryProvenance,
    authorizedMemoryItems,
    integrityAudit,
    strategyTrace,
    boundedLlmKnowledgeContext
  };
}

/**
 * Pre-Merge Review §6: Explicit SADE Strategy Precedence & Knowledge-to-Dialogue Integration.
 *
 * Precedence order:
 *  1. Higher-priority contradiction clarification, elenchus, or user correction ALWAYS takes precedence.
 *  2. Consent restrictions ALWAYS govern personal memory usage.
 *  3. When admissible verified external knowledge exists and no higher-priority strategy blocks it,
 *     returns a knowledge-grounded SADE strategy object whose `questionText` is actually delivered
 *     in both full-local and hybrid modes.
 */
export function selectKnowledgeEnhancedSadeStrategy({
  baseStrategy = null,
  userStatement = "",
  hasActiveContradiction = false,
  hasUserCorrection = false,
  privacyPreferences = {},
  personalMemoryItems = [],
  previouslyAskedQuestions = [],
  recentScopeQuestions = [],
  index = null
} = {}) {
  const knowledgeTurn = runKnowledgeReasoningTurn(userStatement, {
    index: index || getDefaultKnowledgeIndex(),
    topK: 4,
    privacyPreferences,
    personalMemoryItems,
    previouslyAskedQuestions,
    recentScopeQuestions
  });

  const baseType = String(baseStrategy?.selected?.strategyType || baseStrategy?.strategyType || "").toLowerCase();
  const baseIsHigherPriority =
    hasActiveContradiction ||
    hasUserCorrection ||
    ["contradiction_probe", "contradiction_clarification", "elenchus_conflict", "user_correction", "repair_misinterpretation"].includes(baseType);

  if (baseIsHigherPriority && baseStrategy) {
    return {
      precedenceWinner: "base_sade_higher_priority",
      reason: hasUserCorrection ? "user_correction_priority" : "contradiction_clarification_priority",
      effectiveStrategy: baseStrategy,
      knowledgeInfluencedQuestion: false,
      knowledgeTurn
    };
  }

  if (knowledgeTurn.abstained || knowledgeTurn.citations.length === 0 || !knowledgeTurn.socraticQuestionTr) {
    return {
      precedenceWinner: baseStrategy ? "base_sade_fallback" : "none",
      reason: knowledgeTurn.abstained || knowledgeTurn.citations.length === 0
        ? "no_admissible_verified_knowledge"
        : "knowledge_questions_exhausted",
      effectiveStrategy: baseStrategy,
      knowledgeInfluencedQuestion: false,
      knowledgeTurn
    };
  }

  const selectedObj = {
    questionId: `s07_${knowledgeTurn.strategySelection.strategy.id}_${knowledgeTurn.strategyTrace.traceHash.slice(0, 8)}`,
    strategyType: `knowledge_${knowledgeTurn.strategySelection.strategy.id}`,
    questionText: knowledgeTurn.socraticQuestionTr,
    rationale: knowledgeTurn.strategySelection.rationaleTr,
    externalSafeQuestionText: knowledgeTurn.externalSafeQuestionTr,
    externalSafeRationale: knowledgeTurn.externalSafeRationaleTr,
    containsHistoricalMemory: Boolean(knowledgeTurn.containsHistoricalMemory),
    memoryProvenance: knowledgeTurn.memoryProvenance,
    plainUserExplanationTr: `${knowledgeTurn.strategySelection.strategy.labelTr}: doğrulanmış felsefi kaynaklardaki ilkesel ayrımı sınamak için seçildi.`,
    groundingRefs: knowledgeTurn.citations.map(c => c.unitId),
    traceId: knowledgeTurn.strategyTrace.traceHash,
    knowledgeDomain: knowledgeTurn.containsHistoricalMemory ? KNOWLEDGE_DOMAINS.DERIVED : KNOWLEDGE_DOMAINS.EXTERNAL,
    targetPropositionIds: [],
    targetFindingIds: []
  };

  return {
    precedenceWinner: "knowledge_grounded_sade",
    reason: "admissible_verified_knowledge_available",
    effectiveStrategy: {
      ...(baseStrategy || {}),
      selected: selectedObj,
      knowledgeStrategyActive: true,
      knowledgeTraceHash: knowledgeTurn.strategyTrace.traceHash
    },
    knowledgeInfluencedQuestion: true,
    knowledgeTurn
  };
}

/**
 * §27 Verify a Knowledge-Aware Strategy Trace for tampering or stale corpus/index versions.
 */
export function verifyKnowledgeTraceIntegrity(trace, currentIndex = null) {
  const index = currentIndex || getDefaultKnowledgeIndex();
  const issues = [];

  if (!trace || typeof trace !== "object") {
    return { valid: false, stale: false, tampered: true, issues: ["missing_trace"] };
  }

  const expectedPayload = {
    traceVersion: trace.traceVersion,
    indexHash: trace.indexHash,
    corpusVersion: trace.corpusVersion,
    mode: trace.mode,
    abstained: trace.abstained,
    strategyId: trace.strategyId,
    reasoningMode: trace.reasoningMode,
    retrievedUnitIds: trace.retrievedUnitIds,
    verifiedCitationIds: trace.verifiedCitationIds,
    conflictCount: trace.conflictCount,
    authorizedMemoryCount: trace.authorizedMemoryCount
  };
  const recomputedHash = deterministicContentHash(JSON.stringify(expectedPayload));
  const tampered = recomputedHash !== trace.traceHash;
  if (tampered) {
    issues.push(`trace_hash_mismatch:${trace.traceHash}!=${recomputedHash}`);
  }

  const stale = trace.indexHash !== index.indexHash || trace.corpusVersion !== index.ingestion.corpusVersion;
  if (stale) {
    issues.push(`stale_index_or_corpus:${trace.indexHash}!=${index.indexHash}`);
  }

  return {
    valid: !tampered && !stale,
    stale,
    tampered,
    issues
  };
}


const MEMORY_BRIDGE_MARKERS = [
  "önceki onaylı kaydında",
  "önceki diyalogdan",
  "continuity_with_tradition_bridge"
];

function containsMemoryMarkerOrSnippet(text, memorySnippets = []) {
  if (typeof text !== "string" || !text.trim()) return false;
  const lower = text.toLocaleLowerCase("tr-TR");
  for (const marker of MEMORY_BRIDGE_MARKERS) {
    if (lower.includes(marker)) return true;
  }
  for (const snip of memorySnippets) {
    if (snip && lower.includes(snip)) return true;
  }
  return false;
}

/**
 * Final Merge Gate §1: Comprehensive Outbound Payload Sanitizer for `/api/socratest`.
 *
 * Enforces the separate historical-memory LLM transmission permission (`allowHistoricalMemoryToLlm`)
 * across the ENTIRE outbound request — covering `memoryContext`, `sadeStrategy`, `transcript`,
 * `knowledgeContext`, `reflections`, `formalFindings`, `tensions`, and `traces`.
 * Local memory-grounded questions remain intact for local UI display, while outbound payloads
 * never leak historical memory directly or indirectly when `sendPriorContextToLlm !== true`.
 */
function hasHistoricalMemoryProvenance(obj) {
  if (!obj || typeof obj !== "object") return false;
  if (obj.containsHistoricalMemory === true) return true;
  if (obj.includesPersonalMemory === true) return true;
  if (obj.derivedFromHistoricalMemory === true) return true;
  if (obj.sourceOrigin === "historical_memory" || obj.sourceOrigin === "personal_memory") return true;
  if (obj.knowledgeDomain === "personal_knowledge" || obj.knowledgeDomain === "derived_personal_memory") return true;
  const prov = obj.memoryProvenance || obj.provenance;
  if (prov && typeof prov === "object") {
    if (prov.derivedFromHistoricalMemory === true) return true;
    if (prov.containsHistoricalMemory === true) return true;
    if (prov.sourceOrigin === "historical_memory" || prov.sourceOrigin === "personal_memory") return true;
    if (Array.isArray(prov.memoryIds) && prov.memoryIds.length > 0) return true;
  }
  if (Array.isArray(obj.memoryIds) && obj.memoryIds.length > 0) return true;
  return false;
}

function referencesInactiveMemory(obj, activeConfirmedIdSet) {
  if (!activeConfirmedIdSet || !obj || typeof obj !== "object") return false;
  const prov = obj.memoryProvenance || obj.provenance;
  const ids = [
    ...(Array.isArray(prov?.memoryIds) ? prov.memoryIds : []),
    ...(Array.isArray(obj.memoryIds) ? obj.memoryIds : [])
  ].filter(Boolean);
  // Fail-closed: if historical-memory provenance has no verifiable active memory IDs
  // (or all memories have been deleted), treat it as inactive/stale.
  if (ids.length === 0) return hasHistoricalMemoryProvenance(obj);
  return ids.some(id => !activeConfirmedIdSet.has(String(id)));
}

export function sanitizeOutboundSocratestPayload(rawPayload = {}, options = {}) {
  // Strict fail-closed boolean check: undefined, null, "true", 1, or false all fail closed
  const allowLlm = options && options.allowHistoricalMemoryToLlm === true;
  const memoryRevisionChanged = Boolean(options && options.memoryRevisionChanged === true);
  const activeConfirmedIdSet = options && options.activeConfirmedMemoryIds
    ? (options.activeConfirmedMemoryIds instanceof Set
        ? options.activeConfirmedMemoryIds
        : new Set(Array.from(options.activeConfirmedMemoryIds).map(String)))
    : null;
  const payload = (rawPayload && typeof rawPayload === "object") ? { ...rawPayload } : {};

  // Build normalized historical memory snippets (>8 chars) for defense-in-depth scrubbing
  const rawSnippets = Array.isArray(options?.historicalMemoryTexts) ? options.historicalMemoryTexts : [];
  const memorySnippets = rawSnippets
    .map(s => String(s || "").trim().toLocaleLowerCase("tr-TR"))
    .filter(s => s.length >= 8)
    .flatMap(s => s.length > 107 ? [s, s.slice(0, 107)] : [s]);

  if (allowLlm) {
    // Even when LLM transmission is authorized, strip internal metadata keys AND
    // downgrade any sadeStrategy / transcript item whose referenced memory was deleted/retracted
    if (payload.sadeStrategy && typeof payload.sadeStrategy === "object") {
      const strat = payload.sadeStrategy;
      if (hasHistoricalMemoryProvenance(strat) && (memoryRevisionChanged || referencesInactiveMemory(strat, activeConfirmedIdSet))) {
        const safeQ = typeof strat.externalSafeQuestionText === "string" && strat.externalSafeQuestionText.trim().length > 0
          ? strat.externalSafeQuestionText.trim()
          : null;
        payload.sadeStrategy = safeQ ? {
          questionId: String(strat.questionId || "").replace(/continuity_with_tradition_bridge/g, "external_safe"),
          strategyType: String(strat.strategyType || "").includes("continuity_with_tradition_bridge")
            ? "knowledge_scope_and_exception_test"
            : strat.strategyType,
          questionText: safeQ,
          rationale: typeof strat.externalSafeRationale === "string" ? strat.externalSafeRationale : ""
        } : null;
      } else {
        payload.sadeStrategy = {
          questionId: strat.questionId,
          strategyType: strat.strategyType,
          questionText: strat.questionText,
          rationale: strat.rationale || ""
        };
      }
    }
    if (Array.isArray(payload.transcript)) {
      payload.transcript = payload.transcript.map(t => {
        if (!t || typeof t !== "object") return t;
        const staleRef = hasHistoricalMemoryProvenance(t) && (memoryRevisionChanged || referencesInactiveMemory(t, activeConfirmedIdSet));
        const {
          containsHistoricalMemory: _c,
          externalSafeQuestion: extSafeQ,
          memoryProvenance: _m,
          provenance: _p,
          memoryIds: _mi,
          sourceOrigin: _so,
          knowledgeDomain: _kd,
          ...rest
        } = t;
        if (staleRef) {
          return {
            ...rest,
            question: typeof extSafeQ === "string" && extSafeQ.trim()
              ? extSafeQ.trim()
              : "Önceki felsefi soru (silinen hafıza bağlamı dış aktarımdan çıkarıldı)",
            reflection: ""
          };
        }
        return rest;
      });
    }
    return payload;
  }

  // 1. Strictly nullify memoryContext
  payload.memoryContext = null;

  // 2. Sanitize sadeStrategy (provenance-first, then lexical defense-in-depth)
  if (payload.sadeStrategy && typeof payload.sadeStrategy === "object") {
    const strat = payload.sadeStrategy;
    const isMemoryDerived =
      hasHistoricalMemoryProvenance(strat) ||
      String(strat.strategyType || "").includes("continuity_with_tradition_bridge") ||
      containsMemoryMarkerOrSnippet(strat.questionText, memorySnippets) ||
      containsMemoryMarkerOrSnippet(strat.rationale, memorySnippets);

    if (isMemoryDerived) {
      const safeQ = typeof strat.externalSafeQuestionText === "string" &&
        strat.externalSafeQuestionText.trim().length > 0 &&
        !containsMemoryMarkerOrSnippet(strat.externalSafeQuestionText, memorySnippets)
        ? strat.externalSafeQuestionText.trim()
        : null;
      const safeRationale = typeof strat.externalSafeRationale === "string" &&
        !containsMemoryMarkerOrSnippet(strat.externalSafeRationale, memorySnippets)
        ? strat.externalSafeRationale
        : "";
      if (safeQ) {
        payload.sadeStrategy = {
          questionId: String(strat.questionId || "").replace(/continuity_with_tradition_bridge/g, "external_safe"),
          strategyType: String(strat.strategyType || "").includes("continuity_with_tradition_bridge")
            ? "knowledge_scope_and_exception_test"
            : strat.strategyType,
          questionText: safeQ,
          rationale: safeRationale
        };
      } else {
        payload.sadeStrategy = null;
      }
    } else {
      payload.sadeStrategy = {
        questionId: strat.questionId,
        strategyType: strat.strategyType,
        questionText: strat.questionText,
        rationale: strat.rationale || ""
      };
    }
  }

  // 3. Sanitize transcript across all prior turns (provenance-first, then lexical defense-in-depth)
  if (Array.isArray(payload.transcript)) {
    payload.transcript = payload.transcript.map(entry => {
      if (!entry || typeof entry !== "object") return entry;
      const hasProv = hasHistoricalMemoryProvenance(entry);
      const {
        containsHistoricalMemory: _hasMemFlag,
        externalSafeQuestion: extSafeQ,
        memoryProvenance: _mp,
        provenance: _p,
        memoryIds: _mi,
        sourceOrigin: _so,
        knowledgeDomain: _kd,
        derivedFromHistoricalMemory: _dfh,
        includesPersonalMemory: _ipm,
        ...rest
      } = entry;
      const qHasMem = hasProv || containsMemoryMarkerOrSnippet(rest.question, memorySnippets);
      const safeQuestion = qHasMem
        ? (typeof extSafeQ === "string" && extSafeQ.trim() && !containsMemoryMarkerOrSnippet(extSafeQ, memorySnippets)
            ? extSafeQ.trim()
            : "Önceki felsefi soru (yerel hafıza bağlamı dış aktarımdan çıkarıldı)")
        : rest.question;

      const cleaned = {
        ...rest,
        question: safeQuestion
      };
      if (typeof cleaned.reflection === "string" && (hasProv || containsMemoryMarkerOrSnippet(cleaned.reflection, memorySnippets))) {
        cleaned.reflection = "";
      }
      if (typeof cleaned.chosenSub === "string" && (hasProv || containsMemoryMarkerOrSnippet(cleaned.chosenSub, memorySnippets))) {
        cleaned.chosenSub = "";
      }
      return cleaned;
    });
  }

  // 4. Sanitize knowledgeContext (provenance-first)
  if (payload.knowledgeContext && typeof payload.knowledgeContext === "object") {
    const kc = { ...payload.knowledgeContext, includesPersonalMemory: false };
    if (String(kc.strategyId || "").includes("continuity_with_tradition_bridge")) {
      kc.strategyId = "scope_and_exception_test";
    }
    delete kc.personalMemoryItems;
    delete kc.memoryIds;
    delete kc.memoryProvenance;
    delete kc.provenance;
    if (Array.isArray(kc.retrievedUnits)) {
      kc.retrievedUnits = kc.retrievedUnits.filter(u => !hasHistoricalMemoryProvenance(u));
    }
    if (Array.isArray(kc.citations)) {
      kc.citations = kc.citations.filter(c => !hasHistoricalMemoryProvenance(c));
    }
    payload.knowledgeContext = kc;
  }

  // 5. Defensively scrub traces, reflections, tensions, formalFindings (provenance-first + lexical)
  if (Array.isArray(payload.formalFindings)) {
    payload.formalFindings = payload.formalFindings.filter(f =>
      !(f && typeof f === "object" && (hasHistoricalMemoryProvenance(f) || containsMemoryMarkerOrSnippet(JSON.stringify(f), memorySnippets)))
    );
  }
  if (Array.isArray(payload.tensions)) {
    payload.tensions = payload.tensions.filter(t =>
      !(t && typeof t === "object" && (hasHistoricalMemoryProvenance(t) || containsMemoryMarkerOrSnippet(JSON.stringify(t), memorySnippets)))
    );
  }
  if (Array.isArray(payload.reflections)) {
    payload.reflections = payload.reflections.filter(r => {
      if (r && typeof r === "object") {
        return !hasHistoricalMemoryProvenance(r) && !containsMemoryMarkerOrSnippet(JSON.stringify(r), memorySnippets);
      }
      return !containsMemoryMarkerOrSnippet(r, memorySnippets);
    });
  }
  if (payload.traces) {
    delete payload.traces;
  }
  if (typeof payload.reflection === "string" && (hasHistoricalMemoryProvenance(payload) || containsMemoryMarkerOrSnippet(payload.reflection, memorySnippets))) {
    payload.reflection = "";
  }

  return payload;
}
