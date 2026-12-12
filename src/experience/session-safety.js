// =============================================================================
// SOCRATEST — UX & SESSION SAFETY MODULE (Sprint 22.3.1 Closure)
// Safe Navigation Guard + Versioned, Evidence-Complete Session Checkpoint & Recovery
// Pure, DOM-free, zero-fetch module ready for browser and Node test verification.
// =============================================================================

export const SESSION_CHECKPOINT_SCHEMA_VERSION = "socratest-checkpoint-v1";
export const SESSION_CHECKPOINT_SESSION_KEY = "socratest_active_checkpoint_v1";
export const SESSION_CHECKPOINT_PERSISTENT_KEY = "socratest_saved_checkpoint_v1";
export const SESSION_CHECKPOINT_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
export const SESSION_CHECKPOINT_MAX_BYTES = 260_000;

const FORBIDDEN_KEY_RE = /(api[_-]?key|access[_-]?token|owner[_-]?token|client[_-]?duel[_-]?token|client[_-]?token|auth[_-]?session|session[_-]?token|password|secret|cookie|authorization|csrf|turnstile|arenadueltokens|arenaduelaccesstokens)/i;

function computeChecksum(text) {
  let hash = 2166136261;
  const s = String(text || "");
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function deepSanitizeForCheckpoint(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value ?? null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 80).map(item => deepSanitizeForCheckpoint(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_KEY_RE.test(k)) continue;
      if (typeof v === "function" || typeof v === "symbol") continue;
      // Never persist transient in-flight flags or abort controllers
      if (k.endsWith("Loading") || k.endsWith("AbortController") || k.endsWith("ReqSeq") || k === "controller") continue;
      out[k] = deepSanitizeForCheckpoint(v, depth + 1);
    }
    return out;
  }
  return null;
}

function hasForbiddenKeysDeep(value, depth = 0) {
  if (depth > 10 || !value || typeof value !== "object") return false;
  if (Array.isArray(value)) {
    return value.some(item => hasForbiddenKeysDeep(item, depth + 1));
  }
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_KEY_RE.test(k)) return true;
    if (hasForbiddenKeysDeep(v, depth + 1)) return true;
  }
  return false;
}

function sanitizeSadeSnapshotForCheckpoint(snap) {
  if (!snap || typeof snap !== "object" || !Array.isArray(snap.propositions)) return null;
  const sequence = Number(snap.sequence);
  if (!Number.isFinite(sequence) || sequence < 0) return null;
  return {
    version: snap.version ? String(snap.version) : "sade-v1",
    sequence: Math.floor(sequence),
    propositions: deepSanitizeForCheckpoint(snap.propositions.slice(0, 80)),
    relations: Array.isArray(snap.relations) ? deepSanitizeForCheckpoint(snap.relations.slice(0, 120)) : [],
    rejected: Array.isArray(snap.rejected) ? deepSanitizeForCheckpoint(snap.rejected.slice(0, 60)) : [],
    fuzzyState: snap.fuzzyState && typeof snap.fuzzyState === "object"
      ? deepSanitizeForCheckpoint(snap.fuzzyState)
      : null,
    strategyState: snap.strategyState && typeof snap.strategyState === "object"
      ? deepSanitizeForCheckpoint(snap.strategyState)
      : null
  };
}

