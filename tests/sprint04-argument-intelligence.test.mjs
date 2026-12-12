import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createSession } from "../src/core/session.js";
import { createBrowserSadeAdapter } from "../src/adapters/browser-engine.js";
import { buildLocalSemanticDraft } from "../src/semantic/local-semantic-provider.js";
import { AST } from "../src/reasoning/ast.js";
import {
  FUZZY_PROVENANCE_TYPES,
  FUZZY_REPLAY_CAVEAT_TR,
  createFuzzyConcept,
  createFuzzySet,
  createFuzzyRule,
  createFuzzyObservation,
  runFuzzyInference,
  verifyFuzzyTraceReplay,
  createFuzzyWorkspace,
  compareOperatorFamilies,
  computeDynamicCauseEffect,
  runSensitivityAnalysis,
  computeDecisionImpactPreview,
  CONCEPT_LAB_GLOSSARY,
  getConceptLabTemplates
} from "../src/reasoning/fuzzy/index.js";
import {
  ARGUMENT_COMPONENT_TYPES,
  ARGUMENT_RELATION_TYPES,
  PLAIN_COMPONENT_LABELS_TR,
  analyzeArgumentation,
  mineArgumentsFromText,
  buildToulminAnalysis,
  classifyArgumentRelation,
  computeGroundedExtension,
  detectArgumentationSchemes,
  analyzeFallacyRisks,
  findPropositionalCountermodels,
  generateHypotheticalCounterexamples,
  projectArgumentationToGraph
} from "../src/argumentation/index.js";
import {
  DIALECTICAL_STRATEGIES,
  PRIORITY_WEIGHTS,
  RANKING_SCORE_DISCLAIMER_TR,
  createQuestionCandidate,
  checkQuestionHardConstraints,
  createDialogueStrategyState,
  selectSocraticStrategy,
  verifyStrategyTraceReplay
} from "../src/strategy/index.js";

// =============================================================================
// PHASE A — FUZZY INTEGRATION INTEGRITY (S04-01 .. S04-06)
// =============================================================================

test("S04-01: Doğal dilden gelen dereceli ifade otomatik sayısal değer atamaz ve onay bekler", () => {
  const session = createSession();
  const sourceText = "İnsan kısmen özgürdür.";
  const draft = buildLocalSemanticDraft(sourceText);
  session.accept({
    ...draft,
    fuzzyCandidate: {
      isFuzzyCandidate: true,
      conceptId: "özgürlük",
      expression: "kısmen özgür",
      hedge: "kısmen"
    }
  }, sourceText);
  const pending = session.fuzzy.listCandidates();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].status, "pending_confirmation");
  assert.equal(pending[0].assignedNumericValue ?? null, null);
});

test("S04-02: Kullanıcı sayısal bulanık modellemeyi reddedebilir; sistem zorlamaz", () => {
  const fw = createFuzzyWorkspace();
  const c = fw.registerNaturalLanguageFuzzyCandidate({ conceptId: "adalet", expression: "büyük ölçüde adil" });
  const declined = fw.declineFuzzyCandidate(c.candidateId, "Sayısal ölçek kullanmak istemiyorum");
  assert.equal(declined, true);
  assert.equal(fw.listCandidates()[0].status, "declined");
  assert.equal(fw.getState().observations.length, 0);
});

test("S04-03: Örnek / varsayımsal bulanık veri (illustrative_example / hypothetical_model) onaylı kullanıcı inancı sayılmaz", () => {
  assert.ok(FUZZY_PROVENANCE_TYPES.includes("illustrative_example"));
  assert.ok(FUZZY_PROVENANCE_TYPES.includes("hypothetical_model"));
  assert.ok(FUZZY_PROVENANCE_TYPES.includes("user_confirmed"));

  const tpl = getConceptLabTemplates()["özgürlük"];
  const sets = tpl.exampleSets.map(s => createFuzzySet({ ...s, provenance: "illustrative_example", userConfirmed: false }));
  const rules = tpl.exampleRules.map(r => createFuzzyRule({ ...r, provenance: "illustrative_example", userConfirmed: false }));
  const obs = [
    createFuzzyObservation({ observationId: "o1", conceptId: "özerklik", observationValue: 8, provenance: "illustrative_example", userConfirmed: false }),
    createFuzzyObservation({ observationId: "o2", conceptId: "baskı", observationValue: 2, provenance: "illustrative_example", userConfirmed: false })
  ];
  const blocked = runFuzzyInference({ concepts: [tpl.concept], sets, rules, observations: obs, requireUserConfirmation: true });
  assert.ok(blocked.status === "no_activated_rule" || blocked.status === "unconfirmed_input");
  assert.equal(blocked.outputValue, null);
});

