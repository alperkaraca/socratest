import test from "node:test";
import assert from "node:assert/strict";
import { buildAnswerGroundedFollowUp } from "../src/strategy/answer-grounded-followup.js";

test("Sprint 08.1: sonuç ve ilke gerekçeleri farklı takip sorularına bağlanır", () => {
  const consequence = buildAnswerGroundedFollowUp("Duruma bakarım, çünkü gerçeği söylemek ciddi zarar doğurabilir.");
  const principle = buildAnswerGroundedFollowUp("Duruma bakarım. Gerekçem: insanların doğruyu bilme hakkı vardır.");
  assert.equal(consequence.quote, "gerçeği söylemek ciddi zarar doğurabilir");
  assert.match(consequence.question, /sonuç gerçekleşmezse/);
  assert.equal(principle.quote, "insanların doğruyu bilme hakkı vardır");
  assert.match(principle.question, /başka bir ilkeyle çatışırsa/);
  assert.notEqual(consequence.question, principle.question);
});

test("Sprint 08.1: belirsiz veya alıntılanan gerekçeler kullanıcıya atfedilmez", () => {
  for (const text of [
    "Katılıyorum.",
    "Çünkü...",
    "Katılıyorum, çünkü öyle.",
    "Öğretmen “Çünkü bu daha adil” dedi.",
    "Sartre bunu savunur, çünkü evren kayıtsızdır."
  ]) {
    const followUp = buildAnswerGroundedFollowUp(text);
    assert.equal(followUp.kind, "clarification");
    assert.equal(followUp.quote, undefined);
  }
  assert.equal(buildAnswerGroundedFollowUp("Her durum kendi koşulları içinde ele alınmalı."), null);
  assert.equal(buildAnswerGroundedFollowUp(
    "Her durum kendi koşulları içinde ele alınmalı.",
    { clarifyUnmarked: true }
  ).kind, "clarification");
});
