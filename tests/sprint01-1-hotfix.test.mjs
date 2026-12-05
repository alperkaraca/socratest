import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import { onRequestGet, onRequestPost } from "../functions/api/socratest.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function makeGeminiNodeResponse(optionsCount = 3) {
  const baseOptions = [
    {
      label: "Hakikat her zaman önceliklidir.",
      sub: "Yanılsama içinde huzur gerçek değildir.",
      effects: { epistemology: 18, ethics: 8, agency: 0, ontology: 12, society: 0, meaning: 8 },
      axioms: ["truth_above_comfort"]
    },
    {
      label: "İnsanın esenliği çıplak gerçekten önemlidir.",
      sub: "Yıkıcı bir gerçek yaşamı sarsar.",
      effects: { epistemology: -10, ethics: -14, agency: 0, ontology: -6, society: 8, meaning: -8 },
      axioms: ["comfort_over_harsh_truth"]
    },
    {
      label: "Hakikat bağlama ve şefkate göre sunulmalıdır.",
      sub: "Üslup ve zamanlama gerçeğin parçasıdır.",
      effects: { epistemology: 6, ethics: 6, agency: 4, ontology: 0, society: 10, meaning: 4 },
      axioms: ["skeptical_humility"]
    },
    {
      label: "İki ilke koşullu bir sentezde uzlaştırılabilir.",
      sub: "Zamanlama ve dürüstlük birlikte korunur.",
      effects: { epistemology: 10, ethics: 10, agency: 8, ontology: 4, society: 6, meaning: 6 },
      axioms: ["universal_moral_law"]
    }
  ];
  return Response.json({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            themeKey: "socratest-final-test",
            tag: "SORU · MAİOTİK SENTEZ",
            reflection: "Görüşlerin netleşti.",
            question: "Bu iki ilke arasında nasıl bir sentez kurarsın?",
            context: "Son aşama değerlendirmesi.",
            answerAnalysis: {
              effects: { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 },
              axioms: [],
              fallacyCheck: { detected: false, name: "", explanation: "" }
            },
            options: baseOptions.slice(0, optionsCount)
          })
        }]
      }
    }]
  });
}

test("H01-1 & 2. SADE çelişkileri computeConsistencyReport'a yansır, iki kez cezalandırılmaz ve bağlam farkı çelişki sayılmaz", async () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.state.engineMode = "local";
  await eng.startDialogueFlow(eng.OPENING_DILEMMAS[0]);

  const baseline = eng.computeConsistencyReport();
  assert.equal(baseline.isHeuristic, true);
  assert.equal(baseline.formalContradictionCount, 0);

  // Add context_difference (different scope) -> must NOT reduce score as logical failure
  eng.sade.accept(eng.sade.draftSingle("İş görüşmesinde konuştu."), "İş görüşmesinde konuştu.", "local");
  eng.sade.accept(eng.sade.draftSingle("Sınavda konuşmadı."), "Sınavda konuşmadı.", "local");
  eng.syncSadeState();
  const afterContextDiff = eng.computeConsistencyReport();
  assert.equal(afterContextDiff.formalContradictionCount, 0);
  assert.equal(afterContextDiff.contextualNuanceCount, 1);
  assert.equal(afterContextDiff.score, baseline.score, "Bağlam farkı mantıksal başarısızlık olarak cezalandırılmamalı");

  // Add verified SADE contradiction -> reflected once, NOT double-penalized
  eng.sade.clear();
  eng.sade.accept(eng.sade.draftSingle("Ali toplantıda konuştu."), "Ali toplantıda konuştu.", "local");
  eng.sade.accept(eng.sade.draftSingle("Ali aynı toplantıda konuşmadı."), "Ali aynı toplantıda konuşmadı.", "local");
  eng.syncSadeState();
  const afterFormal = eng.computeConsistencyReport();
  assert.equal(afterFormal.formalContradictionCount, 1);
  assert.equal(afterFormal.logicalCount, 1);
  assert.ok(afterFormal.score < baseline.score, "Doğrulanmış SADE çelişkisi rapora yansımalı");

  // Both fromSade and overlapping legacy logical_contradiction must NOT double-penalize when SADE already has a verified formal contradiction
  eng.state.tensionsDetected.push({ id: "dup_sade", fromSade: true, taxonomy: "logical_contradiction", severity: 0.9 });
  eng.state.tensionsDetected.push({ id: "legacy_overlap", taxonomy: "logical_contradiction", severity: 0.9 });
  const afterDup = eng.computeConsistencyReport();
  assert.equal(afterDup.score, afterFormal.score, "Aynı çelişki SADE + legacy üzerinden iki kez cezalandırılmamalı");
  assert.equal(afterDup.logicalCount, 1);
  assert.equal(afterDup.formalReport.isFormal, true);
  assert.equal(afterDup.formalReport.verifiedContradictions, 1);
  assert.equal(afterDup.heuristicReport.isHeuristic, true);
  assert.equal(afterDup.heuristicReport.axiomLogicalCount, 1);
});

