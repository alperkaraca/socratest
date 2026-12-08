import test from "node:test";
import assert from "node:assert/strict";
import { buildPatternGroundedFollowUp } from "../src/strategy/reason-pattern-followup.js";

const written = (stage, rawText) => ({ stage, rawText, isCustom: true });

test("her gerekçe örüntüsü farklı bir soru stratejisi ve iki kaynak üretir", () => {
  const cases = [
    ["consequence", "ciddi zarar doğabilir", "risk zamanla azalabilir", /hangi.*öncelik/],
    ["evidence", "deneyim bunu destekliyor", "ölçüm bunu doğruluyor", /nasıl bir gözlem/],
    ["principle", "dürüstlük önemli", "doğruyu bilme hakkı var", /farklı kararlar.*nasıl seçim/]
  ];

  for (const [type, earlier, latest, question] of cases) {
    const followUp = buildPatternGroundedFollowUp([
      written(1, "Çünkü " + earlier + "."),
      written(3, "Gerekçem: " + latest + ".")
    ]);
    assert.equal(followUp.kind, "reason_pattern");
    assert.equal(followUp.reasonType, type);
    assert.match(followUp.question, question);
    assert.match(followUp.explanation, /İki ayrı adımda/);
    assert.deepEqual(followUp.sources, [
      { stage: 1, quote: earlier },
      { stage: 3, quote: latest }
    ]);
  }
});

test("güncel gerekçe belirsiz, kopya veya başka türdeyse önceki örüntü kullanılmaz", () => {
  const first = written(1, "Çünkü ciddi zarar doğabilir.");
  const second = written(2, "Çünkü risk zamanla azalabilir.");
  assert.equal(buildPatternGroundedFollowUp([]), null);
  assert.equal(buildPatternGroundedFollowUp([first]), null);
  assert.equal(buildPatternGroundedFollowUp([first, { ...second, stage: 1 }]), null);

  for (const latest of [
    written(3, "Bilmiyorum."),
    written(3, "Eminim, çünkü adalet önemlidir."),
    written(3, "Çünkü CİDDİ  ZARAR DOĞABİLİR!"),
    written(3, "Çünkü dürüstlük önemli ama risk artabilir."),
    written(3, "Sartre böyle der, çünkü risk artabilir."),
    { ...written(3, "Çünkü risk artabilir."), isCustom: false }
  ]) {
    assert.equal(buildPatternGroundedFollowUp([first, second, latest]), null);
  }
});

test("aynı türdeki en yakın önceki açık gerekçe kaynak alınır", () => {
  const followUp = buildPatternGroundedFollowUp([
    written(1, "Çünkü ciddi zarar doğabilir."),
    written(2, "Çünkü risk zamanla azalabilir."),
    written(3, "Çünkü adalet önemlidir."),
    written(4, "Çünkü insanlar üzülebilir.")
  ]);
  assert.deepEqual(followUp.sources, [
    { stage: 2, quote: "risk zamanla azalabilir" },
    { stage: 4, quote: "insanlar üzülebilir" }
  ]);
});
