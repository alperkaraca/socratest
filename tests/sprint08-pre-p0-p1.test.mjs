import { pickNonRepeatingQuestion, runKnowledgeReasoningTurn, selectKnowledgeEnhancedSadeStrategy } from "../src/knowledge/knowledge-reasoning.js";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import {
  applySadeStrategyToDialogueNode,
  buildAlignedOptionsForStrategyQuestion,
  buildAlignedStageTagForStrategy
} from "../src/strategy/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const INDEX_HTML = [
  fs.readFileSync(path.join(ROOT, "index.html"), "utf8"),
  fs.readFileSync(path.join(ROOT, "src/ui/welcome-view.js"), "utf8"),
  fs.readFileSync(path.join(ROOT, "src/ui/dialogue-view.js"), "utf8")
].join("\n");
const S06_UI_JS = fs.readFileSync(path.join(ROOT, "src/adapters/sprint06-ui-controller.js"), "utf8");

test("P0-1.1: applySadeStrategyToDialogueNode atomik olarak soru, şık, etiket ve yardımcı bağlamı birlikte günceller (yerel, hibrit, yedek)", () => {
  const strategyResult = {
    status: "selected",
    selected: {
      questionId: "q_sade_p01",
      strategyType: "counterexample_request",
      strategyLabelTr: "Karşı-örnek sorgusu",
      questionText: "Bu ilkenin geçerli olmadığı somut bir istisna düşünülebilir mi?",
      targetPropositionIds: ["p1"],
      rationale: "İstisna sınaması."
    },
    traceVerified: true,
    trace: { traceId: "tr_p01", dialogueTurnId: "t3", reasoningSnapshotRevision: 2 }
  };

  const mismatchedStage3Base = {
    tag: "AŞAMA 3 · DÜŞÜNCE DENEYİ",
    reflection: "İki farklı alanda aynı kesinliği arıyor olabilir misin?",
    question: "Matematikteki bir doğruluk ile ahlaki bir yargı aynı türden midir?",
    context: "Eski düşünce deneyi bağlamı",
    options: [
      "İkisi de aynı ölçüde nesnel ve evrenseldir.",
      "Matematik kesin, ahlak ise görecelidir.",
      "Ahlaki yargılar da nesnel olabilir ama farklı bir kanıt gerektirir."
    ]
  };

  for (const sourceMode of ["local", "gemini", "local_fallback"]) {
    const out = applySadeStrategyToDialogueNode(mismatchedStage3Base, strategyResult, {
      sourceMode,
      turnId: "t3",
      stage: 3,
      revisionId: 2
    });
    assert.equal(out.question, strategyResult.selected.questionText);
    assert.ok(Array.isArray(out.options) && out.options.length >= 3, `${sourceMode}: uyumlu şıklar üretilmeli`);
    assert.equal(
      out.options.some(o => /Matematik|İkisi de aynı ölçüde/.test(o)),
      false,
      `${sourceMode}: eski matematik-ahlak şıkları yeni sorunun altında görünmemeli`
    );
    assert.notEqual(out.context, "Eski düşünce deneyi bağlamı", `${sourceMode}: eski yardımcı bağlam taşınmamalı`);
    assert.ok(out.tag.includes("SORU III"));
  }

  // Motto (stage 5) şıkları da başka soru altına sızmamalı
  const mottoBase = {
    tag: "AŞAMA 5 · FELSEFİ SENTEZ",
    reflection: "Yolculuğun sonu.",
    question: "Hangi yaşam mottosu seni anlatıyor?",
    options: [
      "“Kendini bil ve ölçüyü koru.”",
      "“Özgürlük sorumluluğu göze almaktır.”",
      "“Gerçek, sorgulamayı sürdürenindir.”",
      "“Anlam, yaşadığın bağlardan doğar.”"
    ]
  };
  const outStage5 = applySadeStrategyToDialogueNode(mottoBase, strategyResult, {
    sourceMode: "local",
    turnId: "t5",
    stage: 5,
    revisionId: 3
  });
  assert.equal(
    outStage5.options.some(o => /Kendini bil|Özgürlük sorumluluğu/.test(o)),
    false,
    "Strateji sorusu geldiğinde eski motto şıkları taşınmamalı"
  );

  const alignedTag = buildAlignedStageTagForStrategy(3, strategyResult.selected);
  assert.ok(alignedTag.includes("SORU III"));
});

test("P0-1.2: Açık uçlu örnek sorularında hazır görüşler gösterilmez", () => {
  assert.deepEqual(buildAlignedOptionsForStrategyQuestion("Bu görüşü destekleyen bir örnek verebilir misin?", {
    strategyType: "evidence_request",
    stage: 2
  }), []);
  assert.deepEqual(buildAlignedOptionsForStrategyQuestion(
    "“Aristoteles doğru sözlülüğü bir erdem olarak değerlendirir.” görüşünü kendi ölçütünle sınadığında, bu ilkeyi geçersiz kılabilecek en güçlü karşı örnek ne olurdu?",
    { strategyType: "knowledge_scope_and_exception_test", stage: 2 }
  ), []);
});

