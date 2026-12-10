import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  detectLongRangeTension,
  evaluateAdaptiveDeepening
} from "../src/strategy/dialectical-tension.js";
import { buildSocraticMoveBrief } from "../src/strategy/socratic-move-brief.js";
import {
  SADE_BRAIN_MODEL,
  VALID_BRAIN_MOVE_TYPES,
  validateSadeBrainSignal
} from "../src/strategy/sade-brain-model.js";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

test("S16-1: detectLongRangeTension 1. turdaki mutlak ilke ile sonraki turdaki istisna gerilimini yakalar", () => {
  const transcript = [
    {
      stage: 1,
      isCustom: true,
      rawText: "Matematiksel mantık her zaman en adil sonuca ulaşır ve asla esnetilmemelidir.",
      chosenLabel: "“Matematiksel mantık her zaman en adil sonuca ulaşır ve asla esnetilmemelidir.”",
      effects: { ethics: 12 }, inferredAxioms: []
    },
    {
      stage: 2,
      isCustom: true,
      rawText: "Kurallar tarafsız olduğunda insanlar güven duyar.",
      chosenLabel: "“Kurallar tarafsız olduğunda insanlar güven duyar.”",
      effects: { society: 8 }, inferredAxioms: []
    }
  ];

  const tension = detectLongRangeTension({
    transcript,
    currentAnswer: "Ama somut koşullarda bir insan zarar görecekse bu kuralı istisna olarak esnetmek gerekir."
  });

  assert.ok(tension, "Uzun menzilli gerilim tespit edilmeli");
  assert.equal(tension.kind, "principle_exception");
  assert.equal(tension.severity, "high");
  assert.equal(tension.earlierStage, 1);
  assert.equal(tension.currentStage, 3);
  assert.match(tension.confrontationPromptTr, /1\. turda/u);
  assert.match(tension.summaryTr, /1\. turda/u);
});

test("S16-2: detectLongRangeTension eksen tersine dönmesi (axis_reversal) ve gerekçe kaymasını (basis_shift) ayrıştırır", () => {
  const axisTranscript = [
    {
      stage: 1,
      rawText: "Ödev ve kural önceliklidir.",
      chosenLabel: "Ödev ve kural önceliklidir.",
      effects: { ethics: 14 }
    },
    {
      stage: 2,
      rawText: "Toplumsal güven önemlidir.",
      chosenLabel: "Toplumsal güven önemlidir.",
      effects: { society: 6 }
    }
  ];
  const reversal = detectLongRangeTension({
    transcript: axisTranscript,
    currentAnswer: "Fayda üreten çözüm daha doğru gelir.",
    currentEffects: { ethics: -12 }
  });
  assert.ok(reversal);
  assert.equal(reversal.kind, "axis_reversal");
  assert.equal(reversal.severity, "high");
  assert.equal(reversal.axisOrBasis, "Ahlak Temeli");

  const basisTranscript = [
    {
      stage: 1,
      rawText: "Çünkü evrensel bir hak ve görev bunu gerektirir.",
      chosenLabel: "Çünkü evrensel bir hak ve görev bunu gerektirir."
    },
    {
      stage: 2,
      rawText: "Bunu gündelik hayatta da görürüz.",
      chosenLabel: "Bunu gündelik hayatta da görürüz."
    }
  ];
  const shift = detectLongRangeTension({
    transcript: basisTranscript,
    currentAnswer: "Çünkü bunun sonunda daha fazla fayda ve iyi sonuç ortaya çıkar."
  });
  assert.ok(shift);
  assert.equal(shift.kind, "basis_shift");
  assert.equal(shift.earlierStage, 1);
  assert.equal(shift.currentStage, 3);
});

test("S16-3: buildSocraticMoveBrief uzun menzilli gerilimde boundary_confrontation hamlesine yükselir", () => {
  const brief = buildSocraticMoveBrief({
    answerText: "Ancak insan hayatı tehlikedeyse kuralı esnetirim.",
    transcript: [
      {
        stage: 1,
        isCustom: true,
        rawText: "Doğru ilke her koşulda istisnasız uygulanmalıdır.",
        chosenLabel: "“Doğru ilke her koşulda istisnasız uygulanmalıdır.”"
      },
      {
        stage: 2,
        isCustom: true,
        rawText: "Aksi halde keyfilik başlar.",
        chosenLabel: "“Aksi halde keyfilik başlar.”"
      }
    ],
    domain: "Ahlak Felsefesi"
  });

  assert.ok(brief);
  assert.equal(brief.moveType, "boundary_confrontation");
  assert.ok(brief.longRangeTension);
  assert.equal(brief.longRangeTension.earlierStage, 1);
  assert.match(brief.logicalTension, /UZUN MENZİLLİ GERİLİM/u);
  assert.match(brief.fallbackQuestion, /1\. turda/u);
});

