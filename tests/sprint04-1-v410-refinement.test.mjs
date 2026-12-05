import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeArgumentation,
  detectTurkishAttribution,
  mineArgumentsFromPropositions,
  UNRESOLVED_ATTRIBUTION_QUESTION_TR,
  analyzeFallacyRisks,
  generateHypotheticalCounterexamples
} from "../src/argumentation/index.js";
import {
  selectSocraticStrategy,
  verifyStrategyTraceReplay
} from "../src/strategy/index.js";
import { createSession } from "../src/core/session.js";
import {
  createBrowserSadeAdapter,
  runLabMamdaniModel,
  runTrueModelSensitivity,
  computeDecisionImpactPreview,
  createFuzzySet,
  createFuzzyObservation,
  createFuzzyRule
} from "../src/adapters/browser-engine.js";

test("S04.1-01. Türkçe SOV atıf güvenliği: 3. şahıs, pasif belirsiz atıf, karşı çıkış ve benimseme ayrımı", () => {
  // SOV verb-final third-party attributions
  for (const text of [
    "Bazıları ahlakın göreceli olduğunu düşünüyor.",
    "Birçok insan teknolojinin iletişimi zayıflattığını savunuyor.",
    "Kimi filozoflar bilincin maddeye indirgenemeyeceğini ileri sürüyor.",
    "Aristoteles'in görüşüne göre erdem dengedir.",
    "İnsanların bir kısmı buna inanıyor.",
    "Arkadaşım bunun yanlış olduğunu düşünüyor.",
    "Şöyle bir görüş var: adalet yalnızca yasadır."
  ]) {
    const res = analyzeArgumentation({ text });
    assert.ok(res.components.some(c => c.componentType === "attributed_belief"), `attributed_belief bekleniyordu: ${text}`);
    assert.ok(res.components.every(c => c.isUserConfirmedBelief === false), `Kullanıcı inancı olmamalı: ${text}`);
    assert.equal(res.validation.falseAttributionCount, 0);
  }

  // Passive unresolved attribution -> clarification question
  const passive = detectTurkishAttribution("Ekonomik büyümenin mutluluğu artırmadığı söyleniyor.");
  assert.equal(passive.isAttributed, true);
  assert.equal(passive.attributionCategory, "unresolved_attribution");
  assert.equal(passive.clarificationQuestionTr, UNRESOLVED_ATTRIBUTION_QUESTION_TR);

  // Third-party view + user disagreement -> 2 distinct components (attributed_belief + objection)
  const dis = analyzeArgumentation({ text: "Nietzsche böyle düşünüyor ama ben katılmıyorum." });
  const extDis = dis.components.find(c => c.componentType === "attributed_belief");
  const userObj = dis.components.find(c => c.componentType === "objection");
  assert.ok(extDis && userObj, "Aktarılan görüş ve kullanıcı itirazı ayrı düğümler olmalı");
  assert.equal(extDis.speaker, "third_party");
  assert.equal(extDis.isUserConfirmedBelief, false);
  assert.equal(userObj.speaker, "user");
  assert.equal(userObj.attributionCategory, "user_disagreement_with_view");

  // Third-party view + user endorsement -> 2 distinct components (attributed_belief + claim)
  const end = analyzeArgumentation({ text: "Birçok insan bunu savunuyor, ben de katılıyorum." });
  const extEnd = end.components.find(c => c.componentType === "attributed_belief");
  const userEnd = end.components.find(c => c.componentType === "claim");
  assert.ok(extEnd && userEnd, "Aktarılan görüş ve kullanıcı benimsemesi ayrı düğümler olmalı");
  assert.equal(extEnd.isUserConfirmedBelief, false);
  assert.equal(userEnd.attributionCategory, "user_endorsement_of_view");
});

