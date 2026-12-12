import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as browserEngine from "../src/adapters/browser-engine.js";
import {
  isModalOpen,
  openModalElement,
  closeModalElement,
  createAsyncModalGuard
} from "../src/ui/modal-helpers.js";
import {
  buildHistoryModalMarkup,
  renderHistoryModalView
} from "../src/ui/history-view.js";
import {
  buildLocalPhilosopherInsight,
  buildPhilosopherNotFoundMarkup,
  buildPhilosopherLoadingMarkup,
  buildPhilosopherInsightMarkup,
  buildPhilosopherAffinityMarkup
} from "../src/ui/philosopher-modal.js";
import {
  buildReasoningDrawerMarkup,
  bindReasoningDrawerActions
} from "../src/ui/reasoning-drawer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function makeMockModal(initiallyHidden = true) {
  const classes = new Set(initiallyHidden ? ["hidden"] : []);
  return {
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c)
    }
  };
}

test("Phase 2.1: modal-helpers manages open/close/reopen, focus restoration, and stale async guard", () => {
  const modal = makeMockModal(true);
  let focusedClose = 0;
  let restoredTrigger = 0;
  let iconRefreshes = 0;

  assert.equal(isModalOpen(modal), false);
  openModalElement(modal, {
    focusTargetEl: { focus: () => { focusedClose += 1; } },
    onRefreshIcons: () => { iconRefreshes += 1; }
  });
  assert.equal(isModalOpen(modal), true);
  assert.equal(focusedClose, 1);
  assert.equal(iconRefreshes, 1);

  const guard = createAsyncModalGuard();
  const seq1 = guard.begin();
  assert.equal(guard.isCurrent(seq1, modal), true);

  // User closes modal while async fetch #1 is still in flight
  guard.invalidate();
  closeModalElement(modal, { restoreFocusEl: { focus: () => { restoredTrigger += 1; } } });
  assert.equal(isModalOpen(modal), false);
  assert.equal(restoredTrigger, 1);
  assert.equal(guard.isCurrent(seq1, modal), false, "closed modal must reject stale async response");

  // Reopen for a different philosopher: seq1 remains rejected, seq2 is active
  openModalElement(modal);
  const seq2 = guard.begin();
  assert.equal(guard.isCurrent(seq1, modal), false);
  assert.equal(guard.isCurrent(seq2, modal), true);
});

test("Phase 2.2: history-view renders empty, filtered 30/90/365-day archive, sparkline, callbacks, and escapes XSS", () => {
  const empty = buildHistoryModalMarkup({ savedArchive: [] });
  assert.equal(empty.isEmpty, true);
  assert.ok(empty.html.includes("Henüz tamamlanmış bir diyalog yok (0 / 2)"));

  const now = Date.UTC(2026, 11, 12);
  const dayMs = 24 * 60 * 60 * 1000;
  const archive = [
    {
      dialogueId: "d-recent",
      timestamp: now - 5 * dayMs,
      greek: "Φ",
      domain: "<img src=x onerror=alert(1)>",
      archetypeName: "<script>alert(2)</script>",
      date: "12.12.2026",
      consistency: 84,
      axiomCount: 2,
      portraitSummary: "Özet <b>test</b>",
      confirmedPositions: [
        { textTr: "İfade <svg onload=alert(3)>", supportingQuote: "Alıntı \"<script>x</script>\"" }
      ]
    },
    {
      dialogueId: "d-old",
      timestamp: now - 60 * dayMs,
      greek: "Σ",
      domain: "Adalet",
      archetypeName: "Dengeli",
      date: "12.10.2026",
      consistency: 72,
      axiomCount: 1
    }
  ];

  // 30-day filter excludes 60-day-old dialogue (1 item -> no SVG sparkline yet)
  const res30 = buildHistoryModalMarkup({ savedArchive: archive, historyRangeDays: 30, selectedArchiveId: "d-recent", nowMs: now });
  assert.equal(res30.filteredCount, 1);
  assert.equal(res30.avgConsistency, 84);
  assert.equal(res30.html.includes("<polyline"), false);
  assert.equal(res30.html.includes("<script>alert(2)</script>"), false, "XSS script must be escaped");
  assert.equal(res30.html.includes("<img src=x onerror=alert(1)>"), false, "XSS img must be escaped");
  assert.equal(res30.html.includes("<svg onload=alert(3)>"), false, "XSS svg must be escaped");
  assert.ok(res30.html.includes("&lt;script&gt;alert(2)&lt;/script&gt;"));

  // 90-day filter includes both dialogues and draws SVG sparkline
  const res90 = buildHistoryModalMarkup({ savedArchive: archive, historyRangeDays: 90, nowMs: now });
  assert.equal(res90.filteredCount, 2);
  assert.equal(res90.avgConsistency, 78);
  assert.ok(res90.html.includes("<polyline"));

  // Event binder delegates range & expand actions via callbacks
  let rangeClick = null;
  let openClick = null;
  let selectedDays = null;
  let toggledKey = null;
  const mockContainer = {
    innerHTML: "",
    querySelectorAll: (sel) => {
      if (sel === ".history-range-btn") {
        return [{ getAttribute: () => "90", addEventListener: (_, fn) => { rangeClick = fn; } }];
      }
      if (sel === ".archive-open-btn") {
        return [{ getAttribute: () => "d-recent", addEventListener: (_, fn) => { openClick = fn; } }];
      }
      return [];
    }
  };
  renderHistoryModalView(
    mockContainer,
    { savedArchive: archive, historyRangeDays: 30, nowMs: now },
    {
      onSelectRange: (d) => { selectedDays = d; },
      onToggleRecord: (k) => { toggledKey = k; }
    }
  );
  rangeClick();
  openClick();
  assert.equal(selectedDays, 90);
  assert.equal(toggledKey, "d-recent");
});

