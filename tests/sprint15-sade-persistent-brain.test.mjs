import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";
import {
  SADE_BRAIN_MODEL,
  validateSadeBrainSignal,
  scoreMoveWithBrain,
  getSadeBrainMaturity
} from "../src/strategy/sade-brain-model.js";
import { handleSadeBrainRequest } from "../src/server/sade-brain-api.js";
import { trainSadeBrainFromRows } from "../learning/train-sade-brain.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

test("S15-1: validateSadeBrainSignal accepts strict text-free signals and rejects raw text or unknown keys", () => {
  const valid = validateSadeBrainSignal({
    signalId: "550e8400-e29b-41d4-a716-446655440000",
    moveType: "assumption_probe",
    toneRegister: "balanced",
    sourceMode: "gemini",
    guidedPreference: "deep",
    feedback: "helpful"
  });
  assert.ok(valid);
  assert.equal(valid.moveType, "assumption_probe");

  // Rejects arbitrary user text fields
  assert.equal(validateSadeBrainSignal({
    signalId: "550e8400-e29b-41d4-a716-446655440000",
    moveType: "assumption_probe",
    toneRegister: "balanced",
    sourceMode: "gemini",
    userText: "Gizli metin"
  }), null);

  // Rejects invalid enum or non-UUIDv4
  assert.equal(validateSadeBrainSignal({
    signalId: "not-a-uuid",
    moveType: "assumption_probe",
    toneRegister: "balanced",
    sourceMode: "gemini"
  }), null);
});