test("S04-04: Kavram Laboratuvarından aktif oturuma aktarım açık kullanıcı onayı olmadan engellenir", () => {
  const fw = createFuzzyWorkspace();
  const concept = createFuzzyConcept({ conceptId: "özgürlük", label: "Özgürlük" });
  const obs = createFuzzyObservation({ observationId: "lab_1", conceptId: "özgürlük", membershipDegree: 0.75, provenance: "hypothetical_model", userConfirmed: false });

  const blocked = fw.importModelFromLab({ concept, observations: [obs] }, { explicitUserConfirmation: false });
  assert.equal(blocked.imported, false);
  assert.equal(blocked.reason, "explicit_user_confirmation_required");

  const imported = fw.importModelFromLab({ concept, observations: [obs] }, { explicitUserConfirmation: true });
  assert.equal(imported.imported, true);
  assert.equal(fw.getState().observations.length, 1);
  assert.equal(fw.getState().observations[0].provenance, "user_confirmed");
});

test("S04-05: Genişletilmiş verifyFuzzyTraceReplay 15 iz alanını doğrular ve kurcalamayı yakalar", () => {
  const tpl = getConceptLabTemplates()["özgürlük"];
  const sets = tpl.exampleSets.map(s => createFuzzySet({ ...s, provenance: "user_confirmed", userConfirmed: true }));
  const rules = tpl.exampleRules.map(r => createFuzzyRule({ ...r, provenance: "user_confirmed", userConfirmed: true }));
  const obs = [
    createFuzzyObservation({ observationId: "o1", conceptId: "özerklik", observationValue: 8, provenance: "user_confirmed", userConfirmed: true }),
    createFuzzyObservation({ observationId: "o2", conceptId: "baskı", observationValue: 2, provenance: "user_confirmed", userConfirmed: true })
  ];
  const res = runFuzzyInference({ concepts: [tpl.concept], sets, rules, observations: obs, requireUserConfirmation: true });
  assert.equal(res.traceVerified, true);
  assert.ok(FUZZY_REPLAY_CAVEAT_TR.length > 20);
  assert.ok(res.trace.userConfirmationProvenance || res.trace.inputObservations);

  const tampered = structuredClone(res.trace);
  tampered.outputValue = 0.01;
  const check = verifyFuzzyTraceReplay(tampered, { concepts: [tpl.concept], sets, rules, observations: obs, requireUserConfirmation: true });
  assert.equal(check.verified, false);
});

test("S04-06: Oturum snapshot/restore bulanık adayları ve strateji durumunu kayıpsız geri yükler", () => {
  const session = createSession();
  session.fuzzy.registerNaturalLanguageFuzzyCandidate({ conceptId: "cesaret", expression: "oldukça cesur" });
  session.strategyState.setActiveTopic("cesaret");
  const snap = session.snapshot();

  session.fuzzy.clear();
  session.strategyState.clear();
  assert.equal(session.fuzzy.listCandidates().length, 0);

  session.restore(snap);
  assert.equal(session.fuzzy.listCandidates().length, 1);
  assert.equal(session.strategyState.getState().activeTopic, "cesaret");
});

// =============================================================================
// PHASE B — EXISTING DEVELOPER MODE & GUIDED CONCEPT LAB (S04-07 .. S04-14)
// =============================================================================

test("S04-07: index.html içinde Kavram Laboratuvarı normal kullanıcıda gizli (data-dev-only) ve Geliştirici Modu korunmuş", () => {
  const html = fs.readFileSync(path.resolve("index.html"), "utf8")
    + "\n" + fs.readFileSync(path.resolve("src/ui/concept-lab-components.js"), "utf8")
    + "\n" + fs.readFileSync(path.resolve("src/ui/concept-lab-view.js"), "utf8");
  assert.match(html, /id="openConceptLabBtn"[^>]*hidden[^>]*data-dev-only="true"/);
  assert.match(html, /alperkaraca\?dev=1/);
  assert.match(html, /alperkaraca\?dev=0/);
  assert.match(html, /socratest_dev_mode/);
  const drawerSrc = fs.readFileSync(path.resolve("src/ui/reasoning-drawer.js"), "utf8");
  assert.match(html + "\n" + drawerSrc, /id="exitDevModeBtn"/);
  assert.match(html + "\n" + drawerSrc, /id="devOpenConceptLabBtn"/);
});