test("S04.1-02. Semantik köken koruması: session.analyzeArguments düz metin birleştirmek yerine yapılandırılmış önermeleri korur", () => {
  const session = createSession();
  const p1 = session.accept({
    quote: "İnsan özgürdür.",
    statement: "İnsan özgürdür.",
    concept: "özgürlük",
    modality: "descriptive",
    kind: "literal",
    atom: "insan_ozgur",
    negated: false,
    speaker: "user",
    attribution: "",
    scope: "düşünsel",
    stage: 1
  }, "İnsan özgürdür.", "local");
  const p2 = session.accept({
    quote: "Stoacılar dış olayların kontrolümüzde olmadığını savunur.",
    statement: "Stoacılar dış olayların kontrolümüzde olmadığını savunur.",
    concept: "stoacılık",
    modality: "descriptive",
    kind: "unformalized",
    atom: "",
    negated: false,
    speaker: "third_party",
    attribution: "Stoacılar",
    epistemicStatus: "reported",
    scope: "tarihsel",
    stage: 2
  }, "Stoacılar dış olayların kontrolümüzde olmadığını savunur.", "local");

  const analysis = session.analyzeArguments();
  assert.equal(analysis.analysisMode, "confirmed_semantic_records");
  assert.equal(analysis.arguments.length, 2, "Farklı aşamalardaki iki önerme tek argümanda birleştirilmemeli");

  const c1 = analysis.components.find(c => c.sourcePropositionId === p1.id);
  const c2 = analysis.components.find(c => c.sourcePropositionId === p2.id);
  assert.ok(c1 && c2);
  assert.equal(c1.sourcePropositionRevision, p1.revision);
  assert.equal(c1.isUserConfirmedBelief, true);
  assert.equal(c2.sourcePropositionRevision, p2.revision);
  assert.equal(c2.componentType, "attributed_belief");
  assert.equal(c2.confirmationStatus, "attributed_external");
  assert.equal(c2.isUserConfirmedBelief, false, "Onaylı önerme olsa dahi üçüncü taraf görüşü user_confirmed_belief olmamalı");

  // Component IDs must remain deterministic across repeated runs
  const analysis2 = session.analyzeArguments();
  assert.deepEqual(analysis.components.map(c => c.componentId), analysis2.components.map(c => c.componentId));
});

test("S04.1-03. Kanıt iddiası ayrımı, Toulmin Türkçe niteleyicileri, grounds/backing ayrımı ve tarafsız warrant sorusu", () => {
  // Evidence claim is NEVER auto-verified empirical evidence
  const ev = analyzeArgumentation({ text: "Verilere göre eğitim yatırımı uzun vadede üretkenliği yükseltir." });
  const evComp = ev.components.find(c => c.componentType === "evidence");
  assert.ok(evComp);
  assert.equal(evComp.isVerifiedEmpiricalEvidence, false);
  assert.equal(evComp.evidenceStatus, "evidence_claim");

  // Multi-role value statement carries secondaryRoles
  const val = analyzeArgumentation({ text: "Özgürlük insanın en önemli değeridir." });
  assert.equal(val.components[0].componentType, "value_statement");
  assert.ok(val.components[0].secondaryRoles.includes("claim"));

  // Toulmin Turkish Unicode qualifiers ("Çoğunlukla", "Çoğu durumda", "Büyük ölçüde") & grounds != backing
  const tm = analyzeArgumentation({ text: "Çoğunlukla bilimsel modeller gerçeğe yaklaşır çünkü deneyle sınanırlar." });
  assert.ok(tm.toulmin[0].qualifier, "Çoğunlukla niteleyicisi yakalanmalı");
  assert.equal(tm.toulmin[0].qualifier.phrase.toLocaleLowerCase("tr-TR"), "çoğunlukla");
  assert.equal(tm.toulmin[0].qualifier.generatesNumericDegree, false);
  assert.equal(tm.toulmin[0].grounds.length, 1);
  assert.equal(tm.toulmin[0].backing.length, 0, "Aynı gerekçe sırf 'deney' kelimesi geçti diye backing olarak kopyalanmamalı");
  assert.match(tm.toulmin[0].warrant.verificationQuestionTr, /desteklediğini mi|zorunlu kıldığını mı/i);
});

