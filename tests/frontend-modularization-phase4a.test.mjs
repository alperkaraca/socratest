import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as browserEngine from "../src/adapters/browser-engine.js";
import {
  SCIENTIFIC_DASHBOARD_SNAPSHOT,
  buildScientificStatusBadgeMarkup,
  buildScientificCaseDetailMarkup,
  buildScientificLabMarkup,
  renderScientificLabIntoDom,
  createDefaultConceptLabState,
  WALKTHROUGH_STEPS_TR,
  LAB_TOOLTIPS_TR,
  MF_USAGE_TR,
  renderAccessibleTooltip,
  buildMembershipSvg,
  parsePiecewisePoints,
  buildConceptLabTabsMarkup,
  buildConceptLabMfInputsMarkup,
  buildConceptLabGlossaryMarkup,
  buildConceptLabBodyMarkup,
  createConceptLabController,
  createFuzzyWorkspace,
  OPERATOR_FAMILIES,
  MEMBERSHIP_FUNCTION_DOCS,
  CONCEPT_LAB_GLOSSARY,
  RANKING_SCORE_DISCLAIMER_TR,
  FUZZY_REPLAY_CAVEAT_TR,
  getConceptLabTemplates,
  compareOperatorFamilies,
  computeDynamicCauseEffect,
  runSensitivityAnalysis,
  computeDecisionImpactPreview,
  runLabMamdaniModel,
  runTrueModelSensitivity,
  compareSoritesModels,
  sampleMembershipCurve,
  createFuzzySet,
  createFuzzyRule,
  createFuzzyObservation,
  runFuzzyInference,
  buildDefaultLabMamdaniConfig,
  escapeHtml
} from "../src/adapters/browser-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function makeController({ devMode = true, workspace = null, toasts = [] } = {}) {
  let syncCount = 0;
  let drawerCount = 0;
  let closedOthers = 0;
  const fw = workspace || createFuzzyWorkspace();

  const ctrl = createConceptLabController({
    doc: null,
    isDevMode: () => devMode,
    getFuzzyWorkspace: () => fw,
    syncSadeState: () => { syncCount += 1; },
    renderReasoningDrawer: () => { drawerCount += 1; },
    closeOtherDevModals: () => { closedOthers += 1; },
    showToast: (m) => toasts.push(m),
    escapeHtml,
    constants: {
      operatorFamilies: OPERATOR_FAMILIES,
      membershipFunctionDocs: MEMBERSHIP_FUNCTION_DOCS,
      conceptLabGlossary: CONCEPT_LAB_GLOSSARY,
      rankingScoreDisclaimerTr: RANKING_SCORE_DISCLAIMER_TR,
      fuzzyReplayCaveatTr: FUZZY_REPLAY_CAVEAT_TR
    },
    engine: {
      getConceptLabTemplates,
      compareOperatorFamilies,
      computeDynamicCauseEffect,
      runSensitivityAnalysis,
      computeDecisionImpactPreview,
      runLabMamdaniModel,
      runTrueModelSensitivity,
      compareSoritesModels,
      sampleMembershipCurve,
      createFuzzySet,
      createFuzzyRule,
      createFuzzyObservation,
      runFuzzyInference,
      buildDefaultLabMamdaniConfig
    }
  });

  return {
    ctrl,
    fw,
    getCounts: () => ({ syncCount, drawerCount, closedOthers })
  };
}

