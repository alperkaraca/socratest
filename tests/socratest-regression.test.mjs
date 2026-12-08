import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import { runEvaluation } from "../evaluation/run-socratest-eval.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

async function loadWorkerApi() {
  return import("../functions/api/socratest.js");
}

test("1. Diyalog başlatma (klasik, hızlı, devil's advocate ve özel konu)", async () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);

  eng.state.dialogueMode = "classic";
  await eng.startDialogueFlow(null, "");
  assert.equal(eng.state.view, "dialogue");
  assert.equal(eng.state.stage, 1);
  assert.ok(eng.state.currentNode && eng.state.currentNode.options.length >= 3);

  eng.state.dialogueMode = "quick";
  await eng.startDialogueFlow(null, "Yapay zekâ ahlaki fail olabilir mi?");
  assert.equal(eng.state.customTopic, "Yapay zekâ ahlaki fail olabilir mi?");
  assert.equal(eng.state.stage, 1);
  assert.ok(eng.state.currentNode.question.includes("Yapay zekâ"));

  eng.state.dialogueMode = "devils_advocate";
  await eng.startDialogueFlow(null, "");
  assert.equal(eng.state.dialogueMode, "devils_advocate");
  assert.equal(eng.state.view, "dialogue");
});

test("2. Geri alma (handleStepBack) vektör, aksiyom ve dökümü eksiksiz geri yükler", async () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.state.dialogueMode = "classic";
  await eng.startDialogueFlow(null, "");
  const initialVectors = { ...eng.state.vectors };

  await eng.handleSelectOption(0);
  assert.equal(eng.state.stage, 2);
  assert.equal(eng.state.transcript.length, 1);
  assert.ok(eng.state.axioms.length > 0);

  eng.handleStepBack();
  assert.equal(eng.state.stage, 1);
  assert.equal(eng.state.transcript.length, 0);
  assert.deepEqual({ ...eng.state.vectors }, initialVectors);
  assert.equal(eng.state.axioms.length, 0);
});

test("3. Serbest yanıt analizi, bağdaştırıcı eksen ve safsata tespiti", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.state.vectors = { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 };
  eng.state.poleWeights = eng.createEmptyPoleWeights();
  eng.state.axioms = [];

  const a1 = eng.analyzeLocalCustomAnswer("İnsan özgür irade ile seçim yapar ve sorumludur.");
  const a2 = eng.analyzeLocalCustomAnswer("Ancak her şey geçmiş nedenler ve zorunlu koşullar zincirine bağlıdır.");
  eng.applyChoiceEffects(a1);
  eng.applyChoiceEffects(a2);

  const agencyAxis = eng.AXES.find(a => a.key === "agency");
  const prof = eng.getAxisProfile(agencyAxis);
  assert.equal(prof.isCompatibilist, true);
  assert.match(prof.label, /Bağdaştırıcı/i);

  const fallacy = eng.detectLocalFallacy("Ya özgürlüğü tamamen koruruz ya da toplum tamamen çöker.");
  assert.ok(fallacy && fallacy.detected);
  assert.match(fallacy.name, /Yanlış İkilem/i);
});

test("4. Sonuç ekranı, Argüman Haritası, Filozoflar Arenası ve Birincil Eserler", async () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.state.dialogueMode = "quick";
  await eng.startDialogueFlow(null, "");
  for (const idx of [0, 1, 0]) {
    if (eng.state.currentNode?.options?.length) {
      await eng.handleSelectOption(Math.min(idx, eng.state.currentNode.options.length - 1));
    } else {
      await eng.handleSubmitCustomAnswer("Somut bir örnek olarak dürüstlük ve sorumluluk bağlamı birlikte düşünülmelidir.", []);
    }
  }

  assert.equal(eng.state.view, "result");
  const html = eng.renderResult();
  assert.ok(html.includes("Argüman Haritası"));
  assert.ok(html.includes("Filozoflar Arenası"));
  assert.ok(html.includes("Duruşunla Örtüşen Birincil Eserler"));

  const works = eng.getRelevantCorpusWorks();
  assert.equal(works.length, 3);
  const arena = eng.buildLocalArenaCritiques(eng.computeArchetype());
  assert.equal(arena.length, 4);
});

test("5. Yerel arşiv kaydı ve 30/90/365 gün filtresi", async () => {
  const { exports: eng, storage } = loadSocratestBrowserEngine(repoRoot);
  eng.state.dialogueMode = "quick";
  await eng.startDialogueFlow(null, "");
  for (let i = 0; i < 3; i++) {
    if (eng.state.currentNode?.options?.length) {
      await eng.handleSelectOption(0);
    } else {
      await eng.handleSubmitCustomAnswer("Somut bir örnek olarak dürüstlük ve sorumluluk bağlamı birlikte düşünülmelidir.", []);
    }
  }

  assert.equal(eng.state.savedArchive.length, 1);
  assert.ok(typeof eng.state.savedArchive[0].timestamp === "number");
  assert.ok(storage.get("socratest_archive"));
});

