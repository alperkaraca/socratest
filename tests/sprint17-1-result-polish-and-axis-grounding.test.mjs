import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import {
  sanitizeAnswerAnalysisEffects,
  sanitizeAnswerAnalysisAxioms
} from "../functions/api/socratest.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("S17.1-1: analyzeLocalCustomAnswer does not fire mind_over_senses on everyday 'düşündüğü' or 'yaşam'", () => {
  const { exports: eng } = loadSocratestBrowserEngine(REPO_ROOT);

  // Real user answer from live Adalet & Emek dialogue
  const liveAnswer =
    "Ekstra çalışmak grup üyelerini teşvikle çekebileceğimiz bir eylem. Başarıyla teşvik aynı düzlemde birleşiyor. Ayrıca ekstra çalışan grup üyesi bunun bir grup çalışması olduğunu bilip gerekli gördüğü takdirde bunu grubun diğer çalışmadığını düşündüğü üyelere hatırlatabilir.";
  const res = eng.analyzeLocalCustomAnswer(liveAnswer);
  assert.equal(res.axioms.includes("mind_over_senses"), false, "'düşündüğü' fiili mind_over_senses üretmemeli");
  assert.equal(res.effects.epistemology, 0, "İlgisiz cümle epistemology eksenini kıpırdatmamalı");

  // Genuine epistemology/rationalism answer still works
  const rationalist = eng.analyzeLocalCustomAnswer("Saf akıl ve mantıksal kanıt olmadan tutarlılık kurulamaz.");
  assert.equal(rationalist.axioms.includes("mind_over_senses"), true);
  assert.ok(rationalist.effects.epistemology > 0);
});

test("S17.1-2: sanitizeAnswerAnalysisEffects & Axioms drop <6 noise deltas, cap to top 3 axes, and block off-axis axioms", () => {
  // Mirrors the noisy 6-axis scatter seen on a single group-grading turn
  const rawEffects = {
    epistemology: 5,
    ethics: 10,
    agency: 8,
    ontology: 2,
    society: 12,
    meaning: 7
  };
  const clean = sanitizeAnswerAnalysisEffects(rawEffects);
  assert.equal(clean.epistemology, 0, "+5 gürültü sıfırlanmalı");
  assert.equal(clean.ontology, 0, "+2 gürültü sıfırlanmalı");
  assert.equal(clean.meaning, 0, "En güçlü 3 eksen (society 12, ethics 10, agency 8) dışındaki 4. eksen sıfırlanmalı");
  assert.equal(clean.society, 12);
  assert.equal(clean.ethics, 10);
  assert.equal(clean.agency, 8);

  const nonZeroCount = Object.values(clean).filter(v => v !== 0).length;
  assert.ok(nonZeroCount <= 3);

  const cleanAxioms = sanitizeAnswerAnalysisAxioms(
    ["collective_priority", "mind_over_senses", "virtue_is_knowledge"],
    clean
  );
  assert.deepEqual(cleanAxioms, ["collective_priority"], "Sıfırlanan epistemology eksenine ait aksiyomlar elenmeli");
});

test("S17.1-3: Principles/Tensions grid spans full width when only tensions exist and uses 2 columns when both exist", () => {
  const portraitUiSrc = fs.readFileSync(path.join(REPO_ROOT, "src/ui/result-portrait.js"), "utf8");
  assert.ok(
    portraitUiSrc.includes('id="principlesAndTensionsGrid"'),
    "principlesAndTensionsGrid kimliği tanımlı olmalı"
  );
  assert.ok(
    portraitUiSrc.includes('(principles.length && (tensions.length || hypotheticals.length)) ? "md:grid-cols-2" : ""'),
    "Tek kart kaldığında md:grid-cols-2 kaldırılıp tam genişlik kullanılmalı"
  );
});

test("S17.1-4: Filozoflar Arenası uses Turkish 'Sokrates', avoids lowercase archetype leak, and grounds fallback in topic", () => {
  const { exports: eng } = loadSocratestBrowserEngine(REPO_ROOT);
  eng.state.customTopic = "Adalet ve Emek";
  eng.state.axioms = ["collective_priority"];

  const critiques = eng.buildLocalArenaCritiques({ name: "Aristotelesçi Bilge", motto: "Ölçülü denge" });
  assert.equal(critiques.length, 4);
  assert.equal(critiques[0].name, "Sokrates");
  assert.equal(critiques.some(c => /aristotelesçi bilge duruşun/i.test(c.response)), false);
  assert.ok(critiques.every(c => c.response.includes("Adalet ve Emek")), "Yerel arena yanıtları aktif konuya temas etmeli");

  const apiSrc = fs.readFileSync(path.join(REPO_ROOT, "functions/api/socratest.js"), "utf8");
  assert.ok(apiSrc.includes("Filozof adını Türkçe 'Sokrates' olarak yaz"), "Sunucu arena istemi Türkçe 'Sokrates' adını istemeli");
});

test("S17.1-5: Journey copy stays coherent when related memories exist and checkbox uses dark-mode-safe class", () => {
  const s06Src = fs.readFileSync(path.join(REPO_ROOT, "src/adapters/sprint06-ui-controller.js"), "utf8");
  assert.ok(
    s06Src.includes("activeRelatedMemories.length > 0 ?"),
    "İlgili kayıtlı düşünce varken 'yeni başlangıç noktası' çelişkisi giderilmeli"
  );

  const htmlSrc = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const resultSectionsSrc = fs.readFileSync(path.join(REPO_ROOT, "src/ui/result-sections.js"), "utf8");
  const cssSrc = fs.existsSync(path.join(REPO_ROOT, "styles/socratest.css"))
    ? fs.readFileSync(path.join(REPO_ROOT, "styles/socratest.css"), "utf8")
    : "";
  assert.ok((htmlSrc + "\n" + cssSrc).includes(".socratest-checkbox"), "Koyu tema uyumlu checkbox CSS kuralı tanımlı olmalı");
  assert.ok(
    (htmlSrc + "\n" + resultSectionsSrc).includes('id="contextTransferOptInCheckbox"') &&
      (htmlSrc + "\n" + resultSectionsSrc).includes('class="socratest-checkbox"'),
    "contextTransferOptInCheckbox özel koyu tema sınıfını kullanmalı"
  );
});
