/**
 * Session Recovery & Checkpoint Controller Module
 * (Frontend Modularization Phase 4C — Aşama 2).
 *
 * Orchestrates checkpoint snapshot creation, session/persistent storage sync,
 * validated recovery selection, atomic SADE symbolic state restoration,
 * revoked-duel scrubbing, draft restoration, and stale async invalidation via
 * explicit dependencies. Reuses existing `src/experience/session-safety.js`
 * validation, sanitization, and checksum routines without re-implementing them.
 */

import { buildSessionRecoveryBannerMarkup } from "../ui/session-recovery-view.js";

export function createSessionRecoveryController({
  state,
  sade,
  win = typeof window !== "undefined" ? window : null,
  doc = typeof document !== "undefined" ? document : null,
  storage = {},
  safety = {},
  callbacks = {}
} = {}) {
  const {
    getSessionStorageSafe = () => null,
    getLocalStorageSafe = () => null
  } = storage;

  const {
    SESSION_CHECKPOINT_SESSION_KEY,
    SESSION_CHECKPOINT_PERSISTENT_KEY,
    saveSessionCheckpoint,
    loadSessionCheckpoint,
    clearSessionCheckpoint,
    validateSessionCheckpoint,
    describeCheckpointSummaryTr
  } = safety;

  const {
    getMaxStages = () => Number(state.maxSteps) || 5,
    getCurrentNavigationGuardState = () => ({ shouldWarn: false }),
    updateBeforeUnloadBinding = () => {},
    armProtectedHistoryEntryIfNeeded = () => {},
    clearResultRevealTimers = () => {},
    cancelActiveSemanticRequest = () => {},
    invalidateActiveArenaDuelRequest = () => {},
    syncSadeState = () => {},
    scrubRevokedDuelLocalData = () => {},
    updateAxiomBadge = () => {},
    render = () => {},
    renderReasoningDrawer = () => {},
    showToast = () => {},
    escapeHtml = (s) => String(s ?? "")
  } = callbacks;

  function buildCheckpointStateSnapshot() {
    const customInput = doc ? doc.getElementById("customAnswerInput") : null;
    const duelInput = doc ? doc.getElementById("arenaDuelInput") : null;
    const customDraft = customInput && typeof customInput.value === "string"
      ? customInput.value
      : (state.customDraft || "");
    const arenaDuelDraft = duelInput && typeof duelInput.value === "string"
      ? duelInput.value
      : (state.arenaDuelDraft || "");
    let sadeSnapshot = null;
    if (sade && typeof sade.snapshot === "function") {
      try { sadeSnapshot = sade.snapshot(); } catch (_) { sadeSnapshot = null; }
    }
    return {
      ...state,
      maxSteps: typeof getMaxStages === "function" ? getMaxStages() : (Number(state.maxSteps) || 5),
      customDraft,
      arenaDuelDraft,
      sadeSnapshot
    };
  }

  function syncSessionCheckpointNow({ syncPersistentIfPresent = false } = {}) {
    const ss = getSessionStorageSafe();
    const ls = getLocalStorageSafe();
    updateBeforeUnloadBinding();
    armProtectedHistoryEntryIfNeeded();

    if (state.view === "welcome") {
      return { ok: true, skipped: "welcome" };
    }

    const guard = getCurrentNavigationGuardState();
    const snapshotState = buildCheckpointStateSnapshot();
    const hasResumableWork = guard.shouldWarn || (state.view === "result" && Boolean(state.activeArenaDuel));
    if (hasResumableWork && ss) {
      saveSessionCheckpoint(ss, snapshotState, SESSION_CHECKPOINT_SESSION_KEY, { storageScope: "session" });
    } else if (!guard.shouldWarn && state.view === "result" && ss) {
      clearSessionCheckpoint(ss, SESSION_CHECKPOINT_SESSION_KEY);
    }

    if (syncPersistentIfPresent && ls) {
      const existingPersistent = loadSessionCheckpoint(ls, SESSION_CHECKPOINT_PERSISTENT_KEY);
      if (existingPersistent && existingPersistent.ok) {
        saveSessionCheckpoint(ls, snapshotState, SESSION_CHECKPOINT_PERSISTENT_KEY, { storageScope: "persistent" });
      }
    }
    return { ok: true };
  }

  function getAvailableRecoveryCheckpoint() {
    const ss = getSessionStorageSafe();
    if (ss) {
      const res = loadSessionCheckpoint(ss, SESSION_CHECKPOINT_SESSION_KEY);
      if (res && res.ok && res.checkpoint) {
        return { source: "session", checkpoint: res.checkpoint };
      }
    }
    const ls = getLocalStorageSafe();
    if (ls) {
      const res = loadSessionCheckpoint(ls, SESSION_CHECKPOINT_PERSISTENT_KEY);
      if (res && res.ok && res.checkpoint) {
        return { source: "persistent", checkpoint: res.checkpoint };
      }
    }
    return null;
  }

  function clearAllSessionCheckpoints() {
    const ss = getSessionStorageSafe();
    const ls = getLocalStorageSafe();
    if (ss) clearSessionCheckpoint(ss, SESSION_CHECKPOINT_SESSION_KEY);
    if (ls) clearSessionCheckpoint(ls, SESSION_CHECKPOINT_PERSISTENT_KEY);
  }

  function restoreSessionCheckpoint(checkpoint) {
    const check = validateSessionCheckpoint(checkpoint);
    if (!check.ok || !check.checkpoint) {
      clearAllSessionCheckpoints();
      showToast("Kayıtlı oturum geçersiz olduğu için temizlendi.");
      render();
      return false;
    }
    const cp = check.checkpoint.payload || check.checkpoint;

    // Invalidate all in-flight async requests so late responses from before restore NEVER mutate restored session
    state.sessionEpoch = (Number(state.sessionEpoch) || 0) + 1;
    state.semanticRequestSeq = (Number(state.semanticRequestSeq) || 0) + 1;
    clearResultRevealTimers();
    cancelActiveSemanticRequest();
    invalidateActiveArenaDuelRequest();

    // Restore full SADE symbolic graph & reasoning state BEFORE activating dialogue/result view
    if (cp.sadeSnapshot && sade && typeof sade.restore === "function") {
      try {
        sade.restore(cp.sadeSnapshot);
        syncSadeState();
      } catch (_) {
        if (typeof sade.clear === "function") sade.clear();
        syncSadeState();
        if (Array.isArray(cp.confirmedPropositions)) state.confirmedPropositions = cp.confirmedPropositions;
        if (Array.isArray(cp.derivedInferences)) state.derivedInferences = cp.derivedInferences;
      }
    } else {
      if (sade && typeof sade.clear === "function") {
        sade.clear();
        syncSadeState();
      }
      if (Array.isArray(cp.confirmedPropositions)) state.confirmedPropositions = cp.confirmedPropositions;
      if (Array.isArray(cp.derivedInferences)) state.derivedInferences = cp.derivedInferences;
    }

    state.view = cp.view === "result" ? "result" : "dialogue";
    state.dialogueId = cp.dialogueId || ("dlg_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5));
    state.stage = cp.stage || 1;
    state.dialogueMode = cp.dialogueMode || "classic";
    state.activeDomainLabel = cp.activeDomainLabel || "Rastgele";
    state.openingTopicLabel = cp.openingTopicLabel || "";
    state.topicShiftNote = cp.topicShiftNote || "";
    state.customTopic = cp.customTopic || "";
    state.lastDilemmaId = cp.lastDilemmaId || null;
    state.currentDilemma = cp.currentDilemma || null;
    state.currentNode = cp.currentNode || null;
    state.guidedDialogue = Boolean(cp.guidedDialogue);
    state.guidedDialoguePreference = cp.guidedDialoguePreference || null;
    state.transcript = Array.isArray(cp.transcript) ? cp.transcript : [];
    state.axioms = Array.isArray(cp.axioms) ? cp.axioms : [];
    state.axiomSources = cp.axiomSources && typeof cp.axiomSources === "object" ? { ...cp.axiomSources } : {};
    state.contradictions = Array.isArray(cp.contradictions) ? cp.contradictions : [];
    state.tensionsDetected = Array.isArray(cp.tensionsDetected) ? cp.tensionsDetected : [];
    state.fallaciesDetected = Array.isArray(cp.fallaciesDetected) ? cp.fallaciesDetected : [];
    state.lastFallacyNote = cp.lastFallacyNote || null;
    state.formalFindings = Array.isArray(cp.formalFindings) ? cp.formalFindings : [];
    state.lastFollowUpHint = cp.lastFollowUpHint || null;
    state.activeStrategyTurn = cp.activeStrategyTurn || null;
    state.elenchusTriggered = cp.elenchusTriggered || null;
    state.adaptiveDeepeningUsed = Boolean(cp.adaptiveDeepeningUsed);
    state.adaptiveBonusStages = Number(cp.adaptiveBonusStages) || 0;
    state.adaptiveDeepeningOffer = cp.adaptiveDeepeningOffer || null;
    state.lastLongRangeTension = cp.lastLongRangeTension || null;
    state.portraitResult = cp.portraitResult || null;
    state.hybridPortrait = cp.hybridPortrait || null;
    state.selectedMapNodeIdx = Number.isFinite(cp.selectedMapNodeIdx) ? cp.selectedMapNodeIdx : 0;
    state.resultRevealDone = Boolean(cp.resultRevealDone);
    state.philosopherRevealDone = Boolean(cp.philosopherRevealDone);
    state.customDraft = typeof cp.customDraft === "string" ? cp.customDraft : "";
    state.arenaDuelDraft = typeof cp.arenaDuelDraft === "string" ? cp.arenaDuelDraft : "";
    if (cp.vectors && typeof cp.vectors === "object") {
      state.vectors = { ...state.vectors, ...cp.vectors };
    }
    if (cp.poleWeights && typeof cp.poleWeights === "object") {
      state.poleWeights = cp.poleWeights;
    }

    state.arenaCritiques = Array.isArray(cp.arenaCritiques) && cp.arenaCritiques.length > 0 ? cp.arenaCritiques : null;
    state.activeArenaDuel = cp.activeArenaDuel || null;
    state.arenaDuelHistory = cp.arenaDuelHistory && typeof cp.arenaDuelHistory === "object" ? cp.arenaDuelHistory : {};
    state.arenaDuelKeepHistory = Boolean(cp.arenaDuelKeepHistory);
    state.arenaDuelSubmittedIds = Array.isArray(cp.arenaDuelSubmittedIds) ? cp.arenaDuelSubmittedIds : [];
    state.arenaDuelRevokedDuels = cp.arenaDuelRevokedDuels && typeof cp.arenaDuelRevokedDuels === "object" ? cp.arenaDuelRevokedDuels : {};
    // Track duels restored from checkpoint so post-reload server actions never forge missing client tokens
    state.arenaDuelRestoredFromCheckpoint = {};
    const markRestoredDuel = (d) => {
      if (d && d.duelId && !(state.arenaDuelAccessTokens && state.arenaDuelAccessTokens[d.duelId])) {
        state.arenaDuelRestoredFromCheckpoint[d.duelId] = true;
      }
    };
    markRestoredDuel(state.activeArenaDuel);
    Object.values(state.arenaDuelHistory || {}).forEach(markRestoredDuel);
    // Ensure revoked duels never resurrect reflective reviews or corrective dialogues
    for (const revokedId of Object.keys(state.arenaDuelRevokedDuels)) {
      if (state.arenaDuelRevokedDuels[revokedId]) {
        scrubRevokedDuelLocalData(revokedId);
      }
    }
    // CRITICAL: Restoring a local checkpoint NEVER grants cloud learning or training consent
    state.arenaDuelTextConsent = false;
    state.followUpLearningRequested = false;
    state.isLoading = false;

    if (state.view === "dialogue" && !state.currentNode && state.currentDilemma) {
      state.currentNode = state.currentDilemma;
    }

    updateAxiomBadge();
    render();
    renderReasoningDrawer();

    if (doc) {
      const customInputEl = doc.getElementById("customAnswerInput");
      if (customInputEl && state.customDraft && !customInputEl.value) {
        customInputEl.value = state.customDraft;
        const charCountEl = doc.getElementById("customCharCount");
        if (charCountEl) charCountEl.textContent = `${customInputEl.value.length} / 280`;
      }
      const duelInputEl = doc.getElementById("arenaDuelInput");
      if (duelInputEl && state.arenaDuelDraft && !duelInputEl.value) {
        duelInputEl.value = state.arenaDuelDraft;
      }
    }

    if (win && typeof win.scrollTo === "function") {
      win.scrollTo({ top: 0, behavior: "smooth" });
    }
    showToast("Kaldığın yerden devam ediyorsun.");
    return true;
  }

  function renderSessionRecoveryBanner() {
    const recovered = getAvailableRecoveryCheckpoint();
    if (!recovered) return "";
    const summaryText = describeCheckpointSummaryTr(recovered.checkpoint);
    return buildSessionRecoveryBannerMarkup({ summaryText, escapeHtml });
  }

  return {
    buildCheckpointStateSnapshot,
    syncSessionCheckpointNow,
    getAvailableRecoveryCheckpoint,
    clearAllSessionCheckpoints,
    restoreSessionCheckpoint,
    renderSessionRecoveryBanner
  };
}