test("S04.1-04. Safsata risk analizi pozitif vakaları yakalar ve 5 zor negatif kontrolde sıfır yanlış pozitif üretir", () => {
  const positives = [
    ["Eğer bu küçük kuralı esnetirsek sonunda toplum tamamen çöker.", "slippery_slope"],
    ["Herkes böyle düşünüyor, o halde kesinlikle doğrudur.", "appeal_to_popularity"],
    ["Çoğunluk bunu seçtiğine göre kesin doğru olmalı.", "appeal_to_popularity"],
    ["Yeni uygulama geldi, ertesi gün satışlar düştü; demek ki kesin bu yüzden oldu.", "post_hoc"],
    ["Bu yasa adildir çünkü adaletli bir yasadır.", "begging_the_question"]
  ];
  for (const [text, pattern] of positives) {
    const r = analyzeFallacyRisks({ text });
    assert.ok(r.findings.some(f => f.pattern === pattern && f.status === "potential_argumentative_risk" && f.isProvenLogicalError === false), `Beklenen desen: ${pattern}`);
  }

  const hardNegatives = [
    "İklim bilimciler iklim verilerine ve hakemli çalışmalara dayanarak görüş bildiriyor.",
    "Geniş bir örneklem üzerinde yapılan ankete göre katılımcıların %70'i bu uygulamayı destekliyor.",
    "Kontrol grubu ile yapılan deneysel çalışma, biyolojik mekanizma aracılığıyla etkiyi gösterdi.",
    "Şehir içi trafik ağı, ortak ilke bakımından su şebekesine benzer bir yapı taşır.",
    "Birinci aşamada denetim zayıflarsa ikinci aşamada risk artabilir; bu olası bir risk olarak değerlendirilmelidir."
  ];
  for (const text of hardNegatives) {
    const r = analyzeFallacyRisks({ text });
    assert.equal(r.status, "no_detected_issue", `Zor negatif vaka yanlış safsata üretmemeli: ${text}`);
  }
});

test("S04.1-05. Varsayımsal karşı-örnek kapsamı, ilgili hedefi ve sınanan varsayımı korur", () => {
  const c14 = generateHypotheticalCounterexamples("Herkes aynı koşullarda aynı kararı verir.");
  assert.ok(c14.length > 0);
  assert.equal(c14[0].isHypothetical, true);
  assert.equal(c14[0].isVerifiedEmpiricalFact, false);
  assert.equal(c14[0].provenance, "hypothetical");
  assert.ok(c14[0].testedAssumptionTr && c14[0].testedAssumptionTr.length > 10);

  const c15 = generateHypotheticalCounterexamples("Bilgi kesinlikle yalnızca duyularla elde edilir.");
  assert.ok(c15.length > 0);
  assert.equal(c15[0].isHypothetical, true);
  assert.ok(c15[0].testedAssumptionTr.includes("duyu"));
});

test("S04.1-06. StrategyTrace Replay 11 mutasyon saldırı vektörünün tamamını yakalar", () => {
  const input = {
    argumentation: {
      components: [
        { componentId: "c1", componentType: "definition", text: "Adalet eşitliktir", confirmationStatus: "user_confirmed" },
        { componentId: "c2", componentType: "value_statement", text: "Eşitlik özgürlükten önemlidir", confirmationStatus: "user_confirmed" }
      ]
    },
    activeTopic: "adalet",
    dialogueTurnId: "mut_turn_1",
    reasoningSnapshotRevision: 3
  };
  const res = selectSocraticStrategy(input);
  assert.equal(res.traceVerified, true);

  const replay = (snap) => selectSocraticStrategy(snap);
  assert.equal(verifyStrategyTraceReplay(res.trace, replay).verified, true);

  // 1. Changed selectedQuestionId
  const t1 = structuredClone(res.trace);
  t1.selectedQuestionId = "tampered_q";
  assert.equal(verifyStrategyTraceReplay(t1, replay).verified, false);

  // 2. Changed selectedStrategy
  const t2 = structuredClone(res.trace);
  t2.selectedStrategy = "premise_clarification";
  assert.equal(verifyStrategyTraceReplay(t2, replay).verified, false);

  // 3. Changed ranking weight
  const t3 = structuredClone(res.trace);
  t3.rankingWeights.relevance = 0.99;
  assert.equal(verifyStrategyTraceReplay(t3, replay).verified, false);

  // 4. Changed ranking score
  const t4 = structuredClone(res.trace);
  t4.rankingScores[res.trace.selectedQuestionId] = 0.9999;
  assert.equal(verifyStrategyTraceReplay(t4, replay).verified, false);

  // 5. Changed grounding reference
  const t5 = structuredClone(res.trace);
  t5.groundingReferences = [{ type: "tampered", id: "fake" }];
  assert.equal(verifyStrategyTraceReplay(t5, replay).verified, false);

  // 6. Removed candidate
  const t6 = structuredClone(res.trace);
  t6.candidateQuestions.pop();
  assert.equal(verifyStrategyTraceReplay(t6, replay).verified, false);

  // 7. Invalid proof dependency
  const t7 = structuredClone(res.trace);
  t7.candidateQuestions[0].proofVerified = false;
  assert.equal(verifyStrategyTraceReplay(t7, replay).verified, false);

  // 8. Stale proposition revision
  const t8 = structuredClone(res.trace);
  t8.reasoningSnapshotRevision = 999;
  assert.equal(verifyStrategyTraceReplay(t8, replay).verified, false);

  // 9. Mismatched delivered question text under deterministic delivery
  const t9 = structuredClone(res.trace);
  t9.deliveryStatus = "delivered_deterministic";
  t9.deliveredQuestionText = "Tamamen başka bir uydurma soru?";
  assert.equal(verifyStrategyTraceReplay(t9, replay).verified, false);

  // 10. Changed selectedQuestionText
  const t10 = structuredClone(res.trace);
  t10.selectedQuestionText = "Değiştirilmiş soru?";
  assert.equal(verifyStrategyTraceReplay(t10, replay).verified, false);

  // 11. Altered dialogue history in replaySnapshot so replay diverges
  const t11 = structuredClone(res.trace);
  t11.replaySnapshot.dialogueState = {
    previouslyAskedQuestions: [
      { strategyType: res.trace.selectedStrategy, questionText: res.trace.selectedQuestionText },
      { strategyType: res.trace.selectedStrategy, questionText: res.trace.selectedQuestionText }
    ],
    previousStrategies: [res.trace.selectedStrategy, res.trace.selectedStrategy]
  };
  assert.equal(verifyStrategyTraceReplay(t11, replay).verified, false);
});