test("6. Anahtarsız çalışma ve Worker API güvenlik sözleşmesi (/api/socratest)", async () => {
  const api = await loadWorkerApi();

  // Health check without API key
  const getRes = await api.onRequestGet({ env: {} });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get("X-Content-Type-Options"), "nosniff");
  const getBody = await getRes.json();
  assert.equal(getBody.ok, true);
  assert.equal(getBody.configured, false);
  assert.equal(getBody.rateLimit.store, "memory");

  // POST without API key must return 503 with fallback: true
  const postRes = await api.onRequestPost({
    request: new Request("https://socratest.example/api/socratest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.10" },
      body: JSON.stringify({ stage: 1, dialogueMode: "classic" })
    }),
    env: {}
  });
  assert.equal(postRes.status, 503);
  const postBody = await postRes.json();
  assert.equal(postBody.fallback, true);

  // Oversized payload rejected before Gemini
  const hugeRes = await api.onRequestPost({
    request: new Request("https://socratest.example/api/socratest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.11" },
      body: JSON.stringify({ stage: 1, customTopic: "x".repeat(20000) })
    }),
    env: { GEMINI_API_KEY: "test-key" }
  });
  assert.equal(hugeRes.status, 413);
});

test("7. 32 vakalık Türkçe regresyon seti ve schema v1 rapor üretimi", async () => {
  const report = await runEvaluation({ live: false });
  assert.equal(report.schema, 1);
  assert.equal(report.dataset, "tr-v014");
  assert.equal(report.summary.total, 32);
  assert.equal(report.summary.localFallbacks, 32);
  assert.ok(typeof report.summary.contradiction.falsePositiveRate === "number");
});

test("8. Sprint 4: Serbest yanıt önerme taslağı onay öncesi kaydedilmez, onay sonrası çelişki/bağlam ipucu üretir", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  const d1 = eng.buildOmegaPropositionDraft("İş görüşmesinde aday konuşmuştur.");
  const d2 = eng.buildOmegaPropositionDraft("Evde aday konuşmamıştır.");

  // Taslak çıkarımı onay olmadan confirmedPropositions'a eklenmez
  assert.equal(eng.state.confirmedPropositions.length, 0);
  assert.equal(d1.quote, "İş görüşmesinde aday konuşmuştur.");
  assert.equal(d1.negated, false);
  assert.equal(d2.negated, true);

  // Kullanıcı onayından sonra bağlam farkı ipucu üretilir (yanlış çelişki değil)
  const confirmed = [
    { ...d1, atom: "aday_konuşur", scope: "iş görüşmesi", status: "user_confirmed" },
    { ...d2, atom: "aday_konuşur", scope: "ev", status: "user_confirmed" }
  ];
  const findings = eng.evaluateConfirmedPropositions(confirmed);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].type, "context_difference");
});

test("9. Öncelik 1: Aynı bağlamda konuştu/konuşmadı çelişki, farklı bağlamda (görüşme vs sınav) bağlam farkı üretir", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  const a1 = eng.buildOmegaPropositionDraft("İş görüşmesinde konuştu.");
  const a2 = eng.buildOmegaPropositionDraft("İş görüşmesinde konuşmadı.");
  const sameCtx = eng.evaluateConfirmedPropositions([
    { ...a1, id: "p1", status: "user_confirmed" },
    { ...a2, id: "p2", status: "user_confirmed" }
  ]);
  assert.equal(sameCtx.length, 1);
  assert.equal(sameCtx[0].type, "contradicts");
  assert.equal(sameCtx[0].propA.quote, "İş görüşmesinde konuştu.");
  assert.equal(sameCtx[0].propB.quote, "İş görüşmesinde konuşmadı.");
  assert.ok(sameCtx[0].rationale.includes("aynı bağlamda"));

  const b2 = eng.buildOmegaPropositionDraft("Sınavda konuşmadı.");
  const diffCtx = eng.evaluateConfirmedPropositions([
    { ...a1, id: "p1", status: "user_confirmed" },
    { ...b2, id: "p3", status: "user_confirmed" }
  ]);
  assert.equal(diffCtx.length, 1);
  assert.equal(diffCtx[0].type, "context_difference");
  assert.ok(diffCtx[0].rationale.includes("çelişki sayılmaz"));
});

test("10. Öncelik 2: İki cümleli serbest yanıt Netleştirme panelinde iki ayrı iddiaya ayrılır", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  const drafts = eng.buildOmegaClaimDrafts("İnsan, sonuçlarını öngörebildiği seçimlerden sorumludur. Baskı altındaysa sorumluluğu azalır.");
  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].scope, "genel");
  assert.equal(drafts[1].scope, "baskı altında");
});

test("11. Öncelik 3: Alıntı kaynakları eşleşen filozoflarla ezilmez ve tüm birincil eserlerin okunabilir bağlantısı vardır", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.state.aiMatchedPhilosophers = [
    { id: "spinoza", name: "Baruch Spinoza", era: "17. yy" },
    { id: "jonas", name: "Hans Jonas", era: "20. yy" }
  ];
  eng.state.vectors = { epistemology: 10, ethics: 15, agency: 30, ontology: 20, society: 55, meaning: 35 };
  const arch = eng.computeArchetype();
  assert.equal(arch.id, "aristotelian");
  assert.ok(arch.quoteAuthor.includes("Will Durant"));
  assert.ok(arch.quoteWork.includes("The Story of Philosophy"));
  assert.ok(!arch.quoteAuthor.includes("Spinoza"));
  assert.ok(eng.PHILOSOPHICAL_CORPUS.every(w => typeof w.url === "string" && w.url.startsWith("https://")));
});
