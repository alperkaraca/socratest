/**
 * Socratest Sprint 07 (v7.0.0) — Knowledge-to-Reasoning, Knowledge-Grounded Socratic Strategies,
 * Combined Memory + Knowledge Reasoning & Knowledge-Aware Strategy Trace (§24–§28)
 *
 * Strictly enforces:
 *  - §4 Knowledge Integrity Gate: external_knowledge NEVER becomes personal_knowledge or confirmed formal premises.
 *  - §24 5 Knowledge-to-Reasoning modes.
 *  - §25 9 Knowledge-Grounded Socratic strategies.
 *  - §26 Combined Personal Memory + External Knowledge (respecting usePriorMemoryInDialogues & sendPriorContextToLlm).
 *  - §27 Knowledge-Aware Strategy Trace with deterministic hash & stale-version / tampering detection.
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
    goalTr: "Kullanıcının düşüncesini birincil felsefi geleneklerdeki karşıt bir bakışla yan yana koymak."
  }),
  counter_argument_from_tradition: Object.freeze({
    id: "counter_argument_from_tradition",
    labelTr: "Gelenekten Karşı Argüman",
    reasoningMode: "counter_perspective_introduction",
    goalTr: "İlgili bir filozofun bilinen itirazını doktrin dayatmadan sınama sorusu olarak sunmak."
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
    goalTr: "Yalnızca izinli kişisel hafıza ile dış felsefi bilgiyi sınırları koruyarak birlikte incelemek."
  }),
  pluralist_open_question: Object.freeze({
    id: "pluralist_open_question",
    labelTr: "Çoğulcu Açık Soru",
    reasoningMode: "epistemic_calibration",
    goalTr: "Birden fazla geçerli felsefi yaklaşımın varlığını koruyarak kararı kullanıcıya bırakmak."
  })
});

/**
 * Select the most fitting Knowledge-Grounded Socratic Strategy based on retrieval, conflicts,
 * concept ambiguity, and optional authorized personal memory.
 */
