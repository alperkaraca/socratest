import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { hasTurkishTypoDefect } from "../functions/api/socratest.js";
import {
  ARENA_DUEL_MAX_ROUNDS,
  createArenaDuelSession,
  evaluateUserDuelMove,
  buildLocalDuelReply,
  computeArenaDuelVerdict,
  appendArenaDuelRound
} from "../src/experience/arena-duel.js";
import * as browserEngine from "../src/adapters/browser-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("S20-1: hasTurkishTypoDefect 'indirgenağamayacağını' gibi bozuk Türkçe ekleri yakalar ve portre sentezine bağlıdır", () => {
  assert.equal(hasTurkishTypoDefect("Hakikatin tekil bir merkeze indirgenağamayacağını savunuyorsun."), true);
  assert.equal(hasTurkishTypoDefect("Bu kural kolayca yapılağamayacak bir sınırdır."), true);
  assert.equal(hasTurkishTypoDefect("Bu gerilim tek başına çözüleğemeyeceği için açık kalır."), true);

  // Temiz Türkçe ifadeler yanlış pozitif vermemeli
  assert.equal(hasTurkishTypoDefect("Hakikatin tekil bir merkeze indirgenemeyeceğini savunuyorsun."), false);
  assert.equal(hasTurkishTypoDefect("Bu koşulun adaleti tek başına sağlamayacağını belirttin."), false);
  assert.equal(hasTurkishTypoDefect("Bireyi topluma körü körüne bağlamayacağını ifade ettin."), false);
  assert.equal(hasTurkishTypoDefect("Zorlama bir ortaklıktan özgürlük doğamayacağını söyledin."), false);

  const apiSrc = fs.readFileSync(path.join(REPO_ROOT, "functions/api/socratest.js"), "utf8");
  const portraitBlockStart = apiSrc.indexOf('if (payload.mode === "portrait_synthesis")');
  const portraitBlockEnd = apiSrc.indexOf('if (payload.mode === "philosopher_arena")');
  assert.ok(portraitBlockStart !== -1 && portraitBlockEnd > portraitBlockStart);
  const portraitBlock = apiSrc.slice(portraitBlockStart, portraitBlockEnd);
  assert.ok(
    portraitBlock.includes("hasTurkishTypoDefect(allText)"),
    "portrait_synthesis doğrulaması hasTurkishTypoDefect(allText) çağrısını içermeli"
  );
});

test("S20-2: evaluateUserDuelMove diyalektik hamleleri ayrıştırır ve güçlü karşı argümanları yüksek puanlar", () => {
  const strong = evaluateUserDuelMove(
    "Örneğin toplumsal bağlardan tamamen kopmak imkânsızsa, o halde senin ölçütün kendi içinde çelişir; çünkü bireysel özgürlük ile soyut yalıtılmışlık aynı şey değil.",
    {
      topic: "Özgürlük ve Toplumsal Bağlar",
      openingCritique: "Sürüye uymayı gerçekçi özgürlük diye yutturuyorsun."
    }
  );
  assert.ok(strong.moveTags.includes("counterexample"), "Karşı-örnek tanınmalı");
  assert.ok(strong.moveTags.includes("reductio"), "İç çelişki hamlesi tanınmalı");
  assert.ok(strong.moveTags.includes("distinction"), "Kavramsal ayrım tanınmalı");
  assert.ok(strong.moveTags.includes("justification"), "Gerekçelendirme tanınmalı");
  assert.ok(strong.moveScore >= 80, `Güçlü hamle en az 80 puan almalı, gelen: ${strong.moveScore}`);

  const weak = evaluateUserDuelMove("Hayır katılmıyorum.");
  assert.ok(weak.moveScore < 35, `Zayıf/kısa hamle 35'in altında kalmalı, gelen: ${weak.moveScore}`);
});