test("S04-08: index.html Rehberli Kavram Laboratuvarı tüm §6.1–§6.10 bölümlerini barındırır", () => {
  const html = fs.readFileSync(path.resolve("index.html"), "utf8")
    + "\n" + fs.readFileSync(path.resolve("src/ui/concept-lab-components.js"), "utf8")
    + "\n" + fs.readFileSync(path.resolve("src/ui/concept-lab-view.js"), "utf8");
  assert.match(html, /data-lab-intro-panel="true"/);
  assert.match(html, /Kavram Laboratuvarı Nedir\?/);
  assert.match(html, /Neyi Modeller\?/);
  assert.match(html, /Ne Değildir\?/);
  assert.match(html, /Nasıl Kullanılır\?/);
  assert.match(html, /data-lab-walkthrough="true"/);
  assert.match(html, /data-lab-tooltip=/);
  assert.match(html, /data-lab-cause-effect="true"/);
  assert.match(html, /data-lab-mf-editor="true"/);
  assert.match(html, /data-lab-operator-compare="true"/);
  assert.match(html, /data-lab-sensitivity="true"/);
  assert.match(html, /data-lab-decision-preview="true"/);
  assert.match(html, /data-lab-glossary="true"/);
  assert.match(html, /data-lab-explicit-import="true"/);
  assert.match(html, /id="labUndoBtn"/);
  assert.match(html, /id="labResetBtn"/);
});

test("S04-09: Dinamik Neden-Sonuç açıklaması sınırlayıcı ölçüt değişimini deterministik açıklar", () => {
  const ce = computeDynamicCauseEffect(
    { valueA: 0.85, valueB: 0.30, labelA: "Özerklik", labelB: "Baskısızlık", operatorFamily: "min_max" },
    { valueA: 0.25, valueB: 0.80, labelA: "Özerklik", labelB: "Baskısızlık", operatorFamily: "min_max" }
  );
  assert.equal(ce.limitingCriterion, "Özerklik");
  assert.ok(ce.mathematicalExplanationTr.includes("Özerklik"));
  assert.ok(ce.philosophicalInterpretationTr.length > 15);
});

test("S04-10: 3 Operatör Ailesi karşılaştırması (Min-Max, Product, Łukasiewicz) doğru matematiksel sonuç üretir", () => {
  const cmp = compareOperatorFamilies(0.8, 0.5, "Özerklik", "Baskısızlık");
  assert.equal(cmp.comparisons.length, 3);
  const byId = Object.fromEntries(cmp.comparisons.map(c => [c.familyId, c.result]));
  assert.equal(byId.min_max, 0.5);
  assert.equal(byId.product, 0.4);
  assert.equal(byId.lukasiewicz, 0.3);
});

test("S04-11: Tek parametreli yerel duyarlılık analizi doğru sınırlayıcı ölçüt ve uyarı üretir", () => {
  const sens = runSensitivityAnalysis({ valueA: 0.85, valueB: 0.35, labelA: "Özerklik", labelB: "Baskısızlık", operatorFamily: "min_max", delta: 0.1 });
  assert.equal(sens.limitingCriterion, "Baskısızlık");
  assert.equal(sens.variations[0].deltaResult, 0);
  assert.equal(sens.variations[1].deltaResult, 0.1);
  assert.ok(sens.caveatTr.includes("gerçek dünyadaki nedenselliği kanıtlamaz"));
});

test("S04-12: Sokratik Karar Etkisi Önizlemesi gerçek strateji motorunu izole sandboxta çalıştırır", () => {
  const preview = computeDecisionImpactPreview({ conceptId: "özgürlük", valueA: 0.85, valueB: 0.25, operatorFamily: "min_max" });
  assert.equal(preview.isSandboxSimulation, true);
  assert.equal(preview.affectsActiveDialogue, false);
  assert.equal(preview.affectsGlobalPolicy, false);
  assert.equal(preview.traceVerified, true);
  assert.ok(preview.selectedStrategy);
  assert.ok(preview.candidateQuestionTr.length > 10);
});