test("Phase 2.3: philosopher-modal builds local/affinity/not-found/loading markup safely with XSS escaping", () => {
  const insight = buildLocalPhilosopherInsight({
    philosopher: { id: "kant", name: "Immanuel Kant", bio: "Aydınlanma filozofu <script>bad()</script>" },
    archetype: { name: "Ödev Odaklı" },
    axioms: ["duty_first"],
    axiomLabels: { duty_first: "Ödev ve İlke Önceliği" },
    transcript: [{ chosenLabel: "İlkemi korurum" }]
  });
  assert.equal(insight.source, "local");
  assert.ok(insight.connection.includes("Immanuel Kant"));

  const htmlNormal = buildPhilosopherInsightMarkup(insight, { devMode: false });
  assert.equal(htmlNormal.includes("<script>bad()</script>"), false);
  assert.equal(htmlNormal.includes("Yerleşik Analiz"), false, "dev badge hidden in normal mode");

  const htmlDev = buildPhilosopherInsightMarkup(insight, { devMode: true });
  assert.ok(htmlDev.includes("Yerleşik Analiz"), "dev badge shown in dev mode");

  const affinityHtml = buildPhilosopherAffinityMarkup({
    affinityMatch: {
      tradition: "Deontoloji",
      philosopherViewTr: "Ödev <img src=x onerror=alert(1)>",
      affinityBandTr: "Yüksek",
      userConnectionTr: "Ortak zemin",
      differencesAndUnknownsTr: "Farklılık",
      recommendedConceptTr: "Kategorik Buyruk",
      calibrationDisclaimerTr: "Olasılık değildir"
    },
    philosopher: { era: "1724–1804" },
    verifiedWorksHtml: "<div>Eserler</div>"
  });
  assert.equal(affinityHtml.includes("<img src=x onerror=alert(1)>"), false);
  assert.ok(buildPhilosopherNotFoundMarkup().includes("doğrulanamadı"));
  assert.ok(buildPhilosopherLoadingMarkup({ imgSrc: "assets/socratest-bust.jpg" }).includes("Ortak felsefi zemin"));
});

