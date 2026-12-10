/**
 * Socratest Sprint 14–17 — SADE Local Experience Store (Text-Free Growth Memory)
 * SADE Yerel Deneyim Hafızası — Kullanıcının ham metnini kaydetmeden yalnızca soyut
 * hamle, konu bağlamı, ton ve yararlılık sinyallerini biriktirerek SADE'nin zamanla gelişmesini sağlar.
 *
 * Privacy invariant / Gizlilik değişmezi:
 * - Stores ONLY numeric counters and fixed enum keys (moveType, topicBucket, toneRegister, preference).
 * - NEVER stores raw user answers, quotes, topics, or personally identifiable data.
 */

export const SADE_EXPERIENCE_STORAGE_KEY = "socratest_sade_experience_v1";
export const SADE_EXPERIENCE_VERSION = "sade-exp-v1";

const VALID_MOVE_TYPES = new Set([
  "consequence_tradeoff",
  "evidence_test",
  "principle_conflict",
  "mixed_priority",
  "assumption_probe",
  "clarify_basis",
  "boundary_confrontation"
]);

const VALID_TOPIC_BUCKETS = new Set([
  "ethics",
  "freedom",
  "justice",
  "ai_will",
  "epistemology",
  "meaning",
  "general"
]);

const VALID_REGISTERS = new Set(["everyday", "balanced", "philosophical"]);
const VALID_PREFERENCES = new Set(["example", "simple", "deep"]);

export function createEmptySadeExperienceStore() {
  return {
    version: SADE_EXPERIENCE_VERSION,
    totalInteractions: 0,
    hybridTurns: 0,
    localTurns: 0,
    registerStats: {
      everyday: 0,
      balanced: 0,
      philosophical: 0
    },
    preferenceStats: {
      example: 0,
      simple: 0,
      deep: 0
    },
    moveStats: {},
    topicMoveStats: {}
  };
}

function sanitizeCounter(val) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

export function normalizeSadeExperienceStore(raw) {
  const base = createEmptySadeExperienceStore();
  if (!raw || typeof raw !== "object") return base;

  base.totalInteractions = sanitizeCounter(raw.totalInteractions);
  base.hybridTurns = sanitizeCounter(raw.hybridTurns);
  base.localTurns = sanitizeCounter(raw.localTurns);

  for (const reg of VALID_REGISTERS) {
    base.registerStats[reg] = sanitizeCounter(raw.registerStats?.[reg]);
  }
  for (const pref of VALID_PREFERENCES) {
    base.preferenceStats[pref] = sanitizeCounter(raw.preferenceStats?.[pref]);
  }

  if (raw.moveStats && typeof raw.moveStats === "object") {
    for (const [key, entry] of Object.entries(raw.moveStats)) {
      if (!VALID_MOVE_TYPES.has(key) || !entry || typeof entry !== "object") continue;
      base.moveStats[key] = {
        shown: sanitizeCounter(entry.shown),
        helpful: sanitizeCounter(entry.helpful),
        notHelpful: sanitizeCounter(entry.notHelpful)
      };
    }
  }

  if (raw.topicMoveStats && typeof raw.topicMoveStats === "object") {
    for (const [bucket, moves] of Object.entries(raw.topicMoveStats)) {
      if (!VALID_TOPIC_BUCKETS.has(bucket) || !moves || typeof moves !== "object") continue;
      const cleanMoves = {};
      for (const [moveKey, entry] of Object.entries(moves)) {
        if (!VALID_MOVE_TYPES.has(moveKey) || !entry || typeof entry !== "object") continue;
        cleanMoves[moveKey] = {
          shown: sanitizeCounter(entry.shown),
          helpful: sanitizeCounter(entry.helpful),
          notHelpful: sanitizeCounter(entry.notHelpful)
        };
      }
      if (Object.keys(cleanMoves).length > 0) {
        base.topicMoveStats[bucket] = cleanMoves;
      }
    }
  }
  return base;
}

export function loadSadeExperienceStore(storage = null) {
  const target = storage || null;
  if (!target || typeof target.getItem !== "function") {
    return createEmptySadeExperienceStore();
  }
  try {
    const raw = target.getItem(SADE_EXPERIENCE_STORAGE_KEY);
    if (!raw) return createEmptySadeExperienceStore();
    return normalizeSadeExperienceStore(JSON.parse(raw));
  } catch (_) {
    return createEmptySadeExperienceStore();
  }
}