test("S15-2: /api/sade-brain persists idempotent signals in D1 and serves live maturity totals", async () => {
  const db = createLocalSqliteD1("socratest-s15");
  try {
    db.applyMigrationFile(path.join(repoRoot, "migrations/0003_sade_brain_signals.sql"));

    const origin = "https://socratest.alperkaraca.workers.dev";
    const signal = {
      signalId: "123e4567-e89b-42d3-a456-426614174000",
      moveType: "assumption_probe",
      toneRegister: "balanced",
      sourceMode: "gemini",
      guidedPreference: "deep",
      feedback: "helpful"
    };

    // First POST -> 201 recorded
    const post1 = await handleSadeBrainRequest(new Request(`${origin}/api/sade-brain`, {
      method: "POST",
      headers: { "Origin": origin, "Content-Type": "application/json" },
      body: JSON.stringify(signal)
    }), { SOCRATEST_DB: db });
    assert.equal(post1.status, 201);

    // Duplicate POST -> 200 already_recorded (idempotent)
    const post2 = await handleSadeBrainRequest(new Request(`${origin}/api/sade-brain`, {
      method: "POST",
      headers: { "Origin": origin, "Content-Type": "application/json" },
      body: JSON.stringify(signal)
    }), { SOCRATEST_DB: db });
    assert.equal(post2.status, 200);

    // Cross-origin POST -> 403
    const cross = await handleSadeBrainRequest(new Request(`${origin}/api/sade-brain`, {
      method: "POST",
      headers: { "Origin": "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify(signal)
    }), { SOCRATEST_DB: db });
    assert.equal(cross.status, 403);

    // GET totals -> reflects exactly 1 recorded signal
    const getRes = await handleSadeBrainRequest(new Request(`${origin}/api/sade-brain`, {
      method: "GET"
    }), { SOCRATEST_DB: db });
    assert.equal(getRes.status, 200);
    const stats = await getRes.json();
    assert.equal(stats.ok, true);
    assert.equal(stats.totalSignals, 1);
    assert.equal(stats.hybridSignals, 1);
    assert.equal(stats.topMove, "assumption_probe");
    assert.equal(stats.dbConnected, true);
  } finally {
    db.cleanup();
  }
});

test("S15-3: trainSadeBrainFromRows updates versioned weights when enough signals accumulate", () => {
  const rows = [
    { move_type: "assumption_probe", tone_register: "balanced", source_mode: "gemini", guided_preference: "deep", feedback: "helpful" },
    { move_type: "assumption_probe", tone_register: "balanced", source_mode: "gemini", guided_preference: "deep", feedback: "helpful" },
    { move_type: "evidence_test", tone_register: "philosophical", source_mode: "gemini", guided_preference: "example", feedback: "helpful" },
    { move_type: "consequence_tradeoff", tone_register: "everyday", source_mode: "local", guided_preference: "simple", feedback: "not_helpful" },
    { move_type: "principle_conflict", tone_register: "balanced", source_mode: "gemini", guided_preference: "deep", feedback: "helpful" },
    { move_type: "assumption_probe", tone_register: "balanced", source_mode: "gemini", guided_preference: "deep", feedback: "helpful" }
  ];

  const baseModel = { ...SADE_BRAIN_MODEL, modelVersion: "sade-brain-v1.0.0", trainedSignals: 0 };
  const trained = trainSadeBrainFromRows(rows, baseModel, "2026-12-10T10:00:00Z");
  assert.equal(trained.updated, true);
  assert.equal(trained.model.modelVersion, "sade-brain-v1.0.1");
  assert.equal(trained.model.trainedSignals, 6);
  assert.ok(trained.model.moveWeights.assumption_probe > trained.model.moveWeights.consequence_tradeoff);

  const blended = scoreMoveWithBrain("assumption_probe", { moveStats: { assumption_probe: { shown: 4, helpful: 4, notHelpful: 0 } } }, trained.model);
  assert.ok(blended > 0.65);

  const maturity = getSadeBrainMaturity({ totalInteractions: 10 }, { totalSignals: 20 }, trained.model);
  assert.equal(maturity.stageKey, "apprentice");
  assert.equal(maturity.combinedExperience, 30);
});

test("S15-4: worker.js routes /api/sade-brain and index.html renders SADE maturity card with full_local protection", () => {
  const worker = readFileSync(path.join(repoRoot, "worker.js"), "utf8");
  const html = readFileSync(path.join(repoRoot, "index.html"), "utf8");
  assert.ok(worker.includes("handleSadeBrainRequest"));
  const drawerSrc = readFileSync(path.join(repoRoot, "src/ui/reasoning-drawer.js"), "utf8");
  assert.ok((html + "\n" + drawerSrc).includes('id="sadeBrainMaturityCard"'));
  assert.ok((html + "\n" + drawerSrc).includes("SADE'nin Gelişim Alanı"));
  assert.ok(html.includes("sendSadeBrainSignal"));
});

test("S15-5: index.html records SADE experience on every turn (including priority/local/choice turns) and finishDialogue", () => {
  const html = readFileSync(path.join(repoRoot, "index.html"), "utf8");
  const flowCtrl = readFileSync(path.join(repoRoot, "src/controllers/dialogue-flow-controller.js"), "utf8");
  assert.ok(html.includes("function recordSadeTurnExperience("));
  assert.ok(flowCtrl.includes("state._sadeFinalSignalDialogueId !== state.dialogueId"));
  // Ensure recording is no longer trapped only inside hasImprovisedHybridTurn
  const idxObserve = flowCtrl.indexOf("observeFollowUpShadow(boundNode, eligiblePatternCandidates);");
  const idxRecord = flowCtrl.lastIndexOf("recordSadeTurnExperience({", idxObserve);
  assert.ok(idxRecord > 0 && idxObserve - idxRecord < 400);
});

test("S15-6: legacy 08.4 follow-up feedback card is dev-only and continuity memories filter by topic & recency", () => {
  const html = readFileSync(path.join(repoRoot, "index.html"), "utf8");
  const s06 = readFileSync(path.join(repoRoot, "src/adapters/sprint06-ui-controller.js"), "utf8");
  const drawerSrc = readFileSync(path.join(repoRoot, "src/ui/reasoning-drawer.js"), "utf8");
  assert.ok((html + "\n" + drawerSrc).includes('id="followUpQualitySummary" data-dev-only="true"'));
  assert.ok(s06.includes("const relatedDialogueIds = new Set(relatedDialogues.map(d => d.dialogueId));"));
  assert.ok(s06.includes(".filter(item => item.score > 0)"));
  assert.ok(s06.includes(".sort((a, b) => (b.score - a.score) || (b.ts - a.ts))"));
});

test("S15-7: helpful/unhelpful follow-up votes feed SADE brain signals and dev mode shows training readiness badge", () => {
  const html = readFileSync(path.join(repoRoot, "index.html"), "utf8");
  const drawerSrc = readFileSync(path.join(repoRoot, "src/ui/reasoning-drawer.js"), "utf8");
  assert.ok((html + "\n" + drawerSrc).includes('id="sadeBrainTrainBadge" data-dev-only="true"'));
  assert.ok((html + "\n" + drawerSrc).includes("Yeni eğitim için ${pendingTrain} yeni sinyal birikti"));
  assert.ok(html.includes('mappedFeedback = nextRating === "helpful" ? "helpful" : (nextRating === "unhelpful" ? "not_helpful" : null)'));
  const flowCtrl = readFileSync(path.join(repoRoot, "src/controllers/dialogue-flow-controller.js"), "utf8");
  assert.ok((html + "\n" + flowCtrl).includes("boundNode.sadeTurnMeta = turnMeta;"));
});

test("S15-8: Felsefi Hafızam mode titles render readable Turkish labels instead of [object Object]", () => {
  const s06 = readFileSync(path.join(repoRoot, "src/adapters/sprint06-ui-controller.js"), "utf8");
  assert.ok(s06.includes('CONSENT_MODE_LABELS_TR.off?.title || "Hafıza Kapalı"'));
  assert.ok(s06.includes('CONSENT_MODE_LABELS_TR.local_only?.title || "Yalnızca Bu Cihazda"'));
  assert.ok(s06.includes('CONSENT_MODE_LABELS_TR.account_cloud?.title || "Hesabımda Felsefi Hafıza"'));
  assert.ok(s06.includes("CONSENT_MODE_LABELS_TR[mode]?.title || mode"));
});
