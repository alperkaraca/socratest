import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createSession } from "../src/core/session.js";
import { LocalSemanticProvider } from "../src/semantic/local-semantic-provider.js";
import { validateAndGroundSemanticOutput } from "../src/semantic/validation-pipeline.js";
import {
  selectSocraticStrategy,
  isActionableLiveStrategy,
  applySadeStrategyToDialogueNode,
  createDialogueStrategyState
} from "../src/strategy/index.js";
import {
  analyzeTurkishGradedExpression,
  evaluateMembership,
  MEMBERSHIP_FUNCTION_TYPES,
  computeDynamicCauseEffect,
  compareOperatorFamilies,
  runSensitivityAnalysis,
  computeDecisionImpactPreview,
  CONCEPT_LAB_GLOSSARY,
  getConceptLabTemplates,
  createFuzzyConcept,
  createFuzzyObservation
} from "../src/reasoning/fuzzy/index.js";

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

async function buildConfirmedSessionFromText(text, options = {}) {
  const session = createSession();
  const raw = await LocalSemanticProvider.extract(text, { turnId: options.turnId || "turn_1" });
  const validated = validateAndGroundSemanticOutput(raw, text);
  const drafts = validated.drafts || [];
  for (const d of drafts) {
    const useFormal = Boolean(
      d.formalAstCandidate &&
      d.formalizationStatus === "formalizable" &&
      options.confirmFormalAst !== false
    );
    session.accept(
      {
        ...d,
        formalAst: useFormal ? d.formalAstCandidate : null,
        formalizationStatus: useFormal ? "formalized" : d.formalizationStatus
      },
      text
    );
  }
  return { session, validated, drafts };
}

test("1. ST-14 (Adalet eşitliktir), ST-16 (Eşitlik özgürlükten önemlidir) ve ST-15 deterministik strateji hedefini doğru seçer", () => {
  const sel14 = selectSocraticStrategy({
    argumentation: {
      components: [{ componentId: "c1", componentType: "definition", text: "Adalet eşitliktir", confirmationStatus: "user_confirmed" }]
    },
    activeTopic: "adalet",
    dialogueTurnId: "t14"
  });
  assert.equal(sel14.selected.strategyType, "definition_refinement");
  assert.equal(sel14.traceVerified, true);

  const sel16 = selectSocraticStrategy({
    argumentation: {
      components: [{ componentId: "c1", componentType: "value_statement", text: "Eşitlik özgürlükten önemlidir", confirmationStatus: "user_confirmed" }]
    },
    activeTopic: "adalet",
    dialogueTurnId: "t16"
  });
  assert.equal(sel16.selected.strategyType, "value_conflict_exploration");
  assert.equal(sel16.traceVerified, true);

  const sel15 = selectSocraticStrategy({
    argumentation: {
      components: [{ componentId: "c1", componentType: "claim", text: "Eğitim ücretsiz olmalıdır", confirmationStatus: "user_confirmed" }]
    },
    activeTopic: "eğitim",
    dialogueTurnId: "t15"
  });
  assert.equal(sel15.selected.strategyType, "evidence_request");
  assert.equal(sel15.traceVerified, true);
});

