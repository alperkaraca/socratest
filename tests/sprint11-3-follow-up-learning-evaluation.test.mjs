import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateFollowUpLearningExport } from "../learning/follow-up-learning-evaluation.mjs";
import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";

const cutoff = "2026-12-09T00:00:00.000Z";
const older = "2026-12-08T23:59:59.999Z";
const trainer = fileURLToPath(new URL("../learning/train-follow-up-from-events.mjs", import.meta.url));
const migration = fileURLToPath(new URL("../migrations/0002_follow_up_learning_events.sql", import.meta.url));

function fixture() {
  let id = 0;
  const row = (receivedAt, selectedStrategy, vote, reasonType, band) => {
    const event = {
      eventId: `00000000-0000-4000-8000-${(++id).toString(16).padStart(12, "0")}`,
      policyVersion: "follow-up-selection-v1",
      featureVersion: "follow-up-features-binned-v1",
      reasonType,
      features: [1, 0, 0, 0, band],
      eligibleStrategies: ["contextual", "standard"],
      selectedStrategy,
      selectionProbability: 0.5,
      vote
    };
    return { event_id: event.eventId, consent_version: 1, event_json: JSON.stringify(event), received_at: receivedAt };
  };
  const block = (receivedAt, secondBand = 1) => ["contextual", "standard"].flatMap(arm => {
    const example = (reason, band, helpful) => Array.from({ length: 30 }, (_, index) =>
      row(receivedAt, arm, index < 5 ? null : helpful ? "helpful" : "unhelpful", reason, band));
    return [...example("consequence", 0, arm === "standard"), ...example("principle", secondBand, arm === "contextual")];
  });
  return { train: block(older), holdout: block(cutoff), row };
}

function evaluate(rows) {
  return evaluateFollowUpLearningExport([{ success: true, results: rows }], cutoff);
}

test("training learns reward per strategy, freezes the cutoff, and compares the same holdout against both baselines", () => {
  const { train, holdout } = fixture();
  const report = evaluate([...holdout, ...train, train[0]]);
  assert.equal(report.status, "exploratory_comparison");
  assert.equal(report.duplicates, 1);
  assert.deepEqual(report.holdout, report.training);
  assert.deepEqual(report.training.standard, { exposures: 60, votes: 50, helpful: 25, unhelpful: 25, unrated: 10 });
  assert.equal(report.comparison.supportedExposures, 120);
  assert.deepEqual(report.comparison.policies.candidate, {
    selectedStandard: 60, matchedExposures: 60, matchedVotes: 50, helpfulVotesPerSubmittedExposureIps: 100 / 120
  });
  for (const baseline of ["currentModel", "standard08_4"]) {
    assert.equal(report.comparison.policies[baseline].helpfulVotesPerSubmittedExposureIps, 50 / 120);
  }
  assert.equal(report.comparison.policies.currentModel.selectedStandard, 0);
  assert.equal(report.comparison.policies.standard08_4.selectedStandard, 120);
  assert.equal(report.comparison.candidateDifferencePercentagePoints.vsCurrentModel, (50 / 120) * 100);
  assert.equal(report.comparison.candidateDifferencePercentagePoints.vsStandard08_4, (50 / 120) * 100);
  assert.deepEqual(evaluate([...train, train[0], ...holdout]), report);
  assert.deepEqual(evaluate(train).candidate, report.candidate);
  assert.equal(evaluate(train).status, "insufficient_holdout_votes");
});

test("unsupported holdout contexts use the incumbent, and sparse data cannot train or compare a candidate", () => {
  const { train, holdout, row } = fixture();
  const unsupported = row(cutoff, "contextual", "helpful", "evidence", 3);
  const report = evaluate([...train, ...holdout, unsupported]);
  assert.equal(report.comparison.supportedExposures, 120);
  assert.equal(report.comparison.policies.candidate.matchedExposures, 61);
  assert.equal(report.comparison.policies.candidate.selectedStandard, 60);
  const sparse = evaluate([...train.slice(1, 20), ...holdout]);
  assert.equal(sparse.status, "insufficient_training_votes");
  assert.equal(sparse.candidate, null);
  assert.equal(sparse.comparison, null);
  assert.equal(evaluate([]).status, "insufficient_training_votes");
});

test("malformed, text-bearing, nonrandomized or conflicting records fail before training", () => {
  const { train: [row] } = fixture();
  const event = JSON.parse(row.event_json);
  for (const invalid of [
    { ...row, consent_version: 0 },
    { ...row, received_at: "2026-02-30T00:00:00.000Z" },
    { ...row, event_id: "wrong-id" },
    { ...row, event_json: "private string" },
    { ...row, event_json: JSON.stringify({ ...event, rawText: "private string" }) },
    { ...row, event_json: JSON.stringify({ ...event, selectionProbability: 0.25 }) }
  ]) {
    assert.throws(() => evaluate([invalid]), { message: "Geçersiz D1 kaydı (satır 1)." });
  }
  assert.throws(() => evaluate([row, { ...row, received_at: cutoff }]), /Çelişen olay/);
  assert.throws(() => evaluateFollowUpLearningExport([], cutoff), /D1 sorgusunun JSON çıktısı/);
  assert.throws(() => evaluateFollowUpLearningExport([], "2026-12-09"), /UTC/);
});

test("local CLI reads D1-shaped output from the actual SQL table and produces only the candidate and aggregate report", async t => {
  const db = createLocalSqliteD1("sprint11-3");
  const dir = mkdtempSync(join(tmpdir(), "socratest-follow-up-training-"));
  t.after(() => { db.cleanup(); rmSync(dir, { recursive: true, force: true }); });
  db.applyMigrationFile(migration);
  const { train, holdout } = fixture();
  await db.batch([...train, ...holdout].map(row => db.prepare(
    "INSERT INTO follow_up_learning_events (event_id, consent_version, event_json, received_at) VALUES (?, ?, ?, ?)"
  ).bind(row.event_id, row.consent_version, row.event_json, row.received_at)));
  const query = await db.prepare("SELECT event_id, consent_version, event_json, received_at FROM follow_up_learning_events").all();
  const exportPath = join(dir, "export.json");
  writeFileSync(exportPath, JSON.stringify([{ ...query, success: true }]));
  const output = execFileSync(process.execPath, [trainer, exportPath, cutoff], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(output), evaluate(query.results));
  assert(!output.includes(train[0].event_id));
  assert(!output.includes("event_json"));
});
