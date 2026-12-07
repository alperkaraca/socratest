/**
 * Socratest Sprint 06 — Deterministic Contextual Memory Retrieval & Scoring (§15, §16)
 *
 * Hard Exclusion Rules (run BEFORE scoring):
 * - Unauthorized account scope
 * - Deleted, retracted, rejected, or superseded memories (never retrieved as current beliefs)
 * - Third-party / unresolved external attribution
 * - Revoked consent or memory disabled
 *
 * Heuristic Scoring Policy:
 * - Deterministic, explainable, stable tie-breaking, NEVER a calibrated probability.
 * - Minimum relevance threshold prevents retrieving private memories merely because they are recent.
 */
import { normalizeWhitespace } from "../core/model.js";
import { extractPhilosophicalConcepts } from "../experience/portrait-evidence.js";
import { canRetrieveForDialogue } from "./memory-consent.js";

const TR_STOP = new Set([
  "ve", "veya", "ile", "bir", "bu", "şu", "için", "gibi", "daha", "çok", "ama", "fakat",
  "ancak", "olarak", "her", "hiç", "ben", "sen", "biz", "onlar", "olan", "olur", "olmalı",
  "değil", "var", "yok", "kadar", "sonra", "önce", "hakkında", "konusunda", "bence"
]);

function normalizeTrTokens(text) {
  return new Set(
    normalizeWhitespace(text || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/[^a-zçğıöşü0-9\s]/g, " ")
      .split(/\s+/)
      .filter(w => w.length >= 4 && !TR_STOP.has(w))
  );
}

function lexicalOverlap(tokensA, tokensB) {
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let hits = 0;
  for (const a of tokensA) {
    const stem = a.slice(0, Math.min(5, a.length));
    for (const b of tokensB) {
      if (b === a || b.startsWith(stem) || a.startsWith(b.slice(0, Math.min(5, b.length)))) {
        hits++;
        break;
      }
    }
  }
  return hits / Math.max(1, Math.min(tokensA.size, tokensB.size));
}

export const RETRIEVAL_SCORING_WEIGHTS = Object.freeze({
  conceptMatch: 0.42,
  lexicalAndTopicOverlap: 0.28,
  contextCompatibility: 0.12,
  confirmationQuality: 0.10,
  unresolvedQuestionLink: 0.05,
  recencyTieBreaker: 0.03
});

export const MIN_RELEVANCE_THRESHOLD = 0.21;

const RELATED_CONCEPT_NEIGHBORS = Object.freeze({
  sorumluluk: ["özgürlük", "niyet"],
  özgürlük: ["sorumluluk", "güvenlik"],
  dürüstlük: ["zarar", "güven"],
  zarar: ["dürüstlük", "sonuç"],
  niyet: ["sonuç", "dürüstlük"],
  sonuç: ["niyet", "zarar"],
  adalet: ["toplum", "özgürlük"],
  toplum: ["adalet", "güvenlik"]
});

/**
 * Retrieves top-K authorized, relevant memories with deterministic scoring and exclusion audit.
 */
