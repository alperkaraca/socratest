/**
 * Socratest Sprint 07 (v7.0.0) — Hybrid Contextual Knowledge Retrieval & Abstention Gate (§16–§18)
 *
 * Combines:
 *  1. Lexical BM25 over Turkish Unicode + stemmed tokens
 *  2. Ontology concept detection & safe synonym / broader / narrower / distinction expansion
 *  3. Typed Knowledge Graph neighborhood boosting (direct relations only; never transitive on related_to)
 *  4. Philosopher-aware and concept-disambiguation weighting
 *  5. Source & philosopher diversity reranking (preventing single-philosopher tunnel vision)
 *  6. Strict Abstention Gate (abstains cleanly for non-philosophical / out-of-corpus queries)
 *  7. Strict Domain Separation (returns ONLY `external_knowledge`; never touches private user memory)
 */

import {
  KNOWLEDGE_DOMAINS,
  tokenizeTurkish,
  stemTurkishToken
} from "./knowledge-model.js";
import { SOURCE_BY_ID, PHILOSOPHER_BY_ID } from "./source-registry.js";
import { getDefaultKnowledgeIndex } from "./knowledge-index.js";

export const RETRIEVAL_ENGINE_VERSION = "7.0.0";

const DEFAULT_ABSTENTION_THRESHOLD = 2.6;

/**
 * Build expanded query terms from raw query + detected ontology concepts (synonyms + safe neighbors).
 */
function buildQueryProfile(query, index, options = {}) {
  const rawTokens = tokenizeTurkish(query);
  const queryTermsSet = new Set();
  for (const t of rawTokens) {
    queryTermsSet.add(t);
    const st = stemTurkishToken(t);
    if (st && st.length >= 2) queryTermsSet.add(st);
  }

  const detectedConcepts = index.ontology.detectConceptsInText(query);
  const detectedPhilosophers = index.detectPhilosophersInText(query);

  // Explicit filter overrides if caller passes focus concepts/philosophers
  const conceptIds = new Set(detectedConcepts.map(c => c.conceptId));
  for (const cid of options.focusConcepts || []) {
    if (index.ontology.getConcept(cid)) conceptIds.add(cid);
  }
  const philosopherIds = new Set(detectedPhilosophers);
  for (const pid of options.focusPhilosophers || []) {
    if (Boolean(PHILOSOPHER_BY_ID[pid])) philosopherIds.add(pid);
  }

  // Safe ontology expansion: direct synonyms + direct distinguishes_from / opposes / presupposes / narrower_than
  const neighborConceptIds = new Set();
  const disambiguationNotes = [];

  for (const cid of conceptIds) {
    const concept = index.ontology.getConcept(cid);
    if (!concept) continue;
    if (concept.ambiguityNotesTr) {
      disambiguationNotes.push({
        conceptId: cid,
        labelTr: concept.labelTr,
        noteTr: concept.ambiguityNotesTr
      });
    }
    const directRels = index.ontology.getDirectRelations(cid) || [];
    for (const rel of directRels) {
      const otherId = rel.sourceId === cid ? rel.targetId : rel.sourceId;
      if (index.ontology.getConcept(otherId) && !conceptIds.has(otherId)) {
        if (["distinguishes_from", "opposes", "challenges", "presupposes", "narrower_than", "broader_than", "alternative_to"].includes(rel.relationType)) {
          neighborConceptIds.add(otherId);
        }
      }
    }
  }

  return {
    rawQuery: String(query || ""),
    queryTerms: Array.from(queryTermsSet),
    detectedConceptIds: Array.from(conceptIds),
    neighborConceptIds: Array.from(neighborConceptIds),
    detectedPhilosopherIds: Array.from(philosopherIds),
    disambiguationNotes
  };
}

/**
 * Retrieve source-grounded philosophical knowledge units for a query or dialogue context.
 *
 * Options:
 *  - topK (default 5)
 *  - minScore / abstentionThreshold (default 2.6)
 *  - mode: "hybrid" (default) | "lexical_only" | "ontology_only"
 *  - ensureDiversity: boolean (default true)
 *  - focusConcepts: string[]
 *  - focusPhilosophers: string[]
 *  - index: DeterministicKnowledgeIndex
 */
