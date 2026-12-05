#!/usr/bin/env node
/**
 * Socratest Sprint 04 — Argument Intelligence & Dialectical Strategy Scientific Evaluator
 *
 * Evaluates datasets/tr-argumentation-v1.json (eval + separate dev split).
 * Reports numerator/denominator for every metric; emits null ("not_evaluated") when denominator === 0.
 * Explicitly labels results as controlled synthetic evaluation.
 */
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import {
  analyzeArgumentation,
  classifyArgumentRelation,
  computeGroundedExtension,
  detectArgumentationSchemes,
  analyzeFallacyRisks,
  findPropositionalCountermodels,
  generateHypotheticalCounterexamples
} from "../src/argumentation/index.js";
import {
  selectSocraticStrategy,
  verifyStrategyTraceReplay,
  createDialogueStrategyState,
  checkQuestionHardConstraints
} from "../src/strategy/index.js";

function parseArgs(argv) {
  const args = { out: null, strategyOnly: false, dataset: "datasets/tr-argumentation-v1.json" };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--out" && argv[i + 1]) args.out = argv[++i];
    else if (argv[i] === "--strategy-only") args.strategyOnly = true;
    else if (argv[i] === "--dataset" && argv[i + 1]) args.dataset = argv[++i];
  }
  return args;
}

function makeRatio(num, den) {
  if (!den) return { numerator: num, denominator: 0, rate: null, status: "not_evaluated" };
  return { numerator: num, denominator: den, rate: Number((num / den).toFixed(4)), status: "evaluated" };
}

function setEq(a, b) {
  const sa = new Set(a || []);
  const sb = new Set(b || []);
  if (sa.size !== sb.size) return false;
  for (const x of sa) if (!sb.has(x)) return false;
  return true;
}