test("S20-3: Yerel Filozoflar Arenası Düellosu tam akışta çalışır ve güçlü hamlelerde Felsefi Mat kararı üretir", () => {
  let session = createArenaDuelSession({
    philosopher: {
      id: "nietzsche",
      name: "Friedrich Nietzsche",
      tradition: "19. yy · Perspektivizm",
      stance: "Değerlerin Sınanması"
    },
    openingCritique: "Sürüye uymayı gerçekçi özgürlük diye yutturuyorsun.",
    topic: "Özgürlük ve Toplumsal Bağlar",
    maxRounds: ARENA_DUEL_MAX_ROUNDS
  });

  assert.equal(session.status, "active");
  assert.equal(session.rounds.length, 0);

  // Tur 1: Karşı-örnek + kavramsal ayrım
  const r1Arg = "Örneğin ortak dil ve hukuk olmadan birey kendi değerini bile ifade edemez; bu nedenle toplumsal bağ ile sürü itaati aynı şey değil, arada açık bir sınır vardır.";
  const r1 = buildLocalDuelReply(session, r1Arg);
  session = appendArenaDuelRound(session, {
    userArgument: r1Arg,
    philosopherReply: r1.philosopherReply,
    philosopherConceded: r1.philosopherConceded,
    sadeNote: r1.sadeNote,
    source: "local"
  });
  assert.equal(session.rounds.length, 1);

  // Tur 2: İç çelişki yakalama + somut örnek + gerekçe -> filozofu köşeye sıkıştırır
  const r2Arg = "Mesela senin kendi değerini yaratma ölçütün de başkalarının dili ve mirası üstünde yükseliyor; o halde tüm toplumsal bağları pranga sayarsan kendi ilken kendi içinde çelişir çünkü yaratıcı özne boşlukta doğmaz.";
  const r2 = buildLocalDuelReply(session, r2Arg);
  session = appendArenaDuelRound(session, {
    userArgument: r2Arg,
    philosopherReply: r2.philosopherReply,
    philosopherConceded: r2.philosopherConceded,
    sadeNote: r2.sadeNote,
    source: "local"
  });

  if (session.status === "active") {
    const r3Arg = "Hem bireysel özerklik hem toplumsal sorumluluk birlikte düşünüldüğünde, özgürlük ağı yıkmak değil ağın içinde eleştirel ölçüt kurmaktır.";
    const r3 = buildLocalDuelReply(session, r3Arg);
    session = appendArenaDuelRound(session, {
      userArgument: r3Arg,
      philosopherReply: r3.philosopherReply,
      philosopherConceded: r3.philosopherConceded,
      sadeNote: r3.sadeNote,
      source: "local"
    });
  }

  assert.equal(session.status, "finished", "Düello tamamlanmış olmalı");
  assert.ok(session.verdict, "SADE hakem kararı üretilmeli");
  assert.equal(session.verdict.outcome, "kismi_uzlasi", `Güçlü argümanlar dar kapsamlı kısmi kabul üretmeli, gelen: ${session.verdict.outcome}`);
  assert.equal(session.verdict.badgeTr, "Dar İddiada Kısmi Kabul");
  assert.ok(session.verdict.movesUsed.length >= 2);
  assert.ok(session.verdict.summaryTr.includes("Friedrich Nietzsche"));

  const recomputed = computeArenaDuelVerdict(session);
  assert.equal(recomputed.outcome, "kismi_uzlasi");
});

test("S20-4: API arena_duel modunu Türkçe yazım koruması ve adil geri adım şemasıyla destekler", () => {
  const apiSrc = fs.readFileSync(path.join(REPO_ROOT, "functions/api/socratest.js"), "utf8");
  assert.ok(apiSrc.includes('payload.mode === "arena_duel"'), "arena_duel modu tanımlı olmalı");
  const start = apiSrc.indexOf('if (payload.mode === "arena_duel")');
  const end = apiSrc.indexOf("const dialogueMode = normalizeDialogueMode", start);
  assert.ok(start !== -1 && end > start);
  const duelBlock = apiSrc.slice(start, end);
  assert.ok(duelBlock.includes("philosopherReply"), "philosopherReply alanı olmalı");
  assert.ok(duelBlock.includes("philosopherConceded"), "philosopherConceded alanı olmalı");
  assert.ok(duelBlock.includes("refereeNote"), "refereeNote alanı olmalı");
  assert.ok(duelBlock.includes("hasTurkishTypoDefect(combined)"), "arena_duel yazım denetimine bağlı olmalı");
});

test("S20-5: index.html ve browser-engine.js İnteraktif Filozoflar Arenası Düellosu akışını tam bağlar", () => {
  const frontendSrc = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8")
    + "\n" + fs.readFileSync(path.join(REPO_ROOT, "src/ui/arena-duel-view.js"), "utf8")
    + "\n" + fs.readFileSync(path.join(REPO_ROOT, "src/controllers/arena-duel-controller.js"), "utf8");
  assert.ok(frontendSrc.includes("Bu yoruma cevap ver →"), "Kartlarda cevap ver düğmesi bulunmalı");
  assert.ok(frontendSrc.includes('id="arenaDuelPanel"'), "Düello paneli bulunmalı");
  assert.ok(frontendSrc.includes('id="arenaDuelInput"'), "Düello metin alanı bulunmalı");
  assert.ok(frontendSrc.includes('id="sendArenaDuelBtn"'), "Düello gönder düğmesi bulunmalı");
  assert.ok(frontendSrc.includes('mode: "arena_duel"'), "Hibrit arena_duel çağrısı bulunmalı");
  assert.ok(frontendSrc.includes("buildLocalDuelReply"), "Tam yerel mod için yerel düello yedeği bağlı olmalı");

  const engine = browserEngine;
  assert.equal(typeof engine.createArenaDuelSession, "function");
  assert.equal(typeof engine.evaluateUserDuelMove, "function");
  assert.equal(typeof engine.buildLocalDuelReply, "function");
  assert.equal(typeof engine.computeArenaDuelVerdict, "function");
  assert.equal(typeof engine.appendArenaDuelRound, "function");
});
