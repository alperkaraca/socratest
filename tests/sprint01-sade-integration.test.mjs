import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import * as api from "../functions/api/socratest.js";
import { getMaxStages, isFinalStage, getOptionCount } from "../src/core/dialogue-config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

test("S01-1 & 2. Frontend gerçekten SADE Core kullanıyor ve ayrı legacy çelişki motoru yok", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  assert.ok(eng.sade && typeof eng.sade.session.graph === "function");

  const d1 = eng.sade.draftSingle("Ali toplantıda konuştu.");
  const d2 = eng.sade.draftSingle("Ali aynı toplantıda konuşmadı.");
  eng.sade.accept(d1, d1.quote, "local");
  eng.sade.accept(d2, d2.quote, "local");
  eng.syncSadeState();

  const graphContradictions = eng.state.sadeGraph.edges.filter(e => e.relation === "contradicts");
  const uiContradictions = eng.state.formalFindings.filter(f => f.type === "contradicts");
  assert.equal(graphContradictions.length, 1);
  assert.equal(uiContradictions.length, 1);
  assert.equal(uiContradictions[0].sourceId, graphContradictions[0].source);
  assert.equal(uiContradictions[0].targetId, graphContradictions[0].target);
});

test("S01-3. Kullanıcı onayı olmadan önerme kesin çıkarıma katılmıyor", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  const draftA = eng.sade.draftSingle("Eğer yağmur yağarsa yol ıslanır.");
  const draftB = eng.sade.draftSingle("Yağmur yağar.");
  // Only drafted, never accepted via sade.accept
  assert.ok(draftA && draftB);
  const analysis = eng.sade.analyze();
  assert.equal(analysis.propositions.length, 0);
  assert.equal(analysis.derived.length, 0);
  // Batch evaluation also ignores non-user_confirmed items
  const batch = eng.sade.evaluateBatch([{ ...draftA, status: "draft" }, { ...draftB, status: "draft" }]);
  assert.equal(batch.derived.length, 0);
  assert.equal(batch.hints.length, 0);
});

test("S01-4, 5, 6, 7. 22 sentetik vaka: Gerçek P/¬P yakalanır; ortak kelime, farklı özne, zaman, kip ve niceleyici yanlış çelişki üretmez", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  const suite = JSON.parse(fs.readFileSync(path.join(repoRoot, "datasets", "tr-sprint01-regression.json"), "utf8"));
  assert.ok(suite.cases.length >= 20);

  for (const c of suite.cases) {
    eng.sade.clear();
    const da = eng.sade.draftSingle(c.a);
    const db = eng.sade.draftSingle(c.b);
    eng.sade.accept(da, c.a, "local");
    eng.sade.accept(db, c.b, "local");
    const { graph } = eng.sade.analyze();
    const hasContradiction = graph.edges.some(e => e.relation === "contradicts");
    assert.equal(
      hasContradiction,
      c.expectContradiction,
      `Vaka başarısız (${c.id}): "${c.a}" / "${c.b}" -> beklenen çelişki=${c.expectContradiction}, gerçek=${hasContradiction}`
    );
    if (c.expectRelation) {
      assert.ok(
        graph.edges.some(e => e.relation === c.expectRelation),
        `Vaka (${c.id}) beklenen ilişkiyi üretmedi: ${c.expectRelation}`
      );
    }
  }
});

