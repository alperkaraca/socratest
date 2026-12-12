import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SADE_BRAIN_MODEL,
  VALID_TOPIC_BUCKETS,
  inferTopicBucket,
  validateSadeBrainSignal,
  scoreMoveWithBrain
} from "../src/strategy/sade-brain-model.js";
import {
  createEmptySadeExperienceStore,
  recordSadeMoveSignal
} from "../src/strategy/sade-experience-store.js";
import { buildSocraticMoveBrief } from "../src/strategy/socratic-move-brief.js";
import { trainSadeBrainFromRows } from "../learning/train-sade-brain.mjs";
import { handleSadeBrainRequest } from "../src/server/sade-brain-api.js";
import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";
import { loadSocratestBrowserEngine } from "../evaluation/load-engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

test("S17-1: inferTopicBucket ve validateSadeBrainSignal metinsiz konu bağlamlarını deterministik sınıflar", () => {
  assert.equal(inferTopicBucket({ topic: "İfade özgürlüğü ve sansür sınırları" }), "freedom");
  assert.equal(inferTopicBucket({ topic: "Yapay zekâ ve özgür irade" }), "ai_will");
  assert.equal(inferTopicBucket({ topic: "Devlet, hukuk ve toplumsal adalet" }), "justice");
  assert.equal(inferTopicBucket({ topic: "Bilgi, kanıt ve nesnel hakikat" }), "epistemology");
  assert.equal(inferTopicBucket({ topic: "Yaşamın anlamı ve varoluş" }), "meaning");
  assert.equal(inferTopicBucket({ topic: "Ahlaki ödev, vicdan ve zarar" }), "ethics");
  assert.equal(inferTopicBucket({ topic: "Rastgele günlük bir sohbet" }), "general");

  const valid = validateSadeBrainSignal({
    signalId: "11111111-2222-4333-8444-555555555555",
    moveType: "principle_conflict",
    toneRegister: "balanced",
    sourceMode: "gemini",
    guidedPreference: "deep",
    feedback: "helpful",
    topicBucket: "freedom"
  });
  assert.equal(valid?.topicBucket, "freedom");

  const defaulted = validateSadeBrainSignal({
    signalId: "11111111-2222-4333-8444-555555555556",
    moveType: "assumption_probe",
    toneRegister: "everyday",
    sourceMode: "local"
  });
  assert.equal(defaulted?.topicBucket, "general");

  const rejected = validateSadeBrainSignal({
    signalId: "11111111-2222-4333-8444-555555555557",
    moveType: "assumption_probe",
    toneRegister: "everyday",
    sourceMode: "local",
    topicBucket: "raw user sentence"
  });
  assert.equal(rejected, null);
  assert.ok(VALID_TOPIC_BUCKETS.includes("freedom"));
});

test("S17-2: trainSadeBrainFromRows konu bazlı moveWeightsByTopic öğrenir ve --minor sürüm artışını destekler", () => {
  const rows = [
    // freedom -> principle_conflict strongly helpful (4 signals)
    { move_type: "principle_conflict", tone_register: "balanced", feedback: "helpful", topic_bucket: "freedom" },
    { move_type: "principle_conflict", tone_register: "balanced", feedback: "helpful", topic_bucket: "freedom" },
    { move_type: "principle_conflict", tone_register: "philosophical", feedback: "helpful", topic_bucket: "freedom" },
    { move_type: "principle_conflict", tone_register: "balanced", feedback: "helpful", topic_bucket: "freedom" },
    // ethics -> consequence_tradeoff strongly helpful (4 signals)
    { move_type: "consequence_tradeoff", tone_register: "everyday", feedback: "helpful", topic_bucket: "ethics" },
    { move_type: "consequence_tradeoff", tone_register: "everyday", feedback: "helpful", topic_bucket: "ethics" },
    { move_type: "consequence_tradeoff", tone_register: "balanced", feedback: "helpful", topic_bucket: "ethics" },
    { move_type: "consequence_tradeoff", tone_register: "balanced", feedback: "helpful", topic_bucket: "ethics" },
    // sparse bucket (< 3 signals) should NOT create noisy contextual entry
    { move_type: "evidence_test", tone_register: "balanced", feedback: "helpful", topic_bucket: "epistemology" },
    { move_type: "evidence_test", tone_register: "balanced", feedback: "helpful", topic_bucket: "epistemology" }
  ];

  const baseModel = { ...SADE_BRAIN_MODEL, modelVersion: "sade-brain-v1.0.0", trainedSignals: 0 };
  const trained = trainSadeBrainFromRows(rows, baseModel, "2026-12-10T20:15:00Z", { bump: "minor" });
  assert.equal(trained.updated, true);
  assert.equal(trained.model.modelVersion, "sade-brain-v1.1.0");
  assert.equal(trained.contextualTopicCount, 2);
  assert.ok(typeof trained.model.moveWeightsByTopic.freedom?.principle_conflict === "number");
  assert.ok(typeof trained.model.moveWeightsByTopic.ethics?.consequence_tradeoff === "number");
  assert.equal(trained.model.moveWeightsByTopic.epistemology, undefined);
});

