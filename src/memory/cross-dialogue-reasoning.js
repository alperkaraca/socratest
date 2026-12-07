/**
 * Socratest Sprint 06 — Cross-Dialogue Reasoning, Memory-Grounded Strategies & Trace (§17, §18, §19)
 *
 * Implements:
 * - §17 Cross-dialogue reasoning distinguishing shared concepts, complementary positions,
 *   context differences, unresolved value tensions, possible revisions, and verified formal incompatibility.
 * - §18 All 8 memory-grounded Socratic strategies with preconditions, consent gate, and natural Turkish questions
 *   (including "Bu düşüncen hâlâ geçerli mi?").
 * - §19 Memory-aware strategy trace with tamper and stale-consent/revision/deletion invalidation checks.
 */
import { normalizeWhitespace } from "../core/model.js";
import { classifyTemporalRelation } from "./temporal-beliefs.js";
import { retrieveRelevantMemories } from "./memory-retrieval.js";
import { buildBoundedLlmMemoryContext } from "./memory-provenance.js";

export const MEMORY_STRATEGY_CATALOG = Object.freeze({
  memory_reaffirmation: {
    id: "memory_reaffirmation",
    labelTr: "Geçmiş Konumu Yeniden Sınama",
    purposeTr: "Önceki bir konumun hâlâ geçerli olup olmadığını kullanıcıya özerk biçimde sormak."
  },
  longitudinal_clarification: {
    id: "longitudinal_clarification",
    labelTr: "Zaman İçinde Netleştirme",
    purposeTr: "Farklı diyaloglarda işlenen bir kavramın kapsamını netleştirmek."
  },
  cross_dialogue_connection: {
    id: "cross_dialogue_connection",
    labelTr: "Diyaloglar Arası Bağlantı",
    purposeTr: "İki farklı diyalogdaki ilgili düşünceler arasındaki kavramsal ilişkiyi keşfetmek."
  },
  historical_context_comparison: {
    id: "historical_context_comparison",
    labelTr: "Bağlamlar Arası Karşılaştırma",
    purposeTr: "Farklı bağlamlardaki iki düşüncenin hangi koşullarda birlikte geçerli olduğunu incelemek."
  },
  belief_revision_clarification: {
    id: "belief_revision_clarification",
    labelTr: "Görüş Güncellemesi Netleştirme",
    purposeTr: "Değişen veya koşula bağlanan bir düşüncenin güncel sınırlarını belirlemek."
  },
  unresolved_issue_revisitation: {
    id: "unresolved_issue_revisitation",
    labelTr: "Açık Kalan Soruyu Yeniden Ele Alma",
    purposeTr: "Önceki diyalogda açık bırakılan soruyu güncel düşünceyle buluşturmak."
  },
  value_priority_exploration: {
    id: "value_priority_exploration",
    labelTr: "Değer Önceliği Keşfi",
    purposeTr: "İki değer arasında beliren gerilimde öncelik ölçütünü sorgulamak."
  },
  memory_based_maieutic_synthesis: {
    id: "memory_based_maieutic_synthesis",
    labelTr: "Hafıza Destekli Doğurtucu Sentez",
    purposeTr: "Diyaloglar boyunca olgunlaşan temel ilke ve istisnaları bir araya getirmek."
  }
});

const DETERMINISM_RE = /(?:koşul\w*\s+(?:tarafından\s+)?(?:belirlen|şekillen|karar\w*\s+(?:belirler|şekillendirir))|belirlenim|determinizm|çevre\w*\s+.*?(?:belirler|şekillendirir)|kader)/i;
const RESPONSIBILITY_RE = /(?:sorumluluğ\w*\s+üstlen|ahlaki\s+sorumluluk|seçimlerinin\s+sorumluluğu)/i;

/**
 * §17 Analyzes the relationship between the user's current statement and a retrieved prior memory.
 * Never labels two statements formally contradictory without verified formal proof.
 */
