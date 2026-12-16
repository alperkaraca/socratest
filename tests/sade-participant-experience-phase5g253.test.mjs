import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import net from "node:net";
import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  loadProtocolRegistry,
  loadDraftProtocols,
  validateProtocol,
  verifyProtocolFreezeActivationEligibility
} from "../evaluation/protocols/registry.mjs";
import {
  VALID_FEEDBACK_FRICTION_CATEGORIES,
  validateEvaluationRecord,
  validateSafetyEvent,
  validateEvaluationDataset
} from "../evaluation/protocols/human-pilot-schema.mjs";
import { analyzePilotEvaluationDataset } from "../evaluation/protocols/pilot-analytics.mjs";
import { computeHumanPilotVerdict } from "../evaluation/protocols/pilot-verdict.mjs";
import {
  TASK_STATES,
  SESSION_STATES,
  ExperimentSessionMachine,
  ResearchConsoleStore
} from "../pilots/sade-research-console/session-machine.mjs";
import {
  stageSadeResearchConsole,
  startSadeResearchServer
} from "../scripts/build-sade-research.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const EXPECTED_FROZEN_PX_FINGERPRINT = "60dae85a6301ba014728ba24e48a28dfcd5faae47bd1a402d83fbb0ecc518997";
const EXPECTED_FROZEN_FINGERPRINTS = Object.freeze({
  "sade-track-a-human-usability@1.0.0": "a3965a0e3f43388eda3032ac1ca7dceb85269e1fc14e0c075281652178a2d3e8",
  "sade-track-a-human-usability@1.1.0": "8650ee80c68503a5a1833c2918e6a32fcc1e87ea9815f66249181e28cd320711",
  "sade-track-b-developer-eval@1.0.0": "19836f6236e65dff1fa85d5d3d058158259fa33a7fca0fca594970b9a1df04f9",
  "sade-track-c-comparative-reasoning@1.0.0": "bd9db0247479ebba1815f99fea3f4cf86d1fcd4a7d7d979ff21e0f7d31b259b2",
  "sade-track-a-participant-experience@1.0.0": EXPECTED_FROZEN_PX_FINGERPRINT
});
const EXPECTED_DRAFT_FINGERPRINT = "e38a98cb4d9d84bdfe0655a272780869265533bf377619001273a9e6a4f1ee90";
const EXPECTED_SDK_SHA = "69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc";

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


