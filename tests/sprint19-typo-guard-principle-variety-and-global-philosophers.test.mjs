import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { hasTurkishTypoDefect } from "../functions/api/socratest.js";
import { buildPortraitEvidence } from "../src/experience/portrait-evidence.js";
import { buildMaieuticSynthesis } from "../src/experience/maieutic-synthesis.js";
import {
  CURATED_PHILOSOPHERS,
  analyzePhilosophicalAffinities,
  selectDynamicArenaPanel
} from "../src/experience/philosophical-affinities.js";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("S19-1: hasTurkishTypoDefect 'tamaml ile' gibi bozuk Türkçe üretimlerini yakalar, temiz Türkçeye izin verir", () => {
  assert.equal(hasTurkishTypoDefect("Eğer sosyal bağlardan tamaml ile kopmak imkânsızsa..."), true);
  assert.equal(hasTurkishTypoDefect("Bu kural tamam1 ile geçerlidir."), true);
  assert.equal(hasTurkishTypoDefect("Bu durumda özgürlük imkânslz görünür."), true);
  assert.equal(hasTurkishTypoDefect("Bireyin kararı gerç0k anlamda bağımsızdır."), true);

  assert.equal(hasTurkishTypoDefect("Eğer sosyal bağlardan tamamıyla kopmak imkânsızsa bireyin özgürlük alanı nasıl kurulur?"), false);
  assert.equal(hasTurkishTypoDefect("18. yüzyıl filozofları akıl ve özgürlük üzerine 3 temel ölçüt öne sürdü."), false);
});

test("S19-2: Sonuç ekranındaki ilke kartları ardışık 'Bu diyalogda...' tekrarı üretmez", () => {
  const evidence = buildPortraitEvidence({
    topic: "Özgürlük, Bilgi ve Anlam",
    transcript: [
      { stage: 1, rawText: "Özgürlük toplumsal bağlar içinde anlam kazanır.", isCustom: true },
      { stage: 2, rawText: "Kesin bilgiye ulaşamasak da eleştirel akıl yürütme yol gösterir.", isCustom: true },
      { stage: 3, rawText: "Yaşamın anlamı sorumluluk ve adaletle birlikte kurulur.", isCustom: true }
    ]
  });
  const synthesis = buildMaieuticSynthesis(evidence);
  assert.ok(synthesis.reasoningPrinciples.length >= 2, "En az 2 ilke kartı üretilmeli");
  const openers = synthesis.reasoningPrinciples.map(p => p.textTr.split(" ").slice(0, 2).join(" "));
  const uniqueOpeners = new Set(openers);
  assert.equal(uniqueOpeners.size, openers.length, "İlke kartları aynı iki sözcükle tekrarlamamalı");
  assert.equal(
    synthesis.reasoningPrinciples.some(p => p.textTr.includes("temel eksenlerden biri olarak öne çıktı")),
    false,
    "Eski tekrarlı şablon kaldırılmış olmalı"
  );
});