test("H01-3 & 4. Gerçek serbest yanıt akışı otomatik taslak açar, onaysız önerme çıkarıma girmez ve metin değişimi eski taslağı korur", async () => {
  const { exports: eng, document } = loadSocratestBrowserEngine(repoRoot);
  eng.state.engineMode = "local";
  await eng.startDialogueFlow(eng.OPENING_DILEMMAS[0]);

  const text = "İnsan seçimlerden sorumludur.";
  eng.handleCustomAnswerIntent(text);
  assert.ok(eng.state.pendingOmegaDraft, "Yanıtla/Enter akışı otomatik taslak açmalı");
  assert.equal(eng.state.pendingOmegaDraft.rawText, text);
  assert.equal(eng.state.confirmedPropositions.length, 0, "Onay öncesi SADE'ye önerme eklenmemeli");

  // Simulate user editing text after draft opened -> stale draft guard must refresh instead of confirming stale draft
  const fakeInput = { id: "customAnswerInput", tagName: "TEXTAREA", value: "Ali toplantıda konuştu.", focus() {}, addEventListener() {} };
  const origGetById = document.getElementById;
  document.getElementById = (id) => (id === "customAnswerInput" ? fakeInput : origGetById.call(document, id));
  try {
    eng.confirmOmegaDraftAndSubmit();
    assert.ok(eng.state.pendingOmegaDraft, "Metin değiştiğinde eski taslak onaylanmamalı, taslak yenilenmeli");
    assert.equal(eng.state.pendingOmegaDraft.rawText, "Ali toplantıda konuştu.");
    assert.equal(eng.state.confirmedPropositions.length, 0);

    // User completely clears the textarea after draft creation -> confirming MUST cancel old draft, never accept it
    fakeInput.value = "   ";
    eng.confirmOmegaDraftAndSubmit();
    assert.equal(eng.state.pendingOmegaDraft, null, "Metin tamamen silindiğinde eski taslak iptal edilmeli");
    assert.equal(eng.state.confirmedPropositions.length, 0, "Silinen metnin eski taslağı onaylanmamalı");

    // Re-open draft for valid text and choose 'Biçimsel Analiz Olmadan Gönder'
    fakeInput.value = "Ali toplantıda konuştu.";
    eng.openOmegaDraftPreview("Ali toplantıda konuştu.");
    // User chooses 'Biçimsel Analiz Olmadan Gönder' -> submits without adding unconfirmed proposition to SADE
    eng.submitCustomWithoutFormal();
    assert.equal(eng.state.pendingOmegaDraft, null);
    assert.equal(eng.state.confirmedPropositions.length, 0, "Biçimsel analiz atlandığında SADE boş kalmalı");
    assert.equal(eng.state.transcript.length, 1);
  } finally {
    document.getElementById = origGetById;
  }
});

