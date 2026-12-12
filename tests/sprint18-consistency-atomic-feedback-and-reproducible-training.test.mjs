import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";
import { buildPortraitEvidence } from "../src/experience/portrait-evidence.js";
import { detectLongRangeTension } from "../src/strategy/dialectical-tension.js";
import { inferTopicBucket, BASE_SADE_BRAIN_MODEL } from "../src/strategy/sade-brain-model.js";
import {
  createEmptySadeExperienceStore,
  recordSadeMoveSignal
} from "../src/strategy/sade-experience-store.js";
import { handleSadeBrainRequest } from "../src/server/sade-brain-api.js";
import { trainSadeBrainFromRows } from "../learning/train-sade-brain.mjs";
import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("S18-1: Türkçe alt-dizge kaçakları ('beklemiyorum', 'nedenim', 'tamamlayan') sahte aksiyom veya istisna üretmez", () => {
  const { exports: eng } = loadSocratestBrowserEngine(REPO_ROOT);

  const a1 = eng.analyzeLocalCustomAnswer("Yanılmasız bir ölçüm beklemiyorum; açık ölçütler ve itiraz hakkı hataları azaltır.");
  assert.equal(a1.axioms.includes("constructed_meaning"), false, "'beklemiyorum' içindeki 'yorum' constructed_meaning tetiklememeli");
  assert.equal(a1.effects.ontology, 0);
  assert.equal(a1.effects.meaning, 0);

  const a2 = eng.analyzeLocalCustomAnswer("Temel nedenim herkesin katkısının adil görülmesidir.");
  assert.equal(a2.axioms.includes("causal_determinism"), false, "'nedenim' sözcüğü causal_determinism tetiklememeli");
  assert.equal(a2.effects.agency, 0);

  const evidence = buildPortraitEvidence({
    topic: "Adalet ve Emek",
    transcript: [
      { stage: 1, rawText: "Notlar katkıya göre verilmeli, zorluklar da hesaba katılmalıdır.", isCustom: true },
      { stage: 2, rawText: "Bu iki ifade aynı ilkenin birbirini tamamlayan parçalarıdır.", isCustom: true }
    ]
  });
  assert.equal(
    evidence.confirmedUserStatements.some(s => s.hasException),
    false,
    "'tamamlayan' içindeki 'ama' istisna olarak işaretlenmemeli"
  );
});

test("S18-2: Olumsuzlanmış istisna ('hiçbir istisna tanımam') gerilim üretmez; formal contradicts/formal_contradiction köprüsü çalışır", () => {
  const negated = detectLongRangeTension({
    transcript: [
      { stage: 1, rawText: "Yalan söylemek her zaman yanlıştır." }
    ],
    currentAnswer: "Yalan söyleme ilkesine hiçbir istisna tanımam."
  });
  assert.equal(negated, null, "İlkeyi pekiştiren 'hiçbir istisna tanımam' cümlesi principle_exception üretmemeli");

  const formalBridge = detectLongRangeTension({
    transcript: [
      { stage: 1, rawText: "Herkesin her koşulda dürüst olması gerekir." },
      { stage: 2, rawText: "Bazen insanları korumak için dürüstlükten vazgeçilebilir." }
    ],
    formalFindings: [
      {
        type: "contradicts",
        title: "Doğrudan Önerme Çelişkisi",
        sourceQuote: "Herkesin her koşulda dürüst olması gerekir."
      }
    ]
  });
  assert.ok(formalBridge, "Formal motorun ürettiği type:'contradicts' uzun menzilli dedektör tarafından yakalanmalı");
  assert.equal(formalBridge.kind, "formal_tension");
  assert.equal(formalBridge.earlierStage, 1);
});

test("S18-3: Gündelik Türkçe grup çalışması / notlandırma / emek konuları 'justice' bağlamına sınıflanır", () => {
  assert.equal(
    inferTopicBucket({ topic: "Grup çalışmasında notlandırma", answerText: "Ekstra emek veren ödül almalı." }),
    "justice"
  );
});

