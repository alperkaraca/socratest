import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { loadProtocolRegistry } from "../evaluation/protocols/registry.mjs";
import {
  validateEvaluationRecord,
  validateEvaluationDataset
} from "../evaluation/protocols/human-pilot-schema.mjs";
import { analyzePilotEvaluationDataset } from "../evaluation/protocols/pilot-analytics.mjs";
import {
  HUMAN_PILOT_VERDICTS,
  computeHumanPilotVerdict
} from "../evaluation/protocols/pilot-verdict.mjs";
import { generatePilotEvaluationReport } from "../evaluation/protocols/pilot-report-generator.mjs";
import { auditRepositoryParticipantExportHygiene } from "../evaluation/protocols/repo-hygiene.mjs";
import {
  BUNDLE_SCHEMA_VERSION,
  SESSION_STATES,
  TASK_STATES,
  ExperimentSessionMachine,
  ResearchConsoleStore,
  generateOrderedSessionId
} from "../pilots/sade-research-console/session-machine.mjs";
import {
  stageSadeResearchConsole,
  startSadeResearchServer
} from "../scripts/build-sade-research.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const registry = loadProtocolRegistry();
const PROTOCOL = registry.get("sade-track-a-human-usability", "1.1.0");

function findChromium() {
  const candidates = [
    process.env.CHROMIUM_PATH,
    process.env.CHROME_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(wsUrl);
    const socket = net.connect({ host: parsed.hostname, port: Number(parsed.port) });
    const key = crypto.randomBytes(16).toString("base64");
    let upgraded = false;
    let recvBuf = Buffer.alloc(0);
    let nextId = 1;
    const pending = new Map();
    const events = { consoleErrors: [], pageErrors: [], networkUrls: [] };

    const sendTextFrame = (text) => {
      const payload = Buffer.from(text, "utf8");
      const mask = crypto.randomBytes(4);
      let header;
      if (payload.length < 126) {
        header = Buffer.from([0x81, 0x80 | payload.length]);
      } else if (payload.length < 65536) {
        header = Buffer.alloc(4);
        header[0] = 0x81;
        header[1] = 0x80 | 126;
        header.writeUInt16BE(payload.length, 2);
      } else {
        header = Buffer.alloc(10);
        header[0] = 0x81;
        header[1] = 0x80 | 127;
        header.writeBigUInt64BE(BigInt(payload.length), 2);
      }
      const masked = Buffer.alloc(payload.length);
      for (let i = 0; i < payload.length; i += 1) {
        masked[i] = payload[i] ^ mask[i % 4];
      }
      socket.write(Buffer.concat([header, mask, masked]));
    };

    const call = (method, params = {}) =>
      new Promise((res, rej) => {
        const id = nextId++;
        pending.set(id, { res, rej });
        sendTextFrame(JSON.stringify({ id, method, params }));
      });

    socket.on("connect", () => {
      socket.write(
        `GET ${parsed.pathname}${parsed.search} HTTP/1.1\r\n` +
          `Host: ${parsed.host}\r\n` +
          `Upgrade: websocket\r\n` +
          `Connection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${key}\r\n` +
          `Sec-WebSocket-Version: 13\r\n\r\n`
      );
    });

    socket.on("data", (chunk) => {
      recvBuf = Buffer.concat([recvBuf, chunk]);
      if (!upgraded) {
        const sep = recvBuf.indexOf("\r\n\r\n");
        if (sep === -1) return;
        upgraded = true;
        recvBuf = recvBuf.subarray(sep + 4);
        resolve({ call, events, close: () => socket.end() });
      }
      while (recvBuf.length >= 2) {
        const opcode = recvBuf[0] & 0x0f;
        let len = recvBuf[1] & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (recvBuf.length < 4) return;
          len = recvBuf.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (recvBuf.length < 10) return;
          len = Number(recvBuf.readBigUInt64BE(2));
          offset = 10;
        }
        if (recvBuf.length < offset + len) return;
        const body = recvBuf.subarray(offset, offset + len);
        recvBuf = recvBuf.subarray(offset + len);
        if (opcode === 0x01) {
          const msg = JSON.parse(body.toString("utf8"));
          if (msg.id && pending.has(msg.id)) {
            const p = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) p.rej(new Error(msg.error.message || JSON.stringify(msg.error)));
            else p.res(msg.result);
          } else if (msg.method === "Runtime.exceptionThrown") {
            events.pageErrors.push(msg.params?.exceptionDetails?.text || "Runtime.exceptionThrown");
          } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
            events.consoleErrors.push(
              (msg.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ")
            );
          } else if (msg.method === "Network.requestWillBeSent" && msg.params?.request?.url) {
            events.networkUrls.push(msg.params.request.url);
          }
        }
      }
    });

    socket.on("error", reject);
  });
}

function buildSelfContainedResearchHtml(publicDir) {
  let html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(publicDir, "styles.css"), "utf8");
  const evalEngine = fs.readFileSync(path.join(publicDir, "vendor/eval/eval-engine.js"), "utf8");
  const machineJs = fs.readFileSync(path.join(publicDir, "session-machine.mjs"), "utf8");
  const appJs = fs.readFileSync(path.join(publicDir, "app.js"), "utf8");
  const activeProto = fs.readFileSync(path.join(publicDir, "vendor/eval/active-protocol.json"), "utf8");

  html = html.replace('<link rel="stylesheet" href="./styles.css" />', () => `<style>\n${css}\n</style>`);
  html = html.replace(/<iframe[^>]*id="workbench-iframe"[^>]*><\/iframe>/, () => `<div id="workbench-iframe"></div>`);

  const stripImports = (code) =>
    code.replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "").replace(/\bexport\s+/g, "");

  const inlinedScript = `
<script>
window.__INLINE_ACTIVE_PROTOCOL__ = ${activeProto};
const __memStorage = new Map();
window.__SADE_STORAGE_OVERRIDE__ = {
  getItem(k) { return __memStorage.has(k) ? __memStorage.get(k) : null; },
  setItem(k, v) { __memStorage.set(k, String(v)); },
  removeItem(k) { __memStorage.delete(k); },
  clear() { __memStorage.clear(); }
};
const _origFetch = window.fetch;
window.fetch = async (url, ...rest) => {
  if (String(url).includes("active-protocol.json")) {
    return { ok: true, status: 200, json: async () => window.__INLINE_ACTIVE_PROTOCOL__ };
  }
  return _origFetch(url, ...rest);
};
</script>
<script type="module">
${stripImports(evalEngine)}
${stripImports(machineJs)}
${stripImports(appJs)}
</script>
`;
  html = html.replace('<script type="module" src="./app.js"></script>', () => inlinedScript);
  return html;
}

