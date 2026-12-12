/**
 * Concept Laboratory Controller Module
 * (Frontend Modularization Phase 4A — Aşama 4).
 * Manages isolated Concept Lab sandbox state, undo stack, MF set construction,
 * explicit-confirmation atomic model transfer, and full rollback via explicit
 * dependencies. Never modifies SADE fuzzy math or active session without
 * explicit user confirmation.
 */

import {
  createDefaultConceptLabState,
  WALKTHROUGH_STEPS_TR,
  parsePiecewisePoints,
  buildConceptLabTabsMarkup
} from "../ui/concept-lab-components.js";
import {
  buildConceptLabBodyMarkup,
  bindConceptLabEvents
} from "../ui/concept-lab-view.js";

export function createConceptLabController({
  doc = typeof document !== "undefined" ? document : null,
  isDevMode,
  getFuzzyWorkspace,
  syncSadeState = () => {},
  renderReasoningDrawer = () => {},
  closeOtherDevModals = () => {},
  showToast = () => {},
  escapeHtml,
  constants = {},
  engine = {}
} = {}) {
  const {
    operatorFamilies = {},
    membershipFunctionDocs = {},
    conceptLabGlossary = [],
    rankingScoreDisclaimerTr = "",
    fuzzyReplayCaveatTr = ""
  } = constants;

  const {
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
  } = engine;

  const conceptLabState = createDefaultConceptLabState();
  let conceptLabPrevState = null;
  const conceptLabUndoStack = [];

  function pushConceptLabUndo() {
    conceptLabPrevState = JSON.parse(JSON.stringify(conceptLabState));
    conceptLabUndoStack.push(conceptLabPrevState);
    if (conceptLabUndoStack.length > 25) conceptLabUndoStack.shift();
  }

  function buildActiveMfSet(stateSnap = conceptLabState) {
    const mfType = stateSnap.mfType || "trapezoidal";
    const cfg = (stateSnap.mfConfigs && stateSnap.mfConfigs[mfType]) || {};
    const base = {
      setId: "lab_active_mf",
      conceptId: "özerklik",
      label: "Yüksek (Düzenlenebilir MF)",
      domainMin: 0,
      domainMax: 10,
      membershipFunctionType: mfType,
      provenance: "hypothetical_model",
      userConfirmed: false
    };
    if (mfType === "triangular") {
      return createFuzzySet({ ...base, membershipFunctionParameters: { a: cfg.a ?? 3, b: cfg.b ?? 6, c: cfg.c ?? 9 } });
    }
    if (mfType === "gaussian") {
      return createFuzzySet({ ...base, membershipFunctionParameters: { mean: cfg.mean ?? 7, sigma: cfg.sigma ?? 1.5 } });
    }
    if (mfType === "singleton") {
      return createFuzzySet({ ...base, membershipFunctionParameters: { c: cfg.x0 ?? 7 } });
    }
    if (mfType === "piecewise_linear") {
      const parsed = parsePiecewisePoints(cfg.pointsText || "0:0, 4:0.2, 7:0.8, 10:1");
      const pts = (parsed.ok ? parsed.points : [{ x: 0, mu: 0 }, { x: 10, mu: 1 }]).map((p) => ({ x: p.x, y: p.mu }));
      return createFuzzySet({ ...base, membershipFunctionParameters: { points: pts } });
    }
    const tp = stateSnap.mfConfigs?.trapezoidal || stateSnap.mfParams || { a: 5, b: 7.5, c: 10, d: 10 };
    return createFuzzySet({ ...base, membershipFunctionType: "trapezoidal", membershipFunctionParameters: { a: tp.a, b: tp.b, c: tp.c, d: tp.d } });
  }

  function buildLabFreedomBundle(tpl, stateSnap = conceptLabState) {
    const activeSet0 = buildActiveMfSet(stateSnap);
    const sets = tpl.exampleSets.map((s, idx) => {
      if (idx === 0) {
        return createFuzzySet({
          ...s,
          membershipFunctionType: activeSet0.membershipFunctionType,
          membershipFunctionParameters: activeSet0.membershipFunctionParameters,
          provenance: "hypothetical_model",
          userConfirmed: false
        });
      }
      return createFuzzySet({ ...s, provenance: "hypothetical_model", userConfirmed: false });
    });
    const rules = tpl.exampleRules.map((r) => createFuzzyRule({
      ...r,
      operatorFamily: stateSnap.operatorFamily,
      provenance: "hypothetical_model",
      userConfirmed: false
    }));
    const observations = [
      createFuzzyObservation({
        observationId: "lab_auto",
        conceptId: "özerklik",
        observationValue: stateSnap.autonomyVal,
        provenance: "hypothetical_model",
        userConfirmed: false
      }),
      createFuzzyObservation({
        observationId: "lab_coerc",
        conceptId: "baskı",
        observationValue: stateSnap.coercionVal,
        provenance: "hypothetical_model",
        userConfirmed: false
      })
    ];
    return { concepts: [tpl.concept], sets, rules, observations };
  }

  function executeConfirmedModelImport() {
    if (!isDevMode()) return { imported: false, reason: "dev_mode_required" };
    if (!conceptLabState.confirmImportChecked) return { imported: false, reason: "explicit_confirmation_required" };

    const templates = getConceptLabTemplates();
    const tplNow = templates[conceptLabState.activeScenario] || templates["özgürlük"];
    const fw = typeof getFuzzyWorkspace === "function" ? getFuzzyWorkspace() : null;
    if (!fw || typeof fw.importModelFromLab !== "function") {
      return { imported: false, reason: "fuzzy_workspace_unavailable" };
    }

    const mamdaniCfg = buildDefaultLabMamdaniConfig(conceptLabState.activeScenario, null, conceptLabState.operatorFamily);
    const dimsNow = tplNow.concept.dimensions || [];
    const rawA = Math.round(((dimsNow[0] ? (conceptLabState.dimensionRatings[dimsNow[0].dimensionId] ?? 0.8) : 0.8) * 10) * 10) / 10;
    const rawB = Math.round(((dimsNow[1] ? (conceptLabState.dimensionRatings[dimsNow[1].dimensionId] ?? 0.2) : 0.2) * 10) * 10) / 10;
    const mamdaniCheck = runLabMamdaniModel({
      conceptId: conceptLabState.activeScenario,
      rawA,
      rawB,
      operatorFamily: conceptLabState.operatorFamily,
      defuzzificationMethod: conceptLabState.defuzzificationMethod
    });
    const activeMfSet = buildActiveMfSet(conceptLabState);
    const importedSets = [...mamdaniCfg.sets, ...(activeMfSet && !mamdaniCfg.sets.some((s) => s.setId === activeMfSet.setId) ? [activeMfSet] : [])];
    const importedRules = mamdaniCfg.rules.map((r) => createFuzzyRule({
      ...r,
      operatorFamily: conceptLabState.operatorFamily,
      provenance: "user_confirmed",
      userConfirmed: true
    }));
    const importedObservations = [
      createFuzzyObservation({ observationId: `lab_obs_${mamdaniCfg.inAId}`, conceptId: mamdaniCfg.inAId, observationValue: rawA, provenance: "user_confirmed", userConfirmed: true }),
      createFuzzyObservation({ observationId: `lab_obs_${mamdaniCfg.inBId}`, conceptId: mamdaniCfg.inBId, observationValue: rawB, provenance: "user_confirmed", userConfirmed: true }),
      ...dimsNow.map((d) => createFuzzyObservation({
        observationId: `imported_${d.dimensionId}_${Date.now()}`,
        conceptId: tplNow.concept.conceptId,
        subject: d.label,
        membershipDegree: conceptLabState.dimensionRatings[d.dimensionId] ?? 0.5,
        context: { contextId: d.dimensionId, label: d.label },
        provenance: "user_confirmed",
        userConfirmed: true
      }))
    ];
    const res = fw.importModelFromLab({
      concept: tplNow.concept,
      concepts: [
        { conceptId: mamdaniCfg.inAId, label: dimsNow[0]?.label || mamdaniCfg.inAId },
        { conceptId: mamdaniCfg.inBId, label: dimsNow[1]?.label || mamdaniCfg.inBId },
        { conceptId: mamdaniCfg.outId, label: tplNow.concept.label }
      ],
      operatorFamily: conceptLabState.operatorFamily,
      defuzzificationMethod: conceptLabState.defuzzificationMethod,
      sets: importedSets,
      observations: importedObservations,
      rules: importedRules,
      expectedOutputValue: mamdaniCheck.layers.E_defuzzifiedResult.value,
      reproductionTolerance: 0.05
    }, {
      explicitUserConfirmation: true,
      importScope: conceptLabState.importScope || "full_model"
    });

    if (res && res.imported) {
      syncSadeState();
      renderReasoningDrawer();
      conceptLabState.confirmImportChecked = false;
      conceptLabState.lastImportCanRollback = Boolean(res.canRollback);
      showToast("Önizlenen kavram modeli atomik olarak aktif diyaloğa aktarıldı.");
    } else {
      showToast(`Aktarım geri alındı: ${res?.reason || "doğrulama hatası"}`);
    }
    renderConceptLab();
    return res;
  }

  function executeRollbackLastImport() {
    const fw = typeof getFuzzyWorkspace === "function" ? getFuzzyWorkspace() : null;
    if (!fw || typeof fw.rollbackLastImport !== "function") {
      return { rolledBack: false, reason: "fuzzy_workspace_unavailable" };
    }
    const rb = fw.rollbackLastImport();
    if (rb && rb.rolledBack) {
      conceptLabState.lastImportCanRollback = false;
      syncSadeState();
      renderReasoningDrawer();
      showToast("Son laboratuvar aktarımı eksiksiz geri alındı.");
      renderConceptLab();
    }
    return rb;
  }

  function closeConceptLab() {
    if (!doc) return;
    const modal = doc.getElementById("conceptLabModal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  }

  function renderConceptLab() {
    if (!isDevMode()) {
      closeConceptLab();
      closeOtherDevModals();
      return;
    }
    if (!doc) return;
    const templates = getConceptLabTemplates();
    const tabsEl = doc.getElementById("conceptLabScenarioTabs");
    const bodyEl = doc.getElementById("conceptLabBody");
    if (!tabsEl || !bodyEl) return;

    tabsEl.innerHTML = buildConceptLabTabsMarkup({
      templates,
      activeScenario: conceptLabState.activeScenario,
      escapeHtml
    });

    const tpl = templates[conceptLabState.activeScenario] || templates["özgürlük"];
    const dims = tpl.concept.dimensions || [];
    const dimA = dims[0] || { dimensionId: "düşünsel_özgürlük", label: "Düşünsel Özgürlük" };
    const dimB = dims[1] || { dimensionId: "ekonomik_özgürlük", label: "Ekonomik Özgürlük" };
    const currValA = Number((conceptLabState.dimensionRatings[dimA.dimensionId] ?? 0.5).toFixed(2));
    const currValB = Number((conceptLabState.dimensionRatings[dimB.dimensionId] ?? 0.5).toFixed(2));
    const prevValA = conceptLabPrevState ? Number((conceptLabPrevState.dimensionRatings?.[dimA.dimensionId] ?? currValA).toFixed(2)) : currValA;
    const prevValB = conceptLabPrevState ? Number((conceptLabPrevState.dimensionRatings?.[dimB.dimensionId] ?? currValB).toFixed(2)) : currValB;

    const dimOpComparison = compareOperatorFamilies(currValA, currValB, dimA.label, dimB.label);
    const dimCauseEffect = computeDynamicCauseEffect(
      { valueA: prevValA, valueB: prevValB, labelA: dimA.label, labelB: dimB.label, operatorFamily: conceptLabPrevState?.operatorFamily || conceptLabState.operatorFamily },
      { valueA: currValA, valueB: currValB, labelA: dimA.label, labelB: dimB.label, operatorFamily: conceptLabState.operatorFamily }
    );
    const dimSensitivity = runSensitivityAnalysis({
      valueA: currValA,
      valueB: currValB,
      labelA: dimA.label,
      labelB: dimB.label,
      operatorFamily: conceptLabState.operatorFamily,
      delta: 0.1
    });
    const dimDecisionPreview = computeDecisionImpactPreview({
      conceptId: tpl.concept.conceptId,
      valueA: currValA,
      valueB: currValB,
      prevValueA: prevValA,
      prevValueB: prevValB,
      labelA: dimA.label,
      labelB: dimB.label,
      operatorFamily: conceptLabState.operatorFamily
    });
    const trueMamdaniModel = runLabMamdaniModel({
      conceptId: tpl.concept.conceptId,
      rawA: conceptLabState.autonomy,
      rawB: conceptLabState.coercion,
      labelA: tpl.concept.conceptId === "adalet" ? "Fırsat Eşitliği" : "Özerklik",
      labelB: tpl.concept.conceptId === "adalet" ? "Yapısal Engel" : "Baskı",
      operatorFamily: conceptLabState.operatorFamily,
      defuzzificationMethod: conceptLabState.defuzzificationMethod
    });
    const trueSensitivity = runTrueModelSensitivity({
      conceptId: tpl.concept.conceptId,
      rawA: conceptLabState.autonomy,
      rawB: conceptLabState.coercion,
      labelA: tpl.concept.conceptId === "adalet" ? "Fırsat Eşitliği" : "Özerklik",
      labelB: tpl.concept.conceptId === "adalet" ? "Yapısal Engel" : "Baskı",
      operatorFamily: conceptLabState.operatorFamily,
      defuzzificationMethod: conceptLabState.defuzzificationMethod,
      delta: 1.0
    });

    let activeInference = null;
    if (conceptLabState.activeScenario === "özgürlük") {
      const bundle = buildLabFreedomBundle(tpl, conceptLabState);
      activeInference = runFuzzyInference({
        ...bundle,
        operatorFamily: conceptLabState.operatorFamily,
        defuzzificationMethod: conceptLabState.defuzzificationMethod,
        requireUserConfirmation: false,
        allowIllustrativeExamples: true
      });
    }

    let soritesComparison = null;
    let soritesCurve = null;
    let mfCurve = null;
    let mfMarkerX = 0;
    let mfEvalSample = { x: 0, mu: 0 };

    if (conceptLabState.activeScenario === "sorites") {
      soritesComparison = compareSoritesModels(conceptLabState.soritesGrains);
      soritesCurve = sampleMembershipCurve(tpl.exampleSets[0], 40);
    } else {
      const activeMfSet = buildActiveMfSet(conceptLabState);
      mfCurve = sampleMembershipCurve(activeMfSet, 40);
      mfMarkerX = conceptLabState.activeScenario === "özgürlük" ? conceptLabState.autonomyVal : Number((currValA * 10).toFixed(2));
      mfEvalSample = mfCurve.samples.reduce(
        (best, s) => (Math.abs(s.x - mfMarkerX) < Math.abs(best.x - mfMarkerX) ? s : best),
        mfCurve.samples[0] || { x: 0, mu: 0 }
      );
    }

    const fw = typeof getFuzzyWorkspace === "function" ? getFuzzyWorkspace() : null;
    const workspaceOperatorFamily = fw?.getState?.()?.operatorFamily || "min_max";

    bodyEl.innerHTML = buildConceptLabBodyMarkup({
      labState: conceptLabState,
      undoCount: conceptLabUndoStack.length,
      tpl,
      dims,
      dimA,
      dimB,
      currValA,
      currValB,
      dimOpComparison,
      dimCauseEffect,
      dimSensitivity,
      dimDecisionPreview,
      trueMamdaniModel,
      trueSensitivity,
      activeInference,
      soritesComparison,
      soritesCurve,
      mfCurve,
      mfMarkerX,
      mfEvalSample,
      workspaceOperatorFamily,
      glossary: conceptLabGlossary,
      operatorFamilies,
      membershipFunctionDocs,
      rankingScoreDisclaimerTr,
      fuzzyReplayCaveatTr,
      escapeHtml
    });

    bindConceptLabEvents({
      doc,
      tabsEl,
      bodyEl,
      handlers: {
        onSelectScenario: (scenarioKey) => {
          pushConceptLabUndo();
          conceptLabState.activeScenario = scenarioKey;
          conceptLabState.mfError = "";
          conceptLabState.mfSuggestion = "";
          renderConceptLab();
        },
        onToggleIntro: () => {
          conceptLabState.introOpen = !conceptLabState.introOpen;
          renderConceptLab();
        },
        onUndo: () => {
          const prev = conceptLabUndoStack.pop();
          if (prev) {
            conceptLabPrevState = conceptLabUndoStack.length ? conceptLabUndoStack[conceptLabUndoStack.length - 1] : null;
            Object.assign(conceptLabState, prev);
            renderConceptLab();
          }
        },
        onSnapshot: () => {
          conceptLabState.compareSnapshot = {
            scenario: conceptLabState.activeScenario,
            scenarioLabel: tpl.concept.label,
            dimLabelA: dimA.label,
            dimLabelB: dimB.label,
            dimValA: currValA,
            dimValB: currValB,
            minResult: dimOpComparison.comparisons.find((c) => c.familyId === "min_max")?.result ?? 0,
            prodResult: dimOpComparison.comparisons.find((c) => c.familyId === "product")?.result ?? 0,
            lukResult: dimOpComparison.comparisons.find((c) => c.familyId === "lukasiewicz")?.result ?? 0,
            autonomyVal: conceptLabState.autonomyVal,
            coercionVal: conceptLabState.coercionVal,
            mamdaniOutput: activeInference?.outputValue ?? null,
            operatorFamily: conceptLabState.operatorFamily
          };
          renderConceptLab();
        },
        onReset: () => {
          pushConceptLabUndo();
          const keepScenario = conceptLabState.activeScenario;
          const fresh = createDefaultConceptLabState();
          fresh.activeScenario = keepScenario;
          Object.assign(conceptLabState, fresh);
          renderConceptLab();
        },
        onClear: () => {
          pushConceptLabUndo();
          for (const d of dims) {
            conceptLabState.dimensionRatings[d.dimensionId] = 0.5;
          }
          conceptLabState.compareSnapshot = null;
          conceptLabState.confirmImportChecked = false;
          conceptLabState.glossaryFilter = "";
          conceptLabState.openTooltipId = null;
          conceptLabState.mfError = "";
          conceptLabState.mfSuggestion = "";
          renderConceptLab();
        },
        onStepPrev: () => {
          conceptLabState.walkthroughStep = Math.max(0, conceptLabState.walkthroughStep - 1);
          renderConceptLab();
        },
        onStepNext: () => {
          conceptLabState.walkthroughStep = Math.min(WALKTHROUGH_STEPS_TR.length - 1, conceptLabState.walkthroughStep + 1);
          renderConceptLab();
        },
        onToggleTooltip: (id) => {
          conceptLabState.openTooltipId = conceptLabState.openTooltipId === id ? null : id;
          renderConceptLab();
        },
        onSoritesChange: (val) => {
          pushConceptLabUndo();
          conceptLabState.soritesGrains = val;
          renderConceptLab();
        },
        onOperatorFamilyChange: (family) => {
          pushConceptLabUndo();
          conceptLabState.operatorFamily = family;
          renderConceptLab();
        },
        onAutonomyChange: (val) => {
          pushConceptLabUndo();
          conceptLabState.autonomyVal = val;
          renderConceptLab();
        },
        onCoercionChange: (val) => {
          pushConceptLabUndo();
          conceptLabState.coercionVal = val;
          renderConceptLab();
        },
        onMfTypeChange: (mfType) => {
          pushConceptLabUndo();
          conceptLabState.mfType = mfType;
          conceptLabState.mfError = "";
          conceptLabState.mfSuggestion = "";
          renderConceptLab();
        },
        onTrapezoidalParamChange: (key, val) => {
          const next = { ...conceptLabState.mfConfigs.trapezoidal, [key]: val };
          if (Number.isFinite(val) && val >= 0 && val <= 10 && next.a <= next.b && next.b <= next.c && next.c <= next.d) {
            pushConceptLabUndo();
            conceptLabState.mfConfigs.trapezoidal = next;
            conceptLabState.mfParams = { ...next };
            conceptLabState.mfError = "";
            conceptLabState.mfSuggestion = "";
          } else {
            conceptLabState.mfError = "Trapezoid sınırları 0 ≤ a ≤ b ≤ c ≤ d ≤ 10 koşulunu sağlamalıdır.";
            conceptLabState.mfSuggestion = "Örnek geçerli değerler: a=5, b=7.5, c=10, d=10.";
          }
          renderConceptLab();
        },
        onTriangularParamChange: (key, val) => {
          const next = { ...conceptLabState.mfConfigs.triangular, [key]: val };
          if (Number.isFinite(val) && val >= 0 && val <= 10 && next.a <= next.b && next.b <= next.c) {
            pushConceptLabUndo();
            conceptLabState.mfConfigs.triangular = next;
            conceptLabState.mfError = "";
            conceptLabState.mfSuggestion = "";
          } else {
            conceptLabState.mfError = "Üçgen sınırları 0 ≤ a ≤ b ≤ c ≤ 10 koşulunu sağlamalıdır.";
            conceptLabState.mfSuggestion = "Örnek geçerli değerler: a=3, b=6, c=9.";
          }
          renderConceptLab();
        },
        onGaussianMeanChange: (val) => {
          if (Number.isFinite(val) && val >= 0 && val <= 10) {
            pushConceptLabUndo();
            conceptLabState.mfConfigs.gaussian = { ...conceptLabState.mfConfigs.gaussian, mean: val };
            conceptLabState.mfError = "";
            conceptLabState.mfSuggestion = "";
          } else {
            conceptLabState.mfError = "Gaussian merkez değeri (mean) 0 ile 10 arasında olmalıdır.";
            conceptLabState.mfSuggestion = "Örnek: mean=7, sigma=1.5.";
          }
          renderConceptLab();
        },
        onGaussianSigmaChange: (val) => {
          if (Number.isFinite(val) && val > 0 && val <= 5) {
            pushConceptLabUndo();
            conceptLabState.mfConfigs.gaussian = { ...conceptLabState.mfConfigs.gaussian, sigma: val };
            conceptLabState.mfError = "";
            conceptLabState.mfSuggestion = "";
          } else {
            conceptLabState.mfError = "Gaussian yayılımı (sigma) 0'dan büyük ve en fazla 5 olmalıdır.";
            conceptLabState.mfSuggestion = "Örnek: sigma=1.5 deneyin.";
          }
          renderConceptLab();
        },
        onSingletonX0Change: (val) => {
          if (Number.isFinite(val) && val >= 0 && val <= 10) {
            pushConceptLabUndo();
            conceptLabState.mfConfigs.singleton = { x0: val };
            conceptLabState.mfError = "";
            conceptLabState.mfSuggestion = "";
          } else {
            conceptLabState.mfError = "Singleton noktası (x0) 0 ile 10 arasında olmalıdır.";
            conceptLabState.mfSuggestion = "Örnek: x0=7.";
          }
          renderConceptLab();
        },
        onPiecewiseChange: (rawText) => {
          const parsed = parsePiecewisePoints(rawText);
          if (parsed.ok) {
            pushConceptLabUndo();
            conceptLabState.mfConfigs.piecewise_linear = { pointsText: rawText };
            conceptLabState.mfError = "";
            conceptLabState.mfSuggestion = "";
          } else {
            conceptLabState.mfError = parsed.error;
            conceptLabState.mfSuggestion = parsed.suggestion;
          }
          renderConceptLab();
        },
        onDimensionChange: (dimId, val) => {
          pushConceptLabUndo();
          conceptLabState.dimensionRatings[dimId] = val;
          renderConceptLab();
        },
        onGlossaryFilterChange: (text) => {
          conceptLabState.glossaryFilter = text;
          renderConceptLab();
        },
        onConfirmImportChange: (checked) => {
          conceptLabState.confirmImportChecked = checked;
          renderConceptLab();
        },
        onImportScopeChange: (scope) => {
          conceptLabState.importScope = scope;
          renderConceptLab();
        },
        onImportModel: () => executeConfirmedModelImport(),
        onRollbackImport: () => executeRollbackLastImport()
      }
    });
  }

  function openConceptLab() {
    if (!isDevMode()) {
      showToast("Kavram Laboratuvarı yalnızca Geliştirici Modunda kullanılabilir.");
      return;
    }
    if (!doc) return;
    const modal = doc.getElementById("conceptLabModal");
    if (!modal) return;
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    renderConceptLab();
  }

  function setAdvancedView(enabled) {
    conceptLabState.advancedView = Boolean(enabled);
    renderConceptLab();
  }

  return {
    state: conceptLabState,
    undoStack: conceptLabUndoStack,
    pushConceptLabUndo,
    buildActiveMfSet,
    buildLabFreedomBundle,
    executeConfirmedModelImport,
    executeRollbackLastImport,
    renderConceptLab,
    openConceptLab,
    closeConceptLab,
    setAdvancedView
  };
}
