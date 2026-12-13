import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { stageSadePilotApp, startSadePilotServer } from "../scripts/build-sade-pilot.mjs";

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
        const opcode = buf[0] & 0x0f;
        const payload = buf.subarray(offset, offset + len).toString("utf8");
        buf = buf.subarray(offset + len);
        if (opcode === 1) handleMessage(payload);
      }
    });
    sock.on("error", reject);
    sock.write(
      `GET ${u.pathname}${u.search} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
    );
  });
}

function buildSelfContainedStagedHtml(publicDir) {
  let html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(publicDir, "styles.css"), "utf8");
  const appJs = fs.readFileSync(path.join(publicDir, "app.js"), "utf8");
  const sdkJs = fs.readFileSync(path.join(publicDir, "vendor/sade-core/index.js"), "utf8");
  const sdkDataUrl = `data:text/javascript;base64,${Buffer.from(sdkJs, "utf8").toString("base64")}`;
  html = html.replace(/<link\s+rel="stylesheet"\s+href="\.\/styles\.css"\s*\/?>/, `<style>${css}</style>`);
  html = html.replace('"./vendor/sade-core/index.js"', JSON.stringify(sdkDataUrl));
  html = html.replace(/<script\s+type="module"\s+src="\.\/app\.js"><\/script>/, `<script type="module">\n${appJs}\n</script>`);
  return html;
}

async function rawHttpStatus(port, requestLine) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, "127.0.0.1", () => {
      sock.write(`${requestLine} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`);
    });
    let raw = "";
    sock.on("data", (c) => { raw += c.toString("utf8"); });
    sock.on("end", () => {
      const m = raw.match(/^HTTP\/1\.1\s+(\d{3})/);
      resolve({ status: m ? Number(m[1]) : 0, raw });
    });
    sock.on("error", reject);
  });
}

test("P5F5-HTTP-13, P5F5-HTTP-14 & P5F5-HTTP-15: Local HTTP server safely rejects malformed URLs, traversal, dotfiles, and non-GET/HEAD methods while staying alive for subsequent valid requests", async () => {
  const staged = await stageSadePilotApp();
  let srv = null;
  try {
    srv = await startSadePilotServer({ staged, port: 0 });
    assert.match(srv.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);

    // Valid GET routes
    for (const route of ["/", "/index.html", "/styles.css", "/app.js", "/vendor/sade-core/index.js"]) {
      const res = await fetch(`${srv.url}${route.slice(1)}`);
      assert.equal(res.status, 200, `Expected 200 for ${route}`);
      assert.equal(res.headers.get("access-control-allow-origin"), null, "No permissive CORS header allowed");
    }

    // Valid HEAD request
    const headRes = await fetch(srv.url, { method: "HEAD" });
    assert.equal(headRes.status, 200);

    // 404 Not Found
    const notFound = await fetch(`${srv.url}does-not-exist`);
    assert.equal(notFound.status, 404);

    // P5F5-HTTP-13: Malformed percent encoding /%ZZ -> controlled 400 Bad Request
    const badPct = await rawHttpStatus(srv.port, "GET /%ZZ");
    assert.equal(badPct.status, 400, "Malformed percent encoding must return 400 Bad Request");

    // P5F5-HTTP-14: Encoded traversal, normal traversal, dotfiles, unexpected HTTP method
    const encTrav = await rawHttpStatus(srv.port, "GET /%2e%2e/package.json");
    assert.equal(encTrav.status, 403, "Encoded traversal must return 403 Forbidden");

    const normTrav = await rawHttpStatus(srv.port, "GET /../package.json");
    assert.equal(normTrav.status, 403, "Normal traversal must return 403 Forbidden");

    const dotfile = await rawHttpStatus(srv.port, "GET /.env");
    assert.equal(dotfile.status, 403, "Hidden dotfile access must return 403 Forbidden");

    const postRes = await fetch(srv.url, { method: "POST", body: "x" });
    assert.equal(postRes.status, 405, "POST method must return 405 Method Not Allowed");

    // P5F5-HTTP-15: Server stays alive and serves valid request right after bad requests
    const afterRes = await fetch(srv.url);
    assert.equal(afterRes.status, 200, "Server must remain healthy after malformed requests");
  } finally {
    if (srv) await srv.close();
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

test("P5F5-UX-16 to P5F5-UX-19: Real Chromium CDP verifies guided onboarding consent boundary, Temel/Gelişmiş parity, real keyboard Tab/Shift+Tab/Enter/Space events, and 390px/320px viewports", async () => {
  const chromiumBin = findChromium();
  assert.ok(chromiumBin, "Headless Chromium binary must be available");

  const staged = await stageSadePilotApp();
  let pilotServer = null;
  let chromeProc = null;
  let userDataDir = null;
  let cdp = null;

  try {
    pilotServer = await startSadePilotServer({ staged, port: 0 });
    const cdpPort = await getFreePort();
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-pilot-5f5-chrome-"));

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
        if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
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
      if (res.exceptionDetails) throw new Error(`Browser eval exception: ${JSON.stringify(res.exceptionDetails)}`);
      return res.result?.value;
    };

    const dispatchKey = async (key, code, keyCode, modifiers = 0) => {
      await cdp.call("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode: keyCode, modifiers, ...(key === "Enter" ? { text: "\r" } : {}) });
      await cdp.call("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: keyCode, modifiers });
    };

    let loadMode = "direct_http";
    const navRes = await cdp.call("Page.navigate", { url: pilotServer.url });
    if (navRes?.errorText && navRes.errorText.includes("ERR_BLOCKED_BY_ADMINISTRATOR")) {
      loadMode = "sandbox_document_fallback";
      const frameTree = await cdp.call("Page.getFrameTree");
      await cdp.call("Page.setDocumentContent", {
        frameId: frameTree.frameTree.frame.id,
        html: buildSelfContainedStagedHtml(staged.publicDir)
      });
    }
    assert.ok(loadMode === "direct_http" || loadMode === "sandbox_document_fallback");

    let mounted = false;
    for (let i = 0; i < 100; i += 1) {
      const ver = await evalJs(`document.getElementById("sdkVersionBadge")?.textContent || ""`);
      if (ver.includes("0.1.0-rc.1")) { mounted = true; break; }
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(mounted, true, "Pilot must mount installed SDK 0.1.0-rc.1");

    // P5F5-UX-16: Guided onboarding opens draft ONLY (zero auto-confirmation), user confirms with real Space key
    await evalJs(`document.getElementById("btnStartGuidedExample").focus()`);
    await dispatchKey(" ", "Space", 32);
    const afterStep1Draft = await evalJs(`({
      reviewVisible: !document.getElementById("draftReviewCard").classList.contains("hidden"),
      propCount: document.querySelectorAll("#propositionsList > li").length,
      activeId: document.activeElement?.id || ""
    })`);
    assert.equal(afterStep1Draft.reviewVisible, true, "Guided example step 1 must open draft review");
    assert.equal(afterStep1Draft.propCount, 0, "Guided example must NEVER auto-confirm propositions");
    assert.equal(afterStep1Draft.activeId, "btnConfirmDraft", "Focus must move to confirm button");

    // Confirm step 1 via real Space key
    await dispatchKey(" ", "Space", 32);
    const afterStep1Confirm = await evalJs(`document.querySelectorAll("#propositionsList > li").length`);
    assert.equal(afterStep1Confirm, 1, "Pressing Space on focused confirm button must add proposition");

    // Step 2 (rule P -> Q) + confirm via Enter key, then Step 3 (query Q)
    await evalJs(`document.getElementById("btnStartGuidedExample").focus()`);
    await dispatchKey("Enter", "Enter", 13);
    await dispatchKey("Enter", "Enter", 13);
    await evalJs(`document.getElementById("btnStartGuidedExample").click()`);
    const afterGuided = await evalJs(`({
      propCount: document.querySelectorAll("#propositionsList > li").length,
      proofCount: document.querySelectorAll("#proofsList > li").length,
      queryStatus: document.getElementById("queryStatusBadge").dataset.status
    })`);
    assert.equal(afterGuided.propCount, 2);
    assert.equal(afterGuided.proofCount, 1);
    assert.equal(afterGuided.queryStatus, "entailed");

    // P5F5-UX-17: Temel Mod <-> Gelişmiş Mod toggle preserves exact data and logical result
    await evalJs(`document.getElementById("btnViewBasic").click()`);
    const basicState = await evalJs(`({
      mode: document.body.dataset.viewMode,
      propCount: document.querySelectorAll("#propositionsList > li").length,
      queryStatus: document.getElementById("queryStatusBadge").dataset.status
    })`);
    assert.equal(basicState.mode, "basic");
    assert.equal(basicState.propCount, 2);
    assert.equal(basicState.queryStatus, "entailed");

    await evalJs(`document.getElementById("btnViewAdvanced").click()`);
    const advState = await evalJs(`document.body.dataset.viewMode`);
    assert.equal(advState, "advanced");

    // P5F5-UX-18: Real Tab & Shift+Tab navigation + keyboard cancel on empty snapshot & reset confirm bars
    await evalJs(`document.getElementById("btnViewBasic").focus()`);
    await dispatchKey("Tab", "Tab", 9);
    const afterTab = await evalJs(`document.activeElement?.id || ""`);
    assert.equal(afterTab, "btnViewAdvanced", "Real CDP Tab must advance focus to next interactive control");

    await dispatchKey("Tab", "Tab", 9, 8); // Shift+Tab (modifier 8 = Shift)
    const afterShiftTab = await evalJs(`document.activeElement?.id || ""`);
    assert.equal(afterShiftTab, "btnViewBasic", "Real CDP Shift+Tab must reverse focus order");

    // Empty snapshot '{}' rejected, valid empty snapshot triggers confirmation bar, Space on focused Cancel preserves 2 propositions
    await evalJs(`(() => {
      document.getElementById("snapshotJsonArea").value = "{}";
      document.getElementById("btnImportSnapshot").click();
    })()`);
    const countAfterBrace = await evalJs(`document.querySelectorAll("#propositionsList > li").length`);
    assert.equal(countAfterBrace, 2, "{} import must never clear live session in browser");

    await evalJs(`(() => {
      document.getElementById("snapshotJsonArea").value = '{"version":1,"propositions":[]}';
      document.getElementById("btnImportSnapshot").click();
    })()`);
    const emptyBarState = await evalJs(`({
      visible: !document.getElementById("snapshotEmptyConfirmBar").classList.contains("hidden"),
      activeId: document.activeElement?.id || ""
    })`);
    assert.equal(emptyBarState.visible, true, "Valid empty snapshot must open confirmation bar");
    assert.equal(emptyBarState.activeId, "btnCancelEmptySnapshot", "Safe default focus must be on Cancel");

    await dispatchKey(" ", "Space", 32); // Cancel via keyboard Space
    const countAfterCancelEmpty = await evalJs(`({
      count: document.querySelectorAll("#propositionsList > li").length,
      barHidden: document.getElementById("snapshotEmptyConfirmBar").classList.contains("hidden")
    })`);
    assert.equal(countAfterCancelEmpty.count, 2);
    assert.equal(countAfterCancelEmpty.barHidden, true);

    // Keyboard cancel on Reset confirmation bar
    await evalJs(`document.getElementById("btnResetSession").click()`);
    await dispatchKey("Tab", "Tab", 9); // move from btnConfirmReset -> btnCancelReset
    await dispatchKey(" ", "Space", 32); // cancel reset
    const countAfterCancelReset = await evalJs(`document.querySelectorAll("#propositionsList > li").length`);
    assert.equal(countAfterCancelReset, 2, "Keyboard cancel on reset bar must preserve session");

    // P5F5-UX-19: Responsive 390px and 320px narrow screen checks
    for (const width of [390, 320]) {
      await cdp.call("Emulation.setDeviceMetricsOverride", {
        width,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true
      });
      const overflowX = await evalJs(`document.documentElement.scrollWidth - window.innerWidth`);
      assert.ok(overflowX <= 2, `Viewport ${width}px must not overflow horizontally (got ${overflowX}px)`);
    }

    assert.deepEqual(cdp.events.consoleErrors, [], "Zero console errors permitted");
    assert.deepEqual(cdp.events.pageErrors, [], "Zero page errors permitted");
  } finally {
    if (cdp) cdp.close();
    if (chromeProc && chromeProc.exitCode === null) {
      chromeProc.kill("SIGKILL");
      await new Promise((r) => setTimeout(r, 100));
    }
    if (pilotServer) await pilotServer.close();
    if (userDataDir) {
      try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
    }
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});