function evaluateSplit(cases, strategyOnly = false) {
  const filtered = strategyOnly
    ? cases.filter(c => c.category === "strategy_selection" || c.category === "question_ranking_and_dialogue")
    : cases;

  const counters = {
    passed: 0,
    total: filtered.length,
    miningHit: 0, miningTotal: 0,
    toulminHit: 0, toulminTotal: 0,
    relationHit: 0, relationTotal: 0,
    groundedHit: 0, groundedTotal: 0,
    schemeHit: 0, schemeTotal: 0,
    fallacyHit: 0, fallacyTotal: 0,
    fallacyFalsePos: 0, fallacyNegCtrlTotal: 0,
    counterHit: 0, counterTotal: 0,
    strategyHit: 0, strategyTotal: 0,
    qualityHit: 0, qualityTotal: 0,
    traceReplayPass: 0, traceReplayTotal: 0,
    accusatoryViolations: 0,
    unconfirmedImplicitAdopted: 0
  };

  const failures = [];
  const latencies = [];

  for (const tc of filtered) {
    const t0 = performance.now();
    let ok = false;
    let detail = "";

    if (tc.category === "argument_mining") {
      counters.miningTotal++;
      const res = analyzeArgumentation({ text: tc.text });
      const types = new Set(res.components.map(c => c.componentType));
      const hasAllExpected = (tc.expectTypes || []).every(t => types.has(t))
        && (!tc.expectAnyClaim || types.has("claim") || types.has("value_statement") || types.has("conclusion"))
        && (!tc.expectAnySupport || types.has("reason") || types.has("premise") || types.has("evidence"));
      const implicitAssumptions = res.components.filter(c => c.componentType === "assumption");
      const badImplicit = implicitAssumptions.some(a => a.confirmationStatus !== "unconfirmed_assumption_candidate");
      if (badImplicit) counters.unconfirmedImplicitAdopted++;
      const implicitOk = tc.expectImplicit ? implicitAssumptions.length > 0 && !badImplicit : !badImplicit;
      const extOk = tc.expectExternal
        ? res.components.some(c => c.confirmationStatus === "attributed_external" || c.componentType === "attributed_belief")
        : true;
      ok = hasAllExpected && implicitOk && extOk;
      if (ok) counters.miningHit++;
      else detail = `types=[${[...types]}] expected=[${tc.expectTypes}] implicitOk=${implicitOk} extOk=${extOk}`;
    } else if (tc.category === "toulmin_structure") {
      counters.toulminTotal++;
      const res = analyzeArgumentation({ text: tc.text });
      const t = res.toulmin[0] || null;
      if (t) {
        const claimOk = tc.expectClaim ? Boolean(t.claim) : true;
        const dataOk = tc.expectData ? (t.grounds || t.data || []).length > 0 : true;
        const rebOk = tc.expectRebuttal ? (t.rebuttal || []).length > 0 : true;
        const qualOk = tc.expectQualifier ? Boolean(t.qualifier) : true;
        ok = claimOk && dataOk && rebOk && qualOk;
      }
      if (ok) counters.toulminHit++;
      else detail = `toulmin=${JSON.stringify(t)}`;
    } else if (tc.category === "relations_and_grounded") {
      if (tc.mode === "classify") {
        counters.relationTotal++;
        const relObj = classifyArgumentRelation(tc.source, tc.target, tc.options || {});
        const got = relObj?.relationType || null;
        ok = got === tc.expectRelation;
        if (ok) counters.relationHit++;
        else detail = `got=${got} expect=${tc.expectRelation}`;
      } else {
        counters.groundedTotal++;
        const g = computeGroundedExtension(tc.nodes, tc.relations, { requireConfirmed: true });
        ok = setEq(g.groundedExtension, tc.expectIn) && setEq(g.outNodes, tc.expectOut) && setEq(g.undecidedNodes, tc.expectUndec);
        if (ok) counters.groundedHit++;
        else detail = `got={in:${g.groundedExtension},out:${g.outNodes},undec:${g.undecidedNodes}}`;
      }
    } else if (tc.category === "argumentation_schemes") {
      counters.schemeTotal++;
      const schemes = detectArgumentationSchemes(tc.text);
      const found = schemes.find(s => s.schemeId === tc.expectScheme);
      ok = Boolean(found && found.isFallacy === false && Array.isArray(found.criticalQuestions) && found.criticalQuestions.length > 0);
      if (ok) counters.schemeHit++;
      else detail = `got=[${schemes.map(s => s.schemeId)}] expect=${tc.expectScheme}`;
    } else if (tc.category === "fallacy_risk_analysis") {
      counters.fallacyTotal++;
      const res = analyzeFallacyRisks({ text: tc.text, formalAttempt: tc.formalAttempt || null });
      if (tc.isNegativeControl) {
        counters.fallacyNegCtrlTotal++;
        const hasAnyIssue = res.findings.some(f => f.status === "verified_formal_error" || f.status === "potential_argumentative_risk");
        if (hasAnyIssue) counters.fallacyFalsePos++;
        ok = !hasAnyIssue;
      } else {
        const match = res.findings.find(f => f.pattern === tc.expectPattern && f.status === tc.expectStatus);
        ok = Boolean(match);
      }
      if (ok) counters.fallacyHit++;
      else detail = `findings=${JSON.stringify(res.findings.map(f => ({ p: f.pattern, s: f.status })))}`;
    } else if (tc.category === "counterexamples") {
      counters.counterTotal++;
      if (tc.mode === "formal") {
        const cm = findPropositionalCountermodels(tc.premises, tc.conclusion);
        const found = (cm.countermodels || []).length > 0;
        ok = found === tc.expectCountermodel;
        if (!ok) detail = `found=${found} expect=${tc.expectCountermodel}`;
      } else {
        const hc = generateHypotheticalCounterexamples(tc.text);
        const found = hc.length > 0 && hc.every(x => x.isHypothetical === true && x.provenance === "hypothetical");
        ok = found === tc.expectHypothetical;
        if (!ok) detail = `hypCount=${hc.length}`;
      }
      if (ok) counters.counterHit++;
    } else if (tc.category === "strategy_selection") {
      counters.strategyTotal++;
      counters.traceReplayTotal++;
      const res = selectSocraticStrategy({ ...tc.input, dialogueTurnId: tc.id });
      const selectedType = res.selected?.strategyType || null;
      const replay = { verified: Boolean(res.traceVerified) };
      if (replay.verified) counters.traceReplayPass++;
      const qText = res.selected?.questionText || "";
      const isAcc = /(?:safsata\s+yaptın|mantık\s+hatası\s+yaptın|yanlış\s+düşünüyorsun)/i.test(qText);
      if (isAcc) counters.accusatoryViolations++;
      ok = Boolean(selectedType && tc.acceptableStrategies.includes(selectedType) && replay.verified && !isAcc);
      if (ok) counters.strategyHit++;
      else detail = `selected=${selectedType} acceptable=[${tc.acceptableStrategies}] replay=${replay.verified} acc=${isAcc}`;
    } else if (tc.category === "question_ranking_and_dialogue") {
      counters.qualityTotal++;
      counters.traceReplayTotal++;
      const ds = createDialogueStrategyState();
      if (tc.mode === "repetition_avoidance" && tc.repeatStrategy) {
        ds.recordAskedQuestion({ strategyType: tc.repeatStrategy, questionText: "Önceki soru?", targetPropositionIds: [] });
        ds.recordAskedQuestion({ strategyType: tc.repeatStrategy, questionText: "Önceki soru 2?", targetPropositionIds: [] });
      }
      const res1 = selectSocraticStrategy({ ...tc.input, dialogueState: ds, dialogueTurnId: `${tc.id}_1` });
      const replay = { verified: Boolean(res1.traceVerified) };
      if (replay.verified) counters.traceReplayPass++;
      const qText = res1.selected?.questionText || "";
      const isAcc = /(?:safsata\s+yaptın|mantık\s+hatası\s+yaptın|yanlış\s+düşünüyorsun)/i.test(qText);
      if (isAcc) counters.accusatoryViolations++;

      if (tc.mode === "trace_replay_and_determinism") {
        const res2 = selectSocraticStrategy({ ...tc.input, dialogueTurnId: `${tc.id}_1` });
        ok = Boolean(replay.verified && res1.selected?.strategyType === res2.selected?.strategyType && res1.selected?.rankingScore === res2.selected?.rankingScore && !isAcc);
      } else if (tc.mode === "repetition_avoidance") {
        ok = Boolean(res1.selected && res1.selected.strategyType !== tc.repeatStrategy && replay.verified && !isAcc);
      } else {
        // Rubric-based question quality check (§19): interrogative form, grounded refs, rationale, non-accusatory, replay
        const isInterrogative = /\?\s*$/.test(qText.trim());
        const hasGrounding = Array.isArray(res1.selected?.groundingRefs) && res1.selected.groundingRefs.length > 0;
        const hasRationale = typeof res1.selected?.rationale === "string" && res1.selected.rationale.trim().length > 10;
        ok = Boolean(res1.selected && qText.length > 15 && isInterrogative && hasGrounding && hasRationale && replay.verified && !isAcc);
      }
      if (ok) counters.qualityHit++;
      else detail = `mode=${tc.mode} selected=${res1.selected?.strategyType} replay=${replay.verified} acc=${isAcc}`;
    }

    const dt = performance.now() - t0;
    latencies.push(dt);
    if (ok) counters.passed++;
    else failures.push({ id: tc.id, category: tc.category, detail });
  }

  const maxLatencyMs = latencies.length ? Number(Math.max(...latencies).toFixed(4)) : 0;
  const avgLatencyMs = latencies.length ? Number((latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(4)) : 0;

  return {
    passed: counters.passed,
    total: counters.total,
    overallAccuracy: makeRatio(counters.passed, counters.total),
    metrics: {
      argumentMiningAccuracy: makeRatio(counters.miningHit, counters.miningTotal),
      toulminStructureAccuracy: makeRatio(counters.toulminHit, counters.toulminTotal),
      relationClassificationAccuracy: makeRatio(counters.relationHit, counters.relationTotal),
      groundedSemanticsAccuracy: makeRatio(counters.groundedHit, counters.groundedTotal),
      schemeRecognitionAccuracy: makeRatio(counters.schemeHit, counters.schemeTotal),
      fallacyAnalysisAccuracy: makeRatio(counters.fallacyHit, counters.fallacyTotal),
      fallacyFalsePositiveRate: makeRatio(counters.fallacyFalsePos, counters.fallacyNegCtrlTotal),
      counterexampleAccuracy: makeRatio(counters.counterHit, counters.counterTotal),
      strategySelectionAccuracy: makeRatio(counters.strategyHit, counters.strategyTotal),
      dialogueQualityAccuracy: makeRatio(counters.qualityHit, counters.qualityTotal),
      strategyTraceReplayRate: makeRatio(counters.traceReplayPass, counters.traceReplayTotal),
      accusatoryQuestionViolations: counters.accusatoryViolations,
      unconfirmedImplicitAdoptedCount: counters.unconfirmedImplicitAdopted
    },
    latency: { avgMs: avgLatencyMs, maxMs: maxLatencyMs },
    failures
  };
}

const args = parseArgs(process.argv);
const dsPath = path.resolve(args.dataset);
const ds = JSON.parse(fs.readFileSync(dsPath, "utf8"));

const evalResult = evaluateSplit(ds.eval || [], args.strategyOnly);
const devResult = evaluateSplit(ds.dev || [], args.strategyOnly);

const report = {
  benchmark: ds.datasetId,
  version: ds.version,
  mode: args.strategyOnly ? "strategy_only" : "full_argumentation_and_strategy",
  syntheticDisclaimer: ds.syntheticDisclaimer,
  timestamp: new Date().toISOString(),
  eval: evalResult,
  dev: devResult
};

if (args.out) {
  fs.writeFileSync(path.resolve(args.out), JSON.stringify(report, null, 2), "utf8");
}

console.log(
  `${ds.datasetId} [${report.mode}] | EVAL: ${evalResult.passed}/${evalResult.total} | DEV: ${devResult.passed}/${devResult.total} | ` +
  `StrategySel=${evalResult.metrics.strategySelectionAccuracy.numerator}/${evalResult.metrics.strategySelectionAccuracy.denominator} | ` +
  `DialogueQual=${evalResult.metrics.dialogueQualityAccuracy.numerator}/${evalResult.metrics.dialogueQualityAccuracy.denominator} | ` +
  `FallacyFP=${evalResult.metrics.fallacyFalsePositiveRate.numerator}/${evalResult.metrics.fallacyFalsePositiveRate.denominator} | ` +
  `TraceReplay=${evalResult.metrics.strategyTraceReplayRate.numerator}/${evalResult.metrics.strategyTraceReplayRate.denominator} | ` +
  `Accusatory=${evalResult.metrics.accusatoryQuestionViolations} | MaxLat=${evalResult.latency.maxMs}ms`
);
if (evalResult.failures.length) {
  console.log("Eval failures:", evalResult.failures.slice(0, 10));
}
if (devResult.failures.length) {
  console.log("Dev failures:", devResult.failures.slice(0, 10));
}