function buildSelfContainedWorkbenchHtml(publicDir, { researchMode = true } = {}) {
  const wbDir = path.join(publicDir, "workbench");
  let html = fs.readFileSync(path.join(wbDir, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(wbDir, "styles.css"), "utf8");
  const sdkCode = fs.readFileSync(path.join(wbDir, "vendor/sade-core/index.js"), "utf8");
  let appJs = fs.readFileSync(path.join(wbDir, "app.js"), "utf8");

  html = html.replace('<link rel="stylesheet" href="./styles.css" />', () => `<style>\n${css}\n</style>`);
  html = html.replace(/<script type="importmap">[\s\S]*?<\/script>/, () => "");
  const sdkDataUri = `data:text/javascript;base64,${Buffer.from(sdkCode, "utf8").toString("base64")}`;
  appJs = appJs.replace('"@sade-local-rc/core"', JSON.stringify(sdkDataUri));

  const inlined = `
<script>
window.__SADE_FORCE_RESEARCH_MODE__ = ${researchMode ? "true" : "false"};
</script>
<script type="module">
${appJs}
</script>
`;
  html = html.replace('<script type="module" src="./app.js"></script>', () => inlined);
  return html;
}

function completeAllSixTasks(machine, { baseMono = 1000, stepMs = 5000 } = {}) {
  let t = baseMono;
  for (const task of PROTOCOL.tasks) {
    machine.startTask(task.taskId, t);
    t += stepMs;
    machine.finishTaskForReview(t);
    const payload = {
      taskId: task.taskId,
      taskStatus: "completed",
      assistanceLevel: "L0_none",
      errorCategory: "none"
    };
    if (task.taskId === "T3_PROOF_INSPECTOR") {
      payload.comprehensionScore = 2;
      payload.conditionalEntailmentUnderstood = true;
    }
    machine.recordTaskOutcome(payload, validateEvaluationRecord, t + 2000);
    t += 3000;
  }
}

// =============================================================================
// 1. PROVENANCE & HUMAN PILOT ACTIVATION (P5G25-PROVENANCE-01..04)
// =============================================================================

test("P5G25-PROVENANCE-01: Default evidenceProvenance is always simulated_run across machine and store", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-AAAA",
    sessionId: generateOrderedSessionId(1, 1700000000000)
  });
  assert.equal(m.evidenceProvenance, "simulated_run");
  assert.equal(m.provenanceLocked, false);

  const appSrc = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-research-console/app.js"), "utf8");
  assert.match(appSrc, /evidenceProvenance\s*=\s*"simulated_run"/);
  assert.match(appSrc, /let humanPilotActivated = false;/);
});

test("P5G25-PROVENANCE-02: Human participant mode requires explicit 3-checkbox activation modal in UI", () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-research-console/index.html"), "utf8");
  assert.match(html, /id="human-pilot-activation-modal"/);
  assert.match(html, /id="chk-human-not-dev"/);
  assert.match(html, /id="chk-human-checklist"/);
  assert.match(html, /id="chk-human-ci-ack"/);
  assert.match(html, /id="btn-confirm-human-activation"[^>]*disabled/);
  assert.match(html, /<option value="simulated_run" selected>/);
});

test("P5G25-PROVENANCE-03: Provenance locks at consent and cannot upgrade simulated_run to human_participant", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-BBBB",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  assert.equal(m.provenanceLocked, true);
  assert.throws(
    () => m.setEvidenceProvenance("human_participant"),
    /Cannot change evidenceProvenance after consent/i
  );
  assert.equal(m.evidenceProvenance, "simulated_run");
});

test("P5G25-PROVENANCE-04: Safety events inherit the locked session provenance and cannot be promoted", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-CCCC",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  const { event, eventId } = m.triggerSafetyStop({
    eventType: "proof_replay_mismatch",
    severity: "critical"
  });
  assert.ok(eventId && typeof eventId === "string");
  assert.equal(event.evidenceProvenance, "simulated_run");
  assert.equal(m.state, SESSION_STATES.SAFETY_STOPPED);
  assert.throws(() => m.setEvidenceProvenance("human_participant"), /Cannot change evidenceProvenance/i);
});

// =============================================================================
// 2. TASK LIFECYCLE INTEGRITY (P5G25-TASK-01..05)
// =============================================================================

test("P5G25-TASK-01: Cannot record completed task without first starting that task", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-DDDD",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  assert.throws(
    () =>
      m.recordTaskOutcome(
        {
          taskId: "T1_CONFIRM_PREMISE",
          taskStatus: "completed",
          assistanceLevel: "L0_none",
          errorCategory: "none"
        },
        validateEvaluationRecord,
        2000
      ),
    /task was not started/i
  );
});

test("P5G25-TASK-02: Cannot start or record tasks out of Track A protocol order", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-EEEE",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  assert.throws(() => m.startTask("T2_CONDITIONAL_INFERENCE", 1000), /Protocol task order violation/i);
  assert.throws(
    () =>
      m.recordTaskOutcome(
        {
          taskId: "T3_PROOF_INSPECTOR",
          taskStatus: "skipped",
          assistanceLevel: "L0_none",
          errorCategory: "none"
        },
        validateEvaluationRecord,
        2000
      ),
    /Protocol task order violation/i
  );
});

test("P5G25-TASK-03: completeSession() rejects incomplete sessions with fewer than 6 terminal tasks", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-FFFF",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  m.startTask("T1_CONFIRM_PREMISE", 1000);
  m.finishTaskForReview(6000);
  m.recordTaskOutcome(
    {
      taskId: "T1_CONFIRM_PREMISE",
      taskStatus: "completed",
      assistanceLevel: "L0_none",
      errorCategory: "none"
    },
    validateEvaluationRecord,
    8000
  );
  assert.throws(() => m.completeSession(), /unrecorded tasks/i);
  assert.notEqual(m.state, SESSION_STATES.COMPLETED);
});

test("P5G25-TASK-04: Explicit TASK_STATES transitions PENDING -> ACTIVE -> PAUSED -> ACTIVE -> AWAITING_OBSERVER_REVIEW -> RECORDED", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-GGGG",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  assert.equal(m.taskStates.T1_CONFIRM_PREMISE, TASK_STATES.PENDING);
  assert.equal(m.isWorkbenchUnlocked(), false);

  m.startTask("T1_CONFIRM_PREMISE", 1000);
  assert.equal(m.taskStates.T1_CONFIRM_PREMISE, TASK_STATES.ACTIVE);
  assert.equal(m.isWorkbenchUnlocked(), true);

  m.pauseTask(3000);
  assert.equal(m.taskStates.T1_CONFIRM_PREMISE, TASK_STATES.PAUSED);
  assert.equal(m.isWorkbenchUnlocked(), false);

  m.resumeTask(7000);
  assert.equal(m.taskStates.T1_CONFIRM_PREMISE, TASK_STATES.ACTIVE);
  assert.equal(m.isWorkbenchUnlocked(), true);

  m.finishTaskForReview(11000);
  assert.equal(m.taskStates.T1_CONFIRM_PREMISE, TASK_STATES.AWAITING_OBSERVER_REVIEW);
  assert.equal(m.isWorkbenchUnlocked(), false);

  const rec = m.recordTaskOutcome(
    {
      taskId: "T1_CONFIRM_PREMISE",
      taskStatus: "completed",
      assistanceLevel: "L0_none",
      errorCategory: "none"
    },
    validateEvaluationRecord,
    25000
  );
  assert.equal(m.taskStates.T1_CONFIRM_PREMISE, TASK_STATES.RECORDED);
  assert.equal(rec.durationMs, 6000);
});

