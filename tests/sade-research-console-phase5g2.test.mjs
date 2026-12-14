import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";

import { REPO_ROOT } from "../scripts/build-sade-sdk.mjs";
import { stageSadeResearchConsole, startSadeResearchServer } from "../scripts/build-sade-research.mjs";
import { loadProtocolRegistry, ACTIVE_PROTOCOL_VERSIONS } from "../evaluation/protocols/registry.mjs";
import {
  validateEvaluationRecord,
  validateEvaluationDataset,
  validateSafetyEvent
} from "../evaluation/protocols/human-pilot-schema.mjs";
import { analyzePilotEvaluationDataset } from "../evaluation/protocols/pilot-analytics.mjs";
import {
  generatePilotEvaluationReport,
  VALID_EVIDENCE_SOURCES
} from "../evaluation/protocols/pilot-report-generator.mjs";
import {
  SESSION_STATES,
  ExperimentSessionMachine,
  ResearchConsoleStore,
  generateParticipantCode,
  generateOrderedSessionId
} from "../pilots/sade-research-console/session-machine.mjs";

function makeValidRecord(protocol, overrides = {}) {
  return {
    schemaVersion: "1.0.0",
    participantCode: "P01-ABCD",
    protocolId: protocol.protocolId,
    protocolVersion: protocol.version,
    protocolFingerprint: protocol.fingerprint,
    sessionId: "s01_init_0001",
    sdkVersion: protocol.sdkVersion,
    appVersion: protocol.appVersion || "7.0.0",
    taskId: "T1_CONFIRM_PREMISE",
    taskStatus: "completed",
    unassistedCompletion: true,
    assistanceLevel: "L0_none",
    durationMs: 12000,
    errorCategory: "none",
    comprehensionScore: null,
    conditionalEntailmentUnderstood: null,
    explicitConsent: true,
    freeTextFeedbackConsent: false,
    structuredFeedback: null,
    evidenceProvenance: "simulated_run",
    ...overrides
  };
}

