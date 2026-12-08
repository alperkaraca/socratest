import test from "node:test";
import assert from "node:assert/strict";
import { buildAnswerGroundedFollowUp, readExplicitReason } from "../src/strategy/answer-grounded-followup.js";
import { buildDialogueReasoningProfile, getRecurringReasonPair } from "../src/strategy/dialogue-reasoning-profile.js";
import { createFollowUpFeedback, followUpFeedbackPath } from "../src/strategy/follow-up-feedback.js";

const written = (stage, rawText) => ({ stage, rawText, isCustom: true });

test("Türkçe nedensellikte doğru yöndeki gerekçeyi kendi ifadesiyle alıntılar", () => {
  for (const [text, quote, type] of [
    ["Zarar riski  arttığı için bekliyorum.", "Zarar riski  arttığı", "consequence"],
    ["Zarar riski ARTTIĞI İÇİN bekliyorum.", "Zarar riski ARTTIĞI", "consequence"],
    ["İnsanlara zarar verdikleri için uzak durdum.", "İnsanlara zarar verdikleri", "consequence"],
    ["Ölçüm bunu destekliyor. Bu yüzden bekliyorum.", "Ölçüm bunu destekliyor", "evidence"],
    ["Dürüstlük temel bir hak, dolayısıyla gerçeği söylerim.", "Dürüstlük temel bir hak", "principle"],
    ["Hata riski nedeniyle beklerim.", "Hata riski", "consequence"],
    ["Gözlem eksikliği sebebiyle karar vermedim.", "Gözlem eksikliği", "evidence"],
    ["Savunma temel bir hak olduğu için itiraz ettim.", "Savunma temel bir hak olduğu", "principle"]
  ]) {
    assert.deepEqual(readExplicitReason(text), { quote, types: [type] });
  }
  assert.deepEqual(readExplicitReason("Katılıyorum çünkü savunma temel bir hak."), {
    quote: "savunma temel bir hak", types: ["principle"]
  });
});

test("nedensellikte eksik, alıntılanan veya birden fazla işaretli cümleler dayanak olmaz", () => {
  for (const text of [
    "Çocuklar için bunu yaparım.",
    "Bu yüzden beklerim.",
    "Zarar riski nedeniyle",
    "“Zarar riski arttığı için beklerim” dedi.",
    "Sartre’a göre dürüstlük önemli olduğu için karar veririz.",
    "Zarar riski var mı? Bu yüzden bekliyorum.",
    "Beklerim çünkü risk var, çünkü güven değişebilir."
  ]) assert.equal(readExplicitReason(text), null, text);

  assert.equal(buildAnswerGroundedFollowUp("Beklerim çünkü risk var, çünkü güven değişebilir.").kind, "clarification");
});

test("çok-türlü dayanak görünür, tek bir gerekçe türüne zorlanmaz", () => {
  const mixed = written(2, "Beklerim, çünkü dürüstlük ve güven zarar görür.");
  const prior = written(1, "Risk büyüdüğü için beklerim.");
  const next = buildAnswerGroundedFollowUp(mixed.rawText);
  assert.match(next.question, /farklı dayanaklar/);
  assert.equal(next.quote, "dürüstlük ve güven zarar görür");
  assert.deepEqual(buildDialogueReasoningProfile([prior, mixed])[1], {
    label: "Birden çok gerekçe türü",
    mixed: true,
    evidence: [{ stage: 2, quote: next.quote }]
  });
  assert.equal(getRecurringReasonPair([prior, mixed]), null);
  assert.equal(getRecurringReasonPair([prior, mixed, written(3, "Güven kaybı nedeniyle kararsızım.")]).type, "consequence");
});

test("geri bildirim seçilen yolu ayrı sayar ve sadece toplamları kaydeder", () => {
  const storage = new Map();
  const adapter = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  const feedback = createFollowUpFeedback(adapter);
  assert.equal(followUpFeedbackPath({ kind: "reason" }), null);
  assert.equal(followUpFeedbackPath({ kind: "reason_pattern" }), "standard");
  assert.equal(followUpFeedbackPath({ kind: "reason_pattern", modelVersion: "v1" }), "model");
  feedback.change("model", null, "helpful");
  feedback.change("model", "helpful", "helpful");
  feedback.change("model", "helpful", "unhelpful");
  feedback.change("standard", null, "helpful");
  feedback.change("standard", "helpful", null);
  feedback.change("standard", null, "raw answer");
  const expected = {
    model: { rated: 1, helpful: 0, unhelpful: 1 },
    standard: { rated: 0, helpful: 0, unhelpful: 0 }
  };
  assert.deepEqual(feedback.summary(), expected);
  assert.deepEqual(createFollowUpFeedback(adapter).summary(), expected);
  assert.deepEqual(JSON.parse([...storage.values()][0]), {
    model: { helpful: 0, unhelpful: 1 },
    standard: { helpful: 0, unhelpful: 0 }
  });
});

test("sekme deposu çalışmadığında gönüllü puan sayımı bellekte devam eder", () => {
  const feedback = createFollowUpFeedback({
    getItem() { throw new Error("storage disabled"); },
    setItem() { throw new Error("storage disabled"); }
  });
  feedback.change("model", null, "helpful");
  assert.deepEqual(feedback.summary().model, { rated: 1, helpful: 1, unhelpful: 0 });
});