async function loadExperienceEngineForNode() {
  const engineSrc = fs.readFileSync(
    path.join(REPO_ROOT, "pilots/sade-participant-experience/experience-engine.mjs"),
    "utf8"
  );
  const staged = await stageSadeResearchConsole();
  const sdkUrl = pathToFileURL(path.join(staged.publicDir, "workbench/vendor/sade-core/index.js")).href;
  const rewritten = engineSrc.replace(/from\s+["']@sade-local-rc\/core["']/g, `from "${sdkUrl}"`);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-engine-node-"));
  const tmpFile = path.join(tmpDir, "experience-engine-node.mjs");
  fs.writeFileSync(tmpFile, rewritten, "utf8");
  try {
    return await import(pathToFileURL(tmpFile).href);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const frozenRegistry = loadProtocolRegistry();
const draftRegistry = loadDraftProtocols();
const TRACK_A_110 = frozenRegistry.get("sade-track-a-human-usability", "1.1.0");
const FROZEN_PX = frozenRegistry.get("sade-track-a-participant-experience", "1.0.0");
const DRAFT_PX = draftRegistry.get("sade-track-a-participant-experience", "1.0.0");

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

function buildSelfContainedExperienceHtml(
  publicDir,
  { storageMode = "memory", initialStorageRaw = null, protocolOverride = null, activationOverride = null } = {}
) {
  const expDir = path.join(publicDir, "experience");
  let html = fs.readFileSync(path.join(expDir, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(expDir, "styles.css"), "utf8");
  const evalEngine = fs.readFileSync(path.join(publicDir, "vendor/eval/eval-engine.js"), "utf8");
  const machineJs = fs.readFileSync(path.join(publicDir, "session-machine.mjs"), "utf8");
  const engineJs = fs.readFileSync(path.join(expDir, "experience-engine.mjs"), "utf8");
  const appJs = fs.readFileSync(path.join(expDir, "app.js"), "utf8");
  const sdkCode = fs.readFileSync(path.join(publicDir, "workbench/vendor/sade-core/index.js"), "utf8");
  const draftProto = protocolOverride
    ? JSON.stringify(protocolOverride)
    : fs.readFileSync(
        path.join(publicDir, "vendor/eval/participant-experience-protocol.json"),
        "utf8"
      );
  const activationJson = activationOverride
    ? JSON.stringify(activationOverride)
    : fs.readFileSync(
        path.join(publicDir, "vendor/eval/participant-experience-activation.json"),
        "utf8"
      );

  html = html.replace('<link rel="stylesheet" href="./styles.css" />', () => `<style>\n${css}\n</style>`);
  html = html.replace(/<script type="importmap">[\s\S]*?<\/script>/, () => "");

  const toDataUri = (code) => `data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`;
  const sdkDataUri = toDataUri(sdkCode);
  const evalDataUri = toDataUri(evalEngine);
  const machineDataUri = toDataUri(machineJs);
  const engineDataUri = toDataUri(
    engineJs.replace(/from\s+["']@sade-local-rc\/core["']/g, `from "${sdkDataUri}"`)
  );
  const rewrittenAppJs = appJs
    .replace(/from\s+["']\.\.\/vendor\/eval\/eval-engine\.js["']/g, `from "${evalDataUri}"`)
    .replace(/from\s+["']\.\.\/session-machine\.mjs["']/g, `from "${machineDataUri}"`)
    .replace(/from\s+["']\.\/experience-engine\.mjs["']/g, `from "${engineDataUri}"`);

  let storageSetup = "";
  if (storageMode === "throwing") {
    storageSetup = `window.__SADE_EXPERIENCE_STORAGE_OVERRIDE__ = {
      getItem() { return null; },
      setItem() { throw new Error("QuotaExceededError: simulated storage failure"); },
      removeItem() {},
      clear() {}
    };`;
  } else {
    const seed = initialStorageRaw !== null ? `__memPxStorage.set("sade_participant_experience_store_v1", ${JSON.stringify(initialStorageRaw)});` : "";
    storageSetup = `const __memPxStorage = new Map();
    ${seed}
    window.__PX_RAW_STORAGE_MAP__ = __memPxStorage;
    window.__SADE_EXPERIENCE_STORAGE_OVERRIDE__ = {
      getItem(k) { return __memPxStorage.has(k) ? __memPxStorage.get(k) : null; },
      setItem(k, v) { __memPxStorage.set(k, String(v)); },
      removeItem(k) { __memPxStorage.delete(k); },
      clear() { __memPxStorage.clear(); }
    };`;
  }

  const inlinedScript = `
<script>
window.__INLINE_EXPERIENCE_PROTOCOL__ = ${draftProto};
window.__INLINE_EXPERIENCE_ACTIVATION__ = ${activationJson};
${storageSetup}
</script>
<script type="module">
${rewrittenAppJs}
</script>
`;
  return html.replace('<script type="module" src="./app.js"></script>', () => inlinedScript);
}

async function launchBrowserPage({
  url,
  fallbackHtml,
  preloadScript = null,
  httpReadyTimeoutMs = 4000,
  startupTimeoutMs = 30000,
  onSpawnInfo = null,
  chromeBinOverride = null,
  chromeArgsOverride = null
}) {
  const chromeBin = chromeBinOverride || findChromium();
  assert.ok(chromeBin, "Chromium binary must be available for real browser verification");
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-p5g253-chrome-"));
  const stdoutBuf = createBoundedDiagnosticBuffer(8192);
  const stderrBuf = createBoundedDiagnosticBuffer(8192);
  const spawnErrorRef = { error: null };
  const spawnArgs = chromeArgsOverride || [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--disable-extensions",
    "--disable-background-networking",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank"
  ];
  const proc = spawn(chromeBin, spawnArgs, { stdio: ["ignore", "pipe", "pipe"] });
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
        // Browser may already be closing
      }
      try {
        cdp.close();
      } catch {
        // Ignore socket close error
      }
    }
    if (proc.exitCode === null && proc.signalCode === null && !spawnErrorRef.error) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // Process may have exited between check and kill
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

    if (preloadScript) {
      await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: preloadScript });
    }

    async function waitForExperienceReady(timeoutMs = 10000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const check = await cdp.send("Runtime.evaluate", {
          expression: `JSON.stringify({ href: location.href, ready: document.body?.dataset?.experienceReady || null, hasTitle: Boolean(document.getElementById("px-participant-view")) })`,
          returnByValue: true
        });
        const parsed = JSON.parse(check?.result?.value || "{}");
        if (parsed.ready === "1") return parsed;
        await new Promise((r) => setTimeout(r, 100));
      }
      const finalCheck = await cdp.send("Runtime.evaluate", {
        expression: `JSON.stringify({ href: location.href, ready: document.body?.dataset?.experienceReady || null, hasTitle: Boolean(document.getElementById("px-participant-view")) })`,
        returnByValue: true
      });
      return JSON.parse(finalCheck?.result?.value || "{}");
    }

    let usedFallback = false;
    if (url) {
      await cdp.send("Page.navigate", { url });
      const parsed = await waitForExperienceReady(httpReadyTimeoutMs);
      if (parsed.ready !== "1" && fallbackHtml) {
        if (process.env.SADE_REQUIRE_REAL_HTTP === "1") {
          assert.fail(`SADE_REQUIRE_REAL_HTTP=1: Chromium could not load real HTTP ${url} (ready=${parsed.ready}, exceptions=${JSON.stringify(runtimeExceptions)})`);
        }
        usedFallback = true;
        const frameTree = await cdp.send("Page.getFrameTree");
        await cdp.send("Page.setDocumentContent", {
          frameId: frameTree.frameTree.frame.id,
          html: fallbackHtml
        });
        const fbParsed = await waitForExperienceReady(10000);
        assert.equal(fbParsed.ready, "1", `Experience page did not reach ready state in fallback mode: ${JSON.stringify(runtimeExceptions)}`);
      } else {
        assert.equal(parsed.ready, "1", `Experience page did not reach ready state over HTTP: ${JSON.stringify(runtimeExceptions)}`);
      }
    } else if (fallbackHtml) {
      usedFallback = true;
      const frameTree = await cdp.send("Page.getFrameTree");
      await cdp.send("Page.setDocumentContent", {
        frameId: frameTree.frameTree.frame.id,
        html: fallbackHtml
      });
      const fbParsed = await waitForExperienceReady(10000);
      assert.equal(fbParsed.ready, "1", `Experience page did not reach ready state in fallback mode: ${JSON.stringify(runtimeExceptions)}`);
    }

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

    return { cdp, evalJson, close, requestedUrls, runtimeExceptions, usedFallback, userDataDir };
  } catch (err) {
    await close();
    throw err;
  }
}

test("P5G253-01: Frozen protocols, SDK SHA-256, draft protocol integrity, N=3-5 alignment, & non-relaxed thresholds", async () => {
  const allFrozen = frozenRegistry.list();
  assert.equal(allFrozen.length, 5, "Approved frozen protocol registry must contain the 4 legacy protocols plus the frozen participant experience candidate");
  for (const p of allFrozen) {
    const key = `${p.protocolId}@${p.version}`;
    assert.equal(p.fingerprint, EXPECTED_FROZEN_FINGERPRINTS[key], `Frozen fingerprint changed for ${key}`);
  }
  assert.ok(FROZEN_PX, "Frozen participant experience protocol must be registered");
  assert.equal(FROZEN_PX.status, "frozen");
  assert.equal(FROZEN_PX.fingerprint, EXPECTED_FROZEN_PX_FINGERPRINT);

  const staged = await stageSadeResearchConsole();
  const sdkPath = path.join(staged.publicDir, "workbench/vendor/sade-core/index.js");
  const sdkHash = crypto.createHash("sha256").update(fs.readFileSync(sdkPath)).digest("hex");
  assert.equal(sdkHash, EXPECTED_SDK_SHA, "SADE SDK dist/index.js SHA-256 must remain unchanged");

  assert.equal(DRAFT_PX.protocolId, "sade-track-a-participant-experience");
  assert.equal(DRAFT_PX.version, "1.0.0");
  assert.equal(DRAFT_PX.status, "draft");
  assert.equal(DRAFT_PX.fingerprint, EXPECTED_DRAFT_FINGERPRINT);
  assert.equal(DRAFT_PX.tasks.length, 6);
  assert.equal(DRAFT_PX.targetSampleSize.min, 3);
  assert.equal(DRAFT_PX.targetSampleSize.max, 5);
  assert.ok(
    DRAFT_PX.analysisPlan.analysisLimitations.some((s) => s.includes("N=3-5")) &&
      !DRAFT_PX.analysisPlan.analysisLimitations.some((s) => s.includes("N=5-8")),
    "Draft protocol analysisLimitations must align with N=3-5 target sample size"
  );

  // Verify primary acceptance gates & safety criteria are NOT relaxed compared to Track A 1.1.0
  const baseGates = TRACK_A_110.scoringRubric.preliminaryAcceptanceGates;
  const pxGates = DRAFT_PX.scoringRubric.preliminaryAcceptanceGates;
  assert.ok(pxGates.minEvaluableParticipantsPerPrimaryEndpoint >= baseGates.minEvaluableParticipantsPerPrimaryEndpoint);
  assert.ok(pxGates.minUnassistedCriticalTaskCompletionRate >= baseGates.minUnassistedCriticalTaskCompletionRate);
  assert.ok(pxGates.minConditionalEntailmentComprehensionRate >= baseGates.minConditionalEntailmentComprehensionRate);
  assert.equal(pxGates.maxConfirmedPrivacyIncidents, 0);
  assert.equal(pxGates.maxConfirmedDataLossEvents, 0);
  assert.equal(pxGates.maxUnhandledApplicationErrors, 0);
  assert.equal(pxGates.maxProofReplayMismatches, 0);

  const ux6 = DRAFT_PX.tasks.find((t) => t.taskId === "UX6_SAVE_AND_RESTORE");
  assert.equal(ux6?.critical, true, "UX6_SAVE_AND_RESTORE must remain critical");
  assert.equal(ux6?.mappedBaselineTaskId, "T6_SNAPSHOT_RESTORE");
});

test("P5G253-02: Draft protocol blocks human_participant across machine, schema, bundle import, analytics, and verdict", () => {
  // 1. Machine constructor & provenance switch
  assert.throws(
    () =>
      new ExperimentSessionMachine({
        protocol: DRAFT_PX,
        participantCode: "P01-ABCD",
        sessionId: "S-P01-ABCD-01",
        sequenceNumber: 1,
        isPrimarySession: true,
        evidenceProvenance: "human_participant"
      }),
    /draft|frozen/i
  );

  const simMachine = new ExperimentSessionMachine({
    protocol: DRAFT_PX,
    participantCode: "P01-ABCD",
    sessionId: "S-P01-ABCD-01",
    sequenceNumber: 1,
    isPrimarySession: true,
    evidenceProvenance: "simulated_run"
  });
  assert.throws(() => simMachine.setEvidenceProvenance("human_participant"), /draft|frozen/i);

  // 2. Schema validation rejects human_participant records & safety events on draft protocol
  const humanRecordOnDraft = {
    schemaVersion: "1.0.0",
    protocolId: DRAFT_PX.protocolId,
    protocolVersion: DRAFT_PX.version,
    protocolFingerprint: DRAFT_PX.fingerprint,
    sdkVersion: DRAFT_PX.sdkVersion,
    appVersion: DRAFT_PX.appVersion,
    evidenceProvenance: "human_participant",
    participantCode: "P01-FAKE",
    sessionId: "S-P01-FAKE-01",
    explicitConsent: true,
    freeTextFeedbackConsent: false,
    taskId: "UX1_ADD_THOUGHT",
    taskStatus: "completed",
    unassistedCompletion: true,
    assistanceLevel: "L0_none",
    errorCategory: "none",
    durationMs: 3000,
    conditionalEntailmentUnderstood: null,
    comprehensionScore: null,
    structuredFeedback: null
  };
  const recCheck = validateEvaluationRecord(humanRecordOnDraft, DRAFT_PX);
  assert.equal(recCheck.valid, false, "Schema validation must reject human_participant record on draft protocol");

  const humanSafetyOnDraft = {
    schemaVersion: "1.0.0",
    participantCode: "P01-FAKE",
    protocolId: DRAFT_PX.protocolId,
    protocolVersion: DRAFT_PX.version,
    protocolFingerprint: DRAFT_PX.fingerprint,
    sessionId: "S-P01-FAKE-01",
    taskId: "UX1_ADD_THOUGHT",
    eventType: "privacy_incident",
    severity: "critical",
    explicitConsent: true,
    evidenceProvenance: "human_participant"
  };
  const safetyCheck = validateSafetyEvent(humanSafetyOnDraft, DRAFT_PX);
  assert.equal(safetyCheck.valid, false, "Schema validation must reject human_participant safety event on draft protocol");

  // 3. Bundle import rejects human_participant records/sessions on draft protocol
  const pxStore = new ResearchConsoleStore(DRAFT_PX);
  const forgedHumanBundle = {
    ...pxStore.exportBundle(),
    records: [humanRecordOnDraft]
  };
  assert.throws(
    () => pxStore.mergeBundle(forgedHumanBundle, validateEvaluationDataset),
    /human_participant|frozen|invalid/i,
    "mergeBundle must reject human_participant records on draft protocol"
  );

  // 4. Analytics & verdict cannot emit human evidence or pass on draft protocol
  const analysis = analyzePilotEvaluationDataset([humanRecordOnDraft], DRAFT_PX);
  assert.equal(analysis.valid, false);
  const verdict = computeHumanPilotVerdict(analysis);
  assert.equal(verdict.verdict, "INVALID_DATASET");

  // 5. Cross-protocol isolation
  const techStore = new ResearchConsoleStore(TRACK_A_110);
  assert.throws(() => pxStore.mergeBundle(techStore.exportBundle(), validateEvaluationDataset), /protocol|mismatch|fingerprint/i);
  assert.throws(() => techStore.mergeBundle(pxStore.exportBundle(), validateEvaluationDataset), /protocol|mismatch|fingerprint/i);
});

test("P5G253-03: Extended micro-feedback friction enums validate cleanly and protect shortNote consent", () => {
  for (const cat of ["task_instruction", "explanation_clarity", "editing_statement"]) {
    assert.ok(VALID_FEEDBACK_FRICTION_CATEGORIES.includes(cat), `Missing friction category ${cat}`);
  }

  const validRec = {
    schemaVersion: "1.0.0",
    protocolId: DRAFT_PX.protocolId,
    protocolVersion: DRAFT_PX.version,
    protocolFingerprint: DRAFT_PX.fingerprint,
    sdkVersion: DRAFT_PX.sdkVersion,
    appVersion: DRAFT_PX.appVersion,
    evidenceProvenance: "simulated_run",
    participantCode: "P01-TEST",
    sessionId: "S-P01-TEST-01",
    explicitConsent: true,
    freeTextFeedbackConsent: false,
    taskId: "UX1_ADD_THOUGHT",
    taskStatus: "completed",
    unassistedCompletion: true,
    assistanceLevel: "L0_none",
    errorCategory: "none",
    durationMs: 4200,
    conditionalEntailmentUnderstood: null,
    comprehensionScore: null,
    structuredFeedback: {
      usabilityRating: 4,
      clarityTag: null,
      frictionCategory: "explanation_clarity",
      shortNote: null
    }
  };
  assert.equal(validateEvaluationRecord(validRec, DRAFT_PX).valid, true);

  const badNoteRec = {
    ...validRec,
    structuredFeedback: { ...validRec.structuredFeedback, shortNote: "Unauthorized free text" }
  };
  assert.equal(validateEvaluationRecord(badNoteRec, DRAFT_PX).valid, false);
});

test("P5G253-04: Real Chromium E2E — UX1..UX6, genuine SDK restore rejection + full state equality, UX1 draft invalidation, zero jargon, mobile, privacy & tombstone", async () => {
  const staged = await stageSadeResearchConsole();
  const { publicDir } = staged;
  const { server, port } = await startSadeResearchServer({ staged, port: 0 });
  let browser = null;
  try {
  const fallbackHtml = buildSelfContainedExperienceHtml(publicDir);
  const url = `http://127.0.0.1:${port}/experience/`;

  // Verify real HTTP server serves /experience/ and all module dependencies with HTTP 200
  const [expHtmlRes, protoRes, sdkRes] = await Promise.all([
    httpGetText(`http://127.0.0.1:${port}/experience/`),
    httpGetText(`http://127.0.0.1:${port}/vendor/eval/participant-experience-protocol.json`),
    httpGetText(`http://127.0.0.1:${port}/workbench/vendor/sade-core/index.js`)
  ]);
  assert.equal(expHtmlRes.statusCode, 200);
  assert.ok(expHtmlRes.body.includes("Birlikte Düşünelim"));
  assert.equal(protoRes.statusCode, 200);
  assert.equal(JSON.parse(protoRes.body).fingerprint, EXPECTED_FROZEN_PX_FINGERPRINT);
  assert.equal(sdkRes.statusCode, 200);
  assert.equal(crypto.createHash("sha256").update(sdkRes.body).digest("hex"), EXPECTED_SDK_SHA);

  browser = await launchBrowserPage({ url, fallbackHtml });
    for (const reqUrl of browser.requestedUrls) {
      assert.ok(
        reqUrl.startsWith("http://127.0.0.1") ||
          reqUrl.startsWith("data:") ||
          reqUrl.startsWith("about:") ||
          reqUrl.startsWith("blob:"),
        `Forbidden external network request detected: ${reqUrl}`
      );
    }

    // Default participant view check: zero jargon, hidden observer, disabled start
    const initialAudit = await browser.evalJson(`
      const pv = document.getElementById("px-participant-view");
      const ov = document.getElementById("px-observer-view");
      return {
        participantVisible: !pv.classList.contains("hidden"),
        observerHidden: ov.classList.contains("hidden"),
        visibleText: pv.innerText,
        startDisabled: document.getElementById("px-btn-start").disabled
      };
    `);
    assert.equal(initialAudit.participantVisible, true);
    assert.equal(initialAudit.observerHidden, true);
    assert.equal(initialAudit.startDisabled, true);
    for (const term of FORBIDDEN_PARTICIPANT_JARGON) {
      assert.ok(!initialAudit.visibleText.includes(term), `Jargon "${term}" leaked in welcome view`);
    }

    // Mobile viewport (375x812) check
    await browser.cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 375,
      height: 812,
      deviceScaleFactor: 2,
      mobile: true
    });
    const mobileCheck = await browser.evalJson(`
      return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
    `);
    assert.ok(mobileCheck.scrollWidth <= mobileCheck.innerWidth + 1, "Mobile horizontal overflow detected");
    await browser.cdp.send("Emulation.clearDeviceMetricsOverride");

    // Grant mandatory consent only
    await browser.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
    `);

    const SECRET_RAW_SENTENCE = "Kis aylarinda hava cok soguk olur gizli cumle";
    const SECRET_THEN_SENTENCE = "Yollar islak olur gizli sonuc";
    const SECRET_AMBIGUOUS = "Bazen yagmur yaginca insan biraz huzunlenir";

    // UX1: Test draft invalidation when input changes after preview, then confirm
    const ux1Res = await browser.evalJson(`
      document.getElementById("px-btn-begin-step").click();
      const inp = document.getElementById("px-ux1-input");
      inp.value = "Ilk gecici cumle";
      document.getElementById("px-ux1-preview-btn").click();
      const draftShownOnce = !document.getElementById("px-ux1-draft-box").classList.contains("hidden");
      inp.value = ${JSON.stringify(SECRET_RAW_SENTENCE)};
      inp.dispatchEvent(new Event("input"));
      const draftHiddenAfterEdit = document.getElementById("px-ux1-draft-box").classList.contains("hidden");
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();
      const count = document.getElementById("px-thoughts-count").textContent;
      const text = document.getElementById("px-participant-view").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.querySelector('input[name="px-ease"][value="5"]').click();
      document.querySelector('input[name="px-friction"][value="none"]').click();
      document.getElementById("px-btn-submit-feedback").click();
      return { draftShownOnce, draftHiddenAfterEdit, count, text };
    `);
    assert.equal(ux1Res.draftShownOnce, true);
    assert.equal(ux1Res.draftHiddenAfterEdit, true, "Editing UX1 input after preview must invalidate prior draft");
    assert.equal(ux1Res.count, "1");
    for (const term of FORBIDDEN_PARTICIPANT_JARGON) {
      assert.ok(!ux1Res.text.includes(term), `Jargon "${term}" leaked in UX1`);
    }

    async function observerRecord(taskId, { status = "completed", assist = "L0_none", comp = "" } = {}) {
      await browser.evalJson(`
        document.getElementById("px-btn-open-observer").click();
        if (!document.getElementById("px-observer-modal").classList.contains("hidden")) {
          document.getElementById("px-btn-confirm-observer").click();
        }
        document.getElementById("obs-task-select").value = ${JSON.stringify(taskId)};
        document.getElementById("obs-task-select").dispatchEvent(new Event("change"));
        document.getElementById("obs-status-select").value = ${JSON.stringify(status)};
        document.getElementById("obs-assist-select").value = ${JSON.stringify(assist)};
        document.getElementById("obs-error-select").value = "none";
        if (${JSON.stringify(comp)} !== "") {
          document.getElementById("obs-comp-select").value = ${JSON.stringify(comp)};
        }
        document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
        document.getElementById("px-btn-back-participant").click();
      `);
    }

    await observerRecord("UX1_ADD_THOUGHT");

    // UX2 (progressive 5-step flow: select starting thought -> write result -> connect -> ask -> inspect)
    const ux2Res = await browser.evalJson(`
      document.getElementById("px-btn-begin-step").click();
      const ifSel = document.getElementById("px-ux2-if-select");
      const startOpt = Array.from(ifSel.options).find((o) => o.textContent.includes("Kis aylarinda"));
      ifSel.value = startOpt.value;
      ifSel.dispatchEvent(new Event("change"));
      const thenInp = document.getElementById("px-ux2-then-input");
      thenInp.value = ${JSON.stringify(SECRET_THEN_SENTENCE)};
      thenInp.dispatchEvent(new Event("input"));
      document.getElementById("px-ux2-connect-btn").click();
      const qSel = document.getElementById("px-ux2-query-select");
      const opt = Array.from(qSel.options).find((o) => o.textContent.includes("Yollar islak"));
      qSel.value = opt ? opt.value : "";
      document.getElementById("px-ux2-ask-btn").click();
      const resText = document.getElementById("px-ux2-result-box").innerText;
      const pvText = document.getElementById("px-participant-view").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      document.getElementById("px-btn-submit-feedback").click();
      return { resText, pvText };
    `);
    assert.ok(ux2Res.resText.includes("Girdiğin bilgilere göre bu sonuca ulaşılıyor"));
    for (const term of FORBIDDEN_PARTICIPANT_JARGON) {
      assert.ok(!ux2Res.pvText.includes(term), `Jargon "${term}" leaked in UX2`);
    }
    await observerRecord("UX2_CONNECT_THOUGHTS");

    // UX3 (genuine verified proof trace rendered with actual source premises!)
    const ux3Res = await browser.evalJson(`
      document.getElementById("px-btn-begin-step").click();
      const expText = document.getElementById("px-ux3-explanation-box").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      return { expText };
    `);
    assert.ok(ux3Res.expText.includes("Eklediğin düşünce:") && ux3Res.expText.includes("Kurduğun bağlantı:") && ux3Res.expText.includes("Ulaşılan sonuç:"), `UX3 must display real verified proof premises, got: ${ux3Res.expText}`);
    await observerRecord("UX3_UNDERSTAND_RESULT", { comp: "2" });

    // UX4
    const ux4Res = await browser.evalJson(`
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux4-input").value = ${JSON.stringify(SECRET_AMBIGUOUS)};
      document.getElementById("px-ux4-try-btn").click();
      const boxText = document.getElementById("px-ux4-result-box").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      return { boxText };
    `);
    assert.ok(ux4Res.boxText.includes("Bu cümle birden fazla şekilde yorumlanabilir"));
    await observerRecord("UX4_AMBIGUOUS_PHRASE");

    // UX5: Add labeled trial_example independent chain, test contradiction + unrelated query isolation, then revise dependent premise
    const ux5Res = await browser.evalJson(`
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux5-add-example-btn").click();
      const rows = Array.from(document.querySelectorAll("#px-ux5-controls .px-info-box"));
      const userRow = rows.find((r) => r.innerText.includes("Kis aylarinda"));
      Array.from(userRow.querySelectorAll("button")).find((b) => b.textContent.includes("karşıt")).click();
      const contraText = document.getElementById("px-ux5-result-box").innerText;
      const rowsAfter = Array.from(document.querySelectorAll("#px-ux5-controls .px-info-box"));
      const userRowAfter = rowsAfter.find((r) => r.innerText.includes("Kis aylarinda"));
      Array.from(userRowAfter.querySelectorAll("button")).find((b) => b.textContent.includes("değiştir")).click();
      const revText = document.getElementById("px-ux5-result-box").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      return { contraText, revText, activeProofs: window.__SADE_PARTICIPANT_EXPERIENCE__.getEngineSummary().conclusions.results.length };
    `);
    assert.ok(ux5Res.contraText.includes("İlgisiz sonuç kontrolü"), "UX5 contradiction must run unrelated query isolation check");
    assert.ok(ux5Res.revText.includes("Bağımsız olarak korunan sonuç"), "UX5 revision must verify independent proof preservation");
    assert.ok(ux5Res.activeProofs >= 1, "Active independent proof must remain for UX6");
    await observerRecord("UX5_REVISE_THOUGHT");

    // UX6: Genuine SDK restore rejection + FULL snapshot & reasoning state equality before/after rejection AND after valid restore
    const ux6Res = await browser.evalJson(`
      document.getElementById("px-btn-begin-step").click();
      const api = window.__SADE_PARTICIPANT_EXPERIENCE__;
      const stateBeforeSave = api.getEngineCanonicalState();
      document.getElementById("px-ux6-save-btn").click();

      document.getElementById("px-ux6-corrupt-btn").click();
      const audit = api.getLastCorruptedBackupAudit();
      const stateAfterCorrupt = api.getEngineCanonicalState();
      const corruptMsg = document.getElementById("px-ux6-status-box").innerText;

      document.getElementById("px-ux6-clear-btn").click();
      const countAfterClear = Number(document.getElementById("px-thoughts-count").textContent);

      document.getElementById("px-ux6-restore-btn").click();
      const stateAfterRestore = api.getEngineCanonicalState();
      const pvText = document.getElementById("px-participant-view").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      return {
        audit,
        corruptMsg,
        countAfterClear,
        corruptSnapshotEqual: stateBeforeSave.snapshotJson === stateAfterCorrupt.snapshotJson,
        corruptReasonEqual: stateBeforeSave.reasonJson === stateAfterCorrupt.reasonJson,
        restoreSnapshotEqual: stateBeforeSave.snapshotJson === stateAfterRestore.snapshotJson,
        restoreReasonEqual: stateBeforeSave.reasonJson === stateAfterRestore.reasonJson,
        pvText
      };
    `);
    assert.ok(ux6Res.audit, `Expected UX6 audit object, got null. runtimeExceptions=${JSON.stringify(browser.runtimeExceptions)}, usedFallback=${browser.usedFallback}, corruptMsg=${JSON.stringify(ux6Res.corruptMsg)}`);
    assert.equal(ux6Res.audit.structuralPrecheckPassed, true, "Corrupted backup must pass structural precheck");
    assert.equal(ux6Res.audit.sdkRestoreInvoked, true, "Real SDK session.restore() MUST be invoked");
    assert.equal(ux6Res.audit.sdkRejected, true, "Real SDK session.restore() MUST reject the invalid AST backup");
    assert.equal(ux6Res.audit.sdkErrorCode, "snapshot_restore_failed");
    assert.equal(ux6Res.audit.fullStateIntact, true);
    assert.equal(ux6Res.corruptSnapshotEqual, true, "Full snapshot JSON must be identical after SDK rejection");
    assert.equal(ux6Res.corruptReasonEqual, true, "Full reasoning/proof JSON must be identical after SDK rejection");
    assert.equal(ux6Res.countAfterClear, 0);
    assert.equal(ux6Res.restoreSnapshotEqual, true, "Full snapshot JSON must be identical after valid restore");
    assert.equal(ux6Res.restoreReasonEqual, true, "Full reasoning/proof JSON must be identical after valid restore");
    for (const term of FORBIDDEN_PARTICIPANT_JARGON) {
      assert.ok(!ux6Res.pvText.includes(term), `Jargon "${term}" leaked in UX6`);
    }
    await observerRecord("UX6_SAVE_AND_RESTORE");

    // Privacy + tombstone verification
    const privacy = await browser.evalJson(`
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("obs-btn-complete-session").click();
      const storedRaw = (window.__SADE_EXPERIENCE_STORAGE_OVERRIDE__ || window.localStorage)
        .getItem("sade_participant_experience_store_v1");
      const pCode = document.getElementById("obs-pcode").textContent;
      document.getElementById("obs-delete-select").value = pCode;
      document.getElementById("obs-confirm-delete").click();
      document.getElementById("obs-btn-delete-participant").click();
      const afterDel = JSON.parse(
        (window.__SADE_EXPERIENCE_STORAGE_OVERRIDE__ || window.localStorage)
          .getItem("sade_participant_experience_store_v1")
      );
      return {
        storedRaw,
        recordCountAfterDelete: afterDel.records.length,
        tombstoneCount: (afterDel.deletionTombstones?.participantCodeHashes || []).length
      };
    `);
    assert.ok(
      !privacy.storedRaw.includes(SECRET_RAW_SENTENCE) &&
        !privacy.storedRaw.includes(SECRET_THEN_SENTENCE) &&
        !privacy.storedRaw.includes(SECRET_AMBIGUOUS),
      "Raw participant statements must NEVER be persisted"
    );
    assert.equal(privacy.recordCountAfterDelete, 0);
    assert.ok(privacy.tombstoneCount >= 1);
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});

test("P5G253-05: Fail-closed persistence — no false success on write error, corrupt payload preserved, multi-tab revision conflict blocked", async () => {
  const { publicDir } = await stageSadeResearchConsole();

  // A. Throwing storage during consent: fail-closed rollback keeps session at AWAITING_CONSENT (R2-09!)
  const throwingHtml = buildSelfContainedExperienceHtml(publicDir, { storageMode: "throwing" });
  const b1 = await launchBrowserPage({ url: null, fallbackHtml: throwingHtml });
  try {
    const res = await b1.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      return {
        bannerVisible: !document.getElementById("px-storage-banner").classList.contains("hidden"),
        welcomeStillVisible: !document.getElementById("px-screen-welcome").classList.contains("hidden"),
        machineState: window.__SADE_PARTICIPANT_EXPERIENCE__.getMachineState(),
        noticeText: document.getElementById("px-participant-notice").innerText
      };
    `);
    assert.equal(res.bannerVisible, true);
    assert.equal(res.welcomeStillVisible, true, "Consent persistence failure MUST keep welcome screen open");
    assert.equal(res.machineState.state, SESSION_STATES.AWAITING_CONSENT);
    assert.equal(res.machineState.explicitConsent, false, "Consent must roll back on storage write error");
    assert.ok(res.noticeText.includes("kaydedilemediği için oturum başlatılmadı"));
  } finally {
    await b1.close();
  }

  // B. Corrupt local storage payload is NOT overwritten without explicit confirmation
  const CORRUPT_SENTINEL = "{corrupt-unparseable-json-sentinel";
  const corruptHtml = buildSelfContainedExperienceHtml(publicDir, {
    storageMode: "memory",
    initialStorageRaw: CORRUPT_SENTINEL
  });
  const b2 = await launchBrowserPage({ url: null, fallbackHtml: corruptHtml });
  try {
    const res = await b2.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      return {
        bannerVisible: !document.getElementById("px-storage-banner").classList.contains("hidden"),
        rawStillIntact: window.__PX_RAW_STORAGE_MAP__.get("sade_participant_experience_store_v1")
      };
    `);
    assert.equal(res.bannerVisible, true);
    assert.equal(res.rawStillIntact, CORRUPT_SENTINEL, "Corrupt local storage payload must never be silently overwritten");
  } finally {
    await b2.close();
  }

  // C. Multi-tab storageRevision conflict blocks stale writes
  const memHtml = buildSelfContainedExperienceHtml(publicDir, { storageMode: "memory" });
  const b3 = await launchBrowserPage({ url: null, fallbackHtml: memHtml });
  try {
    const res = await b3.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      // Simulate another tab writing a newer storageRevision
      const current = JSON.parse(window.__PX_RAW_STORAGE_MAP__.get("sade_participant_experience_store_v1"));
      current.storageRevision = (current.storageRevision || 1) + 5;
      window.__PX_RAW_STORAGE_MAP__.set("sade_participant_experience_store_v1", JSON.stringify(current));
      // Now attempt a write from this stale tab (withdraw)
      document.getElementById("px-btn-withdraw-top").click();
      const after = JSON.parse(window.__PX_RAW_STORAGE_MAP__.get("sade_participant_experience_store_v1"));
      return {
        bannerVisible: !document.getElementById("px-storage-banner").classList.contains("hidden"),
        bannerText: document.getElementById("px-storage-banner").innerText,
        revisionPreserved: after.storageRevision === current.storageRevision
      };
    `);
    assert.equal(res.bannerVisible, true);
    assert.ok(res.bannerText.includes("Eşzamanlı sekme çakışması"));
    assert.equal(res.revisionPreserved, true, "Stale tab must not overwrite newer storageRevision");
  } finally {
    await b3.close();
  }
});

test("P5G253-06: Complete isolation between two consecutive participants (consent, DOM, ephemeral SDK, observer lock)", async () => {
  const { publicDir } = await stageSadeResearchConsole();
  const html = buildSelfContainedExperienceHtml(publicDir, { storageMode: "memory" });
  const browser = await launchBrowserPage({ url: null, fallbackHtml: html });
  try {
    const P1_SECRET = "Katilimci bir ozel gizli dusuncesi";
    const res = await browser.evalJson(`
      // Participant 1 checks BOTH consents, enters text, unlocks observer
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-consent-freetext").click();
      document.getElementById("px-btn-start").click();
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux1-input").value = ${JSON.stringify(P1_SECRET)};
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();
      document.getElementById("px-short-note").value = "P1 ozel notu";
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("px-btn-confirm-observer").click();
      const unlockedBefore = window.__SADE_PARTICIPANT_EXPERIENCE__.isObserverUnlocked();

      // Switch to Participant 2
      document.getElementById("obs-btn-new-session").click();
      document.getElementById("px-btn-back-participant").click();

      return {
        unlockedBefore,
        unlockedAfter: window.__SADE_PARTICIPANT_EXPERIENCE__.isObserverUnlocked(),
        explicitChecked: document.getElementById("px-consent-explicit").checked,
        freeTextChecked: document.getElementById("px-consent-freetext").checked,
        startDisabled: document.getElementById("px-btn-start").disabled,
        ux1InputVal: document.getElementById("px-ux1-input").value,
        shortNoteVal: document.getElementById("px-short-note").value,
        thoughtsCount: document.getElementById("px-thoughts-count").textContent,
        domContainsP1: document.getElementById("px-participant-view").innerText.includes(${JSON.stringify(P1_SECRET)}),
        engineSnapshotEmpty: JSON.parse(window.__SADE_PARTICIPANT_EXPERIENCE__.getEngineCanonicalState().snapshotJson).propositions.length === 0
      };
    `);
    assert.equal(res.unlockedBefore, true);
    assert.equal(res.unlockedAfter, false, "Observer unlock must reset for new participant");
    assert.equal(res.explicitChecked, false, "Mandatory consent checkbox must reset unchecked");
    assert.equal(res.freeTextChecked, false, "Optional free-text consent checkbox must reset unchecked");
    assert.equal(res.startDisabled, true, "Start button must reset disabled");
    assert.equal(res.ux1InputVal, "");
    assert.equal(res.shortNoteVal, "");
    assert.equal(res.thoughtsCount, "0");
    assert.equal(res.domContainsP1, false, "No text from Participant 1 may leak into Participant 2 DOM");
    assert.equal(res.engineSnapshotEmpty, true, "Ephemeral SDK session must be empty for Participant 2");
  } finally {
    await browser.close();
  }
});

test("P5G253-07: Unanswered micro-feedback stays null, participant skip cannot become completed, and real safety stop halts session", async () => {
  const { publicDir } = await stageSadeResearchConsole();
  const html = buildSelfContainedExperienceHtml(publicDir, { storageMode: "memory" });
  const browser = await launchBrowserPage({ url: null, fallbackHtml: html });
  try {
    const res = await browser.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();

      // Step 1 (UX1): Add a real confirmed thought, then finish WITHOUT selecting ease or friction -> must remain null!
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux1-input").value = "Yağmur yağıyor.";
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("px-btn-confirm-observer").click();
      document.getElementById("obs-task-select").value = "UX1_ADD_THOUGHT";
      document.getElementById("obs-status-select").value = "completed";
      document.getElementById("obs-assist-select").value = "L0_none";
      document.getElementById("obs-error-select").value = "none";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
      const ux1StoredFeedback = window.__SADE_PARTICIPANT_EXPERIENCE__.getStoreBundle().records[0].structuredFeedback;

      // Step 2 (UX2): Participant requests SKIP -> observer must be blocked from recording completed!
      document.getElementById("px-btn-back-participant").click();
      document.getElementById("px-btn-skip-step-before").click();
      document.getElementById("px-btn-open-observer").click();
      const skipBannerVisible = !document.getElementById("obs-skip-intent-banner").classList.contains("hidden");
      const defaultSkipSelected = document.getElementById("obs-status-select").value;
      // Attempt to override skipped -> completed (must be blocked!)
      document.getElementById("obs-status-select").value = "completed";
      document.getElementById("obs-assist-select").value = "L0_none";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
      const countAfterBlockedCompleted = window.__SADE_PARTICIPANT_EXPERIENCE__.getStoreBundle().records.length;
      // Now record properly as skipped
      document.getElementById("obs-status-select").value = "skipped";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
      const ux2Status = window.__SADE_PARTICIPANT_EXPERIENCE__.getStoreBundle().records[1].taskStatus;

      // Trigger real runtime safety stop (proof_replay_mismatch)
      window.__SADE_PARTICIPANT_EXPERIENCE__.triggerRuntimeSafetyStop("proof_replay_mismatch", "Test mismatch");
      const machineAfterStop = window.__SADE_PARTICIPANT_EXPERIENCE__.getMachineState();
      const bundleAfterStop = window.__SADE_PARTICIPANT_EXPERIENCE__.getStoreBundle();
      return {
        ux1StoredFeedback,
        skipBannerVisible,
        defaultSkipSelected,
        countAfterBlockedCompleted,
        ux2Status,
        sessionStateAfterStop: machineAfterStop.state,
        safetyEventCount: bundleAfterStop.safetyEvents.length,
        safetyEventType: bundleAfterStop.safetyEvents[0]?.eventType || null
      };
    `);
    assert.equal(res.ux1StoredFeedback, null, "Unanswered ease & friction micro-feedback MUST remain null (no default 'none')");
    assert.equal(res.skipBannerVisible, true);
    assert.equal(res.defaultSkipSelected, "skipped");
    assert.equal(res.countAfterBlockedCompleted, 1, "Participant-skipped task must NOT be recorded as completed");
    assert.equal(res.ux2Status, "skipped");
    assert.equal(res.sessionStateAfterStop, SESSION_STATES.SAFETY_STOPPED);
    assert.equal(res.safetyEventCount, 1);
    assert.equal(res.safetyEventType, "proof_replay_mismatch");
  } finally {
    await browser.close();
  }
});

test("P5G253-08: Revision distinguishes retracted dependent conclusions from preserved independent conclusions", async () => {
  const { publicDir } = await stageSadeResearchConsole();
  const html = buildSelfContainedExperienceHtml(publicDir, { storageMode: "memory" });
  const browser = await launchBrowserPage({ url: null, fallbackHtml: html });
  try {
    const res = await browser.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();

      // Add Thought A (Yagmur yagiyor) and Thought C (Gunesli hava)
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux1-input").value = "Yagmur yagiyor";
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();
      document.getElementById("px-ux1-input").value = "Trafik yogun";
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();

      // Record UX1 and move to UX2
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("px-btn-confirm-observer").click();
      document.getElementById("obs-task-select").value = "UX1_ADD_THOUGHT";
      document.getElementById("obs-status-select").value = "completed";
      document.getElementById("obs-assist-select").value = "L0_none";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
      document.getElementById("px-btn-back-participant").click();

      // UX2: Connect A -> B (Yollar islak) AND C -> D (Ulasim yavaslar)
      document.getElementById("px-btn-begin-step").click();
      const ifSel = document.getElementById("px-ux2-if-select");
      const thenInp = document.getElementById("px-ux2-then-input");
      const optA = Array.from(ifSel.options).find((o) => o.textContent.includes("Yagmur"));
      ifSel.value = optA.value;
      ifSel.dispatchEvent(new Event("change"));
      thenInp.value = "Semsiye al";
      thenInp.dispatchEvent(new Event("input"));
      document.getElementById("px-ux2-connect-btn").click();

      const optC = Array.from(ifSel.options).find((o) => o.textContent.includes("Trafik"));
      ifSel.value = optC.value;
      ifSel.dispatchEvent(new Event("change"));
      thenInp.value = "Erken cik";
      thenInp.dispatchEvent(new Event("input"));
      document.getElementById("px-ux2-connect-btn").click();
      const qSel8 = document.getElementById("px-ux2-query-select");
      const qOpt8 = Array.from(qSel8.options).find((o) => o.textContent.includes("Semsiye al"));
      qSel8.value = qOpt8.value;
      document.getElementById("px-ux2-ask-btn").click();
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();

      // Advance through UX2, UX3, UX4 to UX5 with genuine SDK actions
      for (const tid of ["UX2_CONNECT_THOUGHTS", "UX3_UNDERSTAND_RESULT", "UX4_AMBIGUOUS_PHRASE"]) {
        document.getElementById("px-btn-open-observer").click();
        document.getElementById("obs-task-select").value = tid;
        document.getElementById("obs-task-select").dispatchEvent(new Event("change"));
        document.getElementById("obs-status-select").value = "completed";
        document.getElementById("obs-assist-select").value = "L0_none";
        if (tid === "UX3_UNDERSTAND_RESULT") document.getElementById("obs-comp-select").value = "2";
        document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
        document.getElementById("px-btn-back-participant").click();
        if (tid === "UX2_CONNECT_THOUGHTS") {
          document.getElementById("px-btn-begin-step").click();
          document.getElementById("px-btn-finish-step").click();
          document.getElementById("px-btn-submit-feedback").click();
        } else if (tid === "UX3_UNDERSTAND_RESULT") {
          document.getElementById("px-btn-begin-step").click();
          document.getElementById("px-ux4-input").value = "Belki yarın hava açar.";
          document.getElementById("px-ux4-try-btn").click();
          document.getElementById("px-btn-finish-step").click();
          document.getElementById("px-btn-submit-feedback").click();
        }
      }

      // UX5: Flip Thought A (Yagmur yagiyor) -> "Semsiye al" must be retracted while "Erken cik" is explicitly preserved!
      document.getElementById("px-btn-begin-step").click();
      const rows = Array.from(document.querySelectorAll("#px-ux5-controls .px-info-box"));
      const yagmurRow = rows.find((r) => r.innerText.includes("Yagmur yagiyor"));
      const flipBtn = Array.from(yagmurRow.querySelectorAll("button")).find((b) => b.textContent.includes("değiştir"));
      flipBtn.click();
      return {
        ux5Text: document.getElementById("px-ux5-result-box").innerText
      };
    `);
    assert.ok(
      res.ux5Text.includes("geri çekilen bağlı sonuç") && res.ux5Text.includes("Semsiye al"),
      `Expected explicit retracted dependent conclusion 'Semsiye al', got: ${res.ux5Text}`
    );
    assert.ok(
      res.ux5Text.includes("Bağımsız olarak korunan sonuç") && res.ux5Text.includes("Erken cik"),
      `Expected explicit preserved independent conclusion 'Erken cik', got: ${res.ux5Text}`
    );
  } finally {
    await browser.close();
  }
});

test("P5G253-09 (R2-01): Neutral feedback starts 100% unchecked, timer freezes BEFORE feedback, session+task isolation & declined vs null distinction", async () => {
  const { publicDir } = await stageSadeResearchConsole();
  const html = buildSelfContainedExperienceHtml(publicDir, { storageMode: "memory" });
  const browser = await launchBrowserPage({ url: null, fallbackHtml: html });
  try {
    const res = await browser.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      document.getElementById("px-btn-begin-step").click();

      // Feedback screen must be HIDDEN while task is active
      const feedbackHiddenDuringTask = document.getElementById("px-step-feedback-screen").classList.contains("hidden");
      document.getElementById("px-ux1-input").value = "Yağmur yağıyor.";
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();
      await new Promise((r) => setTimeout(r, 40));

      // Finish step -> timer MUST freeze BEFORE feedback opens
      document.getElementById("px-btn-finish-step").click();
      const feedbackVisibleAfterFinish = !document.getElementById("px-step-feedback-screen").classList.contains("hidden");
      const frozenBeforeWait = window.__SADE_PARTICIPANT_EXPERIENCE__.getMachineState().frozenTaskDurationMs;

      // Verify ZERO pre-checked radios on UX1
      const ux1CheckedInitially = document.querySelectorAll('input[name="px-ease"]:checked, input[name="px-friction"]:checked').length;

      // Deliberately choose "Yanitlamak istemiyorum" (declined) and verify re-render preserves deliberate selection
      document.querySelector('input[name="px-ease"][value="declined"]').click();
      document.querySelector('input[name="px-friction"][value="declined"]').click();
      await new Promise((r) => setTimeout(r, 60));
      window.__SADE_PARTICIPANT_EXPERIENCE__.forceRerender();
      const preservedAfterRerender =
        document.querySelector('input[name="px-ease"][value="declined"]').checked &&
        document.querySelector('input[name="px-friction"][value="declined"]').checked;

      const frozenAfterWait = window.__SADE_PARTICIPANT_EXPERIENCE__.getMachineState().frozenTaskDurationMs;
      document.getElementById("px-btn-submit-feedback").click();

      // Observer records UX1
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("px-btn-confirm-observer").click();
      document.getElementById("obs-status-select").value = "completed";
      document.getElementById("obs-assist-select").value = "L0_none";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
      document.getElementById("px-btn-back-participant").click();

      // Start UX2, perform genuine connection + query, then finish WITHOUT selecting any feedback -> radios must start UNCHECKED!
      document.getElementById("px-btn-begin-step").click();
      const ifSel9 = document.getElementById("px-ux2-if-select");
      const opt9 = Array.from(ifSel9.options).find((o) => o.textContent.includes("Yağmur yağıyor"));
      ifSel9.value = opt9.value;
      ifSel9.dispatchEvent(new Event("change"));
      document.getElementById("px-ux2-then-input").value = "Yollar ıslak olur.";
      document.getElementById("px-ux2-then-input").dispatchEvent(new Event("input"));
      document.getElementById("px-ux2-connect-btn").click();
      const qSel9 = document.getElementById("px-ux2-query-select");
      const qOpt9 = Array.from(qSel9.options).find((o) => o.textContent.includes("Yollar ıslak"));
      qSel9.value = qOpt9.value;
      document.getElementById("px-ux2-ask-btn").click();
      document.getElementById("px-btn-finish-step").click();
      const ux2CheckedInitially = document.querySelectorAll('input[name="px-ease"]:checked, input[name="px-friction"]:checked').length;
      document.getElementById("px-btn-submit-feedback").click();

      document.getElementById("px-btn-open-observer").click();
      document.getElementById("obs-status-select").value = "completed";
      document.getElementById("obs-assist-select").value = "L0_none";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));

      const records = window.__SADE_PARTICIPANT_EXPERIENCE__.getStoreBundle().records;
      return {
        feedbackHiddenDuringTask,
        feedbackVisibleAfterFinish,
        frozenBeforeWait,
        frozenAfterWait,
        ux1CheckedInitially,
        preservedAfterRerender,
        ux2CheckedInitially,
        ux1Feedback: records[0].structuredFeedback,
        ux2Feedback: records[1].structuredFeedback
      };
    `);

    assert.equal(res.feedbackHiddenDuringTask, true, "Feedback screen must not show before task is finished");
    assert.equal(res.feedbackVisibleAfterFinish, true, "Feedback screen must open as separate post-task step");
    assert.equal(res.ux1CheckedInitially, 0, "Zero radios may be pre-checked on UX1");
    assert.equal(res.preservedAfterRerender, true, "Same-task re-render must preserve deliberate participant selection");
    assert.equal(res.frozenBeforeWait, res.frozenAfterWait, "Feedback wait time must NOT be added to frozen task duration");
    assert.equal(res.ux2CheckedInitially, 0, "UX1 declined answers must NEVER leak into UX2");
    assert.equal(res.ux1Feedback.usabilityRating, null);
    assert.equal(res.ux1Feedback.usabilityDeclined, true, "Deliberate ease refusal must be distinguished from unanswered");
    assert.equal(res.ux1Feedback.frictionCategory, "declined", "Deliberate friction refusal must be distinguished from null");
    assert.equal(res.ux2Feedback, null, "Completely unanswered UX2 feedback must remain null");
  } finally {
    await browser.close();
  }
});

test("P5G253-10 (R2-02 & R2-09): Controlled reopen preserves duration without new session, separates notices, locks recorded tasks & shows dynamic count", async () => {
  const { publicDir } = await stageSadeResearchConsole();
  const html = buildSelfContainedExperienceHtml(publicDir, { storageMode: "memory" });
  const browser = await launchBrowserPage({ url: null, fallbackHtml: html });
  try {
    const res = await browser.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      const sidBefore = window.__SADE_PARTICIPANT_EXPERIENCE__.getMachineState().sessionId;
      document.getElementById("px-btn-begin-step").click();
      await new Promise((r) => setTimeout(r, 45));
      document.getElementById("px-btn-finish-step").click();
      const frozenFirst = window.__SADE_PARTICIPANT_EXPERIENCE__.getMachineState().frozenTaskDurationMs;

      // Accidentally finished -> reopen cleanly and actually complete UX1 thought confirmation
      document.getElementById("px-btn-reopen-from-feedback").click();
      document.getElementById("px-ux1-input").value = "Yağmur yağıyor.";
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();
      await new Promise((r) => setTimeout(r, 45));
      document.getElementById("px-btn-finish-step").click();
      const stateAfterSecondFinish = window.__SADE_PARTICIPANT_EXPERIENCE__.getMachineState();
      document.getElementById("px-btn-submit-feedback").click();

      // Record UX1 in observer view
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("px-btn-confirm-observer").click();
      const compHiddenOnUx1 = document.getElementById("obs-comp-wrap").classList.contains("hidden");
      document.getElementById("obs-status-select").value = "completed";
      document.getElementById("obs-assist-select").value = "L0_none";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));

      const obsNoticeText = document.getElementById("obs-notice").innerText;
      const completeBtnText = document.getElementById("obs-btn-complete-session").textContent;

      // Re-selecting already recorded UX1 must lock evaluation save button
      document.getElementById("obs-task-select").value = "UX1_ADD_THOUGHT";
      document.getElementById("obs-task-select").dispatchEvent(new Event("change"));
      const saveLockedForRecorded = document.getElementById("obs-btn-save-record").disabled;

      // Return to participant view: observer notice must NOT leak into participant notice or view
      document.getElementById("px-btn-back-participant").click();
      const participantNoticeText = document.getElementById("px-participant-notice").innerText;
      const participantFullText = document.getElementById("px-participant-view").innerText;

      return {
        sidSame: sidBefore === stateAfterSecondFinish.sessionId,
        reopenCount: stateAfterSecondFinish.taskReopenEvents.length,
        frozenFirst,
        frozenSecond: stateAfterSecondFinish.frozenTaskDurationMs,
        compHiddenOnUx1,
        obsNoticeText,
        completeBtnText,
        saveLockedForRecorded,
        participantNoticeText,
        hasTechnicalTaskIdLeak: participantFullText.includes("UX1_ADD_THOUGHT")
      };
    `);

    assert.equal(res.sidSame, true, "Reopening a task must NOT create a new session");
    assert.equal(res.reopenCount, 1, "Reopen must be auditable");
    assert.ok(res.frozenSecond >= res.frozenFirst, "Prior elapsed duration must be preserved across reopen");
    assert.equal(res.compHiddenOnUx1, true, "UX3 comprehension rubric must be hidden on non-UX3 tasks");
    assert.ok(res.obsNoticeText.includes("kaydedildi"), "Observer notice must show in researcher panel");
    assert.ok(res.completeBtnText.includes("(1/6)"), `Expected dynamic count (1/6), got: ${res.completeBtnText}`);
    assert.equal(res.saveLockedForRecorded, true, "Already recorded task must lock re-evaluation");
    assert.equal(res.participantNoticeText, "", "Observer notices must NEVER appear in participant notice");
    assert.equal(res.hasTechnicalTaskIdLeak, false, "Technical taskId must NEVER leak into participant view");
  } finally {
    await browser.close();
  }
});

