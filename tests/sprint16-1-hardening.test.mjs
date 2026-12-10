import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";
import { handleSadeBrainRequest } from "../src/server/sade-brain-api.js";
import { detectLongRangeTension } from "../src/strategy/dialectical-tension.js";
import { buildSocraticMoveBrief } from "../src/strategy/socratic-move-brief.js";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

test("S16.1-1: Konusu ilgisiz iki ifade (matematik vs. insan hayatı) yanlış ilke-istisna gerilimi üretmez", () => {
  const transcript = [
    {
      stage: 1,
      isCustom: true,
      rawText: "Matematikte iki artı iki her zaman dört eder."
    }
  ];
  const tension = detectLongRangeTension({
    transcript,
    currentAnswer: "Ama insan hayatını korumak önemlidir."
  });
  assert.equal(tension, null, "İlgisiz iki konu arasında yanlış gerilim üretilmemeli");
});

test("S16.1-2: İlkenin uygulama usulünü veya denetim mekanizmasını açıklamak çelişki/istisna sayılmaz", () => {
  const transcript = [
    {
      stage: 1,
      isCustom: true,
      rawText: "İfade özgürlüğü her zaman korunmalı, yalnızca somut ve yakın zarar riskinde sınırlandırılmalıdır."
    },
    {
      stage: 2,
      isCustom: true,
      rawText: "Rahatsız edici bir görüş tehlikeli bir çağrıdan ayrılmalıdır."
    }
  ];
  const tension = detectLongRangeTension({
    transcript,
    currentAnswer: "Bu ölçütü bağımsız bir yargı ve şeffaf denetim mekanizması değerlendirmelidir."
  });
  assert.equal(tension, null, "Usul/denetim açıklaması ilke çelişkisi sayılmamalı");
});

test("S16.1-3: Biçimsel çelişki dayanağı körlemesine 1. turu değil, gerçekten ilgili turu seçer", () => {
  const transcript = [
    {
      stage: 1,
      isCustom: true,
      rawText: "Sabahları kahve içmeyi severim."
    },
    {
      stage: 2,
      isCustom: true,
      rawText: "Yalan söylemek her zaman yanlıştır."
    }
  ];
  const tension = detectLongRangeTension({
    transcript,
    currentAnswer: "Bazen yalan söylemek doğrudur.",
    formalFindings: [
      {
        kind: "direct_contradiction",
        title: "Yalan Söyleme Çelişkisi",
        sourceQuote: "Yalan söylemek her zaman yanlıştır."
      }
    ]
  });
  assert.ok(tension);
  assert.equal(tension.kind, "formal_tension");
  assert.equal(tension.earlierStage, 2, "İlgisiz 1. tur yerine 2. tur seçilmeli");
  assert.match(tension.earlierQuote, /Yalan söylemek/u);
});