test("H01-5. Önerme onayından sonra geri alma (handleStepBack) önermeleri, çıkarımları ve grafı temizce geri yükler", async () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.state.engineMode = "local";
  await eng.startDialogueFlow(eng.OPENING_DILEMMAS[0]);
  assert.equal(eng.state.confirmedPropositions.length, 0);
  assert.equal(eng.state.stage, 1);

  // Open draft & confirm via real workflow
  eng.openOmegaDraftPreview("Ali toplantıda konuştu.");
  eng.confirmOmegaDraftAndSubmit();
  // Wait microtasks for async handleSubmitCustomAnswer
  await new Promise(r => setTimeout(r, 20));
  assert.equal(eng.state.stage, 2);
  assert.equal(eng.state.confirmedPropositions.length, 1);
  assert.equal(eng.state.transcript.length, 1);

  // Undo -> must revert BOTH stage/transcript AND the confirmed proposition accepted in step 1!
  eng.handleStepBack();
  assert.equal(eng.state.stage, 1);
  assert.equal(eng.state.transcript.length, 0);
  assert.equal(eng.state.confirmedPropositions.length, 0, "Geri alma onaylanan önermeyi de temizlemeli");
  assert.equal(eng.state.sadeGraph.nodes.length, 0);
});

test("H01-6 & 7. Çoklu önerme kabulü atomiktir; 24 önerme sınırı, uzun atom ve farklı boşluklar güvenle yönetilir", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  eng.sade.clear();

  // Atomic rollback: 1st valid, 2nd invalid -> 0 committed
  assert.throws(() => {
    eng.sade.acceptMany([
      { draft: eng.sade.draftSingle("Ali toplantıda konuştu."), source: "Ali toplantıda konuştu.", origin: "local" },
      { draft: { kind: "rule", modality: "descriptive", negated: false, quote: "Bozuk", statement: "Bozuk", scope: "genel", atom: "x", conditions: [], exceptions: [], reasons: [], values: [] }, source: "Bozuk", origin: "local" }
    ]);
  });
  assert.equal(eng.sade.analyze().propositions.length, 0, "Hata durumunda oturum yarım güncellenmemeli");

  // Unusual whitespace (NBSP, tabs, CRLF) & long sentence handled safely
  const weirdText = "Ali\u00A0\ttoplantıda\r\nkonuştu.";
  const weirdDraft = eng.sade.draftSingle(weirdText);
  const { record } = eng.sade.accept(weirdDraft, weirdText, "local");
  assert.equal(record.atom, "ali_konuş");

  const longSentence = "İnsan " + "çokuzunbirkelime".repeat(12) + " sorumludur.";
  const longDraft = eng.sade.draftSingle(longSentence);
  assert.ok(longDraft.atom.length <= 84, "Uzun atom güvenli uzunlukta kırpılmalı");

  // Fill up to 24 propositions limit, then verify 25th fails cleanly without corrupting session
  eng.sade.clear();
  for (let i = 1; i <= 24; i++) {
    const txt = `Önerme${i} evde çalıştı.`;
    eng.sade.accept(eng.sade.draftSingle(txt), txt, "local");
  }
  assert.equal(eng.sade.analyze().propositions.length, 24);
  assert.throws(() => {
    eng.sade.acceptMany([
      { draft: eng.sade.draftSingle("Önerme25 evde çalıştı."), source: "Önerme25 evde çalıştı.", origin: "local" }
    ]);
  }, /24/);
  assert.equal(eng.sade.analyze().propositions.length, 24, "24 sınırı aşımında oturum bozulmamalı");
});