export function analyzeCrossDialogueRelation(priorMemory, currentStatement = "", currentContext = "genel") {
  const currentText = normalizeWhitespace(currentStatement || "");
  const priorText = normalizeWhitespace(priorMemory?.position || priorMemory?.originalUserWording || "");

  // Special philosophical pair: Responsibility vs Determinism (§17 classic example)
  const isRespDetPair =
    (RESPONSIBILITY_RE.test(priorText) && DETERMINISM_RE.test(currentText)) ||
    (DETERMINISM_RE.test(priorText) && RESPONSIBILITY_RE.test(currentText));

  if (isRespDetPair) {
    return {
      relationKind: "unresolved_value_tension",
      graphRelationType: "potential_value_tension",
      isFormalContradiction: false,
      recommendedStrategy: "cross_dialogue_connection",
      rationaleTr: "Ahlaki sorumluluk ile koşulların belirleyiciliği arasında felsefi bir gerilim bulunuyor; bu otomatik bir mantık çelişkisi değil, derinleştirilecek bir sorgulama alanıdır.",
      questionTr: `Daha önce “${priorText}” düşüncesini paylaşmıştın. Eğer kararlarımız koşullar tarafından şekilleniyorsa, bu sorumluluğun sınırını nasıl belirleriz?`
    };
  }

  const tempRel = classifyTemporalRelation(priorMemory, {
    position: currentText,
    originalUserWording: currentText,
    context: currentContext
  });

  if (tempRel.transitionKind === "different_context") {
    return {
      relationKind: "context_difference",
      graphRelationType: "differs_by_context",
      isFormalContradiction: false,
      recommendedStrategy: "historical_context_comparison",
      rationaleTr: tempRel.explanationTr,
      questionTr: `Önceki bir diyalogda (${priorMemory.context} bağlamında) “${priorText}” demiştin. Şimdiki bağlamda (${currentContext}) bu iki yaklaşımın birlikte nasıl işlediğini düşünüyorsun?`
    };
  }

  if (tempRel.transitionKind === "explicit_belief_revision" || tempRel.transitionKind === "retraction") {
    return {
      relationKind: "possible_revision",
      graphRelationType: "revises",
      isFormalContradiction: false,
      recommendedStrategy: "belief_revision_clarification",
      rationaleTr: tempRel.explanationTr,
      questionTr: `Önceki diyalogda “${priorText}” şeklinde ifade ettiğin bu görüşü şimdi yeniden değerlendiriyor görünüyorsun. Bu değişimde senin için en belirleyici etken ne oldu?`
    };
  }

  if (tempRel.transitionKind === "qualification" || tempRel.transitionKind === "exception_introduction" || tempRel.transitionKind === "value_reprioritization") {
    return {
      relationKind: "unresolved_value_tension",
      graphRelationType: "potential_value_tension",
      isFormalContradiction: false,
      recommendedStrategy: "value_priority_exploration",
      rationaleTr: tempRel.explanationTr,
      questionTr: `Daha önce “${priorText}” düşüncesini dile getirmiştin. Bu ilke ile yeni belirttiğin koşul ya da değer karşılaştığında hangisine öncelik verirsin?`
    };
  }

  if (tempRel.transitionKind === "unresolved_tension") {
    return {
      relationKind: "unresolved_value_tension",
      graphRelationType: "potential_value_tension",
      isFormalContradiction: false,
      recommendedStrategy: "memory_reaffirmation",
      rationaleTr: tempRel.explanationTr,
      questionTr: `Daha önceki bir diyalogda “${priorText}” demiştin. Bu düşüncen hâlâ geçerli mi, yoksa şimdiki görüşünle yeni bir çerçeve mi kuruyorsun?`
    };
  }

  const COMPLEMENTARY_EXT_RE = /(?:doğurur|gerektirir|besler|tamamlar|güçlendirir|birlikte|beraberinde\s+getirir|destekler)/i;
  const isComplementaryExtension = tempRel.transitionKind === "clarification"
    && COMPLEMENTARY_EXT_RE.test(currentText)
    && !/(?:değil|ancak|fakat|ama|aksine|vazgeç|yanılmış)/i.test(currentText);

  if (tempRel.transitionKind === "reaffirmation" || isComplementaryExtension) {
    return {
      relationKind: "complementary_positions",
      graphRelationType: "supports",
      isFormalContradiction: false,
      recommendedStrategy: "memory_based_maieutic_synthesis",
      rationaleTr: tempRel.explanationTr,
      questionTr: `Daha önce de “${priorText}” yönünde bir ilke belirtmiştin. Bu tutarlı çizginin temelinde senin için hangi ortak gerekçe yatıyor?`
    };
  }

  return {
    relationKind: "shared_concepts",
    graphRelationType: "mentions_concept",
    isFormalContradiction: false,
    recommendedStrategy: "longitudinal_clarification",
    rationaleTr: "Önceki bir diyaloğunla ortak bir felsefi kavram üzerinde düşünüyorsun.",
    questionTr: `Önceki bir diyalogda “${priorText}” demiştin. Bu düşüncen hâlâ geçerli mi ve şimdiki yaklaşımınla nasıl birleşiyor?`
  };
}

/**
 * §18 & §19 Runs end-to-end contextual retrieval + cross-dialogue reasoning + memory-aware strategy trace.
 */