test("2. Canlı diyalog bağlantısı: Yerel ve hibrit modda aynı onaylı girdide SADE sorusu ana soru olur; Gemini farklı soru döndürürse veya başarısız olursa SADE sorusu korunur", async () => {
  const { session } = await buildConfirmedSessionFromText("Adalet eşitliktir.");
  const strategyResult = session.selectStrategy({ dialogueTurnId: "live_t1" });
  const snap = session.snapshot();
  assert.equal(isActionableLiveStrategy(strategyResult, snap), true);

  const expectedQuestion = strategyResult.selected.questionText;

  // Yerel mod düğümü
  const localBase = {
    tag: "SORU · YEREL",
    reflection: "Yerel geçiş metni.",
    question: "Yerel şablonun bambaşka bir sorusu?",
    options: ["Şık A", "Şık B", "Şık C"]
  };
  const localFinal = applySadeStrategyToDialogueNode(localBase, strategyResult, {
    sourceMode: "local",
    turnId: "live_t1",
    stage: 1,
    revisionId: snap.revisionId
  });
  assert.equal(localFinal.question, expectedQuestion);
  assert.equal(localFinal.sadeStrategyMeta.questionId, strategyResult.selected.questionId);
  assert.equal(localFinal.sadeStrategyMeta.strategyType, strategyResult.selected.strategyType);
  assert.equal(localFinal.sadeStrategyMeta.geminiQuestionOverridden, false);

  // Hibrit mod: Gemini farklı soru döndürdüğünde SADE sorusu üzerine yazar ve şıklar yeni soruyla uyumlu şekilde güncellenir (P0-1)
  const geminiDifferentNode = {
    tag: "SORU · HİBRİT",
    reflection: "Gemini tarafından üretilen bağlamsal geçiş.",
    question: "Gemini'nin kafasından uydurduğu alakasız bir soru?",
    options: ["Gemini Şık 1", "Gemini Şık 2", "Gemini Şık 3"]
  };
  const hybridFinal = applySadeStrategyToDialogueNode(geminiDifferentNode, strategyResult, {
    sourceMode: "gemini",
    turnId: "live_t1",
    stage: 1,
    revisionId: snap.revisionId
  });
  assert.equal(hybridFinal.question, expectedQuestion);
  assert.equal(hybridFinal.reflection, "Gemini tarafından üretilen bağlamsal geçiş.");
  assert.notDeepEqual(hybridFinal.options, ["Gemini Şık 1", "Gemini Şık 2", "Gemini Şık 3"]);
  assert.ok(Array.isArray(hybridFinal.options) && hybridFinal.options.length >= 3);
  assert.equal(hybridFinal.sadeStrategyMeta.geminiQuestionOverridden, true);
  assert.equal(hybridFinal.sadeStrategyMeta.questionId, localFinal.sadeStrategyMeta.questionId);

  // Hibrit mod başarısız olduğunda yerel içerik + SADE sorusu
  const fallbackFinal = applySadeStrategyToDialogueNode(localBase, strategyResult, {
    sourceMode: "local_fallback",
    turnId: "live_t1",
    stage: 1,
    revisionId: snap.revisionId
  });
  assert.equal(fallbackFinal.question, expectedQuestion);
  assert.equal(fallbackFinal.sadeStrategyMeta.sourceMode, "local_fallback");
  assert.equal(fallbackFinal.sadeStrategyMeta.traceVerified, true);
});

test("3. Strateji geçmişi tekilleştirme ve Geri Al (restore) eski revizyondan soru sızdırmaz", async () => {
  const { session } = await buildConfirmedSessionFromText("Adalet eşitliktir.", { turnId: "t1" });
  const snapBefore = session.snapshot();

  const sel1 = session.selectStrategy({ dialogueTurnId: "t1" });
  const st = createDialogueStrategyState();
  st.recordAskedQuestion({
    turnId: "t1",
    questionId: sel1.selected.questionId,
    strategyType: sel1.selected.strategyType,
    questionText: sel1.selected.questionText,
    targetIds: sel1.selected.targetPropositionIds
  });
  assert.equal(st.getState().previouslyAskedQuestions.length, 1);

  // Yeni önerme ekleyip geri yükle
  const raw2 = await LocalSemanticProvider.extract("Eşitlik özgürlükten önemlidir.", { turnId: "t2" });
  const val2 = validateAndGroundSemanticOutput(raw2, "Eşitlik özgürlükten önemlidir.");
  for (const d of val2.drafts) session.accept(d, "Eşitlik özgürlükten önemlidir.");
  assert.ok(session.list().length > snapBefore.propositions.length);

  session.restore(snapBefore);
  assert.equal(session.list().length, snapBefore.propositions.length);
  assert.equal(session.snapshot().revisionId, snapBefore.revisionId);
});

test("4. Dereceli Türkçe özgürlük ifadesi ön işaretli keskin AST'ye indirgenmez; önce yalın netleştirme sorusu üretir", async () => {
  const sentence = "İnsan düşüncelerinde oldukça özgür olabilir ama tamamen özgür değildir.";
  const fuzzyCheck = analyzeTurkishGradedExpression(sentence);
  assert.equal(fuzzyCheck.isFuzzyCandidate, true);
  assert.ok(fuzzyCheck.clarificationQuestionTr && fuzzyCheck.clarificationQuestionTr.includes("kısmen özgür"));

  const { session, drafts } = await buildConfirmedSessionFromText(sentence, { turnId: "fuzzy_t1" });
  assert.ok(drafts.length >= 1);

  for (const d of drafts) {
    assert.equal(Boolean(d.formalAstCandidate), false, `Dereceli ifade keskin AST üretmemeli: ${d.sourceQuote || d.quote}`);
    assert.equal(d.fuzzyCandidate?.isFuzzyCandidate, true);
    assert.ok(d.fuzzyCandidate?.clarificationQuestionTr);
  }

  // Sayısal modelleme atlandığında oturumda 0 bulanık gözlem olur
  assert.equal(session.fuzzy.snapshot().observations.length, 0);
});