test("Phase 2.4: reasoning-drawer renders propositions, isolates dev controls, binds actions, and escapes XSS", () => {
  const baseProps = {
    consistency: 88,
    dominantAxisLabel: "Etik",
    axes: [{ key: "ethics", label: "Etik", neg: "Sonuççu", pos: "Ödevci" }],
    vectors: { ethics: 40 },
    axioms: ["duty_first"],
    axiomSources: { duty_first: { quote: "<script>xss()</script>", stageLabel: "1. Adım" } },
    axiomLabels: { duty_first: "Ödev Önceliği" },
    confirmedPropositions: [{ id: "P1", quote: "İnsan özgürdür <img src=x onerror=1>", revision: 1, scope: "genel", kind: "claim" }],
    derivedInferences: [{ statement: "Sorumluluk doğar", ruleId: "MP", proof: ["P1"] }],
    sadeGraph: { edges: [{ source: "P1", relation: "supports", target: "C1" }] },
    tensionsDetected: [{ title: "Gerilim <svg onload=1>", taxonomy: "value_tension", a: "duty_first", b: "duty_first" }],
    taxonomyMeta: { value_tension: { bg: "var(--gold-soft)", color: "var(--gold)", short: "Gerilim" } },
    devMode: false,
    sadeMaturity: { modelVersion: "v1.2", stageLabelTr: "Başlangıç", localInteractions: 3, globalSignals: 12, trainedSignals: 5 },
    activeBucketLabel: "Etik"
  };

  const normalHtml = buildReasoningDrawerMarkup(baseProps);
  assert.ok(normalHtml.includes("SADE Biçimsel Grafı"));
  assert.ok(normalHtml.includes("Sorumluluk doğar"));
  assert.equal(normalHtml.includes('id="exitDevModeBtn"'), false, "dev panel hidden in normal mode");
  assert.equal(normalHtml.includes('id="sadeBrainTrainBadge"'), false, "train badge hidden in normal mode");
  assert.equal(normalHtml.includes("<script>xss()</script>"), false);
  assert.equal(normalHtml.includes("<img src=x onerror=1>"), false);
  assert.equal(normalHtml.includes("<svg onload=1>"), false);

  const devHtml = buildReasoningDrawerMarkup({ ...baseProps, devMode: true });
  assert.ok(devHtml.includes('id="exitDevModeBtn"'));
  assert.ok(devHtml.includes('id="sadeBrainTrainBadge"'));
  assert.ok(devHtml.includes('id="followUpQualitySummary"'));

  const handlers = {};
  const mockDoc = {
    getElementById: (id) => ({ addEventListener: (_, fn) => { handlers[id] = fn; } })
  };
  const actions = [];
  bindReasoningDrawerActions(mockDoc, {
    onExitDevMode: () => actions.push("exit"),
    onOpenConceptLab: () => actions.push("lab"),
    onSetEngineMode: (m) => actions.push(`mode:${m}`),
    onResetThemes: () => actions.push("reset")
  });
  handlers.exitDevModeBtn();
  handlers.devOpenConceptLabBtn();
  handlers.modeHybridBtn();
  handlers.modeLocalBtn();
  handlers.resetThemesBtn();
  assert.deepEqual(actions, ["exit", "lab", "mode:hybrid", "mode:local", "reset"]);
});

test("Phase 2.5: Architectural boundaries — browser-engine facade exports Phase 2 modules and SADE Core never imports src/ui/*", () => {
  for (const name of [
    "isModalOpen",
    "openModalElement",
    "closeModalElement",
    "createAsyncModalGuard",
    "buildHistoryModalMarkup",
    "renderHistoryModalView",
    "buildLocalPhilosopherInsight",
    "buildPhilosopherNotFoundMarkup",
    "buildPhilosopherLoadingMarkup",
    "buildPhilosopherInsightMarkup",
    "buildPhilosopherAffinityMarkup",
    "buildReasoningDrawerMarkup",
    "bindReasoningDrawerActions"
  ]) {
    assert.ok(name in browserEngine, `browser-engine.js must re-export ${name}`);
  }

  // Ensure SADE Core / reasoning / strategy modules never import src/ui/*
  for (const dirName of ["src/core", "src/reasoning", "src/strategy"]) {
    const absDir = path.join(REPO_ROOT, dirName);
    if (!fs.existsSync(absDir)) continue;
    for (const entry of fs.readdirSync(absDir)) {
      if (!entry.endsWith(".js") && !entry.endsWith(".mjs")) continue;
      const content = fs.readFileSync(path.join(absDir, entry), "utf8");
      assert.equal(/from\s+["'][^"']*\/ui\//.test(content), false, `${dirName}/${entry} must not import src/ui/*`);
    }
  }
});
