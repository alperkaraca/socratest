/**
 * SADE Participant Experience — Dedicated Zero-Fallback Strict HTTP E2E Suite (Phase 5G.2.5.3-R2.1)
 *
 * Strictly serves `/experience/` over real `http://127.0.0.1:<port>/experience/` and
 * NEVER falls back to inline HTML or `Page.setDocumentContent`.
 *
 * Run on macOS / CI with:
 *   npm run test:sade-experience:http
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";

import {
  stageSadeResearchConsole,
  startSadeResearchServer
} from "../../scripts/build-sade-research.mjs";

const FORBIDDEN_PARTICIPANT_JARGON = [
  "Atom",
  "AST",
  "Literal",
  "Provenance",
  "Modus Ponens",
  "Entailment",
  "Replay",
  "Snapshot",
  "JSON",
  "Protocol fingerprint",
  "Task ID",
  "AWAITING_OBSERVER_REVIEW",
  "0.1.0-rc.1"
];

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

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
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

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(wsUrl);
    const socket = net.connect({ host: parsed.hostname, port: Number(parsed.port) });
    const key = crypto.randomBytes(16).toString("base64");
    let upgraded = false;
    let recvBuf = Buffer.alloc(0);
    let nextId = 1;
    const pending = new Map();
    const eventListeners = new Map();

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
          socket.end();
          return;
        }
        if (opcode === 0x09) {
          socket.write(Buffer.concat([Buffer.from([0x8a, 0x80]), Buffer.alloc(4)]));
          continue;
        }
        if (opcode === 0x01) {
          const msg = JSON.parse(payload.toString("utf8"));
          if (msg.id && pending.has(msg.id)) {
            const { res, rej } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
            else res(msg.result);
          } else if (msg.method && eventListeners.has(msg.method)) {
            for (const fn of eventListeners.get(msg.method)) {
              fn(msg.params || {});
            }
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
          reject(new Error(`WebSocket upgrade failed: ${headerStr}`));
          return;
        }
        upgraded = true;
        recvBuf = recvBuf.subarray(sep + 4);
        resolve({
          send(method, params = {}) {
            return new Promise((res, rej) => {
              const id = nextId++;
              pending.set(id, { res, rej });
              sendTextFrame(JSON.stringify({ id, method, params }));
            });
          },
          on(method, fn) {
            if (!eventListeners.has(method)) eventListeners.set(method, []);
            eventListeners.get(method).push(fn);
          },
          close() {
            socket.end();
          }
        });
      }
      parseFrames();
    });

    socket.on("error", reject);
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

async function launchStrictHttpBrowser({ url, readyTimeoutMs = 8000, onSpawnInfo = null }) {
  const chromeBin = findChromium();
  assert.ok(chromeBin, "Chromium/Chrome binary is required for strict HTTP E2E verification");
  const debugPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-strict-http-chrome-"));
  const proc = spawn(
    chromeBin,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--disable-extensions",
      "--disable-background-networking",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank"
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );
  if (typeof onSpawnInfo === "function") {
    onSpawnInfo({ proc, userDataDir });
  }

  const chromeClose = new Promise((resolve) => proc.once("close", resolve));
  let cdp = null;
  let closed = false;

  async function close() {
    if (closed) return;
    closed = true;
    if (cdp) {
      try {
        await cdp.send("Browser.close");
      } catch {
        // Ignore if already closed
      }
      try {
        cdp.close();
      } catch {
        // Ignore socket error
      }
    }
    if (proc.exitCode === null && proc.signalCode === null) {
      proc.kill("SIGTERM");
    }
    await Promise.race([chromeClose, new Promise((r) => setTimeout(r, 4000))]);
    if (proc.exitCode === null && proc.signalCode === null) {
      proc.kill("SIGKILL");
      await chromeClose;
    }
    fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 });
  }

  try {
    let targets = null;
    for (let i = 0; i < 60; i += 1) {
      try {
        targets = await httpGetJson(`http://127.0.0.1:${debugPort}/json/list`);
        if (Array.isArray(targets) && targets.some((t) => t.type === "page")) break;
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    const pageTarget = targets?.find((t) => t.type === "page");
    assert.ok(pageTarget?.webSocketDebuggerUrl, "Could not attach to Chromium CDP page target");

    cdp = await connectCdp(pageTarget.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");

    const requestedUrls = [];
    const runtimeExceptions = [];
    cdp.on("Network.requestWillBeSent", (params) => {
      if (params?.request?.url) requestedUrls.push(params.request.url);
    });
    cdp.on("Runtime.exceptionThrown", (params) => {
      runtimeExceptions.push(
        params?.exceptionDetails?.exception?.description ||
          params?.exceptionDetails?.text ||
          JSON.stringify(params)
      );
    });

    await cdp.send("Page.navigate", { url });
    const deadline = Date.now() + readyTimeoutMs;
    let readyState = null;
    while (Date.now() < deadline) {
      const check = await cdp.send("Runtime.evaluate", {
        expression: `JSON.stringify({ href: location.href, ready: document.body?.dataset?.experienceReady || null })`,
        returnByValue: true
      });
      readyState = JSON.parse(check?.result?.value || "{}");
      if (readyState.ready === "1") break;
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.equal(
      readyState?.ready,
      "1",
      `STRICT HTTP E2E FAILED: Chromium could not load ${url} (href=${readyState?.href}, exceptions=${JSON.stringify(runtimeExceptions)})`
    );
    assert.ok(
      String(readyState.href || "").startsWith("http://127.0.0.1:"),
      `Expected real HTTP origin, got ${readyState.href}`
    );

    async function evalJson(expr) {
      const res = await cdp.send("Runtime.evaluate", {
        expression: `(async () => { ${expr} })()`,
        awaitPromise: true,
        returnByValue: true
      });
      if (res.exceptionDetails) {
        throw new Error(`Browser eval failed: ${JSON.stringify(res.exceptionDetails)}`);
      }
      return res.result?.value;
    }

    return { cdp, evalJson, close, requestedUrls, runtimeExceptions };
  } catch (err) {
    await close();
    throw err;
  }
}

test("HTTP-E2E-01: Full UX1..UX6 participant & observer flow strictly over real HTTP 127.0.0.1", async () => {
  const staged = await stageSadeResearchConsole();
  const { server, port } = await startSadeResearchServer({ staged, port: 0 });
  const url = `http://127.0.0.1:${port}/experience/`;
  let browser = null;
  try {
    browser = await launchStrictHttpBrowser({ url });

    for (const reqUrl of browser.requestedUrls) {
      assert.ok(
        reqUrl.startsWith("http://127.0.0.1:") || reqUrl.startsWith("about:") || reqUrl.startsWith("data:") || reqUrl.startsWith("blob:"),
        `Forbidden external network request over HTTP: ${reqUrl}`
      );
    }

    const res = await browser.evalJson(`
      localStorage.clear();
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();

      const recordTask = (taskId, status = "completed", comp = "") => {
        document.getElementById("px-btn-open-observer").click();
        if (!document.getElementById("px-observer-modal").classList.contains("hidden")) {
          document.getElementById("px-btn-confirm-observer").click();
        }
        document.getElementById("obs-task-select").value = taskId;
        document.getElementById("obs-task-select").dispatchEvent(new Event("change"));
        document.getElementById("obs-status-select").value = status;
        document.getElementById("obs-assist-select").value = "L0_none";
        document.getElementById("obs-error-select").value = "none";
        if (comp !== "") document.getElementById("obs-comp-select").value = comp;
        document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
        document.getElementById("px-btn-back-participant").click();
      };

      // UX1: semantic boundary check + real premise confirm
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux1-input").value = "Yağmur yağıyor mu?";
      document.getElementById("px-ux1-preview-btn").click();
      const ux1RejectedQ = document.getElementById("px-ux1-draft-box").classList.contains("hidden");

      document.getElementById("px-ux1-input").value = "Yağmur yağıyor.";
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();
      document.getElementById("px-btn-finish-step").click();
      const ux1RadiosInitially = document.querySelectorAll('input[name="px-ease"]:checked, input[name="px-friction"]:checked').length;
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX1_ADD_THOUGHT");

      // UX2: normative reject + real descriptive connection + query
      document.getElementById("px-btn-begin-step").click();
      const ifSel = document.getElementById("px-ux2-if-select");
      const rainOpt = Array.from(ifSel.options).find((o) => o.textContent.includes("Yağmur yağıyor"));
      ifSel.value = rainOpt.value;
      ifSel.dispatchEvent(new Event("change"));
      document.getElementById("px-ux2-then-input").value = "Şemsiye alınmalı.";
      document.getElementById("px-ux2-then-input").dispatchEvent(new Event("input"));
      document.getElementById("px-ux2-connect-btn").click();
      const ux2NormBlocked = document.getElementById("px-ux2-ask-box").classList.contains("hidden");

      document.getElementById("px-ux2-then-input").value = "Yollar ıslak olur.";
      document.getElementById("px-ux2-then-input").dispatchEvent(new Event("input"));
      document.getElementById("px-ux2-connect-btn").click();
      const qSel = document.getElementById("px-ux2-query-select");
      const wetOpt = Array.from(qSel.options).find((o) => o.textContent.includes("Yollar ıslak"));
      qSel.value = wetOpt.value;
      document.getElementById("px-ux2-ask-btn").click();
      const ux2Result = document.getElementById("px-ux2-result-box").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX2_CONNECT_THOUGHTS");

      // UX3: real verified proof explanation
      document.getElementById("px-btn-begin-step").click();
      const ux3Exp = document.getElementById("px-ux3-explanation-box").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX3_UNDERSTAND_RESULT", "completed", "2");

      // UX4: real conservative ambiguity check
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux4-input").value = "Belki yarın hava açar.";
      document.getElementById("px-ux4-try-btn").click();
      const ux4Out = document.getElementById("px-ux4-result-box").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX4_AMBIGUOUS_PHRASE");

      // UX5: trial_example independent chain + contradiction + unrelated query isolation + revision
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux5-add-example-btn").click();
      const rows1 = Array.from(document.querySelectorAll("#px-ux5-controls .px-info-box"));
      const rainRow1 = rows1.find((r) => r.innerText.includes("Yağmur yağıyor"));
      Array.from(rainRow1.querySelectorAll("button")).find((b) => b.textContent.includes("karşıt")).click();
      const ux5Contra = document.getElementById("px-ux5-result-box").innerText;
      const rows2 = Array.from(document.querySelectorAll("#px-ux5-controls .px-info-box"));
      const rainRow2 = rows2.find((r) => r.innerText.includes("Yağmur yağıyor"));
      Array.from(rainRow2.querySelectorAll("button")).find((b) => b.textContent.includes("değiştir")).click();
      const ux5Rev = document.getElementById("px-ux5-result-box").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX5_REVISE_THOUGHT");

      // UX6: save active proof, genuine SDK corrupt rejection, clear, restore
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux6-save-btn").click();
      document.getElementById("px-ux6-corrupt-btn").click();
      const audit = window.__SADE_PARTICIPANT_EXPERIENCE__.getLastCorruptedBackupAudit();
      document.getElementById("px-ux6-clear-btn").click();
      document.getElementById("px-ux6-restore-btn").click();
      const pvText = document.getElementById("px-participant-view").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX6_SAVE_AND_RESTORE");

      document.getElementById("px-btn-open-observer").click();
      document.getElementById("obs-btn-complete-session").click();
      const rawStored = localStorage.getItem("sade_participant_experience_store_v1");
      const bundle = JSON.parse(rawStored);

      return {
        ux1RejectedQ,
        ux1RadiosInitially,
        ux2NormBlocked,
        ux2Result,
        ux3Exp,
        ux4Out,
        ux5Contra,
        ux5Rev,
        audit,
        pvText,
        rawStored,
        recordCount: bundle.records.length,
        sessionState: bundle.sessions[0]?.state
      };
    `);

    assert.equal(res.ux1RejectedQ, true);
    assert.equal(res.ux1RadiosInitially, 0);
    assert.equal(res.ux2NormBlocked, true);
    assert.ok(res.ux2Result.includes("Girdiğin bilgilere göre bu sonuca ulaşılıyor"));
    assert.ok(res.ux3Exp.includes("Eklediğin düşünce: Yağmur yağıyor."));
    assert.ok(res.ux4Out.includes("Bu cümle birden fazla şekilde yorumlanabilir"));
    assert.ok(res.ux5Contra.includes("İlgisiz sonuç kontrolü"));
    assert.ok(res.ux5Rev.includes("Bağımsız olarak korunan sonuç"));
    assert.equal(res.audit.sdkRestoreInvoked, true);
    assert.equal(res.audit.sdkRejected, true);
    assert.equal(res.audit.fullStateIntact, true);
    assert.equal(res.recordCount, 6);
    assert.equal(res.sessionState, "COMPLETED");
    assert.ok(!res.rawStored.includes("Yağmur yağıyor."), "Raw participant statement must never persist over HTTP");
    for (const term of FORBIDDEN_PARTICIPANT_JARGON) {
      assert.ok(!res.pvText.includes(term), `Jargon "${term}" leaked over real HTTP`);
    }
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});

test("HTTP-E2E-02: Objective completion gate & consecutive participant isolation strictly over real HTTP", async () => {
  const staged = await stageSadeResearchConsole();
  const { server, port } = await startSadeResearchServer({ staged, port: 0 });
  const url = `http://127.0.0.1:${port}/experience/`;
  let browser = null;
  try {
    browser = await launchStrictHttpBrowser({ url });
    const res = await browser.evalJson(`
      localStorage.clear();
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      document.getElementById("px-btn-begin-step").click();
      // Finish UX1 WITHOUT adding any thought -> observer completed MUST be blocked!
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();

      document.getElementById("px-btn-open-observer").click();
      document.getElementById("px-btn-confirm-observer").click();
      document.getElementById("obs-status-select").value = "completed";
      document.getElementById("obs-assist-select").value = "L0_none";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
      const recordsAfterBlocked = window.__SADE_PARTICIPANT_EXPERIENCE__.getStoreBundle().records.length;

      // Start new participant session -> must reset consent & observer lock
      document.getElementById("obs-btn-new-session").click();
      document.getElementById("px-btn-back-participant").click();
      return {
        recordsAfterBlocked,
        consentReset: !document.getElementById("px-consent-explicit").checked,
        observerLockedAgain: !window.__SADE_PARTICIPANT_EXPERIENCE__.isObserverUnlocked()
      };
    `);

    assert.equal(res.recordsAfterBlocked, 0, "Observer must not record completed when UX1 objective criteria are unmet");
    assert.equal(res.consentReset, true);
    assert.equal(res.observerLockedAgain, true);
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});

test("HTTP-E2E-03: Strict HTTP failure cleans up Chromium process and temporary profile directory", async () => {
  const closedPort = await getFreePort();
  let spawnInfo = null;
  await assert.rejects(
    async () => {
      await launchStrictHttpBrowser({
        url: `http://127.0.0.1:${closedPort}/experience/`,
        readyTimeoutMs: 800,
        onSpawnInfo: (info) => {
          spawnInfo = info;
        }
      });
    },
    /STRICT HTTP E2E FAILED/i
  );
  assert.ok(spawnInfo, "Chromium should have been spawned before failing");
  assert.ok(spawnInfo.proc.exitCode !== null || spawnInfo.proc.signalCode !== null, "Chromium must be terminated on failure");
  assert.equal(fs.existsSync(spawnInfo.userDataDir), false, "Temporary Chromium profile must be removed on failure");
});

test("HTTP-E2E-04 (R2.2): Strict HTTP /experience canonical redirect, duplicate connection guard, UX3 derived-proof-only evidence, UX5 independent proof preservation, & UX6 complete restore integrity", async () => {
  const staged = await stageSadeResearchConsole();
  const { server, port } = await startSadeResearchServer({ staged, port: 0 });
  let browser = null;
  try {
    // 1. Open /experience WITHOUT trailing slash -> browser MUST follow 308 redirect to /experience/ and load CSS + JS cleanly
    browser = await launchStrictHttpBrowser({
      url: `http://127.0.0.1:${port}/experience`
    });
    const navRes = await browser.evalJson(`
      const styleSheetsLoaded = Array.from(document.styleSheets).length > 0;
      const api = window.__SADE_PARTICIPANT_EXPERIENCE__;
      const actElig = api.getActivationEligibility();
      const humanBtnDisabled = document.getElementById("obs-btn-activate-human").disabled;
      const hasBypassHook = typeof api.attemptHumanActivation === "function";
      // Attempt programmatic bypass of confirm button in draft mode -> must stay simulated_run
      const confirmBtn = document.getElementById("px-btn-confirm-human");
      confirmBtn.disabled = false;
      confirmBtn.click();
      const provenanceAfterBypassAttempt = api.getMachineState().evidenceProvenance;
      return {
        pathname: window.location.pathname,
        ready: document.body.dataset.experienceReady,
        styleSheetsLoaded,
        actEligible: actElig.eligible,
        humanBtnDisabled,
        hasBypassHook,
        provenanceAfterBypassAttempt
      };
    `);
    assert.equal(navRes.pathname, "/experience/", "Chromium must land canonically on /experience/");
    assert.equal(navRes.ready, "1");
    assert.equal(navRes.styleSheetsLoaded, true, "Stylesheet must load cleanly after /experience -> /experience/ redirect");
    assert.equal(navRes.actEligible, false, "Draft protocol activation eligibility must remain false");
    assert.equal(navRes.humanBtnDisabled, true, "Human pilot activation button must remain disabled in draft");
    assert.equal(navRes.hasBypassHook, false, "Debug hook must not expose an activation bypass");
    assert.equal(navRes.provenanceAfterBypassAttempt, "simulated_run", "Confirm button must fail closed in draft mode");

    // 2. Full R2.2 scientific integrity flow in real browser over real HTTP
    const flowRes = await browser.evalJson(`
      localStorage.clear();
      const api = window.__SADE_PARTICIPANT_EXPERIENCE__;
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();

      const recordTask = (taskId, status = "completed", comp = "") => {
        document.getElementById("px-btn-open-observer").click();
        if (!document.getElementById("px-observer-modal").classList.contains("hidden")) {
          document.getElementById("px-btn-confirm-observer").click();
        }
        document.getElementById("obs-task-select").value = taskId;
        document.getElementById("obs-task-select").dispatchEvent(new Event("change"));
        document.getElementById("obs-status-select").value = status;
        document.getElementById("obs-assist-select").value = "L0_none";
        document.getElementById("obs-error-select").value = "none";
        if (comp !== "") document.getElementById("obs-comp-select").value = comp;
        document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
        document.getElementById("px-btn-back-participant").click();
      };

      // UX1: Add thought A
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux1-input").value = "Yağmur yağıyor.";
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX1_ADD_THOUGHT");

      // UX2: Add A -> B, then try duplicate A -> B (must be blocked!), then query B
      document.getElementById("px-btn-begin-step").click();
      const ifSel = document.getElementById("px-ux2-if-select");
      const rainOpt1 = Array.from(ifSel.options).find((o) => o.textContent.includes("Yağmur yağıyor"));
      ifSel.value = rainOpt1.value;
      ifSel.dispatchEvent(new Event("change"));
      const thenIn = document.getElementById("px-ux2-then-input");
      thenIn.value = "Yollar ıslak olur.";
      thenIn.dispatchEvent(new Event("input"));
      document.getElementById("px-ux2-connect-btn").click();
      const countAfterFirstConn = api.getEngineSummary().thoughts.length;

      // Attempt duplicate connection
      const rainOpt2 = Array.from(ifSel.options).find((o) => o.textContent.includes("Yağmur yağıyor"));
      ifSel.value = rainOpt2.value;
      ifSel.dispatchEvent(new Event("change"));
      thenIn.value = "Yollar ıslak olur.";
      thenIn.dispatchEvent(new Event("input"));
      document.getElementById("px-ux2-connect-btn").click();
      const countAfterDupConn = api.getEngineSummary().thoughts.length;
      const dupNotice = document.getElementById("px-participant-notice").textContent;

      // Query derived conclusion
      const qSel = document.getElementById("px-ux2-query-select");
      const wetOpt = Array.from(qSel.options).find((o) => o.textContent.includes("Yollar ıslak"));
      qSel.value = wetOpt.value;
      document.getElementById("px-ux2-ask-btn").click();

      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX2_CONNECT_THOUGHTS");

      // UX3: Inspect genuine derived proof explanation
      document.getElementById("px-btn-begin-step").click();
      const ux3Evidence = api.getTaskEvidence("UX3_UNDERSTAND_RESULT").flags.verified_explanation_inspected;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX3_UNDERSTAND_RESULT", "completed", "2");

      // UX4: Ambiguous phrase
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux4-input").value = "Belki yarın hava açar.";
      document.getElementById("px-ux4-try-btn").click();
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX4_AMBIGUOUS_PHRASE");

      // UX5: Add trial independent chain, contradict, revise using explicit row selection from HTTP-E2E-01
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux5-add-example-btn").click();
      const rows1 = Array.from(document.querySelectorAll("#px-ux5-controls .px-info-box"));
      const rainRow1 = rows1.find((r) => r.innerText.includes("Yağmur yağıyor"));
      Array.from(rainRow1.querySelectorAll("button")).find((b) => b.textContent.includes("karşıt")).click();
      const rows2 = Array.from(document.querySelectorAll("#px-ux5-controls .px-info-box"));
      const rainRow2 = rows2.find((r) => r.innerText.includes("Yağmur yağıyor"));
      Array.from(rainRow2.querySelectorAll("button")).find((b) => b.textContent.includes("değiştir")).click();
      const ux5Ev = api.getTaskEvidence("UX5_REVISE_THOUGHT");
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordTask("UX5_REVISE_THOUGHT");

      // UX6: Save active independent proof -> corrupt backup SDK rejected -> clear -> restore identical state
      document.getElementById("px-btn-begin-step").click();
      const stateBeforeSave = api.getEngineCanonicalState();
      document.getElementById("px-ux6-save-btn").click();
      document.getElementById("px-ux6-corrupt-btn").click();
      const audit = api.getLastCorruptedBackupAudit();
      document.getElementById("px-ux6-clear-btn").click();
      const countAfterClear = api.getEngineSummary().thoughts.length;
      document.getElementById("px-ux6-restore-btn").click();
      const stateAfterRestore = api.getEngineCanonicalState();
      const ux6Ev = api.getTaskEvidence("UX6_SAVE_AND_RESTORE");

      return {
        countAfterFirstConn,
        countAfterDupConn,
        dupNotice,
        ux3Evidence,
        ux5Satisfied: ux5Ev.satisfied,
        corruptAudit: audit,
        countAfterClear,
        stateMatchesExactly:
          typeof stateBeforeSave.snapshotJson === "string" &&
          stateBeforeSave.snapshotJson.length > 0 &&
          stateBeforeSave.snapshotJson === stateAfterRestore.snapshotJson &&
          stateBeforeSave.reasonJson === stateAfterRestore.reasonJson,
        ux6Satisfied: ux6Ev.satisfied
      };
    `);

    assert.equal(flowRes.countAfterDupConn, flowRes.countAfterFirstConn, "Duplicate connection must not add a second rule");
    assert.match(flowRes.dupNotice, /zaten ekli/i);
    assert.equal(flowRes.ux3Evidence, true);
    assert.equal(flowRes.ux5Satisfied, true);
    assert.equal(flowRes.corruptAudit.sdkRestoreInvoked, true);
    assert.equal(flowRes.corruptAudit.sdkRejected, true);
    assert.equal(flowRes.corruptAudit.fullStateIntact, true);
    assert.equal(flowRes.countAfterClear, 0);
    assert.equal(flowRes.stateMatchesExactly, true);
    assert.equal(flowRes.ux6Satisfied, true);
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});
