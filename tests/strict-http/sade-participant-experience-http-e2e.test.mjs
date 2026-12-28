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
import { fileURLToPath } from "node:url";
import worker from "../../worker.js";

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

function createBoundedDiagnosticBuffer(maxBytes = 8192) {
  let text = "";
  return {
    append(chunk) {
      if (!chunk) return;
      text += typeof chunk === "string" ? chunk : chunk.toString("utf8");
      if (text.length > maxBytes) {
        text = text.slice(text.length - maxBytes);
      }
    },
    getTail(limit = 1500) {
      return text.length > limit ? text.slice(text.length - limit) : text;
    },
    getAll() {
      return text;
    }
  };
}

function readDevToolsActivePort(userDataDir, stderrText = "") {
  const activePortPath = path.join(userDataDir, "DevToolsActivePort");
  try {
    if (fs.existsSync(activePortPath)) {
      const lines = fs
        .readFileSync(activePortPath, "utf8")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const port = Number(lines[0]);
      if (Number.isInteger(port) && port > 0 && port <= 65535) {
        return { port, source: "DevToolsActivePort", browserWsPath: lines[1] || null };
      }
    }
  } catch {
    // File may still be mid-write; retry on next poll
  }
  const match = String(stderrText || "").match(/DevTools listening on ws:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(\d+)\//i);
  if (match) {
    const port = Number(match[1]);
    if (Number.isInteger(port) && port > 0 && port <= 65535) {
      return { port, source: "stderr", browserWsPath: null };
    }
  }
  return null;
}

function isEligiblePageTarget(target) {
  return Boolean(
    target &&
      target.type === "page" &&
      typeof target.webSocketDebuggerUrl === "string" &&
      /^wss?:\/\/[^/\s]+:\d+\/.+/i.test(target.webSocketDebuggerUrl)
  );
}

function connectCdp(wsUrl, { timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(wsUrl);
    } catch (err) {
      reject(new Error(`Invalid CDP WebSocket URL "${wsUrl}": ${err?.message || err}`));
      return;
    }
    const socket = net.connect({ host: parsed.hostname, port: Number(parsed.port) });
    const key = crypto.randomBytes(16).toString("base64");
    let upgraded = false;
    let settled = false;
    let recvBuf = Buffer.alloc(0);
    let nextId = 1;
    const pending = new Map();
    const eventListeners = new Map();

    const failPending = (err) => {
      for (const [, { rej }] of pending) {
        rej(err);
      }
      pending.clear();
    };

    const connectTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        const err = new Error(`CDP WebSocket connection timed out after ${timeoutMs}ms (${wsUrl})`);
        socket.destroy(err);
        reject(err);
      }
    }, timeoutMs);
    connectTimer.unref?.();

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
          const pong = Buffer.concat([Buffer.from([0x8a, 0x80]), Buffer.alloc(4)]);
          socket.write(pong);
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
          clearTimeout(connectTimer);
          if (!settled) {
            settled = true;
            socket.destroy();
            reject(new Error(`WebSocket upgrade failed: ${headerStr}`));
          }
          return;
        }
        upgraded = true;
        settled = true;
        clearTimeout(connectTimer);
        recvBuf = recvBuf.subarray(sep + 4);
        resolve({
          send(method, params = {}) {
            return new Promise((res, rej) => {
              if (socket.destroyed) {
                rej(new Error(`CDP socket already closed before sending ${method}`));
                return;
              }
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
            failPending(new Error("CDP connection closed"));
            socket.end();
            socket.destroy();
          }
        });
      }
      parseFrames();
    });

    socket.on("error", (err) => {
      clearTimeout(connectTimer);
      failPending(err);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    socket.on("close", () => {
      clearTimeout(connectTimer);
      failPending(new Error("CDP WebSocket closed unexpectedly"));
      if (!settled) {
        settled = true;
        reject(new Error(`CDP WebSocket closed before upgrade completed (${wsUrl})`));
      }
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
  });
}

function httpGetText(url, { timeoutMs = 2000 } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const req = http.get(url, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        if (!settled) {
          settled = true;
          resolve({
            statusCode: res.statusCode,
            contentType: res.headers["content-type"] || "",
            body: data
          });
        }
      });
      res.on("error", (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
    });
    req.setTimeout(timeoutMs, () => {
      const err = new Error(`HTTP GET timed out after ${timeoutMs}ms (${url})`);
      req.destroy(err);
    });
    req.on("error", (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

async function httpGetJson(url, { timeoutMs = 2000 } = {}) {
  const res = await httpGetText(url, { timeoutMs });
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`HTTP ${res.statusCode} from ${url}`);
  }
  return JSON.parse(res.body);
}

async function waitForCdpPageTarget({
  userDataDir,
  proc,
  stdoutBuf,
  stderrBuf,
  spawnErrorRef = null,
  startupTimeoutMs = 30000,
  pollIntervalMs = 150,
  requestTimeoutMs = 2000,
  readActivePort = readDevToolsActivePort,
  fetchTargets = httpGetJson
}) {
  const startedAt = Date.now();
  const deadline = startedAt + startupTimeoutMs;
  let attempts = 0;
  let discoveredPort = null;
  let portSource = null;
  let lastTargetsSummary = "none";
  let lastError = null;

  const formatDiagnostics = (reason) => {
    const elapsedMs = Date.now() - startedAt;
    const exitInfo = proc
      ? `exitCode=${proc.exitCode}, signal=${proc.signalCode}`
      : "no-process";
    const stderrTail = stderrBuf ? stderrBuf.getTail(1200).trim() : "";
    const stdoutTail = stdoutBuf ? stdoutBuf.getTail(400).trim() : "";
    return [
      `${reason}`,
      `elapsedMs=${elapsedMs}/${startupTimeoutMs}`,
      `attempts=${attempts}`,
      `debugPort=${discoveredPort ?? "unassigned"} (${portSource || "none"})`,
      `process=(${exitInfo})`,
      `lastTargets=${lastTargetsSummary}`,
      lastError ? `lastError=${lastError}` : null,
      stderrTail ? `stderrTail=${JSON.stringify(stderrTail)}` : null,
      stdoutTail ? `stdoutTail=${JSON.stringify(stdoutTail)}` : null
    ]
      .filter(Boolean)
      .join(" | ");
  };

  while (Date.now() < deadline) {
    attempts += 1;
    if (spawnErrorRef?.error) {
      throw new Error(formatDiagnostics(`Chromium failed to spawn: ${spawnErrorRef.error.message || spawnErrorRef.error}`));
    }
    if (proc && (proc.exitCode !== null || proc.signalCode !== null)) {
      throw new Error(formatDiagnostics("Chromium process exited before a CDP page target became ready"));
    }

    if (!discoveredPort) {
      const portInfo = readActivePort(userDataDir, stderrBuf ? stderrBuf.getAll() : "");
      if (portInfo?.port) {
        discoveredPort = portInfo.port;
        portSource = portInfo.source || "unknown";
      }
    }

    if (discoveredPort) {
      const remainingMs = Math.max(100, deadline - Date.now());
      try {
        const targets = await fetchTargets(`http://127.0.0.1:${discoveredPort}/json/list`, {
          timeoutMs: Math.min(requestTimeoutMs, remainingMs)
        });
        if (Array.isArray(targets)) {
          lastTargetsSummary =
            targets.length === 0
              ? "[]"
              : `[${targets.map((t) => `${t?.type || "unknown"}(ws=${Boolean(t?.webSocketDebuggerUrl)})`).join(", ")}]`;
          const pageTarget = targets.find((t) => isEligiblePageTarget(t));
          if (pageTarget) {
            return {
              debugPort: discoveredPort,
              portSource,
              pageTarget,
              attempts,
              elapsedMs: Date.now() - startedAt
            };
          }
          lastError = "No eligible CDP page target with valid webSocketDebuggerUrl yet";
        } else {
          lastTargetsSummary = typeof targets;
          lastError = "Unexpected non-array response from /json/list";
        }
      } catch (err) {
        lastError = err?.message || String(err);
      }
    } else {
      lastError = "DevToolsActivePort not yet written";
    }

    const sleepMs = Math.min(pollIntervalMs, Math.max(0, deadline - Date.now()));
    if (sleepMs > 0) {
      await new Promise((r) => setTimeout(r, sleepMs));
    }
  }

  throw new Error(formatDiagnostics("Could not attach to Chromium CDP page target within startup timeout"));
}

async function launchStrictHttpBrowser({
  url,
  readyProbe = 'document.body?.dataset?.experienceReady || null',
  localNetworkOnly = false,
  readyTimeoutMs = 8000,
  startupTimeoutMs = 30000,
  onSpawnInfo = null
}) {
  const chromeBin = findChromium();
  assert.ok(chromeBin, "Chromium/Chrome binary is required for strict HTTP E2E verification");
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-strict-http-chrome-"));
  const stdoutBuf = createBoundedDiagnosticBuffer(8192);
  const stderrBuf = createBoundedDiagnosticBuffer(8192);
  const spawnErrorRef = { error: null };
  const proc = spawn(
    chromeBin,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--disable-extensions",
      "--disable-background-networking",
      ...(localNetworkOnly ? [
        "--no-proxy-server",
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"
      ] : []),
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "about:blank"
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );
  proc.stdout?.on("data", (chunk) => stdoutBuf.append(chunk));
  proc.stderr?.on("data", (chunk) => stderrBuf.append(chunk));
  proc.once("error", (err) => {
    spawnErrorRef.error = err;
  });
  if (typeof onSpawnInfo === "function") {
    onSpawnInfo({ proc, userDataDir });
  }

  const chromeClose = new Promise((resolve) => {
    proc.once("close", resolve);
    proc.once("error", resolve);
  });
  let cdp = null;
  let closed = false;

  async function close() {
    if (closed) return;
    closed = true;
    if (cdp) {
      try {
        await Promise.race([
          cdp.send("Browser.close"),
          new Promise((r) => setTimeout(r, 1500))
        ]);
      } catch {
        // Ignore if already closed
      }
      try {
        cdp.close();
      } catch {
        // Ignore socket error
      }
    }
    if (proc.exitCode === null && proc.signalCode === null && !spawnErrorRef.error) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // Ignore if already exited
      }
    }
    await Promise.race([chromeClose, new Promise((r) => setTimeout(r, 4000))]);
    if (proc.exitCode === null && proc.signalCode === null && !spawnErrorRef.error) {
      try {
        proc.kill("SIGKILL");
      } catch {
        // Ignore if already exited
      }
      await Promise.race([chromeClose, new Promise((r) => setTimeout(r, 2000))]);
    }
    fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 });
  }

  try {
    const { pageTarget } = await waitForCdpPageTarget({
      userDataDir,
      proc,
      stdoutBuf,
      stderrBuf,
      spawnErrorRef,
      startupTimeoutMs
    });

    cdp = await connectCdp(pageTarget.webSocketDebuggerUrl, { timeoutMs: 5000 });
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Network.enable");

    const requestedUrls = [];
    const runtimeExceptions = [];
    const blockedUrls = [];
    const interceptionErrors = [];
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

    if (localNetworkOnly) {
      const localOrigin = new URL(url).origin;
      cdp.on("Fetch.requestPaused", ({ request, requestId }) => {
        const allowed = new URL(request.url).origin === localOrigin;
        if (!allowed) blockedUrls.push(request.url);
        const command = allowed
          ? cdp.send("Fetch.continueRequest", { requestId })
          : cdp.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
        command.catch(error => interceptionErrors.push(error.message));
      });
      await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "http*://*" }] });
    }

    const navigation = await cdp.send("Page.navigate", { url });
    if (localNetworkOnly) {
      assert.equal(navigation.errorText, undefined, `STRICT HTTP E2E FAILED: Chromium navigation failed for ${url}`);
    }
    const deadline = Date.now() + readyTimeoutMs;
    let readyState = null;
    while (Date.now() < deadline) {
      const check = await cdp.send("Runtime.evaluate", {
        expression: `JSON.stringify({ href: location.href, ready: (${readyProbe}) })`,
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

    return { cdp, evalJson, close, requestedUrls, runtimeExceptions, blockedUrls, interceptionErrors };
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
      const defaultProvenance = api.getMachineState().evidenceProvenance;
      const humanBtnDisabled = document.getElementById("obs-btn-activate-human").disabled;
      const hasBypassHook = typeof api.attemptHumanActivation === "function";
      // Attempt programmatic bypass of confirm button WITHOUT 3 checkboxes checked -> must fail closed
      const confirmBtn = document.getElementById("px-btn-confirm-human");
      confirmBtn.disabled = false;
      confirmBtn.click();
      const provenanceAfterBypassAttempt = api.getMachineState().evidenceProvenance;
      return {
        pathname: window.location.pathname,
        ready: document.body.dataset.experienceReady,
        styleSheetsLoaded,
        protocolStatus: api.getProtocol().status,
        actEligible: actElig.eligible,
        defaultProvenance,
        humanBtnDisabled,
        hasBypassHook,
        provenanceAfterBypassAttempt
      };
    `);
    assert.equal(navRes.pathname, "/experience/", "Chromium must land canonically on /experience/");
    assert.equal(navRes.ready, "1");
    assert.equal(navRes.styleSheetsLoaded, true, "Stylesheet must load cleanly after /experience -> /experience/ redirect");
    assert.equal(navRes.protocolStatus, "frozen", "Staged freeze candidate must load frozen status");
    assert.equal(navRes.actEligible, true, "Frozen candidate activation eligibility must pass all 5 checks over HTTP");
    assert.equal(navRes.defaultProvenance, "simulated_run", "Session must always default to simulated_run");
    assert.equal(navRes.humanBtnDisabled, false, "Human pilot activation button must be reachable pre-consent on verified frozen candidate");
    assert.equal(navRes.hasBypassHook, false, "Debug hook must not expose an activation bypass");
    assert.equal(navRes.provenanceAfterBypassAttempt, "simulated_run", "Confirm button must fail closed when checkboxes are unchecked");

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

test("SC-R0.2: real Chromium uses the local-only Worker and never requests production services", async t => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".jpg": "image/jpeg",
    ".png": "image/png"
  };
  const requests = [];
  const leakedBindings = [];
  const serverErrors = [];
  const env = {
    SADE_RUNTIME_MODE: "preview",
    ASSETS: {
      fetch(request) {
        const pathname = new URL(request.url).pathname;
        const file = path.join(root, pathname === "/" ? "index.html" : pathname);
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
          return new Response("Not Found", { status: 404 });
        }
        return new Response(request.method === "HEAD" ? null : fs.readFileSync(file), {
          headers: { "Content-Type": contentTypes[path.extname(file)] ?? "application/octet-stream" }
        });
      }
    }
  };
  for (const name of ["SOCRATEST_DB", "SOCRATEST_RL", "GEMINI_API_KEY"]) {
    Object.defineProperty(env, name, { get() {
      leakedBindings.push(name);
      throw new Error("Preview used a protected binding");
    } });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const { port } = server.address();
      const url = new URL(req.url, `http://127.0.0.1:${port}`);
      requests.push([req.method, url.pathname]);
      const result = await worker.fetch(new Request(url, { method: req.method, headers: req.headers }), env);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      serverErrors.push(error.message);
      res.writeHead(500).end();
    }
  });
  let browser;
  t.after(async () => {
    try {
      await browser?.close();
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await launchStrictHttpBrowser({
    url: origin + "/",
    readyProbe: 'window.__socratestTestApi ? "1" : null',
    localNetworkOnly: true
  });

  const flow = await browser.evalJson(`
    const api = window.__socratestTestApi;
    api.setEngineMode("local");
    await api.startDialogue(null, "Adalet ve özgürlük ilişkisi");
    const started = Boolean(api.getState().currentNode?.question);
    const health = await fetch("/api/socratest").then(response => response.json());
    const memory = await fetch("/api/memory/status").then(response => response.json());
    const write = await fetch("/api/socratest", { method: "POST", body: "{}" });
    const userData = await fetch("/api/memory/export");
    const research = await fetch("/evaluation/participant-exports/example.json");
    return { started, configured: health.configured, d1: memory.readiness.hasD1Binding,
      write: write.status, userData: userData.status, research: research.status };
  `);
  assert.deepEqual(flow, { started: true, configured: false, d1: false, write: 503, userData: 503, research: 404 });
  assert.deepEqual(leakedBindings, []);
  assert.deepEqual(serverErrors, []);
  assert.deepEqual(browser.interceptionErrors, []);
  assert.deepEqual(browser.runtimeExceptions, []);
  assert.ok(requests.some(([method, pathname]) => method === "GET" && pathname === "/src/adapters/browser-engine.js"));

  // Fonts and script CDNs already referenced by the page are also intercepted, never contacted.
  const inertAssetHosts = new Set(["fonts.googleapis.com", "fonts.gstatic.com", "cdn.tailwindcss.com", "unpkg.com"]);
  const outbound = [...browser.requestedUrls, ...browser.blockedUrls].map(url => new URL(url))
    .filter(url => url.protocol === "http:" || url.protocol === "https:")
    .filter(url => url.origin !== origin && !inertAssetHosts.has(url.hostname));
  assert.deepEqual(outbound.map(url => url.origin), []);
});