test("P5G25-TASK-05: Skipped and missing tasks are explicitly representable and allow full 6/6 session completion", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-HHHH",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  for (const task of PROTOCOL.tasks) {
    m.recordTaskOutcome(
      {
        taskId: task.taskId,
        taskStatus: "skipped",
        assistanceLevel: "L0_none",
        errorCategory: "none"
      },
      validateEvaluationRecord,
      5000
    );
    assert.equal(m.taskStates[task.taskId], TASK_STATES.SKIPPED);
  }
  m.completeSession();
  assert.equal(m.state, SESSION_STATES.COMPLETED);
  assert.equal(m.records.length, 6);
});

// =============================================================================
// 3. PERSISTENT SESSION REGISTRY (P5G25-SESSION-01..03)
// =============================================================================

test("P5G25-SESSION-01: Bundle v2.0.0 persists sessions[], sequence counters, and primarySessionByParticipant across reload", () => {
  const store1 = new ResearchConsoleStore(PROTOCOL);
  const pCode = "P01-JJJJ";
  const a1 = store1.allocateSession(pCode, 1700000000000);
  assert.equal(a1.sequenceNumber, 1);
  const m1 = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: pCode,
    sessionId: a1.sessionId,
    sequenceNumber: a1.sequenceNumber,
    evidenceProvenance: "simulated_run"
  });
  m1.grantConsent();
  completeAllSixTasks(m1);
  m1.completeSession();
  store1.commitSession(m1);

  const a2 = store1.allocateSession(pCode, 1700000050000);
  assert.equal(a2.sequenceNumber, 2);
  const m2 = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: pCode,
    sessionId: a2.sessionId,
    sequenceNumber: a2.sequenceNumber,
    evidenceProvenance: "simulated_run"
  });
  m2.grantConsent();
  m2.withdraw("retry_withdrawn");
  store1.commitSession(m2);

  const bundle = store1.exportBundle();
  assert.equal(bundle.bundleSchemaVersion, BUNDLE_SCHEMA_VERSION);
  assert.equal(bundle.sessions.length, 2);
  assert.equal(bundle.primarySessionByParticipant[pCode], a1.sessionId);
  assert.equal(bundle.sessionSequenceByParticipant[pCode], 2);

  // Restore into a fresh store (simulating reload)
  const store2 = new ResearchConsoleStore(PROTOCOL);
  store2.replaceBundle(bundle, validateEvaluationDataset, { explicitReplaceConfirmed: true });
  assert.equal(store2.sessions.length, 2);
  assert.equal(store2.primarySessionByParticipant[pCode], a1.sessionId, "Retry session must NEVER overwrite primary");
  const a3 = store2.allocateSession(pCode, 1700000090000);
  assert.equal(a3.sequenceNumber, 3, "Sequence counter must persist across reload");
});

test("P5G25-SESSION-02: Declined consent creates zero personal records/sessions and withdrawn-before-task is cleanly tracked", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const pDecline = "P01-KKKK";
  const aDec = store.allocateSession(pDecline, 1700000000000);
  const mDec = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: pDecline,
    sessionId: aDec.sessionId,
    sequenceNumber: aDec.sequenceNumber,
    evidenceProvenance: "simulated_run"
  });
  mDec.declineConsent();
  const decCommit = store.commitSession(mDec);
  assert.equal(decCommit.ignoredDeclined, true);
  assert.equal(store.records.length, 0);
  assert.equal(store.sessions.length, 0, "Declined consent must create zero personal records or session entries");

  const pWith = "P02-LLLL";
  const aWith = store.allocateSession(pWith, 1700000010000);
  const mWith = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: pWith,
    sessionId: aWith.sessionId,
    sequenceNumber: aWith.sequenceNumber,
    evidenceProvenance: "simulated_run"
  });
  mWith.grantConsent();
  mWith.withdraw("withdrawn_before_t1");
  store.commitSession(mWith);
  assert.equal(store.records.length, 0);
  assert.equal(store.sessions.length, 1);
  assert.equal(store.sessions[0].state, SESSION_STATES.WITHDRAWN);
});

test("P5G25-SESSION-03: v1.0.0 bundle backward-compatible import does not fabricate missing lifecycle fields", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-MMMM",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  completeAllSixTasks(m);
  const legacyV1Bundle = {
    schemaVersion: "1.0.0",
    protocol: {
      protocolId: PROTOCOL.protocolId,
      version: PROTOCOL.version,
      fingerprint: PROTOCOL.fingerprint
    },
    records: m.records,
    safetyEvents: [],
    primarySessionByParticipant: { "P01-MMMM": m.sessionId }
  };

  const store = new ResearchConsoleStore(PROTOCOL);
  const preview = store.inspectBundle(legacyV1Bundle, validateEvaluationDataset);
  assert.equal(preview.valid, true, `Expected v1 bundle valid, errors: ${preview.errors.join("; ")}`);
  assert.equal(preview.summary.bundleSchemaVersion, "1.0.0");

  store.mergeBundle(legacyV1Bundle, validateEvaluationDataset);
  assert.equal(store.records.length, 6);
  assert.equal(store.sessions.length, 0, "Must not fabricate synthetic v2 session lifecycle objects for v1 bundles");
  assert.equal(store.primarySessionByParticipant["P01-MMMM"], m.sessionId);
});

// =============================================================================
// 4. STORAGE RELIABILITY & SAFE IMPORT (P5G25-STORAGE-01..07)
// =============================================================================

test("P5G25-STORAGE-01: mergeBundle() merges without wiping existing participants and is idempotent", () => {
  const storeA = new ResearchConsoleStore(PROTOCOL);
  const m1 = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-NNNN",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m1.grantConsent();
  completeAllSixTasks(m1);
  m1.completeSession();
  storeA.commitSession(m1);

  const storeB = new ResearchConsoleStore(PROTOCOL);
  const m2 = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P02-PPPP",
    sessionId: generateOrderedSessionId(1, 1700000050000),
    evidenceProvenance: "simulated_run"
  });
  m2.grantConsent();
  completeAllSixTasks(m2);
  m2.completeSession();
  storeB.commitSession(m2);

  const res1 = storeA.mergeBundle(storeB.exportBundle(), validateEvaluationDataset);
  assert.equal(res1.addedRecords, 6);
  assert.equal(storeA.records.length, 12);

  // Re-merging identical bundle is idempotent (0 duplicates added)
  const res2 = storeA.mergeBundle(storeB.exportBundle(), validateEvaluationDataset);
  assert.equal(res2.addedRecords, 0);
  assert.equal(storeA.records.length, 12);
});

test("P5G25-STORAGE-02: mergeBundle() rejects missing safetyEvents array and never mutates store on failure", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const m1 = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-QQQQ",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m1.grantConsent();
  completeAllSixTasks(m1);
  store.commitSession(m1);

  const malformed = {
    protocolId: PROTOCOL.protocolId,
    protocolVersion: PROTOCOL.version,
    protocolFingerprint: PROTOCOL.fingerprint,
    records: []
    // safetyEvents intentionally missing!
  };
  const preview = store.inspectBundle(malformed, validateEvaluationDataset);
  assert.equal(preview.valid, false);
  assert.ok(preview.errors.some((e) => /safetyEvents/i.test(e)));

  assert.throws(() => store.mergeBundle(malformed, validateEvaluationDataset), /safetyEvents/i);
  assert.equal(store.records.length, 6, "Store must remain untouched on failed import");
});