test("S17-3: scoreMoveWithBrain ve buildSocraticMoveBrief konu bağlamına göre farklı hamleleri öne çıkarır", () => {
  const contextualModel = {
    ...SADE_BRAIN_MODEL,
    modelVersion: "sade-brain-v1.1.0",
    moveWeightsByTopic: {
      freedom: { principle_conflict: 0.88, assumption_probe: 0.45 },
      ethics: { consequence_tradeoff: 0.89, assumption_probe: 0.44 }
    }
  };

  let localStore = createEmptySadeExperienceStore();
  localStore = recordSadeMoveSignal(localStore, {
    moveType: "principle_conflict",
    toneRegister: "balanced",
    sourceMode: "gemini",
    feedback: "helpful",
    topicBucket: "freedom"
  });
  localStore = recordSadeMoveSignal(localStore, {
    moveType: "principle_conflict",
    toneRegister: "balanced",
    sourceMode: "gemini",
    feedback: "helpful",
    topicBucket: "freedom"
  });

  const freedomBrief = buildSocraticMoveBrief({
    answerText: "İfade özgürlüğü konusunda herkes konuşabilmeli ve sansür olmamalı.",
    customTopic: "İfade özgürlüğü ve sansür",
    experienceStore: localStore,
    brainModel: contextualModel
  });
  assert.equal(freedomBrief.topicBucket, "freedom");
  assert.equal(freedomBrief.moveType, "principle_conflict");
  assert.equal(freedomBrief.brainDecision.contextualWeightUsed, true);

  const ethicsBrief = buildSocraticMoveBrief({
    answerText: "Ahlaki bir kararda vicdan ve zarar dengesi birlikte gözetilmeli.",
    customTopic: "Ahlak ve vicdan",
    experienceStore: createEmptySadeExperienceStore(),
    brainModel: contextualModel
  });
  assert.equal(ethicsBrief.topicBucket, "ethics");
  assert.equal(ethicsBrief.moveType, "consequence_tradeoff");
  assert.ok(scoreMoveWithBrain("consequence_tradeoff", null, contextualModel, "ethics") > 0.85);
});