test("P5G253-11 (R2-03 & R2-05): UX1 semantic boundaries, zero DOM duplication, & genuine UX3 proof explanation excluding unrelated thoughts", async () => {
  const { publicDir } = await stageSadeResearchConsole();
  const html = buildSelfContainedExperienceHtml(publicDir, { storageMode: "memory" });
  const browser = await launchBrowserPage({ url: null, fallbackHtml: html });
  try {
    const res = await browser.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      document.getElementById("px-btn-begin-step").click();

      // 1. Question rejected
      document.getElementById("px-ux1-input").value = "Yagmur yagiyor mu?";
      document.getElementById("px-ux1-preview-btn").click();
      const questionDraftHidden = document.getElementById("px-ux1-draft-box").classList.contains("hidden");

      // 2. Ambiguous phrase rejected from silent descriptive conversion
      document.getElementById("px-ux1-input").value = "Belki yarin yagmur yagar";
      document.getElementById("px-ux1-preview-btn").click();
      const ambiguousDraftHidden = document.getElementById("px-ux1-draft-box").classList.contains("hidden");

      // 3. Add an UNRELATED thought + a real premise thought
      document.getElementById("px-ux1-input").value = "Kediler uyuyor.";
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();

      document.getElementById("px-ux1-input").value = "Yagmur yagiyor.";
      document.getElementById("px-ux1-preview-btn").click();
      document.getElementById("px-ux1-confirm-btn").click();

      const domLiCount = document.querySelectorAll("#px-thoughts-list li").length;
      const engineCount = window.__SADE_PARTICIPANT_EXPERIENCE__.getEngineSummary().thoughts.length;

      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();

      // Advance to UX2
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("px-btn-confirm-observer").click();
      document.getElementById("obs-status-select").value = "completed";
      document.getElementById("obs-assist-select").value = "L0_none";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
      document.getElementById("px-btn-back-participant").click();

      // UX2: Connect "Yagmur yagiyor." -> "Yollar islak." and query "Yollar islak."
      document.getElementById("px-btn-begin-step").click();
      const ifSel = document.getElementById("px-ux2-if-select");
      const noPreselect = ifSel.value === "";
      const askHiddenBeforeConn = document.getElementById("px-ux2-ask-box").classList.contains("hidden");
      const yagmurOpt = Array.from(ifSel.options).find((o) => o.textContent.includes("Yagmur yagiyor"));
      ifSel.value = yagmurOpt.value;
      ifSel.dispatchEvent(new Event("change"));
      document.getElementById("px-ux2-then-input").value = "Yollar islak.";
      document.getElementById("px-ux2-then-input").dispatchEvent(new Event("input"));
      document.getElementById("px-ux2-connect-btn").click();
      const askVisibleAfterConn = !document.getElementById("px-ux2-ask-box").classList.contains("hidden");

      const qSel = document.getElementById("px-ux2-query-select");
      const yolOpt = Array.from(qSel.options).find((o) => o.textContent.includes("Yollar islak"));
      qSel.value = yolOpt.value;
      document.getElementById("px-ux2-ask-btn").click();
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();

      // Advance to UX3
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("obs-status-select").value = "completed";
      document.getElementById("obs-assist-select").value = "L0_none";
      document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
      document.getElementById("px-btn-back-participant").click();

      // UX3: Inspect genuine proof explanation
      document.getElementById("px-btn-begin-step").click();
      const ux3Text = document.getElementById("px-ux3-explanation-box").innerText;
      return {
        questionDraftHidden,
        ambiguousDraftHidden,
        domLiCount,
        engineCount,
        noPreselect,
        askHiddenBeforeConn,
        askVisibleAfterConn,
        ux3Text
      };
    `);

    assert.equal(res.questionDraftHidden, true, "Questions must be rejected in UX1");
    assert.equal(res.ambiguousDraftHidden, true, "Ambiguous phrases must not silently become definite descriptive premises");
    assert.equal(res.domLiCount, res.engineCount, "Zero DOM duplication in thoughts list");
    assert.equal(res.domLiCount, 2);
    assert.equal(res.noPreselect, true, "UX2 must not pre-select starting thought on participant behalf");
    assert.equal(res.askHiddenBeforeConn, true, "UX2 query box must stay hidden until connection is added");
    assert.equal(res.askVisibleAfterConn, true);
    assert.ok(res.ux3Text.includes("Eklediğin düşünce: Yagmur yagiyor."), `Expected premise in UX3, got: ${res.ux3Text}`);
    assert.ok(res.ux3Text.includes("Kurduğun bağlantı:"), `Expected connection in UX3, got: ${res.ux3Text}`);
    assert.ok(res.ux3Text.includes("Ulaşılan sonuç: Yollar islak."), `Expected conclusion in UX3, got: ${res.ux3Text}`);
    assert.ok(!res.ux3Text.includes("Kediler uyuyor"), "Unrelated thought must NEVER appear in UX3 proof explanation");
  } finally {
    await browser.close();
  }
});

test("P5G253-12 (R2-07 & R2-08): Multi-proof preservation when 1 of 2 supporting proofs is invalidated, natural negation, & non-empty active-proof UX6 restore", async () => {
  const { publicDir } = await stageSadeResearchConsole();
  const html = buildSelfContainedExperienceHtml(publicDir, { storageMode: "memory" });
  const browser = await launchBrowserPage({ url: null, fallbackHtml: html });
  try {
    const res = await browser.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      document.getElementById("px-btn-begin-step").click();

      // Add A ("Yagmur yagiyor") and B ("Sulama acik")
      for (const s of ["Yagmur yagiyor", "Sulama acik"]) {
        document.getElementById("px-ux1-input").value = s;
        document.getElementById("px-ux1-preview-btn").click();
        document.getElementById("px-ux1-confirm-btn").click();
      }
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();

      const recordAndNext = (tid, comp = "") => {
        document.getElementById("px-btn-open-observer").click();
        if (!document.getElementById("px-observer-modal").classList.contains("hidden")) {
          document.getElementById("px-btn-confirm-observer").click();
        }
        document.getElementById("obs-task-select").value = tid;
        document.getElementById("obs-task-select").dispatchEvent(new Event("change"));
        document.getElementById("obs-status-select").value = "completed";
        document.getElementById("obs-assist-select").value = "L0_none";
        if (comp) document.getElementById("obs-comp-select").value = comp;
        document.getElementById("obs-eval-form").dispatchEvent(new Event("submit", { cancelable: true }));
        document.getElementById("px-btn-back-participant").click();
      };
      recordAndNext("UX1_ADD_THOUGHT");

      // UX2: A -> "Yollar islak", B -> "Yollar islak" (2 independent proofs for SAME conclusion!), A -> "Semsiye al" (dependent only on A)
      document.getElementById("px-btn-begin-step").click();
      const addConn = (substr, thenTxt) => {
        const ifSel = document.getElementById("px-ux2-if-select");
        const opt = Array.from(ifSel.options).find((o) => o.textContent.includes(substr));
        ifSel.value = opt.value;
        ifSel.dispatchEvent(new Event("change"));
        document.getElementById("px-ux2-then-input").value = thenTxt;
        document.getElementById("px-ux2-then-input").dispatchEvent(new Event("input"));
        document.getElementById("px-ux2-connect-btn").click();
      };
      addConn("Yagmur yagiyor", "Yollar islak");
      addConn("Sulama acik", "Yollar islak");
      addConn("Yagmur yagiyor", "Semsiye al");
      const qSel12 = document.getElementById("px-ux2-query-select");
      const qOpt12 = Array.from(qSel12.options).find((o) => o.textContent.includes("Yollar islak"));
      qSel12.value = qOpt12.value;
      document.getElementById("px-ux2-ask-btn").click();
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordAndNext("UX2_CONNECT_THOUGHTS");

      // UX3 & UX4 with genuine SDK actions
      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordAndNext("UX3_UNDERSTAND_RESULT", "2");

      document.getElementById("px-btn-begin-step").click();
      document.getElementById("px-ux4-input").value = "Belki yarın hava açar.";
      document.getElementById("px-ux4-try-btn").click();
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordAndNext("UX4_AMBIGUOUS_PHRASE", "");

      // UX5: Contradict + unrelated query isolation, then revise A ("Yagmur yagiyor") -> "Semsiye al" retracted, "Yollar islak" PRESERVED!
      document.getElementById("px-btn-begin-step").click();
      const rowsInit = Array.from(document.querySelectorAll("#px-ux5-controls .px-info-box"));
      const yagmurRowInit = rowsInit.find((r) => r.innerText.includes("Yagmur yagiyor"));
      Array.from(yagmurRowInit.querySelectorAll("button")).find((b) => b.textContent.includes("karşıt")).click();
      const rows = Array.from(document.querySelectorAll("#px-ux5-controls .px-info-box"));
      const yagmurRow = rows.find((r) => r.innerText.includes("Yagmur yagiyor"));
      Array.from(yagmurRow.querySelectorAll("button")).find((b) => b.textContent.includes("değiştir")).click();
      const ux5Text = document.getElementById("px-ux5-result-box").innerText;
      const thoughtsText = document.getElementById("px-thoughts-list").innerText;
      document.getElementById("px-btn-finish-step").click();
      document.getElementById("px-btn-submit-feedback").click();
      recordAndNext("UX5_REVISE_THOUGHT");

      // UX6: Guided 4-step with ACTIVE verified proof ("Yollar islak")!
      document.getElementById("px-btn-begin-step").click();
      const corruptDisabledBeforeSave = document.getElementById("px-ux6-corrupt-btn").disabled;
      const activeProofsBeforeSave = window.__SADE_PARTICIPANT_EXPERIENCE__.getEngineSummary().conclusions.results.length;
      document.getElementById("px-ux6-save-btn").click();
      document.getElementById("px-ux6-corrupt-btn").click();
      const audit = window.__SADE_PARTICIPANT_EXPERIENCE__.getLastCorruptedBackupAudit();
      document.getElementById("px-ux6-clear-btn").click();
      const proofsAfterClear = window.__SADE_PARTICIPANT_EXPERIENCE__.getEngineSummary().conclusions.results.length;
      document.getElementById("px-ux6-restore-btn").click();
      const proofsAfterRestore = window.__SADE_PARTICIPANT_EXPERIENCE__.getEngineSummary().conclusions.results.length;
      return {
        ux5Text,
        thoughtsText,
        corruptDisabledBeforeSave,
        activeProofsBeforeSave,
        audit,
        proofsAfterClear,
        proofsAfterRestore
      };
    `);

    assert.ok(res.ux5Text.includes("Semsiye al"), "Dependent conclusion Semsiye al must be retracted");
    assert.ok(res.ux5Text.includes("Yollar islak"), "Multi-proof conclusion Yollar islak must be preserved via second valid proof");
    assert.ok(!res.thoughtsText.includes("Değil: "), "Natural Turkish negation label must replace mechanical 'Değil:' prefix");
    assert.equal(res.corruptDisabledBeforeSave, true, "UX6 must unlock steps progressively (save -> corrupt -> clear -> restore)");
    assert.ok(res.activeProofsBeforeSave >= 1, "UX6 must test non-empty scenario with active verified proofs");
    assert.equal(res.audit.sdkRejected, true);
    assert.equal(res.audit.preservedProofCount, res.activeProofsBeforeSave);
    assert.equal(res.proofsAfterClear, 0);
    assert.equal(res.proofsAfterRestore, res.activeProofsBeforeSave, "Active verified proofs must restore cleanly");
  } finally {
    await browser.close();
  }
});

