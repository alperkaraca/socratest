import test from "node:test";
import assert from "node:assert/strict";
import { readExplicitReason } from "../src/strategy/answer-grounded-followup.js";
import { createFollowUpFeedback } from "../src/strategy/follow-up-feedback.js";
import { buildFollowUpQualityReview } from "../src/strategy/follow-up-quality-review.js";
import { FOLLOW_UP_MODEL } from "../src/strategy/follow-up-model.js";
import { checkFollowUpCandidate } from "../learning/check-follow-up-candidate.mjs";

test("kişisel gerekçelerdeki göre ifadeleri atıf olarak elenmez", () => {
  for (const [answer, quote] of [
    ["Duruma göre risk değişir, bu yüzden kabul etmem.", "Duruma göre risk değişir"],
    ["Koşullara göre sonuç farklılaşır, dolayısıyla beklerim.", "Koşullara göre sonuç farklılaşır"],
    ["Bana göre risk yüksektir. Bu yüzden vazgeçtim.", "Bana göre risk yüksektir"]
  ]) assert.deepEqual(readExplicitReason(answer), { quote, types: ["consequence"] });
});

test("açık üçüncü şahıs atfı ve aktarılmış gerekçeler kullanıcıya mal edilmez", () => {
  for (const answer of [
    "Sartre’a göre dürüstlük önemli olduğu için karar veririz.",
    "Ona göre risk düşüktür, dolayısıyla bekliyoruz.",
    "Yazara göre risk düşüktür, bu yüzden bekliyoruz.",
    "Öğretmen 'Zarar riski arttığı için beklerim' dedi.",
    "Öğretmen «çünkü risk var» dedi."
  ]) assert.equal(readExplicitReason(answer), null, answer);
});

test("iki soru yolu da eşiğe ulaşmadan oran farkı gösterilmez", () => {
  const review = buildFollowUpQualityReview({
    model: { helpful: 20, unhelpful: 0 },
    standard: { helpful: 15, unhelpful: 4, rated: 100 }
  }, "follow-up-selection-v1");
  assert.equal(review.status, "insufficient_feedback");
  assert.equal(review.standard.rated, 19);
  assert.equal(review.differenceInPercentagePoints, null);
  assert.equal(buildFollowUpQualityReview({}, "v1").model.helpfulShare, null);
});

test("eşikte model sürümünü ve gözlenen farkı raporlar, insan incelemesi ister", () => {
  const review = buildFollowUpQualityReview({
    model: { helpful: 9, unhelpful: 11, rawAnswer: "örnek özel metin" },
    standard: { helpful: 12, unhelpful: 8 }
  }, "follow-up-selection-v1");
  assert.equal(review.status, "manual_review");
  assert.equal(review.evidence, "voluntary_nonrandom_feedback");
  assert.equal(review.modelVersion, "follow-up-selection-v1");
  assert.equal(review.minimumRatingsPerPath, 20);
  assert.equal(review.model.helpfulShare, 0.45);
  assert.equal(review.standard.helpfulShare, 0.60);
  assert(Math.abs(review.differenceInPercentagePoints + 15) < 1e-10);
  assert(!JSON.stringify(review).includes("örnek özel metin"));
});

test("08.6 oyları korunur ve yeni model sürümlerinin oyları ayrı kalır", () => {
  const stored = new Map([["socratest_follow_up_feedback_v1", JSON.stringify({
    model: { helpful: 2, unhelpful: 1 }, standard: { helpful: 3, unhelpful: 0 }
  })]]);
  const storage = { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value) };
  const old = createFollowUpFeedback(storage, "follow-up-selection-v1");
  const candidate = createFollowUpFeedback(storage, "follow-up-selection-v2");
  assert.equal(old.summary().model.rated, 3);
  assert.equal(candidate.summary().model.rated, 0);
  candidate.change("standard", null, "helpful");
  assert.equal(createFollowUpFeedback(storage, "follow-up-selection-v2").summary().standard.rated, 1);
  assert.equal(createFollowUpFeedback(storage, "follow-up-selection-v1").summary().standard.rated, 3);
});

test("çevrimdışı aday kontrolü iki soru türündeki gerilemeyi ayrı ayrı reddeder", () => {
  const comparison = checkFollowUpCandidate(FOLLOW_UP_MODEL);
  assert.equal(comparison.cases, 12);
  assert.deepEqual(comparison.proposed, { contextual: 5, standard: 6 });
  assert.equal(comparison.passesRegressionCheck, true);

  const alwaysStandard = checkFollowUpCandidate({ ...FOLLOW_UP_MODEL, version: "candidate-a", threshold: 0.99 });
  assert.equal(alwaysStandard.passesRegressionCheck, false);
  assert.equal(alwaysStandard.proposed.standard, 6);

  const alwaysContextual = checkFollowUpCandidate({ ...FOLLOW_UP_MODEL, version: "candidate-b", threshold: 0.00001 });
  assert.equal(alwaysContextual.passesRegressionCheck, false);
  assert.equal(alwaysContextual.proposed.standard, 0);
  assert.throws(() => checkFollowUpCandidate({ ...FOLLOW_UP_MODEL, weights: [Infinity] }), /geçersiz/);
});
