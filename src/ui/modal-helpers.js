/**
 * SocraTest Frontend Modularization — Phase 2
 * Shared modal/drawer visibility, focus management, and stale-async response guards.
 *
 * Stateless utilities: does not own application `state`.
 */

export function isModalOpen(modalEl) {
  return Boolean(modalEl && modalEl.classList && !modalEl.classList.contains("hidden"));
}

export function openModalElement(modalEl, { focusTargetEl = null, onRefreshIcons = null } = {}) {
  if (!modalEl || !modalEl.classList) return false;
  modalEl.classList.remove("hidden");
  if (focusTargetEl && typeof focusTargetEl.focus === "function") {
    focusTargetEl.focus();
  }
  if (typeof onRefreshIcons === "function") {
    onRefreshIcons();
  }
  return true;
}

export function closeModalElement(modalEl, { restoreFocusEl = null } = {}) {
  if (modalEl && modalEl.classList) {
    modalEl.classList.add("hidden");
  }
  if (restoreFocusEl && typeof restoreFocusEl.focus === "function") {
    restoreFocusEl.focus();
  }
}

/**
 * Monotonic request-token guard for modals with asynchronous fetches.
 * Ensures a late async response can never mutate or reopen a modal
 * that was closed or switched to another entity.
 */
export function createAsyncModalGuard() {
  let activeSeq = 0;
  return {
    begin() {
      activeSeq += 1;
      return activeSeq;
    },
    invalidate() {
      activeSeq += 1;
      return activeSeq;
    },
    isCurrent(seq, modalEl = null) {
      if (seq !== activeSeq) return false;
      if (modalEl && !isModalOpen(modalEl)) return false;
      return true;
    },
    getSeq() {
      return activeSeq;
    }
  };
}