test("S16-4: SADE beyin modeli ve sinyal doğrulayıcısı boundary_confrontation hamlesini kabul eder", () => {
  assert.ok(VALID_BRAIN_MOVE_TYPES.includes("boundary_confrontation"));
  assert.equal(typeof SADE_BRAIN_MODEL.moveWeights.boundary_confrontation, "number");

  const valid = validateSadeBrainSignal({
    signalId: "123e4567-e89b-42d3-a456-426614174000",
    moveType: "boundary_confrontation",
    toneRegister: "philosophical",
    sourceMode: "gemini",
    guidedPreference: "deep",
    feedback: "helpful"
  });
  assert.ok(valid);
  assert.equal(valid.moveType, "boundary_confrontation");
});

test("S16-5: evaluateAdaptiveDeepening yüksek gerilimde +1 tur önerir ve ikinci kez önermez", () => {
  const transcript = [
    {
      stage: 1,
      rawText: "Özgürlük her zaman ve her koşulda dokunulmaz olmalıdır."
    },
    {
      stage: 2,
      rawText: "İnsanlar kendi kararını vermelidir."
    },
    {
      stage: 3,
      rawText: "Ama başkasına zarar veren durumlarda istisna olarak sınır konmalıdır."
    }
  ];

  const first = evaluateAdaptiveDeepening({ transcript, adaptiveDeepeningUsed: false });
  assert.equal(first.shouldOffer, true);
  assert.equal(first.reason, "principle_exception");
  assert.match(first.buttonLabelTr, /1 Tur Daha Derinleş/u);

  const second = evaluateAdaptiveDeepening({ transcript, adaptiveDeepeningUsed: true });
  assert.equal(second.shouldOffer, false);
  assert.equal(second.reason, "already_used");
});

test("S16-6: Sonuç ekranında Adaptif Derinleşme kartı açılır, full_local modda ağ çağrısı yapmadan +1 tur ekler", async () => {
  let fetchCalls = 0;
  const loaded = await loadSocratestBrowserEngine(ROOT, {
    fetch: async () => {
      fetchCalls += 1;
      return { ok: false, status: 500, json: async () => ({}) };
    }
  });
  const eng = loaded.exports;

  // Capture rendered drawer HTML via mock element map
  const drawerEl = { innerHTML: "", classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const origGetEl = loaded.document.getElementById;
  loaded.document.getElementById = (id) => (id === "reasoningContent" ? drawerEl : origGetEl(id));

  eng.setPrivacyMode("full_local");
  const baseMax = eng.getMaxStages();

  eng.state.transcript = [
    {
      stage: 1,
      stageLabel: "I. Açılış",
      isCustom: true,
      rawText: "Adalet her zaman katı kurallarla istisnasız uygulanmalıdır.",
      question: "Adalet nasıl sağlanır?",
      chosenLabel: "“Adalet her zaman katı kurallarla istisnasız uygulanmalıdır.”",
      effects: { ethics: 12 }, inferredAxioms: []
    },
    {
      stage: 2,
      stageLabel: "II. Sınama",
      isCustom: true,
      rawText: "Kurallar güven oluşturur.",
      question: "Neden kurallar?",
      chosenLabel: "“Kurallar güven oluşturur.”",
      effects: { society: 8 }, inferredAxioms: []
    },
    {
      stage: 3,
      stageLabel: "III. İstisna",
      isCustom: true,
      rawText: "Ama somut durumda bir insan zarar görecekse bu kuralı esnetmek gerekir.",
      question: "İstisna olur mu?",
      chosenLabel: "“Ama somut durumda bir insan zarar görecekse bu kuralı esnetmek gerekir.”",
      effects: { ethics: -10 }, inferredAxioms: []
    }
  ];

  eng.finishDialogue();
  assert.equal(eng.state.view, "result");
  assert.equal(eng.state.adaptiveDeepeningOffer?.shouldOffer, true);

  const resultHtml = eng.renderResult();
  assert.match(resultHtml, /id="adaptiveDeepeningCard"/);
  assert.match(resultHtml, /id="adaptiveDeepeningBtn"/);

  eng.renderReasoningDrawer();
  assert.match(drawerEl.innerHTML, /id="longRangeTensionCard"/);

  const triggered = await eng.triggerAdaptiveDeepening();
  assert.equal(triggered, true);
  assert.equal(eng.state.view, "dialogue");
  assert.equal(eng.state.adaptiveDeepeningUsed, true);
  assert.equal(eng.getMaxStages(), baseMax + 1);
  assert.equal(eng.state.currentNode?.adaptiveFollowUp?.moveType, "boundary_confrontation");
  assert.equal(fetchCalls, 0, "full_local modda tek bir ağ çağrısı bile yapılmamalı");

  // Completing again must NOT re-offer adaptive deepening
  eng.finishDialogue();
  assert.equal(eng.state.adaptiveDeepeningOffer?.shouldOffer, false);
});

test("S16-7: src/strategy/dialectical-tension.js tarayıcı depolaması (S05-14) referansı içermez", () => {
  const code = fs.readFileSync(path.join(ROOT, "src/strategy/dialectical-tension.js"), "utf8");
  assert.equal(/localStorage|sessionStorage|window\.|document\./u.test(code), false);
});
