import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createFollowUpPilotMetrics, selectFollowUpPilotCandidate } from "../src/strategy/follow-up-pilot.js";
import { combineFollowUpPilotReports, combineFollowUpPilotSubmissions } from "../learning/summarize-follow-up-pilot.mjs";

const standard = { kind: "reason_pattern", question: "Önceliğin ne olurdu?" };
const model = { kind: "reason_pattern", modelVersion: "v1", question: "Bu durumda neyi kontrol ederdin?" };

test("iki taze aday olduğunda her kol seçilebilir ve geri dönüşte atama değişmez", () => {
  assert.deepEqual(selectFollowUpPilotCandidate([model, standard], null, 3, () => "model"), {
    arm: "model", candidate: model
  });
  assert.deepEqual(selectFollowUpPilotCandidate([model, standard], null, 3, () => "standard"), {
    arm: "standard", candidate: standard
  });
  const unexpectedDraw = () => assert.fail("A new allocation must not be drawn");
  assert.equal(selectFollowUpPilotCandidate([standard], null, 3, unexpectedDraw), null);
  assert.equal(selectFollowUpPilotCandidate([model], null, 3, unexpectedDraw), null);
  assert.equal(selectFollowUpPilotCandidate([standard, { ...model, question: standard.question }], null, 3, unexpectedDraw), null);
  assert.equal(selectFollowUpPilotCandidate([model, standard], { stage: 3, arm: "standard" }, 4, unexpectedDraw), null);
  assert.deepEqual(selectFollowUpPilotCandidate([model, standard], { stage: 3, arm: "standard" }, 3, unexpectedDraw), {
    arm: "standard", candidate: standard
  });
});

test("oy değişir, geri alma oyu çıkarır ve ilk gösterim paydada kalır", () => {
  const saved = new Map();
  const storage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  const pilot = createFollowUpPilotMetrics(storage, "v1");
  pilot.expose("model");
  pilot.changeVote("model", null, "helpful");
  pilot.changeVote("model", "helpful", "helpful");
  pilot.changeVote("model", "helpful", "unhelpful");
  assert.deepEqual(pilot.report().model, {
    exposed: 1, rated: 1, helpful: 0, unhelpful: 1, unrated: 0, helpfulPerExposure: 0
  });
  pilot.changeVote("model", "unhelpful", null);
  assert.deepEqual(createFollowUpPilotMetrics(storage, "v1").report().model, {
    exposed: 1, rated: 0, helpful: 0, unhelpful: 0, unrated: 1, helpfulPerExposure: 0
  });
  assert.equal(createFollowUpPilotMetrics(storage, "v2").report().model.exposed, 0);
  assert.deepEqual(JSON.parse([...saved.values()][0]), {
    model: { exposed: 1, helpful: 0, unhelpful: 0 },
    standard: { exposed: 0, helpful: 0, unhelpful: 0 }
  });
});

test("pilot 20 oy eşiğine kadar farkı gizler ve farkın paydası tüm gösterimlerdir", () => {
  const pilot = createFollowUpPilotMetrics(null, "v1");
  for (let i = 0; i < 25; i++) {
    pilot.expose("model");
    pilot.expose("standard");
    if (i < 20) pilot.changeVote("model", null, "helpful");
    if (i < 19) pilot.changeVote("standard", null, "helpful");
  }
  assert.equal(pilot.report().status, "insufficient_feedback");
  assert.equal(pilot.report().differenceInPercentagePoints, null);
  pilot.changeVote("standard", null, "unhelpful");
  const report = pilot.report();
  assert.equal(report.status, "manual_review");
  assert.equal(report.model.unrated, 5);
  assert.equal(report.standard.helpfulPerExposure, 0.76);
  assert(Math.abs(report.differenceInPercentagePoints - 4) < 1e-10);
});

test("bağımsız pilot dosyaları yalnızca aynı model sürümü ve geçerli sayaçlarla birleştirilir", () => {
  const first = createFollowUpPilotMetrics(null, "v1");
  const second = createFollowUpPilotMetrics(null, "v1");
  first.expose("model");
  first.changeVote("model", null, "helpful");
  second.expose("model");
  second.expose("standard");
  second.changeVote("standard", null, "unhelpful");

  const combined = combineFollowUpPilotReports([first.report(), second.report()]);
  assert.deepEqual(combined.model, {
    exposed: 2, rated: 1, helpful: 1, unhelpful: 0, unrated: 1, helpfulPerExposure: 0.5
  });
  assert.equal(combined.standard.unhelpful, 1);
  assert.throws(() => combineFollowUpPilotReports([first.report(), { ...second.report(), modelVersion: "v2" }]));
  assert.throws(() => combineFollowUpPilotReports([{ ...first.report(), model: { exposed: 0, helpful: 1, unhelpful: 0 } }]));
});

