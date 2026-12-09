import assert from "node:assert/strict";
import test from "node:test";
import { buildGuidedFollowUp, GUIDED_FOLLOW_UP_PREFERENCES } from "../src/strategy/guided-followup.js";

test("guided preferences produce distinct questions with the same reason and hypothetical examples", () => {
  const cases = [
    ["Saklarım çünkü gerçeği duyması ona zarar verir.", "zarar verir", "sonuç"],
    ["Söylerim çünkü dürüstlük bir sorumluluktur.", "bir sorumluluktur", "kural"],
    ["Beklerim çünkü iki farklı gözlem var.", "iki farklı gözlem", "bilgi"],
    ["Söylerim çünkü dürüstlük ve güven önemlidir.", "dürüstlük ve güven", "dayanak"],
    ["Beklerim çünkü akşam yeniden görüşeceğiz.", "akşam yeniden", "yetmezdi"]
  ];
  const baseQuestions = new Set();
  for (const [answer, quote, questionWord] of cases) {
    const followUp = buildGuidedFollowUp(answer);
    assert.equal(followUp.kind, "reason");
    assert(followUp.quote.includes(quote));
    assert(followUp.question.includes(questionWord));
    assert.equal(new Set([followUp.question, ...Object.values(followUp.variants).map(variant => variant.question)]).size, 4);
    assert.deepEqual(Object.keys(followUp.variants), GUIDED_FOLLOW_UP_PREFERENCES.map(({ id }) => id));
    assert.match(followUp.variants.example.hint, /^Diyelim ki/);
    baseQuestions.add(followUp.question);
  }
  assert.equal(baseQuestions.size, cases.length);
});

test("guided clarification does not present a bare choice or a quoted third party as the user's reason", () => {
  for (const answer of ["Evet.", 'Sartre dedi: “çünkü özgürlük önemlidir.”']) {
    const followUp = buildGuidedFollowUp(answer);
    assert.equal(followUp.kind, "clarification");
    assert.equal(followUp.quote, undefined);
    assert.equal(followUp.variants, undefined);
  }
});