export function retrieveRelevantMemories({
  memories = [],
  currentText = "",
  currentTopic = "",
  currentContext = "genel",
  currentDialogueId = null,
  originatingQuestionText = "",
  accountScope = "local_device",
  preferences = null,
  sessionAllowMemory = null,
  maxResults = 3,
  nowMs = Date.now()
} = {}) {
  const excluded = [];

  // Consent hard gate (§10, §15)
  if (preferences && !canRetrieveForDialogue(preferences, sessionAllowMemory)) {
    return {
      authorized: false,
      abstained: true,
      abstentionReason: "memory_retrieval_not_authorized_by_consent",
      isCalibratedProbability: false,
      retrieved: [],
      excluded: (memories || []).map(m => ({ memoryId: m?.memoryId, reason: "consent_revoked_or_disabled" }))
    };
  }
  if (sessionAllowMemory === false) {
    return {
      authorized: false,
      abstained: true,
      abstentionReason: "session_opted_out_of_memory",
      isCalibratedProbability: false,
      retrieved: [],
      excluded: (memories || []).map(m => ({ memoryId: m?.memoryId, reason: "session_opt_out" }))
    };
  }

  const limit = Math.min(5, Math.max(1, maxResults || 3));
  const queryCombined = `${currentTopic || ""} ${currentText || ""} ${originatingQuestionText || ""}`.trim();
  const queryConcepts = new Set(extractPhilosophicalConcepts(queryCombined).map(c => c.key));
  const queryTokens = normalizeTrTokens(queryCombined);

  if (queryConcepts.size === 0 && queryTokens.size === 0) {
    return {
      authorized: true,
      abstained: true,
      abstentionReason: "insufficient_current_query_signal",
      isCalibratedProbability: false,
      retrieved: [],
      excluded: []
    };
  }

  const scored = [];
  const normCurrentCtx = normalizeWhitespace(currentContext || "genel").toLocaleLowerCase("tr-TR");

  for (const mem of memories || []) {
    if (!mem || typeof mem !== "object") continue;

    // HARD EXCLUSIONS BEFORE SCORING (§16)
    if (mem.accountScope && mem.accountScope !== accountScope) {
      excluded.push({ memoryId: mem.memoryId, reason: "unauthorized_account_scope" });
      continue;
    }
    if (mem.status === "deleted") {
      excluded.push({ memoryId: mem.memoryId, reason: "deleted_memory" });
      continue;
    }
    if (mem.status === "retracted") {
      excluded.push({ memoryId: mem.memoryId, reason: "retracted_belief" });
      continue;
    }
    if (mem.status === "rejected") {
      excluded.push({ memoryId: mem.memoryId, reason: "rejected_interpretation" });
      continue;
    }
    if (mem.status === "superseded") {
      excluded.push({ memoryId: mem.memoryId, reason: "superseded_not_current_belief" });
      continue;
    }
    if (mem.attribution === "third_party" || mem.attribution === "unknown_external") {
      excluded.push({ memoryId: mem.memoryId, reason: "external_attribution_excluded" });
      continue;
    }
    if (currentDialogueId && mem.originatingDialogueId === currentDialogueId) {
      excluded.push({ memoryId: mem.memoryId, reason: "same_active_dialogue" });
      continue;
    }

    const memConcepts = new Set([mem.concept, ...(mem.concepts || [])].filter(c => c && c !== "genel"));
    const sharedConcepts = [...queryConcepts].filter(c => memConcepts.has(c));
    let neighborHit = false;
    if (sharedConcepts.length === 0) {
      for (const qc of queryConcepts) {
        const nbrs = RELATED_CONCEPT_NEIGHBORS[qc] || [];
        if (nbrs.some(n => memConcepts.has(n))) {
          neighborHit = true;
          break;
        }
      }
    }
    const primaryMatchBonus = queryConcepts.has(mem.concept) ? 0.06 : 0;
    const conceptScore = sharedConcepts.length > 0
      ? Math.min(1, (sharedConcepts.length / Math.min(queryConcepts.size, memConcepts.size)) + primaryMatchBonus)
      : (neighborHit ? 0.55 : 0);

    const memTokens = normalizeTrTokens(`${mem.position || ""} ${mem.originalUserWording || ""} ${mem.context || ""}`);
    const lexScore = lexicalOverlap(queryTokens, memTokens);

    // Must have real conceptual, graph-neighborhood, or lexical signal — NEVER retrieve solely due to recency (§15)
    if (sharedConcepts.length === 0 && !neighborHit && lexScore < 0.25) {
      excluded.push({ memoryId: mem.memoryId, reason: "irrelevant_to_current_topic" });
      continue;
    }

    const memCtx = normalizeWhitespace(mem.context || "genel").toLocaleLowerCase("tr-TR");
    const contextScore = (normCurrentCtx === "genel" || memCtx === "genel" || normCurrentCtx === memCtx) ? 1.0 : 0.35;
    const confirmationScore = mem.status === "confirmed" ? 1.0 : 0.55;
    const unresolvedScore = originatingQuestionText && lexicalOverlap(normalizeTrTokens(originatingQuestionText), memTokens) >= 0.25 ? 1.0 : 0;

    const ageDays = Math.max(0, (nowMs - Date.parse(mem.updatedAt || mem.createdAt || nowMs)) / 86400000);
    const recencyScore = Number.isFinite(ageDays) ? Math.exp(-ageDays / 60) : 0.5;

    const totalScore =
      conceptScore * RETRIEVAL_SCORING_WEIGHTS.conceptMatch +
      lexScore * RETRIEVAL_SCORING_WEIGHTS.lexicalAndTopicOverlap +
      contextScore * RETRIEVAL_SCORING_WEIGHTS.contextCompatibility +
      confirmationScore * RETRIEVAL_SCORING_WEIGHTS.confirmationQuality +
      unresolvedScore * RETRIEVAL_SCORING_WEIGHTS.unresolvedQuestionLink +
      recencyScore * RETRIEVAL_SCORING_WEIGHTS.recencyTieBreaker;

    if (totalScore < MIN_RELEVANCE_THRESHOLD) {
      excluded.push({ memoryId: mem.memoryId, reason: "below_relevance_threshold", score: Math.round(totalScore * 1000) / 1000 });
      continue;
    }

    const reasonParts = [];
    if (sharedConcepts.length > 0) {
      reasonParts.push(`Ortak felsefi kavram: ${sharedConcepts.join(", ")}`);
    }
    if (lexScore >= 0.25) {
      reasonParts.push("Güncel sorgulama metniyle doğrudan konu bağlantısı");
    }
    if (unresolvedScore > 0) {
      reasonParts.push("Açık kalan bir soruyla bağlantılı");
    }

    scored.push({
      memory: mem,
      memoryId: mem.memoryId,
      memoryRevision: mem.memoryRevision || 1,
      heuristicRelevanceScore: Math.round(totalScore * 1000) / 1000,
      isCalibratedProbability: false,
      sharedConcepts,
      retrievalReasonTr: reasonParts.join("; ") || "Konuyla bağlantılı geçmiş konum",
      scoreBreakdown: {
        conceptScore: Math.round(conceptScore * 100) / 100,
        lexScore: Math.round(lexScore * 100) / 100,
        contextScore,
        confirmationScore,
        unresolvedScore,
        recencyScore: Math.round(recencyScore * 100) / 100
      }
    });
  }

  // Deterministic ranking with stable tie-breaking (§16)
  scored.sort((a, b) =>
    b.heuristicRelevanceScore - a.heuristicRelevanceScore ||
    b.sharedConcepts.length - a.sharedConcepts.length ||
    String(a.memoryId).localeCompare(String(b.memoryId))
  );

  const selected = scored.slice(0, limit);
  return {
    authorized: true,
    abstained: selected.length === 0,
    abstentionReason: selected.length === 0 ? "no_sufficiently_relevant_memory" : null,
    isCalibratedProbability: false,
    retrieved: selected,
    excluded
  };
}
