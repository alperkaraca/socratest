#!/usr/bin/env node
/**
 * Socratest Sprint 03 — Scientific Formal Reasoning Benchmark Runner (`npm run eval:formal`)
 *
 * Evaluates the deterministic multi-logic Reasoning Router (`src/reasoning/router.js`)
 * strictly separated from natural language semantic extraction.
 * Separates `dev` and `eval` splits and reports all 19 Section 19 metrics with explicit
 * numerators/denominators and TP+FP=0 undefined-precision protection.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runReasoningRouter, evaluateQuery } from "../src/reasoning/router.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function round4(n) {
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
}

function metricRatio(num, den) {
  return {
    value: den > 0 ? round4(num / den) : null,
    numerator: num,
    denominator: den
  };
}

export function evaluateFormalSplit(cases) {
  let passedCases = 0;
  let entailCorrect = 0, entailTotal = 0;
  let invalidAttempts = 0, invalidInferences = 0;
  let falseEntailmentCount = 0;
  let unsupportedExpected = 0, unsupportedCorrect = 0;
  let supportedExpected = 0, supportedCovered = 0;

  let qntPass = 0, qntTotal = 0;
  let predPass = 0, predTotal = 0;
  let deoPass = 0, deoTotal = 0;
  let defPass = 0, defTotal = 0;

  let proofsTotal = 0, proofsValid = 0;
  let replayTotal = 0, replaySuccess = 0;
  let retractPass = 0, retractTotal = 0;
  let ctxLeakChecks = 0, ctxLeaks = 0;
  let explosionChecks = 0, explosionPrevented = 0;

  let tp = 0, fp = 0, fn = 0, tn = 0;
  let totalLatencyMs = 0, maxLatencyMs = 0;

  const categoryBreakdown = {};
  const adversarialBreakdown = {};
  const failures = [];

  for (const tc of cases) {
    if (!categoryBreakdown[tc.category]) {
      categoryBreakdown[tc.category] = { passed: 0, total: 0 };
    }
    categoryBreakdown[tc.category].total += 1;
    if (tc.adversarial) {
      if (!adversarialBreakdown[tc.adversarial]) {
        adversarialBreakdown[tc.adversarial] = { passed: 0, total: 0 };
      }
      adversarialBreakdown[tc.adversarial].total += 1;
    }

    const t0 = performance.now();
    const res = runReasoningRouter(tc.premises, {
      targetDisjunctions: tc.targetDisjunctions || []
    });
    const elapsed = performance.now() - t0;
    totalLatencyMs += elapsed;
    if (elapsed > maxLatencyMs) maxLatencyMs = elapsed;

    // Proof validity & replay tracking
    for (const pv of res.proofVerifications) {
      proofsTotal += 1;
      replayTotal += 1;
      if (pv.verified) {
        proofsValid += 1;
        replaySuccess += 1;
      }
    }

    let passed = true;
    const failReasons = [];
    const exp = tc.expect || {};

    // Contradiction confusion matrix (when contradictionCount is specified in expect)
    if (exp.contradictionCount !== undefined) {
      const expHas = exp.contradictionCount > 0;
      const actHas = res.contradictions.length > 0;
      if (expHas && actHas) tp += 1;
      else if (!expHas && actHas) fp += 1;
      else if (expHas && !actHas) fn += 1;
      else tn += 1;
      if (res.contradictions.length !== exp.contradictionCount) {
        passed = false;
        failReasons.push(`contradictionCount: expected ${exp.contradictionCount}, got ${res.contradictions.length}`);
      }
    }

    if (tc.checkType === "validation") {
      unsupportedExpected += 1;
      const hadError = res.validationErrors.length > 0 || res.arityConflicts.length > 0;
      if (Boolean(exp.expectValidationError) === hadError) {
        unsupportedCorrect += 1;
      } else {
        passed = false;
        failReasons.push(`expectValidationError=${exp.expectValidationError}, got ${hadError}`);
      }
    } else if (tc.checkType === "deontic") {
      const conflicts = res.deonticFindings.filter(f => f.relation === "normative_conflict");
      const excCands = res.deonticFindings.filter(f => f.subtype === "normative_exception_candidate");
      if (exp.deonticConflictCount !== undefined && conflicts.length !== exp.deonticConflictCount) {
        passed = false;
        failReasons.push(`deonticConflictCount: expected ${exp.deonticConflictCount}, got ${conflicts.length}`);
      }
      if (exp.deonticSubtype && !conflicts.some(c => c.subtype === exp.deonticSubtype)) {
        passed = false;
        failReasons.push(`deonticSubtype: expected ${exp.deonticSubtype}`);
      }
      if (exp.deonticExceptionCandidates !== undefined && excCands.length !== exp.deonticExceptionCandidates) {
        passed = false;
        failReasons.push(`deonticExceptionCandidates: expected ${exp.deonticExceptionCandidates}, got ${excCands.length}`);
      }
    } else if (tc.checkType === "tms_retract") {
      retractTotal += 1;
      const beforeQ = evaluateQuery(res, tc.query, tc.queryContext);
      const after = res.tms.retractPremises(tc.retractIds || []);
      const okBefore = beforeQ.status === exp.beforeStatus;
      const okRetract = after.retractedDerived.length === exp.afterRetractCount;
      const okSurvive = after.activeDerived.length === exp.survivingDerivedCount;
      if (okBefore && okRetract && okSurvive) {
        retractPass += 1;
      } else {
        passed = false;
        failReasons.push(`tms_retract: before=${beforeQ.status}(exp ${exp.beforeStatus}), retracted=${after.retractedDerived.length}(exp ${exp.afterRetractCount}), active=${after.activeDerived.length}(exp ${exp.survivingDerivedCount})`);
      }
    } else {
      // Standard query check
      const qRes = evaluateQuery(res, tc.query, tc.queryContext);
      entailTotal += 1;
      if (qRes.status === exp.queryStatus) {
        entailCorrect += 1;
      } else {
        passed = false;
        failReasons.push(`queryStatus: expected ${exp.queryStatus}, got ${qRes.status}`);
      }

      if (exp.queryStatus === "entailed") {
        supportedExpected += 1;
        if (qRes.status === "entailed") supportedCovered += 1;
      }
      if (exp.queryStatus === "unknown") {
        invalidAttempts += 1;
        if (qRes.status === "entailed") {
          invalidInferences += 1;
          falseEntailmentCount += 1;
        }
      }
      if (exp.noContextLeak) {
        ctxLeakChecks += 1;
        if (qRes.status === "entailed") ctxLeaks += 1;
      }
      if (exp.explosionPrevented) {
        explosionChecks += 1;
        if (qRes.status !== "entailed") explosionPrevented += 1;
      }
      if (exp.minProofs !== undefined && res.proofs.length < exp.minProofs) {
        passed = false;
        failReasons.push(`minProofs: expected >=${exp.minProofs}, got ${res.proofs.length}`);
      }
      if (exp.allProofsVerified && !res.allProofsVerified) {
        passed = false;
        failReasons.push("allProofsVerified failed");
      }
      if (exp.derivationStatus && qRes.derivationStatus !== exp.derivationStatus) {
        passed = false;
        failReasons.push(`derivationStatus: expected ${exp.derivationStatus}, got ${qRes.derivationStatus}`);
      }
      if (exp.defeatedCount !== undefined && res.defeated.length !== exp.defeatedCount) {
        passed = false;
        failReasons.push(`defeatedCount: expected ${exp.defeatedCount}, got ${res.defeated.length}`);
      }
      if (exp.conflictingDefaultsCount !== undefined && res.conflictingDefaults.length !== exp.conflictingDefaultsCount) {
        passed = false;
        failReasons.push(`conflictingDefaultsCount: expected ${exp.conflictingDefaultsCount}, got ${res.conflictingDefaults.length}`);
      }
      if (exp.unsupportedCount !== undefined) {
        unsupportedExpected += 1;
        if (res.unsupported.length === exp.unsupportedCount) {
          unsupportedCorrect += 1;
        } else {
          passed = false;
          failReasons.push(`unsupportedCount: expected ${exp.unsupportedCount}, got ${res.unsupported.length}`);
        }
      }
    }

    if (tc.category === "quantifier_reasoning") { qntTotal += 1; if (passed) qntPass += 1; }
    if (tc.category === "predicate_reasoning") { predTotal += 1; if (passed) predPass += 1; }
    if (tc.category === "deontic_reasoning") { deoTotal += 1; if (passed) deoPass += 1; }
    if (tc.category === "defeasible_reasoning") { defTotal += 1; if (passed) defPass += 1; }

    if (passed) {
      passedCases += 1;
      categoryBreakdown[tc.category].passed += 1;
      if (tc.adversarial) adversarialBreakdown[tc.adversarial].passed += 1;
    } else {
      failures.push({ id: tc.id, category: tc.category, adversarial: tc.adversarial, reasons: failReasons });
    }
  }

  const hasPosContra = (tp + fp) > 0;
  const cPrec = hasPosContra ? tp / (tp + fp) : null;
  const cRec = (tp + fn) > 0 ? tp / (tp + fn) : null;
  const cF1 = (cPrec !== null && cRec !== null && (cPrec + cRec) > 0)
    ? (2 * cPrec * cRec) / (cPrec + cRec)
    : ((tp + fn) > 0 ? 0 : null);

  return {
    totalCases: cases.length,
    passedCases,
    failedCases: cases.length - passedCases,
    passRate: cases.length > 0 ? round4(passedCases / cases.length) : 0,
    metrics: {
      logicalEntailmentAccuracy: metricRatio(entailCorrect, entailTotal),
      contradictionPrecision: {
        value: cPrec === null ? null : round4(cPrec),
        status: hasPosContra ? "defined" : "undefined_no_positive_predictions",
        numerator: tp,
        denominator: tp + fp
      },
      contradictionRecall: metricRatio(tp, tp + fn),
      contradictionF1: cF1 === null ? null : round4(cF1),
      invalidInferenceRate: metricRatio(invalidInferences, invalidAttempts),
      falseEntailmentCount,
      unsupportedReasoningRate: metricRatio(unsupportedCorrect, unsupportedExpected),
      reasoningCoverage: metricRatio(supportedCovered, supportedExpected),
      quantifierReasoningAccuracy: metricRatio(qntPass, qntTotal),
      predicateIdentityAccuracy: metricRatio(predPass, predTotal),
      deonticReasoningAccuracy: metricRatio(deoPass, deoTotal),
      defeasibleReasoningAccuracy: metricRatio(defPass, defTotal),
      proofValidityRate: metricRatio(proofsValid, proofsTotal),
      proofReplaySuccessRate: metricRatio(replaySuccess, replayTotal),
      retractionCorrectness: metricRatio(retractPass, retractTotal),
      contextLeakageRate: metricRatio(ctxLeaks, ctxLeakChecks),
      explosionPreventionRate: metricRatio(explosionPrevented, explosionChecks),
      avgReasoningLatencyMs: cases.length > 0 ? round4(totalLatencyMs / cases.length) : 0,
      maxReasoningLatencyMs: round4(maxLatencyMs),
      confusionMatrix: { tp, fp, fn, tn }
    },
    categoryBreakdown,
    adversarialBreakdown,
    failures
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  const outPath = outIdx >= 0 && args[outIdx + 1]
    ? path.resolve(repoRoot, args[outIdx + 1])
    : path.resolve(repoRoot, "evaluation/formal-report.json");

  const ds = JSON.parse(fs.readFileSync(path.join(repoRoot, "datasets/tr-formal-v1.json"), "utf8"));
  const devCases = ds.cases.filter(c => c.split === "dev");
  const evalCases = ds.cases.filter(c => c.split === "eval");

  const evalRes = evaluateFormalSplit(evalCases);
  const devRes = evaluateFormalSplit(devCases);

  const report = {
    reportSchemaVersion: 1,
    generatedAt: new Date().toISOString(),
    dataset: ds.dataset,
    datasetVersion: ds.version,
    totalCases: ds.cases.length,
    splits: {
      eval: evalRes,
      dev: devRes
    }
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");

  console.log(
    `${ds.dataset} [eval=${evalRes.totalCases}, dev=${devRes.totalCases}] | ` +
    `Eval: ${evalRes.passedCases}/${evalRes.totalCases} (Entail=${evalRes.metrics.logicalEntailmentAccuracy.value}, InvalidInf=${evalRes.metrics.invalidInferenceRate.value}, FalseEntail=${evalRes.metrics.falseEntailmentCount}, ProofReplay=${evalRes.metrics.proofReplaySuccessRate.value}, ExplosionPrev=${evalRes.metrics.explosionPreventionRate.value}, MaxLat=${evalRes.metrics.maxReasoningLatencyMs}ms) | ` +
    `Dev: ${devRes.passedCases}/${devRes.totalCases}`
  );
  if (evalRes.failures.length || devRes.failures.length) {
    console.log("Failures:", JSON.stringify([...evalRes.failures, ...devRes.failures], null, 2));
  }
}