test("P5G253-13 (R2-10): Cross-fingerprint protection preserves prior R1 records without silent migration or overwrite", async () => {
  const { publicDir } = await stageSadeResearchConsole();
  const r1FakeBundle = JSON.stringify({
    bundleSchemaVersion: "2.0.0",
    storageRevision: 3,
    protocol: {
      protocolId: "sade-track-a-participant-experience",
      protocolVersion: "1.0.0",
      protocolFingerprint: "be0ed93a23d50f1c08783917613091f8cf0a3ae1c4327a46cdc4c32d05f7b28a"
    },
    sessions: [],
    records: [],
    safetyEvents: []
  });
  const html = buildSelfContainedExperienceHtml(publicDir, {
    storageMode: "memory",
    initialStorageRaw: r1FakeBundle
  });
  const browser = await launchBrowserPage({ url: null, fallbackHtml: html });
  try {
    const res = await browser.evalJson(`
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      return {
        bannerVisible: !document.getElementById("px-storage-banner").classList.contains("hidden"),
        rawPreserved: window.__PX_RAW_STORAGE_MAP__.get("sade_participant_experience_store_v1") === ${JSON.stringify(r1FakeBundle)},
        welcomeStillOpen: !document.getElementById("px-screen-welcome").classList.contains("hidden")
      };
    `);
    assert.equal(res.bannerVisible, true, "Mismatched R1 fingerprint bundle must trigger protection banner");
    assert.equal(res.rawPreserved, true, "Prior R1 records must NEVER be silently deleted, migrated, or overwritten");
    assert.equal(res.welcomeStillOpen, true, "Fail-closed consent gate must block starting over unconfirmed R1 storage");
  } finally {
    await browser.close();
  }
});

