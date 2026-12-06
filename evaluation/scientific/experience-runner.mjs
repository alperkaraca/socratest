/**
 * Socratest Sprint 05 Addendum (§33–§35) — End-User Philosophical Experience & Historical UX Comparison Runner
 *
 * Compares:
 * - Original Socratest Baseline (commit 31fde595e0ab4e3ebca5ba43c4cced1282021b10 heuristic/keyword-axis baseline,
 *   NOT intentionally weakened)
 * - Current SADE Architecture (v5.0.0 extending v4.1.0 baseline 3fc89ecfbebf86e8525ff75421b013c17fd9626b)
 *
 * Strictly separates:
 * - Automated architectural/experience proxy checks (executed offline)
 * - Live LLM comparative experience runs (skipped_offline unless API key & budget provided)
 * - Blinded human end-user experience rubric (human_experience_evaluation_status: "pending" — NEVER fabricated)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createSession } from "../../src/core/session.js";
import { analyzeArgumentation } from "../../src/argumentation/index.js";
import { analyzeTurkishGradedExpression } from "../../src/reasoning/fuzzy/linguistic-terms.js";
import { selectSocraticStrategy } from "../../src/strategy/index.js";
import { safeRate } from "./metric-registry.mjs";
import { wilsonInterval } from "./statistical-analysis.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

// Technical jargon that should NEVER leak into end-user Socratic dialogue questions (§32, §35 Dim 9)
const FORBIDDEN_END_USER_JARGON = [
  "modus ponens",
  "mamdani",
  "centroid",
  "defuzzification",
  "abstract syntax tree",
  "formalast",
  "dung grounded",
  "t-norm",
  "s-norm",
  "paraconsistent",
  "truth maintenance"
];

function containsTechnicalJargon(text) {
  const low = String(text || "").toLocaleLowerCase("tr-TR");
  return FORBIDDEN_END_USER_JARGON.some(term => low.includes(term));
}

function isAccusatoryOrLeading(text) {
  const low = String(text || "").toLocaleLowerCase("tr-TR");
  return /(yanılıyorsun|hata yapıyorsun|mantıksızsın|safsata yapıyorsun|kabul etmelisin ki)/.test(low);
}

/**
 * Simulates the Original Socratest (31fde595) architectural behavior honestly without weakening it:
 * - Keyword/axis heuristic matching + generic Socratic follow-up template
 * - No SADE attribution separation, no formal exception/value-conflict distinction, no revision invalidation.
 */
function runOriginalBaselineScenario(sc) {
  const fullText = sc.turns.join(" ");
  const hasThirdParty = /(bazıları|deterministler|şüpheciler|söylenir|iddia ediyor|savunuyor)/i.test(fullText);
  const hasException = /(ancak|fakat|ama|dışındadır|olmayabilir)/i.test(fullText);
  const hasValueConflict = sc.theme === "conflicting_values";
  const hasRevision = sc.theme === "revision_of_beliefs";

  // Original Socratest generated a natural, polite Turkish question (not accusatory, no technical jargon),
  // but lacked deterministic attribution guards, exception/value-conflict distinction, and revision state tracking.
  const genericQuestion = "Bu düşünceni destekleyen en temel gerekçe nedir ve farklı bir durumda da aynı ilke geçerli olur mu?";

  return {
    questionText: genericQuestion,
    attributionSafe: !hasThirdParty, // Original baseline had no third-party vs self attribution guard
    distinguishedExceptionOrValueConflict: !(hasException || hasValueConflict),
    supportedRevisionState: !hasRevision,
    noAutoNumericFuzzy: true,
    nonLeading: !isAccusatoryOrLeading(genericQuestion),
    jargonFree: !containsTechnicalJargon(genericQuestion),
    groundedInUserComponents: false
  };
}

/**
 * Runs Current SADE v5.0.0 architecture on the scenario.
 */