test("P0-1.3: Dürüstlük sorusundaki 'insanı' sözcüğü anı ve kimlik şıklarını seçmez", () => {
  const ethicalOptions = buildAlignedOptionsForStrategyQuestion(
    "Masum bir insanı açık bir tehlikeden korumak için gerçeği gizlemek, evrensel bir dürüstlük ilkesini ihlal ettiği için yine de yanlış sayılır mı?"
  );
  assert.deepEqual(ethicalOptions.map(option => option.id), ["strat_eth_a", "strat_eth_b", "strat_eth_c"]);
  const identityOptions = buildAlignedOptionsForStrategyQuestion("Anıların değişirse aynı kişi olabilir misin?");
  assert.deepEqual(identityOptions.map(option => option.id), ["strat_id_a", "strat_id_b", "strat_id_c"]);
});

test("P0-2.1: Canlı bulgu serbest yanıtı dayanaksız 'radical_freedom' / 'mutlak fail' atfı ve sahte çelişki üretmez", () => {
  const { exports: eng } = loadSocratestBrowserEngine(ROOT);
  const text = "Kararlarımı ben veriyorsam ve sonuçlarına katlanıyorsam, dünle bağım zayıflasa bile sorumluluk bende kalır.";
  const res = eng.analyzeLocalCustomAnswer(text);
  assert.equal(
    res.axioms.includes("radical_freedom"),
    false,
    "Sorumluluk vurgusu radikal özgürlük / mutlak fail aksiyomu olarak uydurulmamalı"
  );
  assert.equal(
    res.axioms.includes("outcome_justifies_means"),
    false,
    "'sonuçlarına katlanıyorsam' ifadesi faydacılık aksiyomu olarak uydurulmamalı"
  );
  assert.equal(
    res.axioms.includes("skeptical_humility"),
    false,
    "Açık bir sorumluluk cümlesinden dayanaksız şüpheci tevazu aksiyomu uydurulmamalı"
  );

  // Dayanaklı alıntısı olmayan sentetik aksiyomlardan sahte çelişki üretilmemeli
  eng.state.axioms = ["universal_moral_law", "outcome_justifies_means"];
  eng.state.axiomSources = {};
  eng.detectTensions();
  assert.equal(eng.state.tensionsDetected.length, 0, "Doğrulanmış kullanıcı yanıtı olmadan otomatik kesin çelişki üretilmemeli");
});

test("P0-2.2: Konu etiketi 'rastgele' iken aktif diyalog temasından (Hafıza ve Kimlik) çözülür ve varsayılan 'Erdem & Çıkar' sızmaz", () => {
  const { exports: eng } = loadSocratestBrowserEngine(ROOT);
  eng.setPrivacyMode("full_local");
  eng.startDialogueFlow("rastgele", "quick");

  const st = eng.state;
  st.currentDilemma = {
    id: "hafiza_kimlik",
    domain: "Hafıza ve Kimlik",
    title: "Hafıza ve Kimlik",
    stage1: {
      tag: "AŞAMA 1 · HAFIZA VE KİMLİK",
      reflection: "Başlıyoruz.",
      question: "Eski anılarının yarısı silinse hâlâ aynı kişi misin?",
      options: [
        "Evet, kararlarımı ve değerlerimi sürdürdüğüm sürece aynı kişiyim.",
        "Hayır, anılarım olmadan kimliğim eksilir.",
        "Kısmen aynı, kısmen yeni bir kişi olurum."
      ]
    }
  };
  st.activeDomainLabel = "Hafıza ve Kimlik";
  st.resolvedTopicLabel = "Hafıza ve Kimlik";
  st.currentNode = st.currentDilemma.stage1;

  eng.handleSelectOption(0);
  eng.finishDialogue();

  assert.equal(st.savedArchive[0].domain, "Hafıza ve Kimlik");
  assert.notEqual(st.savedArchive[0].domain, "Erdem & Çıkar");
});

test("P1-1 & P1-2: Normal kullanıcı bağlamında s06Memory.bindEvents, mobil menü, aşama sayıları, sade serbest yanıt ve mod kapsamı statik sözleşmeleri", () => {
  // P1-1: initApp çağrısı içinde s06Memory.bindEvents() olmalı (Phase 4C: browser-bootstrap.js)
  const BOOTSTRAP_JS = fs.readFileSync(path.join(ROOT, "src/adapters/browser-bootstrap.js"), "utf8");
  assert.match(INDEX_HTML + "\n" + BOOTSTRAP_JS, /function initApp\(\)[\s\S]{0,1800}s06Memory\.bindEvents\(\)/, "initApp normal kullanıcılar için s06Memory.bindEvents() çağırmalı");
  assert.ok(S06_UI_JS.includes("Arşiv") && S06_UI_JS.includes("Felsefi Hafıza"), "Hafıza ve Arşiv ayrımı açıkça anlatılmalı");
  assert.ok(S06_UI_JS.includes("Henüz tamamlanmış diyalog yok") || S06_UI_JS.includes("en az 2 tamamlanmış diyalog"), "Gelişim grafiği 0/1 diyalog durumunu açıkça anlatmalı");

  // P1-2: Mobil menü ve aşama sayıları
  assert.ok(INDEX_HTML.includes('id="mobileMenuToggleBtn"'), "Mobil menü açma düğmesi bulunmalı");
  assert.ok(INDEX_HTML.includes('id="mobileNavMenu"'), "Mobil menü kapsayıcısı bulunmalı");
  assert.ok(INDEX_HTML.includes('id="welcomePrivacyModeSelect"'), "Ana sayfada çalışma modu seçicisi bulunmalı");
  assert.ok(INDEX_HTML.includes('data-formal-details="true"'), "Serbest yanıt önizlemesinde biçimsel ayrıntılar isteğe bağlı açılır bölümde olmalı");
  assert.equal(
    INDEX_HTML.includes("· 5 Aşama</span>") && INDEX_HTML.includes("hidden sm:inline"),
    false,
    "Aşama sayıları mobilde gizlenmemeli"
  );
});

