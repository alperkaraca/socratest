/**
 * Guided Dialogue Preference & Follow-Up Controls Module
 * (Frontend Modularization Phase 3A).
 * Pure markup builders + DOM/storage binding helpers; never owns application state.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function formatGuidedPreferenceMemoryStatus({
  rememberedGuidedPreference = null,
  guidedPreferenceLabel = () => ""
} = {}) {
  const label = guidedPreferenceLabel(rememberedGuidedPreference);
  return label ? `Sonraki sade diyaloglar için hatırlanan tercih · ${label}` : "";
}

export function buildGuidedPreferenceMemoryMarkup({
  canRemember = false,
  currentGuidedPreference = null,
  rememberedGuidedPreference = null,
  statusText = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  return `
        <div class="my-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style="color: var(--ink-secondary);">
          ${canRemember ? `
            <button id="rememberGuidedPreference" type="button" class="btn-ghost rounded-full px-3 py-2"
              ${currentGuidedPreference ? "" : "hidden"}>Bu tercihi tarayıcıda hatırla</button>
          ` : ""}
          <span id="guidedPreferenceStatus" role="status">${escapeHtml(statusText)}</span>
          <button id="resetGuidedPreference" type="button" class="btn-ghost rounded-full px-3 py-2"
            ${rememberedGuidedPreference ? "" : "hidden"}>Tercihi sıfırla</button>
        </div>
      `;
}

export function updateGuidedPreferenceMemoryDom(container, {
  currentGuidedPreference = null,
  rememberedGuidedPreference = null,
  message = ""
} = {}) {
  if (!container) return;
  const remember = container.querySelector("#rememberGuidedPreference");
  const reset = container.querySelector("#resetGuidedPreference");
  if (remember) {
    remember.hidden = !currentGuidedPreference || currentGuidedPreference === rememberedGuidedPreference;
  }
  if (reset) {
    reset.hidden = !rememberedGuidedPreference;
  }
  const status = container.querySelector("#guidedPreferenceStatus");
  if (status) {
    status.textContent = message;
  }
}

export function bindGuidedPreferenceMemoryControls(container, {
  getCurrentPreference = () => null,
  getRememberedPreference = () => null,
  onRemember = () => {},
  onReset = () => {},
  guidedPreferenceLabel = () => "",
  storageKey = "",
  storage = null,
  doc = typeof document !== "undefined" ? document : null
} = {}) {
  if (!container) return;
  const remember = container.querySelector("#rememberGuidedPreference");
  const reset = container.querySelector("#resetGuidedPreference");

  const syncUi = (customMessage) => {
    const remembered = getRememberedPreference();
    const message = customMessage !== undefined
      ? customMessage
      : formatGuidedPreferenceMemoryStatus({ rememberedGuidedPreference: remembered, guidedPreferenceLabel });
    updateGuidedPreferenceMemoryDom(container, {
      currentGuidedPreference: getCurrentPreference(),
      rememberedGuidedPreference: remembered,
      message
    });
  };

  remember?.addEventListener("click", () => {
    const preference = getCurrentPreference();
    if (!guidedPreferenceLabel(preference)) return;
    try {
      storage.setItem(storageKey, preference);
    } catch {
      syncUi("Tarayıcı bu tercihi saklayamadı.");
      return;
    }
    onRemember(preference);
    syncUi();
    if (doc && remember === doc.activeElement) reset?.focus();
  });

  reset?.addEventListener("click", () => {
    try {
      storage.removeItem(storageKey);
    } catch {
      syncUi("Tarayıcı kaydedilen tercihi silemedi.");
      return;
    }
    onReset();
    syncUi("Hatırlanan tercih sıfırlandı.");
    if (doc && reset === doc.activeElement) {
      const focusTarget = remember && !remember.hidden
        ? remember
        : container.querySelector("#startGuidedBtn, [data-guided-preference]:enabled, #customAnswerInput");
      focusTarget?.focus();
    }
  });

  syncUi();
}

export function buildGuidedFollowUpControlsMarkup({
  node = null,
  preferences = [],
  askedQuestions = [],
  pickNonRepeatingQuestion = (candidates) => candidates?.[0] || "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  const variants = node?.guidedBase?.variants;
  if (!variants) return "";
  return `
        <div class="mt-4 flex flex-wrap gap-2" role="group" aria-label="Takip sorusunu uyarlama">
          ${(preferences || []).map(({ id, label }) => `
            <button type="button" class="btn-ghost rounded-full px-3 py-2 text-xs sm:text-sm font-semibold disabled:opacity-50"
              data-guided-preference="${escapeHtml(id)}" aria-pressed="${node.guidedPreference === id}"
              ${node.guidedPreference !== id && pickNonRepeatingQuestion([variants[id].question], askedQuestions) !== variants[id].question ? "disabled" : ""}>
              ${escapeHtml(label)}
            </button>
          `).join("")}
        </div>
      `;
}

export function applyGuidedFollowUpPreferenceSelection(container, button, {
  isDialogueView = false,
  isLoading = false,
  currentNode = null,
  getAskedQuestions = () => [],
  pickNonRepeatingQuestion = (candidates) => candidates?.[0] || "",
  onUpdateNode = () => {},
  onUpdateMemoryUi = () => {}
} = {}) {
  const base = currentNode?.guidedBase;
  const id = button?.dataset?.guidedPreference;
  if (!isDialogueView || isLoading || !button?.isConnected || !base?.variants || !Object.hasOwn(base.variants, id)) {
    return false;
  }
  const preference = currentNode.guidedPreference === id ? null : id;
  const variant = preference ? base.variants[preference] : base;
  if (pickNonRepeatingQuestion([variant.question], getAskedQuestions()) !== variant.question) {
    return false;
  }

  // Keep the answer draft and the original grounds while rephrasing the current question.
  const adaptiveFollowUp = { ...base, ...variant };
  const nextNode = { ...currentNode, question: variant.question, adaptiveFollowUp, guidedPreference: preference };
  onUpdateNode(nextNode);

  const questionEl = container?.querySelector("#guidedQuestion");
  if (questionEl) questionEl.textContent = variant.question;
  const explanationEl = container?.querySelector("#guidedFollowUpExplanation");
  if (explanationEl) explanationEl.textContent = variant.explanation;
  const exampleEl = container?.querySelector("#guidedFollowUpExample");
  if (exampleEl) {
    exampleEl.textContent = variant.hint || "";
    exampleEl.hidden = !variant.hint;
  }

  onUpdateMemoryUi(container);

  const asked = getAskedQuestions();
  for (const choice of container?.querySelectorAll("[data-guided-preference]") || []) {
    const active = choice.dataset.guidedPreference === preference;
    const question = base.variants[choice.dataset.guidedPreference].question;
    choice.setAttribute("aria-pressed", String(active));
    choice.disabled = !active && pickNonRepeatingQuestion([question], asked) !== question;
  }
  return true;
}
