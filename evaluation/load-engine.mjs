import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import * as browserAdapter from "../src/adapters/browser-engine.js";

/**
 * Loads the real browser-side Socratest engine from index.html in an isolated
 * Node vm context wired to the REAL src/adapters/browser-engine.js (and src/core/*)
 * so tests and evaluation execute the exact production module graph.
 */
export function loadSocratestBrowserEngine(repoRoot, options = {}) {
  const htmlPath = path.join(repoRoot, "index.html");
  const html = fs.readFileSync(htmlPath, "utf8");
  const scripts = [...html.matchAll(/<script(?:\s+type="module")?>([\s\S]*?)<\/script>/g)];
  if (!scripts.length) throw new Error("index.html içinde ana <script> bloğu bulunamadı.");
  let mainScript = scripts[scripts.length - 1][1];

  // Replace static ES import of ./src/adapters/browser-engine.js with destructuring from the real imported module
  mainScript = mainScript.replace(
    /import\s*\{([\s\S]*?)\}\s*from\s*["']\.\/src\/adapters\/browser-engine\.js["'];/,
    (_, specifiers) => {
      const bindings = specifiers
        .split(",")
        .map(s => s.trim())
        .filter(Boolean)
        .map(s => {
          const m = s.match(/^(\w+)\s+as\s+(\w+)$/);
          return m ? `${m[1]}: ${m[2]}` : s;
        })
        .join(", ");
      return `const { ${bindings} } = __browserAdapter;`;
    }
  );

  const storage = new Map();
  const sessStorage = new Map();
  const makeStore = (map) => ({
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  });

  const noopEl = () => ({
    innerHTML: "",
    textContent: "",
    value: "",
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {},
    querySelectorAll: () => [],
    querySelector: () => null,
    getAttribute: () => null,
    setAttribute() {},
    focus() {}
  });

  const elementsById = new Map();
  const getOrCreateEl = (id) => {
    if (!elementsById.has(id)) elementsById.set(id, noopEl());
    return elementsById.get(id);
  };

  const sandbox = {
    ...(typeof options.fetch === "function" ? { fetch: options.fetch } : {}),
    __browserAdapter: browserAdapter,
    console,
    Math,
    Date,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    TypeError,
    Set,
    Map,
    URL,
    URLSearchParams,
    AbortController,
    structuredClone,
    setTimeout,
    clearTimeout,
    localStorage: makeStore(storage),
    sessionStorage: makeStore(sessStorage),
    window: {
      location: { protocol: "file:", origin: "null", search: "", href: "file:///index.html" },
      scrollTo() {},
      history: { replaceState() {} },
      lucide: { createIcons() {} }
    },
    document: {
      documentElement: { classList: { add() {}, remove() {}, toggle() {} } },
      getElementById: (id) => getOrCreateEl(id),
      addEventListener() {},
      activeElement: null,
      createElement: () => ({ ...noopEl(), style: {}, select() {} }),
      body: { appendChild() {}, removeChild() {} },
      execCommand: () => true
    },
    navigator: {}
  };

  vm.createContext(sandbox);
  vm.runInContext(
    `${mainScript}
    globalThis.__socratestExports = {
      sade, syncSadeState, escapeHtml, safeUrl, handleCustomAnswerIntent, submitCustomWithoutFormal, confirmOmegaDraftAndSubmit, cancelOmegaDraft, openOmegaDraftPreview, enrichOmegaDraftWithGemini, setPrivacyMode, canReachBackend, fetchAIMatchedPhilosophers, runPhilosopherArena, openPhilosopherModal, openArenaDuel, closeArenaDuel, submitArenaDuelArgument, setArenaDuelTextConsent, sendArenaDuelFeedback, updateArenaDuelFeedbackDraft, saveArenaDuelFeedbackReason, deleteArenaDuelFeedbackReason, requestArenaDuelReflectiveReview, uploadArenaDuelTurnIfConsented, withdrawArenaDuelTextData, probeBackendSecurityConfig, getTurnstileTokenPayload, acquireFreshTurnstileToken, ensureTurnstileWidget, requestHybridNode,
      AXES, AXIOM_LABELS, CONTRADICTION_RULES, TAXONOMY_META, DIALOGUE_MODES,
      OPENING_DILEMMAS, PHILOSOPHERS_POOL, PHILOSOPHICAL_CORPUS, ARCHETYPES, state,
      createEmptyPoleWeights, getAxisProfile, detectLocalFallacy, analyzeLocalCustomAnswer,
      applyChoiceEffects, detectTensions, computeConsistencyReport, computeConsistencyScore,
      computeArchetype, getRelevantCorpusWorks, buildLocalArenaCritiques,
      buildOmegaPropositionDraft, splitIntoClaims, buildOmegaClaimDrafts,
      updateConfirmedPropositionScope, removeConfirmedProposition, evaluateConfirmedPropositions,
      getMaxStages, getStageMeta, startDialogueFlow, handleSelectOption, handleSubmitCustomAnswer,
      handleStepBack, finishDialogue, triggerAdaptiveDeepening, saveArchiveToStorage, loadStorage,
      renderWelcome, renderDialogue, renderResult, renderReasoningDrawer, renderHistoryModal
    };`,
    sandbox
  );

  return { exports: sandbox.__socratestExports, storage, sessStorage, document: sandbox.document, window: sandbox.window };
}