test("S04-13: Teknik Sözlük en az 21 felsefi ve matematiksel terim içerir", () => {
  assert.ok(CONCEPT_LAB_GLOSSARY.length >= 21);
  assert.ok(CONCEPT_LAB_GLOSSARY.every(g => g.term && g.descTr && g.exampleTr));
});

test("S04-14: Browser adapter Sprint 04 analizini aktif oturumla bütünleşik döndürür", () => {
  const adapter = createBrowserSadeAdapter();
  const analysis = adapter.analyze();
  assert.ok(analysis.graph);
  assert.ok("argumentation" in analysis);
  assert.ok("strategy" in analysis);
});

// =============================================================================
// PHASES C–D — ARGUMENT INTELLIGENCE (S04-15 .. S04-28)
// =============================================================================

test("S04-15: 13 Argüman bileşen türü ve sade Türkçe kullanıcı etiketleri tanımlıdır", () => {
  assert.equal(ARGUMENT_COMPONENT_TYPES.length, 13);
  for (const t of ARGUMENT_COMPONENT_TYPES) {
    assert.ok(PLAIN_COMPONENT_LABELS_TR[t], `Missing TR label for ${t}`);
  }
});

test("S04-16: Argüman madenciliği örtük öncülü kesinlikle unconfirmed_assumption_candidate olarak işaretler", () => {
  const mined = mineArgumentsFromText("İnsan özgür olmalıdır çünkü kendi kararlarından sorumludur.");
  const assumptions = mined.components.filter(c => c.componentType === "assumption");
  assert.ok(assumptions.length >= 1);
  for (const a of assumptions) {
    assert.equal(a.confirmationStatus, "unconfirmed_assumption_candidate");
  }
});

test("S04-17: Aktarılan görüş (attributed_belief) kullanıcı inancı sayılmaz", () => {
  const mined = mineArgumentsFromText("Kant'a göre ödev her zaman sonuçtan önce gelir.");
  assert.ok(mined.components.some(c => c.componentType === "attributed_belief" && c.confirmationStatus === "attributed_external"));
});

test("S04-18: Toulmin analizi eksik warrant'ı mantık hatası saymaz, doğrulama adayı üretir", () => {
  const res = analyzeArgumentation({ text: "İnsan özgür olmalıdır çünkü kendi kararlarından sorumludur." });
  assert.ok(res.toulmin.length >= 1);
  const t = res.toulmin[0];
  assert.ok(t.claim);
  assert.ok(t.grounds.length >= 1);
  assert.equal(t.isFormalProofValidity, false);
  assert.equal(t.warrant.confirmationStatus, "unconfirmed_assumption_candidate");
});

test("S04-19: Toulmin rebuttal klasik çelişki olarak etiketlenmez", () => {
  const res = analyzeArgumentation({ text: "Yalan söylemek yanlıştır ama bir insanın hayatını kurtarmak için gerekli olabilir." });
  const t = res.toulmin[0];
  assert.ok(t.rebuttal.length >= 1);
  assert.equal(t.isClassicalContradiction, false);
});

test("S04-20: 12 Argüman ilişki türü tanımlıdır ve bağlam farkı çelişkiden ayrılır", () => {
  assert.equal(ARGUMENT_RELATION_TYPES.length, 12);
  const rel = classifyArgumentRelation(
    { componentId: "c1", componentType: "claim", text: "Özgürüz", context: "düşünsel" },
    { componentId: "c2", componentType: "claim", text: "Özgür değiliz", context: "ekonomik" }
  );
  assert.equal(rel.relationType, "context_difference");
});

test("S04-21: Dung Grounded Semantics destek ilişkilerini saldırıya karıştırmaz ve onaysız saldırıları dışlar", () => {
  const g1 = computeGroundedExtension(
    ["A", "B"],
    [{ relationId: "r1", fromId: "A", toId: "B", relationType: "supports", confirmationStatus: "user_confirmed" }],
    { requireConfirmed: true }
  );
  assert.deepEqual(g1.groundedExtension, ["A", "B"]);
  assert.deepEqual(g1.outNodes, []);

  const g2 = computeGroundedExtension(
    ["A", "B"],
    [{ relationId: "r2", fromId: "A", toId: "B", relationType: "attacks", confirmationStatus: "unconfirmed_candidate" }],
    { requireConfirmed: true }
  );
  assert.deepEqual(g2.groundedExtension, ["A", "B"]);
  assert.equal(g2.excludedUnconfirmedAttacks.length, 1);
});