test("S04.1-07. Doğal dil bulanık aday nitel onay/reddi, önerme revizyon geçersizleştirme ve oturum clear()", () => {
  const session = createSession();
  const prop = session.accept({
    quote: "İnsan kısmen özgürdür.",
    statement: "İnsan kısmen özgürdür.",
    concept: "özgürlük",
    modality: "descriptive",
    kind: "unformalized",
    atom: "",
    negated: false,
    scope: "genel",
    fuzzyCandidate: { isFuzzyCandidate: true, conceptId: "özgürlük", conceptLabel: "Özgürlük", matchedModifiers: ["kısmen"] }
  }, "İnsan kısmen özgürdür.", "local");

  const cands = session.fuzzy.listCandidates();
  assert.equal(cands.length, 1);
  assert.equal(cands[0].assignedNumericValue, null);

  // Qualitative confirmation does NOT create numeric observation
  session.fuzzy.confirmFuzzyCandidate(cands[0].candidateId, { qualitativeDegree: "degrees_exist" });
  assert.equal(session.fuzzy.getState().observations.length, 0);

  // Rejecting candidate never leaves active observation
  const c2 = session.fuzzy.registerNaturalLanguageFuzzyCandidate({ conceptId: "adalet", conceptLabel: "Adalet" }, { propositionId: prop.id });
  assert.equal(session.fuzzy.rejectFuzzyCandidate(c2.candidateId, "binary_view"), true);
  assert.equal(session.fuzzy.listCandidates().find(x => x.candidateId === c2.candidateId).status, "rejected");

  // Revising proposition invalidates dependent fuzzy candidates & strategyState
  session.strategyState.recordAskedQuestion({ questionId: "q1", strategyType: "premise_clarification", questionText: "Soru?" });
  session.revise(prop.id, { scope: "ekonomik" });
  assert.equal(session.fuzzy.listCandidates().find(x => x.candidateId === cands[0].candidateId).status, "needs_reconfirmation");

  // session.clear() resets BOTH fuzzyWorkspace AND strategyState
  session.clear();
  assert.equal(session.fuzzy.getState().candidates.length, 0);
  assert.equal(session.strategyState.getState().previouslyAskedQuestions.length, 0);
});