export function selectKnowledgeSocraticStrategy({ retrieval, conflictAnalysis, authorizedMemoryItems = [] }) {
  if (!retrieval || retrieval.abstained || retrieval.results.length === 0) {
    return {
      strategy: KNOWLEDGE_SOCRATIC_STRATEGIES.epistemic_humility_anchor,
      reasoningMode: "epistemic_calibration",
      rationaleTr: "Doğrudan kaynak destekli eşleşme bulunmadığı için epistemik alçakgönüllülük ve çekimserlik korundu."
    };
  }

  if (authorizedMemoryItems.length > 0) {
    return {
      strategy: KNOWLEDGE_SOCRATIC_STRATEGIES.continuity_with_tradition_bridge,
      reasoningMode: "memory_plus_knowledge_synthesis",
      rationaleTr: "İzinli kişisel diyalog geçmişi ile kaynak destekli felsefi konumlar ayrı alanlarda tutularak köprü kuruldu."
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
      rationaleTr: "Geri getirilen kaynaklar arasında gerçek bir felsefi gerilim bulunduğu için karşılaştırmalı perspektif seçildi."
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
    strategy: KNOWLEDGE_SOCRATIC_STRATEGIES.pluralist_open_question,
    reasoningMode: "epistemic_calibration",
    rationaleTr: "Kullanıcının düşünsel özerkliğini korumak amacıyla çoğulcu açık soru stratejisi seçildi."
  };
}

/**
 * Generate a non-preachy, source-grounded Turkish Socratic reflection question and brief note.
 */
function buildKnowledgeGroundedQuestion(strategyId, retrieval, conflictAnalysis, authorizedMemoryItems = []) {
  const top = retrieval?.results?.[0];
  const second = retrieval?.results?.[1];

  if (!top) {
    return "Bu kavramı kendi yaşam deneyimin açısından nasıl tanımlarsın ve bu tanımın sınırları nerede başlar?";
  }

  if (strategyId === "concept_disambiguation_probe" && retrieval.profile?.disambiguationNotes?.[0]) {
    const dis = retrieval.profile.disambiguationNotes[0];
    return `${dis.labelTr} kavramından söz ederken ${dis.noteTr} Sen bu tartışmada ağırlığı hangi anlama veriyorsun?`;
  }

  if (strategyId === "primary_tradition_contrast" && conflictAnalysis?.conflicts?.[0]) {
    const c = conflictAnalysis.conflicts[0];
    return `Bu noktada ${c.positionA.philosopherNameTr} (${c.positionA.school}) ile ${c.positionB.philosopherNameTr} (${c.positionB.school}) farklı öncelikler öneriyor. Senin gözünde hangisinin gerekçesi daha ağır basıyor, yoksa ikisi arasında başka bir ölçü mü gerekir?`;
  }

  if (strategyId === "continuity_with_tradition_bridge" && authorizedMemoryItems.length > 0) {
    const mem = authorizedMemoryItems[0];
    return `Daha önceki izinli kayıtlarında “${mem.summaryTr || mem.text || mem.concept || "bu tema"}” çizgisini öne çıkarmıştın; ${top.philosopherNameTr}'in (${top.source?.titleTr || "ilgili eser"}) yaklaşımıyla yan yana koyduğunda kendi duruşunu bugün nasıl değerlendiriyorsun?`;
  }

  if (strategyId === "historical_frame_shift") {
    return `${top.philosopherNameTr}, ${top.source?.titleTr || "eserinde"} (${top.historicalContext}) bu konuyu belirli bir tarihsel sorun bağlamında tartışır. Bu yaklaşımın bugün hâlâ geçerli kalan ve artık yeniden düşünülmesi gereken yanları sence nelerdir?`;
  }

  if (second && second.philosopherId !== top.philosopherId) {
    return `${top.philosopherNameTr} ve ${second.philosopherNameTr} bu soruna farklı açılardan yaklaşıyor. Senin kendi gerekçen bu iki çerçeveden hangisine daha yakın, yoksa bambaşka bir ilke mi önerirsin?`;
  }

  return `${top.philosopherNameTr}'in ${top.source?.titleTr || "eserindeki"} bu yaklaşımını kendi ilkenle karşılaştırdığında, seni en çok düşündüren nokta ya da olası istisna ne olurdu?`;
}

/**
 * §24–§27 End-to-end Knowledge-to-Reasoning turn orchestrator.
 *
 * Strictly enforces:
 *  - External knowledge is tagged `external_knowledge` and NEVER promoted to `personal_knowledge` or `formalPremises`.
 *  - Personal memory is included ONLY if `privacyPreferences.usePriorMemoryInDialogues === true`.
 *  - LLM context export is gated by `privacyPreferences.sendPriorContextToLlm === true` for personal items.
 */
export function runKnowledgeReasoningTurn(userStatement, options = {}) {
  const index = options.index || getDefaultKnowledgeIndex();
  const privacy = options.privacyPreferences || {};
  const allowMemoryInDialogue = privacy.usePriorMemoryInDialogues === true;
  const allowMemoryToLlm = allowMemoryInDialogue && privacy.sendPriorContextToLlm === true;

  // Strictly filter personal memory by explicit consent (§4, §26)
  const rawMemory = Array.isArray(options.personalMemoryItems) ? options.personalMemoryItems : [];
  const authorizedMemoryItems = allowMemoryInDialogue
    ? rawMemory.map(m => ({ ...m, knowledgeDomain: KNOWLEDGE_DOMAINS.PERSONAL }))
    : [];

  const retrieval = retrievePhilosophicalKnowledge(userStatement, {
    index,
    topK: options.topK || 4,
    mode: options.mode || "hybrid",
    focusConcepts: options.focusConcepts,
    focusPhilosophers: options.focusPhilosophers,
    abstentionThreshold: options.abstentionThreshold
  });

  const epistemicProfiles = retrieval.results.map(u => assessEpistemicProfile(u));
  const conflictAnalysis = analyzeSourceConflicts(retrieval.results);
  const citationResult = buildVerifiedCitations(retrieval.results);

  const strategySelection = selectKnowledgeSocraticStrategy({
    retrieval,
    conflictAnalysis,
    authorizedMemoryItems
  });

  const socraticQuestionTr = buildKnowledgeGroundedQuestion(
    strategySelection.strategy.id,
    retrieval,
    conflictAnalysis,
    authorizedMemoryItems
  );

  // §4 Integrity Guarantee: external knowledge NEVER enters confirmed personal premises
  const integrityAudit = {
    externalKnowledgePromotedToPersonalBelief: false,
    externalKnowledgeInjectedIntoFormalPremises: false,
    privateMemoryLeakedToExternalKnowledge: false,
    personalMemoryAuthorized: allowMemoryInDialogue,
    personalMemoryAllowedForLlm: allowMemoryToLlm,
    knowledgeDomainSeparationVerified: retrieval.results.every(r => r.knowledgeDomain === KNOWLEDGE_DOMAINS.EXTERNAL)
  };

  // §27 Knowledge-Aware Strategy Trace with deterministic integrity hash
  const tracePayload = {
    traceVersion: KNOWLEDGE_REASONING_VERSION,
    indexHash: index.indexHash,
    corpusVersion: index.ingestion.corpusVersion,
    mode: retrieval.mode,
    abstained: retrieval.abstained,
    strategyId: strategySelection.strategy.id,
    reasoningMode: strategySelection.reasoningMode,
    retrievedUnitIds: retrieval.results.map(r => r.unitId),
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

  // Bounded external-only context summary safe to send to Gemini (never includes unauthorized personal memory)
  const boundedLlmKnowledgeContext = retrieval.abstained
    ? null
    : {
        knowledgeDomain: KNOWLEDGE_DOMAINS.EXTERNAL,
        corpusVersion: index.ingestion.corpusVersion,
        strategyId: strategySelection.strategy.id,
        notes: retrieval.results.slice(0, 3).map(r => ({
          unitId: r.unitId,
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
    abstained: retrieval.abstained,
    abstentionMessageTr: retrieval.abstentionMessageTr,
    retrieval,
    epistemicProfiles,
    conflictAnalysis,
    citations: citationResult.citations,
    rejectedCitations: citationResult.rejected,
    strategySelection,
    socraticQuestionTr,
    authorizedMemoryItems,
    integrityAudit,
    strategyTrace,
    boundedLlmKnowledgeContext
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
