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
import { analyzePilotEvaluationDataset } from "../evaluation/protocols/pilot-analytics.mjs";
import { computeHumanPilotVerdict } from "../evaluation/protocols/pilot-verdict.mjs";
import { generatePilotEvaluationReport } from "../evaluation/protocols/pilot-report-generator.mjs";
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

const registry = loadProtocolRegistry();
const PROTOCOL = registry.get("sade-track-a-human-usability", "1.1.0");
const EXPECTED_PROTOCOL_SHA = "8650ee80c68503a5a1833c2918e6a32fcc1e87ea9815f66249181e28cd320711";
const EXPECTED_SDK_SHA = "69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc";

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
  appJs = appJs.replace(/from\s+["']@sade-local-rc\/core["']/g, `from "${sdkDataUri}"`);
  const rmBootstrap = researchMode ? "<script>window.__SADE_FORCE_RESEARCH_MODE__ = true;</script>\n" : "";
  const inlined = `${rmBootstrap}<script type="module">\n${appJs}\n</script>`;
  return html.replace('<script type="module" src="./app.js"></script>', () => inlined);
}

async function launchBrowserPage({ url, fallbackHtml }) {
  const chromeBin = findChromium();
  assert.ok(chromeBin, "Chromium binary must be available for real browser verification");
  const debugPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-p5g252-chrome-"));
  const proc = spawn(
    chromeBin,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank"
    ],
    { stdio: "ignore" }
  );
  const chromeClose = new Promise((resolve) => proc.once("close", resolve));

  let wsUrl = null;
  for (let i = 0; i < 60; i += 1) {
    try {
      const list = await httpGetJson(`http://127.0.0.1:${debugPort}/json/list`);
      const target = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (target) {
        wsUrl = target.webSocketDebuggerUrl;
        break;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  assert.ok(wsUrl, "Chromium CDP websocket must become reachable");

  const cdp = await connectCdp(wsUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  const evalJs = async (expression) => {
    const res = await cdp.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(`Browser exception: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : undefined;
  };

  let usedFallback = false;
  if (url) {
    const nav = await cdp.send("Page.navigate", { url });
    if (nav && nav.errorText && /ERR_BLOCKED_BY_ADMINISTRATOR/i.test(nav.errorText)) {
      usedFallback = true;
    } else {
      await new Promise((r) => setTimeout(r, 450));
      const bodyLen = await evalJs("document.body ? document.body.innerText.length : 0");
      if (!bodyLen) usedFallback = true;
    }
  } else {
    usedFallback = true;
  }

  if (usedFallback) {
    assert.ok(fallbackHtml, "fallbackHtml must be provided when HTTP is blocked");
    const tree = await cdp.send("Page.getFrameTree");
    await cdp.send("Page.setDocumentContent", {
      frameId: tree.frameTree.frame.id,
      html: fallbackHtml
    });
    await new Promise((r) => setTimeout(r, 400));
  }

  const close = async () => {
    try {
      await Promise.race([
        cdp.send("Browser.close"),
        new Promise((r) => setTimeout(r, 500))
      ]);
    } catch {
      // CDP may already be closing
    }
    cdp.close();
    await Promise.race([chromeClose, new Promise((r) => setTimeout(r, 1500))]);
    if (proc.exitCode === null && proc.signalCode === null) {
      proc.kill("SIGKILL");
    }
    await chromeClose;
    fs.rmSync(userDataDir, {
      recursive: true,
      force: true,
      maxRetries: 20,
      retryDelay: 150
    });
  };

  return { cdp, evalJs, close, usedFallback };
}

function makeHumanParticipantBundle({
  participantCount = 1,
  failComprehension = false,
  withPrivacyIncident = false
} = {}) {
  const store = new ResearchConsoleStore(PROTOCOL);
  for (let i = 1; i <= participantCount; i += 1) {
    const pCode = `P0${i}-UX25`;
    const alloc = store.allocateSession(pCode);
    const m = new ExperimentSessionMachine({
      protocol: PROTOCOL,
      participantCode: pCode,
      sessionId: alloc.sessionId,
      sequenceNumber: alloc.sequenceNumber,
      isPrimarySession: alloc.isPrimarySession,
      evidenceProvenance: "human_participant"
    });
    m.grantConsent({ freeTextFeedbackConsent: false });

    if (withPrivacyIncident && i === 1) {
      m.startTask(PROTOCOL.tasks[0].taskId);
      m.triggerSafetyStop({
        eventType: "privacy_incident",
        summary: "Test privacy incident trigger",
        taskId: PROTOCOL.tasks[0].taskId
      });
      store.commitSession(m);
      continue;
    }

    for (const t of PROTOCOL.tasks) {
      m.startTask(t.taskId, 1000);
      m.finishTaskForReview(13000);
      const isComp = Boolean(t.comprehensionTask);
      const score = isComp ? (failComprehension && i === 1 ? 0 : 2) : null;
      m.recordTaskOutcome({
        taskId: t.taskId,
        taskStatus: "completed",
        assistanceLevel: "L0_none",
        errorCategory: "none",
        comprehensionScore: score,
        selfReportClarity: 5,
        selfReportTrustCalibration: 5,
        selfReportCognitiveLoad: 2,
        qualitativeFeedback: null,
        observerNotes: null
      });
    }
    m.completeSession();
    store.commitSession(m);
  }
  return store.exportBundle();
}

test("Phase 5G.2.5.2 — Workbench: Proof ruleName metadata, destructive removal confirmation, query/proof separation, and 12-term glossary", async () => {
  const staged = await stageSadeResearchConsole();
  const serverInfo = await startSadeResearchServer({ staged, port: 0 });
  try {
  // 1. Standalone Workbench Chromium test
  const wbBrowser = await launchBrowserPage({
    url: `${serverInfo.url}/workbench/index.html`,
    fallbackHtml: buildSelfContainedWorkbenchHtml(staged.publicDir, { researchMode: false })
  });

  try {
    await wbBrowser.evalJs(`new Promise((resolve, reject) => {
      const deadline = Date.now() + 8000;
      const tick = () => {
        if (document.getElementById("sdkVersionBadge") && document.getElementById("sdkVersionBadge").textContent.includes("0.1.0-rc.1")) {
          resolve(true);
        } else if (Date.now() > deadline) {
          reject(new Error("Workbench did not initialize"));
        } else {
          setTimeout(tick, 50);
        }
      };
      tick();
    })`);

    // Add two independent reasoning branches:
    // Branch 1: yagmur_yagiyor + (yagmur_yagiyor -> zemin_islanir) => zemin_islanir
    // Branch 2: lamba_yaniyor + (lamba_yaniyor -> oda_aydinlanir) => oda_aydinlanir
    const proofAndContextRes = await wbBrowser.evalJs(`(() => {
      const addLiteral = (atom, text) => {
        document.getElementById("inputKind").value = "literal";
        document.getElementById("inputKind").dispatchEvent(new Event("change"));
        document.getElementById("inputAtom").value = atom;
        document.getElementById("inputNegated").value = "false";
        document.getElementById("inputStatement").value = text;
        document.getElementById("formStructured").requestSubmit();
        document.getElementById("btnConfirmDraft").click();
      };
      const addRule = (ant, cons, text) => {
        document.getElementById("inputKind").value = "rule";
        document.getElementById("inputKind").dispatchEvent(new Event("change"));
        document.getElementById("inputAtom").value = ant;
        document.getElementById("inputConsequent").value = cons;
        document.getElementById("inputStatement").value = text;
        document.getElementById("formStructured").requestSubmit();
        document.getElementById("btnConfirmDraft").click();
      };

      addLiteral("yagmur_yagiyor", "Yağmur yağıyor.");
      addRule("yagmur_yagiyor", "zemin_islanir", "Yağmur yağıyorsa zemin ıslanır.");
      addLiteral("lamba_yaniyor", "Lamba yanıyor.");
      addRule("lamba_yaniyor", "oda_aydinlanir", "Lamba yanıyorsa oda aydınlanır.");

      const proofItems = Array.from(document.querySelectorAll("#proofsList > li")).map((li) => li.textContent);
      const propCountBefore = document.querySelectorAll("#propositionsList > li").length;

      // Test Fix B: Cancel removal leaves state unchanged
      const removeBtns = Array.from(document.querySelectorAll('#propositionsList button[data-action="remove"]'));
      removeBtns[2].click(); // lamba_yaniyor
      const confirmBarVisible = !document.getElementById("removeConfirmBar").classList.contains("hidden");
      const confirmBarText = document.getElementById("removeConfirmText").textContent;
      document.getElementById("btnCancelRemove").click();
      const confirmBarHiddenAfterCancel = document.getElementById("removeConfirmBar").classList.contains("hidden");
      const propCountAfterCancel = document.querySelectorAll("#propositionsList > li").length;
      const proofCountAfterCancel = document.querySelectorAll("#proofsList > li").length;

      // Test Fix B: Confirm removal retracts oda_aydinlanir while keeping zemin_islanir intact
      document.querySelectorAll('#propositionsList button[data-action="remove"]')[2].click();
      document.getElementById("btnConfirmRemove").click();
      const propCountAfterConfirm = document.querySelectorAll("#propositionsList > li").length;
      const remainingProofTexts = Array.from(document.querySelectorAll("#proofsList > li")).map((li) => li.textContent);

      // Test Fix D: Active query (oda_aydinlanir -> unknown) vs existing verified proof (zemin_islanir)
      document.getElementById("queryAtom").value = "oda_aydinlanir";
      document.getElementById("formQuery").requestSubmit();
      const queryStatus = document.getElementById("queryStatusBadge").dataset.status;
      const contextLabel = document.getElementById("scientificIntegrityContextLabel").textContent;
      const integrityText = document.getElementById("scientificIntegrityText").textContent;
      const queryExplText = document.getElementById("queryExplanationText").textContent;

      // Test Fix E: 12 glossary terms present
      const glossaryText = document.getElementById("glossaryDetails").textContent;

      return {
        proofItems,
        propCountBefore,
        confirmBarVisible,
        confirmBarText,
        confirmBarHiddenAfterCancel,
        propCountAfterCancel,
        proofCountAfterCancel,
        propCountAfterConfirm,
        remainingProofTexts,
        queryStatus,
        contextLabel,
        integrityText,
        queryExplText,
        glossaryText
      };
    })()`);

    // Fix A assertions: real ruleName rendered cleanly with Turkish label, zero undefined/null leakage
    assert.equal(proofAndContextRes.proofItems.length, 2, "Two independent Modus Ponens proofs must be derived");
    for (const txt of proofAndContextRes.proofItems) {
      assert.match(txt, /Modus Ponens \(Koşuldan Sonuca\)/, "Proof header must show Turkish ruleName label");
      assert.match(txt, /Replay: Doğrulandı/, "Proof replay verification badge must be preserved");
      assert.doesNotMatch(txt, /\bundefined\b|\bnull\b/i, "Proof card must never leak undefined or null");
    }

    // Fix B assertions: cancel preserves state, confirm removes & recalculates selectively
    assert.equal(proofAndContextRes.confirmBarVisible, true, "Remove confirmation bar must open on Kaldır click");
    assert.match(proofAndContextRes.confirmBarText, /lamba_yaniyor|Lamba yanıyor/, "Confirmation text must name target proposition");
    assert.match(proofAndContextRes.confirmBarText, /yeniden hesaplanır.*bağımsız kanıtlar korunur/i, "Confirmation text must explain recalculation");
    assert.equal(proofAndContextRes.confirmBarHiddenAfterCancel, true, "Cancel must hide confirmation bar");
    assert.equal(proofAndContextRes.propCountAfterCancel, proofAndContextRes.propCountBefore, "Cancel must not remove proposition");
    assert.equal(proofAndContextRes.proofCountAfterCancel, 2, "Cancel must not alter proofs");
    assert.equal(proofAndContextRes.propCountAfterConfirm, 3, "Confirm must remove only targeted proposition");
    assert.equal(proofAndContextRes.remainingProofTexts.length, 1, "Dependent proof for oda_aydinlanir must be retracted");
    assert.match(proofAndContextRes.remainingProofTexts[0], /zemin_islanir/, "Independent proof for zemin_islanir must remain preserved");
    assert.match(proofAndContextRes.remainingProofTexts[0], /Kanıta özgü doğrulama/, "Proof card must have its own proof-specific note");

    // Fix D assertions: active query context clearly separated from listed proof
    assert.equal(proofAndContextRes.queryStatus, "unknown");
    assert.match(proofAndContextRes.contextLabel, /Aktif Sorgu.*Bilimsel Açıklaması/, "Context label must identify active query");
    assert.match(proofAndContextRes.contextLabel, /oda_aydinlanir/, "Context label must name queried atom");
    assert.match(proofAndContextRes.contextLabel, /unknown/, "Context label must name active query status");
    assert.match(proofAndContextRes.integrityText, /ne türetiyor ne de çürütüyor/i, "Scientific integrity box must reflect unknown query status");
    assert.equal(proofAndContextRes.integrityText, proofAndContextRes.queryExplText);

    // Fix E assertions: all 12 plain-language terms present
    for (const term of [
      "Önerme:",
      "Atom:",
      "Öncül:",
      "Koşullu kural",
      "Kanıt (Proof):",
      "Revizyon:",
      "entailed:",
      "contradicted:",
      "both:",
      "unknown:",
      "unformalized:",
      "Snapshot / Restore:"
    ]) {
      assert.ok(proofAndContextRes.glossaryText.includes(term), `Glossary must explain ${term}`);
    }

    // Real production formatProofRuleLabel() verification (no copied test helper)
    const wbAppSource = fs.readFileSync(path.join(REPO_ROOT, "pilots/sade-argument-workbench/app.js"), "utf8");
    assert.ok(wbAppSource.includes("proof.ruleName"), "Workbench must read proof.ruleName");
    assert.ok(!wbAppSource.includes("proof.rule ||"), "Workbench must not rely on legacy proof.rule");
    const fallbackCheck = await wbBrowser.evalJs(`(() => {
      const fmt = window.__SADE_WORKBENCH_HELPERS__.formatProofRuleLabel;
      return {
        knownMp: fmt({ ruleName: "modus_ponens" }),
        knownMt: fmt({ ruleName: "modus_tollens" }),
        unknownRule: fmt({ ruleName: "custom_experimental_rule" }),
        missing: fmt({}),
        nullRule: fmt({ ruleName: null }),
        emptyRule: fmt({ ruleName: "" }),
        whitespaceRule: fmt({ ruleName: "   " }),
        literalUndefined: fmt({ ruleName: "undefined" }),
        literalNull: fmt({ ruleName: "null" }),
        literalUndefinedUpper: fmt({ ruleName: "UNDEFINED" }),
        literalNullUpper: fmt({ ruleName: "NULL" })
      };
    })()`);
    assert.equal(fallbackCheck.knownMp, "Modus Ponens (Koşuldan Sonuca) (modus_ponens)");
    assert.equal(fallbackCheck.knownMt, "Modus Tollens (Sonucun Olumsuzundan Öncüle) (modus_tollens)");
    assert.equal(fallbackCheck.unknownRule, "custom_experimental_rule");
    assert.equal(fallbackCheck.missing, "Kural bilgisi belirtilmedi");
    assert.equal(fallbackCheck.nullRule, "Kural bilgisi belirtilmedi");
    assert.equal(fallbackCheck.emptyRule, "Kural bilgisi belirtilmedi");
    assert.equal(fallbackCheck.whitespaceRule, "Kural bilgisi belirtilmedi");
    assert.equal(fallbackCheck.literalUndefined, "Kural bilgisi belirtilmedi");
    assert.equal(fallbackCheck.literalNull, "Kural bilgisi belirtilmedi");
    assert.equal(fallbackCheck.literalUndefinedUpper, "Kural bilgisi belirtilmedi");
    assert.equal(fallbackCheck.literalNullUpper, "Kural bilgisi belirtilmedi");

    // Section 6: Destructive confirmation integrity on revision, snapshot restore, and session reset
    const integrityRes = await wbBrowser.evalJs(`(() => {
      // 1) Open pending removal on p1 (yagmur_yagiyor), then revise p1 via flip -> pending removal must clear
      const firstLi = document.querySelector("#propositionsList > li");
      firstLi.querySelector('button[data-action="remove"]').click();
      const shownBeforeFlip = !document.getElementById("removeConfirmBar").classList.contains("hidden");
      firstLi.querySelector('button[data-action="revise-flip"]').click();
      const hiddenAfterFlip = document.getElementById("removeConfirmBar").classList.contains("hidden");
      const countBeforeStaleClick = document.querySelectorAll("#propositionsList > li").length;
      document.getElementById("btnConfirmRemove").click();
      const countAfterStaleClick = document.querySelectorAll("#propositionsList > li").length;

      // 2) Open pending removal on p1, then open reviewed revision and confirm -> pending removal must clear
      const li2 = document.querySelector("#propositionsList > li");
      li2.querySelector('button[data-action="remove"]').click();
      const shownBeforeRevReview = !document.getElementById("removeConfirmBar").classList.contains("hidden");
      li2.querySelector('button[data-action="revise-review"]').click();
      const hiddenOnRevReviewOpen = document.getElementById("removeConfirmBar").classList.contains("hidden");
      document.getElementById("btnConfirmRevision").click();
      const hiddenAfterRevConfirm = document.getElementById("removeConfirmBar").classList.contains("hidden");

      // 3) Snapshot restore clears pending removal
      document.getElementById("btnExportSnapshot").click();
      const snapText = document.getElementById("snapshotJsonArea").value;
      document.querySelector('#propositionsList > li button[data-action="remove"]').click();
      const shownBeforeRestore = !document.getElementById("removeConfirmBar").classList.contains("hidden");
      document.getElementById("snapshotJsonArea").value = snapText;
      document.getElementById("btnImportSnapshot").click();
      const hiddenAfterRestore = document.getElementById("removeConfirmBar").classList.contains("hidden");

      // 4) Session reset clears pending removal
      document.querySelector('#propositionsList > li button[data-action="remove"]').click();
      const shownBeforeReset = !document.getElementById("removeConfirmBar").classList.contains("hidden");
      document.getElementById("btnResetSession").click();
      document.getElementById("btnConfirmReset").click();
      const hiddenAfterReset = document.getElementById("removeConfirmBar").classList.contains("hidden");

      return {
        shownBeforeFlip,
        hiddenAfterFlip,
        countBeforeStaleClick,
        countAfterStaleClick,
        shownBeforeRevReview,
        hiddenOnRevReviewOpen,
        hiddenAfterRevConfirm,
        shownBeforeRestore,
        hiddenAfterRestore,
        shownBeforeReset,
        hiddenAfterReset
      };
    })()`);
    assert.equal(integrityRes.shownBeforeFlip, true);
    assert.equal(integrityRes.hiddenAfterFlip, true, "Quick revision must clear pending removal");
    assert.equal(integrityRes.countAfterStaleClick, integrityRes.countBeforeStaleClick, "Stale removal click must not remove revised proposition");
    assert.equal(integrityRes.shownBeforeRevReview, true);
    assert.equal(integrityRes.hiddenOnRevReviewOpen, true, "Opening revision review must clear pending removal");
    assert.equal(integrityRes.hiddenAfterRevConfirm, true);
    assert.equal(integrityRes.shownBeforeRestore, true);
    assert.equal(integrityRes.hiddenAfterRestore, true, "Snapshot restore must clear pending removal");
    assert.equal(integrityRes.shownBeforeReset, true);
    assert.equal(integrityRes.hiddenAfterReset, true, "Session reset must clear pending removal");
  } finally {
    await wbBrowser.close();
  }

  // 2. Research Mode (?researchMode=1) confirmation flow & isolation check
  const rmBrowser = await launchBrowserPage({
    url: `${serverInfo.url}/workbench/index.html?researchMode=1&protocol=1.1.0`,
    fallbackHtml: buildSelfContainedWorkbenchHtml(staged.publicDir, { researchMode: true })
  });
  try {
    await rmBrowser.evalJs(`new Promise((resolve, reject) => {
      const deadline = Date.now() + 8000;
      const tick = () => {
        if (document.body.dataset.researchMode === "1") resolve(true);
        else if (Date.now() > deadline) reject(new Error("Research mode workbench did not initialize"));
        else setTimeout(tick, 50);
      };
      tick();
    })`);

    const rmRes = await rmBrowser.evalJs(`(() => {
      const onboardingHidden = document.querySelector(".onboarding-bar").classList.contains("hidden");
      const socraticHidden = document.getElementById("strategyHeading").closest("section").classList.contains("hidden");
      document.getElementById("inputAtom").value = "test_atom";
      document.getElementById("inputStatement").value = "Test önermesi.";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();
      document.querySelector('#propositionsList button[data-action="remove"]').click();
      const confirmShown = !document.getElementById("removeConfirmBar").classList.contains("hidden");
      document.getElementById("btnCancelRemove").click();
      const countAfterCancel = document.querySelectorAll("#propositionsList > li").length;
      // Open pending removal then trigger research session reset -> confirmation bar must clear
      document.querySelector('#propositionsList button[data-action="remove"]').click();
      const shownBeforeResearchReset = !document.getElementById("removeConfirmBar").classList.contains("hidden");
      window.__SADE_WORKBENCH_RESEARCH__.resetWorkbenchCleanly();
      const hiddenAfterResearchReset = document.getElementById("removeConfirmBar").classList.contains("hidden");
      const countAfterResearchReset = document.querySelectorAll("#propositionsList > li").length;

      // Re-add and verify explicit confirm removal works in researchMode=1
      document.getElementById("inputAtom").value = "test_atom_2";
      document.getElementById("inputStatement").value = "İkinci test önermesi.";
      document.getElementById("formStructured").requestSubmit();
      document.getElementById("btnConfirmDraft").click();
      document.querySelector('#propositionsList button[data-action="remove"]').click();
      document.getElementById("btnConfirmRemove").click();
      const countAfterConfirm = document.querySelectorAll("#propositionsList > li").length;
      return {
        onboardingHidden,
        socraticHidden,
        confirmShown,
        countAfterCancel,
        shownBeforeResearchReset,
        hiddenAfterResearchReset,
        countAfterResearchReset,
        countAfterConfirm
      };
    })()`);

    assert.equal(rmRes.onboardingHidden, true, "Research mode must keep onboarding hidden");
    assert.equal(rmRes.socraticHidden, true, "Research mode must keep Socratic card hidden");
    assert.equal(rmRes.confirmShown, true, "Removal confirmation must work in researchMode=1");
    assert.equal(rmRes.countAfterCancel, 1);
    assert.equal(rmRes.shownBeforeResearchReset, true);
    assert.equal(rmRes.hiddenAfterResearchReset, true, "Research session reset must clear pending removal");
    assert.equal(rmRes.countAfterResearchReset, 0);
    assert.equal(rmRes.countAfterConfirm, 0);
  } finally {
    await rmBrowser.close();
  }
  } finally {
    await serverInfo.close();
    fs.rmSync(staged.workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("Phase 5G.2.5.2 — Research Console: Responsive Turkish status labels (narrow/wide viewports) & neutral vs FAIL/PASS dashboard gates", async () => {
  const staged = await stageSadeResearchConsole();
  const serverInfo = await startSadeResearchServer({ staged, port: 0 });
  const browser = await launchBrowserPage({
    url: serverInfo.url,
    fallbackHtml: buildSelfContainedConsoleHtml(staged.publicDir)
  });

  try {
    await browser.evalJs(`new Promise((resolve, reject) => {
      const deadline = Date.now() + 8000;
      const tick = () => {
        if (document.getElementById("badge-protocol") && document.getElementById("badge-protocol").textContent.includes("1.1.0")) {
          resolve(true);
        } else if (Date.now() > deadline) {
          reject(new Error("Research Console did not initialize"));
        } else {
          setTimeout(tick, 50);
        }
      };
      tick();
    })`);

    // Step 1: Give consent, start T1, click Ready for Observer Review -> AWAITING_OBSERVER_REVIEW
    await browser.evalJs(`(() => {
      document.getElementById("consent-explicit").checked = true;
      document.getElementById("consent-explicit").dispatchEvent(new Event("change"));
      document.getElementById("btn-grant-consent").click();
      document.getElementById("btn-participant-start-task").click();
      document.getElementById("btn-participant-ready-review").click();
    })()`);

    const labelCheck = await browser.evalJs(`(() => {
      const activeBadge = document.getElementById("active-task-state-badge");
      const firstStepStatus = document.querySelector("#participant-task-steps li .task-step-status");
      const sessionBadge = document.getElementById("badge-session-state");
      return {
        activeText: activeBadge.textContent.trim(),
        activeMachineState: activeBadge.dataset.taskState,
        stepText: firstStepStatus.textContent.trim(),
        stepMachineState: firstStepStatus.dataset.taskState,
        sessionText: sessionBadge.textContent.trim(),
        sessionMachineState: sessionBadge.dataset.sessionState
      };
    })()`);

    assert.equal(labelCheck.activeText, "Değerlendirme bekleniyor", "Long state must display clean Turkish label");
    assert.equal(labelCheck.activeMachineState, TASK_STATES.AWAITING_OBSERVER_REVIEW, "Machine enum must remain intact in data attribute");
    assert.equal(labelCheck.stepText, "Değerlendirme bekleniyor");
    assert.equal(labelCheck.stepMachineState, TASK_STATES.AWAITING_OBSERVER_REVIEW);
    assert.equal(labelCheck.sessionMachineState, SESSION_STATES.IN_PROGRESS);
    assert.equal(labelCheck.sessionText, "Devam ediyor");

    // Step 2: Check responsive overflow on narrow (375px, 768px) and wide (1440px) viewports
    for (const vp of [
      { width: 375, height: 812 },
      { width: 768, height: 900 },
      { width: 1440, height: 900 }
    ]) {
      await browser.cdp.send("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.width <= 420
      });
      await new Promise((r) => setTimeout(r, 120));
      const layout = await browser.evalJs(`(() => {
        const panel = document.querySelector(".task-sidebar");
        const panelRect = panel.getBoundingClientRect();
        const stepItem = document.querySelector("#participant-task-steps li");
        const stepRect = stepItem.getBoundingClientRect();
        const stepStatus = stepItem.querySelector(".task-step-status");
        const statusRect = stepStatus.getBoundingClientRect();
        const activeBadge = document.getElementById("active-task-state-badge");
        const activeRect = activeBadge.getBoundingClientRect();
        return {
          panelOverflow: panel.scrollWidth > panel.clientWidth + 1,
          stepOverflow: stepItem.scrollWidth > stepItem.clientWidth + 1,
          statusWithinStep: statusRect.right <= stepRect.right + 1.5,
          activeBadgeWithinPanel: activeRect.right <= panelRect.right + 1.5
        };
      })()`);
      assert.equal(layout.panelOverflow, false, `Task panel must not overflow at ${vp.width}px`);
      assert.equal(layout.stepOverflow, false, `Task step item must not overflow at ${vp.width}px`);
      assert.equal(layout.statusWithinStep, true, `Status pill must stay inside task step at ${vp.width}px`);
      assert.equal(layout.activeBadgeWithinPanel, true, `Active state badge must stay inside panel at ${vp.width}px`);
    }

    // Step 3: Unlock Observer Mode and inspect Dashboard N=0 (NOT_CONDUCTED)
    await browser.evalJs(`(() => {
      document.getElementById("btn-mode-observer").click();
      document.getElementById("btn-confirm-observer-gate").click();
      document.querySelector('[data-subtab="obs-tab-dashboard"]').click();
      document.getElementById("btn-refresh-dashboard").click();
    })()`);

    const n0State = await browser.evalJs(`(() => {
      const pills = Array.from(document.querySelectorAll("#dashboard-gates .gate-pill")).map((p) => ({
        key: p.dataset.gateKey,
        raw: p.dataset.gateRaw,
        status: p.dataset.gateStatus,
        className: p.className,
        text: p.textContent
      }));
      const rawJson = JSON.parse(document.getElementById("dashboard-json-summary").textContent);
      return { pills, rawJson };
    })()`);

    assert.equal(n0State.rawJson.humanVerdict, "NOT_CONDUCTED");
    assert.equal(n0State.rawJson.analysis.human.acceptanceGates.sufficientSampleForExploratoryPilot, false);
    assert.equal(n0State.rawJson.analysis.human.acceptanceGates.sufficientEvaluableSampleAllPrimaryEndpoints, false);
    const n0SamplePills = n0State.pills.filter((p) =>
      p.key === "sufficientSampleForExploratoryPilot" || p.key === "sufficientEvaluableSampleAllPrimaryEndpoints"
    );
    assert.equal(n0SamplePills.length, 2, "Both sample sufficiency gates must be rendered");
    for (const pill of n0SamplePills) {
      assert.equal(pill.status, "neutral", `N=0 ${pill.key} must use neutral status`);
      assert.ok(pill.className.includes("gate-neutral"), `N=0 ${pill.key} must use neutral CSS class`);
      assert.ok(!pill.className.includes("gate-fail"), `N=0 ${pill.key} must NOT be red gate-fail`);
      assert.match(pill.text, /Henüz veri yok \/ Örneklem bekleniyor/, "N=0 sample pill must use neutral Turkish text");
      assert.doesNotMatch(pill.text, /BAŞARISIZ/, "N=0 sample pill must NOT say BAŞARISIZ");
      assert.equal(pill.raw, "false", "Raw boolean false must be preserved");
    }

    // Helper to replace store via UI import (replaceBundle) and inspect dashboard gates + CLI parity
    const loadBundleAndInspect = async (bundleObj) => {
      const bundleJson = JSON.stringify(bundleObj);
      return browser.evalJs(`(async () => {
        document.querySelector('[data-subtab="obs-tab-data"]').click();
        document.getElementById("bundle-json-box").value = ${JSON.stringify(bundleJson)};
        const chk = document.getElementById("confirm-replace-bundle");
        chk.checked = true;
        chk.dispatchEvent(new Event("change"));
        document.getElementById("btn-replace-bundle").click();
        await new Promise((r) => setTimeout(r, 150));
        document.querySelector('[data-subtab="obs-tab-dashboard"]').click();
        document.getElementById("btn-refresh-dashboard").click();
        const pills = Array.from(document.querySelectorAll("#dashboard-gates .gate-pill")).map((p) => ({
          key: p.dataset.gateKey,
          raw: p.dataset.gateRaw,
          status: p.dataset.gateStatus,
          className: p.className,
          text: p.textContent
        }));
        const rawJson = JSON.parse(document.getElementById("dashboard-json-summary").textContent);
        const bannerText = document.getElementById("dashboard-verdict-banner").textContent;
        const alertText = document.getElementById("global-alert").textContent;
        return { pills, rawJson, bannerText, alertText };
      })()`);
    };

    // Step 4: IN_PROGRESS_INSUFFICIENT_SAMPLE (N=1) -> neutral sample pills, raw booleans still false
    const bundleN1 = makeHumanParticipantBundle({ participantCount: 1 });
    const n1Res = await loadBundleAndInspect(bundleN1);
    assert.equal(n1Res.rawJson.humanVerdict, "IN_PROGRESS_INSUFFICIENT_SAMPLE");
    assert.equal(n1Res.rawJson.analysis.human.acceptanceGates.sufficientSampleForExploratoryPilot, false);
    for (const key of ["sufficientSampleForExploratoryPilot", "sufficientEvaluableSampleAllPrimaryEndpoints"]) {
      const pill = n1Res.pills.find((p) => p.key === key);
      assert.equal(pill.status, "neutral");
      assert.ok(!pill.className.includes("gate-fail"));
      assert.match(pill.text, /Örneklem henüz tamamlanmadı/);
    }

    // Step 5: Real FAIL (privacy_incident) -> red BAŞARISIZ MUST NOT be hidden!
    const bundleFail = makeHumanParticipantBundle({ participantCount: 1, withPrivacyIncident: true });
    const failRes = await loadBundleAndInspect(bundleFail);
    assert.equal(failRes.rawJson.humanVerdict, "PILOT_GATES_FAILED");
    const privPill = failRes.pills.find((p) => p.key === "zeroPrivacyIncidentsGate");
    const overallFailPill = failRes.pills.find((p) => p.key === "overallPilotGate");
    assert.equal(privPill.status, "fail", "Real privacy failure must remain red FAIL");
    assert.ok(privPill.className.includes("gate-fail"));
    assert.match(privPill.text, /BAŞARISIZ/);
    assert.equal(overallFailPill.status, "fail");
    assert.ok(overallFailPill.className.includes("gate-fail"));

    // Step 6: PASS (EXPLORATORY_PILOT_PASSED, N=3) -> green GEÇTİ and CLI report parity
    const bundlePass = makeHumanParticipantBundle({ participantCount: 3 });
    const passRes = await loadBundleAndInspect(bundlePass);
    assert.equal(passRes.rawJson.humanVerdict, "EXPLORATORY_PILOT_PASSED");
    for (const key of [
      "sufficientSampleForExploratoryPilot",
      "sufficientEvaluableSampleAllPrimaryEndpoints",
      "criticalTaskCompletionGate80Pct",
      "conditionalEntailmentGate100Pct",
      "overallPilotGate"
    ]) {
      const pill = passRes.pills.find((p) => p.key === key);
      assert.equal(pill.status, "pass", `PASS state ${key} must render green pass`);
      assert.ok(pill.className.includes("gate-pass"));
      assert.match(pill.text, /GEÇTİ/);
    }

    // Verify Browser vs CLI report parity
    const cliAnalysis = analyzePilotEvaluationDataset(bundlePass.records, PROTOCOL, {
      safetyEvents: bundlePass.safetyEvents,
      sessions: bundlePass.sessions,
      primarySessionByParticipant: bundlePass.primarySessionByParticipant
    });
    const cliVerdict = computeHumanPilotVerdict(cliAnalysis);
    const cliReport = generatePilotEvaluationReport({
      protocolId: PROTOCOL.protocolId,
      protocolVersion: PROTOCOL.version,
      records: bundlePass.records,
      safetyEvents: bundlePass.safetyEvents,
      sessions: bundlePass.sessions,
      primarySessionByParticipant: bundlePass.primarySessionByParticipant
    });
    const cliMd = typeof cliReport === "string" ? cliReport : (cliReport.markdown || JSON.stringify(cliReport));
    assert.equal(cliVerdict.verdict, passRes.rawJson.humanVerdict);
    assert.deepEqual(cliAnalysis.human.acceptanceGates, passRes.rawJson.analysis.human.acceptanceGates);
    assert.match(cliMd, /EXPLORATORY_PILOT_PASSED/);
  } finally {
    await browser.close();
    await serverInfo.close();
    fs.rmSync(staged.workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("Phase 5G.2.5.2 — Operational Pre-Pilot Safety Checklist & Frozen Protocol/SDK Invariants", async () => {
  const guide = fs.readFileSync(path.join(REPO_ROOT, "docs/sade-research-console-guide.md"), "utf8");
  assert.match(guide, /Phase 5G\.2\.5\.2/);
  assert.match(guide, /üçüncü taraf tarayıcı eklentilerinin kapalı olduğunu.*programatik olarak sertifikalandıramaz/i);
  assert.match(guide, /127\.0\.0\.1/);
  assert.match(guide, /Sıfır Dış Ağ/i);
  assert.match(guide, /Açık Gönüllü Katılım Onayı/i);
  assert.match(guide, /Git Deposundan Uzak Tutulması/i);
  assert.match(guide, new RegExp(EXPECTED_PROTOCOL_SHA));
  assert.match(guide, new RegExp(EXPECTED_SDK_SHA));

  // Verify frozen Track A 1.1.0 protocol SHA-256 unchanged
  assert.equal(PROTOCOL.fingerprint, EXPECTED_PROTOCOL_SHA, "Frozen Track A 1.1.0 SHA-256 must not change");
  assert.equal(PROTOCOL.status, "frozen");

  // Verify SDK bundle SHA-256 unchanged via real staged build
  const staged = await stageSadeResearchConsole();
  try {
    assert.equal(
      staged.pilotStage.sdkBuild.files.bundle.sha256,
      EXPECTED_SDK_SHA,
      "SADE SDK bundle SHA-256 must not change"
    );
  } finally {
    fs.rmSync(staged.workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