test("S17-4: Gerçek SQLite D1 (0003 + 0004 + 0005) migrasyonu eski satırları korur ve topic_bucket dağılımını döner", async () => {
  const db = createLocalSqliteD1("s17-topic-bucket");
  try {
    db.applyMigrationFile(path.join(repoRoot, "migrations/0003_sade_brain_signals.sql"));
    db.applyMigrationFile(path.join(repoRoot, "migrations/0004_sade_brain_boundary_and_upsert.sql"));

    // Pre-0005 legacy row
    await db.prepare(
      `INSERT INTO sade_brain_signals (signal_id, move_type, tone_register, source_mode, guided_preference, feedback)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind("aaaaaaaa-1111-4222-8333-444444444441", "assumption_probe", "balanced", "gemini", null, "helpful").run();

    // Apply 0005 migration
    db.applyMigrationFile(path.join(repoRoot, "migrations/0005_sade_brain_topic_bucket.sql"));

    const legacyRow = await db.prepare(
      `SELECT topic_bucket FROM sade_brain_signals WHERE signal_id = ?`
    ).bind("aaaaaaaa-1111-4222-8333-444444444441").first();
    assert.equal(legacyRow.topic_bucket, "general");

    // POST new contextual signal via real API handler
    const postReq = new Request("https://socratest.example/api/sade-brain", {
      method: "POST",
      headers: {
        "Origin": "https://socratest.example",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        signalId: "bbbbbbbb-1111-4222-8333-444444444442",
        moveType: "boundary_confrontation",
        toneRegister: "philosophical",
        sourceMode: "gemini",
        guidedPreference: "deep",
        feedback: "helpful",
        topicBucket: "freedom"
      })
    });
    const postRes = await handleSadeBrainRequest(postReq, { SOCRATEST_DB: db });
    assert.equal(postRes.status, 201);

    const getRes = await handleSadeBrainRequest(
      new Request("https://socratest.example/api/sade-brain", { method: "GET" }),
      { SOCRATEST_DB: db }
    );
    assert.equal(getRes.status, 200);
    const stats = await getRes.json();
    assert.equal(stats.totalSignals, 2);
    assert.equal(stats.topTopic, "freedom");
    assert.ok(Array.isArray(stats.topicBreakdown));
    assert.ok(stats.topicBreakdown.some(t => t.topicBucket === "freedom" && t.count === 1));
    assert.ok(stats.topicBreakdown.some(t => t.topicBucket === "general" && t.count === 1));
  } finally {
    db.cleanup();
  }
});

test("S17-5: Sonuç ekranı üst akışı sadeleşir ve iki filozof karşılaştırma bölümünde fark notu yer alır", async () => {
  const { exports } = loadSocratestBrowserEngine(repoRoot);
  exports.startDialogueFlow("free_will", "quick");
  exports.handleSelectOption(0);
  exports.handleSelectOption(0);
  exports.handleSelectOption(0);
  exports.finishDialogue();

  const html = exports.renderResult() || "";
  const idxHero = html.indexOf('id="portraitMainTitle"');
  const idxMaieutic = html.indexOf('id="maieuticSynthesisSection"');
  const idxFinalQ = html.indexOf('id="socratesFinalQuestionSection"');
  const idxAffinity = html.indexOf('id="philosophicalAffinitiesSection"');

  assert.ok(idxHero >= 0, "Hero başlığı bulunamadı");
  assert.ok(idxMaieutic > idxHero, "Keşif/sentez bölümü kahraman kartından sonra gelmeli");
  assert.ok(idxFinalQ > idxMaieutic, "Sokrates'in son sorusu sentezden sonra gelmeli");
  assert.ok(idxAffinity > idxFinalQ, "Filozof yakınlıkları ana akışın hemen ardından gelmeli");
  assert.ok(
    html.includes('id="philosophicalAffinitiesSection"'),
    "Düşünsel Yakınlıkların bölümü render edilmeli"
  );

  // Also verify both method distinction notes exist in source templates
  const fs = await import("node:fs");
  const s07Src = fs.readFileSync(path.join(repoRoot, "src/adapters/sprint07-ui-controller.js"), "utf8");
  const indexSrc = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");
  const resultSectionsSrc = fs.readFileSync(path.join(repoRoot, "src/ui/result-sections.js"), "utf8");
  assert.ok(s07Src.includes('id="s07ComparisonMethodNote"'), "Kaynaklı karşılaştırma fark notu mevcut olmalı");
  assert.ok((indexSrc + "\n" + resultSectionsSrc).includes('id="affinityComparisonMethodNote"'), "Düşünsel yakınlık fark notu mevcut olmalı");
});
