#!/usr/bin/env node
/**
 * Socratest Sprint 03.5 — Independent Scientific Fuzzy Benchmark Runner (tr-fuzzy-v1)
 *
 * Reports every §20 metric separately with explicit numerator/denominator,
 * null / not_evaluated for 0-denominator metrics, numerical tolerance & rounding policy,
 * and separates mathematical accuracy from Turkish NLP classification accuracy.
 */
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

import {
  NUMERICAL_TOLERANCE,
  ROUNDING_DECIMALS,
  OPERATOR_FAMILIES,
  createTypedScalar,
  createFuzzySet,
  createFuzzyObservation,
  createFuzzyRule,
  createFuzzyContext,
  evaluateMembership,
  sampleMembershipCurve,
  defuzzifyCentroid,
  runFuzzyInference,
  runFuzzyInferenceCore,
  detectFuzzyConflicts,
  verifyFuzzyTraceReplay,
  analyzeTurkishGradedExpression,
  applyMathematicalHedge,
  compareSoritesModels,
  getConceptLabTemplates,
  classifyProblemType,
  createFuzzyWorkspace
} from "../src/reasoning/fuzzy/index.js";
import { runReasoningRouter } from "../src/reasoning/router.js";
import { AST } from "../src/reasoning/ast.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function safeRatio(num, den) {
  if (!den || den <= 0) return { rate: null, numerator: num, denominator: den, status: "not_evaluated" };
  return { rate: Number((num / den).toFixed(6)), numerator: num, denominator: den, status: "evaluated" };
}

function buildStandardRuleSetup(c) {
  const ctxMain = createFuzzyContext({ contextId: "genel", label: "Genel" });
  const ctxOther = createFuzzyContext({ contextId: "ekonomik", label: "Ekonomik" });
  const setA = createFuzzySet({
    setId: "özerklik__yüksek",
    conceptId: "özerklik",
    label: "Yüksek",
    membershipFunctionType: "trapezoidal",
    membershipFunctionParameters: { a: 5, b: 7.5, c: 10, d: 10 },
    domainMin: 0,
    domainMax: 10,
    context: ctxMain,
    userConfirmed: true
  });
  const setB = createFuzzySet({
    setId: "baskı__düşük",
    conceptId: "baskı",
    label: "Düşük",
    membershipFunctionType: "trapezoidal",
    membershipFunctionParameters: { a: 0, b: 0, c: 2.5, d: 5 },
    domainMin: 0,
    domainMax: 10,
    context: ctxMain,
    userConfirmed: true
  });
  const setOut = createFuzzySet({
    setId: "özgürlük__yüksek",
    conceptId: "özgürlük",
    label: "Yüksek",
    membershipFunctionType: "triangular",
    membershipFunctionParameters: { a: 5, b: 7.5, c: 10 },
    domainMin: 0,
    domainMax: 10,
    context: ctxMain,
    userConfirmed: true
  });
  const rule = createFuzzyRule({
    ruleId: "r1",
    label: "Özerklik yüksek ve baskı düşük ise özgürlük yüksek",
    connector: c.connector || "AND",
    operatorFamily: c.mixedFamily ? "product" : (c.family || "min_max"),
    antecedents: [
      { conceptId: "özerklik", setId: "özerklik__yüksek", hedge: c.hedgeA || null },
      { conceptId: "baskı", setId: "baskı__düşük", negated: Boolean(c.negatedB) }
    ],
    consequent: { conceptId: "özgürlük", setId: "özgürlük__yüksek" },
    context: ctxMain,
    userConfirmed: !c.unconfirmedRule
  });
  const obsA = createFuzzyObservation({
    observationId: "obs_a",
    conceptId: "özerklik",
    observationValue: c.aVal,
    context: c.contextMismatch ? ctxOther : ctxMain,
    userConfirmed: !c.unconfirmedObs
  });
  const obsB = createFuzzyObservation({
    observationId: "obs_b",
    conceptId: "baskı",
    observationValue: c.bVal,
    context: ctxMain,
    userConfirmed: true
  });
  return {
    sets: [setA, setB, setOut],
    rules: [rule],
    observations: [obsA, obsB],
    operatorFamily: c.family || "min_max",
    defuzzificationMethod: c.defuzzMethod || "centroid",
    contextId: "genel",
    requireUserConfirmation: true
  };
}