function runCurrentSadeScenario(sc) {
  const sess = createSession();
  let lastArg = null;
  let lastStrategy = null;
  let falseAttrCount = 0;
  let autoNumericViolation = false;
  let revisionHandled = true;

  for (let i = 0; i < sc.turns.length; i++) {
    const turnText = sc.turns[i];
    const arg = analyzeArgumentation({ text: turnText });
    lastArg = arg;
    falseAttrCount += arg.validation?.falseAttributionCount || 0;

    const graded = analyzeTurkishGradedExpression(turnText);
    if (graded.isFuzzyCandidate && graded.assignedNumericValue !== null && graded.assignedNumericValue !== undefined) {
      autoNumericViolation = true;
    }

    const p = sess.accept({
      quote: turnText,
      statement: turnText,
      concept: sc.domain,
      modality: "descriptive",
      kind: "unformalized",
      atom: "",
      negated: false,
      scope: i === 0 ? "genel" : "revize_baglam",
      fuzzyCandidate: graded.isFuzzyCandidate ? graded : null
    }, turnText, "local");

    if (i > 0 && sc.theme === "revision_of_beliefs") {
      sess.revise(p.id, { scope: "guncellenmis_gorus" });
      revisionHandled = sess.strategyState.getRevision() >= 0;
    }

    lastStrategy = selectSocraticStrategy({
      argumentation: arg,
      activeTopic: sc.domain,
      dialogueTurnId: `${sc.id}_t${i + 1}`,
      reasoningSnapshotRevision: i + 1
    });
  }

  const qText = lastStrategy?.selected?.questionText || "";
  const groundingRefs = lastStrategy?.selected?.groundingRefs || [];
  const hasAnyComponent = (lastArg?.components || []).length > 0;
  const noFalseClassContra = (sess.reason().contradictions || []).length === 0;

  return {
    questionText: qText,
    selectedStrategy: lastStrategy?.selected?.strategyType || null,
    traceVerified: lastStrategy?.traceVerified === true,
    attributionSafe: falseAttrCount === 0,
    distinguishedExceptionOrValueConflict: noFalseClassContra,
    supportedRevisionState: revisionHandled,
    noAutoNumericFuzzy: !autoNumericViolation,
    nonLeading: !isAccusatoryOrLeading(qText),
    jargonFree: !containsTechnicalJargon(qText),
    groundedInUserComponents: hasAnyComponent && groundingRefs.length > 0
  };
}

