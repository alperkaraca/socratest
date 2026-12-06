/**
 * Socratest Sprint 04.1 — Guided Concept Laboratory Deterministic Analytics
 *
 * Powers:
 * - True Mamdani 5-layer inference model (Raw Observation -> Fuzzified Membership ->
 *   Rule Activation -> Aggregated Output -> Optional Defuzzified Centroid)
 * - True One-at-a-Time Model Sensitivity Analysis running the real `runFuzzyInference` engine
 * - Clearly labeled Simplified Educational T-Norm Comparison (distinct from Mamdani output)
 * - Real Strategy Engine Decision Impact Preview with 5-stage change chain
 * - Technical Glossary (21 terms)
 *
 * 100% local, deterministic, zero network calls, 100% isolated from active user dialogue state.
 */
import { OPERATOR_FAMILIES } from "./operators.js";
import { roundFuzzy, createFuzzySet, createFuzzyRule, createFuzzyObservation } from "./model.js";
import { evaluateMembership } from "./membership.js";
import { runFuzzyInference } from "./inference.js";
import { selectSocraticStrategy } from "../../strategy/engine.js";

/**
 * Simplified educational T-norm comparison (explicitly labeled as separate from Mamdani inference).
 */
export function compareOperatorFamilies(valA, valB, labelA = "Ölçüt A", labelB = "Ölçüt B") {
  const a = Math.max(0, Math.min(1, Number(valA) || 0));
  const b = Math.max(0, Math.min(1, Number(valB) || 0));
  const minVal = roundFuzzy(OPERATOR_FAMILIES.min_max.and(a, b));
  const prodVal = roundFuzzy(OPERATOR_FAMILIES.product.and(a, b));
  const lukVal = roundFuzzy(OPERATOR_FAMILIES.lukasiewicz.and(a, b));

  return {
    isEducationalTNormExample: true,
    isMamdaniInference: false,
    sectionLabelTr: "Basitleştirilmiş T-Norm Eğitim Örneği (Gerçek Mamdani Çıkarımından Ayrı)",
    inputs: { [labelA]: roundFuzzy(a), [labelB]: roundFuzzy(b) },
    comparisons: [
      {
        familyId: "min_max",
        nameTr: "Minimum (Zadeh)",
        formula: "AND(a, b) = min(a, b)",
        result: minVal,
        explanationTr: "En düşük dereceye sahip ölçüt birleşik sonucu belirler."
      },
      {
        familyId: "product",
        nameTr: "Product (Çarpım)",
        formula: "AND(a, b) = a × b",
        result: prodVal,
        explanationTr: "Her iki koşuldaki eksiklik birleşik sonucu birlikte etkiler."
      },
      {
        familyId: "lukasiewicz",
        nameTr: "Łukasiewicz",
        formula: "AND(a, b) = max(0, a + b − 1)",
        result: lukVal,
        explanationTr: "İki derecenin toplamı 1'i aşmadığında birleşik üyelik sıfır olur."
      }
    ],
    noteTr: "Hiçbir matematiksel operatör nesnel olarak üstün felsefi yaklaşım değildir; her biri ölçütlerin nasıl etkileştiğine dair farklı bir modelleme varsayımıdır."
  };
}

/**
 * Builds the default 2-input Mamdani model for Özgürlük or Adalet (or uses custom sets/rules).
 */