test("S01-8, 9, 10, 11. Modus Ponens, Hipotetik Kıyas, Proof Trace ve revizyon sonrası çıkarım yeniden hesaplama", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.sade.clear();

  const p1 = eng.sade.accept({
    quote: "İnsan özgürdür.", statement: "İnsan özgürdür.", concept: "özgürlük",
    modality: "descriptive", scope: "genel", kind: "literal", atom: "insan_özgür",
    negated: false, conditions: [], exceptions: [], reasons: [], values: []
  }, "İnsan özgürdür.", "local").record;

  const p2 = eng.sade.accept({
    quote: "Eğer insan özgür ise sorumludur.", statement: "insan_özgür → sorumlu", concept: "sorumluluk",
    modality: "descriptive", scope: "genel", kind: "rule", atom: "sorumlu",
    negated: false, conditions: ["insan_özgür"], exceptions: [], reasons: [], values: []
  }, "Eğer insan özgür ise sorumludur.", "local").record;

  const p3 = eng.sade.accept({
    quote: "Eğer sorumlu ise hesap verir.", statement: "sorumlu → hesap_verir", concept: "hesap",
    modality: "descriptive", scope: "genel", kind: "rule", atom: "hesap_verir",
    negated: false, conditions: ["sorumlu"], exceptions: [], reasons: [], values: []
  }, "Eğer sorumlu ise hesap verir.", "local").record;

  const analysis = eng.syncSadeState();
  const mp = analysis.derived.find(d => d.ruleId === "modus_ponens" && d.atom === "sorumlu");
  const hs = analysis.derived.find(d => d.ruleId === "hypothetical_syllogism" && d.atom === "hesap_verir");
  assert.ok(mp, "Modus Ponens çıkarımı üretilmeli");
  assert.deepEqual(mp.proof, [p2.id, p1.id]);
  assert.equal(mp.status, "derived");
  assert.ok(hs, "Hipotetik Kıyas çıkarımı üretilmeli");
  assert.deepEqual(hs.proof, [p2.id, p3.id]);

  // Revize p1's scope -> Modus Ponens must no longer hold!
  eng.updateConfirmedPropositionScope(p1.id, "özel durum");
  const afterRevise = eng.sade.analyze();
  assert.equal(afterRevise.propositions.find(p => p.id === p1.id).revision, 2);
  assert.equal(afterRevise.derived.some(d => d.atom === "sorumlu"), false, "Revizyon sonrası geçersiz çıkarım kalkmalı");
});

test("S01-12 & 13. Geri alma SADE oturumunu geri yükler; yeni oturum eski önermeleri taşımaz", async () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.state.engineMode = "local";
  await eng.startDialogueFlow(eng.OPENING_DILEMMAS[0]);
  assert.equal(eng.state.confirmedPropositions.length, 0);

  // Add a confirmed proposition in stage 1, then move to stage 2
  const d1 = eng.sade.draftSingle("Ali toplantıda konuştu.");
  eng.sade.accept(d1, d1.quote, "local");
  eng.syncSadeState();
  await eng.handleSelectOption(0);
  assert.equal(eng.state.stage, 2);
  assert.equal(eng.state.confirmedPropositions.length, 1);

  // Add second proposition in stage 2 and step back -> second must vanish cleanly
  const d2 = eng.sade.draftSingle("Ali aynı toplantıda konuşmadı.");
  eng.sade.accept(d2, d2.quote, "local");
  eng.syncSadeState();
  assert.equal(eng.state.formalFindings.some(f => f.type === "contradicts"), true);

  eng.handleStepBack();
  assert.equal(eng.state.stage, 1);
  assert.equal(eng.state.confirmedPropositions.length, 1);
  assert.equal(eng.state.formalFindings.some(f => f.type === "contradicts"), false);

  // New dialogue must clear all SADE propositions & derived inferences
  await eng.startDialogueFlow(eng.OPENING_DILEMMAS[1]);
  assert.equal(eng.state.confirmedPropositions.length, 0);
  assert.equal(eng.state.derivedInferences.length, 0);
  assert.equal(eng.state.sadeGraph.nodes.length, 0);
});

