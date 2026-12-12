import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildWelcomeViewMarkup,
  buildFollowUpFeedbackMarkup,
  buildDialogueReasoningProfileMarkup,
  formatGuidedPreferenceMemoryStatus,
  buildGuidedPreferenceMemoryMarkup,
  bindGuidedPreferenceMemoryControls,
  buildGuidedFollowUpControlsMarkup,
  applyGuidedFollowUpPreferenceSelection,
  buildDialogueStepperMarkup,
  buildDialogueLoadingMarkup,
  buildDialogueReflectionMarkup,
  buildOmegaDraftReviewMarkup,
  buildDialogueViewMarkup,
  buildAuditableRelations,
  buildRelationsInspectorMarkup,
  buildArgumentMapMarkup,
  buildTranscriptListMarkup,
  buildPortraitHeroMarkup,
  buildArenaQuickEntryMarkup,
  buildAdaptiveDeepeningCardMarkup,
  buildClaimWithVoiceMarkup,
  buildMaieuticSynthesisMarkup,
  buildPrinciplesAndTensionsMarkup,
  buildFinalQuestionMarkup,
  buildPhilosophicalAffinitiesMarkup,
  buildExplorationQuestionsMarkup,
  buildJourneyLineageMarkup,
  buildDevPortraitInspectorMarkup,
  buildHonestSpectrumBarsMarkup,
  buildAxiomPillsMarkup,
  buildElenchusNoteMarkup,
  buildDetailedAnalysisMarkup,
  buildResultActionsMarkup
} from "../src/adapters/browser-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("Phase 3A-1: Welcome view respects privacy modes, devMode gating, and escapes dynamic labels", () => {
  const localHtml = buildWelcomeViewMarkup({
    openingDilemmas: [{ id: "etik", icon: "scale", domain: '<script>alert("x")</script>' }],
    dialogueModes: [{ id: "standard", icon: "compass", label: "Klasik", sub: "5 Aşama" }],
    activeModeConfig: { label: "Klasik", sub: "5 Aşama" },
    privacyMode: "full_local",
    devMode: false
  });
  assert.ok(localHtml.includes("Yerel mod: yanıtların yalnızca bu tarayıcıda işlenir."));
  assert.ok(localHtml.includes("Tamamen Yerel mod etkin"));
  assert.ok(!localHtml.includes("<script>alert("), "XSS payload must be escaped");
  assert.ok(localHtml.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
  assert.ok(!localHtml.includes("s07OpenDevKnowledgeLabBtn"), "Dev Knowledge Lab button must stay hidden when devMode=false");

  const devHtml = buildWelcomeViewMarkup({
    activeModeConfig: { label: "Klasik", sub: "5 Aşama" },
    privacyMode: "hybrid",
    devMode: true
  });
  assert.ok(devHtml.includes("Hibrit mod etkin"));
  assert.ok(devHtml.includes("s07OpenDevKnowledgeLabBtn"));
});

test("Phase 3A-2: Dialogue profile & follow-up feedback preserve sync statuses, privacy copy, and XSS escaping", () => {
  const failedFeedback = buildFollowUpFeedbackMarkup({
    node: { followUpRating: "helpful", followUpSyncStatus: "failed", sadeTurnMeta: { turn: 1 } },
    hasFeedbackPath: true,
    canReachBackend: true
  });
  assert.ok(failedFeedback.includes("Sunucuya iletilemedi"));
  assert.ok(failedFeedback.includes('aria-pressed="true"'));

  const localOnlyFeedback = buildFollowUpFeedbackMarkup({
    node: { followUpRating: "unhelpful", sadeTurnMeta: { turn: 1 } },
    hasFeedbackPath: true,
    canReachBackend: false
  });
  assert.ok(localOnlyFeedback.includes("yalnızca bu cihaza kaydedildi"));

  const profileHtml = buildDialogueReasoningProfileMarkup({
    profile: [{
      label: "<b>İlke</b>",
      mixed: false,
      evidence: [
        { stage: 1, quote: '<img src=x onerror=alert(1)>' },
        { stage: 2, quote: "İkinci gerekçe" }
      ]
    }],
    hasRecurringReasons: (ev) => ev.length >= 2
  });
  assert.ok(profileHtml.includes("Bu gerekçe türünü farklı adımlarda tekrar kullandın."));
  assert.ok(!profileHtml.includes("<img src=x"), "XSS in reasoning quote must be escaped");
  assert.ok(profileHtml.includes("&lt;b&gt;İlke&lt;/b&gt;"));
});