export function buildDefaultLabMamdaniConfig(conceptId = "özgürlük", customSets = null, operatorFamily = "min_max") {
  const isAdalet = conceptId === "adalet";
  const inAId = isAdalet ? "firsat_esitligi" : "ozerklik";
  const inBId = isAdalet ? "yapısal_engel" : "baski";
  const outId = isAdalet ? "adalet" : "ozgurluk";

  const defaultSets = [
    createFuzzySet({ setId: `${inAId}_dusuk`, conceptId: inAId, label: "düşük", domainMin: 0, domainMax: 10, membershipFunctionType: "trapezoidal", membershipFunctionParameters: { a: 0, b: 0, c: 2.5, d: 5 }, userConfirmed: true, provenance: "hypothetical_model" }),
    createFuzzySet({ setId: `${inAId}_yuksek`, conceptId: inAId, label: "yüksek", domainMin: 0, domainMax: 10, membershipFunctionType: "trapezoidal", membershipFunctionParameters: { a: 4.5, b: 7.5, c: 10, d: 10 }, userConfirmed: true, provenance: "hypothetical_model" }),
    createFuzzySet({ setId: `${inBId}_dusuk`, conceptId: inBId, label: "düşük", domainMin: 0, domainMax: 10, membershipFunctionType: "trapezoidal", membershipFunctionParameters: { a: 0, b: 0, c: 2.5, d: 5.5 }, userConfirmed: true, provenance: "hypothetical_model" }),
    createFuzzySet({ setId: `${inBId}_yuksek`, conceptId: inBId, label: "yüksek", domainMin: 0, domainMax: 10, membershipFunctionType: "trapezoidal", membershipFunctionParameters: { a: 4.5, b: 7.5, c: 10, d: 10 }, userConfirmed: true, provenance: "hypothetical_model" }),
    createFuzzySet({ setId: `${outId}_dusuk`, conceptId: outId, label: "düşük", domainMin: 0, domainMax: 10, membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 2, c: 5 }, userConfirmed: true, provenance: "hypothetical_model" }),
    createFuzzySet({ setId: `${outId}_orta`, conceptId: outId, label: "orta", domainMin: 0, domainMax: 10, membershipFunctionType: "triangular", membershipFunctionParameters: { a: 2.5, b: 5, c: 7.5 }, userConfirmed: true, provenance: "hypothetical_model" }),
    createFuzzySet({ setId: `${outId}_yuksek`, conceptId: outId, label: "yüksek", domainMin: 0, domainMax: 10, membershipFunctionType: "triangular", membershipFunctionParameters: { a: 5, b: 8, c: 10 }, userConfirmed: true, provenance: "hypothetical_model" })
  ];

  const sets = Array.isArray(customSets) && customSets.length > 0 ? customSets : defaultSets;

  const rules = [
    createFuzzyRule({
      ruleId: `lab_r1_${outId}`,
      antecedents: [{ conceptId: inAId, setId: `${inAId}_yuksek` }, { conceptId: inBId, setId: `${inBId}_dusuk` }],
      connective: "AND",
      consequent: { conceptId: outId, setId: `${outId}_yuksek` },
      operatorFamily,
      userConfirmed: true,
      provenance: "hypothetical_model"
    }),
    createFuzzyRule({
      ruleId: `lab_r2_${outId}`,
      antecedents: [{ conceptId: inAId, setId: `${inAId}_yuksek` }, { conceptId: inBId, setId: `${inBId}_yuksek` }],
      connective: "AND",
      consequent: { conceptId: outId, setId: `${outId}_orta` },
      operatorFamily,
      userConfirmed: true,
      provenance: "hypothetical_model"
    }),
    createFuzzyRule({
      ruleId: `lab_r3_${outId}`,
      antecedents: [{ conceptId: inAId, setId: `${inAId}_dusuk` }, { conceptId: inBId, setId: `${inBId}_yuksek` }],
      connective: "AND",
      consequent: { conceptId: outId, setId: `${outId}_dusuk` },
      operatorFamily,
      userConfirmed: true,
      provenance: "hypothetical_model"
    })
  ];

  return { inAId, inBId, outId, sets, rules };
}

/**
 * True 5-layer Mamdani fuzzy inference execution for Concept Laboratory (§14).
 * Explicitly separates:
 * A. Raw Observation (0–10 slider + normalized 0–1 value)
 * B. Fuzzified Membership Degree (computed via real `evaluateMembership` on active MF)
 * C. Rule Activations (computed via real `runFuzzyInference`)
 * D. Aggregated Output (explicitly distinguishes no_active_output from numeric 0)
 * E. Optional Defuzzified Result (centroid, null when no rules fire)
 */