test("H01-8. Muhafazakâr yerel ayrıştırıcı olumsuz koşul, varsayım, soru, alıntı, epistemik belirsizlik, gelecek/olasılık ve niceleyicileri unformalized işaretler", () => {
  const { exports: eng } = loadSocratestBrowserEngine(repoRoot);
  const trickyCases = [
    ["Eğer yağmur yağmazsa dışarı çıkarız.", "negative_condition"],
    ["Eğer insan özgür değil ise sorumlu değildir.", "negative_condition"],
    ["Varsayalım herkes dürüst olsaydı toplum değişirdi.", "hypothetical"],
    ["İnsan gerçekten özgür müdür?", "question"],
    ["Socrates dedi ki erdem bilgidir.", "quotation"],
    ["Sanırım insan özgürdür.", "epistemic_uncertainty"],
    ["Gelecekte yapay zekâ bilinç kazanabilir.", "future_or_possibility"],
    ["Bütün insanlar özgürdür.", "quantifier"]
  ];

  for (const [text] of trickyCases) {
    const d = eng.sade.draftSingle(text);
    assert.equal(d.kind, "unformalized", `Yanlış biçimselleştirme: "${text}" -> kind=${d.kind}`);
    assert.equal(d.atom, "", `unformalized önermenin atomu boş olmalı: "${text}"`);
  }

  // Negative condition must NEVER trigger false Modus Ponens
  eng.sade.clear();
  const negRule = eng.sade.draftSingle("Eğer yağmur yağmaz ise piknik yapılır.");
  const rainFact = eng.sade.draftSingle("Yağmur yağdı.");
  eng.sade.accept(negRule, negRule.quote, "local");
  eng.sade.accept(rainFact, rainFact.quote, "local");
  const { derived } = eng.sade.analyze();
  assert.equal(derived.length, 0, "Olumsuz koşul yanlış Modus Ponens çıkarımı üretmemeli");
});

test("H01-9. Turnstile doğrulama akışı (GET siteKey, fail-closed, geçerli token kabulü, frontend token aktarımı)", async () => {
  // GET exposes public sitekey only (never secret)
  const getRes = await onRequestGet({
    env: { TURNSTILE_SECRET_KEY: "secret-never-expose", TURNSTILE_SITE_KEY: "0x4AAAAAAA_public_key" }
  });
  const getBody = await getRes.json();
  assert.equal(getBody.turnstileEnabled, true);
  assert.equal(getBody.turnstileSiteKey, "0x4AAAAAAA_public_key");
  assert.equal(JSON.stringify(getBody).includes("secret-never-expose"), false);

  // Missing token -> 403
  const missingTok = await onRequestPost({
    request: new Request("https://socratest.example/api/socratest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.71" },
      body: JSON.stringify({ stage: 1, dialogueMode: "classic" })
    }),
    env: { GEMINI_API_KEY: "test-key", TURNSTILE_SECRET_KEY: "secret-ts" }
  });
  assert.equal(missingTok.status, 403);

  // Valid token verified -> succeeds
  const validTok = await onRequestPost({
    request: new Request("https://socratest.example/api/socratest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": "198.51.100.72" },
      body: JSON.stringify({ stage: 1, dialogueMode: "classic", turnstileToken: "valid-token-123" })
    }),
    env: { GEMINI_API_KEY: "test-key", TURNSTILE_SECRET_KEY: "secret-ts" },
    _fetch: async (url) => {
      if (String(url).includes("turnstile")) {
        return Response.json({ success: true });
      }
      return makeGeminiNodeResponse(3);
    }
  });
  assert.equal(validTok.status, 200);

  // Frontend single-use Turnstile token renewal & concurrency serialization (no token reuse across parallel requests)
  const { exports: eng, window: win } = loadSocratestBrowserEngine(repoRoot);
  eng.state.turnstileEnabled = true;
  eng.state.turnstileSiteKey = "0x4AAAAAAA_public_key";
  let issued = 0;
  let resetCalls = 0;
  let storedCallback = null;
  win.turnstile = {
    render(_host, opts) {
      storedCallback = opts.callback;
      return "wid_1";
    },
    reset(wid) {
      assert.equal(wid, "wid_1");
      resetCalls += 1;
    },
    execute(wid) {
      assert.equal(wid, "wid_1");
      const nextTok = `single-use-token-${++issued}`;
      setTimeout(() => storedCallback && storedCallback(nextTok), 5);
    }
  };

  // Fire two concurrent token requests -> must serialize and receive two distinct single-use tokens
  const [p1, p2] = await Promise.all([
    eng.getTurnstileTokenPayload(),
    eng.getTurnstileTokenPayload()
  ]);
  assert.equal(p1.turnstileToken, "single-use-token-1");
  assert.equal(p2.turnstileToken, "single-use-token-2");
  assert.notEqual(p1.turnstileToken, p2.turnstileToken, "Eşzamanlı istekler aynı Turnstile tokenını paylaşmamalı");
  assert.equal(eng.state.turnstileWidgetId, "wid_1");
  assert.ok(resetCalls >= 2, "Her yeni istek öncesi widget reset edilmeli");
});