test("S19-3: Küratörlü filozof havuzu 27 küresel düşünür içerir ve çok dönemli/bölgesel çeşitlilik sunar", () => {
  assert.ok(CURATED_PHILOSOPHERS.length >= 27, "En az 27 küratörlü filozof bulunmalı");
  const regions = new Set(CURATED_PHILOSOPHERS.map(p => p.region));
  assert.ok(regions.has("islamic_classical"));
  assert.ok(regions.has("east_asian"));
  assert.ok(regions.has("south_asian"));
  assert.ok(regions.has("ancient_med"));
  assert.ok(regions.has("europe_modern"));
  assert.ok(regions.has("contemporary"));

  const ids = new Set(CURATED_PHILOSOPHERS.map(p => p.id));
  for (const expected of ["ibn_khaldun", "ibn_rushd", "al_ghazali", "confucius", "zhuangzi", "nagarjuna", "diogenes", "rousseau", "wollstonecraft", "schopenhauer", "kierkegaard", "nietzsche", "de_beauvoir", "camus", "rawls", "nussbaum"]) {
    assert.ok(ids.has(expected), `${expected} havuzda bulunmalı`);
  }

  const evidence = buildPortraitEvidence({
    topic: "Adalet ve Toplumsal Dayanışma",
    vectors: { epistemology: 10, ethics: 30, agency: 20, ontology: 0, society: 70, meaning: 20 },
    transcript: [
      { stage: 1, rawText: "Adalet, toplumsal dayanışma ve güvenlik olmadan sürdürülemez.", isCustom: true },
      { stage: 2, rawText: "Herkesin temel hakkaniyet ve onur içinde yaşaması gerekir.", isCustom: true },
      { stage: 3, rawText: "Tarihsel koşullar değiştikçe toplumsal sözleşme ve adalet ilkeleri yeniden dengelenmelidir.", isCustom: true }
    ]
  });
  const affinities = analyzePhilosophicalAffinities(evidence, { maxCards: 3 });
  assert.equal(affinities.length, 3);
  const pickedRegions = new Set(
    affinities.map(a => CURATED_PHILOSOPHERS.find(p => p.id === a.philosopherId)?.region)
  );
  assert.ok(pickedRegions.size >= 2, "Yakınlık kartları farklı gelenek/bölgelerden en az 2 düşünür içermeli");
});

test("S19-4: selectDynamicArenaPanel Sokrates'i korur, konuya göre 3 farklı düşünür seçer ve döndürmeyi destekler", () => {
  const justicePanel = selectDynamicArenaPanel({
    topic: "Adalet, emek ve toplumsal düzen",
    vectors: { society: 70, ethics: 40 }
  });
  assert.equal(justicePanel.length, 4);
  assert.equal(justicePanel[0].name, "Sokrates");

  const meaningPanel = selectDynamicArenaPanel({
    topic: "Yaşamın anlamı ve bireysel özgürlük",
    vectors: { meaning: -70, agency: 80, society: -50 }
  });
  assert.equal(meaningPanel.length, 4);
  assert.equal(meaningPanel[0].name, "Sokrates");

  // Rotating with excludeIds returns 3 fresh challengers
  const rotated = selectDynamicArenaPanel({
    topic: "Adalet, emek ve toplumsal düzen",
    vectors: { society: 70, ethics: 40 },
    excludeIds: justicePanel.slice(1).map(p => p.id)
  });
  assert.equal(rotated[0].name, "Sokrates");
  const prevIds = new Set(justicePanel.slice(1).map(p => p.id));
  assert.equal(
    rotated.slice(1).every(p => !prevIds.has(p.id)),
    true,
    "Döndürme çağrısı önceki 3 filozoftan farklı 3 yeni filozof getirmeli"
  );
});

test("S19-5: index.html dinamik Arena ve 'Farklı Filozoflar Çağır' düğmesini bağlar; API panelPhilosophers destekler", () => {
  const { exports: eng } = loadSocratestBrowserEngine(REPO_ROOT);
  eng.state.customTopic = "Toplumsal Özgürlük";
  eng.state.axioms = ["collective_priority"];
  const localArena = eng.buildLocalArenaCritiques({ name: "Düşünür", motto: "Denge" });
  assert.equal(localArena.length, 4);
  assert.equal(localArena[0].name, "Sokrates");
  assert.ok(localArena.every(c => c.id && c.name && c.response.includes("Toplumsal Özgürlük")));

  const arenaUiSrc = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8")
    + "\n" + fs.readFileSync(path.join(REPO_ROOT, "src/ui/arena-duel-view.js"), "utf8")
    + "\n" + fs.readFileSync(path.join(REPO_ROOT, "src/controllers/arena-duel-controller.js"), "utf8");
  assert.ok(arenaUiSrc.includes("rotateArenaBtn") && arenaUiSrc.includes("Farklı Filozoflar Çağır"));
  assert.ok(arenaUiSrc.includes("panelPhilosophers:"));

  const apiSrc = fs.readFileSync(path.join(REPO_ROOT, "functions/api/socratest.js"), "utf8");
  assert.ok(apiSrc.includes("payload.panelPhilosophers") && apiSrc.includes("hasTurkishTypoDefect"));
});