function sanitizeDuelForCheckpoint(duel, revokedDuels = null) {
  if (!duel || typeof duel !== "object") return null;
  const duelId = String(duel.duelId || "");
  const isRevoked = Boolean(duelId && revokedDuels && revokedDuels[duelId]);
  const rounds = Array.isArray(duel.rounds)
    ? duel.rounds.slice(0, 5).map(r => {
        const activityScore = Number(
          r.dialecticalActivityScore ?? r.moveScore ?? r.points ?? 0
        ) || 0;
        const moveTags = Array.isArray(r.moveTags) ? r.moveTags.slice(0, 12).map(String) : [];
        const moveLabels = Array.isArray(r.moveLabels) ? r.moveLabels.slice(0, 12).map(String) : [];
        const conceded = Boolean(r.philosopherConceded);
        return {
          round: Number(r.round) || 1,
          turnId: r.turnId || null,
          eventId: r.eventId || null,
          parentTurnId: r.parentTurnId || null,
          userArgument: String(r.userArgument || ""),
          philosopherReply: String(r.philosopherReply || ""),
          philosopherConceded: conceded,
          rawPhilosopherConceded: Boolean(r.rawPhilosopherConceded ?? conceded),
          concededScope: conceded ? String(r.concededScope || "") : String(r.concededScope || ""),
          moveType: r.moveType || r.userMoveType || "objection",
          userMoveType: r.userMoveType || r.moveType || "objection",
          sadeMoveType: r.sadeMoveType || "none",
          relevanceLabel: r.relevanceLabel || null,
          isDuplicate: Boolean(r.isDuplicate),
          groundingSufficient: Boolean(r.groundingSufficient),
          moveTags,
          moveLabels,
          moveScore: activityScore,
          dialecticalActivityScore: activityScore,
          points: activityScore,
          assessment: r.assessment ? deepSanitizeForCheckpoint(r.assessment) : null,
          sadeNote: String(r.sadeNote || ""),
          source: r.source || "local",
          modelVersion: r.modelVersion || null,
          promptVersion: r.promptVersion || null,
          philosopherPersonaVersion: r.philosopherPersonaVersion || r.personaVersion || null,
          personaVersion: r.personaVersion || r.philosopherPersonaVersion || null,
          concession: r.concession || (conceded ? "narrow" : "none"),
          userFeedback: r.userFeedback || null,
          feedbackId: r.feedbackId || null,
          feedbackReason: r.feedbackReason ?? null,
          feedbackDraftReason: String(r.feedbackDraftReason || ""),
          feedbackCreatedAt: r.feedbackCreatedAt || null,
          feedbackUpdatedAt: r.feedbackUpdatedAt || null,
          feedbackStatus: r.feedbackStatus || null,
          reflectiveReview: !isRevoked && r.reflectiveReview ? deepSanitizeForCheckpoint(r.reflectiveReview) : null,
          correctiveDialogue: !isRevoked && r.correctiveDialogue ? deepSanitizeForCheckpoint(r.correctiveDialogue) : null
        };
      })
    : [];

  return {
    duelId,
    philosopher: duel.philosopher ? deepSanitizeForCheckpoint(duel.philosopher) : null,
    topic: String(duel.topic || ""),
    userThesis: String(duel.userThesis || ""),
    openingCritique: String(duel.openingCritique || ""),
    axioms: Array.isArray(duel.axioms) ? duel.axioms.slice(0, 12) : [],
    maxRounds: Number(duel.maxRounds) || 3,
    status: duel.status === "finished" ? "finished" : "active",
    verdict: duel.verdict ? deepSanitizeForCheckpoint(duel.verdict) : null,
    createdAt: duel.createdAt || null,
    personaVersion: duel.personaVersion || duel.philosopher?.personaVersion || null,
    rounds
  };
}

/**
 * Determines whether navigating away from the current view risks losing
 * unfinished dialogue, active duel, unsaved draft, or in-flight work.
 * NEVER warns on welcome screen or safely completed result screen without drafts/active duel.
 */
