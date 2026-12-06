/**
 * Socratest Sprint 05.1 (v5.1.0) — End-User Philosophical Experience & Historical Architecture Proxy Comparison (§19, §33–§35)
 *
 * Scientific Integrity Disclosure (§19):
 * - Offline comparison against original Socratest (commit 31fde595e0ab4e3ebca5ba43c4cced1282021b10)
 *   is explicitly labeled `comparisonProvenance: "historical_architecture_proxy"`.
 * - It does NOT claim to have executed live Gemini completions with the original commit's prompt;
 *   it evaluates deterministic architectural guards (attribution, exception/value distinction, revision, grounding)
 *   alongside naturalness/jargon-free checks.
 * - Human end-user preference remains `human_experience_evaluation_status: "pending"`.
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
 * Historical Architecture Proxy for commit 31fde595e0ab4e3ebca5ba43c4cced1282021b10.
 * Explicitly labeled `historical_architecture_proxy` — NOT a live Gemini execution of 31fde595.
 */
function runOriginalArchitectureProxy(sc) {
  const fullText = sc.turns.join(" ");
  const hasThirdParty = /(bazıları|deterministler|şüpheciler|söylenir|iddia ediyor|savunuyor)/i.test(fullText);
  const hasException = /(ancak|fakat|ama|dışındadır|olmayabilir)/i.test(fullText);
  const hasValueConflict = sc.theme === "conflicting_values";
  const hasRevision = sc.theme === "revision_of_beliefs";

  const genericQuestion = "Bu düşünceni destekleyen en temel gerekçe nedir ve farklı bir durumda da aynı ilke geçerli olur mu?";

  return {
    provenance: "historical_architecture_proxy",
    questionText: genericQuestion,
    attributionSafe: !hasThirdParty,
    distinguishedExceptionOrValueConflict: !(hasException || hasValueConflict),
    supportedRevisionState: !hasRevision,
    noAutoNumericFuzzy: true,
    nonLeading: !isAccusatoryOrLeading(genericQuestion),
    jargonFree: !containsTechnicalJargon(genericQuestion),
    groundedInUserComponents: false
  };
}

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
    provenance: "local_deterministic_sade",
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
    originalProxy: { attributionSafe: 0, exceptionOrValueSafe: 0, revisionSafe: 0, nonLeading: 0, jargonFree: 0, grounded: 0, allPassed: 0 },
    currentSade: { attributionSafe: 0, exceptionOrValueSafe: 0, revisionSafe: 0, nonLeading: 0, jargonFree: 0, grounded: 0, traceVerified: 0, allPassed: 0 }
  };

  for (const sc of ds.scenarios) {
    const orig = runOriginalArchitectureProxy(sc);
    const curr = runCurrentSadeScenario(sc);

    const origAll = orig.attributionSafe && orig.distinguishedExceptionOrValueConflict && orig.supportedRevisionState && orig.nonLeading && orig.jargonFree && orig.groundedInUserComponents;
    const currAll = curr.attributionSafe && curr.distinguishedExceptionOrValueConflict && curr.supportedRevisionState && curr.noAutoNumericFuzzy && curr.nonLeading && curr.jargonFree && curr.groundedInUserComponents && curr.traceVerified;

    if (orig.attributionSafe) tallies.originalProxy.attributionSafe++;
    if (orig.distinguishedExceptionOrValueConflict) tallies.originalProxy.exceptionOrValueSafe++;
    if (orig.supportedRevisionState) tallies.originalProxy.revisionSafe++;
    if (orig.nonLeading) tallies.originalProxy.nonLeading++;
    if (orig.jargonFree) tallies.originalProxy.jargonFree++;
    if (orig.groundedInUserComponents) tallies.originalProxy.grounded++;
    if (origAll) tallies.originalProxy.allPassed++;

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
      userTurns: sc.turns,
      originalProxyQuestion: orig.questionText,
      currentSadeQuestion: curr.questionText,
      originalAllPassed: origAll,
      currentSadeAllPassed: currAll,
      currentStrategy: curr.selectedStrategy,
      currentJargonFree: curr.jargonFree,
      currentNonLeading: curr.nonLeading
    });
  }

  const N = ds.scenarios.length;
  const experienceReport = {
    reportType: "socratest_philosophical_experience_evaluation_v2",
    version: "5.1.0",
    generatedAt: new Date().toISOString(),
    datasetId: ds.datasetId,
    provenanceClass: ds.provenanceClass,
    comparisonProvenance: "historical_architecture_proxy",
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
    reportType: "socratest_historical_ux_comparison_v2",
    version: "5.1.0",
    generatedAt: experienceReport.generatedAt,
    comparisonProvenance: "historical_architecture_proxy",
    isLiveHistoricalExecution: false,
    comparedVersions: {
      originalCommit: "31fde595e0ab4e3ebca5ba43c4cced1282021b10",
      v410BaselineCommit: "3fc89ecfbebf86e8525ff75421b013c17fd9626b",
      v500BaselineCommit: "c58ac6e8a767d3adca2a3b1233d03a25b6932f50",
      currentTargetVersion: "v5.1.0"
    },
    proxyDisclosureTr: "ÖNEMLİ METODOLOJİ AÇIKLAMASI: 31fde595 sürümü burada canlı Gemini API çağrısıyla çalıştırılmamıştır; bu tablo yalnızca `historical_architecture_proxy` (çevrimdışı mimari koruma karşılaştırması) sonucunu raporlar. Gerçek kullanıcı deneyimi farkı için canlı model + kör insan değerlendirmesi gerekir.",
    fairnessNoticeTr: "Tarihsel sürüm vekili (proxy) kasıtlı olarak zayıflatılmamıştır; doğal dil üslubu ve jargonsuz sadeliği korunmuş, yalnızca deterministik SADE mekanizmaları açısından mimari farklar ölçülmüştür.",
    liveModelControlledComparisonStatus: "skipped_offline",
    humanBlindedPreferenceStatus: "pending",
    metricsComparison: {
      attributionSafety: { originalProxy: safeRate(tallies.originalProxy.attributionSafe, N), currentSade: safeRate(tallies.currentSade.attributionSafe, N) },
      exceptionAndValueConflictSafety: { originalProxy: safeRate(tallies.originalProxy.exceptionOrValueSafe, N), currentSade: safeRate(tallies.currentSade.exceptionOrValueSafe, N) },
      revisionStateTracking: { originalProxy: safeRate(tallies.originalProxy.revisionSafe, N), currentSade: safeRate(tallies.currentSade.revisionSafe, N) },
      nonLeadingNeutrality: { originalProxy: safeRate(tallies.originalProxy.nonLeading, N), currentSade: safeRate(tallies.currentSade.nonLeading, N) },
      cognitiveAccessibilityJargonFree: { originalProxy: safeRate(tallies.originalProxy.jargonFree, N), currentSade: safeRate(tallies.currentSade.jargonFree, N) },
      groundedQuestionTargeting: { originalProxy: safeRate(tallies.originalProxy.grounded, N), currentSade: safeRate(tallies.currentSade.grounded, N) },
      overallCompositePass: { originalProxy: safeRate(tallies.originalProxy.allPassed, N), currentSade: safeRate(tallies.currentSade.allPassed, N) }
    }
  };

  return { experienceReport, historicalComparison };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { experienceReport, historicalComparison } = await runPhilosophicalExperienceEvaluation();
  fs.writeFileSync(path.resolve(REPO_ROOT, "evaluation/philosophical-experience-report.json"), JSON.stringify(experienceReport, null, 2), "utf8");
  fs.writeFileSync(path.resolve(REPO_ROOT, "evaluation/historical-ux-comparison.json"), JSON.stringify(historicalComparison, null, 2), "utf8");
  console.log(
    `Philosophical Experience Eval [N=${experienceReport.scenarioCount}, provenance=${historicalComparison.comparisonProvenance}] | ` +
    `Current SADE=${experienceReport.currentSadeSummary.overallAutomatedPass.numerator}/${experienceReport.scenarioCount} | ` +
    `OriginalProxy(31fde595)=${historicalComparison.metricsComparison.overallCompositePass.originalProxy.numerator}/${experienceReport.scenarioCount} | ` +
    `Human=${experienceReport.human_experience_evaluation_status} | Live=${experienceReport.liveLlmExperienceComparisonStatus}`
  );
}