test("5. Aynı mesajda dereceli ifade + ayrı biçimselleştirilebilir cümle birlikte geldiğinde biçimselleştirilebilir cümle AST adayını korur", async () => {
  const mixed = "İnsan düşüncelerinde oldukça özgür olabilir ama tamamen özgür değildir. Tüm insanlar ölümlüdür.";
  const raw = await LocalSemanticProvider.extract(mixed, { turnId: "mixed_t1" });
  const validated = validateAndGroundSemanticOutput(raw, mixed);

  const fuzzyDrafts = validated.drafts.filter((d) => d.fuzzyCandidate?.isFuzzyCandidate);
  const formalDrafts = validated.drafts.filter((d) => Boolean(d.formalAstCandidate));

  assert.ok(fuzzyDrafts.length >= 1, "Dereceli cümle bulanık aday olarak işaretlenmeli");
  assert.ok(formalDrafts.length >= 1, "Ayrı biçimselleştirilebilir cümle AST adayını korumalı");
  for (const fd of fuzzyDrafts) {
    assert.equal(Boolean(fd.formalAstCandidate), false);
  }
});

test("6. Kullanıcı bağlam ve sayısal dereceyi açıkça onayladığında user_confirmed olarak kaydedilir, sonraki SADE sorusunu besler ve Geri Al ile geri yüklenir", () => {
  const session = createSession();
  const snapInitial = session.snapshot();

  const concept = createFuzzyConcept({ id: "ozgurluk", label: "Özgürlük" });
  session.fuzzy.addConcept(concept);
  session.fuzzy.addObservation(
    createFuzzyObservation({
      conceptId: "ozgurluk",
      context: { contextId: "ekonomik", label: "Ekonomik koşullar" },
      membershipDegree: 0.35,
      status: "observed",
      userConfirmed: true,
      provenance: "user_confirmed",
      sourceText: "Ekonomik koşullarda özgürlük kısmen (0.35) düzeyindedir."
    })
  );

  const fuzzySnap = session.fuzzy.snapshot();
  assert.equal(fuzzySnap.observations.length, 1);
  assert.equal(fuzzySnap.observations[0].provenance, "user_confirmed");
  assert.equal(fuzzySnap.observations[0].membershipDegree.value, 0.35);

  const nextStrategy = session.selectStrategy({ dialogueTurnId: "fuzzy_t2" });
  assert.equal(nextStrategy.selected.strategyType, "threshold_clarification");
  assert.ok(
    nextStrategy.selected.questionText.includes("Ekonomik koşullar") ||
    nextStrategy.selected.questionText.includes("Özgürlük") ||
    nextStrategy.selected.questionText.includes("ozgurluk")
  );

  // Geri al
  session.restore(snapInitial);
  assert.equal(session.fuzzy.snapshot().observations.length, 0);
});