test("Phase 3A-3: Guided preference memory & follow-up controls mutate via callbacks without owning global state", () => {
  const store = new Map();
  const storage = {
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k)
  };
  let remembered = null;
  let current = "concrete";
  let focusTargetCalled = false;

  const listeners = new Map();
  const makeBtn = (id) => ({
    id,
    hidden: false,
    addEventListener: (ev, fn) => listeners.set(`${id}:${ev}`, fn),
    focus: () => { focusTargetCalled = true; }
  });
  const rememberBtn = makeBtn("rememberGuidedPreference");
  const resetBtn = makeBtn("resetGuidedPreference");
  const statusEl = { textContent: "" };
  const container = {
    querySelector: (sel) => {
      if (sel === "#rememberGuidedPreference") return rememberBtn;
      if (sel === "#resetGuidedPreference") return resetBtn;
      if (sel === "#guidedPreferenceStatus") return statusEl;
      return null;
    }
  };
  const labelFn = (id) => (id === "concrete" ? "Somut örnek" : "");

  bindGuidedPreferenceMemoryControls(container, {
    getCurrentPreference: () => current,
    getRememberedPreference: () => remembered,
    onRemember: (pref) => { remembered = pref; },
    onReset: () => { remembered = null; },
    guidedPreferenceLabel: labelFn,
    storageKey: "test_pref_key",
    storage,
    doc: { activeElement: rememberBtn }
  });

  assert.equal(rememberBtn.hidden, false);
  assert.equal(resetBtn.hidden, true);

  listeners.get("rememberGuidedPreference:click")();
  assert.equal(store.get("test_pref_key"), "concrete");
  assert.equal(remembered, "concrete");
  assert.equal(resetBtn.hidden, false);
  assert.equal(rememberBtn.hidden, true);
  assert.ok(statusEl.textContent.includes("Somut örnek"));
  assert.equal(focusTargetCalled, true);

  listeners.get("resetGuidedPreference:click")();
  assert.equal(store.has("test_pref_key"), false);
  assert.equal(remembered, null);
  assert.equal(resetBtn.hidden, true);
  assert.ok(statusEl.textContent.includes("sıfırlandı"));

  const statusFmt = formatGuidedPreferenceMemoryStatus({
    rememberedGuidedPreference: "concrete",
    guidedPreferenceLabel: labelFn
  });
  assert.ok(statusFmt.includes("Somut örnek"));

  const memMarkup = buildGuidedPreferenceMemoryMarkup({
    canRemember: true,
    currentGuidedPreference: "concrete",
    rememberedGuidedPreference: null,
    statusText: "<script>bad</script>"
  });
  assert.ok(!memMarkup.includes("<script>bad</script>"));

  const controlsHtml = buildGuidedFollowUpControlsMarkup({
    node: {
      guidedPreference: null,
      guidedBase: {
        variants: {
          concrete: { question: "Somut bir örnek verir misin?" },
          abstract: { question: "Daha genel ilke nedir?" }
        }
      }
    },
    preferences: [
      { id: "concrete", label: "Somutlaştır" },
      { id: "abstract", label: "Genelleştir" }
    ],
    askedQuestions: ["Daha genel ilke nedir?"],
    pickNonRepeatingQuestion: (cands, asked) => cands.find((c) => !asked.includes(c)) || null
  });
  assert.ok(controlsHtml.includes('data-guided-preference="concrete"'));
  assert.ok(controlsHtml.includes("disabled"), "Repeated variant question should be disabled");

  let updatedNode = null;
  const qEl = { textContent: "" };
  const expEl = { textContent: "" };
  const exEl = { textContent: "", hidden: true };
  const choiceBtn = {
    isConnected: true,
    dataset: { guidedPreference: "concrete" },
    attrs: {},
    disabled: false,
    setAttribute(k, v) { this.attrs[k] = v; }
  };
  const applyContainer = {
    querySelector: (sel) => ({ "#guidedQuestion": qEl, "#guidedFollowUpExplanation": expEl, "#guidedFollowUpExample": exEl }[sel] || null),
    querySelectorAll: () => [choiceBtn]
  };
  const applied = applyGuidedFollowUpPreferenceSelection(applyContainer, choiceBtn, {
    isDialogueView: true,
    isLoading: false,
    currentNode: {
      question: "Baz soru",
      guidedPreference: null,
      guidedBase: {
        question: "Baz soru",
        explanation: "Baz açıklama",
        variants: {
          concrete: { question: "Somut soru", explanation: "Somut açıklama", hint: "İpucu" }
        }
      }
    },
    getAskedQuestions: () => [],
    pickNonRepeatingQuestion: (cands) => cands[0],
    onUpdateNode: (n) => { updatedNode = n; },
    onUpdateMemoryUi: () => {}
  });
  assert.equal(applied, true);
  assert.equal(updatedNode.guidedPreference, "concrete");
  assert.equal(qEl.textContent, "Somut soru");
  assert.equal(exEl.hidden, false);
  assert.equal(choiceBtn.attrs["aria-pressed"], "true");
});