function exportReport(arm, vote = null, version = "v1") {
  const pilot = createFollowUpPilotMetrics(null, version);
  if (arm) {
    pilot.expose(arm);
    if (vote) pilot.changeVote(arm, null, vote);
  }
  return JSON.stringify(pilot.report());
}

test("aynı kodun eşdeğer raporu bir kez, farklı kodların aynı raporları ayrı ayrı sayılır", () => {
  const helpful = exportReport("model", "helpful");
  const reordered = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(helpful)).reverse()), null, 2);
  const result = combineFollowUpPilotSubmissions([
    { code: "T2-001", text: helpful },
    { code: " t2-001 ", text: `\`\`\`json\r\n${reordered}\r\n\`\`\`` },
    { code: "T2-002", text: helpful },
    { code: "T2-003", text: exportReport("standard") },
    { code: "T2-004", text: exportReport(null) }
  ]);
  assert.equal(result.model.helpful, 2);
  assert.equal(result.standard.unrated, 1);
  assert.deepEqual(result.intake, {
    received: 5, uniqueParticipants: 4, duplicatesSkipped: 1, duplicateParticipantCodes: ["T2-001"]
  });
});

test("çelişen, hatalı ve uyumsuz raporlar toplama girmeden durdurulur", () => {
  const original = { code: "AP01", text: exportReport("model", "helpful") };
  assert.throws(() => combineFollowUpPilotSubmissions([
    original, { code: "ap01", text: exportReport("model", "unhelpful") }
  ]), /AP01.*çelişen/);
  assert.throws(() => combineFollowUpPilotSubmissions([
    original, { code: "AP02", text: exportReport("standard", null, "v2") }
  ]), /model sürümü eşleşmeli/);
  const changed = JSON.parse(original.text);
  changed.model.rated = 0;
  assert.throws(() => combineFollowUpPilotSubmissions([
    original, { code: "AP02", text: JSON.stringify(changed) }
  ]), /AP02.*tutarsız/);
  const alteredSchema = { ...JSON.parse(original.text), schemaVersion: 2 };
  assert.throws(() => combineFollowUpPilotSubmissions([{ ...original, text: JSON.stringify(alteredSchema) }]), /AP01.*şeması/);
  assert.throws(() => combineFollowUpPilotSubmissions([{ ...original, text: "Mesaj metni {hatalı}" }]), /AP01.*geçerli JSON/);
  assert.throws(() => combineFollowUpPilotSubmissions([{ ...original, code: "" }]), /katılımcı kodu/);
  const multiple = createFollowUpPilotMetrics(null, "v1");
  multiple.expose("model");
  multiple.expose("standard");
  assert.throws(() => combineFollowUpPilotSubmissions([
    { ...original, text: JSON.stringify(multiple.report()) }
  ]), /AP01.*en fazla bir soru gösterimi/);
});

test("komut satırı dosya, mesaj dosyası ve stdin raporunu tek işlemde alır", t => {
  const temp = mkdtempSync(join(tmpdir(), "socratest-pilot-intake-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const script = fileURLToPath(new URL("../learning/summarize-follow-up-pilot.mjs", import.meta.url));
  const download = join(temp, "AP01-socratest-soru-pilotu.json");
  const secondFile = join(temp, "message.txt");
  const helpful = exportReport("model", "helpful");
  writeFileSync(download, helpful);
  writeFileSync(secondFile, exportReport("standard", "unhelpful"));
  const run = (args, input) => spawnSync(process.execPath, [script, ...args], { input, encoding: "utf8" });

  const accepted = run([download, "--file", "AP02", secondFile, "--paste", "ap01"], helpful);
  assert.equal(accepted.status, 0, accepted.stderr);
  const report = JSON.parse(accepted.stdout);
  assert.equal(report.intake.uniqueParticipants, 2);
  assert.equal(report.intake.duplicatesSkipped, 1);
  assert.equal(report.model.helpful, 1);
  assert.equal(report.standard.unhelpful, 1);

  const conflict = run([download, "--paste", "AP01"], exportReport("model", "unhelpful"));
  assert.equal(conflict.status, 1);
  assert.equal(conflict.stdout, "");
  assert.match(conflict.stderr, /AP01.*çelişen/);
  assert.match(run([secondFile]).stderr, /--file KOD DOSYA/);
  assert.match(run(["--file", "AP02", download]).stderr, /kod.*eşleşmeli/);
  assert.match(run(["--file", "AP02", secondFile, "--file", "AP03", secondFile]).stderr, /iki farklı katılımcı koduyla/);
});
