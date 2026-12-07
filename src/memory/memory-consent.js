/**
 * Socratest Sprint 06 — Granular Memory Consent System (§10, §20, §26)
 *
 * Modes:
 * - "off"           -> Hafıza Kapalı
 * - "local_only"    -> Yalnızca Bu Cihazda
 * - "account_cloud" -> Hesabımda Felsefi Hafıza (disabled by default; requires auth + explicit opt-in)
 *
 * Cloud sync consent NEVER automatically authorizes transmitting old conversations to Gemini.
 */
import { MEMORY_CONSENT_MODES, generateMemoryId } from "./memory-model.js";

export const CONSENT_MODE_LABELS_TR = Object.freeze({
  off: {
    title: "Hafıza Kapalı",
    description: "Diyalogların kalıcı felsefi hafızaya kaydedilmez; her oturum sıfırdan başlar."
  },
  local_only: {
    title: "Yalnızca Bu Cihazda",
    description: "Onayladığın düşünceler yalnızca tarayıcında saklanır, sunucuya gönderilmez."
  },
  account_cloud: {
    title: "Hesabımda Felsefi Hafıza",
    description: "Kimliği doğrulanmış hesabınla cihazlar arasında senkronize edilir (ek sunucu yapılandırması gerekir)."
  }
});

export function createDefaultMemoryPreferences(overrides = {}) {
  const mode = Object.values(MEMORY_CONSENT_MODES).includes(overrides.mode)
    ? overrides.mode
    : MEMORY_CONSENT_MODES.OFF;
  const isMemoryEnabled = mode !== MEMORY_CONSENT_MODES.OFF;

  return {
    mode,
    saveDialogueSummaries: typeof overrides.saveDialogueSummaries === "boolean" ? overrides.saveDialogueSummaries : isMemoryEnabled,
    savePhilosophicalPositions: typeof overrides.savePhilosophicalPositions === "boolean" ? overrides.savePhilosophicalPositions : isMemoryEnabled,
    saveFullTranscripts: typeof overrides.saveFullTranscripts === "boolean" ? overrides.saveFullTranscripts : false,
    usePriorMemoryInDialogues: typeof overrides.usePriorMemoryInDialogues === "boolean" ? overrides.usePriorMemoryInDialogues : isMemoryEnabled,
    sendPriorContextToLlm: typeof overrides.sendPriorContextToLlm === "boolean" ? overrides.sendPriorContextToLlm : false,
    syncAcrossDevices: mode === MEMORY_CONSENT_MODES.ACCOUNT_CLOUD && Boolean(overrides.syncAcrossDevices),
    updatedAt: overrides.updatedAt || new Date().toISOString(),
    latestConsentEventId: overrides.latestConsentEventId || null
  };
}

export function createConsentEvent(preferences, action = "update_preferences", actorScope = "local_device") {
  return {
    consentEventId: generateMemoryId("cns"),
    accountScope: String(actorScope || "local_device"),
    action,
    mode: preferences.mode,
    snapshot: {
      saveDialogueSummaries: Boolean(preferences.saveDialogueSummaries),
      savePhilosophicalPositions: Boolean(preferences.savePhilosophicalPositions),
      saveFullTranscripts: Boolean(preferences.saveFullTranscripts),
      usePriorMemoryInDialogues: Boolean(preferences.usePriorMemoryInDialogues),
      sendPriorContextToLlm: Boolean(preferences.sendPriorContextToLlm),
      syncAcrossDevices: Boolean(preferences.syncAcrossDevices)
    },
    recordedAt: new Date().toISOString()
  };
}

export function updateMemoryPreferences(currentPrefs, patch = {}, actorScope = "local_device") {
  const base = createDefaultMemoryPreferences(currentPrefs || {});
  const nextMode = Object.values(MEMORY_CONSENT_MODES).includes(patch.mode) ? patch.mode : base.mode;
  const turningOn = base.mode === MEMORY_CONSENT_MODES.OFF && nextMode !== MEMORY_CONSENT_MODES.OFF;
  const next = createDefaultMemoryPreferences({
    ...base,
    ...(turningOn ? { saveDialogueSummaries: true, savePhilosophicalPositions: true, usePriorMemoryInDialogues: true } : {}),
    ...patch,
    mode: nextMode,
    // Cloud sync NEVER auto-enables sending prior memory to LLM (§10)
    sendPriorContextToLlm: typeof patch.sendPriorContextToLlm === "boolean"
      ? (nextMode !== MEMORY_CONSENT_MODES.OFF && patch.sendPriorContextToLlm)
      : (nextMode !== MEMORY_CONSENT_MODES.OFF && base.sendPriorContextToLlm),
    syncAcrossDevices: nextMode === MEMORY_CONSENT_MODES.ACCOUNT_CLOUD
      ? Boolean(typeof patch.syncAcrossDevices === "boolean" ? patch.syncAcrossDevices : base.syncAcrossDevices)
      : false,
    updatedAt: new Date().toISOString()
  });

  if (next.mode === MEMORY_CONSENT_MODES.OFF) {
    next.saveDialogueSummaries = false;
    next.savePhilosophicalPositions = false;
    next.saveFullTranscripts = false;
    next.usePriorMemoryInDialogues = false;
    next.sendPriorContextToLlm = false;
    next.syncAcrossDevices = false;
  }

  const event = createConsentEvent(next, patch.action || "update_preferences", actorScope);
  next.latestConsentEventId = event.consentEventId;
  return { preferences: next, consentEvent: event };
}

export function revokeMemoryUse(currentPrefs, actorScope = "local_device") {
  return updateMemoryPreferences(
    currentPrefs,
    {
      mode: currentPrefs?.mode === MEMORY_CONSENT_MODES.OFF ? MEMORY_CONSENT_MODES.OFF : currentPrefs?.mode || MEMORY_CONSENT_MODES.LOCAL_ONLY,
      usePriorMemoryInDialogues: false,
      sendPriorContextToLlm: false,
      action: "revoke_memory_use"
    },
    actorScope
  );
}

export function canPersistEpisodic(prefs) {
  return Boolean(prefs && prefs.mode !== MEMORY_CONSENT_MODES.OFF && prefs.saveDialogueSummaries);
}

export function canPersistSemantic(prefs) {
  return Boolean(prefs && prefs.mode !== MEMORY_CONSENT_MODES.OFF && prefs.savePhilosophicalPositions);
}

export function canPersistFullTranscript(prefs) {
  return Boolean(prefs && prefs.mode !== MEMORY_CONSENT_MODES.OFF && prefs.saveFullTranscripts);
}

export function canRetrieveForDialogue(prefs, sessionOverride = null) {
  if (sessionOverride === false) return false;
  return Boolean(prefs && prefs.mode !== MEMORY_CONSENT_MODES.OFF && prefs.usePriorMemoryInDialogues);
}

export function canSendMemoryToLlm(prefs, privacyMode = "full_local") {
  if (privacyMode === "full_local" || privacyMode === "semantic_local") return false;
  return Boolean(prefs && prefs.mode !== MEMORY_CONSENT_MODES.OFF && prefs.usePriorMemoryInDialogues && prefs.sendPriorContextToLlm);
}

export function canSyncToCloud(prefs, authContext = null) {
  if (!prefs || prefs.mode !== MEMORY_CONSENT_MODES.ACCOUNT_CLOUD || !prefs.syncAcrossDevices) return false;
  return Boolean(authContext && authContext.authenticated === true && authContext.accountId);
}
