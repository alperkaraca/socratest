import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildPatternGroundedCandidates } from "../src/strategy/reason-pattern-followup.js";
import { FOLLOW_UP_MODEL } from "../src/strategy/follow-up-model.js";
import { contextualFollowUpScore } from "../src/strategy/follow-up-model-features.js";

const transcript = (first, second) => [first, second].map((reason, index) => ({
  stage: index + 1, rawText: "Çünkü " + reason + ".", isCustom: true
}));

test("sentetik eğitim modeli yeniden üretilebilir ve ayrılmış örneklerde 08.4 tabanını aşar", () => {
  const trainer = fileURLToPath(new URL("../learning/train-follow-up-model.mjs", import.meta.url));
  const result = JSON.parse(execFileSync(process.execPath, [trainer, "--check"], { encoding: "utf8" }));
  assert.equal(result.trainingExamples, 24);
  assert.equal(result.holdoutExamples, 12);
  assert(result.modelCorrect >= 10);
  assert(result.modelCorrect > result.baselineCorrect);
  assert(result.contextualSelections > 0);
  assert(result.contextualSelections < result.holdoutExamples);

  const data = JSON.parse(readFileSync(new URL("../datasets/tr-follow-up-selection-v1.json", import.meta.url), "utf8"));
  const trainingQuotes = new Set(data.train.flatMap(row => row.slice(0, 2)));
  assert(data.holdout.every(row => row.slice(0, 2).every(quote => !trainingQuotes.has(quote))));
  for (const [first, second] of [...data.train, ...data.holdout]) {
    assert(buildPatternGroundedCandidates(transcript(first, second)).length > 0);
  }
  const productCorrect = data.holdout.filter(([first, second, label]) => {
    const [preferred] = buildPatternGroundedCandidates(transcript(first, second));
    return Boolean(preferred.modelVersion) === (label === "contextual");
  }).length;
  assert.equal(productCorrect, result.modelCorrect);
});

test("model uygun örüntülerde soru sırasını değiştirir ve iki kaynağı korur", () => {
  const choices = [
    ["dün okulda ciddi zarar doğdu", "bugün hastanede bekleme riski arttı", /neyi kontrol ederdin/],
    ["geçen hafta sınıfta gözlem yaptım", "bugün aynı sınıfta yeni bir ölçüm yaptım", /yeni ölçüm veya gözlem/],
    ["bu olayda itiraz hakkı engellendi", "dün toplantıda söz hakkı kısıtlandı", /somut bir karar/]
  ];

  for (const [first, second, question] of choices) {
    assert(contextualFollowUpScore(FOLLOW_UP_MODEL, [first, second]) >= FOLLOW_UP_MODEL.threshold);
    const [preferred, standard] = buildPatternGroundedCandidates(transcript(first, second));
    assert.match(preferred.question, question);
    assert.equal(preferred.modelVersion, FOLLOW_UP_MODEL.version);
    assert.notEqual(preferred.question, standard.question);
    assert.deepEqual(preferred.sources, [
      { stage: 1, quote: first },
      { stage: 2, quote: second }
    ]);
    assert.deepEqual(preferred.sources, standard.sources);
  }
});

test("eşik altı, kopya, farklı tür ve belirsiz gerekçeler yeni aday oluşturmaz", () => {
  const first = "gerçeği söylemek ciddi zarar doğurabilir";
  const second = "risk zamanla azalabilir";
  assert(contextualFollowUpScore(FOLLOW_UP_MODEL, [first, second]) < FOLLOW_UP_MODEL.threshold);
  const [standard, ...other] = buildPatternGroundedCandidates(transcript(first, second));
  assert.match(standard.question, /hangi.*öncelik/);
  assert.equal(standard.modelVersion, undefined);
  assert.equal(other.length, 0);
  assert.deepEqual(buildPatternGroundedCandidates(transcript(first, first)), []);
  assert.deepEqual(buildPatternGroundedCandidates(transcript(first, "ölçüm yeterli olabilir")), []);
  assert.deepEqual(buildPatternGroundedCandidates(transcript(first, "bilmiyorum")), []);
});

test("geçersiz model skoru 08.4 adayını korur", () => {
  const originalBias = FOLLOW_UP_MODEL.bias;
  FOLLOW_UP_MODEL.bias = NaN;
  try {
    const [fallback, ...other] = buildPatternGroundedCandidates(
      transcript("dün okulda ciddi zarar doğdu", "bugün hastanede bekleme riski arttı")
    );
    assert.match(fallback.question, /hangisine öncelik/);
    assert.equal(fallback.modelVersion, undefined);
    assert.deepEqual(other, []);
  } finally {
    FOLLOW_UP_MODEL.bias = originalBias;
  }
});
