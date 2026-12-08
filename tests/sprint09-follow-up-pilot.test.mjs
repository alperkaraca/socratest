import test from "node:test";
import assert from "node:assert/strict";
import { createFollowUpPilotMetrics, selectFollowUpPilotCandidate } from "../src/strategy/follow-up-pilot.js";
import { combineFollowUpPilotReports } from "../learning/summarize-follow-up-pilot.mjs";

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
