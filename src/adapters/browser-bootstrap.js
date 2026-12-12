/**
 * Browser Application Bootstrap & Global Event Binding Module
 * (Frontend Modularization Phase 4C — Aşama 5).
 *
 * Centralizes single-init application boot, static chrome/modal event
 * bindings, keyboard shortcuts (Escape & 1-4 dialogue selection),
 * Concept/Scientific Lab initialization, and `window.__socratestTestApi`
 * exposure with strict duplicate-listener prevention.
 */

export function createBrowserBootstrap({
  state,
  sade,
  s06Memory,
  win = typeof window !== "undefined" ? window : null,
  doc = typeof document !== "undefined" ? document : null,
  labs = {},
  navigation = {},
  actions = {},
  renderers = {}
} = {}) {
  let initialized = false;

  function initApp() {
    if (initialized) return false;
    initialized = true;

    actions.loadStorage?.();
    actions.probeBackendSecurityConfig?.();
    actions.updateThemeIcon?.();

    const byId = (id) => (doc ? doc.getElementById(id) : null);

    byId("brandHomeBtn")?.addEventListener("click", () => {
      if (typeof navigation.requestSafeNavigationToHome === "function") navigation.requestSafeNavigationToHome({ trigger: "brandHomeBtn" });
    });

    navigation.initSessionSafetyAndStickyHeader?.();

    byId("themeToggleBtn")?.addEventListener("click", actions.toggleTheme);
    byId("openReasoningBtn")?.addEventListener("click", actions.openReasoningDrawer);
    byId("closeReasoningBtn")?.addEventListener("click", actions.closeReasoningDrawer);
    byId("reasoningBackdrop")?.addEventListener("click", actions.closeReasoningDrawer);

    byId("openHistoryBtn")?.addEventListener("click", actions.openHistoryModal);
    byId("closeHistoryBtn")?.addEventListener("click", actions.closeHistoryModal);
    byId("historyBackdrop")?.addEventListener("click", actions.closeHistoryModal);

    // P1-1: Bind Sprint 06 Journey / Evolution / Memory modals unconditionally for all users
    s06Memory.bindEvents();

    // P1-2: Accessible mobile navigation menu (<640px)
    const { close: closeMobileNavMenu } = navigation.bindMobileNavMenu
      ? navigation.bindMobileNavMenu({
          doc,
          onAction: (act) => {
            if (act === "reasoning") actions.openReasoningDrawer?.();
            else if (act === "journey") s06Memory.openModal("journeyModal");
            else if (act === "evolution") s06Memory.openModal("evolutionModal");
            else if (act === "memory") s06Memory.openModal("memoryModal");
            else if (act === "archive") actions.openHistoryModal?.();
            else if (act === "theme") actions.toggleTheme?.();
          }
        })
      : { close: () => {} };

    // Guided Concept Laboratory (Phase 4A controller)
    const conceptLabController = labs.createConceptLabController();
    const openConceptLab = () => conceptLabController.openConceptLab();
    const closeConceptLab = () => conceptLabController.closeConceptLab();

    if (win) {
      win.__socratestOpenConceptLab = openConceptLab;
      win.__socratestCloseConceptLab = closeConceptLab;
      win.__socratestTestApi = {
        getState: () => state,
        sade,
        s06Memory,
        startDialogue: actions.startDialogueFlow,
        handleSelectOption: actions.handleSelectOption,
        handleSubmitCustomAnswer: actions.handleSubmitCustomAnswer,
        openOmegaDraftPreview: actions.openOmegaDraftPreview,
        confirmOmegaDraftAndSubmit: actions.confirmOmegaDraftAndSubmit,
        handleStepBack: actions.handleStepBack,
        enableDevMode: actions.enableDevMode,
        disableDevMode: actions.disableDevMode,
        openConceptLab,
        closeConceptLab,
        setEngineMode: actions.setEngineMode,
        setPrivacyMode: actions.setPrivacyMode,
        openPhilosopherModal: actions.openPhilosopherModal,
        openArenaDuel: actions.openArenaDuel,
        closeArenaDuel: actions.closeArenaDuel,
        submitArenaDuelArgument: actions.submitArenaDuelArgument,
        setArenaDuelTextConsent: actions.setArenaDuelTextConsent,
        sendArenaDuelFeedback: actions.sendArenaDuelFeedback,
        updateArenaDuelFeedbackDraft: actions.updateArenaDuelFeedbackDraft,
        saveArenaDuelFeedbackReason: actions.saveArenaDuelFeedbackReason,
        deleteArenaDuelFeedbackReason: actions.deleteArenaDuelFeedbackReason,
        requestArenaDuelReflectiveReview: actions.requestArenaDuelReflectiveReview,
        uploadArenaDuelTurnIfConsented: actions.uploadArenaDuelTurnIfConsented,
        withdrawArenaDuelTextData: actions.withdrawArenaDuelTextData,
        renderApp: renderers.render,
        goHome: () => { state.view = "welcome"; renderers.render?.(); },
        renderWelcome: renderers.renderWelcome,
        getCurrentNavigationGuardState: navigation.getCurrentNavigationGuardState,
        syncSessionCheckpointNow: navigation.syncSessionCheckpointNow,
        getAvailableRecoveryCheckpoint: navigation.getAvailableRecoveryCheckpoint,
        restoreSessionCheckpoint: navigation.restoreSessionCheckpoint,
        clearAllSessionCheckpoints: navigation.clearAllSessionCheckpoints,
        requestSafeNavigationToHome: navigation.requestSafeNavigationToHome,
        renderDialogue: renderers.renderDialogue,
        getMaxStages: actions.getMaxStages,
        saveArchiveToStorage: actions.saveArchiveToStorage,
        renderReasoningDrawer: renderers.renderReasoningDrawer,
        finishDialogue: actions.finishDialogue,
        triggerAdaptiveDeepening: actions.triggerAdaptiveDeepening,
        handleCustomAnswerIntent: actions.handleCustomAnswerIntent
      };
    }

    const openSciBtn = byId("openScientificLabBtn");
    const closeSciBtn = byId("closeScientificLabBtn");
    const sciModal = byId("scientificLabModal");
    if (openSciBtn && sciModal) {
      openSciBtn.addEventListener("click", () => {
        if (!state.devMode) return;
        labs.renderScientificLab?.();
        sciModal.classList.remove("hidden");
        sciModal.classList.add("flex");
      });
    }
    if (closeSciBtn && sciModal) {
      closeSciBtn.addEventListener("click", () => {
        sciModal.classList.add("hidden");
        sciModal.classList.remove("flex");
      });
    }

    byId("openConceptLabBtn")?.addEventListener("click", openConceptLab);
    byId("closeConceptLabBtn")?.addEventListener("click", closeConceptLab);
    byId("conceptLabCloseFooterBtn")?.addEventListener("click", closeConceptLab);
    byId("conceptLabBackdrop")?.addEventListener("click", closeConceptLab);
    byId("conceptLabAdvancedToggle")?.addEventListener("change", (e) => {
      conceptLabController.setAdvancedView(Boolean(e.target.checked));
    });

    actions.syncDevModeUi?.();

    byId("closePhilosopherBtn")?.addEventListener("click", actions.closePhilosopherModal);
    byId("philosopherBackdrop")?.addEventListener("click", actions.closePhilosopherModal);
    byId("clearHistoryBtn")?.addEventListener("click", () => {
      state.savedArchive = [];
      actions.saveArchiveToStorage?.();
      renderers.renderHistoryModal?.();
      actions.showToast?.("Diyalog arşivi temizlendi.");
    });

    if (doc && typeof doc.addEventListener === "function") {
      doc.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          if (navigation.handleEscapeIfOpen?.()) {
            return;
          }
          if (state.pendingOmegaDraft) {
            actions.cancelOmegaDraft?.();
            return;
          }
          closeMobileNavMenu();
          actions.closeReasoningDrawer?.();
          actions.closeHistoryModal?.();
          actions.closePhilosopherModal?.();
          closeConceptLab();
          s06Memory.closeAllModals();
          return;
        }
        const activeTag = doc.activeElement ? doc.activeElement.tagName : "";
        if (activeTag === "TEXTAREA" || activeTag === "INPUT") return;
        if (state.view === "dialogue" && !state.isLoading && state.currentNode && ["1", "2", "3", "4"].includes(e.key)) {
          const idx = parseInt(e.key, 10) - 1;
          if (idx < state.currentNode.options.length) {
            actions.handleSelectOption?.(idx);
          }
        }
      });
    }

    renderers.render?.();
    renderers.renderReasoningDrawer?.();
    return true;
  }

  return { initApp };
}