test("H01-10. Final aşamasında eksik seçenek sayısı (4 yerine 2 veya 3) sunucu tarafında reddedilir", async () => {
  const finalStages = [
    ["quick", 3],
    ["classic", 5],
    ["devils_advocate", 7]
  ];

  for (const [mode, stage] of finalStages) {
    // 3 options on final stage (requires 4) -> rejected with 502 gemini_schema
    const badRes = await onRequestPost({
      request: new Request("https://socratest.example/api/socratest", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": `198.51.100.${80 + stage}` },
        body: JSON.stringify({ stage, dialogueMode: mode })
      }),
      env: { GEMINI_API_KEY: "test-key" },
      _fetch: async () => makeGeminiNodeResponse(3)
    });
    assert.equal(badRes.status, 502, `${mode} final aşaması (${stage}) 3 seçenekle reddedilmeli`);
    const badBody = await badRes.json();
    assert.equal(badBody.ok, false);

    // 4 options on final stage -> accepted with 200
    const okRes = await onRequestPost({
      request: new Request("https://socratest.example/api/socratest", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": `198.51.100.${90 + stage}` },
        body: JSON.stringify({ stage, dialogueMode: mode })
      }),
      env: { GEMINI_API_KEY: "test-key" },
      _fetch: async () => makeGeminiNodeResponse(4)
    });
    assert.equal(okRes.status, 200, `${mode} final aşaması (${stage}) 4 seçenekle kabul edilmeli`);
    const okBody = await okRes.json();
    assert.equal(okBody.ok, true);
    assert.equal(okBody.node.options.length, 4);
  }
});

test("H01-11. .assetsignore hassas dosyaları, testleri ve veri setlerini engellerken src/ ES modüllerini korur", () => {
  const raw = fs.readFileSync(path.join(repoRoot, ".assetsignore"), "utf8");
  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#"));
  const mustExclude = [
    "tests/",
    "datasets/",
    "evaluation/",
    "learning/",
    ".github/",
    "package.json",
    "package-lock.json",
    ".dev.vars",
    ".env",
    "functions/"
  ];
  for (const item of mustExclude) {
    assert.ok(lines.includes(item), `.assetsignore içinde zorunlu dışlama eksik: ${item}`);
  }
  assert.equal(lines.includes("src/"), false, "src/ dizini tarayıcı ES Modules sunumu için dışlanmamalı");
});

test("H01-12. index.html içindeki tüm ES Module importları browser-engine.js tarafından gerçekten dışa aktarılır ve DOMContentLoaded güvenli başlatılır", async () => {
  const html = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");
  const impMatch = html.match(/import\s*\{([\s\S]*?)\}\s*from\s*["']\.\/src\/adapters\/browser-engine\.js["']/);
  assert.ok(impMatch, "index.html içinde browser-engine.js ES Module importu bulunamadı");
  const mod = await import("../src/adapters/browser-engine.js");
  const names = impMatch[1]
    .split(",")
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => s.split(/\s+as\s+/)[0].trim());
  for (const name of names) {
    assert.ok(name in mod, `Eksik ES Module export: browser-engine.js '${name}' dışa aktarmıyor`);
  }
  assert.ok(html.includes('document.readyState === "loading"'), "ES Module DOMContentLoaded yarış koruması eksik");
});