test("S04.1-08. Kavram Laboratuvarı atomik tam model aktarımı, geri alma (rollback), gerçek 5 katmanlı Mamdani duyarlılığı ve 5 aşamalı karar etkisi", () => {
  const adapter = createBrowserSadeAdapter({ localOnly: true });
  const fw = adapter.session.fuzzy;

  const customSet = createFuzzySet({
    setId: "ozgurluk_yuksek_lab",
    conceptId: "özgürlük",
    label: "yüksek",
    domainMin: 0,
    domainMax: 10,
    membershipFunctionType: "gaussian",
    membershipFunctionParameters: { mean: 7.5, sigma: 1.5 },
    userConfirmed: true,
    provenance: "user_confirmed"
  });

  // 1. Atomic rollback on invalid rule inside full_model import (leaves 0 sets/observations behind)
  const failed = fw.importModelFromLab({
    concept: { conceptId: "özgürlük", label: "Özgürlük" },
    operatorFamily: "product",
    sets: [customSet],
    rules: [{ ruleId: "bad_rule", antecedents: [] }] // invalid empty antecedents
  }, { explicitUserConfirmation: true, importScope: "full_model" });
  assert.equal(failed.imported, false);
  assert.equal(failed.rolledBack, true);
  assert.equal(fw.getState().sets.length, 0, "Atomik geri alma yarım kalmış küme bırakmamalı");
  assert.equal(fw.getState().operatorFamily, "min_max", "Operatör ailesi de geri alınmalı");

  // 2. Successful full_model import + rollbackLastImport
  const ok = fw.importModelFromLab({
    concept: { conceptId: "özgürlük", label: "Özgürlük" },
    operatorFamily: "product",
    defuzzificationMethod: "centroid",
    sets: [customSet],
    observations: [createFuzzyObservation({ observationId: "lab_obs_1", conceptId: "özgürlük", membershipDegree: 0.7, userConfirmed: true, provenance: "user_confirmed" })]
  }, { explicitUserConfirmation: true, importScope: "full_model" });
  assert.equal(ok.imported, true);
  assert.equal(ok.operatorFamilyChanged, true);
  assert.equal(fw.getState().operatorFamily, "product");
  assert.equal(fw.getState().sets.length, 1);

  const rb = fw.rollbackLastImport();
  assert.equal(rb.rolledBack, true);
  assert.equal(fw.getState().sets.length, 0);
  assert.equal(fw.getState().operatorFamily, "min_max");

  // 3. True 5-layer Mamdani model separates Raw Observation (8/10 -> 0.8) from Fuzzified Membership (evaluateMembership)
  const mamdani = runLabMamdaniModel({ conceptId: "özgürlük", rawA: 6, rawB: 2, operatorFamily: "min_max" });
  assert.equal(mamdani.layers.A_rawObservations["Özerklik"].raw, 6);
  assert.equal(mamdani.layers.A_rawObservations["Özerklik"].normalized, 0.6);
  assert.equal(mamdani.layers.B_fuzzifiedMemberships["Özerklik"].yuksek, 0.5, "μ_yüksek(6) = 0.50 (ham normalize 0.60'tan farklı!)");
  assert.equal(mamdani.layers.D_aggregatedOutput.hasOutput, true);
  assert.ok(typeof mamdani.layers.E_defuzzifiedResult.value === "number");

  // 4. True one-at-a-time Mamdani sensitivity
  const sens = runTrueModelSensitivity({ conceptId: "özgürlük", rawA: 6, rawB: 2, delta: 1.0 });
  assert.equal(sens.method, "one_at_a_time_true_mamdani");
  assert.equal(sens.variations.length, 2);
  assert.ok(sens.variations[0].deltaMembershipHigh > 0);

  // 5. 5-stage Decision Impact Preview (unchanged strategy explains why explicitly)
  const previewSame = computeDecisionImpactPreview({ conceptId: "özgürlük", valueA: 0.85, valueB: 0.30, prevValueA: 0.85, prevValueB: 0.35 });
  assert.equal(previewSame.impactChain.parameterChanged, true);
  assert.equal(previewSame.impactChain.selectedQuestionChanged, false);
  assert.match(previewSame.impactChain.summaryTr, /Matematiksel sonuç değişti ancak mevcut sorgulama hedefi hala öncelikli/);

  // 6. Browser adapter separates simple graph and advancedGraph
  const analysis = adapter.analyze();
  assert.ok(analysis.graph && analysis.advancedGraph && analysis.advancedGraph.multiLogic && analysis.advancedGraph.argumentation);
});