test("P5G25-STORAGE-03: replaceBundle() requires explicitReplaceConfirmed === true", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const emptyValid = {
    bundleSchemaVersion: BUNDLE_SCHEMA_VERSION,
    protocol: {
      protocolId: PROTOCOL.protocolId,
      version: PROTOCOL.version,
      fingerprint: PROTOCOL.fingerprint
    },
    records: [],
    safetyEvents: [],
    sessions: []
  };
  assert.throws(
    () => store.replaceBundle(emptyValid, validateEvaluationDataset),
    /explicitReplaceConfirmed/i
  );
  store.replaceBundle(emptyValid, validateEvaluationDataset, { explicitReplaceConfirmed: true });
  assert.equal(store.records.length, 0);
});

test("P5G25-STORAGE-04: mergeBundle() detects conflicting record content and aborts without mutation", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const sid1 = generateOrderedSessionId(1, 1700000000000);
  const m1 = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-RRRR",
    sessionId: sid1,
    evidenceProvenance: "simulated_run"
  });
  m1.grantConsent();
  completeAllSixTasks(m1);
  store.commitSession(m1);

  const conflictingBundle = store.exportBundle();
  conflictingBundle.records[0] = { ...conflictingBundle.records[0], durationMs: 99999 };
  const preview = store.inspectBundle(conflictingBundle, validateEvaluationDataset);
  assert.equal(preview.conflicts.hasConflicts, true, "Conflict must be surfaced in preview.conflicts.hasConflicts");
  assert.ok(preview.conflicts.recordConflicts.length >= 1);
  assert.throws(() => store.mergeBundle(conflictingBundle, validateEvaluationDataset), /conflict/i);
  assert.equal(store.records[0].durationMs, 5000, "Original record must remain untouched on conflict");
});

test("P5G25-STORAGE-05: Fail-closed persistStore() & loadPersistedStore() never swallow errors or wipe corrupt JSON", () => {
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-research-console/app.js"), "utf8");
  assert.match(appSrc, /showStorageError\(/);
  assert.match(appSrc, /__SADE_CORRUPT_STORAGE_BACKUP__/);
  assert.match(appSrc, /storageRevision > lastKnownStorageRevision/);
  assert.doesNotMatch(appSrc, /function persistStore[\s\S]{0,400}catch\s*\{\s*\}/);
});

test("P5G25-STORAGE-06: Deleted active participant receives tombstone and cannot re-commit stale records", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const sid = generateOrderedSessionId(1, 1700000000000);
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-SSSS",
    sessionId: sid,
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  m.startTask("T1_CONFIRM_PREMISE", 1000);
  m.finishTaskForReview(4000);
  m.recordTaskOutcome(
    { taskId: "T1_CONFIRM_PREMISE", taskStatus: "completed", assistanceLevel: "L0_none", errorCategory: "none" },
    validateEvaluationRecord,
    6000
  );
  store.commitSession(m);
  assert.equal(store.records.length, 1);

  store.deleteParticipant("P01-SSSS", { activeMachine: m });
  assert.equal(store.records.length, 0);
  assert.equal(m.invalidatedByDeletion, true);
  const reCommit = store.commitSession(m);
  assert.equal(reCommit.ignoredDeleted, true);
  assert.equal(store.records.length, 0);
});

test("P5G25-STORAGE-07: resetAll() creates a fresh studySeriesId and invalidates prior active machine", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const oldSeries = store.studySeriesId;
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-TTTT",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  completeAllSixTasks(m);
  store.commitSession(m);

  store.resetAll({ activeMachine: m, newStudySeries: true });
  assert.notEqual(store.studySeriesId, oldSeries);
  assert.equal(store.records.length, 0);
  assert.equal(store.sessions.length, 0);
  assert.equal(m.invalidatedByDeletion, true);
});

// =============================================================================
// 5. SAFETY EVENT IDEMPOTENCY (P5G25-SAFETY-01..02)
// =============================================================================

test("P5G25-SAFETY-01: Repeated commitSession() deduplicates identical safety eventId with zero inflation", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-UUUU",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  m.triggerSafetyStop({
    eventType: "proof_replay_mismatch",
    severity: "critical"
  });
  store.commitSession(m);
  store.commitSession(m);
  store.commitSession(m);
  assert.equal(store.safetyEvents.length, 1, "Repeated commitSession must NOT inflate safetyEvents");
});

test("P5G25-SAFETY-02: Distinct safety events across sessions are all preserved with unique eventIds", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const m1 = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-VVV1",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m1.grantConsent();
  const e1 = m1.triggerSafetyStop({ eventType: "data_loss_event", severity: "critical" });
  store.commitSession(m1);

  const m2 = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P02-VVV2",
    sessionId: generateOrderedSessionId(1, 1700000010000),
    evidenceProvenance: "simulated_run"
  });
  m2.grantConsent();
  const e2 = m2.triggerSafetyStop({ eventType: "privacy_incident", severity: "critical" });
  store.commitSession(m2);

  assert.notEqual(e1.eventId, e2.eventId);
  assert.equal(store.safetyEvents.length, 2);
});

// =============================================================================
// 6. WORKBENCH ISOLATION & CONTROLLED MODE (P5G25-ISOLATION-01..03)
// =============================================================================

test("P5G25-ISOLATION-01: Research Console mounts Workbench with ?researchMode=1&protocol=1.1.0", () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-research-console/index.html"), "utf8");
  assert.match(html, /src="\.\/workbench\/index\.html\?researchMode=1&amp;protocol=1\.1\.0"/);
});

test("P5G25-ISOLATION-02: Workbench researchMode hides guided onboarding & Socratic card, enforces lock overlay, and resets on verified postMessage", () => {
  const wbJs = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-argument-workbench/app.js"), "utf8");
  assert.match(wbJs, /initControlledResearchMode/);
  assert.match(wbJs, /SADE_RESEARCH_RESET_WORKSPACE/);
  assert.match(wbJs, /SADE_RESEARCH_SET_LOCK/);
  assert.match(wbJs, /researchWorkbenchLockOverlay/);
  assert.match(wbJs, /event\.origin !== window\.location\.origin/);
});

test("P5G25-ISOLATION-03: Console never extracts or stores raw Workbench statement text in evaluation records", () => {
  const appJs = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-research-console/app.js"), "utf8");
  assert.doesNotMatch(appJs, /workbench-iframe.*contentDocument/);
  assert.doesNotMatch(appJs, /rawStatement|premiseText|statementText/i);
});

// =============================================================================
// 7. MONOTONIC TASK TIMING (P5G25-TIMER-01..03)
// =============================================================================

test("P5G25-TIMER-01: finishTaskForReview() freezes task duration before observer evaluation time elapses", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-WWWW",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  m.startTask("T1_CONFIRM_PREMISE", 10000);
  const frozen = m.finishTaskForReview(22500);
  assert.equal(frozen.frozenDurationMs, 12500);
  assert.equal(frozen.taskState, TASK_STATES.AWAITING_OBSERVER_REVIEW);
  // 60 seconds pass while observer fills out rubric
  assert.equal(m.getElapsedMs(82500), 12500);
  const rec = m.recordTaskOutcome(
    { taskId: "T1_CONFIRM_PREMISE", taskStatus: "completed", assistanceLevel: "L0_none", errorCategory: "none" },
    validateEvaluationRecord,
    82500
  );
  assert.equal(rec.durationMs, 12500, "Observer review delay must NEVER inflate participant task duration");
});

