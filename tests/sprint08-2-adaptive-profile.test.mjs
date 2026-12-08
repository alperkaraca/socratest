import test from "node:test";
import assert from "node:assert/strict";
import { buildDialogueReasoningProfile } from "../src/strategy/dialogue-reasoning-profile.js";

const written = (stage, rawText) => ({ stage, rawText, isCustom: true });

test("profil aynı diyalogdaki gerekçeleri türlerine ve kaynak adımlarına bağlar", () => {
  const first = written(1, "Duruma bakarım, çünkü gerçeği söylemek ciddi zarar doğurabilir.");
  const second = written(2, "Katılıyorum, zira insanların doğruyu bilme hakkı vardır.");
  const third = written(3, "Gerekçem şu: deneyim bunu destekliyor.");
  const fourth = written(4, "Kararım değişebilir çünkü risk azalabilir.");
  const single = [{ label: "Sonuç ve etkiler", evidence: [
    { stage: 1, quote: "gerçeği söylemek ciddi zarar doğurabilir" }
  ] }];

  assert.deepEqual(buildDialogueReasoningProfile([first]), single);
  assert.deepEqual(buildDialogueReasoningProfile([first, second, third, fourth]), [
    { label: "Sonuç ve etkiler", evidence: [
      { stage: 1, quote: "gerçeği söylemek ciddi zarar doğurabilir" },
      { stage: 4, quote: "risk azalabilir" }
    ] },
    { label: "İlke ve haklar", evidence: [
      { stage: 2, quote: "insanların doğruyu bilme hakkı vardır" }
    ] },
    { label: "Kanıt ve gözlem", evidence: [
      { stage: 3, quote: "deneyim bunu destekliyor" }
    ] }
  ]);
  assert.deepEqual(buildDialogueReasoningProfile([first]), single);
  assert.deepEqual(buildDialogueReasoningProfile([]), []);
});

test("profil belirsiz, alıntılanan ve eski yapıdaki yanıtlardan gerekçe türetmez", () => {
  assert.deepEqual(buildDialogueReasoningProfile([
    null,
    { stage: 1, chosenLabel: "Kanıt var çünkü ölçüm yapıldı." },
    { stage: 2, rawText: "Çünkü deneyim önemli.", isCustom: false },
    { stage: 3, isCustom: true },
    written(4, "Bilmiyorum."),
    written(5, "Sanırım, çünkü öyle."),
    written(6, "Sartre böyle der, çünkü dürüstlük önemlidir."),
    written(7, "Öğretmen ‘çünkü dürüstlük önemlidir’ dedi."),
    written(8, "Olabilir, çünkü adalet önemli ama zarar görülebilir."),
    written(9, "Doğru, çünkü deneyime dayanıyorum, çünkü adalet önemlidir."),
    written(10, "Henüz, çünkü buna cevap veriyorum."),
    written(11, "Emin değilim, çünkü konu hakkında düşünmem gerekir."),
    written(12, "Böyle düşünüyorum çünkü bunu tercih ederim.")
  ]), []);
});