test("7. Kavram Laboratuvarı: Özgürlük ve Adalet senaryoları, 0.85 & 0.30→0.60 neden-sonuç/3-operatör/duyarlılık/karar önizlemesi ve 5 MF tipi doğrulaması", () => {
  assert.ok(CONCEPT_LAB_GLOSSARY.length >= 21);

  const ce = computeDynamicCauseEffect(
    { valueA: 0.85, valueB: 0.30, operatorFamily: "min_max", labelA: "Düşünsel Özgürlük", labelB: "Ekonomik Özgürlük" },
    { valueA: 0.85, valueB: 0.60, operatorFamily: "min_max", labelA: "Düşünsel Özgürlük", labelB: "Ekonomik Özgürlük" }
  );
  assert.equal(ce.previousResult, 0.3);
  assert.equal(ce.currentResult, 0.6);
  assert.equal(ce.numericalDifference, 0.3);
  assert.equal(ce.limitingCriterion, "Ekonomik Özgürlük");

  const opComp = compareOperatorFamilies(0.85, 0.60, "Düşünsel Özgürlük", "Ekonomik Özgürlük");
  assert.equal(opComp.comparisons.length, 3);
  assert.equal(opComp.comparisons[0].result, 0.6);
  assert.equal(opComp.comparisons[1].result, 0.51);
  assert.equal(opComp.comparisons[2].result, 0.45);

  const prevDecision = computeDecisionImpactPreview({
    conceptId: "özgürlük",
    valueA: 0.85,
    valueB: 0.30,
    labelA: "Düşünsel Özgürlük",
    labelB: "Ekonomik Özgürlük"
  });
  const currDecision = computeDecisionImpactPreview({
    conceptId: "özgürlük",
    valueA: 0.85,
    valueB: 0.60,
    prevValueA: 0.85,
    prevValueB: 0.30,
    labelA: "Düşünsel Özgürlük",
    labelB: "Ekonomik Özgürlük"
  });
  assert.notEqual(prevDecision.rationaleTr, currDecision.rationaleTr);
  assert.equal(currDecision.difference, 0.25);

  const templates = getConceptLabTemplates();
  const justice = templates["adalet"];
  assert.ok(justice, "Adalet senaryosu şablonu bulunmalı");
  const sensJustice = runSensitivityAnalysis(0.40, 0.80, "min_max", "B", "Eşitlik", "Hakkaniyet");
  assert.ok(sensJustice.variations.length >= 2);

  const mfSpecs = [
    { membershipFunctionType: "triangular", parameters: { a: 0.1, b: 0.5, c: 0.9 }, domain: { min: 0, max: 1 } },
    { membershipFunctionType: "trapezoidal", parameters: { a: 0.1, b: 0.3, c: 0.7, d: 0.9 }, domain: { min: 0, max: 1 } },
    { membershipFunctionType: "gaussian", parameters: { mean: 0.5, sigma: 0.15 }, domain: { min: 0, max: 1 } },
    { membershipFunctionType: "singleton", parameters: { c: 0.5 }, domain: { min: 0, max: 1 } },
    { membershipFunctionType: "piecewise_linear", parameters: { points: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }] }, domain: { min: 0, max: 1 } }
  ];
  assert.equal(MEMBERSHIP_FUNCTION_TYPES.length, 5);
  for (const spec of mfSpecs) {
    const res = evaluateMembership(spec, 0.5);
    assert.equal(res.status, "defined", `${spec.membershipFunctionType} geçerli olmalı`);
    assert.equal(res.value, 1, `${spec.membershipFunctionType} orta noktada 1.0 döndürmeli`);
  }
});

test("8. functions/api/socratest.js sadeStrategy yönergesini ve index.html canlı strateji / laboratuvar kancalarını içerir", () => {
  const apiSrc = fs.readFileSync(path.join(REPO_ROOT, "functions/api/socratest.js"), "utf8");
  assert.ok(apiSrc.includes("sadeStrategy"), "Worker API sadeStrategy parametresini kabul etmeli");
  assert.ok(apiSrc.includes("KRİTİK SADE STRATEJİ KURALI"), "Worker promptu SADE sorusunu koruma kuralını içermeli");

  const htmlSrc = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const dialogueViewSrc = fs.readFileSync(path.join(REPO_ROOT, "src/ui/dialogue-view.js"), "utf8");
  assert.ok(htmlSrc.includes("resolveLiveStrategyForNextTurn"), "index.html canlı strateji çözümleyiciyi içermeli");
  assert.ok(htmlSrc.includes("finalizeNextDialogueNode"), "index.html nihai düğüm uygulayıcıyı içermeli");
  assert.ok((htmlSrc + "\n" + dialogueViewSrc).includes("data-fuzzy-draft-card"), "diyalog sunumu bulanık taslak kartını içermeli");
  const conceptLabViewSrc = fs.readFileSync(path.join(REPO_ROOT, "src/ui/concept-lab-view.js"), "utf8");
  assert.ok((htmlSrc + "\n" + conceptLabViewSrc).includes("data-lab-snapshot-compare"), "anlık karşılaştırma kartını içermeli");
  assert.ok((htmlSrc + "\n" + conceptLabViewSrc).includes("data-lab-mamdani-card"), "ayrılmış Mamdani kartını içermeli");
  assert.ok((htmlSrc + "\n" + conceptLabViewSrc).includes("data-lab-import-preview"), "açık aktarım önizlemesini içermeli");
  const bootstrapSrc = fs.readFileSync(path.join(REPO_ROOT, "src/adapters/browser-bootstrap.js"), "utf8");
  assert.ok((htmlSrc + "\n" + bootstrapSrc).includes("__socratestTestApi"), "uygulama gerçek tarayıcı doğrulama kancasını içermeli");
});
