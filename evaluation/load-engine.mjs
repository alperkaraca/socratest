import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

/**
 * Loads the real browser-side Socratest engine from index.html in an isolated
 * Node vm context (no DOM mutation required) so tests and evaluation run directly
 * against the actual production script without duplicating logic.
 */
export function loadSocratestBrowserEngine(repoRoot) {
  const htmlPath = path.join(repoRoot, "index.html");
  const html = fs.readFileSync(htmlPath, "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if (!scripts.length) throw new Error("index.html içinde ana <script> bloğu bulunamadı.");
  const mainScript = scripts[scripts.length - 1][1];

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
    setAttribute() {},
    focus() {}
  });

  const sandbox = {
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
    Set,
    Map,
    URL,
    URLSearchParams,
    AbortController,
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
      getElementById: () => noopEl(),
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
      AXES, AXIOM_LABELS, CONTRADICTION_RULES, TAXONOMY_META, DIALOGUE_MODES,
      OPENING_DILEMMAS, PHILOSOPHERS_POOL, PHILOSOPHICAL_CORPUS, state,
      createEmptyPoleWeights, getAxisProfile, detectLocalFallacy, analyzeLocalCustomAnswer,
      applyChoiceEffects, detectTensions, computeConsistencyReport, computeConsistencyScore,
      computeArchetype, getRelevantCorpusWorks, buildLocalArenaCritiques,
      buildOmegaPropositionDraft, splitIntoClaims, buildOmegaClaimDrafts, updateConfirmedPropositionScope, PHILOSOPHICAL_CORPUS, ARCHETYPES, evaluateConfirmedPropositions, startDialogueFlow, handleSelectOption, handleStepBack, finishDialogue,
      saveArchiveToStorage, loadStorage, renderWelcome, renderDialogue, renderResult, renderHistoryModal
    };`,
    sandbox
  );

  return { exports: sandbox.__socratestExports, storage, sessStorage };
}