test("S16.1-4: 0003 + 0004 gerçek SQLite şeması boundary_confrontation kabul eder ve oy değişikliğini tek satırda günceller", async () => {
  const db = createLocalSqliteD1("socratest-s16-1");
  try {
  db.applyMigrationFile(path.join(ROOT, "migrations/0003_sade_brain_signals.sql"));
  db.applyMigrationFile(path.join(ROOT, "migrations/0004_sade_brain_boundary_and_upsert.sql"));

  const signalId = "123e4567-e89b-42d3-a456-426614174111";
  const makeReq = (body) => new Request("https://socratest.alperkaraca.workers.dev/api/sade-brain", {
    method: "POST",
    headers: {
      "Origin": "https://socratest.alperkaraca.workers.dev",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  // 1. Insert boundary_confrontation with helpful vote
  const res1 = await handleSadeBrainRequest(makeReq({
    signalId,
    moveType: "boundary_confrontation",
    toneRegister: "philosophical",
    sourceMode: "gemini",
    guidedPreference: "deep",
    feedback: "helpful"
  }), { SOCRATEST_DB: db });
  assert.equal(res1.status, 201);
  const body1 = await res1.json();
  assert.equal(body1.code, "recorded");

  // 2. Change vote on the same signalId -> updates existing row instead of duplicating
  const res2 = await handleSadeBrainRequest(makeReq({
    signalId,
    moveType: "boundary_confrontation",
    toneRegister: "philosophical",
    sourceMode: "gemini",
    guidedPreference: "deep",
    feedback: "not_helpful"
  }), { SOCRATEST_DB: db });
  assert.equal(res2.status, 200);
  const body2 = await res2.json();
  assert.equal(body2.code, "updated");

  const rows = await db.prepare("SELECT signal_id, move_type, feedback FROM sade_brain_signals").all();
  assert.equal(rows.results.length, 1, "Oy değişikliği ikinci satır oluşturmamalı");
  assert.equal(rows.results[0].move_type, "boundary_confrontation");
  assert.equal(rows.results[0].feedback, "not_helpful");
  } finally {
    if (typeof db.cleanup === 'function') db.cleanup();
  }
});

test("S16.1-5: Global SADE beyin ağırlıkları (scoreMoveWithBrain) gerçek hamle seçimini değiştirir", () => {
  const answerText = "Toplumsal güven, adalet, özgürlük ve bireysel sorumluluk birlikte dengelenmelidir.";
  const modelPreferEvidence = {
    modelVersion: "sade-brain-test-A",
    moveWeights: {
      assumption_probe: 0.40,
      principle_conflict: 0.42,
      consequence_tradeoff: 0.41,
      evidence_test: 0.91
    }
  };
  const modelPreferPrinciple = {
    modelVersion: "sade-brain-test-B",
    moveWeights: {
      assumption_probe: 0.40,
      principle_conflict: 0.92,
      consequence_tradeoff: 0.41,
      evidence_test: 0.43
    }
  };

  const briefA = buildSocraticMoveBrief({ answerText, brainModel: modelPreferEvidence });
  const briefB = buildSocraticMoveBrief({ answerText, brainModel: modelPreferPrinciple });

  assert.equal(briefA.moveType, "evidence_test");
  assert.equal(briefB.moveType, "principle_conflict");
  assert.equal(briefA.brainDecision.modelVersion, "sade-brain-test-A");
  assert.equal(briefB.brainDecision.modelVersion, "sade-brain-test-B");
});

test("S16.1-6: Ana ekran gizlilik açıklaması Hibrit/Yerel ayrımını dürüstçe gösterir ve derinleşme sayacı 'Ek Derinleşme Turu' yazar", async () => {
  const loaded = await loadSocratestBrowserEngine(ROOT, {
    fetch: async () => ({ ok: false, status: 500, json: async () => ({}) })
  });
  const eng = loaded.exports;

  // Hybrid mode welcome text
  eng.setPrivacyMode("hybrid");
  const hybridWelcome = eng.renderWelcome();
  assert.match(hybridWelcome, /Hibrit mod: soru ve portre için yapay zekâ servisine iletilir/u);

  // Full local mode welcome text
  eng.setPrivacyMode("full_local");
  const localWelcome = eng.renderWelcome();
  assert.match(localWelcome, /Yerel mod: yanıtların yalnızca bu tarayıcıda işlenir/u);

  // Extra deepening turn counter should say "Ek Derinleşme Turu" instead of "Soru 4 / 3"
  eng.state.guidedDialogue = true;
  eng.state.dialogueMode = "quick";
  eng.state.adaptiveDeepeningUsed = true;
  eng.state.adaptiveBonusStages = 1;
  eng.state.stage = 4;
  eng.state.currentNode = {
    tag: "DERİNLEŞME TURU · SINIR SINAMASI",
    question: "Bu sınırı tam olarak nereye koyuyorsun?",
    options: []
  };
  const dialogueHtml = eng.renderDialogue();
  assert.match(dialogueHtml, /Ek Derinleşme Turu/u);
  assert.doesNotMatch(dialogueHtml, /Soru 4 \/ 3/u);
});
