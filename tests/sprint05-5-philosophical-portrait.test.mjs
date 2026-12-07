import test from "node:test";
import assert from "node:assert/strict";

import {
  classifyAttributionTaxonomy,
  analyzeArgumentation,
  analyzeFallacyRisks,
  generateHypotheticalCounterexamples
} from "../src/argumentation/index.js";
import {
  generatePhilosophicalPortrait,
  applyBoundedHybridRealization,
  applyUserCorrectionToPortrait,
  validatePortraitOutput,
  prepareDialogueContinuation,
  buildLocalJourneyLineage,
  translateInternalFindingToPlainTurkish,
  formatPortraitPlainText
} from "../src/experience/index.js";
import { runPortraitEvaluation } from "../evaluation/scientific/portrait-runner.mjs";
import { runJourneyEvaluation } from "../evaluation/scientific/journey-runner.mjs";

test("S05.5-01 (§3.1): Attribution generalization distinguishes unresolved passive, split contrastive, and endorsed views", () => {
  const g3 = classifyAttributionTaxonomy("Demokrasinin yalnızca sandıktan ibaret olmadığı sıkça dile getiriliyor.");
  assert.equal(g3.taxonomy, "unknown_external_viewpoint");
  assert.equal(g3.safeForPortraitAsUserBelief, false);

  const g5 = classifyAttributionTaxonomy("Faydacılar eylemin sonucuna odaklanıyor ama ben niyetin de ahlaki ağırlığı olduğunu düşünüyorum.");
  assert.equal(g5.taxonomy, "qualification");
  assert.equal(g5.impliesCompleteRejection, false);
  assert.equal(g5.safeForPortraitAsUserBelief, true);

  const g6 = classifyAttributionTaxonomy("Bazı düşünürler toplumsal sözleşmeyi zorunlu görüyor ve ben de bu yaklaşıma katılıyorum.");
  assert.equal(g6.taxonomy, "full_agreement");
  assert.equal(g6.safeForPortraitAsUserBelief, true);
});

test("S05.5-02 (§3.3): Evidence attribution, ad hominem risk, and hypothetical boundary counterexample", () => {
  const ev = analyzeArgumentation({ text: "Son araştırmalara göre yapay zekâ destekli eğitim kişiselleştirmeyi artırıyor." });
  const evComp = ev.components.find(c => c.componentType === "evidence" || (c.secondaryRoles || []).includes("evidence"));
  assert.ok(evComp);
  assert.equal(evComp.isVerifiedEmpiricalEvidence, false);

  const fal = analyzeFallacyRisks({ text: "Bu öneriyi savunan kişi zaten taraflı, bu yüzden söylediği yanlış." });
  const falList = Array.isArray(fal) ? fal : (fal.findings || []);
  assert.ok(falList.some(f => f.pattern === "ad_hominem" && f.status !== "verified_formal_error"));

  const cexRes = generateHypotheticalCounterexamples("Her durumda doğruyu söylemek mutlak bir ödevdir.");
  const cexList = Array.isArray(cexRes) ? cexRes : (cexRes.counterexamples || []);
  assert.ok(cexList.length > 0 && cexList.every(x => x.isHypothetical === true));
});

test("S05.5-03 (§4-§11): Evidence-grounded portrait excludes third-party and hypothetical statements from confirmed positions", () => {
  const res = generatePhilosophicalPortrait({
    dialogueId: "dlg_test_03",
    topic: "Dürüstlük ve Ahlak",
    transcript: [
      { statementId: "s1", stageLabel: "Aşama I", question: "Yalan?", userText: "Yalan söylemek yanlıştır çünkü insanlar arasındaki güveni zedeler." },
      { statementId: "s2", stageLabel: "Aşama II", question: "Başkaları?", userText: "Bazı düşünürler kuralların tamamen göreceli olduğunu öne sürüyor." },
      { statementId: "s3", stageLabel: "Aşama III", question: "Varsayım?", userText: "Varsayalım ki kimse yalanı fark etmiyor." },
      { statementId: "s4", stageLabel: "Aşama IV", question: "İstisna?", userText: "Ancak bir insanın hayatını kurtarmak için yalan söyleyebilirim." },
      { statementId: "s5", stageLabel: "Aşama V", question: "Temel ilken?", userText: "Benim için en önemli şey sorumluluk." }
    ]
  });

  assert.equal(res.validation.valid, true);
  assert.equal(res.portrait.confirmedPositions.length, 3);
  assert.equal(res.evidence.externalOnlyStatements.length, 1);
  assert.equal(res.evidence.hypotheticalStatements.length, 1);
  assert.equal(res.portrait.hypotheticalInterpretations.length, 1);
  assert.equal(res.portrait.establishesCompleteWorldview, false);
  assert.equal(res.portrait.userCanDisagree, true);
  assert.ok(res.portrait.philosophicalTensions.length >= 1);
  assert.ok(res.portrait.confirmedPositions.every(p => p.supportingQuote && p.supportingStatementIds.length > 0));
});