export function runLabMamdaniModel({
  conceptId = "özgürlük",
  rawA = 8,
  rawB = 2,
  labelA = "Özerklik",
  labelB = "Baskı",
  customSets = null,
  customRules = null,
  operatorFamily = "min_max",
  defuzzificationMethod = "centroid"
} = {}) {
  const cfg = buildDefaultLabMamdaniConfig(conceptId, customSets, operatorFamily);
  const rules = Array.isArray(customRules) && customRules.length > 0 ? customRules : cfg.rules;
  const valA = Math.max(0, Math.min(10, Number(rawA)));
  const valB = Math.max(0, Math.min(10, Number(rawB)));

  const observations = [
    createFuzzyObservation({ observationId: `lab_obs_${cfg.inAId}`, conceptId: cfg.inAId, observationValue: valA, userConfirmed: true, provenance: "hypothetical_model" }),
    createFuzzyObservation({ observationId: `lab_obs_${cfg.inBId}`, conceptId: cfg.inBId, observationValue: valB, userConfirmed: true, provenance: "hypothetical_model" })
  ];

  // Layer B: real fuzzified membership degrees from active MF curves (NOT raw/10!)
  const setAHigh = cfg.sets.find(s => s.setId === `${cfg.inAId}_yuksek`);
  const setALow = cfg.sets.find(s => s.setId === `${cfg.inAId}_dusuk`);
  const setBHigh = cfg.sets.find(s => s.setId === `${cfg.inBId}_yuksek`);
  const setBLow = cfg.sets.find(s => s.setId === `${cfg.inBId}_dusuk`);

  const evalMu = (set, x) => {
    if (!set) return null;
    const r = evaluateMembership(set, x);
    return r && r.status === "defined" && typeof r.value === "number" ? roundFuzzy(r.value) : null;
  };
  const muAHigh = evalMu(setAHigh, valA);
  const muALow = evalMu(setALow, valA);
  const muBHigh = evalMu(setBHigh, valB);
  const muBLow = evalMu(setBLow, valB);

  // Layers C, D, E: real Mamdani inference
  const inference = runFuzzyInference({
    sets: cfg.sets,
    rules,
    observations,
    operatorFamily,
    defuzzificationMethod,
    samplingResolution: 100,
    requireUserConfirmation: false,
    strictDomain: true
  });

  const activeById = new Map((inference.activatedRules || []).map(ra => [ra.ruleId, ra]));
  const activations = rules.map(rule => {
    const ar = activeById.get(rule.ruleId);
    const deg = inference.ruleActivationDegrees && typeof inference.ruleActivationDegrees[rule.ruleId] === "number"
      ? inference.ruleActivationDegrees[rule.ruleId]
      : (ar ? ar.activationDegree : 0);
    return {
      ruleId: rule.ruleId,
      consequentSetId: ar?.consequentSetId || rule.consequent?.setId || "",
      activation: roundFuzzy(deg || 0)
    };
  });
  const maxActivation = activations.reduce((m, r) => Math.max(m, r.activation), 0);
  const hasOutput = maxActivation > 0 && inference.status === "complete";
  const rawCentroid = typeof inference.outputValue === "number"
    ? inference.outputValue
    : (typeof inference.defuzzification?.value === "number" ? inference.defuzzification.value : null);
  const centroid = hasOutput && typeof rawCentroid === "number"
    ? roundFuzzy(rawCentroid)
    : null;

  return {
    conceptId,
    operatorFamily,
    defuzzificationMethod,
    isMamdaniInference: true,
    layers: {
      A_rawObservations: {
        [labelA]: { raw: valA, scale: "0-10", normalized: roundFuzzy(valA / 10) },
        [labelB]: { raw: valB, scale: "0-10", normalized: roundFuzzy(valB / 10) }
      },
      B_fuzzifiedMemberships: {
        [labelA]: { yuksek: muAHigh, dusuk: muALow },
        [labelB]: { yuksek: muBHigh, dusuk: muBLow }
      },
      C_ruleActivations: activations,
      D_aggregatedOutput: {
        hasOutput,
        maxActivation: roundFuzzy(maxActivation),
        status: hasOutput ? "aggregated" : "no_active_output",
        noteTr: hasOutput
          ? `En yüksek kural aktivasyonu ${roundFuzzy(maxActivation)} ile birleşik çıktı eğrisi oluşturuldu.`
          : "Mevcut girdilerle hiçbir kural ateşlenmedi; bu durum sıfır sonuç değil, çıktı oluşmaması olarak raporlanır."
      },
      E_defuzzifiedResult: {
        method: defuzzificationMethod,
        value: centroid,
        normalized: centroid !== null ? roundFuzzy(centroid / 10) : null,
        status: defuzzificationMethod === "none" ? "skipped_by_policy" : (centroid !== null ? "computed" : "no_active_output")
      }
    },
    inference
  };
}

/**
 * True one-at-a-time sensitivity analysis running the real Mamdani inference engine (§14).
 */
export function runTrueModelSensitivity({
  conceptId = "özgürlük",
  rawA = 8,
  rawB = 2,
  labelA = "Özerklik",
  labelB = "Baskı",
  customSets = null,
  customRules = null,
  operatorFamily = "min_max",
  defuzzificationMethod = "centroid",
  delta = 1.0
} = {}) {
  const base = runLabMamdaniModel({ conceptId, rawA, rawB, labelA, labelB, customSets, customRules, operatorFamily, defuzzificationMethod });

  const nextA = Math.min(10, roundFuzzy(rawA + delta));
  const nextB = Math.min(10, roundFuzzy(rawB + delta));
  const stepA = roundFuzzy(nextA - rawA);
  const stepB = roundFuzzy(nextB - rawB);

  const runA = runLabMamdaniModel({ conceptId, rawA: nextA, rawB, labelA, labelB, customSets, customRules, operatorFamily, defuzzificationMethod });
  const runB = runLabMamdaniModel({ conceptId, rawA, rawB: nextB, labelA, labelB, customSets, customRules, operatorFamily, defuzzificationMethod });

  const baseCentroid = base.layers.E_defuzzifiedResult.value;
  const centA = runA.layers.E_defuzzifiedResult.value;
  const centB = runB.layers.E_defuzzifiedResult.value;

  const baseMuA = base.layers.B_fuzzifiedMemberships[labelA].yuksek ?? 0;
  const nextMuA = runA.layers.B_fuzzifiedMemberships[labelA].yuksek ?? 0;
  const baseMuB = base.layers.B_fuzzifiedMemberships[labelB].yuksek ?? 0;
  const nextMuB = runB.layers.B_fuzzifiedMemberships[labelB].yuksek ?? 0;

  const baseAct = base.layers.D_aggregatedOutput.maxActivation;
  const actA = runA.layers.D_aggregatedOutput.maxActivation;
  const actB = runB.layers.D_aggregatedOutput.maxActivation;

  return {
    method: "one_at_a_time_true_mamdani",
    isMamdaniInference: true,
    operatorFamily,
    delta,
    baseline: {
      [labelA]: rawA,
      [labelB]: rawB,
      centroid: baseCentroid,
      maxActivation: baseAct,
      hasOutput: base.layers.D_aggregatedOutput.hasOutput
    },
    variations: [
      {
        parameter: labelA,
        heldConstant: labelB,
        beforeRaw: rawA,
        afterRaw: nextA,
        deltaMembershipHigh: roundFuzzy(nextMuA - baseMuA),
        deltaMaxRuleActivation: roundFuzzy(actA - baseAct),
        beforeCentroid: baseCentroid,
        afterCentroid: centA,
        deltaCentroid: (baseCentroid !== null && centA !== null) ? roundFuzzy(centA - baseCentroid) : null,
        localSensitivity: (stepA > 0 && baseCentroid !== null && centA !== null) ? roundFuzzy((centA - baseCentroid) / stepA) : null
      },
      {
        parameter: labelB,
        heldConstant: labelA,
        beforeRaw: rawB,
        afterRaw: nextB,
        deltaMembershipHigh: roundFuzzy(nextMuB - baseMuB),
        deltaMaxRuleActivation: roundFuzzy(actB - baseAct),
        beforeCentroid: baseCentroid,
        afterCentroid: centB,
        deltaCentroid: (baseCentroid !== null && centB !== null) ? roundFuzzy(centB - baseCentroid) : null,
        localSensitivity: (stepB > 0 && baseCentroid !== null && centB !== null) ? roundFuzzy((centB - baseCentroid) / stepB) : null
      }
    ],
    caveatTr: "Duyarlılık analizi gerçek Mamdani çıkarım motoruyla diğer parametreler sabit tutularak hesaplanır; yalnızca bu modeldeki matematiksel bağımlılığı gösterir, gerçek dünya nedenselliğini kanıtlamaz."
  };
}

