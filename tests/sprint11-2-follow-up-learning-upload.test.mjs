import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import worker from "../worker.js";
import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";

const origin = "https://socratest.test";
const event = {
  eventId: "00000000-0000-4000-8000-000000000001",
  policyVersion: "follow-up-selection-v1",
  featureVersion: "follow-up-features-binned-v1",
  reasonType: "consequence",
  features: [1, 0, 0, 0, 1],
  eligibleStrategies: ["contextual", "standard"],
  selectedStrategy: "contextual",
  selectionProbability: 0.5,
  vote: "helpful"
};
const upload = { consentVersion: 1, event };

function send(db, data, options = {}) {
  const { method = "POST", source = origin, type = "application/json" } = options;
  return worker.fetch(new Request(origin + "/api/follow-up-learning", {
    method,
    headers: { Origin: source, "Content-Type": type },
    body: method === "POST" ? JSON.stringify(data) : undefined
  }), { SADE_RUNTIME_MODE: "full", SADE_API_ORIGIN: origin, SOCRATEST_DB: db });
}

function setup(t) {
  const db = createLocalSqliteD1();
  t.after(() => db.cleanup());
  db.applyMigrationFile(fileURLToPath(new URL("../migrations/0002_follow_up_learning_events.sql", import.meta.url)));
  return db;
}

test("Worker keeps one immutable D1 row per consented event, including repeated concurrent submission", async t => {
  const db = setup(t);
  const results = await Promise.all([send(db, upload), send(db, upload)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
  const conflict = await send(db, { ...upload, event: { ...event, vote: "unhelpful" } });
  assert.equal(conflict.status, 409);
  const control = { ...event, eventId: "00000000-0000-4000-8000-000000000002", selectedStrategy: "standard", vote: null };
  assert.equal((await send(db, { ...upload, event: control })).status, 201);
  const { results: rows } = await db.prepare(
    "SELECT event_id, consent_version, event_json FROM follow_up_learning_events ORDER BY event_id"
  ).all();
  assert.deepEqual(rows, [event, control].map(item => ({
    event_id: item.eventId, consent_version: 1, event_json: JSON.stringify(item)
  })));
});

test("Worker rejects absent consent, unknown or arbitrary textual fields, and cross-origin upload before writing", async t => {
  const db = setup(t);
  for (const invalid of [
    null, { event }, { ...upload, consentVersion: 0 }, { ...upload, topic: "gizli-metin" },
    { ...upload, event: { ...event, answer: "gizli-metin" } },
    { ...upload, event: { ...event, policyVersion: "arbitrary-user-text" } },
    { ...upload, event: { ...event, eventId: event.eventId.toUpperCase().replace("0001", "000A") } },
    { ...upload, event: { ...event, eligibleStrategies: ["gizli-metin", "standard"] } },
    { ...upload, event: { ...event, features: [1, null, 0, 0, 1] } },
    { ...upload, padding: "x".repeat(2048) }
  ]) {
    const response = await send(db, invalid);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { code: "invalid_upload" });
  }
  assert.equal((await send(db, upload, { source: "https://elsewhere.test" })).status, 403);
  assert.equal((await send(db, upload, { type: "text/plain" })).status, 415);
  assert.equal((await send(db, upload, { method: "GET" })).status, 405);
  assert.equal((await send(undefined, upload)).status, 503);
  assert.deepEqual(await db.prepare("SELECT count(*) AS count FROM follow_up_learning_events").first(), { count: 0 });
});
