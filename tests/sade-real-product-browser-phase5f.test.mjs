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
    const events = {
      consoleErrors: [],
      pageErrors: [],
      networkUrls: []
    };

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
        const reqUrl = msg.params?.request?.url;
        if (reqUrl) events.networkUrls.push(reqUrl);
      }
    };

    sock.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!handshakeDone) {
        const idx = buf.indexOf("\r\n\r\n");
        if (idx === -1) return;
        handshakeDone = true;
        buf = buf.subarray(idx + 4);
        resolve({
          call,
          events,
          close: () => sock.destroy()
        });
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
      `GET ${u.pathname}${u.search} HTTP/1.1\r\n` +
        `Host: ${u.host}\r\n` +
        `Upgrade: websocket\r\n` +
        `Connection: Upgrade\r\n` +
        `Sec-WebSocket-Key: ${key}\r\n` +
        `Sec-WebSocket-Version: 13\r\n\r\n`
    );
  });
}

function buildSelfContainedStagedHtml(publicDir) {
  let html = fs.readFileSync(path.join(publicDir, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(publicDir, "styles.css"), "utf8");
  const appJs = fs.readFileSync(path.join(publicDir, "app.js"), "utf8");
  const sdkJs = fs.readFileSync(path.join(publicDir, "vendor/sade-core/index.js"), "utf8");

  const sdkDataUrl = `data:text/javascript;base64,${Buffer.from(sdkJs, "utf8").toString("base64")}`;
  html = html.replace(
    /<link\s+rel="stylesheet"\s+href="\.\/styles\.css"\s*\/?>/,
    `<style>${css}</style>`
  );
  html = html.replace(
    '"./vendor/sade-core/index.js"',
    JSON.stringify(sdkDataUrl)
  );
  html = html.replace(
    /<script\s+type="module"\s+src="\.\/app\.js"><\/script>/,
    `<script type="module">\n${appJs}\n</script>`
  );
  return html;
}

test("P5F-BRW-14, P5F-BRW-15 & P5F-UX-01..P5F-UX-18: Real Headless Chromium E2E runs full SADE Argument Workbench user lifecycle with zero errors and zero external network", async () => {
  const chromiumBin = findChromium();
  assert.ok(chromiumBin, "Headless Chromium binary must be available for Phase 5F browser E2E");

  const staged = await stageSadePilotApp();
  let pilotServer = null;
  let chromeProc = null;
  let chromeClose = null;
  let userDataDir = null;
  let cdp = null;

  try {
    pilotServer = await startSadePilotServer({ staged, port: 0 });
    const cdpPort = await getFreePort();
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-pilot-chrome-"));
    let chromeStderr = "";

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
    chromeProc.stderr?.on("data", (chunk) => {
      if (chromeStderr.length < 2000) chromeStderr += String(chunk);
    });

    // 20s startup budget for cold GitHub Actions runners
    let wsUrl = null;
    for (let i = 0; i < 200; i += 1) {
      if (chromeProc.exitCode !== null) break;
      try {
        const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
        const pages = await res.json();
        const page =
          pages.find((p) => p.type === "page" && p.webSocketDebuggerUrl) ||
          pages.find((p) => p.webSocketDebuggerUrl);
        if (page) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(
      wsUrl,
      `Chromium CDP WebSocket must become ready (exitCode=${chromeProc.exitCode}, stderr=${chromeStderr.trim().slice(0, 400)})`
    );

    cdp = await connectCdp(wsUrl);
    await cdp.call("Page.enable");
    await cdp.call("Runtime.enable");
    await cdp.call("Network.enable");

    const evalJs = async (expression) => {
      const res = await cdp.call("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true
      });
      if (res.exceptionDetails) {
        throw new Error(`Browser eval exception: ${JSON.stringify(res.exceptionDetails)}`);
      }
      return res.result?.value;
    };

    // Navigate to local 127.0.0.1 independent pilot server; if restricted sandbox policy
    // blocks 127.0.0.1 in Chromium, load the exact staged public/ files via setDocumentContent.
    const navRes = await cdp.call("Page.navigate", { url: pilotServer.url });
    if (navRes?.errorText && navRes.errorText.includes("ERR_BLOCKED_BY_ADMINISTRATOR")) {
      const frameTree = await cdp.call("Page.getFrameTree");
      const frameId = frameTree.frameTree.frame.id;
      const inlineHtml = buildSelfContainedStagedHtml(staged.publicDir);
      await cdp.call("Page.setDocumentContent", { frameId, html: inlineHtml });
    }

    // Wait until SDK module mounts and renders sdkVersionBadge
    let mounted = false;
    for (let i = 0; i < 100; i += 1) {
      const ver = await evalJs(`document.getElementById("sdkVersionBadge")?.textContent || ""`);
      if (ver.includes("0.1.0-rc.1")) {
        mounted = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(mounted, true, "Pilot app must load installed @sade-local-rc/core 0.1.0-rc.1 in real Chromium");

    // P5F-UX-01 & P5F-UX-17: Initial page, attribution footer, zero SocraTest chrome
    const initialCheck = await evalJs(`(() => {
      const footer = document.querySelector("footer")?.textContent || "";
      const h1 = document.querySelector("h1")?.textContent || "";
      return {
        h1,
        footer,
        propCount: document.getElementById("propCountBadge").textContent,
        proofCount: document.getElementById("proofCountBadge").textContent
      };
    })()`);
    assert.match(initialCheck.h1, /SADE İddia Atölyesi/);
    assert.match(initialCheck.footer, /Powered by SADE/);
    assert.match(initialCheck.footer, /Alper Karaca/);
    assert.match(initialCheck.propCount, /0 önerme/);

    // P5F-UX-02 & P5F-UX-03: Add structured rule (yagmur -> islak) -> Draft Review -> Confirm
    const ruleResult = await evalJs(`(() => {
      const kind = document.getElementById("inputKind");
      kind.value = "rule";
      kind.dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "yagmur";
      document.getElementById("inputConsequent").value = "islak";
      document.getElementById("inputStatement").value = "Yağmur yağarsa zemin ıslanır.";
      document.getElementById("formStructured").requestSubmit();
      const reviewVisible = !document.getElementById("draftReviewCard").classList.contains("hidden");
      const beforeConfirmCount = document.querySelectorAll("#propositionsList > li").length;
      document.getElementById("btnConfirmDraft").click();
      const afterConfirmCount = document.querySelectorAll("#propositionsList > li").length;
      return { reviewVisible, beforeConfirmCount, afterConfirmCount };
    })()`);
    assert.equal(ruleResult.reviewVisible, true, "Draft review card must appear before confirmation");
    assert.equal(ruleResult.beforeConfirmCount, 0, "Unconfirmed draft must not enter propositions list");
    assert.equal(ruleResult.afterConfirmCount, 1, "Confirmed rule must enter propositions list");

    // P5F-UX-04: Add structured literal (yagmur) -> Confirm -> Query 'islak' -> entailed + verified proof replay
    const mpResult = await evalJs(`(() => {
      const kind = document.getElementById("inputKind");
      kind.value = "literal";
      kind.dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "yagmur";
      document.getElementById("inputNegated").value = "false";
      document.getElementById("inputStatement").value = "Yağmur yağıyor.";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();

      document.getElementById("queryAtom").value = "islak";
      document.getElementById("formQuery").requestSubmit();

      const status = document.getElementById("queryStatusBadge").dataset.status;
      const explanation = document.getElementById("queryExplanationText").textContent;
      const proofItems = Array.from(document.querySelectorAll("#proofsList > li")).map((li) => li.textContent);
      return { status, explanation, proofCount: proofItems.length, proofText: proofItems[0] || "", scientific: document.getElementById("scientificIntegrityText").textContent };
    })()`);
    assert.equal(mpResult.status, "entailed", "Query for 'islak' must return entailed");
    assert.match(mpResult.scientific, /türetilmiştir/);
    assert.equal(mpResult.proofCount, 1, "Proof Inspector must display Modus Ponens proof");
    assert.match(mpResult.proofText, /Modus Ponens \(Koşuldan Sonuca\)/);
    assert.doesNotMatch(mpResult.proofText, /\bundefined\b/);
    assert.match(mpResult.proofText, /Replay: Doğrulandı/, "Proof Inspector must verify proof replay");
    assert.match(
      mpResult.explanation,
      /seçtiğiniz öncüller ve mantık kuralları altında türetilmektedir/,
      "Scientific integrity wording must clarify conditional entailment"
    );

    // P5F-UX-05 & P5F-UX-06: Free-text unsupported input stays unformalized and reject keeps it out
    const freeTextRes = await evalJs(`(() => {
      document.getElementById("tabFreeText").click();
      document.getElementById("inputFreeText").value = "Belki bir gün hava biraz daha güzel olur gibi.";
      document.getElementById("formFreeText").requestSubmit();
      const astText = document.getElementById("draftAstText").textContent;
      const warningVisible = !document.getElementById("draftWarningText").classList.contains("hidden");
      document.getElementById("btnRejectDraft").click();
      const propCountAfterReject = document.querySelectorAll("#propositionsList > li").length;
      document.getElementById("tabStructured").click();
      return { astText, warningVisible, propCountAfterReject };
    })()`);
    assert.match(freeTextRes.astText, /unformalized|Biçimselleştirilmedi/i);
    assert.equal(freeTextRes.propCountAfterReject, 2, "Rejected free-text draft must not be added");

    // P5F-UX-07: Contradiction (~yagmur) -> 'both', unrelated query stays 'unknown'
    const contraRes = await evalJs(`(() => {
      const kind = document.getElementById("inputKind");
      kind.value = "literal";
      kind.dispatchEvent(new Event("change"));
      document.getElementById("inputAtom").value = "yagmur";
      document.getElementById("inputNegated").value = "true";
      document.getElementById("inputStatement").value = "Yağmur yağmıyor.";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();

      document.getElementById("queryAtom").value = "yagmur";
      document.getElementById("formQuery").requestSubmit();
      const statusBoth = document.getElementById("queryStatusBadge").dataset.status;
      const scientificBoth = document.getElementById("scientificIntegrityText").textContent;

      document.getElementById("queryAtom").value = "alakasiz_atom";
      document.getElementById("formQuery").requestSubmit();
      const statusUnrelated = document.getElementById("queryStatusBadge").dataset.status;
      const scientificUnknown = document.getElementById("scientificIntegrityText").textContent;

      // Remove the contradicting literal so we can test clean revision next
      const items = Array.from(document.querySelectorAll("#propositionsList > li"));
      const lastRemove = items[items.length - 1].querySelector('button[data-action="remove"]');
      lastRemove.click();
      document.getElementById("btnConfirmRemove").click();
      return { statusBoth, statusUnrelated, scientificBoth, scientificUnknown, countAfterRemove: document.querySelectorAll("#propositionsList > li").length };
    })()`);
    assert.equal(contraRes.statusBoth, "both", "Contradictory premise must surface 'both'");
    assert.equal(contraRes.statusUnrelated, "unknown", "Paraconsistent guard must prevent explosion");
    assert.match(contraRes.scientificBoth, /hem kendisini hem de olumsuzunu/);
    assert.match(contraRes.scientificUnknown, /yanlış olduğu anlamına gelmez/);
    assert.doesNotMatch(contraRes.scientificUnknown, /türetilmiştir/);
    assert.equal(contraRes.countAfterRemove, 2);

    // P5F-UX-08: Revision flips literal 'yagmur' to negated -> invalidates Modus Ponens proof
    const revRes = await evalJs(`(() => {
      document.getElementById("queryAtom").value = "islak";
      document.getElementById("formQuery").requestSubmit();
      const beforeStatus = document.getElementById("queryStatusBadge").dataset.status;
      const flipBtn = document.querySelector('#propositionsList button[data-action="revise-flip"]');
      flipBtn.click();
      const afterStatus = document.getElementById("queryStatusBadge").dataset.status;
      const proofCountAfter = document.querySelectorAll("#proofsList > li").length;
      return { beforeStatus, afterStatus, proofCountAfter };
    })()`);
    assert.equal(revRes.beforeStatus, "entailed");
    assert.equal(revRes.afterStatus, "unknown", "Revising premise must invalidate Modus Ponens conclusion");
    assert.equal(revRes.proofCountAfter, 0, "Stale proof must disappear from Proof Inspector");

    // P5F-UX-09: Experimental Socratic Strategy renders clearly labeled suggestion
    const stratRes = await evalJs(`(() => {
      document.getElementById("btnSuggestQuestion").click();
      return document.getElementById("strategyResultBox").textContent;
    })()`);
    assert.match(stratRes, /\[Experimental · /);

    // P5F-UX-10, P5F-UX-11, P5F-UX-12: Snapshot export -> reset confirm -> snapshot import -> corrupt snapshot atomic rollback
    const snapRes = await evalJs(`(() => {
      document.getElementById("btnExportSnapshot").click();
      const exported = document.getElementById("snapshotJsonArea").value;
      const exportedLen = exported.length;

      document.getElementById("btnResetSession").click();
      const confirmBarVisible = !document.getElementById("resetConfirmBar").classList.contains("hidden");
      document.getElementById("btnConfirmReset").click();
      const countAfterReset = document.querySelectorAll("#propositionsList > li").length;

      document.getElementById("snapshotJsonArea").value = exported;
      document.getElementById("btnImportSnapshot").click();
      const countAfterImport = document.querySelectorAll("#propositionsList > li").length;

      // Attempt corrupt snapshot import -> must preserve 2 propositions atomically
      document.getElementById("snapshotJsonArea").value = '{"schemaVersion":999,"propositions":"broken"}';
      document.getElementById("btnImportSnapshot").click();
      const statusText = document.getElementById("statusBanner").textContent;
      const countAfterCorrupt = document.querySelectorAll("#propositionsList > li").length;

      return { exportedLen, confirmBarVisible, countAfterReset, countAfterImport, countAfterCorrupt, statusText };
    })()`);
    assert.ok(snapRes.exportedLen > 50, "Snapshot export must output valid JSON");
    assert.equal(snapRes.confirmBarVisible, true, "Reset must require explicit confirmation");
    assert.equal(snapRes.countAfterReset, 0, "Confirmed reset must clear session");
    assert.equal(snapRes.countAfterImport, 2, "Snapshot import must restore propositions");
    assert.equal(snapRes.countAfterCorrupt, 2, "Corrupt snapshot must perform atomic rollback");
    assert.match(snapRes.statusText, /atomik rollback/i);

    // P5F-UX-13 & P5F-UX-14: Mobile viewport (390x844) layout check + keyboard focusability
    await cdp.call("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true
    });
    const mobileCheck = await evalJs(`(() => {
      const overflowX = document.documentElement.scrollWidth - window.innerWidth;
      document.getElementById("inputAtom").focus();
      const focusedId = document.activeElement?.id || "";
      return { overflowX, focusedId };
    })()`);
    assert.ok(mobileCheck.overflowX <= 2, `Mobile viewport must not overflow horizontally (got ${mobileCheck.overflowX}px)`);
    assert.equal(mobileCheck.focusedId, "inputAtom", "Primary inputs must be keyboard-focusable");

    // P5F-UX-15, P5F-UX-16, P5F-UX-18: Zero console errors, zero page errors, zero external network requests
    assert.deepEqual(cdp.events.consoleErrors, [], "Zero console errors permitted in Chromium E2E");
    assert.deepEqual(cdp.events.pageErrors, [], "Zero uncaught page errors permitted in Chromium E2E");

    const externalUrls = cdp.events.networkUrls.filter(
      (u) => !u.startsWith(pilotServer.url) && !u.startsWith("data:") && !u.startsWith("about:")
    );
    assert.deepEqual(externalUrls, [], `Zero external network requests permitted, saw: ${externalUrls.join(", ")}`);
  } finally {
    if (cdp) cdp.close();
    if (chromeProc && chromeProc.exitCode === null && chromeProc.signalCode === null) {
      chromeProc.kill("SIGKILL");
    }
    if (chromeClose) await chromeClose;
    if (pilotServer) await pilotServer.close();
    if (userDataDir) {
      fs.rmSync(userDataDir, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 100
      });
    }
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});