export function computeDynamicCauseEffect(prev, curr) {
  const opId = curr.operatorFamily || "min_max";
  const fam = OPERATOR_FAMILIES[opId] || OPERATOR_FAMILIES.min_max;
  const prevA = roundFuzzy(prev.valueA);
  const prevB = roundFuzzy(prev.valueB);
  const currA = roundFuzzy(curr.valueA);
  const currB = roundFuzzy(curr.valueB);
  const labelA = curr.labelA || "Düşünsel Özgürlük";
  const labelB = curr.labelB || "Ekonomik Özgürlük";

  const prevResult = roundFuzzy(fam.and(prevA, prevB));
  const currResult = roundFuzzy(fam.and(currA, currB));
  const diff = roundFuzzy(currResult - prevResult);

  let limitingCriterion = "eşit";
  if (currA < currB) limitingCriterion = labelA;
  else if (currB < currA) limitingCriterion = labelB;

  let prevLimiting = "eşit";
  if (prevA < prevB) prevLimiting = labelA;
  else if (prevB < prevA) prevLimiting = labelB;

  let mathExplanationTr = "";
  if (opId === "min_max") {
    if (limitingCriterion !== prevLimiting && prevLimiting !== "eşit" && limitingCriterion !== "eşit") {
      mathExplanationTr = `${prevLimiting} artık sınırlayıcı ölçüt değil. Minimum operatöründe birleşik sonucu artık ${limitingCriterion} (${Math.min(currA, currB)}) belirliyor.`;
    } else if (diff !== 0) {
      mathExplanationTr = `Minimum operatörü kullanıldığı için birleşik koşulun üyelik derecesini daha az karşılanan ölçüt (${limitingCriterion}) belirliyor. Sonuç ${diff > 0 ? "+" : ""}${diff} değişerek ${currResult} oldu.`;
    } else {
      mathExplanationTr = `Minimum operatöründe sınırlayıcı ölçüt (${limitingCriterion}) değişmediği için birleşik sonuç ${currResult} düzeyinde sabit kaldı.`;
    }
  } else if (opId === "product") {
    mathExplanationTr = `Çarpım (Product) operatöründe her iki ölçütün derecesi birlikte etki eder (${currA} × ${currB} = ${currResult}; değişim: ${diff >= 0 ? "+" : ""}${diff}).`;
  } else {
    mathExplanationTr = `Łukasiewicz operatöründe birleşik sonuç max(0, ${currA} + ${currB} − 1) = ${currResult} olarak hesaplandı (değişim: ${diff >= 0 ? "+" : ""}${diff}).`;
  }

  const philosophicalInterpretationTr =
    Math.abs(currA - currB) >= 0.35
      ? `${labelA} (${currA}) ile ${labelB} (${currB}) arasında belirgin bir dereceli gerilim var; bu durum iki ölçütün birbirini telafi edip edemeyeceği sorusunu öne çıkarır.`
      : `İki ölçüt birbirine yakın düzeyde (${currA} ve ${currB}); bu durumda tartışma hangi eşik düzeyinin yeterli sayılacağı sorusuna yönelir.`;

  return {
    previousInput: { [labelA]: prevA, [labelB]: prevB },
    currentInput: { [labelA]: currA, [labelB]: currB },
    previousResult: prevResult,
    currentResult: currResult,
    numericalDifference: diff,
    operatorFamily: opId,
    affectedRules: curr.affectedRules || ["combined_criterion_rule"],
    limitingCriterion,
    mathematicalExplanationTr: mathExplanationTr,
    philosophicalInterpretationTr
  };
}