test("S18-4: Yerel deneyim deposunda aynı signalId ile oy verme, değiştirme ve geri alma tek gösterim sayılır", () => {
  const sigId = "11111111-1111-4111-8111-111111111111";
  let store = createEmptySadeExperienceStore();

  // 1. İlk gösterim
  store = recordSadeMoveSignal(store, {
    signalId: sigId,
    moveType: "assumption_probe",
    toneRegister: "balanced",
    sourceMode: "gemini",
    topicBucket: "justice"
  });
  assert.equal(store.totalInteractions, 1);
  assert.equal(store.moveStats.assumption_probe.shown, 1);
  assert.equal(store.moveStats.assumption_probe.helpful, 0);

  // 2. Yararlı oyu
  store = recordSadeMoveSignal(store, {
    signalId: sigId,
    moveType: "assumption_probe",
    toneRegister: "balanced",
    sourceMode: "gemini",
    topicBucket: "justice",
    feedback: "helpful"
  });
  assert.equal(store.totalInteractions, 1);
  assert.equal(store.moveStats.assumption_probe.shown, 1);
  assert.equal(store.moveStats.assumption_probe.helpful, 1);
  assert.equal(store.moveStats.assumption_probe.notHelpful, 0);

  // 3. Yararlı değil olarak değiştirme
  store = recordSadeMoveSignal(store, {
    signalId: sigId,
    moveType: "assumption_probe",
    toneRegister: "balanced",
    sourceMode: "gemini",
    topicBucket: "justice",
    feedback: "not_helpful"
  });
  assert.equal(store.totalInteractions, 1);
  assert.equal(store.moveStats.assumption_probe.shown, 1);
  assert.equal(store.moveStats.assumption_probe.helpful, 0);
  assert.equal(store.moveStats.assumption_probe.notHelpful, 1);
  assert.equal(store.topicMoveStats.justice.assumption_probe.helpful, 0);
  assert.equal(store.topicMoveStats.justice.assumption_probe.notHelpful, 1);

  // 4. Oy geri alma (feedback: null)
  store = recordSadeMoveSignal(store, {
    signalId: sigId,
    moveType: "assumption_probe",
    toneRegister: "balanced",
    sourceMode: "gemini",
    topicBucket: "justice",
    feedback: null
  });
  assert.equal(store.totalInteractions, 1);
  assert.equal(store.moveStats.assumption_probe.shown, 1);
  assert.equal(store.moveStats.assumption_probe.helpful, 0);
  assert.equal(store.moveStats.assumption_probe.notHelpful, 0);
});