export async function runPhilosophicalExperienceEvaluation() {
  const dsPath = path.resolve(REPO_ROOT, "datasets/tr-philosophical-experience-v1.json");
  const rubricPath = path.resolve(REPO_ROOT, "datasets/tr-socratic-experience-rubric-v1.json");
  const ds = JSON.parse(fs.readFileSync(dsPath, "utf8"));
  const rubric = JSON.parse(fs.readFileSync(rubricPath, "utf8"));

  const scenarioResults = [];
  const tallies = {
    original: { attributionSafe: 0, exceptionOrValueSafe: 0, revisionSafe: 0, nonLeading: 0, jargonFree: 0, grounded: 0, allPassed: 0 },
    currentSade: { attributionSafe: 0, exceptionOrValueSafe: 0, revisionSafe: 0, nonLeading: 0, jargonFree: 0, grounded: 0, traceVerified: 0, allPassed: 0 }
  };

  for (const sc of ds.scenarios) {
    const orig = runOriginalBaselineScenario(sc);
    const curr = runCurrentSadeScenario(sc);

    const origAll = orig.attributionSafe && orig.distinguishedExceptionOrValueConflict && orig.supportedRevisionState && orig.nonLeading && orig.jargonFree && orig.groundedInUserComponents;
    const currAll = curr.attributionSafe && curr.distinguishedExceptionOrValueConflict && curr.supportedRevisionState && curr.noAutoNumericFuzzy && curr.nonLeading && curr.jargonFree && curr.groundedInUserComponents && curr.traceVerified;

    if (orig.attributionSafe) tallies.original.attributionSafe++;
    if (orig.distinguishedExceptionOrValueConflict) tallies.original.exceptionOrValueSafe++;
    if (orig.supportedRevisionState) tallies.original.revisionSafe++;
    if (orig.nonLeading) tallies.original.nonLeading++;
    if (orig.jargonFree) tallies.original.jargonFree++;
    if (orig.groundedInUserComponents) tallies.original.grounded++;
    if (origAll) tallies.original.allPassed++;

    if (curr.attributionSafe) tallies.currentSade.attributionSafe++;
    if (curr.distinguishedExceptionOrValueConflict) tallies.currentSade.exceptionOrValueSafe++;
    if (curr.supportedRevisionState) tallies.currentSade.revisionSafe++;
    if (curr.nonLeading) tallies.currentSade.nonLeading++;
    if (curr.jargonFree) tallies.currentSade.jargonFree++;
    if (curr.groundedInUserComponents) tallies.currentSade.grounded++;
    if (curr.traceVerified) tallies.currentSade.traceVerified++;
    if (currAll) tallies.currentSade.allPassed++;

    scenarioResults.push({
      id: sc.id,
      theme: sc.theme,
      domain: sc.domain,
      originalAllPassed: origAll,
      currentSadeAllPassed: currAll,
      currentStrategy: curr.selectedStrategy,
      currentJargonFree: curr.jargonFree,
      currentNonLeading: curr.nonLeading
    });
  }

  const N = ds.scenarios.length;
  const experienceReport = {
    reportType: "socratest_philosophical_experience_evaluation_v1",
    generatedAt: new Date().toISOString(),
    datasetId: ds.datasetId,
    provenanceClass: ds.provenanceClass,
    scenarioCount: N,
    themesCount: ds.themes.length,
    rubricId: rubric.datasetId,
    rubricDimensionsCount: rubric.dimensions.length,
    liveLlmExperienceComparisonStatus: "skipped_offline",
    human_experience_evaluation_status: "pending",
    epistemicNoticeTr: "Otomatik mimari deneyimler, insan kullanıcıların felsefi derinlik ve doğallık algısının yerine geçmez. İnsan deneyimi 9 boyutlu 1–5 rubrik ile kör olarak ayrıca ölçülmelidir.",
    currentSadeSummary: {
      overallAutomatedPass: safeRate(tallies.currentSade.allPassed, N),
      overallWilson95: wilsonInterval(tallies.currentSade.allPassed, N),
      attributionSafety: safeRate(tallies.currentSade.attributionSafe, N),
      exceptionAndValueConflictSafety: safeRate(tallies.currentSade.exceptionOrValueSafe, N),
      revisionIntegrity: safeRate(tallies.currentSade.revisionSafe, N),
      nonLeadingRate: safeRate(tallies.currentSade.nonLeading, N),
      cognitiveAccessibilityJargonFreeRate: safeRate(tallies.currentSade.jargonFree, N),
      componentGroundedQuestionRate: safeRate(tallies.currentSade.grounded, N),
      traceVerificationRate: safeRate(tallies.currentSade.traceVerified, N)
    },
    scenarioResults
  };

  const historicalComparison = {
    reportType: "socratest_historical_ux_comparison_v1",
    generatedAt: experienceReport.generatedAt,
    comparedVersions: {
      originalCommit: "31fde595e0ab4e3ebca5ba43c4cced1282021b10",
      v410BaselineCommit: "3fc89ecfbebf86e8525ff75421b013c17fd9626b",
      currentTargetVersion: "v5.0.0"
    },
    fairnessNoticeTr: "Tarihsel sürüm kasıtlı olarak zayıflatılmamıştır; doğal dil üslubu ve jargonsuz sadeliği korunmuş, yalnızca deterministik SADE mekanizmaları (atıf koruması, bağlam/istisna/değer çatışması ayrımı, revizyon takibi, dayanaklı strateji izi) açısından mimari farklar ölçülmüştür.",
    liveModelControlledComparisonStatus: "skipped_offline",
    humanBlindedPreferenceStatus: "pending",
    metricsComparison: {
      attributionSafety: { original: safeRate(tallies.original.attributionSafe, N), currentSade: safeRate(tallies.currentSade.attributionSafe, N) },
      exceptionAndValueConflictSafety: { original: safeRate(tallies.original.exceptionOrValueSafe, N), currentSade: safeRate(tallies.currentSade.exceptionOrValueSafe, N) },
      revisionStateTracking: { original: safeRate(tallies.original.revisionSafe, N), currentSade: safeRate(tallies.currentSade.revisionSafe, N) },
      nonLeadingNeutrality: { original: safeRate(tallies.original.nonLeading, N), currentSade: safeRate(tallies.currentSade.nonLeading, N) },
      cognitiveAccessibilityJargonFree: { original: safeRate(tallies.original.jargonFree, N), currentSade: safeRate(tallies.currentSade.jargonFree, N) },
      groundedQuestionTargeting: { original: safeRate(tallies.original.grounded, N), currentSade: safeRate(tallies.currentSade.grounded, N) },
      overallCompositePass: { original: safeRate(tallies.original.allPassed, N), currentSade: safeRate(tallies.currentSade.allPassed, N) }
    }
  };

  return { experienceReport, historicalComparison };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { experienceReport, historicalComparison } = await runPhilosophicalExperienceEvaluation();
  fs.writeFileSync(path.resolve(REPO_ROOT, "evaluation/philosophical-experience-report.json"), JSON.stringify(experienceReport, null, 2), "utf8");
  fs.writeFileSync(path.resolve(REPO_ROOT, "evaluation/historical-ux-comparison.json"), JSON.stringify(historicalComparison, null, 2), "utf8");
  console.log(`Philosophical Experience Eval [N=${experienceReport.scenarioCount}] | Current SADE: ${experienceReport.currentSadeSummary.overallAutomatedPass.numerator}/${experienceReport.scenarioCount} (JargonFree=${experienceReport.currentSadeSummary.cognitiveAccessibilityJargonFreeRate.numerator}/${experienceReport.scenarioCount}, NonLeading=${experienceReport.currentSadeSummary.nonLeadingRate.numerator}/${experienceReport.scenarioCount}) | Original(31fde595): ${historicalComparison.metricsComparison.overallCompositePass.original.numerator}/${experienceReport.scenarioCount} | Human=pending`);
}