export function runSensitivityAnalysis({ valueA, valueB, labelA = "Düşünsel Özgürlük", labelB = "Ekonomik Özgürlük", operatorFamily = "min_max", delta = 0.1 }) {
  const fam = OPERATOR_FAMILIES[operatorFamily] || OPERATOR_FAMILIES.min_max;
  const a = Math.max(0, Math.min(1, Number(valueA) || 0));
  const b = Math.max(0, Math.min(1, Number(valueB) || 0));
  const base = roundFuzzy(fam.and(a, b));

  const aPlus = Math.min(1, roundFuzzy(a + delta));
  const bPlus = Math.min(1, roundFuzzy(b + delta));
  const resA = roundFuzzy(fam.and(aPlus, b));
  const resB = roundFuzzy(fam.and(a, bPlus));

  const dA = roundFuzzy(aPlus - a);
  const dB = roundFuzzy(bPlus - b);
  const sensA = dA > 0 ? roundFuzzy((resA - base) / dA) : 0;
  const sensB = dB > 0 ? roundFuzzy((resB - base) / dB) : 0;

  const limitingCriterion = a < b ? labelA : (b < a ? labelB : "eşit");

  return {
    method: "one_at_a_time_local",
    operatorFamily,
    delta,
    baseline: { [labelA]: roundFuzzy(a), [labelB]: roundFuzzy(b), result: base },
    variations: [
      {
        parameter: labelA,
        heldConstant: labelB,
        before: roundFuzzy(a),
        after: aPlus,
        beforeResult: base,
        afterResult: resA,
        deltaResult: roundFuzzy(resA - base),
        localSensitivity: sensA
      },
      {
        parameter: labelB,
        heldConstant: labelA,
        before: roundFuzzy(b),
        after: bPlus,
        beforeResult: base,
        afterResult: resB,
        deltaResult: roundFuzzy(resB - base),
        localSensitivity: sensB
      }
    ],
    limitingCriterion,
    alternativeModels: compareOperatorFamilies(a, b, labelA, labelB).comparisons,
    caveatTr: "Duyarlılık analizi sırasında diğer parametreler sabit tutulur. Yerel duyarlılık yalnızca bu model içindeki matematiksel bağımlılığı gösterir; tüm değer aralıklarına genellenemez ve gerçek dünyadaki nedenselliği kanıtlamaz."
  };
}

/**
 * §15 Socratic Decision Impact Preview — runs the REAL deterministic strategy engine
 * in a completely isolated sandbox snapshot without touching any active session state,
 * explicitly distinguishing all 5 steps: parameter change -> fuzzy finding -> candidates -> ranking -> selected question.
 */
export const EXPERIMENTAL_TENSION_THRESHOLD = Object.freeze({
  gradedTensionThreshold: 0.35,
  policyStatus: "experimental_configurable_heuristic",
  noteTr: "0.35 dereceli gerilim eşiği deneysel bir laboratuvar sezgiselidir; sabit felsefi veya matematiksel zorunluluk değildir."
});