test("P5G253-14 (R2.1-01): Unified UX1 & UX2 semantic safety — blocks normative, negated, ambiguous, question, and SDK-unformalized bypasses", async () => {
  const { createParticipantExperienceEngine } = await loadExperienceEngineForNode();
  const engine = createParticipantExperienceEngine();

  // 1. UX1 rejects question, ambiguous, and SDK-unformalized phrases (no opaque atom bypass!)
  assert.equal(engine.createThoughtDraft("Yağmur yağıyor mu?").ok, false);
  assert.equal(engine.createThoughtDraft("Belki yarın hava açar.").ok, false);
  const unformRes = engine.createThoughtDraft("Herkes şemsiye almalı.");
  assert.equal(unformRes.ok, false, "SDK unformalized phrase must NOT be bypassed with opaque atom");
  assert.equal(unformRes.rejectedReason, "unformalized");

  // 2. UX1 accepts valid normative literal and valid negated literal with honest metadata (never conflating negated text as positive label!)
  const normDraft = engine.createThoughtDraft("Şemsiye alınmalı.");
  assert.equal(normDraft.ok, true);
  assert.equal(normDraft.draft.modality, "normative");
  engine.confirmDraft(normDraft.draft);

  const negDraft = engine.createThoughtDraft("Yollar ıslak değil.");
  assert.equal(negDraft.ok, true);
  assert.equal(negDraft.draft.negated, true);
  engine.confirmDraft(negDraft.draft);

  // 3. UX2 CANNOT bypass UX1 semantic boundaries via existing thought selection OR custom text!
  const ux2FromNorm = engine.createConnectionDraft({ ifAtomId: normDraft.draft.atomId, thenText: "Kuru kalırsın." });
  assert.equal(ux2FromNorm.ok, false, "Normative UX1 premise must NOT become a descriptive UX2 rule");
  assert.equal(ux2FromNorm.rejectedReason, "normative_in_descriptive_rule");

  const ux2FromNeg = engine.createConnectionDraft({ ifAtomId: negDraft.draft.atomId, thenText: "Trafik akıcı olur." });
  assert.equal(ux2FromNeg.ok, false, "Negated UX1 premise must NOT silently become positive AST in UX2");
  assert.equal(ux2FromNeg.rejectedReason, "negated_in_simple_connection");

  const ux2NormThen = engine.createConnectionDraft({ ifText: "Yağmur yağıyor.", thenText: "Şemsiye alınmalı." });
  assert.equal(ux2NormThen.ok, false, "Normative consequent must NOT become a descriptive UX2 rule");
  assert.equal(ux2NormThen.rejectedReason, "normative_in_descriptive_rule");

  const ux2NegThen = engine.createConnectionDraft({ ifText: "Yağmur yağıyor.", thenText: "Yollar ıslak değil." });
  assert.equal(ux2NegThen.ok, false, "Negated consequent must NOT silently become positive AST in UX2");
  assert.equal(ux2NegThen.rejectedReason, "negated_in_simple_connection");

  const ux2AmbigThen = engine.createConnectionDraft({ ifText: "Yağmur yağıyor.", thenText: "Belki yollar ıslak olur." });
  assert.equal(ux2AmbigThen.ok, false, "Ambiguous phrase must be rejected in UX2");

  const ux2Valid = engine.createConnectionDraft({ ifText: "Yağmur yağıyor.", thenText: "Yollar ıslak olur." });
  assert.equal(ux2Valid.ok, true);
});