export function evaluateNavigationGuard(state = {}) {
  const view = state?.view || "welcome";
  const unsavedDraft = String(state?.unsavedDraftText || state?.customDraft || "").trim();

  if (view === "welcome") {
    const welcomeDraft = String(state?.unsavedDraftText || "").trim();
    if (welcomeDraft.length > 0) {
      return {
        shouldWarn: true,
        reasonCode: "unsaved_welcome_draft",
        reasonTr: "Henüz göndermediğin bir konu taslağın bulunuyor.",
        summaryTr: "Henüz göndermediğin bir konu taslağın bulunuyor.",
        detailTr: "Ayrılmadan önce mevcut taslağını tamamlayabilir veya sayfadan çıkabilirsin.",
        canSaveCheckpoint: false
      };
    }
    return {
      shouldWarn: false,
      reasonCode: "safe_welcome",
      reasonTr: "",
      summaryTr: "",
      detailTr: "",
      canSaveCheckpoint: false
    };
  }

  if (view === "dialogue") {
    const transcript = Array.isArray(state.transcript) ? state.transcript : (Array.isArray(state.history) ? state.history : []);
    const stageNum = Number(state.stage) || (Number(state.step) ? Number(state.step) + 1 : 0);
    const hasProgress = Boolean(
      state.isLoading ||
      stageNum > 1 ||
      transcript.length > 0 ||
      Boolean(state.currentNode) ||
      Boolean(unsavedDraft)
    );
    if (!hasProgress) {
      return {
        shouldWarn: false,
        reasonCode: "empty_dialogue",
        reasonTr: "",
        summaryTr: "",
        detailTr: "",
        canSaveCheckpoint: false
      };
    }
    const maxDisplay = Number(state.maxSteps) || 5;
    const stepDisplay = Math.min(Math.max(1, stageNum || 1), maxDisplay);
    const reasonText = state.isLoading
      ? "Socrates şu an bir sonraki soruyu hazırlıyor. Şimdi ayrılırsan bu diyalog yarım kalabilir."
      : `Diyaloğun ${stepDisplay}/${maxDisplay}. aşamasındasın. Ayrılmadan önce mevcut ilerlemeni bu cihaza kaydedebilirsin.`;
    return {
      shouldWarn: true,
      reasonCode: state.isLoading ? "dialogue_in_flight" : "unfinished_dialogue",
      reasonTr: reasonText,
      summaryTr: reasonText,
      detailTr: "İlerlemen yalnızca bu tarayıcıda saklanır; hiçbir öğrenme veya paylaşım izni açılmaz.",
      canSaveCheckpoint: true
    };
  }

  if (view === "result") {
    const duel = state.activeArenaDuel || null;
    const rounds = Array.isArray(duel?.rounds) ? duel.rounds : [];
    const maxRounds = Number(duel?.maxRounds) || 3;
    const isDuelLoading = Boolean(state.isLoadingArenaDuel || duel?.isLoading);
    const isDuelFinished = Boolean(duel && (duel.status === "finished" || (duel.status !== "active" && rounds.length >= maxRounds)));
    const hasActiveDuel = Boolean(duel && !isDuelFinished && (duel.status === "active" || rounds.length < maxRounds));
    const hasDuelDraft = Boolean(String(state.arenaDuelDraft || "").trim() || unsavedDraft);
    const hasInFlightReviewOrCorrection = Boolean(
      rounds.some(r => Boolean(r?.reflectiveReviewLoading || r?.correctiveDialogueLoading))
    );
    const hasUnsavedFeedbackDraft = Boolean(
      rounds.some(r => {
        const draft = String(r?.feedbackDraftReason || "").trim();
        const saved = String(r?.feedbackReason || "").trim();
        return Boolean(draft && draft !== saved);
      })
    );

    if (isDuelLoading || hasInFlightReviewOrCorrection) {
      const reasonText = "Filozof yanıtı veya SADE incelemesi şu an devam ediyor. Şimdi ayrılırsan yanıt tamamlanmadan yarım kalabilir.";
      return {
        shouldWarn: true,
        reasonCode: "result_request_in_flight",
        reasonTr: reasonText,
        summaryTr: reasonText,
        detailTr: "Yanıtın tamamlanmasını bekleyebilir veya mevcut durumu cihazına kaydedip çıkabilirsin.",
        canSaveCheckpoint: true
      };
    }

    if (hasActiveDuel || hasDuelDraft || hasUnsavedFeedbackDraft) {
      const philName = duel?.philosopher?.name || "filozof";
      const reasonText = hasActiveDuel
        ? `${philName} ile devam eden bir Filozoflar Arenası düellon (${rounds.length}/${maxRounds}. tur) var.`
        : "Kaydedilmemiş bir yanıt veya geri bildirim taslağın bulunuyor.";
      return {
        shouldWarn: true,
        reasonCode: hasActiveDuel ? "active_arena_duel" : "unsaved_result_draft",
        reasonTr: reasonText,
        summaryTr: reasonText,
        detailTr: "Ayrılmadan önce mevcut oturumu yalnızca bu cihaza kaydedebilir ya da kaydetmeden çıkabilirsin.",
        canSaveCheckpoint: true
      };
    }

    return {
      shouldWarn: false,
      reasonCode: "safe_completed_result",
      reasonTr: "",
      summaryTr: "",
      detailTr: "",
      canSaveCheckpoint: false
    };
  }

  return {
    shouldWarn: false,
    reasonCode: "unknown_view",
    reasonTr: "",
    summaryTr: "",
    detailTr: "",
    canSaveCheckpoint: false
  };
}