export function computeDecisionImpactPreview({
  conceptId = "özgürlük",
  valueA = 0.85,
  valueB = 0.35,
  prevValueA = null,
  prevValueB = null,
  labelA = "Düşünsel Özgürlük",
  labelB = "Ekonomik Özgürlük",
  operatorFamily = "min_max",
  defuzzificationMethod = "centroid",
  mode = "educational_demo",
  rawA = null,
  rawB = null,
  customSets = null,
  customRules = null
}) {
  // §3.3 Mode B: Actual Mamdani model-derived strategy preview (ZERO synthetic findings or fabricated trace IDs)
  if (mode === "actual_model_derived") {
    const rA = rawA !== null ? Number(rawA) : Math.round(Math.max(0, Math.min(1, Number(valueA) || 0)) * 10 * 10) / 10;
    const rB = rawB !== null ? Number(rawB) : Math.round(Math.max(0, Math.min(1, Number(valueB) || 0)) * 10 * 10) / 10;
    const currModel = runLabMamdaniModel({
      conceptId,
      rawA: rA,
      rawB: rB,
      labelA,
      labelB,
      customSets,
      customRules,
      operatorFamily,
      defuzzificationMethod
    });
    const hasPrev = prevValueA !== null && prevValueB !== null;
    const prA = hasPrev ? (Number(prevValueA) <= 1 ? Number(prevValueA) * 10 : Number(prevValueA)) : rA;
    const prB = hasPrev ? (Number(prevValueB) <= 1 ? Number(prevValueB) * 10 : Number(prevValueB)) : rB;
    const prevModel = hasPrev
      ? runLabMamdaniModel({ conceptId, rawA: prA, rawB: prB, labelA, labelB, customSets, customRules, operatorFamily, defuzzificationMethod })
      : currModel;

    const toStrategyInput = (modelRun, tag) => ({
      fuzzy: {
        conflicts: Array.isArray(modelRun.inference.conflicts) ? modelRun.inference.conflicts : [],
        evaluations: [modelRun.inference]
      },
      activeTopic: conceptId,
      dialogueTurnId: `lab_actual_${tag}`,
      reasoningSnapshotRevision: 0
    });

    const currStrat = selectSocraticStrategy(toStrategyInput(currModel, "curr"));
    const prevStrat = hasPrev ? selectSocraticStrategy(toStrategyInput(prevModel, "prev")) : currStrat;
    const parameterChanged = hasPrev && (roundFuzzy(prA) !== roundFuzzy(rA) || roundFuzzy(prB) !== roundFuzzy(rB));
    const numericOutputChanged = parameterChanged && (prevModel.layers.E_defuzzifiedResult.value !== currModel.layers.E_defuzzifiedResult.value);
    const selectedQuestionChanged =
      (prevStrat.selected?.strategyType || null) !== (currStrat.selected?.strategyType || null) ||
      (prevStrat.selected?.questionText || "") !== (currStrat.selected?.questionText || "");

    const summaryTr = !parameterChanged
      ? "Gerçek Mamdani modeli çalıştırıldı ve strateji motoruna aktarıldı."
      : selectedQuestionChanged
        ? `Gerçek Mamdani çıkarımı sonucu strateji "${prevStrat.selected?.strategyLabelTr || "—"}" yerine "${currStrat.selected?.strategyLabelTr || "—"}" olarak güncellendi.`
        : "Sayısal Mamdani çıktısı değişti ancak mevcut akıl yürütme kanıtları farklı bir Sokratik stratejiyi gerektirmediği için seçili strateji değişmedi.";

    return {
      mode: "actual_model_derived",
      isSyntheticEducationalDemo: false,
      isSandboxSimulation: true,
      affectsActiveDialogue: false,
      affectsGlobalPolicy: false,
      conceptId,
      operatorFamily,
      defuzzificationMethod,
      experimentalThresholds: EXPERIMENTAL_TENSION_THRESHOLD,
      mamdaniOutput: currModel.layers.E_defuzzifiedResult.value,
      mamdaniHasOutput: currModel.layers.D_aggregatedOutput.hasOutput,
      verifiedInferenceTraceId: currModel.inference.trace?.inferenceId || null,
      verifiedInferenceTraceOk: currModel.inference.traceVerified === true,
      selectedStrategy: currStrat.selected?.strategyType || null,
      selectedStrategyLabelTr: currStrat.selected?.strategyLabelTr || "",
      candidateQuestionTr: currStrat.selected?.questionText || "",
      impactChain: {
        parameterChanged,
        numericOutputChanged,
        fuzzyFindingChanged: (prevModel.inference.conflicts?.length || 0) !== (currModel.inference.conflicts?.length || 0) || numericOutputChanged,
        strategyCandidatesChanged: (prevStrat.rankedCandidates || []).map(c => c.strategyType).join(",") !== (currStrat.rankedCandidates || []).map(c => c.strategyType).join(","),
        rankingChanged: (prevStrat.selected?.rankingScore ?? null) !== (currStrat.selected?.rankingScore ?? null),
        selectedQuestionChanged,
        summaryTr
      },
      traceVerified: currStrat.traceVerified,
      noteTr: "Mod B (Gerçek Model Türevli): Doğrudan doğrulanmış Mamdani çıkarım izini kullanır; sentetik gerilim veya uydurma iz kimliği üretmez."
    };
  }
  const a = Math.max(0, Math.min(1, Number(valueA) || 0));
  const b = Math.max(0, Math.min(1, Number(valueB) || 0));
  const diff = Math.abs(a - b);
  const hasTension = diff >= 0.35;

  const buildSimInput = (va, vb, turnTag) => {
    const d = Math.abs(va - vb);
    const t = d >= 0.35;
    return {
      fuzzy: {
        conflicts: t
          ? [{
              conflictType: "graded_tension",
              conceptId,
              degrees: [roundFuzzy(va), roundFuzzy(vb)],
              difference: roundFuzzy(d),
              isClassicalContradiction: false
            }]
          : [],
        evaluations: [{
          status: "complete",
          conceptId,
          trace: { inferenceId: `lab_sim_${turnTag}`, contextId: "lab_sandbox" }
        }]
      },
      activeTopic: conceptId,
      dialogueTurnId: `lab_preview_${turnTag}`,
      reasoningSnapshotRevision: 0
    };
  };

  const strategyResult = selectSocraticStrategy(buildSimInput(a, b, "curr"));

  const hasPrev = prevValueA !== null && prevValueB !== null;
  const pA = hasPrev ? Math.max(0, Math.min(1, Number(prevValueA) || 0)) : a;
  const pB = hasPrev ? Math.max(0, Math.min(1, Number(prevValueB) || 0)) : b;
  const prevStrategyResult = hasPrev ? selectSocraticStrategy(buildSimInput(pA, pB, "prev")) : strategyResult;

  const parameterChanged = hasPrev && (roundFuzzy(pA) !== roundFuzzy(a) || roundFuzzy(pB) !== roundFuzzy(b));
  const prevHasTension = Math.abs(pA - pB) >= 0.35;
  const fuzzyFindingChanged = parameterChanged && (prevHasTension !== hasTension || roundFuzzy(Math.abs(pA - pB)) !== roundFuzzy(diff));
  const prevCandTypes = (prevStrategyResult.rankedCandidates || []).map(c => c.strategyType).join(",");
  const currCandTypes = (strategyResult.rankedCandidates || []).map(c => c.strategyType).join(",");
  const strategyCandidatesChanged = prevCandTypes !== currCandTypes;
  const rankingChanged =
    (prevStrategyResult.selected?.rankingScore ?? null) !== (strategyResult.selected?.rankingScore ?? null) ||
    strategyCandidatesChanged;
  const selectedQuestionChanged =
    (prevStrategyResult.selected?.strategyType || null) !== (strategyResult.selected?.strategyType || null) ||
    (prevStrategyResult.selected?.questionText || "") !== (strategyResult.selected?.questionText || "");

  let impactChainNoteTr = "Başlangıç laboratuvar modeli için karar önizlemesi hesaplandı.";
  if (parameterChanged && selectedQuestionChanged) {
    impactChainNoteTr = `Parametre değişimi bulanık bulguyu değiştirdi; seçilen strateji "${prevStrategyResult.selected?.strategyLabelTr || "—"}" yerine "${strategyResult.selected?.strategyLabelTr || "—"}" oldu.`;
  } else if (parameterChanged && !selectedQuestionChanged) {
    impactChainNoteTr = "Matematiksel sonuç değişti ancak mevcut sorgulama hedefi hala öncelikli.";
  }

  return {
    mode: "educational_demo",
    isSyntheticEducationalDemo: true,
    experimentalThresholds: EXPERIMENTAL_TENSION_THRESHOLD,
    isSandboxSimulation: true,
    affectsActiveDialogue: false,
    affectsGlobalPolicy: false,
    conceptId,
    operatorFamily,
    tensionStatus: hasTension ? "graded_tension_present" : "graded_tension_low",
    tensionLabelTr: hasTension ? "Dereceli gerilim mevcut" : "Dereceli gerilim düşük / dengeli",
    selectedStrategy: strategyResult.selected?.strategyType || null,
    selectedStrategyLabelTr: strategyResult.selected?.strategyLabelTr || "",
    candidateQuestionTr: strategyResult.selected?.questionText || "",
    impactChain: {
      parameterChanged,
      fuzzyFindingChanged,
      strategyCandidatesChanged,
      rankingChanged,
      selectedQuestionChanged,
      summaryTr: impactChainNoteTr
    },
    rationaleTr: (() => {
      const baseRat = strategyResult.selected?.rationale || "";
      const lim = a < b ? labelA : (b < a ? labelB : "iki ölçüt dengede");
      const deltaNote = parameterChanged
        ? ` ${impactChainNoteTr} (${labelA}: ${roundFuzzy(a)}, ${labelB}: ${roundFuzzy(b)}; fark: ${roundFuzzy(diff)}, sınırlayıcı: ${lim}).`
        : ` (${labelA}: ${roundFuzzy(a)}, ${labelB}: ${roundFuzzy(b)}; fark: ${roundFuzzy(diff)}, sınırlayıcı: ${lim}).`;
      return `${baseRat}${deltaNote}`;
    })(),
    limitingCriterion: a < b ? labelA : (b < a ? labelB : "eşit"),
    difference: roundFuzzy(diff),
    traceVerified: strategyResult.traceVerified,
    noteTr: "Bu önizleme gerçek deterministik strateji motoruyla izole bir kum havuzunda üretilir; aktif diyaloğunuzu veya SADE politikalarını değiştirmez."
  };
}