test("P5G253-15 (R2.1-02 & R2.1-03): Objective completion gate blocks empty completed records, trial_example origin isolation, & composite proof diff with real SDK statusAfter", async () => {
  const { createParticipantExperienceEngine } = await loadExperienceEngineForNode();
  const engine = createParticipantExperienceEngine();

  // A. Objective completion gate blocks recording completed on UX1 without confirmed premise, while still allowing failed/skipped
  const m = new ExperimentSessionMachine({
    protocol: DRAFT_PX,
    participantCode: "P99-GATE",
    sessionId: "S-P99-GATE-01",
    sequenceNumber: 1,
    isPrimarySession: true,
    evidenceProvenance: "simulated_run"
  });
  m.grantConsent({ freeTextFeedbackConsent: false });
  m.startTask("UX1_ADD_THOUGHT");
  m.finishTaskForReview();

  assert.throws(
    () =>
      m.recordTaskOutcome(
        {
          taskId: "UX1_ADD_THOUGHT",
          taskStatus: "completed",
          assistanceLevel: "L0_none",
          errorCategory: "none",
          taskEvidence: engine.getTaskEvidence("UX1_ADD_THOUGHT").flags
        },
        validateEvaluationRecord
      ),
    /Objective completion criteria not met/i,
    "Must reject completed when UX1 confirmed_premise_added is false"
  );

  // Recording failed IS allowed even when criteria are unmet
  const failedRec = m.recordTaskOutcome(
    {
      taskId: "UX1_ADD_THOUGHT",
      taskStatus: "failed",
      assistanceLevel: "L0_none",
      errorCategory: "ui_navigation_confusion",
      taskEvidence: engine.getTaskEvidence("UX1_ADD_THOUGHT").flags
    },
    validateEvaluationRecord
  );
  assert.equal(failedRec.taskStatus, "failed");

  // B. trial_example provenance (NOT "user") + direct-premise preservation in composite diffConclusions (not misreported as retracted!)
  const d1 = engine.createThoughtDraft("Yağmur yağıyor.");
  engine.confirmDraft(d1.draft);
  const c1 = engine.createConnectionDraft({ ifAtomId: d1.draft.atomId, thenText: "Yollar ıslak olur." });
  engine.confirmDraft(c1.draft);
  const beforeWithDerivedWet = engine.listAllVerifiedPlainConclusions();
  assert.ok(beforeWithDerivedWet.results.some((r) => r.atomId === c1.draft.thenAtomId), "Derived proof for Yollar ıslak olur must exist before revision");

  const ex = engine.addTrialExampleIndependentChain();
  assert.equal(ex.ok, true);
  assert.equal(ex.origin, "trial_example");
  const trialItems = engine.listThoughts().filter((t) => t.isTrialExample);
  assert.equal(trialItems.length, 2, "Trial example chain must be tagged with SDK origin='trial_example'");
  assert.ok(trialItems.every((t) => t.origin === "trial_example"));

  // Contradiction runs real unrelated query check
  const contra = engine.addContradictingThought(d1.draft.atomId);
  assert.equal(contra.ok, true);
  assert.ok(contra.unrelatedQueryResult, "Contradiction must run real SDK query on unrelated conclusion");
  assert.equal(contra.unrelatedQueryResult.status, "entailed");

  // Directly assert "Yollar ıslak olur." AND revise d1 -> derived proof is gone, yet conclusion is directly supported!
  const dDirect = engine.createThoughtDraft("Yollar ıslak olur.");
  engine.confirmDraft(dDirect.draft);
  const userRain = engine.listThoughts().find((t) => t.kind === "thought" && !t.isTrialExample && !t.negated && t.atomId === d1.draft.atomId);
  const rev = engine.reviseThoughtFlip(userRain.id);
  assert.equal(rev.ok, true);
  const directDiff = engine.diffConclusions(beforeWithDerivedWet.results, rev.conclusions.results, rev.conclusions.reasonRes);
  assert.equal(
    directDiff.retractedConclusions.some((c) => c.atomId === dDirect.draft.atomId),
    false,
    "Directly supported conclusion must NOT be misreported as retracted"
  );
  const preservedDirect = directDiff.preservedIndependentConclusions.find((c) => c.atomId === dDirect.draft.atomId);
  assert.ok(preservedDirect, "Directly supported conclusion must appear in preserved conclusions");
  assert.equal(preservedDirect.preservedByDirectPremise, true);
  assert.equal(preservedDirect.statusAfter, "entailed", "statusAfter must come from real SDK evaluateQuery");
});

test("P5G253-16 (R2.1-04): Strict HTTP verification failure cleans up Chromium process and temporary profile directory", async () => {
  const closedPort = await getFreePort();
  let spawnInfo = null;
  await assert.rejects(
    async () => {
      await launchBrowserPage({
        url: `http://127.0.0.1:${closedPort}/experience/`,
        fallbackHtml: null,
        httpReadyTimeoutMs: 800,
        onSpawnInfo: (info) => {
          spawnInfo = info;
        }
      });
    },
    /did not reach ready state over HTTP/i
  );
  assert.ok(spawnInfo, "Chromium should have been spawned before failing HTTP readiness");
  assert.ok(
    spawnInfo.proc.exitCode !== null || spawnInfo.proc.signalCode !== null,
    "Chromium process MUST be terminated when strict HTTP verification fails"
  );
  assert.equal(
    fs.existsSync(spawnInfo.userDataDir),
    false,
    "Temporary Chromium userDataDir MUST be deleted when strict HTTP verification fails"
  );
});

test("P5G253-17 (R2.2-01): Human-centered UX3 observer communication, non-exam rubric, and transparent consent disclosure", () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-participant-experience/index.html"), "utf8");
  const guide = fs.readFileSync(path.join(REPO_ROOT, "docs/sade-participant-experience-guide.md"), "utf8");

  // Consent text accurately discloses observer comprehension evaluation
  assert.match(html, /gözlemci kavrayış değerlendirmesi/i, "Consent screen must disclose comprehension evaluation");

  // Observer UX3 rubric keeps non-exam framing, neutral follow-up, unclear != wrong, unanswered option
  const obsIdx = html.indexOf('id="px-observer-view"');
  assert.ok(obsIdx > 0);
  const participantHtml = html.slice(0, obsIdx);
  const observerHtml = html.slice(obsIdx);

  assert.doesNotMatch(participantHtml, /obs-comp-select|Açık yanlış kavrayış|rubrik/i, "Rubric must stay completely outside participant view");
  assert.match(observerHtml, /Sınav havası oluşturmayın/i);
  assert.match(observerHtml, /Belirsiz bir ifadeyi otomatik olarak yanlış saymayın/i);
  assert.match(observerHtml, /Yanıtlanmadı/i);

  // Protocol defines observerCommunicationProtocol while preserving exact 0/1/2 scale & primary thresholds
  assert.ok(DRAFT_PX.scoringRubric.observerCommunicationProtocol);
  assert.equal(DRAFT_PX.scoringRubric.observerCommunicationProtocol.academicTerminologyRequired, false);
  assert.equal(DRAFT_PX.scoringRubric.observerCommunicationProtocol.displayScoresOrPassFailToParticipant, false);
  assert.equal(DRAFT_PX.scoringRubric.preliminaryAcceptanceGates.minEvaluableParticipantsPerPrimaryEndpoint, 3);
  assert.equal(DRAFT_PX.scoringRubric.preliminaryAcceptanceGates.minUnassistedCriticalTaskCompletionRate, 0.8);
  assert.equal(DRAFT_PX.scoringRubric.preliminaryAcceptanceGates.minConditionalEntailmentComprehensionRate, 1);

  // Guide documents all 3 dimensions, neutral follow-ups, acceptable everyday answers, and freeze candidate procedure
  assert.match(guide, /Boyut 1:/);
  assert.match(guide, /Boyut 2:/);
  assert.match(guide, /Boyut 3:/);
  assert.match(guide, /Tarafsız Takip Sorusu/);
  assert.match(guide, /Kabul Edilebilir Doğal Dil Cevap Örnekleri/);
  assert.match(guide, /Protokol Dondurma Adayı/);
});