test("Phase 3A-4: Dialogue view renders step-back, privacy mode, Omega draft, and escapes XSS", () => {
  const loadingHtml = buildDialogueLoadingMarkup({
    stageCounterLabel: "Aşama 2 / 5",
    guidedDialogue: false,
    stepperHtml: buildDialogueStepperMarkup({
      stages: [{ roman: "I", name: "Tez" }, { roman: "II", name: "Sınama" }],
      currentStage: 2
    }),
    hasTranscript: true
  });
  assert.ok(loadingHtml.includes("Socrates ilkelerini tartıyor"));
  assert.ok(loadingHtml.includes("✓"));

  const reflHtml = buildDialogueReflectionMarkup({
    node: {
      reflection: "Yansıtma <script>evil()</script>",
      elenchusBadge: { a: "<b>İlke A</b>", b: "İlke B" }
    },
    lastFallacyNote: { name: "<img onerror=1>", explanation: "Açıklama" },
    lastFollowUpHint: { prompt: "İpucu <svg onload=1>" }
  });
  assert.ok(!reflHtml.includes("<script>evil()"));
  assert.ok(!reflHtml.includes("<img onerror=1>"));
  assert.ok(!reflHtml.includes("<svg onload=1>"));

  const draftHtml = buildOmegaDraftReviewMarkup({
    pendingOmegaDraft: {
      rawText: "Özgürlük derecelidir",
      stale: true,
      claims: [{
        quote: 'Özgürlük "dereceli" <tag>',
        scope: "genel",
        modality: "descriptive",
        negated: false,
        fuzzyCandidate: { isFuzzyCandidate: true, targetConceptLabel: "Özgürlük", context: "toplum" }
      }]
    },
    semanticLocalOnly: true
  });
  assert.ok(draftHtml.includes('id="omegaDraftReviewCard"'));
  assert.ok(draftHtml.includes('data-fuzzy-draft-card="true"'));
  assert.ok(draftHtml.includes("Metin değişti"));
  assert.ok(!draftHtml.includes("<tag>"));

  const fullDialogueHtml = buildDialogueViewMarkup({
    consistency: 92,
    activeModeStages: [{ roman: "I", name: "Tez" }, { roman: "II", name: "Sınama" }],
    dialogueMode: "standard",
    stage: 2,
    guidedDialogue: false,
    isLoading: false,
    node: {
      tag: "AŞAMA II",
      question: "Adalet nedir? <script>x</script>",
      options: [{ label: "Eşitlik", sub: "Herkese aynı pay" }]
    },
    greekLetters: ["Α"],
    privacyMode: "full_local",
    axiomsCount: 3,
    tensionsCount: 1
  });
  assert.ok(fullDialogueHtml.includes('id="stepBackBtn"'), "Step back button must appear on stage > 1");
  assert.ok(fullDialogueHtml.includes("Tamamen Yerel mod:"));
  assert.ok(!fullDialogueHtml.includes("<script>x</script>"));
});