/**
 * Builds a complete, versioned, checksum-protected checkpoint from app state.
 * Preserves SADE reasoning snapshot, dialogue/result state, and full Arena Duel contract.
 * Strictly excludes API keys, auth/client tokens, and cloud/training consent flags.
 */
export function buildSessionCheckpoint(state = {}, { storageScope = "session" } = {}) {
  const view = state?.view === "dialogue" || state?.view === "result" ? state.view : null;
  if (!view) return null;

  const transcript = Array.isArray(state.transcript)
    ? state.transcript
    : (Array.isArray(state.history) ? state.history : []);
  const stage = Number(state.stage) || (Number(state.step) ? Number(state.step) + 1 : 1);
  const revokedDuels = state.arenaDuelRevokedDuels && typeof state.arenaDuelRevokedDuels === "object"
    ? deepSanitizeForCheckpoint(state.arenaDuelRevokedDuels)
    : {};

  const payload = {
    view,
    dialogueId: String(state.dialogueId || ""),
    dialogueMode: String(state.dialogueMode || state.mode || "classic"),
    maxSteps: Number(state.maxSteps) || 5,
    stage,
    step: Math.max(0, stage - 1),
    activeDomainLabel: String(state.activeDomainLabel || state.domain || "Rastgele"),
    openingTopicLabel: String(state.openingTopicLabel || ""),
    topicShiftNote: String(state.topicShiftNote || ""),
    customTopic: String(state.customTopic || ""),
    lastDilemmaId: state.lastDilemmaId || null,
    currentDilemma: state.currentDilemma ? deepSanitizeForCheckpoint(state.currentDilemma) : null,
    guidedDialogue: Boolean(state.guidedDialogue),
    guidedDialoguePreference: state.guidedDialoguePreference || null,
    vectors: deepSanitizeForCheckpoint(state.vectors || {}),
    poleWeights: state.poleWeights ? deepSanitizeForCheckpoint(state.poleWeights) : null,
    axioms: Array.isArray(state.axioms) ? state.axioms.slice(0, 24) : [],
    contradictions: Array.isArray(state.contradictions) ? deepSanitizeForCheckpoint(state.contradictions.slice(0, 24)) : [],
    tensionsDetected: Array.isArray(state.tensionsDetected) ? deepSanitizeForCheckpoint(state.tensionsDetected.slice(0, 24)) : [],
    fallaciesDetected: Array.isArray(state.fallaciesDetected) ? deepSanitizeForCheckpoint(state.fallaciesDetected.slice(0, 24)) : [],
    lastFallacyNote: state.lastFallacyNote ? deepSanitizeForCheckpoint(state.lastFallacyNote) : null,
    axiomSources: deepSanitizeForCheckpoint(state.axiomSources || {}),
    transcript: deepSanitizeForCheckpoint(transcript.slice(0, 20)),
    currentNode: state.currentNode ? deepSanitizeForCheckpoint(state.currentNode) : null,
    customDraft: String(state.customDraft || "").slice(0, 1200),
    confirmedPropositions: Array.isArray(state.confirmedPropositions)
      ? deepSanitizeForCheckpoint(state.confirmedPropositions.slice(0, 32))
      : [],
    derivedInferences: Array.isArray(state.derivedInferences)
      ? deepSanitizeForCheckpoint(state.derivedInferences.slice(0, 32))
      : [],
    formalFindings: Array.isArray(state.formalFindings)
      ? deepSanitizeForCheckpoint(state.formalFindings.slice(0, 32))
      : [],
    sadeSnapshot: sanitizeSadeSnapshotForCheckpoint(state.sadeSnapshot),
    lastFollowUpHint: state.lastFollowUpHint ? deepSanitizeForCheckpoint(state.lastFollowUpHint) : null,
    activeStrategyTurn: state.activeStrategyTurn ? deepSanitizeForCheckpoint(state.activeStrategyTurn) : null,
    elenchusTriggered: state.elenchusTriggered ? deepSanitizeForCheckpoint(state.elenchusTriggered) : null,
    adaptiveDeepeningUsed: Boolean(state.adaptiveDeepeningUsed),
    adaptiveBonusStages: Number(state.adaptiveBonusStages) || 0,
    adaptiveDeepeningOffer: state.adaptiveDeepeningOffer ? deepSanitizeForCheckpoint(state.adaptiveDeepeningOffer) : null,
    lastLongRangeTension: state.lastLongRangeTension ? deepSanitizeForCheckpoint(state.lastLongRangeTension) : null,
    portraitResult: state.portraitResult ? deepSanitizeForCheckpoint(state.portraitResult) : null,
    hybridPortrait: state.hybridPortrait ? deepSanitizeForCheckpoint(state.hybridPortrait) : null,
    selectedMapNodeIdx: Number.isFinite(state.selectedMapNodeIdx) ? state.selectedMapNodeIdx : 0,
    resultRevealDone: Boolean(state.resultRevealDone),
    philosopherRevealDone: Boolean(state.philosopherRevealDone),
    arenaCritiques: Array.isArray(state.arenaCritiques) && state.arenaCritiques.length > 0
      ? deepSanitizeForCheckpoint(state.arenaCritiques.slice(0, 8))
      : null,
    activeArenaDuel: sanitizeDuelForCheckpoint(state.activeArenaDuel, revokedDuels),
    arenaDuelDraft: String(state.arenaDuelDraft || "").slice(0, 600),
    arenaDuelKeepHistory: Boolean(state.arenaDuelKeepHistory),
    arenaDuelSubmittedIds: Array.isArray(state.arenaDuelSubmittedIds) ? state.arenaDuelSubmittedIds.slice(0, 30) : [],
    arenaDuelRevokedDuels: revokedDuels,
    arenaDuelHistory: state.arenaDuelHistory && typeof state.arenaDuelHistory === "object"
      ? Object.fromEntries(
          Object.entries(state.arenaDuelHistory)
            .slice(0, 6)
            .map(([k, v]) => [k, sanitizeDuelForCheckpoint(v, revokedDuels)])
            .filter(([, v]) => Boolean(v))
        )
      : {}
  };

  const canonicalPayload = JSON.stringify(payload);
  return {
    schemaVersion: SESSION_CHECKPOINT_SCHEMA_VERSION,
    storageScope: storageScope === "persistent" ? "persistent" : "session",
    savedAt: new Date().toISOString(),
    grantsCloudConsent: false,
    grantsTrainingConsent: false,
    integrityHash: computeChecksum(canonicalPayload),
    payload
  };
}