test("4A-1: Scientific Lab presentation enforces devMode isolation, provenance honesty, case inspection, and XSS escaping", () => {
  // Dev mode OFF -> renderScientificLabIntoDom must refuse to render
  const fakeBody = { innerHTML: "UNCHANGED", querySelectorAll: () => [] };
  const blocked = renderScientificLabIntoDom({
    bodyEl: fakeBody,
    isDevMode: false,
    snapshot: SCIENTIFIC_DASHBOARD_SNAPSHOT
  });
  assert.equal(blocked, false);
  assert.equal(fakeBody.innerHTML, "UNCHANGED");

  // Full Scientific Lab markup preserves provenance disclosures and sections
  const html = buildScientificLabMarkup(SCIENTIFIC_DASHBOARD_SNAPSHOT);
  assert.ok(html.includes("Bu metriğin dayandığı deney gerçekten neyi ölçüyor?"));
  assert.ok(html.includes("local_deterministic"));
  assert.ok(html.includes("oracle_assisted_diagnostic"));
  assert.ok(html.includes("skipped_offline"));
  assert.ok(html.includes("historical_architecture_proxy"));
  assert.ok(html.includes("sciCaseInspectorDetail"));

  // Status badges cover all expected states
  assert.ok(buildScientificStatusBadgeMarkup("passed").includes("Passed"));
  assert.ok(buildScientificStatusBadgeMarkup("skipped_offline").includes("Skipped (Offline)"));
  assert.ok(buildScientificStatusBadgeMarkup("unknown_xyz").includes("Değerlendirilmedi"));

  // Case detail escapes XSS
  const xss = '<img src=x onerror="alert(1)">';
  const detailHtml = buildScientificCaseDetailMarkup({
    id: `CASE-${xss}`,
    domain: `Etik ${xss}`,
    category: "cat",
    subtask: "sub",
    passed: false,
    oracleAgreed: true,
    latencyMs: 12,
    failures: [`err ${xss}`]
  });
  assert.ok(!detailHtml.includes('<img src=x onerror="alert(1)">'));
  assert.ok(detailHtml.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
});

test("4A-2: Concept Lab pure components support all 5 MF types, piecewise validation, safe SVG, accessible tooltips, and glossary filtering", () => {
  // Accessible tooltip ARIA + XSS escaping
  const xss = '<svg onload="alert(1)">';
  const closedTip = renderAccessibleTooltip("mu", `Etiket ${xss}`, null);
  assert.ok(closedTip.includes('aria-expanded="false"'));
  assert.ok(!closedTip.includes('role="note"'));
  assert.ok(!closedTip.includes(xss));

  const openTip = renderAccessibleTooltip("mu", "μ", "mu");
  assert.ok(openTip.includes('aria-expanded="true"'));
  assert.ok(openTip.includes('role="note"'));
  assert.ok(openTip.includes(LAB_TOOLTIPS_TR.mu));

  // SVG builder clamps values & renders valid polyline + marker
  const svg = buildMembershipSvg([{ x: 0, mu: 0 }, { x: 5, mu: 0.5 }, { x: 10, mu: 1 }], 7, 0, 10);
  assert.ok(svg.includes('data-lab-mf-svg="true"'));
  assert.ok(svg.includes("<polyline"));
  assert.ok(svg.includes("<line"));
  assert.equal(buildMembershipSvg([{ x: 0, mu: 0 }], 0, 0, 10), "");

  // Piecewise parser validates order, range, and format
  const okPw = parsePiecewisePoints("0:0, 4:0.2, 7:0.8, 10:1");
  assert.equal(okPw.ok, true);
  assert.equal(okPw.points.length, 4);
  assert.equal(parsePiecewisePoints("0:0").ok, false);
  assert.equal(parsePiecewisePoints("5:0.5, 2:0.8").ok, false);
  assert.equal(parsePiecewisePoints("0:0, 12:1").ok, false);

  // All 5 MF editor inputs render cleanly
  const state = createDefaultConceptLabState();
  for (const mfType of ["triangular", "trapezoidal", "gaussian", "singleton", "piecewise_linear"]) {
    assert.ok(MF_USAGE_TR[mfType], `MF_USAGE_TR must define ${mfType}`);
    const mfHtml = buildConceptLabMfInputsMarkup({ mfType, mfCfg: state.mfConfigs[mfType] });
    assert.ok(mfHtml.includes("<input"));
  }

  // Glossary filtering works in Turkish locale and escapes search input
  const glossaryHtml = buildConceptLabGlossaryMarkup({
    glossary: CONCEPT_LAB_GLOSSARY,
    glossaryFilter: `Mamdani ${xss}`
  });
  assert.ok(glossaryHtml.includes('data-lab-glossary="true"'));
  assert.ok(!glossaryHtml.includes(xss));

  // Scenario tabs render all templates
  const templates = getConceptLabTemplates();
  const tabsHtml = buildConceptLabTabsMarkup({ templates, activeScenario: "özgürlük" });
  assert.ok(tabsHtml.includes('data-lab-scenario="özgürlük"'));
  assert.ok(tabsHtml.includes('data-lab-scenario="adalet"'));
  assert.ok(tabsHtml.includes('data-lab-scenario="sorites"'));
  assert.equal(WALKTHROUGH_STEPS_TR.length, 9);
});

test("4A-3: Concept Lab controller enforces hypothetical provenance, 5 MF builders, 3 operator families, undo cap, and devMode isolation", () => {
  const toasts = [];
  const { ctrl: blockedCtrl, getCounts } = makeController({ devMode: false, toasts });
  blockedCtrl.openConceptLab();
  assert.ok(toasts.some((m) => m.includes("Geliştirici Modunda")));
  blockedCtrl.renderConceptLab();
  assert.equal(getCounts().closedOthers, 1);

  const { ctrl } = makeController({ devMode: true });
  const templates = getConceptLabTemplates();

  // All 5 MF types build valid hypothetical_model (userConfirmed: false) FuzzySets
  for (const mfType of ["triangular", "trapezoidal", "gaussian", "singleton", "piecewise_linear"]) {
    ctrl.state.mfType = mfType;
    const set = ctrl.buildActiveMfSet(ctrl.state);
    assert.equal(set.membershipFunctionType, mfType);
    assert.equal(set.provenance, "hypothetical_model");
    assert.equal(set.userConfirmed, false, "Lab sandbox MF must NEVER be auto-marked userConfirmed");
  }

  // Freedom bundle preserves hypothetical_model provenance on sets, rules, and observations
  const bundle = ctrl.buildLabFreedomBundle(templates["özgürlük"], ctrl.state);
  assert.ok(bundle.sets.every((s) => s.provenance === "hypothetical_model" && s.userConfirmed === false));
  assert.ok(bundle.rules.every((r) => r.provenance === "hypothetical_model" && r.userConfirmed === false));
  assert.ok(bundle.observations.every((o) => o.provenance === "hypothetical_model" && o.userConfirmed === false));

  // Undo stack caps at 25 entries
  for (let i = 0; i < 30; i += 1) ctrl.pushConceptLabUndo();
  assert.equal(ctrl.undoStack.length, 25);

  // Pure body markup renders 3 operator families, sensitivity, true 5-layer Mamdani & decision preview
  const tpl = templates["özgürlük"];
  const dims = tpl.concept.dimensions;
  const bodyHtml = buildConceptLabBodyMarkup({
    labState: ctrl.state,
    undoCount: 1,
    tpl,
    dims,
    dimA: dims[0],
    dimB: dims[1],
    currValA: 0.85,
    currValB: 0.30,
    dimOpComparison: compareOperatorFamilies(0.85, 0.30, dims[0].label, dims[1].label),
    dimCauseEffect: computeDynamicCauseEffect(
      { valueA: 0.85, valueB: 0.30, labelA: dims[0].label, labelB: dims[1].label, operatorFamily: "min_max" },
      { valueA: 0.85, valueB: 0.60, labelA: dims[0].label, labelB: dims[1].label, operatorFamily: "min_max" }
    ),
    dimSensitivity: runSensitivityAnalysis({ valueA: 0.85, valueB: 0.30, labelA: dims[0].label, labelB: dims[1].label, operatorFamily: "min_max", delta: 0.1 }),
    dimDecisionPreview: computeDecisionImpactPreview({ conceptId: "özgürlük", valueA: 0.85, valueB: 0.30, prevValueA: 0.85, prevValueB: 0.30, labelA: dims[0].label, labelB: dims[1].label, operatorFamily: "min_max" }),
    trueMamdaniModel: runLabMamdaniModel({ conceptId: "özgürlük", rawA: 8, rawB: 2, operatorFamily: "min_max", defuzzificationMethod: "centroid" }),
    trueSensitivity: runTrueModelSensitivity({ conceptId: "özgürlük", rawA: 8, rawB: 2, operatorFamily: "min_max", defuzzificationMethod: "centroid", delta: 1.0 }),
    glossary: CONCEPT_LAB_GLOSSARY,
    operatorFamilies: OPERATOR_FAMILIES,
    membershipFunctionDocs: MEMBERSHIP_FUNCTION_DOCS,
    rankingScoreDisclaimerTr: RANKING_SCORE_DISCLAIMER_TR,
    fuzzyReplayCaveatTr: FUZZY_REPLAY_CAVEAT_TR
  });
  assert.ok(bodyHtml.includes('data-lab-operator-compare="true"'));
  assert.ok(bodyHtml.includes('data-lab-sensitivity="true"'));
  assert.ok(bodyHtml.includes('data-lab-decision-preview="true"'));
  assert.ok(bodyHtml.includes('data-lab-mamdani-layers="true"'));
  assert.ok(bodyHtml.includes('data-lab-explicit-import="true"'));
  assert.ok(bodyHtml.includes('id="conceptLabImportBtn"') && bodyHtml.includes("disabled"));
});

test("4A-4: Model transfer safety gate requires explicit confirmation, transfers atomically, rolls back cleanly, and performs zero network calls", () => {
  const originalFetch = globalThis.fetch;
  let fetchCalled = 0;
  globalThis.fetch = () => {
    fetchCalled += 1;
    throw new Error("Lab operations must never invoke network fetch");
  };

  try {
    const toasts = [];
    const { ctrl, fw, getCounts } = makeController({ devMode: true, toasts });
    const beforeStateJson = JSON.stringify(fw.getState());

    // 1. Transfer without checkbox confirmation MUST be blocked
    ctrl.state.confirmImportChecked = false;
    const blocked = ctrl.executeConfirmedModelImport();
    assert.equal(blocked.imported, false);
    assert.equal(blocked.reason, "explicit_confirmation_required");
    assert.equal(JSON.stringify(fw.getState()), beforeStateJson, "Blocked transfer must leave SADE workspace untouched");

    // 2. Transfer WITH explicit confirmation succeeds atomically
    ctrl.state.operatorFamily = "product";
    ctrl.state.importScope = "full_model";
    ctrl.state.confirmImportChecked = true;
    const res = ctrl.executeConfirmedModelImport();
    assert.equal(res.imported, true);
    assert.equal(ctrl.state.confirmImportChecked, false, "Confirmation checkbox must reset after transfer");
    assert.equal(ctrl.state.lastImportCanRollback, true);
    assert.equal(fw.getState().operatorFamily, "product");
    assert.equal(getCounts().syncCount, 1);
    assert.equal(getCounts().drawerCount, 1);

    // 3. Rollback restores prior workspace state completely
    const rb = ctrl.executeRollbackLastImport();
    assert.equal(rb.rolledBack, true);
    assert.equal(ctrl.state.lastImportCanRollback, false);
    assert.equal(fw.getState().operatorFamily, "min_max");
    assert.equal(getCounts().syncCount, 2);
    assert.equal(getCounts().drawerCount, 2);

    // 4. Failed transfer in devMode=false leaves zero partial changes
    const { ctrl: nonDevCtrl, fw: fw2 } = makeController({ devMode: false });
    const fw2Before = JSON.stringify(fw2.getState());
    nonDevCtrl.state.confirmImportChecked = true;
    const devBlocked = nonDevCtrl.executeConfirmedModelImport();
    assert.equal(devBlocked.imported, false);
    assert.equal(devBlocked.reason, "dev_mode_required");
    assert.equal(JSON.stringify(fw2.getState()), fw2Before);

    assert.equal(fetchCalled, 0, "Zero unauthorized network calls allowed");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("4A-5: Architectural boundaries — single facade, SADE Core purity, Escape binding, zero HttpOnly cookie reads, and index.html reduction", () => {
  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const indexLines = indexHtml.split("\n").length;
  assert.ok(indexLines < 7400, `index.html should drop well below Phase 3B (8,283 lines); got ${indexLines}`);

  // Single ES module facade in index.html
  const importMatches = [...indexHtml.matchAll(/^\s*import\s+[\s\S]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  assert.ok(importMatches.length >= 1);
  for (const spec of importMatches) {
    assert.equal(spec, "./src/adapters/browser-engine.js", `index.html must only import via browser-engine.js facade, found ${spec}`);
  }

  // Escape handler still closes Concept Lab (extracted to browser-bootstrap.js in Phase 4C)
  const bootstrapSrc = fs.readFileSync(path.join(REPO_ROOT, "src/adapters/browser-bootstrap.js"), "utf8");
  assert.ok((indexHtml + "\n" + bootstrapSrc).includes("closeConceptLab"));

  // All Phase 4A symbols exported through browser-engine.js
  const requiredExports = [
    "buildScientificStatusBadgeMarkup",
    "buildScientificCaseDetailMarkup",
    "buildScientificLabMarkup",
    "renderScientificLabIntoDom",
    "createDefaultConceptLabState",
    "renderAccessibleTooltip",
    "buildMembershipSvg",
    "parsePiecewisePoints",
    "buildConceptLabTabsMarkup",
    "buildConceptLabMfInputsMarkup",
    "buildConceptLabGlossaryMarkup",
    "buildConceptLabBodyMarkup",
    "bindConceptLabEvents",
    "createConceptLabController"
  ];
  for (const name of requiredExports) {
    assert.equal(typeof browserEngine[name], "function", `browser-engine.js must export ${name}`);
  }

  // Zero document.cookie reads in any src/ui/* or src/controllers/* module
  for (const dir of ["src/ui", "src/controllers"]) {
    const absDir = path.join(REPO_ROOT, dir);
    for (const file of fs.readdirSync(absDir).filter((f) => f.endsWith(".js"))) {
      const src = fs.readFileSync(path.join(absDir, file), "utf8");
      assert.ok(!src.includes("document.cookie"), `${dir}/${file} must never read HttpOnly cookies`);
    }
  }

  // SADE Core (src/core, src/reasoning, src/strategy) must never import src/ui or src/controllers
  function walkJs(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkJs(full));
      else if (entry.isFile() && entry.name.endsWith(".js")) out.push(full);
    }
    return out;
  }
  for (const coreDir of ["src/core", "src/reasoning", "src/strategy"]) {
    for (const file of walkJs(path.join(REPO_ROOT, coreDir))) {
      const src = fs.readFileSync(file, "utf8");
      assert.ok(!/from\s+["'][^"']*\/(?:ui|controllers)\//.test(src), `${file} must not import src/ui or src/controllers`);
    }
  }
});