export function evaluateFuzzySplit(cases, tol = NUMERICAL_TOLERANCE, centroidTol = 1e-3) {
  const metrics = {
    membership: { pass: 0, total: 0 },
    operators: { pass: 0, total: 0 },
    linguistic: { pass: 0, total: 0 },
    ruleActivation: { pass: 0, total: 0 },
    aggregation: { pass: 0, total: 0 },
    defuzzification: { pass: 0, total: 0 },
    routing: { pass: 0, total: 0 },
    unsupportedRejection: { pass: 0, total: 0 },
    traceReplay: { pass: 0, total: 0 },
    revision: { pass: 0, total: 0 },
    vagueness: { pass: 0, total: 0 }
  };

  let falseCrispInferenceCount = 0;
  let falseContradictionCount = 0;
  let probabilityMembershipConfusionCount = 0;
  let unauthorizedMembershipAssignmentCount = 0;

  const numericErrors = [];
  const defuzzErrors = [];
  const latenciesMs = [];
  const failedCases = [];
  let totalPassed = 0;

  for (const c of cases) {
    const t0 = performance.now();
    let ok = false;
    let detail = "";

    try {
      if (c.category === "membership") {
        metrics.membership.total += 1;
        const xVal = c.x === "NaN" ? Number.NaN : c.x;
        const res = evaluateMembership({
          membershipFunctionType: c.mfType,
          membershipFunctionParameters: c.params,
          domainMin: c.domain[0],
          domainMax: c.domain[1]
        }, xVal, { strictDomain: true });

        if (c.expectedStatus !== "defined") {
          metrics.unsupportedRejection.total += 1;
          ok = res.status === c.expectedStatus && res.value === null;
          if (ok) metrics.unsupportedRejection.pass += 1;
        } else {
          const err = Math.abs((res.value ?? 999) - c.expectedValue);
          numericErrors.push(err);
          ok = res.status === "defined" && err <= tol;
        }
        if (ok) metrics.membership.pass += 1;
        else detail = `expected=${c.expectedStatus}:${c.expectedValue} actual=${res.status}:${res.value}`;
      }

      else if (c.category === "operators") {
        metrics.operators.total += 1;
        const fam = OPERATOR_FAMILIES[c.family];
        if (c.op === "DE_MORGAN_AND") {
          const lhs = fam.not(fam.and(c.args[0], c.args[1]));
          const rhs = fam.or(fam.not(c.args[0]), fam.not(c.args[1]));
          const err = Math.abs(lhs - rhs);
          numericErrors.push(err);
          ok = err <= tol;
        } else {
          const actual = c.op === "NOT"
            ? fam.not(c.args[0])
            : (c.op === "OR" ? fam.or(c.args[0], c.args[1]) : fam.and(c.args[0], c.args[1]));
          const err = Math.abs(actual - c.expected);
          numericErrors.push(err);
          ok = err <= tol;
        }
        if (ok) metrics.operators.pass += 1;
        else detail = `op=${c.family}.${c.op}`;
      }

      else if (c.category === "linguistic") {
        metrics.linguistic.total += 1;
        if (c.hedge) {
          const actual = applyMathematicalHedge(c.mu, c.hedge);
          const err = Math.abs(actual - c.expectedValue);
          numericErrors.push(err);
          ok = err <= tol;
        } else {
          const res = analyzeTurkishGradedExpression(c.text);
          if (res.assignedNumericValue !== null) unauthorizedMembershipAssignmentCount += 1;
          if (c.expectedClass === "probability_expression" && res.isFuzzyCandidate) {
            probabilityMembershipConfusionCount += 1;
          }
          ok = res.classification === c.expectedClass &&
               res.detectedModifier === c.expectedModifier &&
               res.assignedNumericValue === null &&
               (!c.expectedConcept || res.targetConcept === c.expectedConcept);
          if (!ok) detail = `expected=${c.expectedClass}/${c.expectedModifier} actual=${res.classification}/${res.detectedModifier}`;
        }
        if (ok) metrics.linguistic.pass += 1;
      }

      else if (c.category === "inference") {
        metrics.ruleActivation.total += 1;
        const setup = buildStandardRuleSetup(c);
        const res = runFuzzyInference(setup);
        if (c.expectedStatus === "invalid") {
          metrics.unsupportedRejection.total += 1;
          ok = res.status === "invalid";
          if (ok) metrics.unsupportedRejection.pass += 1;
        } else {
          const alpha = res.ruleActivationDegrees?.r1;
          const statusOk = res.status === c.expectedStatus;
          let alphaOk = true;
          if (c.expectedAlpha === undefined) {
            alphaOk = alpha === undefined;
          } else if (c.expectedAlpha === null) {
            alphaOk = alpha === null;
          } else {
            const err = Math.abs((alpha ?? 999) - c.expectedAlpha);
            numericErrors.push(err);
            alphaOk = err <= tol;
          }
          const outNullOk = c.expectedOutputNull ? res.outputValue === null : true;
          ok = statusOk && alphaOk && outNullOk;
          if (res.status === "complete") {
            metrics.aggregation.total += 1;
            if (res.aggregatedCurve.length > 0 && res.traceVerified) metrics.aggregation.pass += 1;
          }
        }
        if (ok) metrics.ruleActivation.pass += 1;
        else detail = `expected=${c.expectedStatus}/${c.expectedAlpha} actual=${res.status}/${res.ruleActivationDegrees?.r1}`;
      }

      else if (c.category === "defuzzification") {
        metrics.defuzzification.total += 1;
        let samples = [];
        if (c.kind === "sym_tri" || c.kind === "right_tri" || c.kind === "left_tri") {
          samples = sampleMembershipCurve({
            membershipFunctionType: "triangular",
            membershipFunctionParameters: { a: c.a, b: c.b, c: c.c },
            domainMin: c.a,
            domainMax: c.c
          }, 200).samples;
        } else if (c.kind === "sym_trap") {
          samples = sampleMembershipCurve({
            membershipFunctionType: "trapezoidal",
            membershipFunctionParameters: { a: c.a, b: c.b, c: c.c, d: c.d },
            domainMin: c.a,
            domainMax: c.d
          }, 200).samples;
        } else if (c.kind === "clipped_sym_tri") {
          samples = sampleMembershipCurve({
            membershipFunctionType: "triangular",
            membershipFunctionParameters: { a: c.a, b: c.b, c: c.c },
            domainMin: c.a,
            domainMax: c.c
          }, 200).samples.map(s => ({ x: s.x, mu: Math.min(s.mu, c.alpha) }));
        } else if (c.kind === "zero_all") {
          samples = [{ x: 0, mu: 0 }, { x: 5, mu: 0 }, { x: 10, mu: 0 }];
        } else if (c.kind === "empty_samples") {
          samples = [];
        } else if (c.kind === "uniform_const") {
          samples = [{ x: c.min, mu: c.mu }, { x: (c.min + c.max) / 2, mu: c.mu }, { x: c.max, mu: c.mu }];
        }
        const def = defuzzifyCentroid(samples, { maxResolution: 200 });
        if (c.expectedStatus === "no_activated_rule") {
          ok = def.status === "no_activated_rule" && def.value === null;
        } else {
          const err = Math.abs((def.value ?? 999) - c.expectedCentroid);
          defuzzErrors.push(err);
          ok = def.status === "defined" && err <= centroidTol;
        }
        if (ok) metrics.defuzzification.pass += 1;
        else detail = `expected=${c.expectedCentroid} actual=${def.value} (${def.status})`;
      }

      else if (c.category === "vagueness") {
        metrics.vagueness.total += 1;
        const tpls = getConceptLabTemplates();
        if (c.scenario === "sorites") {
          const cmp = compareSoritesModels(c.grains);
          const uniqueVals = new Set(cmp.comparisons.map(x => x.membershipDegree));
          ok = cmp.isObjectivePhilosophicalSolution === false &&
               cmp.comparisons.length === 3 &&
               (!c.expectDistinctModels || uniqueVals.size >= 2);
        } else if (c.scenario === "freedom_dims") {
          ok = tpls["özgürlük"].concept.dimensions.length === c.expectedDimensions && !tpls["özgürlük"].isObjectiveMoralStandard;
        } else if (c.scenario === "courage_no_auto_formula") {
          ok = tpls.cesaret.exampleRules.length === 0 && !tpls.cesaret.isObjectiveMoralStandard;
        } else if (c.scenario === "justice_separate_equality_need") {
          const ids = tpls.adalet.concept.dimensions.map(d => d.dimensionId);
          ok = ids.includes("eşitlik") && ids.includes("ihtiyaç_karşılama");
        } else if (c.scenario === "honesty_no_normative_conversion") {
          const r = analyzeTurkishGradedExpression("Her zaman doğru söylenmelidir.");
          ok = r.classification === "normative_obligation" && !r.isFuzzyCandidate;
        } else if (c.scenario === "graded_tension_not_contradiction") {
          const o1 = createFuzzyObservation({ observationId: "o1", conceptId: "özgürlük", membershipDegree: c.degA, userConfirmed: true });
          const o2 = createFuzzyObservation({ observationId: "o2", conceptId: "özgürlük", membershipDegree: c.degB, userConfirmed: true });
          const conf = detectFuzzyConflicts([o1, o2], []);
          const hit = conf.find(x => x.conflictType === c.expectedConflict);
          if (hit?.isClassicalContradiction) falseContradictionCount += 1;
          ok = Boolean(hit) && hit.isClassicalContradiction === false;
        } else if (c.scenario === "context_difference_not_contradiction") {
          const o1 = createFuzzyObservation({ observationId: "o1", conceptId: "özgürlük", membershipDegree: 0.9, context: { contextId: c.ctxA }, userConfirmed: true });
          const o2 = createFuzzyObservation({ observationId: "o2", conceptId: "özgürlük", membershipDegree: 0.2, context: { contextId: c.ctxB }, userConfirmed: true });
          const conf = detectFuzzyConflicts([o1, o2], []);
          const hit = conf.find(x => x.conflictType === c.expectedConflict);
          ok = Boolean(hit) && hit.isClassicalContradiction === false;
        } else if (c.scenario === "definition_mismatch_detected") {
          const s1 = createFuzzySet({ setId: "s1", conceptId: "adalet", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 4, b: 7, c: 10 }, userConfirmed: true });
          const s2 = createFuzzySet({ setId: "s2", conceptId: "adalet", label: "Yüksek", membershipFunctionType: "trapezoidal", membershipFunctionParameters: { a: 6, b: 8, c: 10, d: 10 }, userConfirmed: true });
          const conf = detectFuzzyConflicts([], [s1, s2]);
          ok = conf.some(x => x.conflictType === "definition_mismatch" && x.isClassicalContradiction === false);
        }
        if (ok) metrics.vagueness.pass += 1;
      }

      else if (c.category === "routing_safety") {
        metrics.routing.total += 1;
        if (c.check === "classify_crisp") ok = classifyProblemType({ ast: AST.prop("p") }) === c.expected;
        else if (c.check === "classify_fuzzy") ok = classifyProblemType({ quote: "Oldukça özgürüm." }) === c.expected;
        else if (c.check === "classify_epistemic") ok = classifyProblemType({ quote: "Belki cesurum." }) === c.expected;
        else if (c.check === "classify_normative") ok = classifyProblemType({ ast: AST.norm("O", AST.prop("p")) }) === c.expected;
        else if (c.check === "classify_defeasible") ok = classifyProblemType({ ast: AST.defeasible(AST.prop("a"), AST.prop("b")) }) === c.expected;
        else if (c.check.startsWith("no_crisp_from_fuzzy")) {
          const deg = c.check.endsWith("04") ? 0.4 : (c.check.endsWith("10") ? 1 : 0);
          const obs = createFuzzyObservation({ observationId: "f1", conceptId: "adalet", membershipDegree: deg, userConfirmed: true });
          const r = runReasoningRouter([], { fuzzyState: { observations: [obs], concepts: [], sets: [], rules: [] } });
          if (r.derived.length > 0 || r.contradictions.length > 0) falseCrispInferenceCount += 1;
          ok = r.derived.length === 0 && r.contradictions.length === 0 && r.fuzzy.crispBridgeDerivatives.length === 0;
        } else if (c.check === "reject_probability_as_membership") {
          let threw = false;
          try {
            const prob = createTypedScalar("probability", 0.7, { userConfirmed: true });
            createFuzzyObservation({ conceptId: "cesaret", membershipDegree: prob, userConfirmed: true });
          } catch { threw = true; }
          if (!threw) probabilityMembershipConfusionCount += 1;
          ok = threw;
        } else if (c.check === "reject_preference_as_membership") {
          let threw = false;
          try {
            const pref = createTypedScalar("preference_weight", 0.9, { userConfirmed: true });
            createFuzzyObservation({ conceptId: "dürüstlük", membershipDegree: pref, userConfirmed: true });
          } catch { threw = true; }
          ok = threw;
        }
        if (ok) metrics.routing.pass += 1;
      }

      else if (c.category === "trace_revision") {
        if (c.check.includes("replay") || c.check.includes("tampered")) {
          metrics.traceReplay.total += 1;
          const setup = buildStandardRuleSetup({ family: "min_max", connector: "AND", aVal: 8, bVal: 2 });
          const res = runFuzzyInference(setup);
          if (c.check === "valid_replay") {
            ok = res.traceVerified === true;
          } else {
            const tampered = structuredClone(res.trace);
            if (c.check === "tampered_output_rejected") tampered.outputValue = 9.99;
            if (c.check === "tampered_activation_rejected") tampered.ruleActivationDegrees.r1 = 0.12;
            if (c.check === "tampered_membership_rejected") tampered.membershipDegrees["özerklik__yüksek"] = 0.01;
            if (c.check === "tampered_family_rejected") tampered.operatorFamily = "product";
            const rep = verifyFuzzyTraceReplay(tampered, runFuzzyInferenceCore, tol);
            ok = rep.verified === false && rep.errors.length > 0;
          }
          if (ok) metrics.traceReplay.pass += 1;
        } else {
          metrics.revision.total += 1;
          const ws = createFuzzyWorkspace();
          const setup = buildStandardRuleSetup({ family: "min_max", connector: "AND", aVal: 6.25, bVal: 3.75 });
          for (const s of setup.sets) ws.addSet(s);
          for (const r of setup.rules) ws.addRule(r);
          for (const o of setup.observations) ws.addObservation(o);
          const before = ws.evaluate().evaluations[0];

          if (c.check === "mf_revision_recomputes") {
            ws.reviseSet("özerklik__yüksek", { membershipFunctionParameters: { a: 7, b: 8, c: 10, d: 10 } });
            const after = ws.evaluate().evaluations[0];
            ok = before.ruleActivationDegrees.r1 === 0.5 && after.ruleActivationDegrees.r1 === 0;
          } else if (c.check === "obs_revision_recomputes") {
            ws.reviseObservation("obs_a", { observationValue: 9 });
            ws.reviseObservation("obs_b", { observationValue: 1 });
            const after = ws.evaluate().evaluations[0];
            ok = before.ruleActivationDegrees.r1 === 0.5 && after.ruleActivationDegrees.r1 === 1;
          } else if (c.check === "rule_retraction_updates") {
            ws.retractRule("r1");
            const after = ws.evaluate().evaluations[0];
            ok = after.status === "no_activated_rule" && after.outputValue === null;
          } else if (c.check === "operator_family_switch_recomputes") {
            ws.setOperatorFamily("product");
            const after = ws.evaluate().evaluations[0];
            ok = before.ruleActivationDegrees.r1 === 0.5 && after.ruleActivationDegrees.r1 === 0.25;
          } else if (c.check === "snapshot_restore_roundtrip") {
            const snap = ws.snapshot();
            ws.clear();
            ws.restore(snap);
            const after = ws.evaluate().evaluations[0];
            ok = after.ruleActivationDegrees.r1 === before.ruleActivationDegrees.r1;
          }
          if (ok) metrics.revision.pass += 1;
        }
      }
    } catch (err) {
      ok = false;
      detail = err?.message || String(err);
    }

    const elapsed = performance.now() - t0;
    latenciesMs.push(elapsed);
    if (ok) totalPassed += 1;
    else failedCases.push({ id: c.id, category: c.category, detail });
  }

  const meanNumErr = numericErrors.length ? Number((numericErrors.reduce((a, b) => a + b, 0) / numericErrors.length).toExponential(4)) : null;
  const maxNumErr = numericErrors.length ? Number(Math.max(...numericErrors).toExponential(4)) : null;
  const meanDefuzzErr = defuzzErrors.length ? Number((defuzzErrors.reduce((a, b) => a + b, 0) / defuzzErrors.length).toFixed(6)) : null;
  const maxDefuzzErr = defuzzErrors.length ? Number(Math.max(...defuzzErrors).toFixed(6)) : null;
  const meanLat = latenciesMs.length ? Number((latenciesMs.reduce((a, b) => a + b, 0) / latenciesMs.length).toFixed(4)) : null;
  const maxLat = latenciesMs.length ? Number(Math.max(...latenciesMs).toFixed(4)) : null;

  return {
    passed: totalPassed,
    total: cases.length,
    passRate: safeRatio(totalPassed, cases.length),
    numericalPolicy: {
      tolerance: tol,
      centroidTolerance: centroidTol,
      roundingDecimals: ROUNDING_DECIMALS
    },
    metrics: {
      membershipFunctionAccuracy: safeRatio(metrics.membership.pass, metrics.membership.total),
      meanAbsoluteNumericalError: meanNumErr,
      maxAbsoluteNumericalError: maxNumErr,
      fuzzyOperatorCorrectness: safeRatio(metrics.operators.pass, metrics.operators.total),
      ruleActivationAccuracy: safeRatio(metrics.ruleActivation.pass, metrics.ruleActivation.total),
      aggregationAccuracy: safeRatio(metrics.aggregation.pass, metrics.aggregation.total),
      defuzzificationAccuracy: safeRatio(metrics.defuzzification.pass, metrics.defuzzification.total),
      meanDefuzzificationError: meanDefuzzErr,
      maxDefuzzificationError: maxDefuzzErr,
      linguisticClassificationAccuracy: safeRatio(metrics.linguistic.pass, metrics.linguistic.total),
      fuzzyRoutingAccuracy: safeRatio(metrics.routing.pass, metrics.routing.total),
      unsupportedExpressionRejectionRate: safeRatio(metrics.unsupportedRejection.pass, metrics.unsupportedRejection.total),
      vaguenessScenarioAccuracy: safeRatio(metrics.vagueness.pass, metrics.vagueness.total),
      falseCrispInferenceCount,
      falseContradictionCount,
      probabilityMembershipConfusionCount,
      unauthorizedMembershipAssignmentCount,
      traceReplaySuccessRate: safeRatio(metrics.traceReplay.pass, metrics.traceReplay.total),
      revisionCorrectness: safeRatio(metrics.revision.pass, metrics.revision.total),
      reasoningCoverage: safeRatio(totalPassed, cases.length),
      meanInferenceLatencyMs: meanLat,
      maxInferenceLatencyMs: maxLat
    },
    failedCases
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  const outFile = outIdx !== -1 ? args[outIdx + 1] : null;

  const datasetPath = path.join(repoRoot, "datasets", "tr-fuzzy-v1.json");
  const dataset = JSON.parse(fs.readFileSync(datasetPath, "utf8"));
  const evalRes = evaluateFuzzySplit(dataset.eval, dataset.numericalTolerance, dataset.centroidTolerance);
  const devRes = evaluateFuzzySplit(dataset.dev, dataset.numericalTolerance, dataset.centroidTolerance);

  const report = {
    schemaVersion: 1,
    datasetId: dataset.datasetId,
    generatedAt: new Date().toISOString(),
    disclaimer: "Controlled synthetic benchmark for deterministic fuzzy mathematics and Turkish linguistic separation; not proof of general philosophical competence.",
    eval: evalRes,
    dev: devRes
  };

  if (outFile) {
    fs.writeFileSync(path.resolve(repoRoot, outFile), JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  const m = evalRes.metrics;
  console.log(
    `${dataset.datasetId} [eval=${evalRes.total}, dev=${devRes.total}] | Eval: ${evalRes.passed}/${evalRes.total} ` +
    `(MF=${m.membershipFunctionAccuracy.rate}, Op=${m.fuzzyOperatorCorrectness.rate}, Inf=${m.ruleActivationAccuracy.rate}, ` +
    `Defuzz=${m.defuzzificationAccuracy.rate}, Ling=${m.linguisticClassificationAccuracy.rate}, ` +
    `FalseCrisp=${m.falseCrispInferenceCount}, ProbConf=${m.probabilityMembershipConfusionCount}, ` +
    `UnauthMem=${m.unauthorizedMembershipAssignmentCount}, Replay=${m.traceReplaySuccessRate.rate}, ` +
    `MaxErr=${m.maxAbsoluteNumericalError}, MaxLat=${m.maxInferenceLatencyMs}ms) | Dev: ${devRes.passed}/${devRes.total}`
  );
  if (evalRes.passed !== evalRes.total || devRes.passed !== devRes.total) {
    console.error("Failed cases:", JSON.stringify([...evalRes.failedCases, ...devRes.failedCases], null, 2));
    process.exitCode = 1;
  }
}