/**
 * Validates schema version, checksum, age, structure, SADE snapshot, and absence of forbidden secrets.
 * Never throws on corrupt or legacy inputs.
 */
export function validateSessionCheckpoint(raw, nowMs = Date.now()) {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== "object") {
      return { valid: false, ok: false, reason: "not_an_object" };
    }
    if (parsed.schemaVersion !== SESSION_CHECKPOINT_SCHEMA_VERSION) {
      return { valid: false, ok: false, reason: "unsupported_schema_version" };
    }
    if (!parsed.payload || typeof parsed.payload !== "object") {
      return { valid: false, ok: false, reason: "missing_payload" };
    }
    const { view, transcript, stage, maxSteps, sadeSnapshot } = parsed.payload;
    if (view !== "dialogue" && view !== "result") {
      return { valid: false, ok: false, reason: "invalid_view" };
    }
    if (!Array.isArray(transcript)) {
      return { valid: false, ok: false, reason: "invalid_transcript" };
    }
    if (typeof stage !== "number" || stage < 1 || typeof maxSteps !== "number" || maxSteps < 1 || maxSteps > 12) {
      return { valid: false, ok: false, reason: "invalid_stage_bounds" };
    }
    if (sadeSnapshot !== undefined && sadeSnapshot !== null) {
      if (
        typeof sadeSnapshot !== "object" ||
        !Array.isArray(sadeSnapshot.propositions) ||
        typeof sadeSnapshot.sequence !== "number" ||
        sadeSnapshot.sequence < 0
      ) {
        return { valid: false, ok: false, reason: "invalid_sade_snapshot" };
      }
    }
    const savedAtMs = Date.parse(parsed.savedAt || "");
    if (Number.isNaN(savedAtMs) || nowMs - savedAtMs > SESSION_CHECKPOINT_MAX_AGE_MS || savedAtMs - nowMs > 60_000 * 5) {
      return { valid: false, ok: false, reason: "expired_or_invalid_timestamp" };
    }
    if (hasForbiddenKeysDeep(parsed.payload)) {
      return { valid: false, ok: false, reason: "forbidden_sensitive_key_detected" };
    }
    const expectedHash = computeChecksum(JSON.stringify(parsed.payload));
    if (parsed.integrityHash !== expectedHash) {
      return { valid: false, ok: false, reason: "integrity_checksum_mismatch" };
    }
    return { valid: true, ok: true, checkpoint: parsed };
  } catch {
    return { valid: false, ok: false, reason: "malformed_json" };
  }
}