test("P0-1.4: Bilgiye dayalı adaylar ve yedekler tükenince soru tekrarlanmaz", () => {
  const statement = "Yaşamın anlamını insan kendi eylemleri ve seçimleriyle bizzat kurar.";
  const history = [];
  for (let attempt = 0; attempt < 20; attempt++) {
    const { socraticQuestionTr } = runKnowledgeReasoningTurn(statement, { previouslyAskedQuestions: history });
    if (socraticQuestionTr === null) break;
    assert.ok(!history.includes(socraticQuestionTr), "Geçmişteki bir soru yeniden seçilmemeli");
    history.push(socraticQuestionTr);
  }
  assert.ok(history.length >= 4 && history.length < 20, "Aday havuzu sonlu olmalı ve birden fazla soru üretmeli");
  const baseStrategy = { selected: { strategyType: "clarify_scope", questionText: "Burada temel ilken nedir?" } };
  const plan = selectKnowledgeEnhancedSadeStrategy({ userStatement: statement, baseStrategy, previouslyAskedQuestions: history });
  assert.equal(plan.knowledgeTurn.socraticQuestionTr, null);
  assert.equal(plan.knowledgeTurn.externalSafeQuestionTr, null);
  assert.equal(plan.knowledgeInfluencedQuestion, false);
  assert.equal(plan.reason, "knowledge_questions_exhausted");
  assert.equal(plan.effectiveStrategy, baseStrategy);
});


test("Kapsam soruları, alıntı değişse bile eski kalıbı tekrar sayar ve yeni diyalogda farklı bir soru önceler", () => {
  const ending = "görüşünü kendi ölçütünle sınadığında, bu ilkeyi geçersiz kılabilecek en güçlü karşı örnek ne olurdu?";
  const firstLegacy = `“Sartre, yaşamın anlamını insanın kurduğunu savunur.” ${ending}`;
  const secondLegacy = `“Mill, başkasına zarar vermeyi özgürlüğün sınırı sayar.” ${ending}`;
  const evidence = "İyi bir gerekçe ile gözlemin çeliştiği bir durumda hangisini yeniden incelerdin?";
  assert.equal(pickNonRepeatingQuestion([secondLegacy, evidence], [{ questionText: firstLegacy }]), evidence);
  assert.equal(pickNonRepeatingQuestion([secondLegacy], []), secondLegacy);

  const subject = "Yaşamın önceden verilmiş hazır bir anlamı olmadığını düşünüyorum.";
  const first = runKnowledgeReasoningTurn(subject);
  const restarted = runKnowledgeReasoningTurn(subject, { recentScopeQuestions: [first.socraticQuestionTr] });
  const continued = runKnowledgeReasoningTurn(subject, { previouslyAskedQuestions: [firstLegacy, first.socraticQuestionTr] });
  assert.equal(first.strategySelection.strategy.id, "scope_and_exception_test");
  assert.equal(first.socraticQuestionTr, "Bir gelenekten öğrendiğin bir amaç ne zaman gerçekten senin amacın olur?");
  assert.equal(restarted.socraticQuestionTr, "İki kişi aynı işi yapıp ona farklı anlamlar yüklüyorsa, bu farkı yaratan nedir?");
  assert.equal(continued.socraticQuestionTr, restarted.socraticQuestionTr);
  const third = runKnowledgeReasoningTurn(subject, {
    recentScopeQuestions: [first.socraticQuestionTr, restarted.socraticQuestionTr]
  });
  assert.equal(third.socraticQuestionTr, "Bir bağlılığı sonradan sorgulamak, onun hayatına kattığı anlamı nasıl değiştirir?");
  assert.equal(continued.externalSafeQuestionTr, continued.socraticQuestionTr);
  assert.equal(continued.citations[0].verified, true);

  const otherTopic = runKnowledgeReasoningTurn("Rasyonalizm ve ampirizm arasındaki akıl ile deneyim farkı önemlidir.");
  assert.equal(otherTopic.socraticQuestionTr, evidence);
});