test("S04-22: Dung Grounded Semantics 3-düğüm savunma ve 2-döngü UNDECIDED durumlarını doğru hesaplar", () => {
  const chain = computeGroundedExtension(
    ["A", "B", "C"],
    [
      { relationId: "r1", fromId: "A", toId: "B", relationType: "attacks", confirmationStatus: "user_confirmed" },
      { relationId: "r2", fromId: "B", toId: "C", relationType: "attacks", confirmationStatus: "user_confirmed" }
    ],
    { requireConfirmed: true }
  );
  assert.deepEqual(chain.groundedExtension, ["A", "C"]);
  assert.deepEqual(chain.outNodes, ["B"]);

  const cycle = computeGroundedExtension(
    ["A", "B"],
    [
      { relationId: "r1", fromId: "A", toId: "B", relationType: "attacks", confirmationStatus: "user_confirmed" },
      { relationId: "r2", fromId: "B", toId: "A", relationType: "attacks", confirmationStatus: "user_confirmed" }
    ],
    { requireConfirmed: true }
  );
  assert.deepEqual(cycle.undecidedNodes, ["A", "B"]);
});

test("S04-23: Argümantasyon şemaları otomatik safsata işaretlemez ve suçlayıcı olmayan kritik sorular üretir", () => {
  const schemes = detectArgumentationSchemes("Uzmanlar bu aşının güvenli olduğunu belirtiyor.");
  assert.ok(schemes.some(s => s.schemeId === "authority"));
  for (const s of schemes) {
    assert.equal(s.isFallacy, false);
    assert.ok(s.criticalQuestions.length >= 2);
  }
});

test("S04-24: Biçimsel safsata verified_formal_error, informel risk ise potential_argumentative_risk döner", () => {
  const formal = analyzeFallacyRisks({ text: "P->Q, Q, dolayısıyla P", formalAttempt: { pattern: "affirming_the_consequent" } });
  assert.equal(formal.findings[0].status, "verified_formal_error");

  const informal = analyzeFallacyRisks({ text: "Ya bizdensin ya düşmansın, başka seçenek yok." });
  assert.equal(informal.findings[0].status, "potential_argumentative_risk");
});

test("S04-25: Geçerli alan uzmanı atfı ve geçerli analoji yanlış pozitif (safsata) üretmez", () => {
  const expert = analyzeFallacyRisks({ text: "Tıp uzmanları sağlık alanında klinik çalışma ve hakemli araştırma verilerine dayanarak bu tedaviyi öneriyor." });
  assert.equal(expert.findings.some(f => f.status === "potential_argumentative_risk" || f.status === "verified_formal_error"), false);

  const analogy = analyzeFallacyRisks({ text: "Ortak ilke bakımından karşılaştırılabilir ve benzer bir yapı taşıyan iki sistem incelenebilir." });
  assert.equal(analogy.findings.some(f => f.status === "potential_argumentative_risk" || f.status === "verified_formal_error"), false);
});

test("S04-26: Sınırlı önermeler mantığı karşı-model araması geçersiz çıkarıma karşı-model bulur, geçerli çıkarıma bulmaz", () => {
  const P = { type: "Proposition", name: "p" };
  const Q = { type: "Proposition", name: "q" };
  const P_IMP_Q = { type: "Implication", left: P, right: Q };
  const invalid = findPropositionalCountermodels([P_IMP_Q, Q], P);
  assert.ok(invalid.countermodels.length >= 1);
  assert.equal(invalid.countermodels[0].valuation.p, false);
  assert.equal(invalid.countermodels[0].valuation.q, true);

  const valid = findPropositionalCountermodels([P_IMP_Q, P], Q);
  assert.equal(valid.countermodels.length, 0);
});

test("S04-27: Varsayımsal karşı-örnekler kesinlikle isHypothetical:true ve provenance:hypothetical taşır", () => {
  const hyps = generateHypotheticalCounterexamples("Yalan söylemek her zaman yanlıştır.");
  assert.ok(hyps.length >= 1);
  for (const h of hyps) {
    assert.equal(h.isHypothetical, true);
    assert.equal(h.provenance, "hypothetical");
  }
});