export const CONCEPT_LAB_GLOSSARY = Object.freeze([
  { term: "Fuzzy set (Bulanık küme)", descTr: "Elemanların yalnızca 0 veya 1 değil, 0 ile 1 arasında dereceli olarak üye olabildiği küme.", exampleTr: "'Yüksek özerklik' keskin bir sınır yerine dereceli bir geçişle tanımlanır." },
  { term: "Membership degree (Üyelik derecesi)", descTr: "Bir gözlemin belirli bir bulanık kümeye ne ölçüde ait olduğunu gösteren [0,1] değeri. Olasılık değildir.", exampleTr: "Özerklik 8/10 için 'yüksek' üyelik derecesi 0.75 olabilir." },
  { term: "Membership function (Üyelik fonksiyonu)", descTr: "Girdi değerini [0,1] aralığındaki üyelik derecesine eşleyen matematiksel eğri.", exampleTr: "Üçgen (triangular), yamuk (trapezoidal) veya Gaussian eğrisi." },
  { term: "Linguistic variable (Dilbilimsel değişken)", descTr: "Değerleri sayılar yerine 'düşük', 'orta', 'yüksek' gibi terimler olan değişken.", exampleTr: "'Özgürlük' değişkeninin 'düşük', 'kısmi', 'yüksek' terimleri." },
  { term: "Linguistic hedge (Dilbilimsel pekiştireç)", descTr: "Üyelik eğrisini daraltan ('çok': μ²) veya genişleten ('kısmen': √μ) modelleme operatörü.", exampleTr: "'Çok özgür' ifadesinin matematiksel konsantrasyon kuralı." },
  { term: "T-norm", descTr: "Bulanık VE (AND) bağlacını tanımlayan operatör ailesi (Min, Product, Łukasiewicz).", exampleTr: "min(0.85, 0.35) = 0.35." },
  { term: "T-conorm", descTr: "Bulanık VEYA (OR) bağlacını tanımlayan operatör ailesi (Max, Probabilistic sum, Bounded sum).", exampleTr: "max(0.85, 0.35) = 0.85." },
  { term: "Mamdani inference", descTr: "Öncül derecelerine göre çıktı üyelik eğrilerini kırpan veya ölçekleyen kural tabanlı bulanık çıkarım.", exampleTr: "Özerklik yüksek VE baskı düşük ise özgürlük yüksek." },
  { term: "Rule activation (Kural aktivasyonu)", descTr: "Bir kuralın öncül koşullarının mevcut girdilerle ne ölçüde ateşlendiğini gösteren [0,1] değeri.", exampleTr: "α = min(0.8, 0.6) = 0.6." },
  { term: "Aggregation (Birleştirme)", descTr: "Birden fazla aktif kuralın ürettiği çıktı eğrilerinin tek bir birleşik eğride (genellikle max ile) toplanması.", exampleTr: "İki kuralın kırpılmış üçgen eğrilerinin zarfı." },
  { term: "Defuzzification (Durulaştırma)", descTr: "Birleşik bulanık çıktı eğrisinin isteğe bağlı olarak tek bir sayısal özet değere dönüştürülmesi.", exampleTr: "Ağırlık merkezi (centroid) hesabı." },
  { term: "Centroid (Ağırlık merkezi)", descTr: "Birleşik üyelik eğrisinin altındaki alanın denge noktasını veren durulaştırma yöntemi.", exampleTr: "Σ(x·μ(x)) / Σμ(x)." },
  { term: "Fuzzy trace (Bulanık çıkarım izi)", descTr: "Girdileri, üyelik değerlerini, kuralları ve çıktıyı yeniden oynatılabilir biçimde kaydeden denetim izi.", exampleTr: "Her çıkarımın revizyon ve kaynak bilgisiyle saklanması." },
  { term: "Sensitivity analysis (Duyarlılık analizi)", descTr: "Diğerleri sabitken bir parametredeki küçük değişimin model çıktısını ne kadar etkilediğini ölçme.", exampleTr: "Ekonomik özgürlük +0.10 artınca sonuç +0.10 değişiyorsa yerel duyarlılık 1.0'dır." },
  { term: "Graded tension (Dereceli gerilim)", descTr: "Bir kavramın farklı boyutlarındaki yüksek ve düşük dereceler arasındaki gerilim; klasik çelişki değildir.", exampleTr: "Düşünsel özgürlük 0.85 iken ekonomik özgürlük 0.25 olması." },
  { term: "Argument (Argüman)", descTr: "Bir iddiayı desteklemek veya incelemek üzere bir araya getirilen gerekçe ve sonuç yapısı.", exampleTr: "'İnsan özgür olmalıdır çünkü kendi kararlarından sorumludur.'" },
  { term: "Premise (Öncül)", descTr: "Bir sonuca ulaşmak için başlangıç noktası olarak kullanılan ifade.", exampleTr: "'İnsan kendi kararlarından sorumludur.'" },
  { term: "Conclusion (Sonuç)", descTr: "Öncüllerden desteklenerek veya çıkarılarak ulaşılan ana yargı.", exampleTr: "'İnsan özgür olmalıdır.'" },
  { term: "Warrant (Köprü / Dayanak İlkesi)", descTr: "Toulmin modelinde gerekçe ile iddia arasındaki bağlantıyı kuran açık veya örtük ilke.", exampleTr: "'Sorumluluk, özgürlüğü gerektirir.'" },
  { term: "Rebuttal (İstisna / İtiraz)", descTr: "Bir argümanın sonucunun geçerliliğini sınırlayan veya ona itiraz eden koşul.", exampleTr: "'Ancak bir insanın hayatını kurtarmak için gerekli olabilir.'" },
  { term: "Dialectical strategy (Diyalektik strateji)", descTr: "SADE'nin mevcut doğrulanmış bulgulara dayanarak seçtiği bir sonraki Sokratik sorgulama hedefi.", exampleTr: "Örtük varsayım doğrulama veya kavramsal eşik netleştirme." }
]);