export function saveSessionCheckpoint(storage, state, key = SESSION_CHECKPOINT_SESSION_KEY, options = {}) {
  if (!storage || typeof storage.setItem !== "function") {
    return { ok: false, verified: false, reason: "storage_unavailable" };
  }
  const checkpoint = buildSessionCheckpoint(state, options);
  if (!checkpoint) {
    return { ok: false, verified: false, reason: "nothing_to_checkpoint" };
  }
  const serialized = JSON.stringify(checkpoint);
  if (serialized.length > SESSION_CHECKPOINT_MAX_BYTES) {
    return { ok: false, verified: false, reason: "checkpoint_too_large" };
  }
  try {
    storage.setItem(key, serialized);
    const verifyRaw = typeof storage.getItem === "function" ? storage.getItem(key) : serialized;
    const verify = validateSessionCheckpoint(verifyRaw);
    if (!verify.valid) {
      return { ok: false, verified: false, reason: `verify_failed:${verify.reason}` };
    }
    return { ok: true, verified: true, checkpoint };
  } catch {
    return { ok: false, verified: false, reason: "storage_write_failed" };
  }
}

export function loadSessionCheckpoint(storage, key = SESSION_CHECKPOINT_SESSION_KEY, nowMs = Date.now()) {
  if (!storage || typeof storage.getItem !== "function") {
    return { ok: false, reason: "storage_unavailable", checkpoint: null };
  }
  try {
    const raw = storage.getItem(key);
    if (!raw) return { ok: false, reason: "not_found", checkpoint: null };
    const check = validateSessionCheckpoint(raw, nowMs);
    if (!check.valid) {
      try { storage.removeItem?.(key); } catch {}
      return { ok: false, reason: check.reason, checkpoint: null };
    }
    return { ok: true, checkpoint: check.checkpoint };
  } catch {
    return { ok: false, reason: "storage_read_failed", checkpoint: null };
  }
}

export function clearSessionCheckpoint(storage, key = SESSION_CHECKPOINT_SESSION_KEY) {
  if (!storage || typeof storage.removeItem !== "function") return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function describeCheckpointSummaryTr(checkpoint) {
  const p = checkpoint?.payload;
  if (!p) return "";
  if (p.view === "result" && p.activeArenaDuel) {
    const phil = p.activeArenaDuel.philosopher?.name || "Filozof";
    const rCount = Array.isArray(p.activeArenaDuel.rounds) ? p.activeArenaDuel.rounds.length : 0;
    const maxR = p.activeArenaDuel.maxRounds || 3;
    return `Filozoflar Arenası · ${phil} ile ${rCount}/${maxR}. turda kalan düello`;
  }
  const topic = p.openingTopicLabel || p.customTopic || p.activeDomainLabel || "Felsefi Diyalog";
  const stageNum = Math.min(Math.max(1, Number(p.stage) || 1), Number(p.maxSteps) || 5);
  return `${topic} · ${stageNum}/${p.maxSteps || 5}. aşama`;
}