test("S04-28: Argüman grafiği projeksiyonu sade Türkçe etiketlerle düğüm ve kenar üretir", () => {
  const analysis = analyzeArgumentation({ text: "İnsan özgür olmalıdır çünkü kendi kararlarından sorumludur." });
  const proj = projectArgumentationToGraph({ components: analysis.components, relations: analysis.relations, grounded: analysis.grounded });
  assert.ok(proj.nodes.length >= 2);
  assert.ok(proj.nodes.every(n => typeof n.plainLabelTr === "string" && n.plainLabelTr.length > 0));
});

// =============================================================================
// PHASES E–F — DIALECTICAL STRATEGY ENGINE (S04-29 .. S04-40)
// =============================================================================

test("S04-29: 17 Diyalektik strateji ve açık ağırlık politikası ile puanlama uyarısı tanımlıdır", () => {
  assert.equal(DIALECTICAL_STRATEGIES.length, 17);
  assert.ok(typeof PRIORITY_WEIGHTS.heuristicClarificationUtility === "number");
  assert.ok(RANKING_SCORE_DISCLAIMER_TR.includes("zekâ") || RANKING_SCORE_DISCLAIMER_TR.includes("olasılık"));
});

test("S04-30: Sert kısıtlar dayanağı olmayan (ungrounded) soru adayını sıralama öncesi engeller", () => {
  const cand = createQuestionCandidate({
    strategyType: "concept_clarification",
    questionText: "Bu kavramı nasıl tanımlarsın?",
    groundingRefs: []
  });
  const check = checkQuestionHardConstraints(cand);
  assert.equal(check.allowed, false);
  assert.ok(check.reasons.includes("ungrounded_question"));
});

test("S04-31: Sert kısıtlar yanlış atıf (false attribution) içeren soruyu engeller", () => {
  const cand = createQuestionCandidate({
    strategyType: "consistency_examination",
    questionText: "Bu görüşü savunduğuna göre nasıl açıklarsın?",
    groundingRefs: [{ type: "claim", id: "c1" }],
    attributesExternalToUser: true
  });
  const check = checkQuestionHardConstraints(cand);
  assert.equal(check.allowed, false);
  assert.ok(check.reasons.includes("false_attribution_risk"));
});

test("S04-32: Sert kısıtlar geçersiz kanıta dayanan soruyu engeller", () => {
  const cand = createQuestionCandidate({
    strategyType: "consequence_examination",
    questionText: "Bu kanıtın sonucu hakkında ne düşünüyorsun?",
    groundingRefs: [{ type: "proof", id: "pr1" }],
    isBasedOnInvalidProof: true
  });
  const check = checkQuestionHardConstraints(cand);
  assert.equal(check.allowed, false);
  assert.ok(check.reasons.includes("invalid_proof_dependency"));
});

test("S04-33: Sert kısıtlar suçlayıcı veya yönlendirici soruyu engeller", () => {
  const cand = createQuestionCandidate({
    strategyType: "alternative_hypothesis_exploration",
    questionText: "Safsata yaptın ve yanlış düşünüyorsun, kabul etmiyor musun?",
    groundingRefs: [{ type: "finding", id: "f1" }]
  });
  const check = checkQuestionHardConstraints(cand);
  assert.equal(check.allowed, false);
  assert.ok(check.reasons.includes("accusatory_or_leading_phrasing"));
});

test("S04-34: Sert kısıtlar kullanıcının reddettiği yoruma dayanan soruyu engeller", () => {
  const cand = createQuestionCandidate({
    strategyType: "implicit_assumption_verification",
    questionText: "Bu varsayımı benimsiyor musun?",
    targetFindingIds: ["assump_rejected_1"],
    groundingRefs: [{ type: "assumption", id: "assump_rejected_1" }]
  });
  const check = checkQuestionHardConstraints(cand, { rejectedInterpretations: ["assump_rejected_1"] });
  assert.equal(check.allowed, false);
  assert.ok(check.reasons.includes("relies_on_user_rejected_interpretation"));
});