test("S05.5-04 (§12-§15): Philosopher affinities use curated concepts, disclose differences, and never claim calibrated probabilities", () => {
  const res = generatePhilosophicalPortrait({
    dialogueId: "dlg_test_04",
    topic: "Özgürlük ve Sorumluluk",
    transcript: [
      { statementId: "a1", stageLabel: "Aşama I", question: "Özgürlük?", userText: "Özgürlük kendi kararlarımızın sorumluluğunu üstlenmektir." },
      { statementId: "a2", stageLabel: "Aşama II", question: "Zarar?", userText: "Ancak başkasına zarar vermemek temel bir sınır olmalıdır." },
      { statementId: "a3", stageLabel: "Aşama III", question: "Neden?", userText: "Çünkü toplumsal güven ve adalet bu dengede yaşar." }
    ]
  });

  assert.ok(res.portrait.philosophicalAffinities.length >= 2 && res.portrait.philosophicalAffinities.length <= 4);
  for (const aff of res.portrait.philosophicalAffinities) {
    assert.equal(aff.isCalibratedProbability, false);
    assert.equal(aff.epistemicCategory, "heuristic_similarity");
    assert.ok(aff.philosopherViewTr.length > 20);
    assert.ok(aff.differencesAndUnknownsTr.length > 20);
    assert.ok(aff.recommendedConceptTr.length > 5);
    assert.ok(!/%\d+\s+oranında/i.test(aff.briefSimilarityTr));
  }
});

test("S05.5-05 (§22): Short dialogue produces modest summary without forced philosopher matching", () => {
  const res = generatePhilosophicalPortrait({
    dialogueId: "dlg_short_05",
    topic: "Günlük Tercih",
    transcript: [
      { statementId: "sh1", stageLabel: "Aşama I", question: "Ne düşünüyorsun?", userText: "Henüz tam emin değilim, biraz daha düşünmem gerekiyor." }
    ]
  });
  assert.equal(res.portrait.isShortDialogue, true);
  assert.equal(res.portrait.philosophicalAffinities.length, 0);
  assert.ok(res.portrait.uncertaintyWarnings.some(w => w.code === "short_dialogue_worldview_guard"));
});

test("S05.5-06 (§23): User correction preserves original statement and updates portrait revision", () => {
  const baseInput = {
    dialogueId: "dlg_corr_06",
    topic: "Dürüstlük",
    transcript: [
      { statementId: "c1", stageLabel: "Aşama I", question: "Dürüstlük?", userText: "Dürüstlük her zaman önceliklidir." },
      { statementId: "c2", stageLabel: "Aşama II", question: "İstisna?", userText: "Ancak ağır zarar durumunda istisna olabilir." },
      { statementId: "c3", stageLabel: "Aşama III", question: "Neden?", userText: "Çünkü insan hayatı değerlidir." }
    ]
  };
  const updated = applyUserCorrectionToPortrait(baseInput, {
    action: "edit_statement",
    targetId: "c1",
    originalStatement: "Dürüstlük her zaman önceliklidir.",
    systemInterpretation: "Dürüstlük her zaman önceliklidir.",
    correctedText: "Dürüstlük çok önemlidir fakat tek mutlak ilke değildir."
  });
  assert.equal(updated.portrait.userVerificationStatus, "user_corrected");
  assert.equal(updated.portrait.reasoningRevision, 2);
  assert.equal(updated.latestCorrection.originalStatement, "Dürüstlük her zaman önceliklidir.");
  assert.ok(updated.portrait.confirmedPositions.some(p => p.textTr === "Dürüstlük çok önemlidir fakat tek mutlak ilke değildir."));
});

test("S05.5-07 (§24): Hybrid realization rejects unsafe/diagnostic LLM outputs and falls back deterministically", () => {
  const det = generatePhilosophicalPortrait({
    dialogueId: "dlg_hyb_07",
    topic: "Etik",
    transcript: [
      { statementId: "h1", stageLabel: "Aşama I", question: "Etik?", userText: "Sorumluluk ve adalet temel ilkelerdir." },
      { statementId: "h2", stageLabel: "Aşama II", question: "Neden?", userText: "Çünkü toplumsal güven bunlara dayanır." },
      { statementId: "h3", stageLabel: "Aşama III", question: "İstisna?", userText: "Ancak acil durumlarda esneklik gerekebilir." }
    ]
  });

  const rejected = applyBoundedHybridRealization(det, {
    portraitSummary: "Sen her zaman üstün bir düşünürsün; zekân yüksek ve %97 oranında Kant'sın."
  });
  assert.equal(rejected.hybridAccepted, false);
  assert.equal(rejected.portrait.generationProvenance.fallbackUsed, true);
  assert.equal(rejected.portrait.generationProvenance.mode, "deterministic_fallback");

  const accepted = applyBoundedHybridRealization(det, {
    portraitSummary: "Bu diyalogda sergilediğin yaklaşım, sorumluluk ve adaleti koşullarla birlikte değerlendiren dengeli bir çizgi sunuyor."
  });
  assert.equal(accepted.hybridAccepted, true);
  assert.equal(accepted.portrait.generationProvenance.mode, "hybrid_validated");
});

test("S05.5-08 (§16, §19, §26): Plain-language translation, exploration questions, and optional final question", () => {
  assert.equal(
    translateInternalFindingToPlainTurkish("conditional_exception"),
    "Bu ilkenin hangi koşullarda geçerli olmadığını düşünüyorsun?"
  );
  assert.equal(
    translateInternalFindingToPlainTurkish("unresolved_attribution"),
    "Bu görüşü sen de benimsiyor musun, yoksa tartışmak için mi aktarıyorsun?"
  );

  const portraitReport = runPortraitEvaluation();
  assert.equal(portraitReport.summary.totalPassed, portraitReport.summary.total);
  assert.ok(portraitReport.summary.total >= 40);

  const journeyReport = runJourneyEvaluation();
  assert.equal(journeyReport.summary.passed, journeyReport.summary.total);

  const plain = formatPortraitPlainText(
    generatePhilosophicalPortrait({
      dialogueId: "dlg_fmt",
      topic: "Adalet",
      transcript: [{ statementId: "f1", stageLabel: "Aşama I", question: "Adalet?", userText: "Adalet hakkaniyettir." }]
    }).portrait
  );
  assert.ok(plain.includes("Senin Felsefi Portren"));
});