test("S18-5: /api/sade-brain atomik upsert eşzamanlı ilk kayıt + oyu korur ve clearFeedback ile oyu temizler", async () => {
  const db = createLocalSqliteD1("socratest-s18");
  try {
    for (const mig of [
      "migrations/0003_sade_brain_signals.sql",
      "migrations/0004_sade_brain_boundary_and_upsert.sql",
      "migrations/0005_sade_brain_topic_bucket.sql"
    ]) {
      db.applyMigrationFile(path.join(REPO_ROOT, mig));
    }
    const env = { SOCRATEST_DB: db };
    const sigId = "22222222-2222-4222-8222-222222222222";

    const makePost = (body) => new Request("https://socratest.example/api/sade-brain", {
      method: "POST",
      headers: {
        "Origin": "https://socratest.example",
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });

    // Eşzamanlı ilk gösterim + yararlı oyu
    await Promise.all([
      handleSadeBrainRequest(makePost({
        signalId: sigId,
        moveType: "assumption_probe",
        toneRegister: "balanced",
        sourceMode: "gemini",
        feedback: null,
        topicBucket: "justice"
      }), env),
      handleSadeBrainRequest(makePost({
        signalId: sigId,
        moveType: "assumption_probe",
        toneRegister: "balanced",
        sourceMode: "gemini",
        feedback: "helpful",
        topicBucket: "justice"
      }), env)
    ]);

    let queryRes = await db.prepare("SELECT signal_id, feedback, topic_bucket FROM sade_brain_signals").all();
    assert.equal(queryRes.results.length, 1);
    assert.equal(queryRes.results[0].feedback, "helpful", "Eşzamanlı kayıt + oy yarışında oy kaybolmamalı");
    assert.equal(queryRes.results[0].topic_bucket, "justice");

    // Oy geri alma (clearFeedback: true)
    const clearRes = await handleSadeBrainRequest(makePost({
      signalId: sigId,
      moveType: "assumption_probe",
      toneRegister: "balanced",
      sourceMode: "gemini",
      feedback: null,
      clearFeedback: true,
      topicBucket: "justice"
    }), env);
    assert.equal(clearRes.status, 200);
    const clearBody = await clearRes.json();
    assert.equal(clearBody.code, "updated");

    queryRes = await db.prepare("SELECT feedback FROM sade_brain_signals WHERE signal_id = ?").bind(sigId).all();
    assert.equal(queryRes.results[0].feedback, null, "clearFeedback: true veritabanındaki oyu gerçekten NULL yapmalı");
  } finally {
    db.cleanup();
  }
});

test("S18-6: Tekrarlanabilir brain:train aynı tekil sinyallerle iki kez çalıştırılınca sayaç/ağırlık şişirmez", () => {
  const sampleRows = [
    { signal_id: "33333333-3333-4333-8333-333333333301", move_type: "assumption_probe", tone_register: "balanced", topic_bucket: "justice", feedback: "helpful" },
    { signal_id: "33333333-3333-4333-8333-333333333302", move_type: "assumption_probe", tone_register: "balanced", topic_bucket: "justice", feedback: "helpful" },
    { signal_id: "33333333-3333-4333-8333-333333333303", move_type: "assumption_probe", tone_register: "everyday", topic_bucket: "justice", feedback: "helpful" },
    { signal_id: "33333333-3333-4333-8333-333333333304", move_type: "evidence_test", tone_register: "balanced", topic_bucket: "general", feedback: "not_helpful" },
    { signal_id: "33333333-3333-4333-8333-333333333305", move_type: "principle_conflict", tone_register: "philosophical", topic_bucket: "general", feedback: "helpful" },
    // Duplicate of first row in same export
    { signal_id: "33333333-3333-4333-8333-333333333301", move_type: "assumption_probe", tone_register: "balanced", topic_bucket: "justice", feedback: "helpful" }
  ];

  const run1 = trainSadeBrainFromRows(sampleRows, BASE_SADE_BRAIN_MODEL, "2026-12-10T20:00:00Z");
  assert.equal(run1.updated, true);
  assert.equal(run1.validCount, 5);
  assert.equal(run1.duplicateSignalsSkipped, 1);
  assert.equal(run1.model.trainedSignals, 5);
  assert.ok(run1.model.moveWeightsByTopic.justice?.assumption_probe > 0.6);

  // Run a second time on the exact same export against run1.model
  const run2 = trainSadeBrainFromRows(sampleRows, run1.model, "2026-12-10T20:05:00Z");
  assert.equal(run2.model.trainedSignals, 5, "Aynı veri iki kez verildiğinde trainedSignals 5'ten 10'a şişmemeli");
  assert.deepEqual(run2.model.moveWeights, run1.model.moveWeights, "Aynı veride ağırlıklar özdeş kalmalı");
  assert.equal(run2.unchangedDataset, true);
  assert.equal(run2.model.modelVersion, run1.model.modelVersion, "Değişmeyen veri setinde gereksiz sürüm artışı olmamalı");
});

test("S18-7: Oy gönderimi başarısız olduğunda ekran yeniden çizilse bile 'Sunucuya iletilemedi' durumu korunur", () => {
  const htmlSrc = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const dialogueProfileSrc = fs.readFileSync(path.join(REPO_ROOT, "src/ui/dialogue-profile.js"), "utf8");
  assert.ok(
    (htmlSrc + "\n" + dialogueProfileSrc).includes("node.followUpSyncStatus") && (htmlSrc + "\n" + dialogueProfileSrc).includes('syncStatus === "failed"'),
    "renderFollowUpFeedback kalıcı node.followUpSyncStatus durumunu okumalı"
  );
  assert.ok(
    htmlSrc.includes("clearFeedback: isClearing"),
    "changeFollowUpVote oy geri almada clearFeedback: true iletmeli"
  );
});