test("Phase 3A-5: Result argument map, portrait, and sections render accurately with XSS & URL safety", () => {
  const relations = buildAuditableRelations({
    formalFindings: [{
      id: "f1",
      type: "contradicts",
      typeLabel: "Çelişki",
      propA: { id: "p1", stageLabel: "Aşama 1", quote: "<b>A</b>", scope: "genel" },
      propB: { id: "p2", stageLabel: "Aşama 2", quote: "B", scope: "genel" },
      rationale: "Aynı kapsamda çelişir"
    }],
    tensionsDetected: [{
      id: "t1",
      taxonomy: "value_tension",
      title: "Özgürlük vs Güvenlik <script>",
      a: "ax1",
      b: "ax2"
    }],
    taxonomyMeta: { value_tension: { short: "Gerilim", bg: "var(--gold-soft)", color: "var(--gold)" } },
    axiomLabels: { ax1: "Özgürlük", ax2: "Güvenlik" }
  });
  assert.equal(relations.length, 2);

  const relHtml = buildRelationsInspectorMarkup({ auditableRelations: relations, openRelationId: "f1" });
  assert.ok(relHtml.includes("revise-scope-input"));
  assert.ok(!relHtml.includes("<b>A</b>"));
  assert.ok(!relHtml.includes("<script>"));

  const mapHtml = buildArgumentMapMarkup({
    transcript: [{
      stageLabel: "Aşama 1",
      question: "Soru?",
      chosenLabel: "Yanıt <img src=x>",
      effects: { ethics: 15 },
      inferredAxioms: ["ax1"]
    }],
    safeMapIdx: 0,
    selectedStep: { stageLabel: "Aşama 1", question: "Soru?", chosenLabel: "Yanıt", effects: { ethics: 15 } },
    axes: [{ key: "ethics", neg: "Sonuççu", pos: "Ödevci" }],
    consReport: { logicalCount: 1, nuanceCount: 0 },
    auditableRelations: relations
  });
  assert.ok(mapHtml.includes("Argüman Haritası"));
  assert.ok(!mapHtml.includes("<img src=x>"));

  const transcriptHtml = buildTranscriptListMarkup({
    transcript: [{ stageLabel: "Aşama 1", question: "Q?", chosenLabel: "A", inferredAxioms: ["ax1"] }]
  });
  assert.ok(transcriptHtml.includes("Aşama 1"));

  const heroHtml = buildPortraitHeroMarkup({
    portrait: { topic: "Özgürlük", portraitTitle: "Yerel Başlık", portraitSummary: "Özet", disagreementNoticeTr: "Not" },
    hybridPortrait: { portraitTitle: "Hibrit Başlık <script>", portraitSummary: "Hibrit Özet" }
  });
  assert.ok(heroHtml.includes("SADE kanıtları · Gemini özgün sentezi"));
  assert.ok(!heroHtml.includes("<script>"));

  assert.ok(buildArenaQuickEntryMarkup().includes('id="jumpToArenaBtn"'));
  assert.equal(buildAdaptiveDeepeningCardMarkup({ adaptiveDeepeningOffer: { shouldOffer: false } }), "");
  assert.ok(buildAdaptiveDeepeningCardMarkup({
    adaptiveDeepeningOffer: { shouldOffer: true, invitationTitleTr: "Derinleş", invitationBodyTr: "Gövde", buttonLabelTr: "Devam" }
  }).includes('id="adaptiveDeepeningBtn"'));

  const claimHtml = buildClaimWithVoiceMarkup({
    claim: { claimId: "c1", textTr: "İfade <script>", supportingQuote: "Sözüm", isTentative: false },
    openEvidenceClaimId: "c1",
    openCorrectionClaimId: "c1"
  });
  assert.ok(claimHtml.includes("Dayanağı gizle"));
  assert.ok(claimHtml.includes("portrait-corr-submit-btn"));
  assert.ok(!claimHtml.includes("<script>"));

  const maieuticHtml = buildMaieuticSynthesisMarkup({
    portrait: { maieuticNarrativeTr: "Anlatı", philosophicalStrengths: [{ textTr: "Güçlü yön" }], confirmedPositions: [] }
  });
  assert.ok(maieuticHtml.includes('id="maieuticSynthesisSection"'));

  const singleColGrid = buildPrinciplesAndTensionsMarkup({
    portrait: { reasoningPrinciples: [], philosophicalTensions: [{ textTr: "Gerilim", isFormalContradiction: false }], hypotheticalInterpretations: [] }
  });
  assert.ok(singleColGrid.includes('id="principlesAndTensionsGrid"'));
  assert.ok(!singleColGrid.includes("md:grid-cols-2"), "Only tensions should span full width");

  const twoColGrid = buildPrinciplesAndTensionsMarkup({
    portrait: {
      reasoningPrinciples: [{ textTr: "İlke" }],
      philosophicalTensions: [{ textTr: "Gerilim", isFormalContradiction: true }],
      hypotheticalInterpretations: []
    }
  });
  assert.ok(twoColGrid.includes("md:grid-cols-2"), "Both principles and tensions should use 2 columns");

  const finalQ = buildFinalQuestionMarkup({
    portrait: { finalQuestion: { headingTr: "Son Soru", questionText: "Neden?", disclaimerTr: "Not", actionLabelTr: "Sorgula" } }
  });
  assert.ok(finalQ.includes('id="launchFinalQuestionBtn"'));

  const emptyAff = buildPhilosophicalAffinitiesMarkup({ portrait: { philosophicalAffinities: [] } });
  assert.ok(emptyAff.includes("bilinçli olarak sade bıraktık"));

  const expHtml = buildExplorationQuestionsMarkup({
    portrait: { explorationQuestions: [{ titleTr: "A", questionText: "B?", rationaleTr: "C" }] },
    contextTransferOptIn: true
  });
  assert.ok(expHtml.includes('id="contextTransferOptInCheckbox"'));
  assert.ok(expHtml.includes('class="socratest-checkbox"'));

  const journeyHtml = buildJourneyLineageMarkup({
    journey: { hasJourneyConnections: true, ancestors: [{ topic: "Eski" }], children: [{ topic: "Yeni" }] },
    topic: "Mevcut"
  });
  assert.ok(journeyHtml.includes('id="philosophicalJourneySection"'));

  assert.equal(buildDevPortraitInspectorMarkup({ devMode: false }), "");
  assert.ok(buildDevPortraitInspectorMarkup({
    devMode: true,
    portrait: { generationProvenance: { mode: "local" }, reasoningRevision: 2, confirmedPositions: [] },
    portraitValidation: { valid: true, errors: [] }
  }).includes('id="devPortraitEvidenceInspector"'));

  const bars = buildHonestSpectrumBarsMarkup({
    axes: [{ key: "ethics", neg: "Sonuç", pos: "Ödev" }],
    vectors: { ethics: 0 },
    axisCoverage: { axes: [{ key: "ethics", status: "unexplored" }] }
  });
  assert.ok(bars.includes("henüz yeterince sorgulanmadı"));

  const pills = buildAxiomPillsMarkup({
    axioms: ["a1"],
    axiomSources: { a1: { stageLabel: "Aşama 1", quote: "Benim sözüm" } },
    axiomLabels: { a1: "Aksiyom 1" }
  });
  assert.ok(pills.includes("Benim sözüm"));

  const elenchus = buildElenchusNoteMarkup({
    consReport: { formalContradictionCount: 1, axiomTensionCount: 0, contextualNuanceCount: 0 },
    tensionsDetected: []
  });
  assert.ok(elenchus.includes("1 doğrulanmış SADE çelişkisi"));

  const detailed = buildDetailedAnalysisMarkup({
    detailedAnalysisExpanded: false,
    corpusWorks: [{ author: "Platon", era: "Antik", work: "Devlet", note: "Not", url: "javascript:alert(1)" }],
    safeUrl: (u) => (String(u).startsWith("https://") ? u : "#")
  });
  assert.ok(detailed.includes('aria-expanded="false"'));
  assert.ok(!detailed.includes("javascript:alert(1)"), "Unsafe corpus URL must be sanitized via safeUrl");

  assert.ok(buildResultActionsMarkup().includes('id="copyResultBtn"'));
});