test("P5G25-TIMER-02: Paused intervals are excluded from monotonic elapsed time", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-XXXX",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  m.startTask("T1_CONFIRM_PREMISE", 1000);
  m.pauseTask(4000);   // +3000
  m.resumeTask(24000); // 20s paused
  m.pauseTask(29000);  // +5000
  m.resumeTask(39000); // 10s paused
  const frozen = m.finishTaskForReview(41000); // +2000
  assert.equal(frozen.frozenDurationMs, 10000);
});

test("P5G25-TIMER-03: Manual duration override is recorded in auditable manualDurationOverrides", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-YYYY",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  m.startTask("T1_CONFIRM_PREMISE", 1000);
  m.finishTaskForReview(11000);
  const rec = m.recordTaskOutcome(
    {
      taskId: "T1_CONFIRM_PREMISE",
      taskStatus: "completed",
      assistanceLevel: "L0_none",
      errorCategory: "none",
      durationMs: 14000,
      manualDurationOverrideReason: "Stopwatch verified"
    },
    validateEvaluationRecord,
    15000
  );
  assert.equal(rec.durationMs, 14000);
  assert.equal(m.manualDurationOverrides.length, 1);
  assert.equal(m.manualDurationOverrides[0].measuredDurationMs, 10000);
  assert.equal(m.manualDurationOverrides[0].overriddenDurationMs ?? m.manualDurationOverrides[0].recordedDurationMs ?? m.manualDurationOverrides[0].overrideMs, 14000);
});

// =============================================================================
// 8. SHARED SCIENTIFIC VERDICT ENGINE (P5G25-REPORT-01..03)
// =============================================================================

test("P5G25-REPORT-01: CLI pilot-report-generator and browser eval-engine share exact computeHumanPilotVerdict parity", () => {
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-ZZZZ",
    sessionId: generateOrderedSessionId(1, 1700000000000),
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  completeAllSixTasks(m);

  const analysis = analyzePilotEvaluationDataset(m.records, PROTOCOL, { safetyEvents: [] });
  const sharedRes = computeHumanPilotVerdict(analysis);
  const cliReport = generatePilotEvaluationReport({
    protocolVersion: "1.1.0",
    records: m.records,
    safetyEvents: []
  });

  assert.equal(sharedRes.verdict, HUMAN_PILOT_VERDICTS.NOT_CONDUCTED);
  assert.equal(cliReport.verdicts.HUMAN_PILOT_EVIDENCE, sharedRes.verdict);

  // Also test with 3 human participants meeting all gates
  const humanRecords = [];
  for (let i = 1; i <= 3; i++) {
    const hm = new ExperimentSessionMachine({
      protocol: PROTOCOL,
      participantCode: `P0${i}-HUM${i}`,
      sessionId: generateOrderedSessionId(1, 1700000000000 + i * 10000),
      evidenceProvenance: "human_participant"
    });
    hm.grantConsent();
    completeAllSixTasks(hm);
    humanRecords.push(...hm.records);
  }
  const hAnalysis = analyzePilotEvaluationDataset(humanRecords, PROTOCOL, { safetyEvents: [] });
  const hShared = computeHumanPilotVerdict(hAnalysis);
  const hCli = generatePilotEvaluationReport({
    protocolVersion: "1.1.0",
    records: humanRecords,
    safetyEvents: []
  });
  assert.equal(hShared.verdict, HUMAN_PILOT_VERDICTS.EXPLORATORY_PILOT_PASSED);
  assert.equal(hCli.verdicts.HUMAN_PILOT_EVIDENCE, hShared.verdict);
});

test("P5G25-REPORT-02: computeHumanPilotVerdict handles null/invalid/stopped/failed analyses without throwing", () => {
  assert.equal(computeHumanPilotVerdict(null).verdict, HUMAN_PILOT_VERDICTS.INVALID_DATASET);
  assert.equal(
    computeHumanPilotVerdict({
      valid: true,
      human: { participantCount: 0, acceptanceGates: { overallPilotGate: "NOT_CONDUCTED" } }
    }).verdict,
    HUMAN_PILOT_VERDICTS.NOT_CONDUCTED
  );
  assert.equal(
    computeHumanPilotVerdict({
      valid: true,
      human: { participantCount: 3, proofReplayMismatchCount: 1, acceptanceGates: { overallPilotGate: "FAIL" } }
    }).verdict,
    HUMAN_PILOT_VERDICTS.PILOT_GATES_FAILED
  );
  assert.equal(
    computeHumanPilotVerdict({
      valid: true,
      human: { participantCount: 2, acceptanceGates: { overallPilotGate: "INSUFFICIENT_SAMPLE" } }
    }).verdict,
    HUMAN_PILOT_VERDICTS.IN_PROGRESS_INSUFFICIENT_SAMPLE
  );
});

test("P5G25-REPORT-03: Repo hygiene covers sade-research-bundle*.json and docs/pilot-kit/ is synced to 1.1.0", () => {
  const gitignore = fs.readFileSync(path.join(REPO_ROOT, ".gitignore"), "utf8");
  const assetsignore = fs.readFileSync(path.join(REPO_ROOT, ".assetsignore"), "utf8");
  assert.match(gitignore, /sade-research-bundle\*\.json/);
  assert.match(assetsignore, /sade-research-bundle\*\.json/);

  const hygiene = auditRepositoryParticipantExportHygiene(REPO_ROOT);
  assert.equal(hygiene.clean, true, `Unexpected hygiene violations: ${JSON.stringify(hygiene.violations)}`);

  for (const docFile of [
    "docs/pilot-kit/participant-information-and-consent-tr.md",
    "docs/pilot-kit/participant-tasks-tr.md",
    "docs/pilot-kit/observer-guide-and-rubric.md"
  ]) {
    const text = fs.readFileSync(path.join(REPO_ROOT, docFile), "utf8");
    assert.match(text, /sade-track-a-human-usability@1\.1\.0/, `${docFile} must reference 1.1.0`);
    assert.doesNotMatch(text, /sade-track-a-human-usability@1\.0\.0/, `${docFile} must not reference stale 1.0.0`);
  }
});

// =============================================================================
// 9. TURKISH UX & SEMANTIC LABELS (P5G25-UX-01..03)
// =============================================================================

test("P5G25-UX-01: Friendly Turkish task titles (T1..T6) and sticky task bar are present", () => {
  const appJs = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-research-console/app.js"), "utf8");
  const css = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-research-console/styles.css"), "utf8");
  assert.match(appJs, /T1 — Öncül oluşturma ve onaylama/);
  assert.match(appJs, /T2 — Koşullu mantıksal çıkarım/);
  assert.match(appJs, /T3 — Kanıtı inceleme/);
  assert.match(appJs, /T4 — Belirsiz bir ifadeyi değerlendirme/);
  assert.match(appJs, /T5 — Çelişki ve önerme revizyonu/);
  assert.match(appJs, /T6 — Oturum yedekleme ve geri yükleme/);
  assert.match(css, /\.sticky-task-bar[\s\S]*?position:\s*sticky/);
});

