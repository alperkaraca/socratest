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
  validateEvaluationDataset,
  validateSafetyEvent
} from "../evaluation/protocols/human-pilot-schema.mjs";
import { analyzePilotEvaluationDataset } from "../evaluation/protocols/pilot-analytics.mjs";
import {
  HUMAN_PILOT_VERDICTS,
  computeHumanPilotVerdict
} from "../evaluation/protocols/pilot-verdict.mjs";
import { generatePilotEvaluationReport } from "../evaluation/protocols/pilot-report-generator.mjs";
const DEFAULT_QUERY_EXPLANATION = "Henüz bir sorgu yapılmadı. Sonuç açıklaması sorguya göre güncellenecek.";
import {
  BUNDLE_SCHEMA_VERSION,
  SESSION_STATES,
  TASK_STATES,
  ExperimentSessionMachine,
  ResearchConsoleStore,
  validateSessionRegistryEntry,
  tombstoneHash
} from "../pilots/sade-research-console/session-machine.mjs";
import {
  stageSadeResearchConsole,
  startSadeResearchServer
} from "../scripts/build-sade-research.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

function connectCdp(wsUrl, { connectTimeoutMs = 10000, commandTimeoutMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(wsUrl);
    const socket = net.connect({ host: parsed.hostname, port: Number(parsed.port) });
    const key = crypto.randomBytes(16).toString("base64");
    let upgraded = false;
    let recvBuf = Buffer.alloc(0);
    let nextId = 1;
    const pending = new Map();
    let failure = null;

    // Settles the connection attempt and every pending command exactly once.
    const fail = (error) => {
      if (failure) return;
      failure = error;
      clearTimeout(connectTimer);
      reject(error);
      for (const { rej } of pending.values()) rej(error);
      pending.clear();
      socket.destroy();
    };
    const connectTimer = setTimeout(
      () => fail(new Error(`CDP connection timed out after ${connectTimeoutMs} ms`)),
      connectTimeoutMs
    );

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
        header.writeUInt32BE(0, 2);
        header.writeUInt32BE(payload.length, 6);
      }
      const masked = Buffer.alloc(payload.length);
      for (let i = 0; i < payload.length; i += 1) {
        masked[i] = payload[i] ^ mask[i % 4];
      }
      socket.write(Buffer.concat([header, mask, masked]));
    };

    const parseFrames = () => {
      while (recvBuf.length >= 2) {
        const b1 = recvBuf[0];
        const b2 = recvBuf[1];
        const opcode = b1 & 0x0f;
        let len = b2 & 0x7f;
        let offset = 2;
        if (len === 126) {
          if (recvBuf.length < 4) return;
          len = recvBuf.readUInt16BE(2);
          offset = 4;
        } else if (len === 127) {
          if (recvBuf.length < 10) return;
          len = recvBuf.readUInt32BE(6);
          offset = 10;
        }
        if (recvBuf.length < offset + len) return;
        const payload = recvBuf.subarray(offset, offset + len);
        recvBuf = recvBuf.subarray(offset + len);
        if (opcode === 0x08) {
          fail(new Error("CDP WebSocket closed by the browser"));
          return;
        }
        if (opcode === 0x09) {
          const pong = Buffer.concat([Buffer.from([0x8a, 0x80]), Buffer.alloc(4)]);
          socket.write(pong);
          continue;
        }
        if (opcode === 0x01) {
          let msg;
          try {
            msg = JSON.parse(payload.toString("utf8"));
          } catch (error) {
            fail(error);
            return;
          }
          if (msg.id && pending.has(msg.id)) {
            const { res, rej } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
            else res(msg.result);
          }
        }
      }
    };

    socket.on("data", (chunk) => {
      recvBuf = Buffer.concat([recvBuf, chunk]);
      if (!upgraded) {
        const sep = recvBuf.indexOf("\r\n\r\n");
        if (sep === -1) return;
        const headerStr = recvBuf.subarray(0, sep).toString("utf8");
        if (!headerStr.includes("101")) {
          fail(new Error(`WebSocket upgrade failed: ${headerStr}`));
          return;
        }
        upgraded = true;
        clearTimeout(connectTimer);
        recvBuf = recvBuf.subarray(sep + 4);
        resolve({
          send(method, params = {}, timeoutMs = commandTimeoutMs) {
            return new Promise((res, rej) => {
              if (failure) {
                rej(failure);
                return;
              }
              const id = nextId++;
              const timer = setTimeout(() => {
                pending.delete(id);
                rej(new Error(`CDP ${method} timed out after ${timeoutMs} ms`));
              }, timeoutMs);
              pending.set(id, {
                res: (value) => { clearTimeout(timer); res(value); },
                rej: (error) => { clearTimeout(timer); rej(error); }
              });
              sendTextFrame(JSON.stringify({ id, method, params }));
            });
          },
          close() {
            fail(new Error("CDP connection closed by the test"));
          }
        });
      }
      parseFrames();
    });

    socket.on("error", fail);
    socket.on("end", () => fail(new Error("CDP socket ended")));
    socket.on("close", () => fail(new Error("CDP socket closed")));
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
  });
}