test("Phase 3A-6: Architectural boundaries — single facade, no core->ui coupling, measurable index.html reduction", () => {
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const indexLines = indexHtml.split("\n").length;
  assert.ok(indexLines < 10000, `index.html should shrink meaningfully below 10,000 lines (got ${indexLines})`);

  // Single ES module facade rule: index.html must NOT directly import ./src/ui/*
  assert.equal(/from\s+["']\.\/src\/ui\//.test(indexHtml), false, "index.html must import UI modules only through browser-engine.js");

  // SADE core/reasoning/strategy layers must NEVER import src/ui/*
  for (const dir of ["src/core", "src/reasoning", "src/strategy"]) {
    const fullDir = path.join(REPO_ROOT, dir);
    if (!fs.existsSync(fullDir)) continue;
    const walk = (d) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (entry.name.endsWith(".js")) {
          const src = fs.readFileSync(p, "utf8");
          assert.equal(/from\s+["'][^"']*\/ui\//.test(src), false, `${p} must not import src/ui/*`);
        }
      }
    };
    walk(fullDir);
  }

  // Verify Phase 3A modules exist and do not declare global window.state ownership
  const phase3aFiles = [
    "src/ui/welcome-view.js",
    "src/ui/dialogue-profile.js",
    "src/ui/guided-dialogue-controls.js",
    "src/ui/dialogue-view.js",
    "src/ui/result-argument-map.js",
    "src/ui/result-portrait.js",
    "src/ui/result-sections.js"
  ];
  for (const rel of phase3aFiles) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    assert.equal(/\bconst\s+state\s*=\s*\{/.test(src), false, `${rel} must not create its own global state`);
  }
});