test("P5G25-UX-02: Clarified Turkish logical status labels are present in Workbench without breaking internal status keys", () => {
  const wbJs = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-argument-workbench/app.js"), "utf8");
  assert.match(wbJs, /entailed:[\s\S]{0,80}Türetildi/);
  assert.match(wbJs, /contradicted:[\s\S]{0,80}Olumsuzu destekleniyor/);
  assert.match(wbJs, /both:[\s\S]{0,80}Çelişkili destek mevcut/);
  assert.match(wbJs, /unknown:[\s\S]{0,80}Mevcut öncüllerden belirlenemiyor/);
  assert.match(wbJs, /unformalized:[\s\S]{0,80}Biçimsel mantığa dönüştürülmedi/);
});

test("P5G25-UX-03: Structured feedback limit is consistently 280 characters across UI and schema", () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-research-console/index.html"), "utf8");
  assert.match(html, /id="eval-feedback"[^>]*maxlength="280"/);
  assert.doesNotMatch(html, /id="eval-feedback"[^>]*maxlength="500"/);
});

// =============================================================================
// 10. LOCAL SERVER PORT CONFLICT & CLEANUP (P5G25-SERVER-01..02)
// =============================================================================

test("P5G25-SERVER-01: Occupied port produces friendly Turkish EADDRINUSE error with --port and --auto-port guidance", async () => {
  const blocker = http.createServer((_req, res) => res.end("busy"));
  await new Promise((resolve) => blocker.listen(0, "127.0.0.1", resolve));
  const busyPort = blocker.address().port;

  const staged = await stageSadeResearchConsole();
  try {
    await assert.rejects(
      () => startSadeResearchServer({ staged, port: busyPort, autoPort: false }),
      (err) => {
        assert.equal(err.code, "EADDRINUSE");
        assert.match(err.message, /kullanılıyor/i);
        assert.match(err.message, /--port/);
        assert.match(err.message, /--auto-port/);
        return true;
      }
    );
  } finally {
    blocker.close();
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

test("P5G25-SERVER-02: --auto-port automatically falls back to a free 127.0.0.1 port when requested port is occupied", async () => {
  const blocker = http.createServer((_req, res) => res.end("busy"));
  await new Promise((resolve) => blocker.listen(0, "127.0.0.1", resolve));
  const busyPort = blocker.address().port;

  const staged = await stageSadeResearchConsole();
  let srv = null;
  try {
    srv = await startSadeResearchServer({ staged, port: busyPort, autoPort: true });
    assert.notEqual(srv.port, busyPort);
    assert.equal(srv.requestedPort, busyPort);
    assert.match(srv.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    const res = await fetch(srv.url);
    assert.equal(res.status, 200);
  } finally {
    if (srv) await srv.close();
    blocker.close();
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

// =============================================================================
// 11. REAL HEADLESS CHROMIUM E2E — SECTION 17 DEVELOPER REHEARSAL REGRESSION
// =============================================================================

test("P5G25-E2E-REHEARSAL-01: Real Headless Chromium 21-step developer rehearsal across controlled Workbench + Research Console", async () => {
  const chromiumBin = findChromium();
  assert.ok(chromiumBin, "Headless Chromium binary must be available");

  const staged = await stageSadeResearchConsole();
  let srv = null;
  let chromeProc = null;
  let chromeClose = null;
  let userDataDir = null;
  let cdpWb = null;
  let cdpRc = null;

  try {
    srv = await startSadeResearchServer({ staged, port: 0 });
    const cdpPort = await getFreePort();
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-p5g25-e2e-"));

    chromeProc = spawn(
      chromiumBin,
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--disable-dev-shm-usage",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        `--remote-debugging-port=${cdpPort}`,
        "--remote-allow-origins=*",
        "--no-proxy-server",
        `--user-data-dir=${userDataDir}`,
        "about:blank"
      ],
      { stdio: ["ignore", "ignore", "pipe"] }
    );
    chromeClose = new Promise((resolve) => chromeProc.once("close", resolve));

    let wbWsUrl = null;
    for (let i = 0; i < 200; i++) {
      if (chromeProc.exitCode !== null) break;
      try {
        const pages = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
        const page = pages.find((p) => p.type === "page" && p.webSocketDebuggerUrl);
        if (page) {
          wbWsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(wbWsUrl, "Chromium CDP must start");

    // --- PART A: Controlled Workbench (?researchMode=1) — Steps 1-14 of developer rehearsal ---
    cdpWb = await connectCdp(wbWsUrl);
    await cdpWb.call("Page.enable");
    await cdpWb.call("Runtime.enable");
    await cdpWb.call("Network.enable");

    const evalWb = async (expression) => {
      const res = await cdpWb.call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) throw new Error(`Workbench eval error: ${JSON.stringify(res.exceptionDetails)}`);
      return res.result?.value;
    };

    const wbUrl = `${srv.url}workbench/index.html?researchMode=1&protocol=1.1.0`;
    const wbNav = await cdpWb.call("Page.navigate", { url: wbUrl });
    if (wbNav?.errorText && wbNav.errorText.includes("ERR_BLOCKED_BY_ADMINISTRATOR")) {
      const ft = await cdpWb.call("Page.getFrameTree");
      await cdpWb.call("Page.setDocumentContent", {
        frameId: ft.frameTree.frame.id,
        html: buildSelfContainedWorkbenchHtml(staged.publicDir, { researchMode: true })
      });
    }

    let wbReady = false;
    for (let i = 0; i < 100; i++) {
      const hasApi = await evalWb(`typeof window.__SADE_WORKBENCH_RESEARCH__?.isResearchMode === "function"`);
      if (hasApi) {
        wbReady = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(wbReady, "Workbench must mount in controlled researchMode with @sade-local-rc/core SDK");

    // Verify researchMode hides guided onboarding & Socratic card and starts locked
    const initResearchUi = await evalWb(`({
      guidedHidden: document.querySelector(".onboarding-bar")?.classList.contains("hidden"),
      socraticHidden: document.getElementById("strategyHeading")?.closest("section")?.classList.contains("hidden"),
      lockOverlayPresent: !!document.getElementById("researchWorkbenchLockOverlay"),
      isLocked: window.__SADE_WORKBENCH_RESEARCH__.isLocked()
    })`);
    assert.equal(initResearchUi.guidedHidden, true, "Guided onboarding must be hidden in researchMode");
    assert.equal(initResearchUi.socraticHidden, true, "Socratic card must be hidden in researchMode");
    assert.equal(initResearchUi.lockOverlayPresent, true);
    assert.equal(initResearchUi.isLocked, true, "Workbench must start locked before task start");

    // Unlock Workbench (simulating parent console SADE_RESEARCH_SET_LOCK false)
    await evalWb(`window.postMessage({ type: "SADE_RESEARCH_SET_LOCK", locked: false }, "*");`);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(await evalWb(`window.__SADE_WORKBENCH_RESEARCH__.isLocked()`), false);

    // T1: lamba_yaniyor draft -> review -> confirm
    await evalWb(`
      document.getElementById("inputKind").value = "literal";
      document.getElementById("inputKind").dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "lamba_yaniyor";
      document.getElementById("inputNegated").value = "false";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();
    `);
    assert.equal(await evalWb(`window.__SADE_WORKBENCH_RESEARCH__.getPropositionCount()`), 1);

    // T2: lamba_yaniyor -> oda_aydinlanir draft -> confirm -> query oda_aydinlanir -> entailed
    await evalWb(`
      document.getElementById("inputKind").value = "rule";
      document.getElementById("inputKind").dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "lamba_yaniyor";
      document.getElementById("inputConsequent").value = "oda_aydinlanir";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();
      document.getElementById("queryAtom").value = "oda_aydinlanir";
      document.getElementById("formQuery").requestSubmit();
    `);
    const t2Res = await evalWb(`({
      status: window.__SADE_WORKBENCH_RESEARCH__.getLastQueryStatus(),
      badgeText: document.getElementById("queryStatusBadge")?.textContent || ""
    })`);
    assert.equal(t2Res.status, "entailed");
    assert.match(t2Res.badgeText, /Türetildi/);

    // T3: Proof Replay verified in Proofs list
    const proofText = await evalWb(`document.getElementById("proofsList")?.textContent || ""`);
    assert.match(proofText, /Replay: Doğrulandı/);

    // T4: Ambiguous free-text statement -> unformalized draft
    await evalWb(`
      document.getElementById("tabFreeText").click();
      document.getElementById("inputFreeText").value = "Belki bugun hava biraz guzel olabilir";
      document.getElementById("formFreeText").requestSubmit();
    `);
    const draftAstTxt = await evalWb(`document.getElementById("draftAstText")?.textContent || ""`);
    assert.match(draftAstTxt, /unformalized/i);
    await evalWb(`document.getElementById("btnRejectDraft").click(); document.getElementById("tabStructured").click();`);

    // T5: Contradictory premise ¬oda_aydinlanir -> both, irrelevant query deniz_donuyor -> unknown, revision -> unknown
    await evalWb(`
      document.getElementById("inputKind").value = "literal";
      document.getElementById("inputKind").dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "oda_aydinlanir";
      document.getElementById("inputNegated").value = "true";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();
      document.getElementById("queryAtom").value = "oda_aydinlanir";
      document.getElementById("formQuery").requestSubmit();
    `);
    const t5Both = await evalWb(`({
      status: window.__SADE_WORKBENCH_RESEARCH__.getLastQueryStatus(),
      badgeText: document.getElementById("queryStatusBadge")?.textContent || ""
    })`);
    assert.equal(t5Both.status, "both");
    assert.match(t5Both.badgeText, /Çelişkili destek mevcut/);

    // Non-explosion check: deniz_donuyor -> unknown
    await evalWb(`
      document.getElementById("queryAtom").value = "deniz_donuyor";
      document.getElementById("formQuery").requestSubmit();
    `);
    const t5Unknown = await evalWb(`({
      status: window.__SADE_WORKBENCH_RESEARCH__.getLastQueryStatus(),
      badgeText: document.getElementById("queryStatusBadge")?.textContent || ""
    })`);
    assert.equal(t5Unknown.status, "unknown");
    assert.match(t5Unknown.badgeText, /Mevcut öncüllerden belirlenemiyor/);

    // Steps 9-11: Revise/remove conflicting premises -> oda_aydinlanir becomes unknown while rule premise stays intact
    await evalWb(`
      const removeBtns = Array.from(document.querySelectorAll('[data-action="remove"]'));
      // Remove first literal (lamba_yaniyor) and third literal (!oda_aydinlanir), keeping the conditional rule
      if (removeBtns.length >= 3) {
        removeBtns[2].click();
        document.getElementById("btnConfirmRemove").click();
        document.querySelectorAll('[data-action="remove"]')[0].click();
        document.getElementById("btnConfirmRemove").click();
      }
      document.getElementById("queryAtom").value = "oda_aydinlanir";
      document.getElementById("formQuery").requestSubmit();
    `);
    const afterRevisionQuery = await evalWb(`({
      status: window.__SADE_WORKBENCH_RESEARCH__.getLastQueryStatus(),
      propCount: window.__SADE_WORKBENCH_RESEARCH__.getPropositionCount()
    })`);
    assert.equal(afterRevisionQuery.status, "unknown", "Removing supporting premises must retract oda_aydinlanir to unknown");
    assert.equal(afterRevisionQuery.propCount, 1, "Independent conditional rule premise must remain preserved");

    // Re-add lamba_yaniyor and !oda_aydinlanir before T6 snapshot export/restore verification
    await evalWb(`
      document.getElementById("inputKind").value = "literal";
      document.getElementById("inputKind").dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "lamba_yaniyor";
      document.getElementById("inputNegated").value = "false";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();
      document.getElementById("inputAtom").value = "oda_aydinlanir";
      document.getElementById("inputNegated").value = "true";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();
    `);

    // T6: Export snapshot, reject {}, restore valid snapshot
    const validSnapshotJson = await evalWb(`window.__SADE_WORKBENCH_RESEARCH__.exportSnapshotJson()`);
    assert.ok(validSnapshotJson.includes("lamba_yaniyor"));

    await evalWb(`
      document.getElementById("snapshotJsonArea").value = "{}";
      document.getElementById("btnImportSnapshot").click();
    `);
    const badStatusText = await evalWb(`document.getElementById("statusBanner")?.textContent || ""`);
    assert.match(badStatusText, /reddedildi/i);
    assert.equal(await evalWb(`window.__SADE_WORKBENCH_RESEARCH__.getPropositionCount()`), 3);

    await evalWb(`
      document.getElementById("snapshotJsonArea").value = ${JSON.stringify(validSnapshotJson)};
      document.getElementById("btnImportSnapshot").click();
    `);
    assert.equal(await evalWb(`window.__SADE_WORKBENCH_RESEARCH__.getPropositionCount()`), 3);

    // Reset Workbench for new participant via postMessage
    await evalWb(`window.postMessage({ type: "SADE_RESEARCH_RESET_WORKSPACE" }, "*");`);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(await evalWb(`window.__SADE_WORKBENCH_RESEARCH__.getPropositionCount()`), 0, "New participant reset must clear prior premises");

    // --- PART B: Research Console full 6-task flow, export, CLI parity, storage failure, withdrawal ---
    const targetRes = await cdpWb.call("Target.createTarget", { url: "about:blank" });
    const pagesAfter = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    const rcPage = pagesAfter.find((p) => p.id === targetRes.targetId && p.webSocketDebuggerUrl);
    assert.ok(rcPage, "Second Chromium target for Research Console must open");

    cdpRc = await connectCdp(rcPage.webSocketDebuggerUrl);
    await cdpRc.call("Page.enable");
    await cdpRc.call("Runtime.enable");
    await cdpRc.call("Network.enable");

    const evalRc = async (expression) => {
      const res = await cdpRc.call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) throw new Error(`Research Console eval error: ${JSON.stringify(res.exceptionDetails)}`);
      return res.result?.value;
    };

    const rcNav = await cdpRc.call("Page.navigate", { url: srv.url });
    if (rcNav?.errorText && rcNav.errorText.includes("ERR_BLOCKED_BY_ADMINISTRATOR")) {
      const ft = await cdpRc.call("Page.getFrameTree");
      await cdpRc.call("Page.setDocumentContent", {
        frameId: ft.frameTree.frame.id,
        html: buildSelfContainedResearchHtml(staged.publicDir)
      });
    }

    let rcMounted = false;
    for (let i = 0; i < 100; i++) {
      const v = await evalRc(`window.__SADE_RESEARCH_CONSOLE__?.getState()?.protocolVersion || ""`);
      if (v === "1.1.0") {
        rcMounted = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(rcMounted, "Research Console must mount with protocol 1.1.0");

    // Verify safe default simulated_run
    const initRcState = await evalRc(`window.__SADE_RESEARCH_CONSOLE__.getState()`);
    assert.equal(initRcState.evidenceProvenance, "simulated_run");
    assert.equal(initRcState.humanPilotActivated, false);

    // Grant consent & run all 6 tasks sequentially
    await evalRc(`
      var cb = document.getElementById("consent-explicit");
      cb.checked = true;
      cb.dispatchEvent(new Event("change"));
      document.getElementById("btn-grant-consent").click();
    `);

    for (const task of PROTOCOL.tasks) {
      await evalRc(`
        document.getElementById("btn-mode-participant").click();
        document.getElementById("btn-participant-start-task").click();
        document.getElementById("btn-participant-ready-review").click();
        document.getElementById("btn-mode-observer").click();
        if (!document.getElementById("observer-gate-modal").classList.contains("hidden")) {
          document.getElementById("btn-confirm-observer-gate").click();
        }
        document.getElementById("eval-task-id").value = ${JSON.stringify(task.taskId)};
        document.getElementById("eval-task-id").dispatchEvent(new Event("change"));
        document.getElementById("eval-task-status").value = "completed";
        document.getElementById("eval-assistance").value = "L0_none";
        document.getElementById("eval-error-cat").value = "none";
        if (${JSON.stringify(task.taskId)} === "T3_PROOF_INSPECTOR") {
          document.getElementById("eval-comprehension").value = "2";
          document.getElementById("eval-comprehension").dispatchEvent(new Event("change"));
        }
        document.getElementById("btn-save-task-record").click();
      `);
    }

    await evalRc(`document.getElementById("btn-obs-complete-session").click();`);
    const exported = await evalRc(`window.__SADE_RESEARCH_CONSOLE__.exportBundle()`);
    assert.equal(exported.bundleSchemaVersion, BUNDLE_SCHEMA_VERSION);
    assert.equal(exported.records.length, 6);
    assert.equal(exported.sessions.length, 1);
    assert.equal(exported.sessions[0].state, SESSION_STATES.COMPLETED);

    // Verify browser dashboard verdict vs CLI verdict parity
    const browserDashboardText = await evalRc(`
      document.querySelector('[data-subtab="obs-tab-dashboard"]').click();
      document.getElementById("dashboard-verdict-banner")?.textContent || ""
    `);
    const cliReport = generatePilotEvaluationReport({
      protocolVersion: "1.1.0",
      records: exported.records,
      safetyEvents: exported.safetyEvents,
      primarySessionByParticipant: exported.primarySessionByParticipant
    });
    assert.equal(cliReport.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED");
    assert.equal(cliReport.evidenceSummary.humanParticipantCount, 0);
    assert.ok(browserDashboardText.includes(cliReport.verdicts.HUMAN_PILOT_EVIDENCE));

    // Verify storage write error surfaces visible banner (never swallowed)
    await evalRc(`
      window.__SADE_STORAGE_OVERRIDE__ = {
        getItem() { return null; },
        setItem() { throw new Error("QuotaExceededError: simulated disk full"); },
        removeItem() {}
      };
      document.querySelector('[data-subtab="obs-tab-session"]').click();
      document.getElementById("btn-obs-new-participant").click();
      document.getElementById("btn-mode-participant").click();
      var cb = document.getElementById("consent-explicit");
      cb.checked = true;
      cb.dispatchEvent(new Event("change"));
      document.getElementById("btn-grant-consent").click();
      document.getElementById("btn-withdraw-participant").click();
    `);
    const storageBannerVisible = await evalRc(`!document.getElementById("storage-error-banner").classList.contains("hidden")`);
    assert.equal(storageBannerVisible, true, "Storage write error must show visible storage error banner");

    // Restore mock storage and verify confirmed participant deletion + safety stop
    await evalRc(`
      const m2 = new Map();
      window.__SADE_STORAGE_OVERRIDE__ = {
        getItem(k) { return m2.has(k) ? m2.get(k) : null; },
        setItem(k, v) { m2.set(k, String(v)); },
        removeItem(k) { m2.delete(k); }
      };
      document.getElementById("btn-mode-observer").click();
      document.querySelector('[data-subtab="obs-tab-data"]').click();
      const sel = document.getElementById("delete-participant-select");
      if (sel.options.length > 1) sel.selectedIndex = 1;
      const dcb = document.getElementById("confirm-delete-action");
      dcb.checked = true;
      dcb.dispatchEvent(new Event("change"));
      document.getElementById("btn-delete-participant").click();

      document.querySelector('[data-subtab="obs-tab-session"]').click();
      document.getElementById("btn-obs-new-participant").click();
      document.getElementById("btn-mode-participant").click();
      var cb3 = document.getElementById("consent-explicit");
      cb3.checked = true;
      cb3.dispatchEvent(new Event("change"));
      document.getElementById("btn-grant-consent").click();
      document.getElementById("btn-mode-observer").click();
      document.querySelector('[data-subtab="obs-tab-safety"]').click();
      document.getElementById("safety-event-type").value = "proof_replay_mismatch";
      document.getElementById("btn-trigger-safety-stop").click();
    `);
    const finalRc = await evalRc(`window.__SADE_RESEARCH_CONSOLE__.getState()`);
    assert.equal(finalRc.sessionState, "SAFETY_STOPPED");
    assert.equal(finalRc.safetyEventCount, 1);

    // Zero unhandled page/console errors and zero external requests
    assert.equal(cdpWb.events.pageErrors.length, 0, `Workbench pageErrors: ${cdpWb.events.pageErrors.join("; ")}`);
    assert.equal(cdpWb.events.consoleErrors.length, 0, `Workbench consoleErrors: ${cdpWb.events.consoleErrors.join("; ")}`);
    assert.equal(cdpRc.events.pageErrors.length, 0, `Console pageErrors: ${cdpRc.events.pageErrors.join("; ")}`);
    assert.equal(cdpRc.events.consoleErrors.length, 0, `Console consoleErrors: ${cdpRc.events.consoleErrors.join("; ")}`);

    const allUrls = [...cdpWb.events.networkUrls, ...cdpRc.events.networkUrls];
    const extUrls = allUrls.filter(
      (u) => !u.startsWith("http://127.0.0.1") && !u.startsWith("data:") && !u.startsWith("blob:") && u !== "about:blank"
    );
    assert.equal(extUrls.length, 0, `Unexpected external URLs: ${extUrls.join(", ")}`);
  } finally {
    if (cdpRc) cdpRc.close();
    if (cdpWb) cdpWb.close();
    if (chromeProc && chromeProc.exitCode === null && chromeProc.signalCode === null) {
      chromeProc.kill("SIGKILL");
    }
    if (chromeClose) await chromeClose;
    if (srv) await srv.close();
    if (userDataDir) {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
    fs.rmSync(staged.workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