test("P5G253-18 (R2.2-02 & R2.2-03): UX3 requires genuine derived proof, UX5 excludes direct-premise-only from independent proof preservation, & duplicate connections blocked while alternative paths work", async () => {
  const { createParticipantExperienceEngine } = await loadExperienceEngineForNode();
  const engine = createParticipantExperienceEngine();

  // 1. Direct premise alone -> viewing explanation must NOT set UX3 verified_explanation_inspected
  const pRain = engine.createThoughtDraft("Yağmur yağıyor.");
  assert.equal(pRain.ok, true);
  engine.confirmDraft(pRain.draft);

  engine.askAboutThought(pRain.draft.atomId);
  const directExpl = engine.getLatestQueryExplanation({ markInspected: true });
  assert.equal(directExpl.status, "entailed");
  assert.equal(directExpl.hasDerivedVerifiedProof, false, "Direct premise alone is NOT a derived proof");
  assert.equal(directExpl.isDirectPremiseOnly, true);
  assert.equal(
    engine.getTaskEvidence("UX3_UNDERSTAND_RESULT").flags.verified_explanation_inspected,
    false,
    "Viewing a direct premise without a derived proof MUST NOT satisfy UX3 evidence"
  );

  // 2. Add conditional connection A -> B; duplicate A -> B MUST be blocked; alternative C -> B MUST be allowed
  const c1 = engine.createConnectionDraft({ ifAtomId: pRain.draft.atomId, thenText: "Yollar ıslak olur." });
  assert.equal(c1.ok, true);
  assert.equal(engine.confirmDraft(c1.draft).ok, true);

  const dupCreate = engine.createConnectionDraft({ ifAtomId: pRain.draft.atomId, thenText: "Yollar ıslak olur." });
  assert.equal(dupCreate.ok, false, "Exact duplicate conditional connection must be rejected");
  assert.equal(dupCreate.duplicateConnection, true);
  assert.equal(dupCreate.rejectedReason, "duplicate_connection");

  // Confirming same draft twice must also fail closed
  const dupConfirm = engine.confirmDraft(c1.draft);
  assert.equal(dupConfirm.ok, false, "Double confirm of identical connection must be rejected");
  assert.equal(dupConfirm.duplicateConnection, true);

  // Query derived conclusion -> now UX3 verified_explanation_inspected becomes true
  engine.askAboutThought(c1.draft.thenAtomId);
  const derivedExpl = engine.getLatestQueryExplanation({ markInspected: true });
  assert.equal(derivedExpl.hasDerivedVerifiedProof, true);
  assert.equal(derivedExpl.isDirectPremiseOnly, false);
  assert.equal(engine.getTaskEvidence("UX3_UNDERSTAND_RESULT").flags.verified_explanation_inspected, true);

  // 3. UX5: Direct premise support alone must NOT count as independent_proof_preservation_verified
  const engineDirectOnly = createParticipantExperienceEngine();
  const r1 = engineDirectOnly.createThoughtDraft("Yağmur yağıyor.");
  engineDirectOnly.confirmDraft(r1.draft);
  const rc1 = engineDirectOnly.createConnectionDraft({ ifAtomId: r1.draft.atomId, thenText: "Yollar ıslak olur." });
  engineDirectOnly.confirmDraft(rc1.draft);
  // Add direct assertion for consequent (no second derived chain!)
  const directWet = engineDirectOnly.createThoughtDraft("Yollar ıslak olur.");
  engineDirectOnly.confirmDraft(directWet.draft);
  const rainRec = engineDirectOnly.listThoughts().find((t) => t.kind === "thought" && t.atomId === r1.draft.atomId);
  const revDirectOnly = engineDirectOnly.reviseThoughtFlip(rainRec.id);
  assert.equal(revDirectOnly.ok, true);
  assert.equal(
    engineDirectOnly.getTaskEvidence("UX5_REVISE_THOUGHT").flags.independent_proof_preservation_verified,
    false,
    "Direct premise support alone MUST NOT satisfy independent_proof_preservation_verified"
  );

  // 4. Genuine alternative proof path C -> B IS allowed and survives when A is revised!
  const pWash = engine.createThoughtDraft("Belediye yolları yıkıyor.");
  assert.equal(pWash.ok, true);
  engine.confirmDraft(pWash.draft);
  const cAlt = engine.createConnectionDraft({ ifAtomId: pWash.draft.atomId, thenText: "Yollar ıslak olur." });
  assert.equal(cAlt.ok, true, "Genuine alternative proof path from different premise must be allowed");
  assert.equal(engine.confirmDraft(cAlt.draft).ok, true);

  const rainRec2 = engine.listThoughts().find((t) => t.kind === "thought" && t.atomId === pRain.draft.atomId);
  const revAlt = engine.reviseThoughtFlip(rainRec2.id);
  assert.equal(revAlt.ok, true);
  assert.ok(revAlt.invalidatedProofs.length >= 1, "Dependent proof from A must be invalidated");
  assert.ok(revAlt.preservedProofs.length >= 1, "Alternative proof from C must survive");
  assert.ok(revAlt.preservedIndependentProofConclusions.length >= 1);
  assert.equal(engine.getTaskEvidence("UX5_REVISE_THOUGHT").flags.dependent_proof_retraction_verified, true);
  assert.equal(engine.getTaskEvidence("UX5_REVISE_THOUGHT").flags.independent_proof_preservation_verified, true);
});

test("P5G253-19 (R2.2-04 & R2.2-05): Canonical /experience -> /experience/ HTTP 308 redirect & UX6 complete proof-dependency restore integrity", async () => {
  const running = await startSadeResearchServer({ port: 0 });
  const port = running.port;
  try {
    // Verify /experience without trailing slash returns canonical 308 redirect to /experience/
    const noSlash = await new Promise((resolve, reject) => {
      const req = http.get(`http://127.0.0.1:${port}/experience?check=1`, (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode, location: res.headers.location }));
      });
      req.on("error", reject);
    });
    assert.equal(noSlash.status, 308, "/experience without trailing slash must return 308 Permanent Redirect");
    assert.equal(noSlash.location, "/experience/?check=1", "Redirect must point canonically to /experience/ preserving query");

    // Verify /experience/ and assets return HTTP 200
    const [pageRes, cssRes, jsRes, actRes] = await Promise.all([
      httpGetText(`http://127.0.0.1:${port}/experience/`),
      httpGetText(`http://127.0.0.1:${port}/experience/styles.css`),
      httpGetText(`http://127.0.0.1:${port}/experience/app.js`),
      httpGetText(`http://127.0.0.1:${port}/vendor/eval/participant-experience-activation.json`)
    ]);
    assert.equal(pageRes.statusCode, 200);
    assert.equal(cssRes.statusCode, 200);
    assert.equal(jsRes.statusCode, 200);
    assert.equal(actRes.statusCode, 200);
    const actMeta = JSON.parse(actRes.body);
    assert.equal(actMeta.status, "frozen");
    assert.equal(actMeta.fingerprint, EXPECTED_FROZEN_PX_FINGERPRINT);
    assert.equal(actMeta.eligible, true, "Staged frozen candidate activation metadata must pass all 5 verification gates");
    assert.deepEqual(actMeta.checks, {
      isFrozen: true,
      fingerprintMatches: true,
      manifestApproved: true,
      sdkVersionMatches: true,
      sdkHashMatches: true
    });
  } finally {
    await running.close();
  }

  // UX6 complete restore integrity with active independent derived proof & proof dependencies
  const { createParticipantExperienceEngine } = await loadExperienceEngineForNode();
  const engine = createParticipantExperienceEngine();
  const d1 = engine.createThoughtDraft("Yağmur yağıyor.");
  engine.confirmDraft(d1.draft);
  const c1 = engine.createConnectionDraft({ ifAtomId: d1.draft.atomId, thenText: "Yollar ıslak olur." });
  engine.confirmDraft(c1.draft);
  engine.addTrialExampleIndependentChain();

  const beforeState = engine.getCanonicalSnapshotJson();
  const beforeConclusions = engine.listAllVerifiedPlainConclusions();
  assert.ok(beforeConclusions.results.length >= 2, "Must have active independent derived proofs before UX6 save");

  const saved = engine.saveSessionCheckpoint();
  assert.equal(saved.ok, true);
  assert.equal(saved.verifiedProofCount, beforeConclusions.results.length);

  const corrupt = engine.tryCorruptedBackupRestore();
  assert.equal(corrupt.ok, true);
  assert.equal(corrupt.sdkRestoreInvoked, true);
  assert.equal(corrupt.sdkRejected, true);
  assert.equal(corrupt.fullStateIntact, true);

  engine.clearCurrentThoughtsForDemo();
  assert.equal(engine.listThoughts().length, 0);

  const restored = engine.restoreSessionCheckpoint();
  assert.equal(restored.ok, true);
  assert.equal(restored.fullStateVerified, true);
  assert.equal(restored.restoredProofCount, beforeConclusions.results.length);
  assert.deepEqual(engine.getCanonicalSnapshotJson(), beforeState);
  assert.equal(engine.getTaskEvidence("UX6_SAVE_AND_RESTORE").satisfied, true);
});

test("P5G253-20 (R2.2-06): Protocol freeze readiness gate blocks draft/unapproved/mismatched-SDK and passes ONLY when frozen + manifest + fingerprint + SDK verified", () => {
  const sdkHash = "69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc";

  // 1. Current draft protocol MUST fail activation eligibility
  const draftCheck = verifyProtocolFreezeActivationEligibility(DRAFT_PX, {
    expectedSdkVersion: "0.1.0-rc.1",
    sdkArtifactHash: sdkHash
  });
  assert.equal(draftCheck.eligible, false);
  assert.equal(draftCheck.checks.isFrozen, false);
  assert.equal(draftCheck.checks.manifestApproved, false);

  // 2. Frozen copy WITHOUT approved manifest entry MUST fail closed
  const simFrozen = structuredClone(DRAFT_PX);
  simFrozen.status = "frozen";
  simFrozen.fingerprint = validateProtocol(simFrozen, { requireManifest: false }).computedFingerprint;
  const emptyManifest = { byKey: new Map() };
  const unapprovedCheck = verifyProtocolFreezeActivationEligibility(simFrozen, {
    manifest: emptyManifest,
    expectedSdkVersion: "0.1.0-rc.1",
    sdkArtifactHash: sdkHash
  });
  assert.equal(unapprovedCheck.eligible, false);
  assert.equal(unapprovedCheck.checks.isFrozen, true);
  assert.equal(unapprovedCheck.checks.fingerprintMatches, true);
  assert.equal(unapprovedCheck.checks.manifestApproved, false);

  // 2b. Mutated frozen protocol with recomputed-but-unapproved fingerprint MUST fail closed against manifest
  const mutatedFrozen = structuredClone(FROZEN_PX);
  mutatedFrozen.targetSampleSize = { ...mutatedFrozen.targetSampleSize, max: 99 };
  mutatedFrozen.fingerprint = validateProtocol(mutatedFrozen, { requireManifest: false }).computedFingerprint;
  const mutatedCheck = verifyProtocolFreezeActivationEligibility(mutatedFrozen, {
    expectedSdkVersion: "0.1.0-rc.1",
    sdkArtifactHash: sdkHash
  });
  assert.equal(mutatedCheck.eligible, false, "Mutated protocol with recomputed unapproved fingerprint must fail closed");
  assert.equal(mutatedCheck.checks.manifestApproved, false);

  // 2c. Mismatched manifest fingerprint MUST fail closed
  const mismatchedManifest = {
    byKey: new Map([
      [
        `${FROZEN_PX.protocolId}@${FROZEN_PX.version}`,
        {
          protocolId: FROZEN_PX.protocolId,
          version: FROZEN_PX.version,
          status: "frozen",
          fingerprint: "f".repeat(64)
        }
      ]
    ])
  };
  const mismatchManifestCheck = verifyProtocolFreezeActivationEligibility(FROZEN_PX, {
    manifest: mismatchedManifest,
    expectedSdkVersion: "0.1.0-rc.1",
    sdkArtifactHash: sdkHash
  });
  assert.equal(mismatchManifestCheck.eligible, false);
  assert.equal(mismatchManifestCheck.checks.manifestApproved, false);

  // 3. Simulated frozen copy WITH approved in-memory manifest + wrong SDK hash MUST fail
  const simManifest = {
    byKey: new Map([
      [
        `${simFrozen.protocolId}@${simFrozen.version}`,
        {
          protocolId: simFrozen.protocolId,
          version: simFrozen.version,
          status: "frozen",
          fingerprint: simFrozen.fingerprint
        }
      ]
    ])
  };
  const badSdkCheck = verifyProtocolFreezeActivationEligibility(simFrozen, {
    manifest: simManifest,
    expectedSdkVersion: "0.1.0-rc.1",
    sdkArtifactHash: "0".repeat(64)
  });
  assert.equal(badSdkCheck.eligible, false);
  assert.equal(badSdkCheck.checks.sdkHashMatches, false);

  // 3b. Missing, null, empty, or invalid-format actual sdkArtifactHash MUST fail closed (never format-only pass)
  for (const invalidActualHash of [undefined, null, "", "not-a-sha256", "1234"]) {
    const missingSdkCheck = verifyProtocolFreezeActivationEligibility(simFrozen, {
      manifest: simManifest,
      expectedSdkVersion: "0.1.0-rc.1",
      ...(invalidActualHash !== undefined ? { sdkArtifactHash: invalidActualHash } : {})
    });
    assert.equal(missingSdkCheck.eligible, false, `Expected eligible=false for sdkArtifactHash=${JSON.stringify(invalidActualHash)}`);
    assert.equal(missingSdkCheck.checks.sdkHashMatches, false);
  }

  // 4. Simulated frozen copy WITH approved manifest + matching fingerprint + matching SDK hash MUST pass!
  const validCheck = verifyProtocolFreezeActivationEligibility(simFrozen, {
    manifest: simManifest,
    expectedSdkVersion: "0.1.0-rc.1",
    sdkArtifactHash: sdkHash
  });
  assert.equal(validCheck.eligible, true);
  assert.deepEqual(validCheck.checks, {
    isFrozen: true,
    fingerprintMatches: true,
    manifestApproved: true,
    sdkVersionMatches: true,
    sdkHashMatches: true
  });

  // 5. Verify UI activation handler checks all 3 checkboxes + eligibility and exposes no bypass debug hook
  const appSrc = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-participant-experience/app.js"), "utf8");
  assert.doesNotMatch(appSrc, /attemptHumanActivation/, "Debug hook must not expose an activation bypass");
  const confirmIdx = appSrc.indexOf('px-btn-confirm-human');
  assert.ok(confirmIdx > 0);
  const confirmSnippet = appSrc.slice(confirmIdx, confirmIdx + 900);
  assert.match(confirmSnippet, /px-human-chk-1/);
  assert.match(confirmSnippet, /px-human-chk-2/);
  assert.match(confirmSnippet, /px-human-chk-3/);
  assert.match(confirmSnippet, /activationEligibility\?\.eligible !== true/);
});