export function saveSadeExperienceStore(store, storage = null) {
  const clean = normalizeSadeExperienceStore(store);
  const target = storage || null;
  if (target && typeof target.setItem === "function") {
    try {
      target.setItem(SADE_EXPERIENCE_STORAGE_KEY, JSON.stringify(clean));
    } catch (_) {}
  }
  return clean;
}

/**
 * Records a single text-free learning signal into SADE's local experience store.
 * Metinsiz bir etkileşim sinyalini SADE'nin yerel deneyim deposuna kaydeder.
 */
export function recordSadeMoveSignal(store, signal = {}, storage = null) {
  const next = normalizeSadeExperienceStore(store);
  const moveType = VALID_MOVE_TYPES.has(signal.moveType) ? signal.moveType : null;
  const register = VALID_REGISTERS.has(signal.toneRegister) ? signal.toneRegister : null;
  const preference = VALID_PREFERENCES.has(signal.preference) ? signal.preference : null;
  const topicBucket = VALID_TOPIC_BUCKETS.has(signal.topicBucket) ? signal.topicBucket : null;

  if (signal.countTurn !== false && (moveType || register)) {
    next.totalInteractions += 1;
    if (signal.sourceMode === "gemini") {
      next.hybridTurns += 1;
    } else if (signal.sourceMode) {
      next.localTurns += 1;
    }
  }

  if (register && signal.countTurn !== false) {
    next.registerStats[register] = (next.registerStats[register] || 0) + 1;
  }

  if (preference) {
    next.preferenceStats[preference] = (next.preferenceStats[preference] || 0) + 1;
  }

  if (moveType) {
    if (!next.moveStats[moveType]) {
      next.moveStats[moveType] = { shown: 0, helpful: 0, notHelpful: 0 };
    }
    if (signal.countTurn !== false) {
      next.moveStats[moveType].shown += 1;
    }
    if (signal.feedback === "helpful") {
      next.moveStats[moveType].helpful += 1;
    } else if (signal.feedback === "not_helpful") {
      next.moveStats[moveType].notHelpful += 1;
    }

    if (topicBucket) {
      if (!next.topicMoveStats[topicBucket]) {
        next.topicMoveStats[topicBucket] = {};
      }
      if (!next.topicMoveStats[topicBucket][moveType]) {
        next.topicMoveStats[topicBucket][moveType] = { shown: 0, helpful: 0, notHelpful: 0 };
      }
      if (signal.countTurn !== false) {
        next.topicMoveStats[topicBucket][moveType].shown += 1;
      }
      if (signal.feedback === "helpful") {
        next.topicMoveStats[topicBucket][moveType].helpful += 1;
      } else if (signal.feedback === "not_helpful") {
        next.topicMoveStats[topicBucket][moveType].notHelpful += 1;
      }
    }
  }

  return saveSadeExperienceStore(next, storage);
}

/**
 * Produces a lightweight learned guidance hint once SADE has accumulated enough turns.
 * Yeterli etkileşim biriktiğinde SADE'nin deneyiminden küçük bir yönlendirme ipucu çıkarır.
 */
export function recommendSadeMoveFromExperience(store) {
  const clean = normalizeSadeExperienceStore(store);
  if (clean.totalInteractions < 3) return null;

  let dominantRegister = "balanced";
  let maxReg = -1;
  for (const reg of VALID_REGISTERS) {
    if (clean.registerStats[reg] > maxReg) {
      maxReg = clean.registerStats[reg];
      dominantRegister = reg;
    }
  }

  let preferredStyle = null;
  let maxPref = 0;
  for (const pref of VALID_PREFERENCES) {
    if (clean.preferenceStats[pref] > maxPref) {
      maxPref = clean.preferenceStats[pref];
      preferredStyle = pref;
    }
  }

  let bestMove = null;
  let bestScore = -Infinity;
  for (const [move, st] of Object.entries(clean.moveStats)) {
    if (st.shown < 2) continue;
    const score = (st.helpful + 1) / (st.helpful + st.notHelpful + 2);
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return {
    version: clean.version,
    totalInteractions: clean.totalInteractions,
    dominantRegister,
    preferredStyle,
    topPerformingMove: bestMove
  };
}

export function getSadeExperienceSummary(store) {
  const clean = normalizeSadeExperienceStore(store);
  const hint = recommendSadeMoveFromExperience(clean);
  return {
    version: clean.version,
    totalInteractions: clean.totalInteractions,
    hybridTurns: clean.hybridTurns,
    localTurns: clean.localTurns,
    dominantRegister: hint?.dominantRegister || null,
    preferredStyle: hint?.preferredStyle || null,
    topPerformingMove: hint?.topPerformingMove || null
  };
}