function httpGetJson(url, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    http
      .get(url, { signal: AbortSignal.timeout(timeoutMs) }, (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("error", reject);
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch (err) {
            reject(err);
          }
        });
      })
      .on("error", reject);
  });
}

function buildSelfContainedConsoleHtml(publicDir) {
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
</script>
<script type="module">
${stripImports(evalEngine)}
${stripImports(machineJs)}
${stripImports(appJs)}
</script>
`;
  return html.replace('<script type="module" src="./app.js"></script>', () => inlinedScript);
}

function buildSelfContainedWorkbenchHtml(publicDir, { researchMode = false } = {}) {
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
  return html.replace('<script type="module" src="./app.js"></script>', () => inlined);
}

// A failed launch happens before the caller's try block, so release its server here.
async function closeServerOnFailure(launch, srv, staged) {
  try {
    return await launch;
  } catch (error) {
    await srv.close();
    fs.rmSync(staged.workDir, { recursive: true, force: true });
    throw error;
  }
}

async function launchBrowserPage(targetUrl, fallbackHtml = null, { launchTimeoutMs = 15000 } = {}) {
  const chromium = findChromium();
  assert.ok(chromium, "Headless Chromium binary is required for Phase 5G.2.5.1 browser tests.");
  const debugPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-5g251-chrome-"));
  const proc = spawn(
    chromium,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--use-mock-keychain",
      "--no-proxy-server",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank"
    ],
    { stdio: "ignore" }
  );

  let cdp = null;
  const exited = new Promise((resolve) => {
    proc.once("exit", resolve);
    proc.once("error", resolve);
  });
  const killOnExit = () => proc.kill("SIGKILL");
  process.once("exit", killOnExit);

  async function close() {
    cdp?.close();
    proc.kill("SIGKILL");
    let timer;
    await Promise.race([exited, new Promise((resolve) => { timer = setTimeout(resolve, 5000); })]);
    clearTimeout(timer);
    process.removeListener("exit", killOnExit);
    try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* ignore */ }
  }

  try {
    let wsUrl = null;
    const deadline = Date.now() + launchTimeoutMs;
    while (!wsUrl && Date.now() < deadline && proc.exitCode === null && proc.signalCode === null) {
      try {
        const targets = await httpGetJson(`http://127.0.0.1:${debugPort}/json/list`);
        wsUrl = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl)?.webSocketDebuggerUrl ?? null;
      } catch {
        // retry
      }
      if (!wsUrl) await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(wsUrl, "Failed to obtain Chromium CDP WebSocket URL");

    cdp = await connectCdp(wsUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    const nav = await cdp.send("Page.navigate", { url: targetUrl });
    if (fallbackHtml && nav?.errorText && nav.errorText.includes("ERR_BLOCKED_BY_ADMINISTRATOR")) {
      const ft = await cdp.send("Page.getFrameTree");
      await cdp.send("Page.setDocumentContent", {
        frameId: ft.frameTree.frame.id,
        html: fallbackHtml
      });
    }
  } catch (error) {
    await close();
    throw error;
  }

  async function evalJs(expression, timeoutMs) {
    const out = await cdp.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    }, timeoutMs);
    if (out.exceptionDetails) {
      throw new Error(`Browser JS exception: ${JSON.stringify(out.exceptionDetails)}`);
    }
    return out.result?.value;
  }

  async function waitFor(predicateExpr, timeoutMs = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ok = await evalJs(predicateExpr, Math.max(1000, timeoutMs - (Date.now() - start)));
      if (ok) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Timed out waiting for: ${predicateExpr}`);
  }

  return { cdp, evalJs, waitFor, close };
}

function buildCompletedSession(store, participantCode, provenance = "simulated_run") {
  let now = 1000;
  const alloc = store.allocateSession(participantCode);
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode,
    sessionId: alloc.sessionId,
    sequenceNumber: alloc.sequenceNumber,
    isPrimarySession: alloc.isPrimarySession,
    evidenceProvenance: provenance,
    clockFn: () => now
  });
  m.grantConsent({ freeTextFeedbackConsent: false });
  for (const t of PROTOCOL.tasks) {
    m.startTask(t.taskId, now);
    now += 4000;
    m.finishTaskForReview(now);
    m.recordTaskOutcome(
      {
        taskId: t.taskId,
        taskStatus: "completed",
        assistanceLevel: "L0_none",
        errorCategory: "none",
        comprehensionScore: t.comprehensionTask ? 2 : null
      },
      validateEvaluationRecord,
      now
    );
  }
  m.completeSession();
  store.commitSession(m);
  return m;
}

// =============================================================================
// 1. P5G251-SCIENCE-01..03: Workbench Scientific Explanation Integrity
// =============================================================================

test("P5G251-SCIENCE-01: Workbench app.js defines SCIENTIFIC_NOTES for all 6 statuses, binds scientificIntegrityText, and exposes readiness marker", () => {
  const wbSrc = fs.readFileSync(path.resolve(__dirname, "../pilots/sade-argument-workbench/app.js"), "utf8");
  assert.match(wbSrc, /export const SCIENTIFIC_NOTES = Object\.freeze\(/);
  for (const key of ["entailed", "contradicted", "both", "unknown", "incomplete", "unformalized"]) {
    assert.match(wbSrc, new RegExp(`\\b${key}\\s*:`), `SCIENTIFIC_NOTES must define ${key}`);
  }
  assert.match(wbSrc, /seçtiğiniz öncüller ve mantık kuralları altında türetilmektedir/);
  assert.match(wbSrc, /türetilmiştir/);
  assert.match(wbSrc, /Henüz bir sorgu yapılmadı\. Sonuç açıklaması sorguya göre güncellenecek\./);
  assert.match(wbSrc, /scientificIntegrityText/);
  assert.match(wbSrc, /__SADE_WORKBENCH_READY__/);
});

test("P5G251-SCIENCE-02: Standalone Workbench updates both queryExplanationText and scientificIntegrityText across entailed, contradicted, both, unknown, revision, snapshot restore, and reset", async () => {
  const staged = await stageSadeResearchConsole();
  const port = await getFreePort();
  const srv = await startSadeResearchServer({ staged, port });
  const browser = await closeServerOnFailure(launchBrowserPage(`${srv.url}workbench/index.html`, buildSelfContainedWorkbenchHtml(staged.publicDir, { researchMode: false })), srv, staged);
  try {
    await browser.waitFor(`Boolean(window.__SADE_WORKBENCH_READY__ === true && document.body?.dataset?.workbenchReady === "1")`);

    const initial = await browser.evalJs(`({
      qText: document.getElementById("queryExplanationText").textContent,
      sText: document.getElementById("scientificIntegrityText")?.textContent ?? null
    })`);
    assert.equal(initial.qText, DEFAULT_QUERY_EXPLANATION);
    assert.equal(initial.sText, DEFAULT_QUERY_EXPLANATION);

    const res = await browser.evalJs(`(() => {
      const readNotes = () => ({
        status: document.getElementById("queryStatusBadge").dataset.status || null,
        qText: document.getElementById("queryExplanationText").textContent,
        sText: document.getElementById("scientificIntegrityText")?.textContent ?? null
      });

      // Add rule yagmur -> islak
      const kind = document.getElementById("inputKind");
      kind.value = "rule";
      kind.dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "yagmur";
      document.getElementById("inputConsequent").value = "islak";
      document.getElementById("inputStatement").value = "Yağmur yağarsa zemin ıslanır.";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();

      // Add literal yagmur
      kind.value = "literal";
      kind.dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "yagmur";
      document.getElementById("inputNegated").value = "false";
      document.getElementById("inputStatement").value = "Yağmur yağıyor.";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();

      // Export entailed snapshot before revision
      document.getElementById("btnExportSnapshot").click();
      const entailedSnapJson = document.getElementById("snapshotJsonArea").value;

      // Query islak -> entailed
      document.getElementById("queryAtom").value = "islak";
      document.getElementById("formQuery").requestSubmit();
      const entailed = readNotes();

      // Revise literal yagmur to negated -> islak becomes unknown
      const flipBtn = document.querySelector('button[data-action="revise-flip"]');
      flipBtn.click();
      const afterRev = readNotes();

      // Query yagmur -> contradicted
      document.getElementById("queryAtom").value = "yagmur";
      document.getElementById("formQuery").requestSubmit();
      const contra = readNotes();

      // Add positive yagmur -> both
      document.getElementById("inputAtom").value = "yagmur";
      document.getElementById("inputNegated").value = "false";
      document.getElementById("inputStatement").value = "Yağmur yağıyor 2.";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();
      const both = readNotes();

      // Restore entailed snapshot -> query yagmur becomes entailed again
      document.getElementById("snapshotJsonArea").value = entailedSnapJson;
      document.getElementById("btnImportSnapshot").click();
      const afterRestore = readNotes();

      // Reset session -> back to default text
      document.getElementById("btnResetSession").click();
      document.getElementById("btnConfirmReset").click();
      const afterReset = readNotes();

      return { entailed, afterRev, contra, both, afterRestore, afterReset };
    })()`);

    for (const field of ["qText", "sText"]) {
      assert.equal(res.entailed.status, "entailed");
      assert.match(res.entailed[field], /seçtiğiniz öncüller ve mantık kuralları altında türetilmektedir/);
      assert.match(res.entailed[field], /türetilmiştir/);
      assert.equal(res.afterRev.status, "unknown");
      assert.match(res.afterRev[field], /yanlış olduğu anlamına gelmez/);
      assert.equal(res.contra.status, "contradicted");
      assert.match(res.contra[field], /değiliyle sonuçlanmaktadır/);
      assert.equal(res.both.status, "both");
      assert.match(res.both[field], /paraconsistent/);
      assert.equal(res.afterRestore.status, "entailed");
      assert.match(res.afterRestore[field], /türetilmiştir/);
      assert.equal(res.afterReset[field], DEFAULT_QUERY_EXPLANATION);
    }
    assert.equal(res.afterReset.status, null);
  } finally {
    await browser.close();
    await srv.close();
    try { fs.rmSync(staged.workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test("P5G251-SCIENCE-03: Workbench ?researchMode=1 updates both queryExplanationText and scientificIntegrityText and resets cleanly", async () => {
  const staged = await stageSadeResearchConsole();
  const port = await getFreePort();
  const srv = await startSadeResearchServer({ staged, port });
  const browser = await closeServerOnFailure(launchBrowserPage(`${srv.url}workbench/index.html?researchMode=1&protocol=1.1.0`, buildSelfContainedWorkbenchHtml(staged.publicDir, { researchMode: true })), srv, staged);
  try {
    await browser.waitFor(`Boolean(window.__SADE_WORKBENCH_READY__ === true && window.__SADE_WORKBENCH_RESEARCH__)`);
    const res = await browser.evalJs(`(() => {
      const initialQ = document.getElementById("queryExplanationText").textContent;
      const initialS = document.getElementById("scientificIntegrityText")?.textContent ?? null;
      window.__SADE_WORKBENCH_RESEARCH__.setWorkbenchLocked(false);
      const kind = document.getElementById("inputKind");
      kind.value = "literal";
      kind.dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "seffaflik";
      document.getElementById("inputNegated").value = "false";
      document.getElementById("inputStatement").value = "Şeffaflık vardır.";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();

      document.getElementById("queryAtom").value = "seffaflik";
      document.getElementById("formQuery").requestSubmit();
      const entailedQ = document.getElementById("queryExplanationText").textContent;
      const entailedS = document.getElementById("scientificIntegrityText")?.textContent ?? null;
      const onboardingHidden = document.querySelector(".onboarding-bar").classList.contains("hidden");

      window.__SADE_WORKBENCH_RESEARCH__.resetWorkbenchCleanly();
      const afterResetQ = document.getElementById("queryExplanationText").textContent;
      const afterResetS = document.getElementById("scientificIntegrityText")?.textContent ?? null;
      return { initialQ, initialS, entailedQ, entailedS, onboardingHidden, afterResetQ, afterResetS };
    })()`);

    assert.equal(res.onboardingHidden, true, "Research mode must keep guided onboarding hidden");
    assert.equal(res.initialQ, DEFAULT_QUERY_EXPLANATION);
    assert.equal(res.initialS, DEFAULT_QUERY_EXPLANATION);
    assert.match(res.entailedQ, /türetilmiştir/);
    assert.match(res.entailedS, /türetilmiştir/);
    assert.equal(res.afterResetQ, DEFAULT_QUERY_EXPLANATION);
    assert.equal(res.afterResetS, DEFAULT_QUERY_EXPLANATION);
  } finally {
    await browser.close();
    await srv.close();
    try { fs.rmSync(staged.workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

// =============================================================================
// 2. P5G251-SCHEMA-01..03: Bundle v2.0.0 sessions[] Strict Allowlist Schema
// =============================================================================

test("P5G251-SCHEMA-01: Rejects bogus session entry and PII fields (e.g. name) in sessions[] atomically", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  buildCompletedSession(store, "P01-GOOD", "simulated_run");
  const baseRecords = store.records.length;
  const baseSessions = store.sessions.length;

  const maliciousBundle = {
    bundleSchemaVersion: BUNDLE_SCHEMA_VERSION,
    protocol: {
      protocolId: PROTOCOL.protocolId,
      version: PROTOCOL.version,
      fingerprint: PROTOCOL.fingerprint
    },
    records: [],
    safetyEvents: [],
    sessions: [
      {
        sessionId: "bogus_sess",
        state: "COMPLETED",
        evidenceProvenance: "human_participant",
        explicitConsent: true,
        name: "synthetic-test-only"
      }
    ]
  };

  const insp = store.inspectBundle(maliciousBundle, validateEvaluationDataset);
  assert.equal(insp.valid, false, "Bogus session with PII field must fail inspection");
  assert.ok(insp.errors.some((e) => /prohibited|unsupported/i.test(e)));
  assert.throws(() => store.mergeBundle(maliciousBundle, validateEvaluationDataset));
  assert.equal(store.records.length, baseRecords, "Atomic rollback must preserve records");
  assert.equal(store.sessions.length, baseSessions, "Atomic rollback must preserve sessions");
});

test("P5G251-SCHEMA-02: Rejects COMPLETED session with pending tasks and mismatched protocol/referential integrity", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const validBundle = store.exportBundle();
  buildCompletedSession(store, "P01-REF1", "simulated_run");
  const exported = store.exportBundle();

  // Case A: COMPLETED session with PENDING task
  const inconsistent = structuredClone(exported);
  inconsistent.sessions[0].taskStates.T6_SNAPSHOT_RESTORE = TASK_STATES.PENDING;
  const checkA = validateSessionRegistryEntry(inconsistent.sessions[0], PROTOCOL, 0);
  assert.equal(checkA.valid, false);
  assert.ok(checkA.errors.some((e) => /incomplete task/i.test(e)));

  // Case B: Referential mismatch between records[] and sessions[]
  const refMismatch = structuredClone(exported);
  refMismatch.sessions[0].participantCode = "P99-FAKE";
  const targetStore = new ResearchConsoleStore(PROTOCOL);
  const inspB = targetStore.inspectBundle(refMismatch, validateEvaluationDataset);
  assert.equal(inspB.valid, false);
  assert.ok(inspB.errors.some((e) => /Referential mismatch/i.test(e)));

  // Case C: Missing sessions array in v2.0.0 bundle
  const missingSessions = structuredClone(validBundle);
  delete missingSessions.sessions;
  const inspC = targetStore.inspectBundle(missingSessions, validateEvaluationDataset);
  assert.equal(inspC.valid, false);
  assert.ok(inspC.errors.some((e) => /v2\.0\.0 must contain a sessions array/i.test(e)));
});

test("P5G251-SCHEMA-03: Rejects duplicate sessionId inside bundle and conflicting sessionId on merge", () => {
  const storeA = new ResearchConsoleStore(PROTOCOL);
  buildCompletedSession(storeA, "P01-DUP1", "simulated_run");
  const bundleA = storeA.exportBundle();

  const dupInBundle = structuredClone(bundleA);
  dupInBundle.sessions.push(structuredClone(bundleA.sessions[0]));
  const storeTarget = new ResearchConsoleStore(PROTOCOL);
  const inspDup = storeTarget.inspectBundle(dupInBundle, validateEvaluationDataset);
  assert.equal(inspDup.valid, false);
  assert.ok(inspDup.errors.some((e) => /Duplicate sessionId/i.test(e)));

  // Conflicting sessionId against existing store
  const modified = structuredClone(bundleA);
  modified.sessions[0].stopReason = "tampered_stop_reason";
  assert.throws(() => storeA.mergeBundle(modified, validateEvaluationDataset), /Session conflict/);
});

// =============================================================================
// 3. P5G251-DELETE-01..02: Persistent Deletion Tombstones & Series Isolation
// =============================================================================

test("P5G251-DELETE-01: Deleted participant cannot be resurrected by merging an old export or after store reload", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  buildCompletedSession(store, "P01-DEL1", "simulated_run");
  const oldExport = store.exportBundle();

  store.deleteParticipant("P01-DEL1");
  assert.equal(store.records.length, 0);
  assert.equal(store.sessions.length, 0);

  // Tombstone must be non-PII SHA-256 hash (never raw participantCode)
  const postDeleteExport = store.exportBundle();
  assert.ok(postDeleteExport.deletionTombstones.participantCodeHashes.includes(tombstoneHash("participant", "P01-DEL1")));
  assert.ok(!JSON.stringify(postDeleteExport.deletionTombstones).includes("P01-DEL1"));

  // Direct merge of old export is blocked
  assert.throws(() => store.mergeBundle(oldExport, validateEvaluationDataset), /Deletion tombstone conflict/);
  assert.equal(store.records.length, 0);

  // Simulate full browser reload from persisted postDeleteExport -> tombstone survives reload and still blocks oldExport
  const reloaded = new ResearchConsoleStore(PROTOCOL);
  reloaded.replaceBundle(postDeleteExport, validateEvaluationDataset, { explicitReplaceConfirmed: true });
  assert.throws(() => reloaded.mergeBundle(oldExport, validateEvaluationDataset), /Deletion tombstone conflict/);
  assert.equal(reloaded.records.length, 0);
});

test("P5G251-DELETE-02: Explicit authorized replaceBundle restores backup, while merge preserves active studySeriesId", () => {
  const store = new ResearchConsoleStore(PROTOCOL, { studySeriesId: "series_original_01" });
  buildCompletedSession(store, "P01-KEEP", "simulated_run");
  const backup = store.exportBundle();

  store.deleteParticipant("P01-KEEP");
  assert.equal(store.records.length, 0);

  // Authorized backup restore via replaceBundle succeeds when explicitly confirmed
  const restored = store.replaceBundle(backup, validateEvaluationDataset, { explicitReplaceConfirmed: true });
  assert.equal(restored.importedRecords, 6);
  assert.equal(store.records.length, 6);

  // Merging a bundle from a different studySeriesId never silently overwrites this.studySeriesId
  const otherStore = new ResearchConsoleStore(PROTOCOL, { studySeriesId: "series_other_99" });
  buildCompletedSession(otherStore, "P02-OTHR", "simulated_run");
  store.mergeBundle(otherStore.exportBundle(), validateEvaluationDataset);
  assert.equal(store.studySeriesId, "series_original_01");
});

// =============================================================================
// 4. P5G251-SAFETY-01..02: Safety Event eventId Collision & Pairing Integrity
// =============================================================================

test("P5G251-SAFETY-01: Same eventId with different safety event content is rejected atomically (never drops privacy_incident)", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const alloc = store.allocateSession("P01-SAF1");
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-SAF1",
    sessionId: alloc.sessionId,
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent();
  m.triggerSafetyStop({ eventType: "data_loss_event", severity: "critical", taskId: "T1_CONFIRM_PREMISE" }, validateSafetyEvent);
  store.commitSession(m);

  const exported = store.exportBundle();
  const sharedEventId = exported.safetyEventIds[0];

  // Idempotent re-merge of identical eventId + identical content succeeds without duplication
  const idempRes = store.mergeBundle(exported, validateEvaluationDataset);
  assert.equal(idempRes.addedSafetyEvents, 0);
  assert.equal(store.safetyEvents.length, 1);

  // Colliding eventId with DIFFERENT event (privacy_incident) MUST fail atomically!
  const collidingBundle = {
    bundleSchemaVersion: BUNDLE_SCHEMA_VERSION,
    protocol: exported.protocol,
    records: [],
    sessions: [],
    safetyEvents: [
      {
        schemaVersion: "1.0.0",
        participantCode: "P02-SAF2",
        protocolId: PROTOCOL.protocolId,
        protocolVersion: PROTOCOL.version,
        protocolFingerprint: PROTOCOL.fingerprint,
        sessionId: "s01_other_saf2",
        taskId: "T2_CONDITIONAL_INFERENCE",
        eventType: "privacy_incident",
        severity: "critical",
        explicitConsent: true,
        evidenceProvenance: "human_participant"
      }
    ],
    safetyEventIds: [sharedEventId]
  };

  assert.throws(() => store.mergeBundle(collidingBundle, validateEvaluationDataset), /Safety event conflict/);
  assert.equal(store.safetyEvents.length, 1);

  // Different eventId preserves BOTH events
  const distinctBundle = structuredClone(collidingBundle);
  distinctBundle.safetyEventIds = ["sev_distinct_privacy_001"];
  const okRes = store.mergeBundle(distinctBundle, validateEvaluationDataset);
  assert.equal(okRes.addedSafetyEvents, 1);
  assert.equal(store.safetyEvents.length, 2);
  assert.ok(store.safetyEvents.some((e) => e.eventType === "privacy_incident"));
});

test("P5G251-SAFETY-02: Rejects mismatched safetyEventIds length and duplicate safetyEventIds within bundle", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const badLenBundle = {
    bundleSchemaVersion: BUNDLE_SCHEMA_VERSION,
    protocol: {
      protocolId: PROTOCOL.protocolId,
      version: PROTOCOL.version,
      fingerprint: PROTOCOL.fingerprint
    },
    records: [],
    sessions: [],
    safetyEvents: [
      {
        schemaVersion: "1.0.0",
        participantCode: "P01-LEN1",
        protocolId: PROTOCOL.protocolId,
        protocolVersion: PROTOCOL.version,
        protocolFingerprint: PROTOCOL.fingerprint,
        sessionId: "s01_len1",
        taskId: "T1_CONFIRM_PREMISE",
        eventType: "data_loss_event",
        severity: "critical",
        explicitConsent: true,
        evidenceProvenance: "simulated_run"
      }
    ],
    safetyEventIds: []
  };

  const inspLen = store.inspectBundle(badLenBundle, validateEvaluationDataset);
  assert.equal(inspLen.valid, false);
  assert.ok(inspLen.errors.some((e) => /length/i.test(e)));

  const dupIdsBundle = structuredClone(badLenBundle);
  dupIdsBundle.safetyEvents.push(structuredClone(badLenBundle.safetyEvents[0]));
  dupIdsBundle.safetyEventIds = ["sev_dup_1", "sev_dup_1"];
  const inspDup = store.inspectBundle(dupIdsBundle, validateEvaluationDataset);
  assert.equal(inspDup.valid, false);
  assert.ok(inspDup.errors.some((e) => /Duplicate safetyEventId/i.test(e)));
});

// =============================================================================
// 5. P5G251-STORAGE-01..02: Persistent Storage Honesty & Concurrent Tab Guard
// =============================================================================

test("P5G251-STORAGE-01: Browser never displays success alert when persistStore fails on mergeBundle or replaceBundle", async () => {
  const staged = await stageSadeResearchConsole();
  const port = await getFreePort();
  const srv = await startSadeResearchServer({ staged, port });
  const browser = await closeServerOnFailure(launchBrowserPage(srv.url, buildSelfContainedConsoleHtml(staged.publicDir)), srv, staged);
  try {
    await browser.waitFor(`Boolean(window.__SADE_RESEARCH_CONSOLE__)`);

    const store = new ResearchConsoleStore(PROTOCOL);
    buildCompletedSession(store, "P01-STG1", "simulated_run");
    const validBundleJson = JSON.stringify(store.exportBundle());

    const res = await browser.evalJs(`(() => {
      // Unlock observer mode
      document.getElementById("btn-mode-observer").click();
      document.getElementById("btn-confirm-observer-gate").click();

      // Inject failing storage override (simulating QuotaExceededError)
      window.__SADE_STORAGE_OVERRIDE__ = {
        getItem: () => null,
        setItem: () => { throw new Error("QuotaExceededError: simulated disk full"); },
        removeItem: () => { throw new Error("StorageUnavailable"); }
      };

      document.getElementById("bundle-json-box").value = ${JSON.stringify(validBundleJson)};
      document.getElementById("btn-import-bundle").click();
      const mergeAlertText = document.getElementById("global-alert").textContent;
      const mergeAlertClass = document.getElementById("global-alert").className;
      const storageBannerVisible = !document.getElementById("storage-error-banner").classList.contains("hidden");

      document.getElementById("confirm-replace-bundle").checked = true;
      document.getElementById("confirm-replace-bundle").dispatchEvent(new Event("change"));
      document.getElementById("btn-replace-bundle").click();
      const replaceAlertText = document.getElementById("global-alert").textContent;
      const replaceAlertClass = document.getElementById("global-alert").className;

      return {
        mergeAlertText,
        mergeAlertClass,
        replaceAlertText,
        replaceAlertClass,
        storageBannerVisible,
        storageHealthy: window.__SADE_RESEARCH_CONSOLE__.getState().storageHealthy
      };
    })()`);

    assert.equal(res.storageHealthy, false);
    assert.equal(res.storageBannerVisible, true);
    assert.ok(res.mergeAlertClass.includes("error"), `Merge alert must be error when storage fails, got: ${res.mergeAlertClass}`);
    assert.match(res.mergeAlertText, /YAZILAMADI|başarısız/i);
    assert.ok(res.replaceAlertClass.includes("error"), `Replace alert must be error when storage fails, got: ${res.replaceAlertClass}`);
    assert.match(res.replaceAlertText, /YAZILAMADI|başarısız/i);
  } finally {
    await browser.close();
    await srv.close();
    try { fs.rmSync(staged.workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test("P5G251-STORAGE-02: Concurrent tab higher storageRevision blocks overwrite and protects prior persisted data", async () => {
  const staged = await stageSadeResearchConsole();
  const port = await getFreePort();
  const srv = await startSadeResearchServer({ staged, port });
  const browser = await closeServerOnFailure(launchBrowserPage(srv.url, buildSelfContainedConsoleHtml(staged.publicDir)), srv, staged);
  try {
    await browser.waitFor(`Boolean(window.__SADE_RESEARCH_CONSOLE__)`);

    const res = await browser.evalJs(`(() => {
      const sentinelPayload = JSON.stringify({
        bundleSchemaVersion: "2.0.0",
        storageRevision: 99,
        records: [],
        safetyEvents: [],
        sessions: []
      });
      let stored = sentinelPayload;
      window.__SADE_STORAGE_OVERRIDE__ = {
        getItem: () => stored,
        setItem: (k, v) => { stored = v; },
        removeItem: () => { stored = null; }
      };

      const persisted = window.__SADE_RESEARCH_CONSOLE__.persistNow();
      return {
        persisted,
        preservedSentinel: stored === sentinelPayload,
        storageHealthy: window.__SADE_RESEARCH_CONSOLE__.getState().storageHealthy,
        bannerTitle: document.getElementById("storage-error-title").textContent
      };
    })()`);

    assert.equal(res.persisted, false, "Higher storageRevision in another tab must block overwrite");
    assert.equal(res.preservedSentinel, true, "Prior persisted data from other tab must remain intact");
    assert.equal(res.storageHealthy, false);
    assert.match(res.bannerTitle, /Eşzamanlı Sekme Çakışması/);
  } finally {
    await browser.close();
    await srv.close();
    try { fs.rmSync(staged.workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

// =============================================================================
// 6. P5G251-REPORT-01..03 & P5G251-LEGACY-01: Scientific Accounting & Parity
// =============================================================================

test("P5G251-REPORT-01: Consented human participant who withdraws before any task does NOT report NOT_CONDUCTED", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const alloc = store.allocateSession("P01-WDRW");
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-WDRW",
    sessionId: alloc.sessionId,
    evidenceProvenance: "human_participant"
  });
  m.grantConsent();
  m.withdraw("participant_requested_withdrawal");
  store.commitSession(m);

  const bundle = store.exportBundle();
  assert.equal(bundle.records.length, 0);
  assert.equal(bundle.sessions.length, 1);

  const report = generatePilotEvaluationReport({
    protocolVersion: "1.1.0",
    records: bundle.records,
    safetyEvents: bundle.safetyEvents,
    sessions: bundle.sessions,
    primarySessionByParticipant: bundle.primarySessionByParticipant
  });

  assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, HUMAN_PILOT_VERDICTS.IN_PROGRESS_INSUFFICIENT_SAMPLE);
  assert.equal(report.humanResults.participantAccounting.enrolledParticipants, 1);
  assert.equal(report.humanResults.participantAccounting.observedParticipants, 0);
  assert.equal(report.humanResults.participantAccounting.withdrawnParticipants, 1);
  assert.equal(report.humanResults.participantAccounting.consentedWithoutTasksParticipants, 1);
});

test("P5G251-REPORT-02: Safety-stopped human session without task records reports PILOT_GATES_FAILED", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const alloc = store.allocateSession("P01-STOP");
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-STOP",
    sessionId: alloc.sessionId,
    evidenceProvenance: "human_participant"
  });
  m.grantConsent();
  m.triggerSafetyStop({ eventType: "privacy_incident", severity: "critical" }, validateSafetyEvent);
  store.commitSession(m);

  const bundle = store.exportBundle();
  const report = generatePilotEvaluationReport({
    protocolVersion: "1.1.0",
    records: bundle.records,
    safetyEvents: bundle.safetyEvents,
    sessions: bundle.sessions,
    primarySessionByParticipant: bundle.primarySessionByParticipant
  });

  assert.equal(report.verdicts.HUMAN_PILOT_EVIDENCE, HUMAN_PILOT_VERDICTS.PILOT_GATES_FAILED);
  assert.equal(report.humanResults.participantAccounting.enrolledParticipants, 1);
  assert.equal(report.humanResults.participantAccounting.safetyStoppedParticipants, 1);
  assert.equal(report.humanResults.privacyIncidentCount, 1);
});

test("P5G251-REPORT-03: 100% CLI <-> Browser verdict and accounting parity on consented-withdrawn human bundle", async () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  const alloc = store.allocateSession("P01-PAR1");
  const m = new ExperimentSessionMachine({
    protocol: PROTOCOL,
    participantCode: "P01-PAR1",
    sessionId: alloc.sessionId,
    evidenceProvenance: "human_participant"
  });
  m.grantConsent();
  m.withdraw("participant_requested_withdrawal");
  store.commitSession(m);
  const bundle = store.exportBundle();

  const cliReport = generatePilotEvaluationReport({
    protocolVersion: "1.1.0",
    records: bundle.records,
    safetyEvents: bundle.safetyEvents,
    sessions: bundle.sessions,
    primarySessionByParticipant: bundle.primarySessionByParticipant
  });

  const staged = await stageSadeResearchConsole();
  const port = await getFreePort();
  const srv = await startSadeResearchServer({ staged, port });
  const browser = await closeServerOnFailure(launchBrowserPage(srv.url, buildSelfContainedConsoleHtml(staged.publicDir)), srv, staged);
  try {
    await browser.waitFor(`Boolean(window.__SADE_RESEARCH_CONSOLE__)`);
    const browserRes = await browser.evalJs(`(() => {
      document.getElementById("btn-mode-observer").click();
      document.getElementById("btn-confirm-observer-gate").click();
      document.getElementById("bundle-json-box").value = ${JSON.stringify(JSON.stringify(bundle))};
      document.getElementById("btn-import-bundle").click();
      return window.__SADE_RESEARCH_CONSOLE__.getComputedVerdict();
    })()`);

    assert.equal(browserRes.verdictInfo.verdict, cliReport.verdicts.HUMAN_PILOT_EVIDENCE);
    assert.deepEqual(
      browserRes.analysis.human.participantAccounting,
      cliReport.humanResults.participantAccounting
    );
  } finally {
    await browser.close();
    await srv.close();
    try { fs.rmSync(staged.workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

test("P5G251-LEGACY-01: Bundle v1.0.0 without sessions[] remains backward compatible without fabricating lifecycle fields", () => {
  const store = new ResearchConsoleStore(PROTOCOL);
  buildCompletedSession(store, "P01-LEG1", "simulated_run");
  const v2 = store.exportBundle();

  const legacyV1 = {
    bundleSchemaVersion: "1.0.0",
    protocol: v2.protocol,
    records: v2.records,
    safetyEvents: v2.safetyEvents
  };

  const target = new ResearchConsoleStore(PROTOCOL);
  const insp = target.inspectBundle(legacyV1, validateEvaluationDataset);
  assert.equal(insp.valid, true);
  assert.ok(insp.warnings.some((w) => /Legacy bundle v1\.0\.0/i.test(w)));

  const mergeRes = target.mergeBundle(legacyV1, validateEvaluationDataset);
  assert.equal(mergeRes.addedRecords, 6);
  assert.equal(target.sessions.length, 0, "Legacy v1.0.0 merge must NOT fabricate sessions[] entries");

  const analysis = analyzePilotEvaluationDataset(target.records, PROTOCOL, {
    safetyEvents: target.safetyEvents,
    sessions: target.sessions
  });
  assert.equal(analysis.valid, true);
  assert.equal(analysis.syntheticOrSimulated.participantAccounting.legacyUnknownLifecycleSessions, 1);
  assert.equal(computeHumanPilotVerdict(analysis).verdict, HUMAN_PILOT_VERDICTS.NOT_CONDUCTED);
});
