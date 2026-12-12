/**
 * Navigation Guard Controller Module
 * (Frontend Modularization Phase 4C — Aşama 3).
 *
 * Manages beforeunload protection, popstate history guard, Save & Leave
 * storage verification, Navigation Guard modal lifecycle & focus restoration,
 * Escape dismissal, and single-binding listener safety via explicit
 * dependencies. Reuses existing `evaluateNavigationGuard()`,
 * `collectUnsavedDraftText()`, `bindNavGuardModalButtons()`, and
 * `bindStickyHeaderScroll()`.
 */

import { populateNavGuardModalContent } from "../ui/session-recovery-view.js";

export function createNavigationGuardController({
  state,
  win = typeof window !== "undefined" ? window : null,
  doc = typeof document !== "undefined" ? document : null,
  storage = {},
  safety = {},
  ui = {},
  callbacks = {}
} = {}) {
  const {
    getSessionStorageSafe = () => null,
    getLocalStorageSafe = () => null
  } = storage;

  const {
    SESSION_CHECKPOINT_SESSION_KEY,
    SESSION_CHECKPOINT_PERSISTENT_KEY,
    evaluateNavigationGuard,
    saveSessionCheckpoint,
    clearSessionCheckpoint
  } = safety;

  const {
    collectUnsavedDraftText,
    bindNavGuardModalButtons,
    bindStickyHeaderScroll,
    refreshIcons = () => {}
  } = ui;

  const {
    buildCheckpointStateSnapshot = () => ({ ...state }),
    clearAllSessionCheckpoints = () => {},
    clearResultRevealTimers = () => {},
    cancelActiveSemanticRequest = () => {},
    invalidateActiveArenaDuelRequest = () => {},
    render = () => {},
    showToast = () => {}
  } = callbacks;

  let navGuardPendingAction = null;
  let navGuardTriggerEl = null;
  let navGuardHistoryArmed = false;
  let navGuardIgnoreNextPop = false;
  let beforeUnloadBound = false;
  let initialized = false;

  function getCurrentNavigationGuardState() {
    return evaluateNavigationGuard({
      ...state,
      unsavedDraftText: collectUnsavedDraftText(doc, state)
    });
  }

  function handleBeforeUnloadEvent(event) {
    const guard = getCurrentNavigationGuardState();
    if (!guard.shouldWarn) return;
    event.preventDefault();
    event.returnValue = "";
  }

  function updateBeforeUnloadBinding() {
    const guard = getCurrentNavigationGuardState();
    if (guard.shouldWarn && !beforeUnloadBound) {
      if (win && typeof win.addEventListener === "function") {
        win.addEventListener("beforeunload", handleBeforeUnloadEvent);
        beforeUnloadBound = true;
      }
    } else if (!guard.shouldWarn && beforeUnloadBound) {
      if (win && typeof win.removeEventListener === "function") {
        win.removeEventListener("beforeunload", handleBeforeUnloadEvent);
      }
      beforeUnloadBound = false;
    }
  }

  function armProtectedHistoryEntryIfNeeded() {
    const guard = getCurrentNavigationGuardState();
    if (guard.shouldWarn && !navGuardHistoryArmed) {
      try {
        if (win?.history && typeof win.history.pushState === "function") {
          win.history.pushState({ socratestGuard: true, view: state.view }, "");
          navGuardHistoryArmed = true;
        }
      } catch (_) {}
    } else if (!guard.shouldWarn && navGuardHistoryArmed && state.view === "welcome") {
      navGuardHistoryArmed = false;
    }
  }

  function openNavGuardModal(guard, onLeaveConfirmed) {
    const modal = doc ? doc.getElementById("navGuardModal") : null;
    if (!modal) {
      onLeaveConfirmed({ mode: "discard" });
      return;
    }
    navGuardTriggerEl = doc.activeElement || null;
    navGuardPendingAction = onLeaveConfirmed;
    populateNavGuardModalContent({ doc, guard });
    modal.classList.remove("hidden");
    refreshIcons();
    const continueBtn = doc.getElementById("navGuardContinueBtn");
    if (continueBtn && typeof continueBtn.focus === "function") continueBtn.focus();
  }

  function closeNavGuardModal({ restoreFocus = true } = {}) {
    const modal = doc ? doc.getElementById("navGuardModal") : null;
    if (modal) modal.classList.add("hidden");
    navGuardPendingAction = null;
    if (restoreFocus && navGuardTriggerEl && typeof navGuardTriggerEl.focus === "function") {
      navGuardTriggerEl.focus();
    }
    navGuardTriggerEl = null;
  }

  function handleEscapeIfOpen() {
    const navGuardEl = doc ? doc.getElementById("navGuardModal") : null;
    if (navGuardEl && !navGuardEl.classList.contains("hidden")) {
      const pending = navGuardPendingAction;
      closeNavGuardModal({ restoreFocus: true });
      if (pending) pending({ mode: "continue" });
      return true;
    }
    return false;
  }

  function executeHomeNavigation({ clearCheckpoints = false } = {}) {
    state.sessionEpoch = (Number(state.sessionEpoch) || 0) + 1;
    state.semanticRequestSeq = (Number(state.semanticRequestSeq) || 0) + 1;
    clearResultRevealTimers();
    cancelActiveSemanticRequest();
    invalidateActiveArenaDuelRequest();
    if (clearCheckpoints) {
      clearAllSessionCheckpoints();
    } else {
      const ss = getSessionStorageSafe();
      if (ss) clearSessionCheckpoint(ss, SESSION_CHECKPOINT_SESSION_KEY);
    }
    state.view = "welcome";
    state.isLoading = false;
    navGuardHistoryArmed = false;
    render();
    if (win && typeof win.scrollTo === "function") {
      win.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function requestSafeNavigationToHome({ trigger = "button" } = {}) {
    const guard = getCurrentNavigationGuardState();
    if (!guard.shouldWarn) {
      executeHomeNavigation({ clearCheckpoints: false });
      return { guarded: false };
    }

    openNavGuardModal(guard, ({ mode }) => {
      if (mode === "continue") {
        if (trigger === "popstate" && !navGuardHistoryArmed) {
          try {
            if (win?.history && typeof win.history.pushState === "function") {
              win.history.pushState({ socratestGuard: true, view: state.view }, "");
              navGuardHistoryArmed = true;
            }
          } catch (_) {}
        }
        return;
      }
      if (mode === "save_and_leave") {
        const ls = getLocalStorageSafe();
        const saved = ls
          ? saveSessionCheckpoint(ls, buildCheckpointStateSnapshot(), SESSION_CHECKPOINT_PERSISTENT_KEY, { storageScope: "persistent" })
          : { ok: false, verified: false, reason: "storage_unavailable" };
        if (!saved.ok || !saved.verified) {
          showToast("Oturum bu cihaza kaydedilemedi (tarayıcı depolaması kısıtlı olabilir). Diyalogda kalındı.");
          return;
        }
        executeHomeNavigation({ clearCheckpoints: false });
        showToast("Oturum bu cihaza güvenle kaydedildi. İstediğinde devam edebilirsin.");
        return;
      }
      executeHomeNavigation({ clearCheckpoints: true });
    });
    return { guarded: true, guard };
  }

  function initSessionSafetyAndStickyHeader() {
    if (initialized) return;
    initialized = true;
    bindNavGuardModalButtons(doc, {
      getPendingAction: () => navGuardPendingAction,
      closeModal: closeNavGuardModal
    });
    if (win && typeof win.addEventListener === "function") {
      win.addEventListener("popstate", () => {
        if (navGuardIgnoreNextPop) {
          navGuardIgnoreNextPop = false;
          return;
        }
        navGuardHistoryArmed = false;
        const guard = getCurrentNavigationGuardState();
        if (guard.shouldWarn) {
          requestSafeNavigationToHome({ trigger: "popstate" });
        } else if (state.view !== "welcome") {
          executeHomeNavigation({ clearCheckpoints: false });
        }
      });
      bindStickyHeaderScroll({ win, doc });
    }
  }

  return {
    getCurrentNavigationGuardState,
    handleBeforeUnloadEvent,
    updateBeforeUnloadBinding,
    armProtectedHistoryEntryIfNeeded,
    openNavGuardModal,
    closeNavGuardModal,
    handleEscapeIfOpen,
    executeHomeNavigation,
    requestSafeNavigationToHome,
    initSessionSafetyAndStickyHeader
  };
}
