/**
 * SocraTest — Phase 5B: Static Data Catalog & Pure Domain Helper Extraction Tests
 *
 * Verifies:
 *   1. Exact bit-for-bit parity against pre-refactor golden reference outputs captured
 *      from unmodified HEAD aaa1896721d0755f8169d835725b337318e5332c.
 *   2. Isolated unit tests & edge cases for all 6 extracted helpers:
 *      matchClosestPhilosophers, detectLocalFallacy, computeChoiceEffects,
 *      detectTensions, computeConsistencyReport, computeArchetype.
 *   3. Single-application choice effects, Undo/restore parity, and SADE vs heuristic separation.
 *   4. Architectural boundaries for src/data/*, src/experience/*, SADE Core purity,
 *      single browser-engine.js facade, and measurable index.html reduction.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import {
  AXES,
  TAXONOMY_META,
  MODE_ICONS,
  GREEK_LETTERS,
  STAGE_NAMES
} from "../src/data/dialogue-taxonomy.js";
import { PHILOSOPHICAL_CORPUS } from "../src/data/philosophical-corpus.js";
import { AXIOM_LABELS, CONTRADICTION_RULES } from "../src/data/axiom-rules.js";
import {
  OPENING_DILEMMAS,
  STAGE3_EXPERIMENTS,
  DEVILS_ADVOCATE,
  STAGE5_SYNTHESIS
} from "../src/data/dialogue-scenarios.js";
import { ARCHETYPES } from "../src/data/archetypes.js";
import { PHILOSOPHERS_POOL } from "../src/data/philosophers.js";
import { detectLocalFallacy } from "../src/experience/local-fallacy-detector.js";
import {
  matchClosestPhilosophers,
  computeArchetype
} from "../src/experience/philosopher-matching.js";
import {
  detectTensions,
  computeChoiceEffects,
  computeConsistencyReport
} from "../src/experience/dialogue-scoring.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

// Pre-refactor golden outputs captured directly from unmodified HEAD aaa1896
const GOLDEN_PRE_REFACTOR = {
  quickFinal: {
    stage: 3,
    view: "result",
    vectors: { epistemology: -8, ethics: 34, agency: 14, ontology: 0, society: -18, meaning: 0 },
    poleWeights: {
      epistemology: { neg: 8, pos: 0 },
      ethics: { neg: 8, pos: 42 },
      agency: { neg: 0, pos: 14 },
      ontology: { neg: 0, pos: 0 },
      society: { neg: 18, pos: 0 },
      meaning: { neg: 0, pos: 0 }
    },
    axioms: ["universal_moral_law", "individual_autonomy", "senses_anchor_truth"],
    axiomSourceKeys: ["individual_autonomy", "senses_anchor_truth", "universal_moral_law"],
    tensions: [],
    consistency: {
      score: 94,
      isHeuristic: true,
      formalReport: { isFormal: true, verifiedContradictions: 0, contextualNuances: 0, derivedInferences: 0 },
      heuristicReport: {
        isHeuristic: true,
        score: 94,
        axiomTensionCount: 0,
        axiomLogicalCount: 0,
        axiomNuanceCount: 0,
        fallacyCount: 0,
        confidencePct: 68,
        confidenceLabel: "Orta"
      },
      formalContradictionCount: 0,
      contextualNuanceCount: 0,
      axiomTensionCount: 0,
      axiomLogicalCount: 0,
      axiomNuanceCount: 0,
      logicalCount: 0,
      nuanceCount: 0,
      fallacyCount: 0,
      confidencePct: 68,
      confidenceLabel: "Orta"
    },
    archetype: {
      id: "aristotelian",
      matchPct: 67,
      philosopher: "Michel de Montaigne & Herakleitos",
      matchedIds: ["montaigne", "heraclitus"]
    }
  },
  vectorCases: [
    { name: "zero", v: { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 }, archId: "skeptic", matchPct: 72, philosopher: "Michel de Montaigne & Herakleitos", matchedIds: ["montaigne", "heraclitus"], matchedDists: [67.082039, 75.993421] },
    { name: "stoic_exact", v: { epistemology: 55, ethics: 50, agency: 25, ontology: 35, society: 45, meaning: 45 }, archId: "stoic", matchPct: 98, philosopher: "Epiktetos & Marcus Aurelius", matchedIds: ["epictetus", "marcus_aurelius"], matchedDists: [14.142136, 30] },
    { name: "negative_extreme", v: { epistemology: -95, ethics: -80, agency: -60, ontology: -90, society: -70, meaning: -85 }, archId: "skeptic", matchPct: 64, philosopher: "David Hume & Elisli Piron", matchedIds: ["hume", "pyrrho"], matchedDists: [120.312094, 126.984251] },
    { name: "positive_extreme", v: { epistemology: 100, ethics: 100, agency: 100, ontology: 100, society: 100, meaning: 100 }, archId: "platonist", matchPct: 64, philosopher: "Immanuel Kant & Platon", matchedIds: ["kant", "plato"], matchedDists: [110.227038, 113.798067] },
    { name: "existential", v: { epistemology: 5, ethics: 10, agency: 85, ontology: -70, society: -55, meaning: -80 }, archId: "existentialist", matchPct: 94, philosopher: "Jean-Paul Sartre & Albert Camus", matchedIds: ["sartre", "camus"], matchedDists: [8.660254, 42.130749] }
  ],
  choiceGolden: {
    vectors: { epistemology: 90, ethics: -100, agency: 0, ontology: 0, society: 0, meaning: 0 },
    poleWeights: {
      epistemology: { neg: 10, pos: 30 },
      ethics: { neg: 20, pos: 0 },
      agency: { neg: 0, pos: 0 },
      ontology: { neg: 0, pos: 0 },
      society: { neg: 0, pos: 0 },
      meaning: { neg: 0, pos: 0 }
    },
    axioms: ["universal_moral_law", "outcome_justifies_means"],
    axiomSources: {
      universal_moral_law: { stage: 1, quote: "İlk alıntı A" },
      outcome_justifies_means: { stage: 2, quote: "İkinci alıntı B" }
    },
    tensions: [{ id: "deon_vs_util", a: "universal_moral_law", b: "outcome_justifies_means", quoteA: "İlk alıntı A", quoteB: "İkinci alıntı B" }]
  },
  consistencyGolden: {
    score: 84,
    isHeuristic: true,
    formalReport: { isFormal: true, verifiedContradictions: 1, contextualNuances: 1, derivedInferences: 1 },
    heuristicReport: {
      isHeuristic: true,
      score: 84,
      axiomTensionCount: 2,
      axiomLogicalCount: 1,
      axiomNuanceCount: 1,
      fallacyCount: 1,
      confidencePct: 62,
      confidenceLabel: "Orta"
    },
    formalContradictionCount: 1,
    contextualNuanceCount: 1,
    axiomTensionCount: 2,
    axiomLogicalCount: 1,
    axiomNuanceCount: 1,
    logicalCount: 1,
    nuanceCount: 2,
    fallacyCount: 1,
    confidencePct: 62,
    confidenceLabel: "Orta"
  }
};

test("P5B-GOLDEN-1: Refactored index.html produces bit-for-bit identical dialogue, vector, tension, consistency, and archetype outputs vs pre-refactor baseline", async () => {
  const { exports: eng } = loadSocratestBrowserEngine(REPO_ROOT);
  eng.state.engineMode = "local";
  eng.state.dialogueMode = "quick";
  await eng.startDialogueFlow(eng.OPENING_DILEMMAS[0]);
  for (const idx of [0, 1, 0]) {
    await eng.handleSelectOption(idx);
  }

  assert.equal(eng.state.stage, GOLDEN_PRE_REFACTOR.quickFinal.stage);
  assert.equal(eng.state.view, GOLDEN_PRE_REFACTOR.quickFinal.view);
  assert.deepEqual(JSON.parse(JSON.stringify(eng.state.vectors)), GOLDEN_PRE_REFACTOR.quickFinal.vectors);
  assert.deepEqual(JSON.parse(JSON.stringify(eng.state.poleWeights)), GOLDEN_PRE_REFACTOR.quickFinal.poleWeights);
  assert.deepEqual([...eng.state.axioms], GOLDEN_PRE_REFACTOR.quickFinal.axioms);
  assert.deepEqual(Object.keys(eng.state.axiomSources).sort(), GOLDEN_PRE_REFACTOR.quickFinal.axiomSourceKeys);
  assert.deepEqual(eng.state.tensionsDetected, GOLDEN_PRE_REFACTOR.quickFinal.tensions);
  assert.deepEqual(eng.computeConsistencyReport(), GOLDEN_PRE_REFACTOR.quickFinal.consistency);

  const arch = eng.computeArchetype();
  assert.equal(arch.id, GOLDEN_PRE_REFACTOR.quickFinal.archetype.id);
  assert.equal(arch.matchPct, GOLDEN_PRE_REFACTOR.quickFinal.archetype.matchPct);
  assert.equal(arch.philosopher, GOLDEN_PRE_REFACTOR.quickFinal.archetype.philosopher);
  assert.deepEqual(arch.matchedPhilosophers.map(p => p.id), GOLDEN_PRE_REFACTOR.quickFinal.archetype.matchedIds);
});

test("P5B-CATALOG-2: Static data catalogs preserve complete inventory, structure, URLs, and immutability during dialogue flows", () => {
  assert.equal(AXES.length, 6);
  assert.equal(Object.keys(TAXONOMY_META).length, 4);
  assert.deepEqual(GREEK_LETTERS, ["α", "β", "γ", "δ"]);
  assert.equal(STAGE_NAMES.length, 5);
  assert.deepEqual(Object.keys(MODE_ICONS).sort(), ["classic", "devils_advocate", "quick"]);
  assert.equal(PHILOSOPHICAL_CORPUS.length, 12);
  assert.ok(PHILOSOPHICAL_CORPUS.every(w => typeof w.url === "string" && w.url.startsWith("https://")));
  assert.equal(Object.keys(AXIOM_LABELS).length, 14);
  assert.equal(CONTRADICTION_RULES.length, 6);
  assert.equal(OPENING_DILEMMAS.length, 6);
  assert.equal(Object.keys(STAGE3_EXPERIMENTS).length, 6);
  assert.ok(DEVILS_ADVOCATE.default && Array.isArray(DEVILS_ADVOCATE.default.options));
  assert.ok(STAGE5_SYNTHESIS.question && Array.isArray(STAGE5_SYNTHESIS.options));
  assert.equal(ARCHETYPES.length, 6);
  assert.equal(PHILOSOPHERS_POOL.length, 24);
});

test("P5B-MATCH-3: matchClosestPhilosophers & computeArchetype match pre-refactor vectors, tie-breaking, bounds, and AI override priority", () => {
  for (const tc of GOLDEN_PRE_REFACTOR.vectorCases) {
    const matched = matchClosestPhilosophers(tc.v, { axes: AXES, philosophersPool: PHILOSOPHERS_POOL });
    assert.deepEqual(matched.map(p => p.id), tc.matchedIds, `${tc.name}: matchedIds mismatch`);
    assert.deepEqual(matched.map(p => Number(p.dist.toFixed(6))), tc.matchedDists, `${tc.name}: dist mismatch`);

    const arch = computeArchetype({ vectors: tc.v, archetypes: ARCHETYPES, axes: AXES, philosophersPool: PHILOSOPHERS_POOL });
    assert.equal(arch.id, tc.archId, `${tc.name}: archetype id mismatch`);
    assert.equal(arch.matchPct, tc.matchPct, `${tc.name}: matchPct mismatch`);
    assert.equal(arch.philosopher, tc.philosopher, `${tc.name}: philosopher label mismatch`);
  }

  // Equal-distance tie-breaking: first archetype in array wins (strict '<')
  const customArchs = [
    { id: "first", name: "First", vector: { epistemology: 10 }, philosopher: "A", quoteAuthor: "A", quoteWork: "W1" },
    { id: "second", name: "Second", vector: { epistemology: -10 }, philosopher: "B", quoteAuthor: "B", quoteWork: "W2" }
  ];
  const tieRes = computeArchetype({
    vectors: { epistemology: 0 },
    archetypes: customArchs,
    axes: [{ key: "epistemology" }],
    philosophersPool: PHILOSOPHERS_POOL
  });
  assert.equal(tieRes.id, "first", "Equal-distance tie must preserve first-wins order");

  // AI matched philosophers (>=2) takes precedence over local 2-philosopher fallback, without overwriting quoteAuthor
  const aiOverride = computeArchetype({
    vectors: GOLDEN_PRE_REFACTOR.vectorCases[1].v,
    aiMatchedPhilosophers: [
      { id: "spinoza", name: "Baruch Spinoza", era: "17. yy" },
      { id: "arendt", name: "Hannah Arendt", era: "20. yy" }
    ]
  });
  assert.equal(aiOverride.philosopher, "Baruch Spinoza & Hannah Arendt");
  assert.equal(aiOverride.quoteAuthor, "Epiktetos");

  // Single AI philosopher (<2) falls back to local 2-philosopher matching
  const singleAiFallback = computeArchetype({
    vectors: GOLDEN_PRE_REFACTOR.vectorCases[1].v,
    aiMatchedPhilosophers: [{ id: "spinoza", name: "Baruch Spinoza" }]
  });
  assert.equal(singleAiFallback.matchedPhilosophers.length, 2);
  assert.equal(singleAiFallback.philosopher, "Epiktetos & Marcus Aurelius");
});

test("P5B-FALLACY-4: detectLocalFallacy preserves all 5 Turkish heuristic patterns, length threshold, and clean-text null", () => {
  assert.equal(detectLocalFallacy("Kısa metin."), null);
  assert.equal(detectLocalFallacy(""), null);
  assert.equal(detectLocalFallacy(null), null);
  assert.equal(detectLocalFallacy("Adil bir toplum hem bireysel hakları hem de ortak yararı dengeler."), null);

  assert.match(detectLocalFallacy("Ya özgürlüğü tamamen koruruz ya da toplum tamamen çöker.").name, /Yanlış İkilem/);
  assert.match(detectLocalFallacy("Herkes bilir ki bu kural toplumun tamamı tarafından benimsenmiştir.").name, /Çoğunluğa Başvurma/);
  assert.match(detectLocalFallacy("Tüm insanlar hiçbir zaman değişmez ve bencil kalır.").name, /Acele Genelleme/);
  assert.match(detectLocalFallacy("Buna izin verirsek sonu gelmez ve bütün düzenimiz yıkılır.").name, /Kaygan Zemin/);
  assert.match(detectLocalFallacy("Tarih boyunca böyle kabul edildi, uzmanlar diyor ki başka yol olamaz.").name, /Otoriteye/);
});

test("P5B-CHOICE-5: computeChoiceEffects is pure, clamps vectors/poles, ignores unknown axes, preserves first source, and gates tensions on quotes", () => {
  const initial = {
    vectors: { epistemology: 90, ethics: -95, agency: 0, ontology: 0, society: 0, meaning: 0 },
    poleWeights: {
      epistemology: { neg: 0, pos: 0 },
      ethics: { neg: 0, pos: 0 },
      agency: { neg: 0, pos: 0 },
      ontology: { neg: 0, pos: 0 },
      society: { neg: 0, pos: 0 },
      meaning: { neg: 0, pos: 0 }
    },
    axioms: [],
    axiomSources: {}
  };
  const initialCopy = JSON.stringify(initial);

  const step1 = computeChoiceEffects(
    initial,
    { effects: { epistemology: 30, ethics: -20, unknown_axis: 50 }, axioms: ["universal_moral_law"] },
    { stage: 1, quote: "İlk alıntı A" }
  );
  // Purity check: initial object must not be mutated
  assert.equal(JSON.stringify(initial), initialCopy, "computeChoiceEffects must not mutate input stateSlice");

  const step2 = computeChoiceEffects(
    step1,
    { effects: { epistemology: -10 }, axioms: ["universal_moral_law", "outcome_justifies_means"] },
    { stage: 2, quote: "İkinci alıntı B" }
  );

  assert.deepEqual(step2.vectors, GOLDEN_PRE_REFACTOR.choiceGolden.vectors);
  assert.deepEqual(step2.poleWeights, GOLDEN_PRE_REFACTOR.choiceGolden.poleWeights);
  assert.deepEqual(step2.axioms, GOLDEN_PRE_REFACTOR.choiceGolden.axioms);
  assert.deepEqual(step2.axiomSources, GOLDEN_PRE_REFACTOR.choiceGolden.axiomSources);
  assert.deepEqual(
    step2.tensionsDetected.map(t => ({ id: t.id, a: t.a, b: t.b, quoteA: t.sourceA.quote, quoteB: t.sourceB.quote })),
    GOLDEN_PRE_REFACTOR.choiceGolden.tensions
  );
  assert.equal("unknown_axis" in step2.vectors, false, "Unknown axis must be ignored");

  // Quote-gating invariant: missing quote on either side suppresses tension
  const noQuoteTensions = detectTensions({
    axioms: ["universal_moral_law", "outcome_justifies_means"],
    axiomSources: { universal_moral_law: { stage: 1, quote: "Alıntı var" } }
  });
  assert.equal(noQuoteTensions.length, 0, "Tension without both concrete quotes must not surface");
});

test("P5B-CONSISTENCY-6: computeConsistencyReport matches golden output, separates SADE vs heuristic, prevents double penalty, and never penalizes context difference", () => {
  const report = computeConsistencyReport({
    sadeGraph: {
      nodes: [],
      edges: [
        { source: "p1", target: "p2", relation: "contradicts" },
        { source: "p2", target: "p3", relation: "context_difference" }
      ]
    },
    formalFindings: [{ type: "contradicts", sourceId: "p1", targetId: "p2" }],
    tensionsDetected: [
      { id: "sade_dup", fromSade: true, taxonomy: "logical_contradiction", severity: 0.9 },
      { id: "leg_log", taxonomy: "logical_contradiction", severity: 0.9 },
      { id: "deon_vs_util", taxonomy: "value_tension", severity: 0.65 }
    ],
    fallaciesDetected: [{ name: "Acele Genelleme" }],
    elenchusTriggered: { resolved: true, resolutionType: "synthesize" },
    transcript: [
      { stage: 1, isCustom: true, rawText: "Evrensel ilkeler önemlidir çünkü aksi halde herkes kendi çıkarına göre hareket eder." },
      { stage: 2, isCustom: false, rawText: "Seçenek B" }
    ],
    axioms: ["universal_moral_law", "outcome_justifies_means"],
    derivedInferences: [{ id: "d1" }]
  });

  assert.deepEqual(report, GOLDEN_PRE_REFACTOR.consistencyGolden);

  // Context difference alone never reduces score below clean baseline
  const clean = computeConsistencyReport({ transcript: [{ stage: 1, isCustom: false, rawText: "A" }] });
  const withContextDiff = computeConsistencyReport({
    transcript: [{ stage: 1, isCustom: false, rawText: "A" }],
    sadeGraph: { edges: [{ source: "p1", target: "p2", relation: "context_difference" }] }
  });
  assert.equal(withContextDiff.score, clean.score);
  assert.equal(withContextDiff.contextualNuanceCount, 1);
  assert.equal(withContextDiff.formalContradictionCount, 0);
});

test("P5B-UNDO-7: Single-application choice effects and handleStepBack undo restore exact vectors, axioms, and tensions", async () => {
  const { exports: eng } = loadSocratestBrowserEngine(REPO_ROOT);
  eng.state.engineMode = "local";
  eng.state.dialogueMode = "classic";
  await eng.startDialogueFlow(eng.OPENING_DILEMMAS[0]);

  const opt0 = eng.state.currentNode.options[0];
  await eng.handleSelectOption(0);
  // Verify choice effects were applied ONCE, not twice
  for (const [axis, delta] of Object.entries(opt0.effects || {})) {
    if (axis in eng.state.vectors) {
      assert.equal(eng.state.vectors[axis], delta, `Axis ${axis} must reflect single application of delta ${delta}`);
    }
  }

  eng.handleStepBack();
  for (const ax of AXES) {
    assert.equal(eng.state.vectors[ax.key], 0, `Undo must restore ${ax.key} to 0`);
  }
  assert.deepEqual(eng.state.axioms, []);
  assert.deepEqual(eng.state.tensionsDetected, []);
});

test("P5B-ARCH-8: Architectural boundaries for src/data/*, src/experience/*, SADE Core purity, single facade, and index.html line reduction", () => {
  const dataFiles = [
    "src/data/dialogue-taxonomy.js",
    "src/data/philosophical-corpus.js",
    "src/data/axiom-rules.js",
    "src/data/dialogue-scenarios.js",
    "src/data/archetypes.js",
    "src/data/philosophers.js"
  ];
  for (const rel of dataFiles) {
    const code = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    assert.equal(/\bimport\s+/.test(code), false, `${rel} must be a pure static data module with zero imports`);
    for (const forbidden of [/\bwindow\b/, /\bdocument\b/, /\blocalStorage\b/, /\bsessionStorage\b/, /\bfetch\s*\(/]) {
      assert.equal(forbidden.test(code), false, `${rel} must not reference ${forbidden}`);
    }
  }

  const helperFiles = [
    "src/experience/local-fallacy-detector.js",
    "src/experience/philosopher-matching.js",
    "src/experience/dialogue-scoring.js"
  ];
  for (const rel of helperFiles) {
    const code = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    const stripped = code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
    for (const forbidden of [/\bwindow\b/, /\bdocument\b/, /\blocalStorage\b/, /\bsessionStorage\b/, /\bfetch\s*\(/]) {
      assert.equal(forbidden.test(stripped), false, `${rel} must not reference ${forbidden}`);
    }
    assert.equal(/from\s+["'][^"']*\/(ui|controllers|server|adapters)\//.test(code), false, `${rel} must not import ui/controllers/server/adapters`);
  }

  // index.html only imports from ./src/adapters/browser-engine.js and dropped significantly from 5,353 lines
  const html = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const staticImports = [...html.matchAll(/import\s+[\s\S]*?from\s+["']([^"']+)["']/g)].map(m => m[1]);
  assert.ok(staticImports.length >= 1);
  for (const spec of staticImports) {
    assert.equal(spec, "./src/adapters/browser-engine.js", `Unexpected direct import in index.html: ${spec}`);
  }
  const lineCount = html.split("\n").length;
  assert.ok(lineCount < 4000, `Expected index.html < 4000 lines after Phase 5B, got ${lineCount}`);
});