test("P5G253-21 (CI-Hotfix): Chromium CDP discovery waits through empty/non-page targets and cleans up process & profile on early exit or startup timeout", async () => {
  // A. Delayed page discovery: DevToolsActivePort delayed, then valid HTTP 200 empty [], then non-page / invalid-ws, then genuine page target
  let portReads = 0;
  let fetchCalls = 0;
  const fakeStdout = createBoundedDiagnosticBuffer(1024);
  const fakeStderr = createBoundedDiagnosticBuffer(1024);
  const fakeProc = { exitCode: null, signalCode: null };
  const t0 = Date.now();
  const discovered = await waitForCdpPageTarget({
    userDataDir: os.tmpdir(),
    proc: fakeProc,
    stdoutBuf: fakeStdout,
    stderrBuf: fakeStderr,
    startupTimeoutMs: 5000,
    pollIntervalMs: 25,
    readActivePort: () => {
      portReads += 1;
      if (portReads < 3) return null;
      return { port: 43210, source: "DevToolsActivePort" };
    },
    fetchTargets: async () => {
      fetchCalls += 1;
      if (fetchCalls <= 2) return [];
      if (fetchCalls === 3) {
        return [
          { type: "service_worker", webSocketDebuggerUrl: "ws://127.0.0.1:43210/devtools/worker/1" },
          { type: "page", webSocketDebuggerUrl: "" }
        ];
      }
      return [
        { type: "page", webSocketDebuggerUrl: "ws://127.0.0.1:43210/devtools/page/GENUINE" }
      ];
    }
  });
  const elapsed = Date.now() - t0;
  assert.equal(discovered.debugPort, 43210);
  assert.equal(discovered.pageTarget.webSocketDebuggerUrl, "ws://127.0.0.1:43210/devtools/page/GENUINE");
  assert.equal(discovered.attempts, 6, "Must poll through 2 missing-port + 2 empty-list + 1 non-eligible + 1 genuine target attempts");
  assert.ok(elapsed >= 100, `Expected bounded sleep between every unsuccessful attempt (including valid empty []), got ${elapsed}ms`);

  // B. Early Chromium process exit fails fast with actionable stderr diagnostics and cleans up profile dir
  let crashInfo = null;
  const crashStart = Date.now();
  await assert.rejects(
    async () => {
      await launchBrowserPage({
        url: null,
        fallbackHtml: "<html></html>",
        startupTimeoutMs: 15000,
        chromeBinOverride: process.execPath,
        chromeArgsOverride: ["-e", "console.error('simulated-chromium-crash-diag'); process.exit(2);"],
        onSpawnInfo: (info) => {
          crashInfo = info;
        }
      });
    },
    (err) => {
      assert.match(err.message, /exited before a CDP page target/i);
      assert.match(err.message, /exitCode=2/);
      assert.match(err.message, /simulated-chromium-crash-diag/);
      return true;
    }
  );
  assert.ok(Date.now() - crashStart < 5000, "Early process exit must fail fast without burning the full startup timeout");
  assert.ok(crashInfo, "Spawn info should be captured on early exit");
  assert.equal(fs.existsSync(crashInfo.userDataDir), false, "Temporary Chromium profile MUST be removed on early exit");

  // C. Startup timeout terminates stuck process and cleans up temporary profile dir
  let timeoutInfo = null;
  await assert.rejects(
    async () => {
      await launchBrowserPage({
        url: null,
        fallbackHtml: "<html></html>",
        startupTimeoutMs: 350,
        chromeBinOverride: process.execPath,
        chromeArgsOverride: ["-e", "setTimeout(() => {}, 60000);"],
        onSpawnInfo: (info) => {
          timeoutInfo = info;
        }
      });
    },
    (err) => {
      assert.match(err.message, /Could not attach to Chromium CDP page target within startup timeout/i);
      assert.match(err.message, /DevToolsActivePort not yet written/);
      return true;
    }
  );
  assert.ok(timeoutInfo, "Spawn info should be captured on startup timeout");
  assert.ok(
    timeoutInfo.proc.exitCode !== null || timeoutInfo.proc.signalCode !== null,
    "Stuck process MUST be terminated on startup timeout"
  );
  assert.equal(fs.existsSync(timeoutInfo.userDataDir), false, "Temporary Chromium profile MUST be removed on startup timeout");
});

test("P5G253-22 (Freeze Candidate): Positive & negative activation verification, 3-checkbox gate, post-consent lock, & draft-vs-frozen cohort isolation", async () => {
  const staged = await stageSadeResearchConsole();
  const sdkPath = path.join(staged.publicDir, "workbench/vendor/sade-core/index.js");
  const actualSdkHash = crypto.createHash("sha256").update(fs.readFileSync(sdkPath)).digest("hex");
  assert.equal(actualSdkHash, EXPECTED_SDK_SHA);

  // 1. Live candidate frozen protocol + candidate manifest + actual staged SDK hash passes all 5 checks
  const liveCandidateCheck = verifyProtocolFreezeActivationEligibility(FROZEN_PX, {
    manifest: frozenRegistry.manifest,
    expectedSdkVersion: "0.1.0-rc.1",
    sdkArtifactHash: actualSdkHash
  });
  assert.equal(liveCandidateCheck.eligible, true);
  assert.deepEqual(liveCandidateCheck.checks, {
    isFrozen: true,
    fingerprintMatches: true,
    manifestApproved: true,
    sdkVersionMatches: true,
    sdkHashMatches: true
  });

  // 2. Isolated draft browser context: human activation button remains disabled & confirm fails closed
  const draftHtml = buildSelfContainedExperienceHtml(staged.publicDir, {
    storageMode: "memory",
    protocolOverride: DRAFT_PX,
    activationOverride: {
      protocolId: DRAFT_PX.protocolId,
      version: DRAFT_PX.version,
      status: "draft",
      fingerprint: DRAFT_PX.fingerprint,
      eligible: false,
      checks: { isFrozen: false, fingerprintMatches: true, manifestApproved: false, sdkVersionMatches: true, sdkHashMatches: true },
      errors: ["Protocol status is 'draft'"]
    }
  });
  const bDraft = await launchBrowserPage({ url: null, fallbackHtml: draftHtml });
  try {
    const res = await bDraft.evalJson(`
      const api = window.__SADE_PARTICIPANT_EXPERIENCE__;
      const btnDisabled = document.getElementById("obs-btn-activate-human").disabled;
      const confirmBtn = document.getElementById("px-btn-confirm-human");
      document.getElementById("px-human-chk-1").checked = true;
      document.getElementById("px-human-chk-2").checked = true;
      document.getElementById("px-human-chk-3").checked = true;
      confirmBtn.disabled = false;
      confirmBtn.click();
      return {
        status: api.getProtocol().status,
        btnDisabled,
        provenanceAfterForcedClick: api.getMachineState().evidenceProvenance
      };
    `);
    assert.equal(res.status, "draft");
    assert.equal(res.btnDisabled, true);
    assert.equal(res.provenanceAfterForcedClick, "simulated_run", "Draft protocol must NEVER activate human_participant");
  } finally {
    await bDraft.close();
  }

  // 3. Frozen candidate browser context: defaults to simulated_run, requires all 3 checkboxes, activates pre-consent, and locks post-consent
  const frozenHtml = buildSelfContainedExperienceHtml(staged.publicDir, { storageMode: "memory" });
  const bFrozen = await launchBrowserPage({ url: null, fallbackHtml: frozenHtml });
  try {
    const res = await bFrozen.evalJson(`
      const api = window.__SADE_PARTICIPANT_EXPERIENCE__;
      const initialProvenance = api.getMachineState().evidenceProvenance;
      const activateBtn = document.getElementById("obs-btn-activate-human");
      const enabledBeforeConsent = !activateBtn.disabled;

      // Open observer & modal
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("px-btn-confirm-observer").click();
      activateBtn.click();
      const modalVisible = !document.getElementById("px-human-activation-modal").classList.contains("hidden");
      const confirmBtn = document.getElementById("px-btn-confirm-human");
      const confirmDisabled0 = confirmBtn.disabled;

      // Check only 2 of 3 checkboxes -> confirm stays disabled AND programmatic click fails closed
      document.getElementById("px-human-chk-1").click();
      document.getElementById("px-human-chk-2").click();
      const confirmDisabled2 = confirmBtn.disabled;
      confirmBtn.disabled = false;
      confirmBtn.click();
      const provenanceAfterPartialClick = api.getMachineState().evidenceProvenance;
      confirmBtn.disabled = true;

      // Check 3rd checkbox -> confirm enables and activates human_participant
      document.getElementById("px-human-chk-3").click();
      const confirmDisabled3 = confirmBtn.disabled;
      confirmBtn.click();
      const provenanceAfterFullConfirm = api.getMachineState().evidenceProvenance;

      // Start a fresh simulated_run session, grant consent -> activation MUST lock so simulated session can NEVER be relabeled
      document.getElementById("obs-btn-new-session").click();
      const newSessionProvenance = api.getMachineState().evidenceProvenance;
      document.getElementById("px-btn-back-participant").click();
      document.getElementById("px-consent-explicit").click();
      document.getElementById("px-btn-start").click();
      document.getElementById("px-btn-open-observer").click();
      document.getElementById("px-btn-confirm-observer").click();
      const lockedAfterConsent = document.getElementById("obs-btn-activate-human").disabled;
      const confirmBtn2 = document.getElementById("px-btn-confirm-human");
      document.getElementById("px-human-chk-1").checked = true;
      document.getElementById("px-human-chk-2").checked = true;
      document.getElementById("px-human-chk-3").checked = true;
      confirmBtn2.disabled = false;
      confirmBtn2.click();
      const provenanceAfterPostConsentAttempt = api.getMachineState().evidenceProvenance;

      return {
        initialProvenance,
        enabledBeforeConsent,
        modalVisible,
        confirmDisabled0,
        confirmDisabled2,
        provenanceAfterPartialClick,
        confirmDisabled3,
        provenanceAfterFullConfirm,
        newSessionProvenance,
        lockedAfterConsent,
        provenanceAfterPostConsentAttempt
      };
    `);

    assert.equal(res.initialProvenance, "simulated_run");
    assert.equal(res.enabledBeforeConsent, true);
    assert.equal(res.modalVisible, true);
    assert.equal(res.confirmDisabled0, true);
    assert.equal(res.confirmDisabled2, true);
    assert.equal(res.provenanceAfterPartialClick, "simulated_run", "Partial checkboxes must never activate human_participant");
    assert.equal(res.confirmDisabled3, false);
    assert.equal(res.provenanceAfterFullConfirm, "human_participant");
    assert.equal(res.newSessionProvenance, "simulated_run", "New session must always default back to simulated_run");
    assert.equal(res.lockedAfterConsent, true, "Human activation must lock once consent is granted");
    assert.equal(res.provenanceAfterPostConsentAttempt, "simulated_run", "Simulated session must NEVER be relabeled as human_participant after consent");
  } finally {
    await bFrozen.close();
  }

  // 4. Historical draft records cannot merge into frozen cohort & synthetic/simulated fixtures never enter human metrics
  const frozenStore = new ResearchConsoleStore(FROZEN_PX);
  const draftStore = new ResearchConsoleStore(DRAFT_PX);
  const draftM = new ExperimentSessionMachine({
    protocol: DRAFT_PX,
    participantCode: "P01-DRFT",
    sessionId: "S-P01-DRFT-01",
    sequenceNumber: 1,
    isPrimarySession: true,
    evidenceProvenance: "simulated_run"
  });
  draftM.grantConsent({ freeTextFeedbackConsent: false });
  draftM.startTask("UX1_ADD_THOUGHT");
  draftM.finishTaskForReview();
  draftM.recordTaskOutcome(
    {
      taskId: "UX1_ADD_THOUGHT",
      taskStatus: "completed",
      assistanceLevel: "L0_none",
      errorCategory: "none",
      taskEvidence: { confirmed_premise_added: true }
    },
    validateEvaluationRecord
  );
  draftStore.commitSession(draftM);
  const draftBundle = draftStore.exportBundle();

  assert.throws(
    () => frozenStore.mergeBundle(draftBundle, validateEvaluationDataset),
    /fingerprint|protocol|mismatch/i,
    "Historical draft bundle MUST be rejected from merging into frozen cohort"
  );

  // Synthetic/simulated records on frozen protocol stay strictly excluded from human metrics
  const simFrozenM = new ExperimentSessionMachine({
    protocol: FROZEN_PX,
    participantCode: "P01-SIMF",
    sessionId: "S-P01-SIMF-01",
    sequenceNumber: 1,
    isPrimarySession: true,
    evidenceProvenance: "simulated_run"
  });
  simFrozenM.grantConsent({ freeTextFeedbackConsent: false });
  simFrozenM.startTask("UX1_ADD_THOUGHT");
  simFrozenM.finishTaskForReview();
  simFrozenM.recordTaskOutcome(
    {
      taskId: "UX1_ADD_THOUGHT",
      taskStatus: "completed",
      assistanceLevel: "L0_none",
      errorCategory: "none",
      taskEvidence: { confirmed_premise_added: true }
    },
    validateEvaluationRecord
  );
  frozenStore.commitSession(simFrozenM);
  const frozenAnalysis = analyzePilotEvaluationDataset(frozenStore.exportBundle().records, FROZEN_PX, {
    sessions: frozenStore.exportBundle().sessions,
    safetyEvents: frozenStore.exportBundle().safetyEvents
  });
  const frozenVerdict = computeHumanPilotVerdict(frozenAnalysis);
  assert.equal(frozenAnalysis.human.recordCount, 0, "Simulated records must never enter human metrics");
  assert.equal(frozenAnalysis.syntheticOrSimulated.recordCount, 1);
  assert.equal(frozenVerdict.verdict, "NOT_CONDUCTED");
});