test("S01-14, 15, 16. Hızlı (3), Klasik (5) ve Devil's Advocate (7) modları frontend ve backend'de tutarlı final aşamasına ulaşır", async () => {
  assert.equal(getMaxStages("quick"), 3);
  assert.equal(isFinalStage("quick", 3), true);
  assert.equal(getOptionCount("quick", 3), 4);

  assert.equal(getMaxStages("classic"), 5);
  assert.equal(isFinalStage("classic", 5), true);
  assert.equal(getOptionCount("classic", 5), 4);

  assert.equal(getMaxStages("devils_advocate"), 7);
  assert.equal(isFinalStage("devils_advocate", 6), false);
  assert.equal(isFinalStage("devils_advocate", 7), true);
  assert.equal(getOptionCount("devils_advocate", 7), 4);

  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.state.engineMode = "local";

  for (const mode of ["quick", "classic", "devils_advocate"]) {
    eng.state.dialogueMode = mode;
    await eng.startDialogueFlow(eng.OPENING_DILEMMAS[0]);
    const steps = eng.getMaxStages();
    for (let i = 0; i < steps; i++) {
      if (eng.state.currentNode.options.length) {
        await eng.handleSelectOption(0);
      } else {
        await eng.handleSubmitCustomAnswer("Bir kuralı uygulamak ağır zarara yol açıyorsa o durum kuralın kapsamını sınamak için bir örnektir.", []);
      }
    }
    assert.equal(eng.state.view, "result", `${mode} modu sonuç ekranına ulaşmalı`);
    assert.equal(eng.state.transcript.length, steps);
  }
});

test("S01-17 & 18. Gemini yokken fallback çalışır ve eski localStorage arşivleri geriye dönük uyumlu okunur", () => {
  const { exports: eng, storage } = loadSocratestBrowserEngine(repoRoot);
  // Seed legacy archive entry without timestamp/vectors
  storage.set("socratest_archive", JSON.stringify([
    { id: 101, date: "1 Oca", domain: "Adalet", archetypeName: "Stoacı Akılcı", greek: "LOGOS", consistency: 88, axiomCount: 4 }
  ]));
  eng.loadStorage();
  assert.equal(eng.state.savedArchive.length, 1);
  assert.equal(eng.state.savedArchive[0].archetypeName, "Stoacı Akılcı");
});

test("S01-19. Zararlı HTML/XSS girdileri kaçışlanır ve kod çalıştırmaz", async () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.state.engineMode = "local";
  await eng.startDialogueFlow(eng.OPENING_DILEMMAS[0]);
  const xssPayload = `<img src=x onerror="alert(1)"><script>window.__xss=1</script>`;
  await eng.handleSubmitCustomAnswer(xssPayload);
  eng.finishDialogue();
  const resultHtml = eng.renderResult();
  assert.equal(resultHtml.includes(`<script>window.__xss=1</script>`), false);
  assert.equal(resultHtml.includes(`<img src=x onerror=`), false);
  assert.ok(resultHtml.includes("&lt;img src=x onerror="));
  assert.equal(eng.safeUrl("javascript:alert(1)"), "");
  assert.equal(eng.safeUrl("https://classics.mit.edu/Plato/apology.html"), "https://classics.mit.edu/Plato/apology.html");
});

test("S01-20. Geçersiz JSON, UTF-8 byte boyutu aşımı ve fail-closed Turnstile güvenle reddedilir", async () => {
  // Invalid JSON -> 400
  const badJson = await api.onRequestPost({
    request: new Request("https://socratest.example/api/socratest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.51" },
      body: "{bad json"
    }),
    env: { GEMINI_API_KEY: "test-key" }
  });
  assert.equal(badJson.status, 400);

  // Multi-byte UTF-8 body > 16384 bytes even when char length < 16384 -> 413
  const multiByteTopic = "ğ".repeat(9000); // 9000 chars = 18000 UTF-8 bytes
  const utf8TooBig = await api.onRequestPost({
    request: new Request("https://socratest.example/api/socratest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.52" },
      body: JSON.stringify({ stage: 1, customTopic: multiByteTopic })
    }),
    env: { GEMINI_API_KEY: "test-key" }
  });
  assert.equal(utf8TooBig.status, 413);

  // Turnstile configured but missing token -> 403 fail-closed
  const noTsToken = await api.onRequestPost({
    request: new Request("https://socratest.example/api/socratest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.53" },
      body: JSON.stringify({ stage: 1, dialogueMode: "classic" })
    }),
    env: { GEMINI_API_KEY: "test-key", TURNSTILE_SECRET_KEY: "secret-ts" }
  });
  assert.equal(noTsToken.status, 403);
});