test("S04-35: Tekrar kontrolü aynı stratejinin art arda tekrarını cezalandırıp alternatif seçer", () => {
  const ds = createDialogueStrategyState();
  ds.recordAskedQuestion({ questionId: "q1", strategyType: "fuzzy_boundary_exploration", questionText: "Önceki soru 1?", targetFindingIds: ["f1"] });
  ds.recordAskedQuestion({ questionId: "q2", strategyType: "fuzzy_boundary_exploration", questionText: "Önceki soru 2?", targetFindingIds: ["f2"] });

  const res = selectSocraticStrategy({
    fuzzy: { conflicts: [{ conflictType: "graded_tension", conceptId: "özgürlük", degrees: [0.85, 0.2], difference: 0.65 }] },
    argumentation: { components: [{ componentId: "a1", componentType: "assumption", text: "Örtük ilke", confirmationStatus: "unconfirmed_assumption_candidate" }] },
    dialogueState: ds,
    activeTopic: "özgürlük"
  });
  assert.ok(res.selected);
  assert.notEqual(res.selected.strategyType, "fuzzy_boundary_exploration");
});

test("S04-36: Kullanıcı diyaloğu sonlandırmak istediğinde strateji motoru özerkliğe saygı gösterir", () => {
  const ds = createDialogueStrategyState();
  ds.setPreference("userWantsToEndDialogue", true);
  const res = selectSocraticStrategy({
    reasoning: { contradictions: [{ id: "c1", left: "P", right: "not P" }] },
    dialogueState: ds,
    activeTopic: "özgürlük"
  });
  assert.equal(res.selected.questionId, "q_respect_close");
  assert.equal(res.traceVerified, true);
});

test("S04-37: Strateji seçimi tamamen deterministiktir (aynı girdi -> özdeş strateji ve puan)", () => {
  const input = {
    reasoning: { contradictions: [{ id: "c1", left: "P1", right: "P2" }] },
    activeTopic: "adalet",
    dialogueTurnId: "det_turn_1"
  };
  const r1 = selectSocraticStrategy(input);
  const r2 = selectSocraticStrategy(input);
  assert.equal(r1.selected.strategyType, r2.selected.strategyType);
  assert.equal(r1.selected.rankingScore, r2.selected.rankingScore);
  assert.equal(r1.selected.questionText, r2.selected.questionText);
});

test("S04-38: StrategyTrace tüm zorunlu 16 iz alanını içerir ve kurcalamayı reddeder", () => {
  const res = selectSocraticStrategy({
    fuzzy: { conflicts: [{ conflictType: "graded_tension", conceptId: "özgürlük", degrees: [0.9, 0.2], difference: 0.7 }] },
    activeTopic: "özgürlük",
    dialogueTurnId: "trace_test_1"
  });
  assert.equal(res.traceVerified, true);
  const t = res.trace;
  for (const field of [
    "traceId", "strategyVersion", "dialogueTurnId", "reasoningSnapshotRevision",
    "activeFindings", "candidateQuestions", "rejectedCandidates", "rejectionReasons",
    "featureValues", "rankingWeights", "rankingScores", "selectedQuestionId",
    "selectedStrategy", "selectionRationale", "groundingReferences", "resourceStatus"
  ]) {
    assert.ok(field in t, `Missing trace field: ${field}`);
  }

  const tampered = structuredClone(t);
  tampered.selectedStrategy = "nonexistent_strategy";
  const replay = verifyStrategyTraceReplay(tampered, (snap) => selectSocraticStrategy(snap));
  assert.equal(replay.verified, false);
});

test("S04-39: DialogueStrategyState revizyon geçersizleştirme (invalidateOnRevision) eski çözülmüş işaretlerini temizler", () => {
  const ds = createDialogueStrategyState();
  ds.markFindingResolved("f_old");
  assert.deepEqual(ds.getState().resolvedFindings, ["f_old"]);
  ds.invalidateOnRevision();
  assert.deepEqual(ds.getState().resolvedFindings, []);
});

test("S04-40: Uçtan uca oturum akışı (önerme -> argüman analizi -> strateji seçimi -> iz doğrulama)", () => {
  const session = createSession();
  const sourceText = "İnsan özgür olmalıdır çünkü kendi kararlarından sorumludur.";
  const draft = buildLocalSemanticDraft(sourceText);
  session.accept(draft, sourceText);
  const arg = session.analyzeArguments();
  assert.ok(arg.components.length >= 2);
  const strat = session.selectStrategy({ activeTopic: "özgürlük" });
  assert.ok(strat.selected);
  assert.equal(strat.traceVerified, true);
});