export function retrievePhilosophicalKnowledge(query, options = {}) {
  const index = options.index || getDefaultKnowledgeIndex();
  const topK = Math.max(1, Math.min(12, options.topK || 5));
  const mode = options.mode || "hybrid";
  const abstentionThreshold = typeof options.abstentionThreshold === "number"
    ? options.abstentionThreshold
    : DEFAULT_ABSTENTION_THRESHOLD;
  const ensureDiversity = options.ensureDiversity !== false;

  const profile = buildQueryProfile(query, index, options);

  if (profile.queryTerms.length === 0 && profile.detectedConceptIds.length === 0 && profile.detectedPhilosopherIds.length === 0) {
    return {
      query: profile.rawQuery,
      abstained: true,
      abstentionReason: "empty_query",
      abstentionMessageTr: "Sorguda felsefi bilgi araması için yeterli kavramsal içerik bulunamadı.",
      knowledgeDomain: KNOWLEDGE_DOMAINS.EXTERNAL,
      mode,
      profile,
      results: [],
      diagnostics: {
        candidatesEvaluated: 0,
        topRawScore: 0,
        abstentionThreshold
      }
    };
  }

  const candidates = [];

  for (const unit of index.units) {
    const bm25 = index.scoreUnitBM25(unit.unitId, profile.queryTerms);
    const unitConcepts = unit.concepts || [];

    // Direct concept overlap
    const directConceptMatches = unitConcepts.filter(c => profile.detectedConceptIds.includes(c));
    // Safe graph-neighbor concept overlap (never transitive on related_to)
    const neighborConceptMatches = unitConcepts.filter(c => profile.neighborConceptIds.includes(c));
    // Philosopher match
    const philosopherMatch = profile.detectedPhilosopherIds.includes(unit.philosopherId);

    let totalScore = 0;
    const scoreBreakdown = {
      bm25: Number(bm25.score.toFixed(4)),
      conceptBoost: 0,
      graphNeighborBoost: 0,
      philosopherBoost: 0
    };

    if (mode === "lexical_only") {
      totalScore = bm25.score;
    } else if (mode === "ontology_only") {
      scoreBreakdown.conceptBoost = directConceptMatches.length * 3.2;
      scoreBreakdown.graphNeighborBoost = neighborConceptMatches.length * 1.1;
      scoreBreakdown.philosopherBoost = philosopherMatch ? 3.5 : 0;
      totalScore = scoreBreakdown.conceptBoost + scoreBreakdown.graphNeighborBoost + scoreBreakdown.philosopherBoost;
    } else {
      // Full hybrid scoring
      scoreBreakdown.conceptBoost = directConceptMatches.length * 2.6;
      scoreBreakdown.graphNeighborBoost = neighborConceptMatches.length * 0.9;
      scoreBreakdown.philosopherBoost = philosopherMatch ? 3.4 : 0;
      totalScore = bm25.score + scoreBreakdown.conceptBoost + scoreBreakdown.graphNeighborBoost + scoreBreakdown.philosopherBoost;
    }

    if (totalScore > 0) {
      candidates.push({
        unit,
        score: Number(totalScore.toFixed(4)),
        scoreBreakdown,
        matchedTerms: bm25.matchedTerms,
        directConceptMatches,
        neighborConceptMatches,
        philosopherMatch
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.unit.unitId.localeCompare(b.unit.unitId));

  const topRawScore = candidates.length > 0 ? candidates[0].score : 0;
  const hasDomainSignal =
    profile.detectedConceptIds.length > 0 ||
    profile.detectedPhilosopherIds.length > 0 ||
    (candidates.length > 0 && topRawScore >= 6.5 && candidates[0].matchedTerms.length >= 3);

  if (candidates.length === 0 || topRawScore < abstentionThreshold || !hasDomainSignal) {
    return {
      query: profile.rawQuery,
      abstained: true,
      abstentionReason: candidates.length === 0 ? "no_matching_units" : "below_relevance_threshold",
      abstentionMessageTr: "Bu sorgu için doğrulanmış felsefi bilgi korpusunda doğrudan ve yeterli düzeyde kaynak destekli eşleşme bulunamadı; sistem dayanaksız bilgi üretmek yerine çekimser kaldı.",
      knowledgeDomain: KNOWLEDGE_DOMAINS.EXTERNAL,
      mode,
      profile,
      results: [],
      diagnostics: {
        candidatesEvaluated: candidates.length,
        topRawScore,
        abstentionThreshold,
        hasDomainSignal
      }
    };
  }

  // Source & philosopher diversity reranking:
  // If user didn't explicitly lock onto 1 philosopher, prefer diverse philosophers/sources in top-K
  let selected = [];
  if (ensureDiversity && profile.detectedPhilosopherIds.length !== 1) {
    const usedPhilosophers = new Map();
    const usedSources = new Map();
    const pool = candidates.slice(0, Math.min(candidates.length, topK * 4));

    while (selected.length < topK && pool.length > 0) {
      let bestIdx = 0;
      let bestAdj = -Infinity;
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i];
        const philCount = usedPhilosophers.get(c.unit.philosopherId) || 0;
        const srcCount = usedSources.get(c.unit.sourceId) || 0;
        const diversityPenalty = philCount * 1.4 + srcCount * 0.8;
        const adj = c.score - diversityPenalty;
        if (adj > bestAdj) {
          bestAdj = adj;
          bestIdx = i;
        }
      }
      const chosen = pool.splice(bestIdx, 1)[0];
      if (chosen.score < abstentionThreshold * 0.65 && selected.length >= 1) {
        break;
      }
      usedPhilosophers.set(chosen.unit.philosopherId, (usedPhilosophers.get(chosen.unit.philosopherId) || 0) + 1);
      usedSources.set(chosen.unit.sourceId, (usedSources.get(chosen.unit.sourceId) || 0) + 1);
      selected.push(chosen);
    }
  } else {
    selected = candidates.slice(0, topK);
  }

  const enrichedResults = selected.map((item, idx) => {
    const src = SOURCE_BY_ID[item.unit.sourceId];
    const phil = PHILOSOPHER_BY_ID[item.unit.philosopherId];
    return {
      rank: idx + 1,
      unitId: item.unit.unitId,
      claimId: item.unit.claimId,
      passageId: item.unit.passageId,
      sourceId: item.unit.sourceId,
      knowledgeDomain: KNOWLEDGE_DOMAINS.EXTERNAL,
      score: item.score,
      scoreBreakdown: item.scoreBreakdown,
      matchedTerms: item.matchedTerms,
      directConceptMatches: item.directConceptMatches,
      neighborConceptMatches: item.neighborConceptMatches,
      philosopherId: item.unit.philosopherId,
      philosopherNameTr: (phil?.name || phil?.nameTr) || item.unit.attributedAuthor,
      philosophicalSchool: item.unit.philosophicalSchool,
      statement: item.unit.statement,
      passageText: item.unit.passageText,
      claimType: item.unit.claimType,
      epistemicStatus: item.unit.epistemicStatus,
      interpretationStatus: item.unit.interpretationStatus,
      concepts: item.unit.concepts,
      stanceAxis: item.unit.stanceAxis,
      stanceDirection: item.unit.stanceDirection,
      historicalContext: item.unit.historicalContext,
      translationStatus: item.unit.translationStatus,
      source: src ? {
        sourceId: src.sourceId,
        title: src.title,
        titleTr: src.titleTr,
        author: src.author,
        publicationDate: src.publicationDate,
        sourceType: src.sourceType,
        canonicalUrl: src.canonicalUrl,
        licenseStatus: src.licenseStatus,
        pageOrLocation: item.unit.pageOrLocation,
        chapter: item.unit.chapter
      } : null
    };
  });

  return {
    query: profile.rawQuery,
    abstained: false,
    abstentionReason: null,
    abstentionMessageTr: null,
    knowledgeDomain: KNOWLEDGE_DOMAINS.EXTERNAL,
    mode,
    profile,
    results: enrichedResults,
    diagnostics: {
      candidatesEvaluated: candidates.length,
      topRawScore,
      abstentionThreshold,
      uniquePhilosophers: new Set(enrichedResults.map(r => r.philosopherId)).size,
      uniqueSources: new Set(enrichedResults.map(r => r.sourceId)).size,
      indexHash: index.indexHash
    }
  };
}
