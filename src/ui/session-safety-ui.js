/**
 * SocraTest Frontend Modularization — Phase 1
 * Lightweight DOM binding helpers for Sprint 22.3.1 session-safety & navigation guard.
 *
 * Keeps core checkpoint/guard logic in `src/experience/session-safety.js` and
 * application state ownership in `index.html` without introducing split-brain state.
 */

export function collectUnsavedDraftText(doc, state) {
  if (!doc) return "";
  const customInput = doc.getElementById("customAnswerInput");
  const duelInput = doc.getElementById("arenaDuelInput");
  const manualInput = doc.getElementById("manualTopicInput");
  const feedbackTextarea = typeof doc.querySelector === "function"
    ? doc.querySelector(".arena-duel-fb-reason-input, [data-feedback-reason-input]")
    : null;
  return [
    customInput && customInput.value ? customInput.value.trim() : "",
    duelInput && duelInput.value ? duelInput.value.trim() : "",
    state && state.manualBoxOpen && manualInput && manualInput.value ? manualInput.value.trim() : "",
    feedbackTextarea && feedbackTextarea.value ? feedbackTextarea.value.trim() : ""
  ].find(Boolean) || "";
}

export function bindNavGuardModalButtons(doc, { getPendingAction, closeModal } = {}) {
  if (!doc) return;
  const trigger = (mode, restoreFocus) => {
    const pending = typeof getPendingAction === "function" ? getPendingAction() : null;
    if (typeof closeModal === "function") closeModal({ restoreFocus });
    if (typeof pending === "function") pending({ mode });
  };
  doc.getElementById("navGuardContinueBtn")?.addEventListener("click", () => trigger("continue", true));
  doc.getElementById("navGuardBackdrop")?.addEventListener("click", () => trigger("continue", true));
  doc.getElementById("navGuardSaveLeaveBtn")?.addEventListener("click", () => trigger("save_and_leave", false));
  doc.getElementById("navGuardDiscardLeaveBtn")?.addEventListener("click", () => trigger("discard", false));
}