function findChromium() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.CHROMIUM_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium"
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  return null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function rawHttpStatus(port, requestLine) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, "127.0.0.1", () => {
      sock.write(`${requestLine} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`);
    });
    let raw = "";
    sock.on("data", (chunk) => {
      raw += chunk.toString("utf8");
    });
    sock.on("end", () => {
      const m = raw.match(/^HTTP\/1\.1\s+(\d{3})/);
      resolve({ status: m ? Number(m[1]) : 0, raw });
    });
    sock.on("error", reject);
  });
}

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl);
    const sock = net.connect(Number(u.port), u.hostname);
    const key = crypto.randomBytes(16).toString("base64");
    let handshakeDone = false;
    let buf = Buffer.alloc(0);
    let msgId = 0;
    const pending = new Map();
    const events = { consoleErrors: [], pageErrors: [], networkUrls: [] };

    const sendFrame = (text) => {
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
      for (let i = 0; i < payload.length; i += 1) masked[i] = payload[i] ^ mask[i % 4];
      sock.write(Buffer.concat([header, mask, masked]));
    };

    const call = (method, params = {}) =>
      new Promise((res, rej) => {
        const id = ++msgId;
        pending.set(id, { res, rej });
        sendFrame(JSON.stringify({ id, method, params }));
      });

    const handleMessage = (raw) => {
      const msg = JSON.parse(raw);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.rej(new Error(`${msg.error.code}: ${msg.error.message}`));
        else p.res(msg.result);
        return;
      }
      if (msg.method === "Runtime.exceptionThrown") {
        events.pageErrors.push(msg.params?.exceptionDetails?.text || "exception");
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
        events.consoleErrors.push(
          (msg.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ")
        );
      } else if (msg.method === "Network.requestWillBeSent") {
        if (msg.params?.request?.url) events.networkUrls.push(msg.params.request.url);
      }
    };

    sock.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!handshakeDone) {
        const idx = buf.indexOf("\r\n\r\n");
        if (idx === -1) return;
        handshakeDone = true;
        buf = buf.subarray(idx + 4);
        resolve({ call, events, close: () => sock.destroy() });
      }
      while (buf.length >= 2) {
        const b1 = buf[1];
        let len = b1 & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (buf.length < 4) return;
          len = buf.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (buf.length < 10) return;
          len = Number(buf.readBigUInt64BE(2));
          offset = 10;
        }
        if (buf.length < offset + len) return;
        const frame = buf.subarray(offset, offset + len).toString("utf8");
        buf = buf.subarray(offset + len);
        try {
          handleMessage(frame);
        } catch {}
      }
    });

    sock.on("error", reject);
    sock.on("connect", () => {
      sock.write(
        `GET ${u.pathname}${u.search} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      );
    });
  });
}

function buildSelfContainedResearchHtml(publicDir) {
  let html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(publicDir, "styles.css"), "utf8");
  const protocolJson = fs.readFileSync(path.join(publicDir, "vendor/eval/active-protocol.json"), "utf8");
  const evalEngineJs = fs.readFileSync(path.join(publicDir, "vendor/eval/eval-engine.js"), "utf8");
  const sessionMachineJs = fs.readFileSync(path.join(publicDir, "session-machine.mjs"), "utf8");
  let appJs = fs.readFileSync(path.join(publicDir, "app.js"), "utf8");

  const evalDataUrl = `data:text/javascript;base64,${Buffer.from(evalEngineJs, "utf8").toString("base64")}`;
  const machineDataUrl = `data:text/javascript;base64,${Buffer.from(sessionMachineJs, "utf8").toString("base64")}`;

  appJs = appJs
    .replaceAll("./vendor/eval/eval-engine.js", () => evalDataUrl)
    .replaceAll("./session-machine.mjs", () => machineDataUrl);

  html = html.replace(/<iframe[\s\S]*?<\/iframe>/, () => "<div id=\"workbench-iframe\"></div>");
  html = html.replace(
    `<link rel="stylesheet" href="./styles.css" />`,
    () => `<style>${css}</style><script>window.__INLINE_ACTIVE_PROTOCOL__ = ${protocolJson.trim()};</script>`
  );
  html = html.replace(
    `<script type="module" src="./app.js"></script>`,
    () => `<script type="module">${appJs.replace(/<\/script>/g, "<\\/script>")}</script>`
  );
  return html;
}

// =============================================================================
// SECTION 3 PREREQUISITE INTEGRITY TESTS (P5G2-INTEGRITY-01 to 07)
// =============================================================================

test("P5G2-INTEGRITY-01: Missing, corrupt, or duplicate protocol-manifest.json fails closed", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-p5g2-manifest-"));
  try {
    // Copy Track A 1.1.0 protocol without manifest
    fs.copyFileSync(
      path.join(REPO_ROOT, "evaluation/protocols/track-a-human-usability-v1.1.0.json"),
      path.join(tmpDir, "track-a-human-usability-v1.1.0.json")
    );
    assert.throws(
      () => loadProtocolRegistry(tmpDir),
      /fail-closed|manifest/i,
      "Missing manifest must throw fail-closed error"
    );

    // Corrupt JSON manifest
    fs.writeFileSync(path.join(tmpDir, "protocol-manifest.json"), "{ invalid json", "utf8");
    assert.throws(
      () => loadProtocolRegistry(tmpDir),
      /corrupt|parse|manifest/i,
      "Corrupt manifest must throw"
    );

    // Duplicate entry in manifest
    const validManifest = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "evaluation/protocols/protocol-manifest.json"), "utf8")
    );
    const dup = {
      ...validManifest,
      approvedProtocols: [validManifest.approvedProtocols[0], validManifest.approvedProtocols[0]]
    };
    fs.writeFileSync(path.join(tmpDir, "protocol-manifest.json"), JSON.stringify(dup), "utf8");
    assert.throws(
      () => loadProtocolRegistry(tmpDir),
      /duplicate/i,
      "Duplicate manifest entries must throw"
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("P5G2-INTEGRITY-02: comprehensionScore null paired with boolean conditionalEntailmentUnderstood is rejected", () => {
  const registry = loadProtocolRegistry();
  const protocol = registry.get("sade-track-a-human-usability", "1.1.0");

  const badTrue = makeValidRecord(protocol, {
    taskId: "T3_PROOF_INSPECTOR",
    comprehensionScore: null,
    conditionalEntailmentUnderstood: true
  });
  const checkTrue = validateEvaluationRecord(badTrue, protocol);
  assert.equal(checkTrue.valid, false, "comprehensionScore: null + conditionalEntailmentUnderstood: true must fail");

  const badFalse = makeValidRecord(protocol, {
    taskId: "T3_PROOF_INSPECTOR",
    comprehensionScore: null,
    conditionalEntailmentUnderstood: false
  });
  const checkFalse = validateEvaluationRecord(badFalse, protocol);
  assert.equal(checkFalse.valid, false, "comprehensionScore: null + conditionalEntailmentUnderstood: false must fail");

  const bothNull = makeValidRecord(protocol, {
    taskId: "T3_PROOF_INSPECTOR",
    comprehensionScore: null,
    conditionalEntailmentUnderstood: null
  });
  assert.equal(validateEvaluationRecord(bothNull, protocol).valid, true, "Both null must be valid");
});

test("P5G2-INTEGRITY-03: 4-tier verification levels reject arbitrary remoteCiRunId and low-count test summaries", () => {
  assert.ok(VALID_EVIDENCE_SOURCES.includes("owner_provided"));
  assert.ok(VALID_EVIDENCE_SOURCES.includes("independently_verified_by_runner"));

  const fakeReport = generatePilotEvaluationReport({
    protocolVersion: "1.1.0",
    records: [],
    verificationEvidence: {
      baselineCommit: "37df0cf",
      sdkVersion: "0.1.0-rc.1",
      sdkArtifactHash: "69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc",
      testRunSummary: { passed: 1, failed: 0, total: 1 },
      remoteCiRunId: "12345",
      evidenceSource: "owner_provided",
      ciVerificationStatus: "REMOTE_CI_VERIFIED"
    }
  });
  assert.notEqual(
    fakeReport.verdicts.ENGINEERING_READINESS,
    "READY_FOR_CONTROLLED_HUMAN_PILOT",
    "1-test summary must NOT claim READY_FOR_CONTROLLED_HUMAN_PILOT"
  );
  assert.notEqual(
    fakeReport.verificationBasis.verificationLevel,
    "INDEPENDENTLY_VERIFIED_REMOTE_CI",
    "Arbitrary unverified numeric runId must NOT claim INDEPENDENTLY_VERIFIED_REMOTE_CI"
  );
  assert.equal(fakeReport.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED");

  const localReport = generatePilotEvaluationReport({
    protocolVersion: "1.1.0",
    records: [],
    verificationEvidence: {
      commitSha: "37df0cf",
      sdkArtifactHash: "69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc",
      protocolFingerprint: "8650ee80c68503a5a1833c2918e6a32fcc1e87ea9815f66249181e28cd320711",
      environment: "local-sandbox-node",
      testRunSummary: { passed: 608, failed: 0, total: 608 },
      evidenceSource: "independently_verified_by_runner",
      ciVerificationStatus: "PENDING_NEW_VERIFICATION"
    }
  });
  assert.equal(localReport.verificationBasis.verificationLevel, "LOCALLY_EXECUTED_TEST_EVIDENCE");
  assert.equal(localReport.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED");
});

test("P5G2-INTEGRITY-04: Default active Track A protocol is 1.1.0 and cross-version mixing is blocked", () => {
  const registry = loadProtocolRegistry();
  assert.equal(ACTIVE_PROTOCOL_VERSIONS["sade-track-a-human-usability"], "1.1.0");
  const defaultProto = registry.getActive("sade-track-a-human-usability");
  assert.equal(defaultProto.version, "1.1.0");

  const histProto = registry.get("sade-track-a-human-usability", "1.0.0");
  assert.equal(histProto.version, "1.0.0");

  const mixed = [makeValidRecord(defaultProto), makeValidRecord(histProto, { participantCode: "P02-WXYZ" })];
  const check = validateEvaluationDataset(mixed, defaultProto);
  assert.equal(check.valid, false, "Cross-version record mixing must be rejected");
});

test("P5G2-INTEGRITY-05: Primary session lock is deterministic and repeated sessions cannot overwrite primary metrics", () => {
  const registry = loadProtocolRegistry();
  const protocol = registry.get("sade-track-a-human-usability", "1.1.0");
  const store = new ResearchConsoleStore(protocol);

  const alloc1 = store.allocateSession("P01-LOCK", 1700000000000, () => 0.1);
  const alloc2 = store.allocateSession("P01-LOCK", 1700000060000, () => 0.2);
  assert.equal(alloc1.isPrimarySession, true);
  assert.equal(alloc2.isPrimarySession, false);
  assert.equal(store.primarySessionByParticipant["P01-LOCK"], alloc1.sessionId);

  // Primary session fails T1; repeated session succeeds on all tasks
  const records = [
    ...protocol.tasks.map((t) =>
      makeValidRecord(protocol, {
        participantCode: "P01-LOCK",
        sessionId: alloc1.sessionId,
        taskId: t.taskId,
        taskStatus: t.taskId === "T1_CONFIRM_PREMISE" ? "failed" : "completed",
        unassistedCompletion: t.taskId !== "T1_CONFIRM_PREMISE",
        comprehensionScore: t.comprehensionTask ? 2 : null,
        conditionalEntailmentUnderstood: t.comprehensionTask ? true : null,
        evidenceProvenance: "human_participant"
      })
    ),
    ...protocol.tasks.map((t) =>
      makeValidRecord(protocol, {
        participantCode: "P01-LOCK",
        sessionId: alloc2.sessionId,
        taskId: t.taskId,
        taskStatus: "completed",
        unassistedCompletion: true,
        comprehensionScore: t.comprehensionTask ? 2 : null,
        conditionalEntailmentUnderstood: t.comprehensionTask ? true : null,
        evidenceProvenance: "human_participant"
      })
    )
  ];

  const analysis = analyzePilotEvaluationDataset(records, protocol, {
    primarySessionByParticipant: store.primarySessionByParticipant
  });
  assert.equal(analysis.human.criticalTasksParticipantCompletion.rate, 0, "Primary failure must NOT be overwritten by retry");
  assert.equal(analysis.human.repeatedSessionSummary.repeatedSessionCount, 1);
});

test("P5G2-INTEGRITY-06: CLI --safety-events and full Research Console bundle support + proof_replay_mismatch stop gate", () => {
  const registry = loadProtocolRegistry();
  const protocol = registry.get("sade-track-a-human-usability", "1.1.0");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-p5g2-cli-"));

  try {
    const bundlePath = path.join(tmpDir, "bundle.json");
    const outPath = path.join(tmpDir, "report.json");
    const safetyEvents = [
      {
        schemaVersion: "1.0.0",
        participantCode: "P01-SAFE",
        protocolId: protocol.protocolId,
        protocolVersion: protocol.version,
        protocolFingerprint: protocol.fingerprint,
        sessionId: "s01_safe_0001",
        taskId: "T3_PROOF_INSPECTOR",
        eventType: "proof_replay_mismatch",
        severity: "critical",
        explicitConsent: true,
        evidenceProvenance: "human_participant"
      }
    ];
    const records = protocol.tasks.map((t) =>
      makeValidRecord(protocol, {
        participantCode: "P01-SAFE",
        sessionId: "s01_safe_0001",
        taskId: t.taskId,
        comprehensionScore: t.comprehensionTask ? 2 : null,
        conditionalEntailmentUnderstood: t.comprehensionTask ? true : null,
        evidenceProvenance: "human_participant"
      })
    );

    fs.writeFileSync(
      bundlePath,
      JSON.stringify({
        bundleSchemaVersion: "1.0.0",
        protocol: {
          protocolId: protocol.protocolId,
          version: protocol.version,
          fingerprint: protocol.fingerprint
        },
        primarySessionByParticipant: { "P01-SAFE": "s01_safe_0001" },
        records,
        safetyEvents
      }),
      "utf8"
    );

    const cliOut = execFileSync(
      process.execPath,
      [
        path.join(REPO_ROOT, "evaluation/protocols/pilot-report-generator.mjs"),
        "--records",
        bundlePath,
        "--format",
        "json"
      ],
      { encoding: "utf8" }
    );

    const report = JSON.parse(cliOut);
    assert.equal(report.humanResults.proofReplayMismatchCount, 1);
    assert.equal(report.humanResults.acceptanceGates.zeroProofReplayMismatchGate, "FAIL");
    assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, "PILOT_GATES_FAILED");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("P5G2-INTEGRITY-07: Research Console source files have zero src/ imports, zero external CDN/telemetry, and zero participant rubric spoilers", () => {
  const dir = path.join(REPO_ROOT, "pilots/sade-research-console");
  for (const file of ["index.html", "app.js", "styles.css", "session-machine.mjs"]) {
    const content = fs.readFileSync(path.join(dir, file), "utf8");
    assert.doesNotMatch(content, /from\s+["'][^"']*src\//, `${file} must not import repo src/`);
    assert.doesNotMatch(content, /https?:\/\/(cdn|unpkg|jsdelivr|fonts\.googleapis|generativelanguage)/i, `${file} must have zero external CDN/LLM URLs`);
    assert.doesNotMatch(content, /cloudflare|wrangler|D1Database/i, `${file} must have zero Worker/D1 dependencies`);
  }
  const appJs = fs.readFileSync(path.join(dir, "app.js"), "utf8");
  const promptBlock = appJs.match(/PARTICIPANT_TASK_PROMPTS\s*=\s*Object\.freeze\(\{[\s\S]*?\}\);/)?.[0] || "";
  assert.ok(promptBlock.length > 100, "Participant task prompts must be defined");
  assert.doesNotMatch(promptBlock, /expected|rubric|correct answer|dogru cevap|puan/i, "Participant prompts must not leak expected answers or rubric spoilers");
});

// =============================================================================
// SESSION STATE MACHINE & STORE TESTS (P5G2-MACHINE-08)
// =============================================================================

test("P5G2-MACHINE-08: ExperimentSessionMachine enforces strict state transitions, consent, pause/resume, withdrawal, and safety stop", () => {
  const registry = loadProtocolRegistry();
  const protocol = registry.get("sade-track-a-human-usability", "1.1.0");

  const code = generateParticipantCode(1);
  assert.match(code, /^P01-[A-Z2-9]{4}$/);
  const sid1 = generateOrderedSessionId(1, 1700000000000);
  const sid2 = generateOrderedSessionId(2, 1700000001000);
  assert.ok(sid1 < sid2, "Ordered session IDs must sort lexicographically");

  // Consent declined -> terminal
  const declined = new ExperimentSessionMachine({
    protocol,
    participantCode: code,
    sessionId: sid1,
    evidenceProvenance: "simulated_run"
  });
  assert.throws(() => declined.startTask("T1_CONFIRM_PREMISE"), /consent/i);
  declined.declineConsent();
  assert.equal(declined.state, SESSION_STATES.CONSENT_DECLINED);
  assert.throws(() => declined.grantConsent(), /Invalid session state transition/);

  // Normal pause/resume + duplicate task block + completion
  const active = new ExperimentSessionMachine({
    protocol,
    participantCode: code,
    sessionId: sid2,
    evidenceProvenance: "simulated_run"
  });
  active.grantConsent({ freeTextFeedbackConsent: false });
  assert.equal(active.state, SESSION_STATES.READY);
  active.startTask("T1_CONFIRM_PREMISE", 1000);
  assert.equal(active.state, SESSION_STATES.IN_PROGRESS);
  active.pauseTask(4000);
  assert.equal(active.state, SESSION_STATES.TASK_PAUSED);
  active.resumeTask(10000);
  assert.equal(active.state, SESSION_STATES.IN_PROGRESS);
  const rec = active.recordTaskOutcome(
    {
      taskId: "T1_CONFIRM_PREMISE",
      taskStatus: "completed",
      assistanceLevel: "L0_none",
      errorCategory: "none",
      structuredFeedback: "should be stripped because freeTextFeedbackConsent is false"
    },
    validateEvaluationRecord,
    12000
  );
  assert.equal(rec.durationMs, 5000, "Elapsed time must exclude paused interval");
  assert.equal(rec.structuredFeedback, null, "Free text must be null when consent is false");
  assert.throws(
    () =>
      active.recordTaskOutcome(
        { taskId: "T1_CONFIRM_PREMISE", taskStatus: "completed", assistanceLevel: "L0_none", errorCategory: "none" },
        validateEvaluationRecord
      ),
    /duplicate overwrite blocked/i
  );
  assert.throws(() => active.completeSession(), /unrecorded tasks/i);
  for (const remainingTask of protocol.tasks.slice(1)) {
    active.recordTaskOutcome(
      {
        taskId: remainingTask.taskId,
        taskStatus: "skipped",
        assistanceLevel: "L0_none",
        errorCategory: "none"
      },
      validateEvaluationRecord,
      15000
    );
  }
  active.completeSession();
  assert.equal(active.state, SESSION_STATES.COMPLETED);
});

// =============================================================================
// LOCAL HTTP SERVER SECURITY TEST (P5G2-HTTP-09)
// =============================================================================

test("P5G2-HTTP-09: Research Console local HTTP server binds strictly to 127.0.0.1 and rejects traversal, dotfiles, malformed URLs, and POST", async () => {
  const staged = await stageSadeResearchConsole();
  let srv = null;
  try {
    srv = await startSadeResearchServer({ staged, port: 0 });
    assert.match(srv.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);

    for (const route of [
      "/",
      "/index.html",
      "/styles.css",
      "/app.js",
      "/session-machine.mjs",
      "/vendor/eval/eval-engine.js",
      "/vendor/eval/active-protocol.json",
      "/workbench/index.html"
    ]) {
      const res = await fetch(`${srv.url}${route.slice(1)}`);
      assert.equal(res.status, 200, `Expected 200 for ${route}`);
      assert.equal(res.headers.get("access-control-allow-origin"), null);
    }

    assert.equal((await rawHttpStatus(srv.port, "GET /%ZZ")).status, 400);
    assert.equal((await rawHttpStatus(srv.port, "GET /../package.json")).status, 403);
    assert.equal((await rawHttpStatus(srv.port, "GET /%2e%2e/package.json")).status, 403);
    assert.equal((await rawHttpStatus(srv.port, "GET /.env")).status, 403);
    assert.equal((await fetch(srv.url, { method: "POST", body: "x" })).status, 405);
    assert.equal((await fetch(srv.url)).status, 200);
  } finally {
    if (srv) await srv.close();
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

// =============================================================================
// REAL HEADLESS CHROMIUM E2E TEST (P5G2-E2E-10)
// =============================================================================

test("P5G2-E2E-10: Real Headless Chromium E2E covers consent, 6 tasks, observer evaluation, validated export, scientific report, deletion, withdrawal, and safety stop (simulated_run)", async () => {
  const chromiumBin = findChromium();
  assert.ok(chromiumBin, "Headless Chromium binary must be available");

  const staged = await stageSadeResearchConsole();
  let srv = null;
  let chromeProc = null;
  let userDataDir = null;
  let cdp = null;

  try {
    srv = await startSadeResearchServer({ staged, port: 0 });
    const cdpPort = await getFreePort();
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-p5g2-chrome-"));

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

    let wsUrl = null;
    for (let i = 0; i < 200; i += 1) {
      if (chromeProc.exitCode !== null) break;
      try {
        const pages = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
        const page = pages.find((p) => p.type === "page" && p.webSocketDebuggerUrl) || pages.find((p) => p.webSocketDebuggerUrl);
        if (page) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(wsUrl, "Chromium CDP WebSocket must become ready");

    cdp = await connectCdp(wsUrl);
    await cdp.call("Page.enable");
    await cdp.call("Runtime.enable");
    await cdp.call("Network.enable");

    const evalJs = async (expression) => {
      const res = await cdp.call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) {
        throw new Error(`Browser eval exception: ${JSON.stringify(res.exceptionDetails)}`);
      }
      return res.result?.value;
    };

    let loadMode = "direct_http";
    const navRes = await cdp.call("Page.navigate", { url: srv.url });
    if (navRes?.errorText && navRes.errorText.includes("ERR_BLOCKED_BY_ADMINISTRATOR")) {
      loadMode = "sandbox_document_fallback";
      const frameTree = await cdp.call("Page.getFrameTree");
      await cdp.call("Page.setDocumentContent", {
        frameId: frameTree.frameTree.frame.id,
        html: buildSelfContainedResearchHtml(staged.publicDir)
      });
    }

    let mounted = false;
    for (let i = 0; i < 100; i += 1) {
      const state = await evalJs(`window.__SADE_RESEARCH_CONSOLE__?.getState()?.protocolVersion || ""`);
      if (state === "1.1.0") {
        mounted = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
        if (!mounted) { const alertTxt = await evalJs("JSON.stringify({title: document.title, scripts: document.scripts.length, alert: document.getElementById('global-alert')?.textContent, inlineProto: !!window.__INLINE_ACTIVE_PROTOCOL__, badge: document.getElementById('badge-protocol')?.textContent})"); throw new Error(`Not mounted (loadMode=${loadMode}) alert=${alertTxt} pageErrors=${JSON.stringify(cdp.events.pageErrors)} consoleErrors=${JSON.stringify(cdp.events.consoleErrors)}`); }

    // 1. Open Observer Mode via explicit confirmation modal & switch provenance to simulated_run (NEVER human_participant in E2E)
    await evalJs(`
      document.getElementById("btn-mode-observer").click();
      document.getElementById("btn-confirm-observer-gate").click();
      const sel = document.getElementById("obs-provenance-select");
      sel.value = "simulated_run";
      sel.dispatchEvent(new Event("change"));
      document.getElementById("btn-mode-participant").click();
    `);

    const stateBeforeConsent = await evalJs(`window.__SADE_RESEARCH_CONSOLE__.getState()`);
    assert.equal(stateBeforeConsent.evidenceProvenance, "simulated_run");
    assert.equal(stateBeforeConsent.sessionState, "AWAITING_CONSENT");

    // 2. Grant voluntary consent in Participant Mode
    await evalJs(`
      var cb = document.getElementById("consent-explicit");
      cb.checked = true;
      cb.dispatchEvent(new Event("change"));
      document.getElementById("btn-grant-consent").click();
    `);
    assert.equal((await evalJs(`window.__SADE_RESEARCH_CONSOLE__.getState().sessionState`)), "READY");

    // 3. Complete all 6 tasks in Track A 1.1.0 order
    const taskIds = staged.activeProtocol.tasks.map((t) => t.taskId);
    for (const taskId of taskIds) {
      await evalJs(`
        document.getElementById("btn-mode-participant").click();
        document.getElementById("btn-participant-start-task").click();
        document.getElementById("btn-participant-ready-review").click();
        document.getElementById("btn-mode-observer").click();
        document.getElementById("eval-task-id").value = ${JSON.stringify(taskId)};
        document.getElementById("eval-task-id").dispatchEvent(new Event("change"));
        document.getElementById("eval-task-status").value = "completed";
        document.getElementById("eval-assistance").value = "L0_none";
        document.getElementById("eval-error-cat").value = "none";
        document.getElementById("eval-duration-ms").value = "15000";
        if (${JSON.stringify(taskId)} === "T3_PROOF_INSPECTOR") {
          document.getElementById("eval-comprehension").value = "2";
          document.getElementById("eval-comprehension").dispatchEvent(new Event("change"));
        }
        document.getElementById("btn-save-task-record").click();
      `);
    }

    // Complete session & export validated bundle
    await evalJs(`document.getElementById("btn-obs-complete-session").click();`);
    const exportedBundle = await evalJs(`window.__SADE_RESEARCH_CONSOLE__.exportBundle()`);
    assert.equal(exportedBundle.records.length, 6);
    assert.ok(exportedBundle.records.every((r) => r.evidenceProvenance === "simulated_run"));

    // Validate exported bundle with authoritative Node schema & scientific report generator
    const schemaCheck = validateEvaluationDataset(exportedBundle.records, staged.activeProtocol, {
      safetyEvents: exportedBundle.safetyEvents
    });
    assert.equal(schemaCheck.valid, true, `Exported bundle must pass schema validation: ${schemaCheck.errors.join("; ")}`);

    const report = generatePilotEvaluationReport({
      protocolVersion: "1.1.0",
      records: exportedBundle.records,
      safetyEvents: exportedBundle.safetyEvents,
      primarySessionByParticipant: exportedBundle.primarySessionByParticipant
    });
    assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, "NOT_CONDUCTED", "Simulated E2E records must NEVER produce human pilot completion");
    assert.equal(report.evidenceSummary.syntheticOrSimulatedParticipantCount, 1);

    // 4. Delete participant & verify clean removal (explicit confirmation gate)
    await evalJs(`
      document.querySelector('[data-subtab="obs-tab-data"]').click();
      const delCb = document.getElementById("confirm-delete-action");
      delCb.checked = true;
      delCb.dispatchEvent(new Event("change"));
      document.getElementById("btn-delete-participant").click();
    `);
    assert.equal((await evalJs(`window.__SADE_RESEARCH_CONSOLE__.getState().recordCount`)), 0);

    // 5. Verify Participant Withdrawal (WITHDRAWN)
    await evalJs(`
      document.querySelector('[data-subtab="obs-tab-session"]').click();
      document.getElementById("btn-obs-new-participant").click();
      document.getElementById("btn-mode-participant").click();
      var cb = document.getElementById("consent-explicit");
      cb.checked = true;
      cb.dispatchEvent(new Event("change"));
      document.getElementById("btn-grant-consent").click();
      document.getElementById("btn-withdraw-participant").click();
    `);
    assert.equal((await evalJs(`window.__SADE_RESEARCH_CONSOLE__.getState().sessionState`)), "WITHDRAWN");

    // 6. Verify Safety Stop (SAFETY_STOPPED via proof_replay_mismatch)
    await evalJs(`
      document.getElementById("btn-mode-observer").click();
      document.getElementById("btn-obs-new-participant").click();
      document.getElementById("btn-mode-participant").click();
      var cb = document.getElementById("consent-explicit");
      cb.checked = true;
      cb.dispatchEvent(new Event("change"));
      document.getElementById("btn-grant-consent").click();
      document.getElementById("btn-mode-observer").click();
      document.querySelector('[data-subtab="obs-tab-safety"]').click();
      document.getElementById("safety-event-type").value = "proof_replay_mismatch";
      document.getElementById("btn-trigger-safety-stop").click();
    `);
    const finalState = await evalJs(`window.__SADE_RESEARCH_CONSOLE__.getState()`);
    assert.equal(finalState.sessionState, "SAFETY_STOPPED");
    assert.equal(finalState.safetyEventCount, 1);

    // Zero console errors, zero page errors, zero external network requests
    assert.equal(cdp.events.pageErrors.length, 0, `Page errors: ${cdp.events.pageErrors.join("; ")}`);
    assert.equal(cdp.events.consoleErrors.length, 0, `Console errors: ${cdp.events.consoleErrors.join("; ")}`);
    const externalUrls = cdp.events.networkUrls.filter(
      (u) => !u.startsWith("http://127.0.0.1") && !u.startsWith("data:") && !u.startsWith("blob:") && u !== "about:blank"
    );
    assert.equal(externalUrls.length, 0, `Unexpected external URLs: ${externalUrls.join(", ")}`);
  } finally {
    if (cdp) cdp.close();
    if (chromeProc && chromeProc.exitCode === null) chromeProc.kill("SIGKILL");
    if (srv) await srv.close();
    if (userDataDir) try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});