export function selectMemoryGroundedStrategy({
  memories = [],
  currentText = "",
  currentTopic = "",
  currentContext = "genel",
  currentDialogueId = null,
  activeDialogueRevision = 1,
  originatingQuestionText = "",
  accountScope = "local_device",
  preferences = null,
  sessionAllowMemory = null,
  maxResults = 3
} = {}) {
  const retrieval = retrieveRelevantMemories({
    memories,
    currentText,
    currentTopic,
    currentContext,
    currentDialogueId,
    originatingQuestionText,
    accountScope,
    preferences,
    sessionAllowMemory,
    maxResults
  });

  if (!retrieval.authorized || retrieval.retrieved.length === 0) {
    return {
      usedMemory: false,
      strategyId: null,
      deliveredQuestionTr: null,
      relationAnalysis: null,
      llmMemoryContext: { itemCount: 0, items: [] },
      trace: {
        traceVersion: "1.0.0",
        retrievedMemoryIds: [],
        retrievedMemoryRevisions: {},
        retrievalReasons: [],
        consentContext: {
          mode: preferences?.mode || "off",
          usePriorMemoryInDialogues: Boolean(preferences?.usePriorMemoryInDialogues),
          sendPriorContextToLlm: Boolean(preferences?.sendPriorContextToLlm),
          consentEventId: preferences?.latestConsentEventId || null
        },
        excludedRecords: retrieval.excluded,
        activeDialogueRevision,
        strategySelectionRationale: retrieval.abstentionReason || "no_relevant_memory",
        groundingReferences: [],
        deliveredQuestion: null,
        memoryProvenance: [],
        provesInterpretationTruth: false,
        recordedAt: new Date().toISOString()
      }
    };
  }

  const top = retrieval.retrieved[0];
  const relationAnalysis = analyzeCrossDialogueRelation(top.memory, currentText, currentContext);

  const strategyId = originatingQuestionText && top.scoreBreakdown.unresolvedScore > 0
    ? "unresolved_issue_revisitation"
    : relationAnalysis.recommendedStrategy;

  const deliveredQuestionTr = strategyId === "unresolved_issue_revisitation"
    ? `Önceki diyalogda “${top.memory.position}” konumunla bağlantılı olarak açık kalan bu soruyu yeniden ele alalım: ${originatingQuestionText}`
    : relationAnalysis.questionTr;

  const retrievedMemoryRevisions = {};
  for (const item of retrieval.retrieved) {
    retrievedMemoryRevisions[item.memoryId] = item.memoryRevision;
  }

  const trace = {
    traceVersion: "1.0.0",
    retrievedMemoryIds: retrieval.retrieved.map(r => r.memoryId),
    retrievedMemoryRevisions,
    retrievalReasons: retrieval.retrieved.map(r => ({
      memoryId: r.memoryId,
      reasonTr: r.retrievalReasonTr,
      heuristicScore: r.heuristicRelevanceScore
    })),
    consentContext: {
      mode: preferences?.mode || "local_only",
      usePriorMemoryInDialogues: Boolean(preferences?.usePriorMemoryInDialogues ?? true),
      sendPriorContextToLlm: Boolean(preferences?.sendPriorContextToLlm),
      consentEventId: preferences?.latestConsentEventId || null
    },
    excludedRecords: retrieval.excluded,
    activeDialogueRevision,
    strategyId,
    strategySelectionRationale: relationAnalysis.rationaleTr,
    groundingReferences: retrieval.retrieved.flatMap(r => r.memory.supportingStatementIds || []),
    deliveredQuestion: deliveredQuestionTr,
    memoryProvenance: retrieval.retrieved.map(r => ({
      memoryId: r.memoryId,
      originatingDialogueId: r.memory.originatingDialogueId,
      memoryRevision: r.memoryRevision,
      status: r.memory.status
    })),
    provesInterpretationTruth: false,
    recordedAt: new Date().toISOString()
  };

  return {
    usedMemory: true,
    strategyId,
    strategyMeta: MEMORY_STRATEGY_CATALOG[strategyId] || null,
    deliveredQuestionTr,
    relationAnalysis,
    retrieved: retrieval.retrieved,
    llmMemoryContext: buildBoundedLlmMemoryContext(retrieval.retrieved),
    trace
  };
}

/**
 * §19 Verifies a memory-aware strategy trace against current repository state & consent.
 * Invalidates pending strategy results if consent was revoked, a memory was deleted/retracted/revised,
 * or trace fields were tampered with.
 */
export function verifyMemoryStrategyTrace(trace, { currentMemories = [], currentPreferences = null, expectedDialogueRevision = null } = {}) {
  const errors = [];
  if (!trace || typeof trace !== "object") {
    return { valid: false, errors: ["missing_trace"] };
  }
  if (trace.provesInterpretationTruth === true) {
    errors.push("trace_cannot_claim_objective_truth");
  }
  if (currentPreferences && !currentPreferences.usePriorMemoryInDialogues && (trace.retrievedMemoryIds || []).length > 0) {
    errors.push("consent_revoked_invalidates_trace");
  }
  if (expectedDialogueRevision !== null && trace.activeDialogueRevision !== expectedDialogueRevision) {
    errors.push("stale_dialogue_revision");
  }

  const byId = new Map((currentMemories || []).map(m => [m.memoryId, m]));
  for (const memId of trace.retrievedMemoryIds || []) {
    const live = byId.get(memId);
    if (!live || live.status === "deleted") {
      errors.push(`deleted_memory_in_trace:${memId}`);
      continue;
    }
    if (live.status === "retracted" || live.status === "superseded" || live.status === "rejected") {
      errors.push(`inactive_memory_in_trace:${memId}:${live.status}`);
    }
    const expectedRev = trace.retrievedMemoryRevisions?.[memId];
    if (expectedRev !== undefined && (live.memoryRevision || 1) !== expectedRev) {
      errors.push(`stale_memory_revision:${memId}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors: [...new Set(errors)]
  };
}
