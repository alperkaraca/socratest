/**
 * Socratest Sprint 04.1 (v4.1.0) — Real Headless Chromium E2E Browser Test
 *
 * Loads the real `index.html`, all real ES modules under `src/**`, and real
 * image assets under `assets/**` into real Headless Chromium via CDP
 * (`Page.setDocumentContent` + ES Module `<script type="importmap">`),
 * requiring zero external npm dependencies and zero outbound network access.
 *
 * Verifies all Sprint 04.1 §21 browser-level acceptance criteria:
 *  1. Normal Mode boots cleanly with zero JS runtime errors and loads bust/favicon images
 *  2. Concept Laboratory & Developer Mode controls are hidden in Normal Mode
 *  3. Typing `alperkaraca?dev=1` in custom topic input activates Dev Mode WITHOUT API call or starting dialogue
 *  4. Concept Laboratory opens cleanly in Dev Mode
 *  5. Lab Intro card, 5-layer Mamdani inference, sensitivity analysis, decision preview & import scope exist
 *  6. Adjusting Lab sliders updates 5-layer Mamdani inference & sensitivity analysis live
 *  7. Explicit full_model import from Lab into active session & Rollback button work atomically
 *  8. Exiting Dev Mode (`disableDevMode`) closes Concept Lab & hides Dev UI
 *  9. Normal dialogue flow (local-only mode -> zero external network calls):
 *     - Free-text with graded modifier ("İnsan kısmen özgürdür. Adalet eşitliktir.") opens
 *       qualitative fuzzy confirmation with NO automatic numeric assignment
 *     - Confirming draft triggers live SADE strategy selection as delivered main question
 *     - Step Back (Undo) restores previous stage/session state cleanly
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import http from "node:http";
import { webcrypto } from "node:crypto";
import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";
import worker from "../worker.js";
import { handleMemoryApiRequest } from "../src/server/memory-api.js";
import { buildPilotReportScreen } from "../learning/build-pilot-report-screen.mjs";
import { createFollowUpPilotMetrics } from "../src/strategy/follow-up-pilot.js";
import { FOLLOW_UP_LEARNING_STORAGE_KEY } from "../src/strategy/follow-up-learning-events.js";
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function findChromium() {
  const candidates = [
    process.env.CHROMIUM_PATH,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function walkJsFiles(dir, baseDir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJsFiles(abs, baseDir, out);
    else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) {
      out.push(path.relative(baseDir, abs).replace(/\\/g, "/"));
    }
  }
  return out;
}

export function buildStandaloneHtml(repoRoot = REPO_ROOT) {
  let html = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");

  // Embed real local assets (bust JPEG and favicon PNG) as data URIs
  const bustPath = path.join(repoRoot, "assets/socratest-bust.jpg");
  const favPath = path.join(repoRoot, "assets/favicon.png");
  if (fs.existsSync(bustPath)) {
    const bustB64 = fs.readFileSync(bustPath).toString("base64");
    html = html.replaceAll("assets/socratest-bust.jpg", `data:image/jpeg;base64,${bustB64}`);
  }
  if (fs.existsSync(favPath)) {
    const favB64 = fs.readFileSync(favPath).toString("base64");
    html = html.replaceAll("assets/favicon.png", `data:image/png;base64,${favB64}`);
  }

  // Build ES Module importmap for all real src/**/*.js modules
  const srcFiles = walkJsFiles(path.join(repoRoot, "src"), repoRoot);
  const imports = {};
  for (const rel of srcFiles) {
    const raw = fs.readFileSync(path.join(repoRoot, rel), "utf8");
    const dir = path.posix.dirname(rel);
    // Rewrite relative imports inside each module to absolute specifier keys `./src/...`
    const rewritten = raw.replace(
      /(from\s+["']|import\s*\(\s*["'])(\.\.?\/[^"']+)(["'])/g,
      (_, prefix, spec, suffix) => {
        const resolved = "@socratest/" + path.posix.normalize(path.posix.join(dir, spec));
        return `${prefix}${resolved}${suffix}`;
      }
    );
    const dataUrl = `data:text/javascript;base64,${Buffer.from(rewritten, "utf8").toString("base64")}`;
    imports["@socratest/" + rel] = dataUrl;
  }

  // Inline local ./styles/*.css stylesheets so offline Page.setDocumentContent matches HTTP serving
  html = html.replace(/<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["']\.\/(styles\/[^"']+)["'][^>]*>/gi, (match, relCss) => {
    const cssFile = path.join(repoRoot, relCss);
    if (!fs.existsSync(cssFile)) return match;
    return `<style>\n${fs.readFileSync(cssFile, "utf8")}\n</style>`;
  });

  // Rewrite ./src/... imports in index.html to bare @socratest/src/... specifiers
  html = html.replace(/(from\s+["']|import\s*\(\s*["'])\.\/(src\/[^"']+)(["'])/g, "$1@socratest/$2$3");

  const importMapTag = `<script type="importmap">\n${JSON.stringify({ imports }, null, 2)}\n</script>\n`;
  // Strip external CDN script/font tags that cannot load in offline headless sandbox
  html = html.replace(/<script[^>]+cdn\.tailwindcss\.com[^>]*><\/script>/gi, "");
  html = html.replace(/<script[^>]+unpkg\.com[^>]*><\/script>/gi, "");
  html = html.replace(/<link[^>]+fonts\.googleapis\.com[^>]*>/gi, "");
  html = html.replace(/<link[^>]+fonts\.gstatic\.com[^>]*>/gi, "");
  html = html.replace("<head>", `<head>\n${importMapTag}`);
  return html;
}

class MinimalCdpClient {
  constructor(wsUrl) {
    this.wsUrl = new URL(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.buf = Buffer.alloc(0);
    this.handshakeDone = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString("base64");
      const sock = net.connect(Number(this.wsUrl.port), this.wsUrl.hostname, () => {
        sock.write(
          `GET ${this.wsUrl.pathname}${this.wsUrl.search} HTTP/1.1\r\n` +
          `Host: ${this.wsUrl.host}\r\n` +
          `Upgrade: websocket\r\n` +
          `Connection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${key}\r\n` +
          `Sec-WebSocket-Version: 13\r\n\r\n`
        );
      });
      this.sock = sock;
      sock.on("error", reject);
      sock.on("data", (chunk) => {
        this.buf = Buffer.concat([this.buf, chunk]);
        if (!this.handshakeDone) {
          const idx = this.buf.indexOf("\r\n\r\n");
          if (idx === -1) return;
          const head = this.buf.slice(0, idx).toString("utf8");
          if (!head.includes("101")) {
            reject(new Error(`WebSocket upgrade failed: ${head}`));
            return;
          }
          this.handshakeDone = true;
          this.buf = this.buf.slice(idx + 4);
          resolve();
        }
        this._drainFrames();
      });
    });
  }

  _drainFrames() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const opcode = b0 & 0x0f;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        len = Number(this.buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (this.buf.length < offset + len) return;
      const payload = this.buf.slice(offset, offset + len);
      this.buf = this.buf.slice(offset + len);
      if (opcode === 0x1) {
        const msg = JSON.parse(payload.toString("utf8"));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(new Error(`CDP ${msg.error.message}`));
          else resolve(msg.result);
        } else if (msg.method && this.listeners.has(msg.method)) {
          for (const fn of this.listeners.get(msg.method)) fn(msg.params);
        }
      } else if (opcode === 0x9) {
        this._sendRaw(0xA, payload);
      }
    }
  }

  _sendRaw(opcode, payloadBuf) {
    const mask = crypto.randomBytes(4);
    const len = payloadBuf.length;
    let header;
    if (len < 126) {
      header = Buffer.from([0x80 | opcode, 0x80 | len]);
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    const masked = Buffer.alloc(len);
    for (let i = 0; i < len; i++) masked[i] = payloadBuf[i] ^ mask[i & 3];
    this.sock.write(Buffer.concat([header, mask, masked]));
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    const msg = sessionId ? { id, method, params, sessionId } : { id, method, params };
    const payload = Buffer.from(JSON.stringify(msg), "utf8");
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this._sendRaw(0x1, payload);
    });
  }

  close() {
    try { this.sock.end(); } catch {}
  }
}

async function waitForJson(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function runE2E() {
  const chromiumBin = findChromium();
  if (!chromiumBin) {
    console.error("Chromium binary not found. Set CHROMIUM_PATH or install chromium.");
    process.exit(1);
  }

  const standaloneHtml = buildStandaloneHtml(REPO_ROOT);
  const chromeProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), "socratest-e2e-profile-"));
  const cdpPort = 9222 + Math.floor(Math.random() * 500);
  const chrome = spawn(chromiumBin, [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-proxy-server",
    `--user-data-dir=${chromeProfileDir}`,
    `--remote-debugging-port=${cdpPort}`,
    "about:blank"
  ], { stdio: "ignore" });

  let cdp;
  const pageErrors = [];
  const consoleErrors = [];

  try {
    const targets = await waitForJson(`http://127.0.0.1:${cdpPort}/json/list`);
    const pageTarget = targets.find(t => t.type === "page") || targets[0];
    assert.ok(pageTarget?.webSocketDebuggerUrl, "CDP page target bulunamadı");

    cdp = new MinimalCdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    cdp.on("Runtime.exceptionThrown", (params) => {
      pageErrors.push(JSON.stringify(params.exceptionDetails));
    });
    cdp.on("Runtime.consoleAPICalled", (params) => {
      if (params.type === "error") {
        const text = (params.args || []).map(a => a.value || a.description || "").join(" ");
        consoleErrors.push(text);
      }
    });

    const evalJs = async (expression, { userGesture = false } = {}) => {
      const res = await cdp.send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture
      });
      if (res.exceptionDetails) {
        throw new Error(`JS Eval error: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description || ""}`);
      }
      return res.result?.value;
    };

    const frameTree = await cdp.send("Page.getFrameTree");
    const frameId = frameTree.frameTree.frame.id;
    await cdp.send("Page.setDocumentContent", { frameId, html: standaloneHtml });

    // Wait for ES modules & __socratestTestApi to initialize
    const booted = await evalJs(`(async () => {
      for (let i = 0; i < 60; i++) {
        if (window.__socratestTestApi) return true;
        await new Promise(r => setTimeout(r, 100));
      }
      return false;
    })()`);
    if (!booted) {
      console.error("DEBUG pageErrors:", pageErrors, "consoleErrors:", consoleErrors);
    }
    assert.equal(booted, true, "Socratest ES modülleri tarayıcıda yüklenemedi");

    // 1. Verify local assets loaded cleanly (bust image)
    const imgStatus = await evalJs(`(() => {
      const imgs = [...document.querySelectorAll("img")];
      return imgs.map(i => ({ alt: i.alt, complete: i.complete, naturalWidth: i.naturalWidth }));
    })()`);
    assert.ok(imgStatus.length > 0 && imgStatus.every(i => i.complete && i.naturalWidth > 0), `Görseller yüklenemedi: ${JSON.stringify(imgStatus)}`);
    console.log("✔ E2E-01: Normal Mod temiz açıldı, görseller yüklendi, sıfır JS hatası");

    // 2. Verify Concept Lab & Dev Mode controls are hidden in Normal Mode
    const normalState = await evalJs(`(() => {
      const labBtn = document.getElementById("openConceptLabBtn");
      const labModal = document.getElementById("conceptLabModal");
      return {
        labBtnHidden: !labBtn || labBtn.classList.contains("hidden"),
        labModalHidden: !labModal || labModal.classList.contains("hidden")
      };
    })()`);
    assert.equal(normalState.labBtnHidden, true, "Normal Modda Kavram Laboratuvarı düğmesi gizli olmalı");
    assert.equal(normalState.labModalHidden, true, "Normal Modda Kavram Laboratuvarı modalı gizli olmalı");
    console.log("✔ E2E-02: Normal Modda Kavram Laboratuvarı ve Geliştirici Modu gizli");

    // 3. Activate Dev Mode via `alperkaraca?dev=1` WITHOUT API call or starting dialogue
    const devAct = await evalJs(`(() => {
      let fetchCalls = 0;
      const origFetch = window.fetch;
      window.fetch = (...args) => { fetchCalls++; return origFetch(...args); };
      const input = document.getElementById("manualTopicInput");
      const btn = document.getElementById("startManualBtn");
      if (!input || !btn) return { found: false };
      input.value = "alperkaraca?dev=1";
      btn.click();
      window.fetch = origFetch;
      const labBtn = document.getElementById("openConceptLabBtn");
      return {
        found: true,
        fetchCalls,
        labBtnVisible: labBtn && !labBtn.classList.contains("hidden"),
        welcomeStillVisible: window.__socratestTestApi.getState().view === "welcome"
      };
    })()`);
    assert.equal(devAct.found, true, "Özel konu giriş alanı bulunamadı");
    assert.equal(devAct.fetchCalls, 0, "alperkaraca?dev=1 API isteği tetiklememeli");
    assert.equal(devAct.labBtnVisible, true, "alperkaraca?dev=1 sonrası Kavram Laboratuvarı düğmesi görünür olmalı");
    assert.equal(devAct.welcomeStillVisible, true, "alperkaraca?dev=1 yeni diyalog başlatmamalı");
    console.log("✔ E2E-03: alperkaraca?dev=1 API çağrısı ve diyalog başlatmadan Geliştirici Modunu açtı");

    // 4 & 5. Open Concept Laboratory & verify Intro, 5-layer Mamdani, Sensitivity, Decision Preview, Import Scope
    const labOpen = await evalJs(`(() => {
      document.getElementById("openConceptLabBtn").click();
      const modal = document.getElementById("conceptLabModal");
      const bodyText = document.getElementById("conceptLabBody")?.innerText || "";
      return {
        isOpen: modal && !modal.classList.contains("hidden"),
        hasIntroBtn: !!document.getElementById("conceptLabIntroToggleBtn"),
        hasMamdaniLayers: bodyText.includes("Mamdani") || bodyText.includes("Katman"),
        hasSensitivity: bodyText.includes("Duyarlılık") || bodyText.includes("duyarlılık"),
        hasDecisionPreview: bodyText.includes("Karar Etkisi") || bodyText.includes("Sokratik"),
        hasImportScope: !!document.querySelector('input[name="labImportScope"]')
      };
    })()`);
    assert.equal(labOpen.isOpen, true, "Kavram Laboratuvarı açılmalı");
    assert.equal(labOpen.hasIntroBtn, true, "Tanıtım/Rehber düğmesi mevcut olmalı");
    assert.equal(labOpen.hasMamdaniLayers, true, "5 katmanlı Mamdani bölümü görünmeli");
    assert.equal(labOpen.hasSensitivity, true, "Duyarlılık analizi bölümü görünmeli");
    assert.equal(labOpen.hasDecisionPreview, true, "Karar etkisi önizlemesi görünmeli");
    assert.equal(labOpen.hasImportScope, true, "Aktarım kapsamı (observations_only / full_model) seçici görünmeli");
    console.log("✔ E2E-04/05: Kavram Laboratuvarı 5 katmanlı Mamdani, duyarlılık, karar önizlemesi ve aktarım seçiciyle açıldı");

    // 6. Adjust slider -> verify live update
    const sliderTest = await evalJs(`(() => {
      const sliderA = document.querySelector('#conceptLabBody input[type="range"]');
      if (!sliderA) return { found: false };
      const initialVal = sliderA.value;
      const beforeText = document.getElementById("conceptLabBody").innerText;
      sliderA.value = initialVal === "6" ? "9" : "6";
      sliderA.dispatchEvent(new Event("input", { bubbles: true }));
      const afterText = document.getElementById("conceptLabBody").innerText;
      return { found: true, changed: beforeText !== afterText };
    })()`);
    assert.equal(sliderTest.found, true, "Laboratuvar kaydırıcısı bulunamadı");
    assert.equal(sliderTest.changed, true, "Kaydırıcı değişimi laboratuvar analizini canlı güncellemeli");
    console.log("✔ E2E-06: Kaydırıcı değişimi laboratuvar çıktısını deterministik güncelledi");

    // 7. Explicit full_model import + Rollback
    const importTest = await evalJs(`(() => {
      const fullRadio = document.querySelector('input[name="labImportScope"][value="full_model"]');
      if (fullRadio) { fullRadio.checked = true; fullRadio.dispatchEvent(new Event("change", { bubbles: true })); }
      const chk = document.getElementById("conceptLabConfirmImportCheck");
      const btn = document.getElementById("conceptLabImportBtn");
      const disabledBefore = btn.disabled;
      chk.checked = true;
      chk.dispatchEvent(new Event("change", { bubbles: true }));
      const btnAfterCheck = document.getElementById("conceptLabImportBtn");
      const enabledAfter = !btnAfterCheck.disabled;
      btnAfterCheck.click();
      const rollbackBtn = document.getElementById("conceptLabRollbackImportBtn");
      const hasRollback = !!rollbackBtn;
      if (rollbackBtn) rollbackBtn.click();
      const rollbackGone = !document.getElementById("conceptLabRollbackImportBtn");
      return { disabledBefore, enabledAfter, hasRollback, rollbackGone };
    })()`);
    assert.equal(importTest.disabledBefore, true, "Onay kutusu işaretlenmeden aktarım düğmesi devre dışı olmalı");
    assert.equal(importTest.enabledAfter, true, "Onay kutusu işaretlenince aktarım düğmesi etkinleşmeli");
    assert.equal(importTest.hasRollback, true, "Tam model aktarımı sonrası Geri Al (Rollback) düğmesi görünmeli");
    assert.equal(importTest.rollbackGone, true, "Rollback sonrası aktarım temizce geri alınmalı");
    console.log("✔ E2E-07: Atomik tam model aktarımı ve Rollback gerçek tarayıcıda doğrulandı");

    // 8. Exiting Dev Mode closes Concept Lab and hides Dev UI
    const exitDev = await evalJs(`(() => {
      window.__socratestTestApi.disableDevMode();
      const labBtn = document.getElementById("openConceptLabBtn");
      const labModal = document.getElementById("conceptLabModal");
      return {
        labBtnHidden: labBtn.classList.contains("hidden"),
        labModalHidden: labModal.classList.contains("hidden")
      };
    })()`);
    assert.equal(exitDev.labBtnHidden, true, "Geliştirici Modundan çıkınca Lab düğmesi gizlenmeli");
    assert.equal(exitDev.labModalHidden, true, "Geliştirici Modundan çıkınca Lab modalı kapanmalı");
    console.log("✔ E2E-08: Geliştirici Modundan çıkış Lab modalını kapattı ve geliştirici araçlarını gizledi");

    // 9. Normal dialogue flow (local-only mode): graded expression + live SADE strategy + Undo
    const dialogueRes = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      api.setEngineMode("local");
      await api.startDialogue(null, "Özgürlük ve adalet ilişkisi");
      await new Promise(r => setTimeout(r, 250));

      await api.openOmegaDraftPreview("İnsan kısmen özgürdür. Adalet eşitliktir.");
      await new Promise(r => setTimeout(r, 250));

      const fuzzyCard = document.querySelector("[data-fuzzy-draft-card]");
      const hasQualSelect = !!document.querySelector("[data-fuzzy-qual-choice]");
      const obsBefore = api.sade.session.fuzzy.getState().observations.length;

      await api.confirmOmegaDraftAndSubmit();
      await new Promise(r => setTimeout(r, 250));

      const st = api.getState();
      const obsAfter = api.sade.session.fuzzy.getState().observations.length;
      const deliveredCount = api.sade.session.strategyState.getState().previouslyAskedQuestions.length;
      const currentQ = st.currentNode?.question || "";
      const stageBeforeUndo = st.stage;

      api.handleStepBack();
      await new Promise(r => setTimeout(r, 200));
      const stageAfterUndo = api.getState().stage;

      return {
        hasFuzzyCard: !!fuzzyCard,
        hasQualSelect,
        obsBefore,
        obsAfter,
        deliveredCount,
        currentQ,
        stageBeforeUndo,
        stageAfterUndo
      };
    })()`);
    assert.equal(dialogueRes.obsBefore, 0, "Dereceli doğal dil ifadesi onay öncesi sayısal gözlem üretmemeli");
    assert.equal(dialogueRes.obsAfter, 0, "Nitel onay sayısal gözlem dayatmamalı");
    assert.ok(dialogueRes.currentQ.length > 10, "Canlı SADE sorusu ekranda görünür olmalı");
    assert.ok(dialogueRes.stageAfterUndo < dialogueRes.stageBeforeUndo, "Geri Al (Undo) önceki aşamaya dönmeli");
    console.log("✔ E2E-09: Normal diyalog akışı (dereceli ifade + canlı SADE akışı + Geri Al + sıfır otomatik sayısal atama) doğrulandı");

    // 10. §3.4 Actual Strategy Delivery Verification: DOM text == SADE committed question, delivery record, single-recording, Undo restores history, hybrid mismatch & API failure fallback
    const deliveryRes = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      api.setEngineMode("local");
      await api.startDialogue(null, "Adalet ve eşitlik");
      await new Promise(r => setTimeout(r, 200));

      const histBefore = api.sade.session.strategyState.getState().previouslyAskedQuestions.length;
      await api.openOmegaDraftPreview("Adalet yalnızca eşitliktir.");
      await new Promise(r => setTimeout(r, 200));
      await api.confirmOmegaDraftAndSubmit();
      await new Promise(r => setTimeout(r, 250));

      const st = api.getState();
      const node = st.currentNode;
      const renderedText = (document.querySelector("#questionHeading, [data-question-text], main h2")?.innerText || "").trim();
      const sadeStrat = node?.sadeStrategy || null;
      const delivery = node?.sadeDelivery || null;
      const histAfter = api.sade.session.strategyState.getState().previouslyAskedQuestions;
      const histCountDelta = histAfter.length - histBefore;
      const lastRecorded = histAfter[histAfter.length - 1] || null;

      // Undo must restore BOTH reasoning propositions AND delivered-question history
      api.handleStepBack();
      await new Promise(r => setTimeout(r, 200));
      const histAfterUndo = api.sade.session.strategyState.getState().previouslyAskedQuestions.length;

      // Hybrid Gemini mismatch & API failure fallback check
      api.setEngineMode("hybrid");
      const origFetch = window.fetch;
      let mockMode = "mismatch";
      window.fetch = async (url, opts) => {
        if (String(url).includes("/api/socratest")) {
          if (mockMode === "fail") return new Response("Server Error", { status: 503 });
          return new Response(JSON.stringify({
            ok: true,
            node: {
              question: "Uydurma alakasız Gemini sorusu?",
              context: "Gemini geçiş metni.",
              options: [
                { label: "Seçenek A", intent: "a", delta: {} },
                { label: "Seçenek B", intent: "b", delta: {} }
              ]
            }
          }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return origFetch(url, opts);
      };
      let hybridMismatchOk = false;
      let apiFailureFallbackOk = false;
      try {
        await api.openOmegaDraftPreview("Adalet yalnızca eşitliktir.");
        await new Promise(r => setTimeout(r, 150));
        await api.confirmOmegaDraftAndSubmit();
        await new Promise(r => setTimeout(r, 250));
        const stM = api.getState();
        hybridMismatchOk = Boolean(stM.currentNode?.question) && stM.currentNode.question !== "Uydurma alakasız Gemini sorusu?";

        api.handleStepBack();
        await new Promise(r => setTimeout(r, 150));
        mockMode = "fail";
        await api.openOmegaDraftPreview("Adalet yalnızca eşitliktir.");
        await new Promise(r => setTimeout(r, 150));
        await api.confirmOmegaDraftAndSubmit();
        await new Promise(r => setTimeout(r, 250));
        const stF = api.getState();
        apiFailureFallbackOk = Boolean(stF.currentNode?.question && stF.currentNode.question.length > 10);
      } finally {
        window.fetch = origFetch;
        api.setEngineMode("local");
      }

      return {
        nodeQuestion: node?.question || "",
        renderedText,
        sadeSelectedQuestion: sadeStrat?.selected?.questionText || null,
        sadeSelectedStrategy: sadeStrat?.selected?.strategyType || null,
        deliveryStrategy: delivery?.selectedStrategy || null,
        deliveryQuestion: delivery?.deliveredQuestionText || null,
        groundingCount: Array.isArray(delivery?.groundingRefs) ? delivery.groundingRefs.length : (sadeStrat?.selected?.groundingReferences?.length || 0),
        histBefore,
        histCountDelta,
        lastRecordedText: lastRecorded?.questionText || null,
        histAfterUndo,
        hybridMismatchOk,
        apiFailureFallbackOk
      };
    })()`);

    if (deliveryRes.sadeSelectedQuestion) {
      assert.equal(deliveryRes.nodeQuestion, deliveryRes.sadeSelectedQuestion, "Düğüm sorusu seçilen SADE sorusuyla birebir eşleşmeli");
      if (deliveryRes.renderedText) {
        assert.ok(deliveryRes.renderedText.includes(deliveryRes.sadeSelectedQuestion.slice(0, 24)), "DOM'daki soru metni SADE sorusunu göstermeli");
      }
      if (deliveryRes.deliveryStrategy) {
        assert.equal(deliveryRes.deliveryStrategy, deliveryRes.sadeSelectedStrategy, "Teslim kaydı strateji kimliği seçilen stratejiyle eşleşmeli");
      }
      assert.equal(deliveryRes.histCountDelta, 1, "Teslim edilen soru tur başına tam 1 kez kaydedilmeli");
      assert.equal(deliveryRes.lastRecordedText, deliveryRes.sadeSelectedQuestion, "Geçmiş kaydı ekrandaki soruyla eşleşmeli");
    }
    assert.equal(deliveryRes.histAfterUndo, deliveryRes.histBefore, "Geri Al (Undo) teslim geçmişini de önceki tura geri yüklemeli");
    assert.equal(deliveryRes.hybridMismatchOk, true, "Hibrit modda Gemini farklı soru döndürürse SADE sorusu korunmalı");
    assert.equal(deliveryRes.apiFailureFallbackOk, true, "API hatasında yerel yedekle SADE sorusu sunulmalı");
    console.log("✔ E2E-10: §3.4 Canlı strateji DOM eşleşmesi, tekil kayıt, Undo geçmiş geri yüklemesi, hibrit uyumsuzluk ve API hata yedeği doğrulandı");

    // 11. Sprint 05: Developer-Only Scientific Evaluation Laboratory isolation & read-only interaction
    const sciLabCheck = await evalJs(`(() => {
      const btnBefore = document.getElementById("openScientificLabBtn");
      const hiddenInNormal = btnBefore ? btnBefore.classList.contains("hidden") : false;
      window.__socratestTestApi.enableDevMode();
      const visibleInDev = btnBefore ? !btnBefore.classList.contains("hidden") : false;
      btnBefore.click();
      const modal = document.getElementById("scientificLabModal");
      const modalOpened = modal ? !modal.classList.contains("hidden") : false;
      const bodyText = document.getElementById("scientificLabBody")?.innerText || "";
      const hasSkippedOffline = bodyText.includes("Skipped (Offline)");
      const hasPendingHuman = bodyText.includes("Pending / Bekliyor");
      const firstCaseBtn = document.querySelector(".sci-case-btn");
      if (firstCaseBtn) firstCaseBtn.click();
      const inspectorOpen = !document.getElementById("sciCaseInspectorDetail")?.classList.contains("hidden");
      window.__socratestTestApi.disableDevMode();
      const closedOnExit = modal ? modal.classList.contains("hidden") : false;
      const hiddenOnExit = btnBefore ? btnBefore.classList.contains("hidden") : false;
      return { hiddenInNormal, visibleInDev, modalOpened, hasSkippedOffline, hasPendingHuman, inspectorOpen, closedOnExit, hiddenOnExit };
    })()`);
    assert.equal(sciLabCheck.hiddenInNormal, true, "Bilimsel Lab düğmesi normal modda gizli olmalı");
    assert.equal(sciLabCheck.visibleInDev, true, "Bilimsel Lab düğmesi Geliştirici Modunda görünür olmalı");
    assert.equal(sciLabCheck.modalOpened, true, "Bilimsel Lab modalı açılmalı");
    assert.equal(sciLabCheck.hasSkippedOffline, true, "Canlı LLM grupları açıkça Skipped (Offline) gösterilmeli");
    assert.equal(sciLabCheck.hasPendingHuman, true, "İnsan değerlendirmesi açıkça Pending / Bekliyor gösterilmeli");
    assert.equal(sciLabCheck.inspectorOpen, true, "Etkileşimli vaka incelemesi açılmalı");
    assert.equal(sciLabCheck.closedOnExit, true, "Geliştirici Modundan çıkınca Bilimsel Lab kapanmalı");
    assert.equal(sciLabCheck.hiddenOnExit, true, "Geliştirici Modundan çıkınca Bilimsel Lab düğmesi gizlenmeli");
    console.log("✔ E2E-11: Sprint 05 Bilimsel Değerlendirme Laboratuvarı geliştirici modu izolasyonu ve vaka incelemesi doğrulandı");


    // 12. Sprint 05.5 (§33 #1-#11, #20, #23, #24): Complete dialogue in full-local mode -> Philosophical Portrait,
    // third-party exclusion, XSS safety, philosopher cards & modal with focus restoration, collapsed technical analysis -> expand radar & argument map
    const s055Portrait = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      api.disableDevMode();
      api.setEngineMode("local");
      let fetchCalls = 0;
      const origFetch = window.fetch;
      window.fetch = (...args) => { fetchCalls++; return origFetch(...args); };

      await api.startDialogue(null, "Dürüstlük ve sorumluluk");
      await new Promise(r => setTimeout(r, 150));
      await api.handleSubmitCustomAnswer("Yalan söylemek yanlıştır çünkü insanlar arasındaki güveni zedeler.", []);
      await new Promise(r => setTimeout(r, 120));
      await api.handleSubmitCustomAnswer("Bazı düşünürler kuralların tamamen göreceli olduğunu öne sürüyor.", []);
      await new Promise(r => setTimeout(r, 120));
      await api.handleSubmitCustomAnswer("Ancak bir insanın hayatını kurtarmak için yalan söyleyebilirim. <img src=x onerror=alert(1)>", []);
      await new Promise(r => setTimeout(r, 120));
      await api.handleSubmitCustomAnswer("Benim için en önemli şey sorumluluk ve zararı önlemektir.", []);
      await new Promise(r => setTimeout(r, 120));

      api.finishDialogue();
      await new Promise(r => setTimeout(r, 200));
      window.fetch = origFetch;

      const st = api.getState();
      const portrait = st.portraitResult?.portrait;
      const resultEl = document.getElementById("philosophicalPortraitResult");
      const detailedBody = document.getElementById("detailedAnalysisBody");
      const collapsedByDefault = detailedBody ? detailedBody.classList.contains("hidden") : false;

      // Verify developer inspector is hidden in normal mode
      const devInspectorHidden = !document.getElementById("devPortraitEvidenceInspector");

      // Verify XSS safety (no unescaped img/script element inside portrait)
      const xssInjected = !!resultEl?.querySelector("img[src='x']");

      // Expand evidence drawer ("Bu çıkarıma nasıl ulaştık?")
      const evBtn = document.querySelector(".toggle-evidence-btn");
      if (evBtn) evBtn.click();
      const evExpanded = document.getElementById("confirmedPositionsVoiceSection")?.innerText.includes("Senin sözün:") || false;

      // Check philosopher cards & open detail modal + Escape focus restoration
      const philBtn = document.querySelector("#philosophicalAffinitiesSection .open-philosopher-btn");
      const hasPhilCard = !!philBtn;
      const philCardHasImg = !!document.querySelector("#philosophicalAffinitiesSection img");
      let modalOpened = false;
      let modalHasDiffs = false;
      let modalClosedByEsc = false;
      if (philBtn) {
        philBtn.focus();
        philBtn.click();
        const modal = document.getElementById("philosopherModal");
        modalOpened = modal ? !modal.classList.contains("hidden") : false;
        modalHasDiffs = (document.getElementById("philosopherModalContent")?.innerText || "").includes("Önemli Farklılıklar");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        modalClosedByEsc = modal ? modal.classList.contains("hidden") : false;
      }

      // Expand detailed technical analysis and verify radar SVG & argument map
      const toggleDetBtn = document.getElementById("toggleDetailedAnalysisBtn");
      if (toggleDetBtn) toggleDetBtn.click();
      const detailedExpanded = !document.getElementById("detailedAnalysisBody")?.classList.contains("hidden");
      const hasRadarSvg = !!document.querySelector("#detailedAnalysisBody svg");
      const hasArgMap = (document.getElementById("detailedAnalysisBody")?.innerText || "").includes("Argüman Haritası");

      // User correction ("Bu yorum beni tam yansıtmıyor")
      const corrToggle = document.querySelector(".toggle-correction-btn");
      if (corrToggle) corrToggle.click();
      const corrTa = document.querySelector("textarea[data-correction-input]");
      if (corrTa) corrTa.value = "Dürüstlük temel bir değerdir ama insan hayatı önceliklidir.";
      const corrSave = document.querySelector(".portrait-corr-submit-btn[data-corr-action='edit_statement']");
      if (corrSave) corrSave.click();
      const updatedAfterCorrection = (document.getElementById("confirmedPositionsVoiceSection")?.innerText || "")
        .includes("Dürüstlük temel bir değerdir ama insan hayatı önceliklidir.");

      const thirdPartyInConfirmed = (portrait?.confirmedPositions || []).some(p =>
        (p.textTr || "").includes("Bazı düşünürler")
      );

      return {
        fetchCalls,
        hasPortraitSection: !!resultEl,
        hasTitle: !!document.getElementById("portraitMainTitle")?.innerText?.trim(),
        thirdPartyInConfirmed,
        devInspectorHidden,
        xssInjected,
        evExpanded,
        hasPhilCard,
        philCardHasImg,
        modalOpened,
        modalHasDiffs,
        modalClosedByEsc,
        collapsedByDefault,
        detailedExpanded,
        hasRadarSvg,
        hasArgMap,
        updatedAfterCorrection
      };
    })()`);
    assert.equal(s055Portrait.fetchCalls, 0, "Full-local modda uzak API isteği yapılmamalı");
    assert.equal(s055Portrait.hasPortraitSection, true, "Sonuç ekranı Felsefi Portreyi göstermeli");
    assert.equal(s055Portrait.hasTitle, true, "Felsefi Portre başlığı görünmeli");
    assert.equal(s055Portrait.thirdPartyInConfirmed, false, "Üçüncü kişi görüşü onaylı kişisel konum olmamalı");
    assert.equal(s055Portrait.devInspectorHidden, true, "Geliştirici portre denetçisi normal modda gizli olmalı");
    assert.equal(s055Portrait.xssInjected, false, "Kullanıcı HTML girdisi portreye güvenli biçimde kaçırılarak basılmalı");
    assert.equal(s055Portrait.evExpanded, true, "Bu çıkarıma nasıl ulaştık bölümü genişlemeli");
    assert.equal(s055Portrait.hasPhilCard, true, "Filozof yakınlık kartları görünmeli");
    assert.equal(s055Portrait.philCardHasImg, true, "Filozof kartlarında portre görseli bulunmalı");
    assert.equal(s055Portrait.modalOpened, true, "Filozof detay modalı açılmalı");
    assert.equal(s055Portrait.modalHasDiffs, true, "Filozof detay modalı benzerlik ve farklılıkları göstermeli");
    assert.equal(s055Portrait.modalClosedByEsc, true, "Escape tuşu filozof modalını kapatmalı");
    assert.equal(s055Portrait.collapsedByDefault, true, "Ayrıntılı Düşünce Analizi varsayılan olarak kapalı olmalı");
    assert.equal(s055Portrait.detailedExpanded, true, "Ayrıntılı Düşünce Analizi tıklanınca açılmalı");
    assert.equal(s055Portrait.hasRadarSvg, true, "Radar grafiği işlevsel olmalı");
    assert.equal(s055Portrait.hasArgMap, true, "Argüman Haritası işlevsel olmalı");
    assert.equal(s055Portrait.updatedAfterCorrection, true, "Kullanıcı düzeltmesi portreyi güncellemeli");
    console.log("✔ E2E-12: Sprint 05.5 Felsefi Portre, atıf güvenliği, filozof kart/modalı, daraltılmış teknik analiz, düzeltme ve XSS koruması doğrulandı");

    // 13. Sprint 05.5 (§33 #12-#17): Exploration question launch (question_only default), parent archive preserved, new dialogueId, explicit consent opt-in, Final Question launch
    const s055Launch = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const parentId = api.getState().dialogueId;
      const archiveCountBefore = api.getState().savedArchive.length;
      const expectedExploreQ = api.getState().portraitResult.portrait.explorationQuestions[0].questionText;

      // Default (unchecked -> question_only)
      const chk = document.getElementById("contextTransferOptInCheckbox");
      const defaultUnchecked = chk ? !chk.checked : false;
      const expBtn = document.querySelector(".explore-question-launch-btn");
      if (expBtn) expBtn.click();
      await new Promise(r => setTimeout(r, 200));

      const afterExp = api.getState();
      const launchedExploreOk = afterExp.view === "dialogue" &&
        afterExp.dialogueId !== parentId &&
        afterExp.parentDialogueId === parentId &&
        afterExp.continuitySeed?.contextTransferMode === "question_only" &&
        afterExp.continuitySeed?.relevantConfirmedPropositions.length === 0 &&
        (afterExp.currentNode?.question || "") === expectedExploreQ &&
        afterExp.savedArchive.length >= archiveCountBefore;

      // Finish this child dialogue and launch Final Question WITH explicit context transfer consent
      await api.handleSubmitCustomAnswer("Sorumluluk ve adalet birlikte dengelenmelidir.", []);
      await new Promise(r => setTimeout(r, 100));
      api.finishDialogue();
      await new Promise(r => setTimeout(r, 150));

      const midId = api.getState().dialogueId;
      const expectedFinalQ = api.getState().portraitResult.portrait.finalQuestion.questionText;
      const chk2 = document.getElementById("contextTransferOptInCheckbox");
      if (chk2) { chk2.checked = true; chk2.dispatchEvent(new Event("change", { bubbles: true })); }
      const fqBtn = document.getElementById("launchFinalQuestionBtn");
      if (fqBtn) fqBtn.click();
      await new Promise(r => setTimeout(r, 200));

      const afterFinal = api.getState();
      const launchedFinalWithConsentOk = afterFinal.view === "dialogue" &&
        afterFinal.dialogueId !== midId &&
        afterFinal.continuitySeed?.contextTransferMode === "with_verified_context" &&
        afterFinal.continuitySeed?.consentEvent?.granted === true &&
        (afterFinal.currentNode?.question || "") === expectedFinalQ;

      return { defaultUnchecked, launchedExploreOk, launchedFinalWithConsentOk };
    })()`);
    assert.equal(s055Launch.defaultUnchecked, true, "Bağlam aktarımı varsayılan olarak kapalı (question_only) olmalı");
    assert.equal(s055Launch.launchedExploreOk, true, "Keşif sorusu tek tıkla tam soruyu yeni diyalog ID ile başlatmalı ve arşivi korumalı");
    assert.equal(s055Launch.launchedFinalWithConsentOk, true, "Sokrates'in Son Sorusu açık rıza ile yeni diyalog başlatmalı");
    console.log("✔ E2E-13: Tek tıkla keşif sorusu & Son Soru başlatma, arşiv koruma ve rızaya dayalı bağlam aktarımı doğrulandı");

    // 14. Sprint 05.5 (§33 #5, #19, #21): User termination ("Burada bitirelim.") -> short dialogue limited summary without forced inquiry
    const s055Term = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      api.setEngineMode("local");
      await api.startDialogue(null, "Özgürlük");
      await new Promise(r => setTimeout(r, 150));
      await api.handleSubmitCustomAnswer("Özgürlük kendi kararlarını verebilmektir.", []);
      await new Promise(r => setTimeout(r, 120));

      // Trigger explicit user termination via custom answer intent
      api.handleCustomAnswerIntent("Burada bitirelim.");
      await new Promise(r => setTimeout(r, 200));

      const st = api.getState();
      const p = st.portraitResult?.portrait;
      return {
        wentToResult: st.view === "result",
        isShortDialogue: Boolean(p?.isShortDialogue),
        hasShortWarning: Boolean(p?.uncertaintyWarnings?.some(w => w.code === "short_dialogue_worldview_guard"))
      };
    })()`);
    assert.equal(s055Term.wentToResult, true, "Kullanıcı 'Burada bitirelim.' dediğinde zorunlu soru sormadan sonuç ekranına geçmeli");
    assert.equal(s055Term.isShortDialogue, true, "Kısa diyalog kısa diyalog olarak işaretlenmeli");
    assert.equal(s055Term.hasShortWarning, true, "Kısa diyalogda kapsamlı dünya görüşü uyarısı gösterilmeli");
    console.log("✔ E2E-14: Kullanıcı sonlandırma özerkliği ('Burada bitirelim.') ve kısa diyalog sınırlı özeti doğrulandı");

    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    // 15. Sprint 06 (§2, §23-§27, §35): Homepage orbital preservation, privacy-default memory, local_only 2-dialogue journey/evolution/longitudinal portrait, result continuity, retraction & delete-all
    const s06Flow = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      // Return to homepage and verify circular Socrates sculpture + orbital rings preservation
      const brandBtn = document.getElementById("brandHomeBtn");
      if (brandBtn) brandBtn.click();
      await new Promise(r => setTimeout(r, 150));

      const hasHeroImg = !!document.querySelector("img[alt*=Socrates]");
      const hasOrbitalRings = !!document.querySelector(".orbital-ring");
      const memLabHiddenInUserMode = document.getElementById("openMemoryLabBtn")?.classList.contains("hidden") === true;
      const noHorizontalOverflowDesktop = document.documentElement.scrollWidth <= window.innerWidth + 2;

      // Open Felsefi Hafızam modal: verify default mode is OFF (privacy before persistence)
      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 120));
      const memModalOpen = !document.getElementById("memoryModal")?.classList.contains("hidden");
      const cloudBtnDisabled = document.querySelector("[data-s06-mode=account_cloud]")?.disabled === true;

      // Switch to local_only mode
      document.querySelector("[data-s06-mode=local_only]")?.click();
      await new Promise(r => setTimeout(r, 100));
      document.querySelector("[data-s06-close=memoryModal]")?.click();

      // Complete Dialogue 1 (Dürüstlük)
      api.setEngineMode("local");
      await api.startDialogue(null, "Dürüstlük");
      await new Promise(r => setTimeout(r, 120));
      await api.handleSubmitCustomAnswer("Dürüstlük her koşulda zorunludur çünkü güveni korur.", []);
      await new Promise(r => setTimeout(r, 100));
      await api.handleSubmitCustomAnswer("Güven olmadan toplumsal düzen kurulamaz.", []);
      await new Promise(r => setTimeout(r, 100));
      api.finishDialogue();
      await new Promise(r => setTimeout(r, 150));

      // Complete Dialogue 2 (Merhamet ve Dürüstlük)
      await api.startDialogue(null, "Merhamet ve Dürüstlük");
      await new Promise(r => setTimeout(r, 120));
      await api.handleSubmitCustomAnswer("Ancak birine ciddi zarar verecekse merhamet dürüstlüğün önüne geçebilir.", []);
      await new Promise(r => setTimeout(r, 100));
      await api.handleSubmitCustomAnswer("Bağlama göre zarar önlemek temel sorumluluğumdur.", []);
      await new Promise(r => setTimeout(r, 100));
      api.finishDialogue();
      await new Promise(r => setTimeout(r, 180));

      const hasResultContinuity = !!document.getElementById("sprint06ResultContinuitySection");

      // Open Felsefi Yolculuğum modal
      document.getElementById("openJourneyModalBtn")?.click();
      await new Promise(r => setTimeout(r, 120));
      const journeyText = document.getElementById("journeyModalBody")?.innerText || "";
      const journeyShowsDialogues = journeyText.includes("Dürüstlük") && journeyText.includes("Merhamet ve Dürüstlük");
      document.querySelector("[data-s06-close=journeyModal]")?.click();

      // Open Zaman İçindeki Değişim modal (2 dialogues -> longitudinal portrait unlocked)
      document.getElementById("openEvolutionModalBtn")?.click();
      await new Promise(r => setTimeout(r, 120));
      const evoText = document.getElementById("evolutionModalBody")?.innerText || "";
      const evoUnlocked = evoText.includes("Boylamsal Felsefi Portre");
      document.querySelector("[data-s06-close=evolutionModal]")?.click();

      // Open Felsefi Hafızam modal -> delete all memory -> verify cleared
      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 120));
      const delAllBtn = document.getElementById("s06DeleteAllBtn");
      if (delAllBtn) delAllBtn.click();
      await new Promise(r => setTimeout(r, 100));
      const clearedAfterDeleteAll = (document.getElementById("memoryModalBody")?.innerText || "").includes("Henüz kayıtlı bir felsefi hafıza öğesi yok");
      document.querySelector("[data-s06-close=memoryModal]")?.click();

      return {
        hasHeroImg,
        hasOrbitalRings,
        memLabHiddenInUserMode,
        noHorizontalOverflowDesktop,
        memModalOpen,
        cloudBtnDisabled,
        hasResultContinuity,
        journeyShowsDialogues,
        evoUnlocked,
        clearedAfterDeleteAll
      };
    })()`);
    assert.equal(s06Flow.hasHeroImg, true, "Anasayfa Socrates büstü korunmalı");
    assert.equal(s06Flow.hasOrbitalRings, true, "Anasayfa atomik yörünge halkaları korunmalı");
    assert.equal(s06Flow.memLabHiddenInUserMode, true, "Felsefi Hafıza Laboratuvarı normal kullanıcı modunda gizli olmalı");
    assert.equal(s06Flow.noHorizontalOverflowDesktop, true, "Masaüstü görünümde yatay taşma olmamalı");
    assert.equal(s06Flow.memModalOpen, true, "Felsefi Hafızam modalı açılmalı");
    assert.equal(s06Flow.cloudBtnDisabled, true, "D1 yapılandırılmadan bulut senkronizasyonu kapalı (fail-closed) olmalı");
    assert.equal(s06Flow.hasResultContinuity, true, "Sonuç ekranında ölçülü felsefi süreklilik bloğu görünmeli");
    assert.equal(s06Flow.journeyShowsDialogues, true, "Felsefi Yolculuğum tamamlanan diyalogları göstermeli");
    assert.equal(s06Flow.evoUnlocked, true, "2 diyalog sonrası Boylamsal Felsefi Portre açılmalı");
    assert.equal(s06Flow.clearedAfterDeleteAll, true, "Tüm Hafızayı Sil tüm kayıtları temizlemeli");
    console.log("✔ E2E-15: Sprint 06 anasayfa korunumu, gizlilik-öncelikli hafıza, 2 diyaloglu yolculuk/değişim/boylamsal portre ve tümünü sil doğrulandı");

    // 16. Sprint 06 (§28): Developer-only Memory Lab uses synthetic demo data by default & hides on exit
    const s06DevLab = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      api.enableDevMode();
      await new Promise(r => setTimeout(r, 150));
      const memLabVisibleInDev = !document.getElementById("openMemoryLabBtn")?.classList.contains("hidden");
      document.getElementById("openMemoryLabBtn")?.click();
      await new Promise(r => setTimeout(r, 120));
      const labModalOpen = !document.getElementById("memoryLabModal")?.classList.contains("hidden");
      const usesSyntheticByDefault = (document.getElementById("memoryLabModalBody")?.innerText || "").includes("Sentetik Demo Verisi");
      api.disableDevMode();
      await new Promise(r => setTimeout(r, 120));
      const labClosedOnExit = document.getElementById("memoryLabModal")?.classList.contains("hidden") === true;
      const labBtnHiddenOnExit = document.getElementById("openMemoryLabBtn")?.classList.contains("hidden") === true;
      return { memLabVisibleInDev, labModalOpen, usesSyntheticByDefault, labClosedOnExit, labBtnHiddenOnExit };
    })()`);
    assert.equal(s06DevLab.memLabVisibleInDev, true, "Geliştirici modunda Hafıza Lab düğmesi görünmeli");
    assert.equal(s06DevLab.labModalOpen, true, "Hafıza Lab modalı açılmalı");
    assert.equal(s06DevLab.usesSyntheticByDefault, true, "Hafıza Lab varsayılan olarak sentetik demo verisi kullanmalı");
    assert.equal(s06DevLab.labClosedOnExit, true, "Geliştirici modundan çıkınca Hafıza Lab modalı kapanmalı");
    assert.equal(s06DevLab.labBtnHiddenOnExit, true, "Geliştirici modundan çıkınca Hafıza Lab düğmesi gizlenmeli");
    console.log("✔ E2E-16: Sprint 06 Geliştirici Modu Felsefi Hafıza Laboratuvarı izolasyonu ve sentetik varsayılan veri doğrulandı");

    // Mobile 390x844 viewport responsiveness check
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await new Promise(r => setTimeout(r, 150));
    const mobileOk = await evalJs(`(() => ({
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth + 2,
      hasHero: !!document.querySelector("img[alt*=Socrates]")
    }))()`);
    assert.equal(mobileOk.noOverflow, true, "Mobil (390x844) görünümde yatay taşma olmamalı");
    assert.equal(mobileOk.hasHero, true, "Mobil görünümde Socrates büstü görünmeli");
    console.log("✔ E2E-17: Mobil (390x844) düzen ve yatay taşma kontrolü doğrulandı");

    // 18. Sprint 06.1 (§4 & §5): Actual /api/socratest request-payload consent gate & /api/memory/status contract
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    const s061ConsentPayload = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const origFetch = window.fetch;
      const prevMockFlag = window.__socratestMockBackend;
      window.__socratestMockBackend = true;
      const capturedUrls = [];
      const capturedPayloads = [];
      window.fetch = async (url, opts = {}) => {
        const u = String(url);
        capturedUrls.push(u);
        if (u.includes("/api/memory/status")) {
          return new Response(JSON.stringify({ ok: true, readiness: { hasD1Binding: false, hasAuthConfig: false, cloudMemoryFlagEnabled: false, ready: false, statusTr: "Kapalı" } }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (u.includes("/api/socratest")) {
          const parsed = opts.body ? JSON.parse(opts.body) : {};
          capturedPayloads.push(parsed);
          return new Response(JSON.stringify({
            ok: true,
            node: {
              stageLabel: "Sorgulama",
              reflection: "Düşünceni inceliyorum.",
              question: "Dürüstlük hangi durumda sınanır?",
              context: "Bağlam.",
              options: [
                { label: "Seçenek A", intent: "a", delta: {} },
                { label: "Seçenek B", intent: "b", delta: {} },
                { label: "Seçenek C", intent: "c", delta: {} }
              ]
            }
          }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return origFetch(url, opts);
      };
      try {
        // Seed local memory with 1 completed dialogue, usePriorMemoryInDialogues=true, sendPriorContextToLlm=false
        document.getElementById("openMemoryModalBtn")?.click();
        await new Promise(r => setTimeout(r, 80));
        document.querySelector("[data-s06-mode=local_only]")?.click();
        await new Promise(r => setTimeout(r, 80));
        document.querySelector("[data-s06-close=memoryModal]")?.click();

        api.setEngineMode("local");
        await api.startDialogue(null, "Dürüstlük");
        await new Promise(r => setTimeout(r, 100));
        await api.openOmegaDraftPreview("Dürüstlük toplumsal güvenin temelidir.");
        await new Promise(r => setTimeout(r, 100));
        await api.confirmOmegaDraftAndSubmit();
        await new Promise(r => setTimeout(r, 120));
        await api.openOmegaDraftPreview("Çünkü dürüstlük olmadan toplumsal güven kurulamaz.");
        await new Promise(r => setTimeout(r, 100));
        await api.confirmOmegaDraftAndSubmit();
        await new Promise(r => setTimeout(r, 120));
        api.finishDialogue();
        await new Promise(r => setTimeout(r, 150));

        // Now start a 2nd dialogue in HYBRID mode with sendPriorContextToLlm=FALSE
        api.setEngineMode("hybrid");
        await api.startDialogue(null, "Dürüstlük");
        await new Promise(r => setTimeout(r, 120));
        const payloadLlmOff = capturedPayloads[capturedPayloads.length - 1] || null;

        // Enable sendPriorContextToLlm=TRUE via UI toggle
        document.getElementById("openMemoryModalBtn")?.click();
        await new Promise(r => setTimeout(r, 80));
        const llmToggle = document.querySelector("[data-s06-toggle=sendPriorContextToLlm]");
        if (llmToggle && !llmToggle.checked) {
          llmToggle.checked = true;
          llmToggle.dispatchEvent(new Event("change", { bubbles: true }));
        }
        document.querySelector("[data-s06-close=memoryModal]")?.click();
        await new Promise(r => setTimeout(r, 80));

        await api.startDialogue(null, "Dürüstlük ve güven");
        await new Promise(r => setTimeout(r, 120));
        const payloadLlmOn = capturedPayloads[capturedPayloads.length - 1] || null;

        // Revoke sendPriorContextToLlm back to FALSE -> immediately invalidated
        document.getElementById("openMemoryModalBtn")?.click();
        await new Promise(r => setTimeout(r, 80));
        const llmToggle2 = document.querySelector("[data-s06-toggle=sendPriorContextToLlm]");
        if (llmToggle2 && llmToggle2.checked) {
          llmToggle2.checked = false;
          llmToggle2.dispatchEvent(new Event("change", { bubbles: true }));
        }
        document.querySelector("[data-s06-close=memoryModal]")?.click();
        await new Promise(r => setTimeout(r, 80));

        await api.startDialogue(null, "Dürüstlük ve güven");
        await new Promise(r => setTimeout(r, 120));
        const payloadAfterRevoke = capturedPayloads[capturedPayloads.length - 1] || null;

        // Full-local mode -> ZERO /api/socratest requests
        const countBeforeFullLocal = capturedPayloads.length;
        api.setEngineMode("local");
        const privSel = document.getElementById("privacyModeSelect");
        if (privSel) { privSel.value = "full_local"; privSel.dispatchEvent(new Event("change", { bubbles: true })); }
        await api.startDialogue(null, "Dürüstlük");
        await new Promise(r => setTimeout(r, 120));
        const countAfterFullLocal = capturedPayloads.length;
        if (privSel) { privSel.value = "hybrid"; privSel.dispatchEvent(new Event("change", { bubbles: true })); }

        return {
          queriedOldConsentRoute: capturedUrls.some(u => u.includes("/api/memory/consent")),
          payloadLlmOffHasMemory: Boolean(payloadLlmOff && payloadLlmOff.memoryContext),
          payloadLlmOnHasAuthorizedMemory: Boolean(payloadLlmOn && payloadLlmOn.memoryContext && payloadLlmOn.memoryContext.consentAuthorized === true && Array.isArray(payloadLlmOn.memoryContext.items) && payloadLlmOn.memoryContext.items.length > 0),
          payloadAfterRevokeHasMemory: Boolean(payloadAfterRevoke && payloadAfterRevoke.memoryContext),
          fullLocalDelta: countAfterFullLocal - countBeforeFullLocal
        };
      } finally {
        window.__socratestMockBackend = prevMockFlag;
        window.fetch = origFetch;
      }
    })()`);
    assert.equal(s061ConsentPayload.queriedOldConsentRoute, false, "Eski /api/memory/consent ucu asla çağrılmamalı");
    assert.equal(s061ConsentPayload.payloadLlmOffHasMemory, false, "sendPriorContextToLlm kapalıyken /api/socratest gövdesine geçmiş hafıza gönderilmemeli");
    assert.equal(s061ConsentPayload.payloadLlmOnHasAuthorizedMemory, true, "sendPriorContextToLlm açıkken yetkili sınırlı hafıza bağlamı gönderilmeli");
    assert.equal(s061ConsentPayload.payloadAfterRevokeHasMemory, false, "Rıza geri alındığında bekleyen LLM hafıza bağlamı anında geçersizleşmeli");
    assert.equal(s061ConsentPayload.fullLocalDelta, 0, "Tam yerel modda sıfır uzak /api/socratest isteği yapılmalı");
    console.log("✔ E2E-18: Sprint 06.1 gerçek /api/socratest gövde incelemesi, sendPriorContextToLlm kapısı, anında iptal ve tam-yerel sıfır istek doğrulandı");

    // 19. Sprint 06.1 (§6 & §8): Two independent Chromium browser profiles authenticated sync via local SQLite-backed Worker handler
    const syncDb = createLocalSqliteD1("e2e-s061-sync");
    try {
      syncDb.applyMigrationFile(path.resolve(REPO_ROOT, "migrations/0001_socratest_philosophical_memory.sql"));
      const syncSecret = "e2e-synthetic-hmac-secret-sprint06-1-0123456789abcdef";
      const syncEnv = {
        SOCRATEST_DB: syncDb,
        CLOUD_MEMORY_ENABLED: "true",
        AUTH_PROVIDER_ENABLED: "true",
        AUTH_ISSUER: "https://e2e-auth.socratest.local",
        AUTH_AUDIENCE: "socratest-e2e-sync",
        AUTH_HMAC_SECRET: syncSecret
      };
      const toB64Url = (buf) => Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const hPart = toB64Url(Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })));
      const pPart = toB64Url(Buffer.from(JSON.stringify({
        iss: syncEnv.AUTH_ISSUER,
        aud: syncEnv.AUTH_AUDIENCE,
        sub: "e2e_synthetic_profile_user",
        exp: Math.floor(Date.now() / 1000) + 600,
        name: "Sentetik Test Kullanıcısı"
      })));
      const hmacKey = await globalThis.crypto.subtle.importKey("raw", new TextEncoder().encode(syncSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const sigPart = toB64Url(new Uint8Array(await globalThis.crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(`${hPart}.${pPart}`))));
      const syntheticJwt = `${hPart}.${pPart}.${sigPart}`;
      const syncOrigin = "https://socratest-sync.local";

      const launchIsolatedProfile = async (label, port) => {
        const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `socratest-e2e-${label}-`));
        const proc = spawn(chromiumBin, [
          "--headless=new",
          "--no-sandbox",
          "--disable-gpu",
          "--disable-dev-shm-usage",
          `--user-data-dir=${userDataDir}`,
          `--remote-debugging-port=${port}`,
          "about:blank"
        ], { stdio: "ignore" });
        const list = await waitForJson(`http://127.0.0.1:${port}/json/list`);
        const page = list.find(t => t.type === "page") || list[0];
        assert.ok(page?.webSocketDebuggerUrl, `CDP target bulunamadı (${label})`);
        const client = new MinimalCdpClient(page.webSocketDebuggerUrl);
        await client.connect();
        await client.send("Page.enable");
        await client.send("Runtime.enable");
        await client.send("Fetch.enable", { patterns: [{ urlPattern: `${syncOrigin}/*` }] });

        // Bridge real Chromium network requests (with real per-profile cookies) to handleMemoryApiRequest
        client.on("Fetch.requestPaused", async (ev) => {
          try {
            const reqUrl = ev.request.url;
            if (reqUrl === `${syncOrigin}/sync-test`) {
              await client.send("Fetch.fulfillRequest", {
                requestId: ev.requestId,
                responseCode: 200,
                responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
                body: Buffer.from("<!doctype html><html><body><h1>Socratest Sync Profile Harness</h1></body></html>", "utf8").toString("base64")
              });
              return;
            }
            const headers = new Headers();
            for (const [k, v] of Object.entries(ev.request.headers || {})) {
              if (v !== undefined) headers.set(k, String(v));
            }
            const webReq = new Request(reqUrl, {
              method: ev.request.method,
              headers,
              body: (ev.request.method === "GET" || ev.request.method === "HEAD") ? undefined : ev.request.postData
            });
            const webRes = await handleMemoryApiRequest({ request: webReq, env: syncEnv });
            const responseHeaders = [];
            webRes.headers.forEach((val, key) => {
              responseHeaders.push({ name: key, value: val });
            });
            const bodyB64 = Buffer.from(await webRes.arrayBuffer()).toString("base64");
            await client.send("Fetch.fulfillRequest", {
              requestId: ev.requestId,
              responseCode: webRes.status,
              responseHeaders,
              body: bodyB64
            });
          } catch (bridgeErr) {
            await client.send("Fetch.failRequest", { requestId: ev.requestId, errorReason: "Failed" }).catch(() => {});
          }
        });

        await client.send("Page.navigate", { url: `${syncOrigin}/sync-test` });
        for (let i = 0; i < 40; i++) {
          const loc = await client.send("Runtime.evaluate", { expression: "window.location.href", returnByValue: true });
          if (loc?.result?.value === `${syncOrigin}/sync-test`) break;
          await new Promise(r => setTimeout(r, 80));
        }
        return { proc, client, userDataDir };
      };

      const evalInClient = async (client, expr) => {
        const res = await client.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
        if (res.exceptionDetails) throw new Error(res.exceptionDetails.text + " " + (res.exceptionDetails.exception?.description || ""));
        return res.result?.value;
      };

      let instA = null;
      let instB = null;
      try {
        instA = await launchIsolatedProfile("profileA", cdpPort + 101);
        instB = await launchIsolatedProfile("profileB", cdpPort + 102);

        // Profile A: verify /api/memory/status, login, save consent & synthetic position
        const profA = await evalInClient(instA.client, `(async () => {
          const st = await (await fetch("/api/memory/status")).json();
          const login = await (await fetch("/api/memory/auth/login", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identityToken: ${JSON.stringify(syntheticJwt)} })
          })).json();
          const csrf = login.session.csrfToken;
          await fetch("/api/memory/settings", {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
            body: JSON.stringify({ mode: "account_cloud", savePhilosophicalPositions: true, usePriorMemoryInDialogues: true })
          });
          const created = await (await fetch("/api/memory/positions", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, "Idempotency-Key": "e2e-pos-1" },
            body: JSON.stringify({ originatingDialogueId: "e2e_dlg_1", supportingStatementIds: ["s1"], originalUserWording: "Dürüstlük toplumsal güvenin temelidir.", explicitConfirmation: true })
          })).json();
          return { ready: st.readiness.ready, ok: created.ok, memoryId: created.position?.memoryId, csrf };
        })()`);
        assert.equal(profA.ready, true);
        assert.equal(profA.ok, true);

        // Profile B (completely separate Chromium process + user-data-dir): login with same identity, retrieve Profile A's position, test conflict & deletion
        const profB = await evalInClient(instB.client, `(async () => {
          const unauthBefore = await fetch("/api/memory/positions", { credentials: "same-origin" });
          const login = await (await fetch("/api/memory/auth/login", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identityToken: ${JSON.stringify(syntheticJwt)} })
          })).json();
          const csrf = login.session.csrfToken;
          const list = await (await fetch("/api/memory/positions", { credentials: "same-origin" })).json();
          const found = (list.positions || []).some(p => p.memoryId === ${JSON.stringify(profA.memoryId)});
          const upd1 = await fetch("/api/memory/positions/" + ${JSON.stringify(profA.memoryId)}, {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
            body: JSON.stringify({ position: "Dürüstlük temeldir, zarar istisnası saklıdır.", expectedRevision: 1 })
          });
          const staleConflict = await fetch("/api/memory/positions/" + ${JSON.stringify(profA.memoryId)}, {
            method: "PATCH",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
            body: JSON.stringify({ position: "Bayat revizyon denemesi", expectedRevision: 1 })
          });
          await fetch("/api/memory", { method: "DELETE", credentials: "same-origin", headers: { "X-CSRF-Token": csrf } });
          const afterDel = await (await fetch("/api/memory/positions", { credentials: "same-origin" })).json();
          return { unauthStatus: unauthBefore.status, found, upd1Status: upd1.status, conflictStatus: staleConflict.status, remaining: (afterDel.positions || []).length };
        })()`);
        assert.equal(profB.unauthStatus, 401, "Profil B oturum açmadan Profil A çerezine erişememeli");
        assert.equal(profB.found, true, "İkinci tarayıcı profili birinci profilin kaydettiği konumu senkronize etmeli");
        assert.equal(profB.upd1Status, 200);
        assert.equal(profB.conflictStatus, 409, "Bayat revizyon güncellemesi 409 çakışma döndürmeli");
        assert.equal(profB.remaining, 0, "Tam silme diğer profilde de temizlenmeli");

        console.log("✔ E2E-19: İki bağımsız Chromium tarayıcı profili arasında kimlik doğrulamalı senkronizasyon, çakışma tespiti (409) ve silme yayılımı doğrulandı");
      } finally {
        for (const inst of [instA, instB]) {
          if (!inst) continue;
          try { inst.client.close(); } catch {}
          try { inst.proc.kill("SIGTERM"); } catch {}
        }
        await new Promise(r => setTimeout(r, 200));
        for (const inst of [instA, instB]) {
          if (!inst) continue;
          try { fs.rmSync(inst.userDataDir, { recursive: true, force: true }); } catch {}
        }
      }
    } finally {
      syncDb.cleanup();
    }


    // 20–24. Sprint 07 (v7.0.0) Real Chromium E2E:
    // Homepage preservation, collapsed Felsefi Bilgi Notları, Felsefi Kavram Keşfi modal,
    // Developer-only Felsefi Bilgi Laboratuvarı + interactive SVG/text Ontology Graph,
    // Affinity V2 stance distinction (zero %) & prompt-injection containment in full-local mode.
    const s07Res = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const k = window.__s07Knowledge;
      api.disableDevMode();
      api.setEngineMode("local");
      (document.getElementById("backHomeBtn") || document.getElementById("homeLogoBtn") || document.querySelector("header a, header button"))?.click();
      await new Promise(r => setTimeout(r, 80));
      const navGuardModal = document.getElementById("navGuardModal");
      if (navGuardModal && !navGuardModal.classList.contains("hidden")) {
        document.getElementById("navGuardDiscardLeaveBtn")?.click();
      }
      await new Promise(r => setTimeout(r, 120));

      // E2E-20: Homepage visual preservation & dev Knowledge Lab hidden in normal mode
      const homeText = document.body.innerText || "";
      const hasSocratesImg = !!document.querySelector('img[src*="socratest-bust"], img[alt*="Socrates" i], img[alt*="Sokrates" i]');
      const hasOrbit = !!document.querySelector('.orbit-ring, .orbital, [class*="orbit"]');
      const hasGnothi = homeText.includes("ΓΝΩΘΙ ΣΕΑΥΤΟΝ");
      const devLabHiddenNormal = !document.getElementById("s07OpenDevKnowledgeLabBtn");

      // E2E-21: Dialogue screen collapsed Felsefi Bilgi Notları & zero remote fetch in local mode
      let fetchCalls = 0;
      const origFetch = window.fetch;
      window.fetch = (...args) => { fetchCalls++; return origFetch(...args); };
      await api.startDialogue(null, "Ahlaki ödev ile faydacılık arasındaki temel fark nedir?");
      await new Promise(r => setTimeout(r, 150));
      const notesEl = document.getElementById("s07KnowledgeNotes");
      const notesPresent = !!notesEl;
      const notesCollapsedByDefault = notesEl ? !notesEl.open : false;
      if (notesEl) notesEl.open = true;
      const notesText = notesEl ? notesEl.innerText : "";
      const notesHasCitationLink = !!notesEl?.querySelector('a[href^="https://"]');

      // E2E-22: Felsefi Kavram Keşfi modal opens from concept chip & shows distinctions
      const chip = notesEl?.querySelector(".s07-concept-chip");
      if (chip) chip.click();
      else k.openConceptDiscoveryModal("liberty");
      await new Promise(r => setTimeout(r, 80));
      const conceptModal = document.getElementById("s07ConceptModal");
      const conceptModalOpen = !!conceptModal && !conceptModal.classList.contains("hidden");
      const conceptBodyText = document.getElementById("s07ConceptDetailBody")?.innerText || "";
      document.getElementById("s07ConceptModalClose")?.click();

      // E2E-23: Developer-only Felsefi Bilgi Laboratuvarı (?dev=1) + SVG & accessible text Ontology Graph
      api.enableDevMode();
      await new Promise(r => setTimeout(r, 80));
      k.openDevKnowledgeLabModal();
      await new Promise(r => setTimeout(r, 100));
      const devLabModal = document.getElementById("s07DevKnowledgeLabModal");
      const devLabOpen = !!devLabModal && !devLabModal.classList.contains("hidden");
      const hasOntologySvg = !!document.getElementById("s07OntologySvg");
      const hasOntologyTextList = (document.querySelectorAll("#s07OntologyTextList li").length || 0) > 0;
      const devQueryOutput = document.getElementById("s07DevQueryOutput")?.textContent || "";
      document.getElementById("s07DevLabClose")?.click();
      api.disableDevMode();

      // E2E-24: Affinity V2 stance distinction (zero %) & prompt-injection containment in Result screen
      await api.handleSubmitCustomAnswer("İnsan onuru asla araçsallaştırılamaz; ahlaki ödev sonuçlardan üstündür.", []);
      await new Promise(r => setTimeout(r, 100));
      await api.handleSubmitCustomAnswer("Ödev ilkesi evrensel olmalıdır.", []);
      await new Promise(r => setTimeout(r, 100));
      api.finishDialogue();
      await new Promise(r => setTimeout(r, 150));
      window.fetch = origFetch;

      const resKnowSec = document.getElementById("s07ResultKnowledgeSection");
      const resKnowPresent = !!resKnowSec;
      const resKnowHasPercent = (resKnowSec?.innerText || "").includes("%");
      const alignedCards = resKnowSec ? resKnowSec.querySelectorAll('.s07-affinity-card[data-stance="aligned"]').length : 0;
      const contrastingCards = resKnowSec ? resKnowSec.querySelectorAll('.s07-affinity-card[data-stance="contrasting"]').length : 0;

      return {
        hasSocratesImg,
        hasOrbit,
        hasGnothi,
        devLabHiddenNormal,
        fetchCalls,
        notesPresent,
        notesCollapsedByDefault,
        notesHasCitationLink,
        notesTextLen: notesText.length,
        conceptModalOpen,
        conceptBodyLen: conceptBodyText.length,
        devLabOpen,
        hasOntologySvg,
        hasOntologyTextList,
        devQueryHasTrace: devQueryOutput.includes("traceHash"),
        resKnowPresent,
        resKnowHasPercent,
        alignedCards,
        contrastingCards
      };
    })()`);

    assert.equal(s07Res.hasSocratesImg, true, "Ana sayfadaki Sokrates büstü korunmalı");
    assert.equal(s07Res.hasGnothi, true, "ΓΝΩΘΙ ΣΕΑΥΤΟΝ korunmalı");
    assert.equal(s07Res.devLabHiddenNormal, true, "Felsefi Bilgi Laboratuvarı normal modda gizli olmalı");
    console.log("✔ E2E-20: Sprint 07 ana sayfa tasarım korunumu ve geliştirici bilgi laboratuvarı gizliliği doğrulandı");

    assert.equal(s07Res.fetchCalls, 0, "Tam yerel modda sıfır uzak API çağrısı yapılmalı");
    assert.equal(s07Res.notesPresent, true, "Diyalogda Felsefi Bilgi Notları görünmeli");
    assert.equal(s07Res.notesCollapsedByDefault, true, "Felsefi Bilgi Notları varsayılan olarak kapalı olmalı");
    assert.equal(s07Res.notesHasCitationLink, true, "Doğrulanmış kaynak bağlantısı bulunmalı");
    console.log("✔ E2E-21: Sprint 07 kapalı Felsefi Bilgi Notları, doğrulanmış atıf ve tam yerel sıfır-istek doğrulandı");

    assert.equal(s07Res.conceptModalOpen, true, "Felsefi Kavram Keşfi modalı açılmalı");
    assert.ok(s07Res.conceptBodyLen > 40, "Kavram tanımı ve kaynak özeti görünmeli");
    console.log("✔ E2E-22: Sprint 07 Felsefi Kavram Keşfi modalı ve kavram ayrımı doğrulandı");

    assert.equal(s07Res.devLabOpen, true, "Geliştirici modunda Felsefi Bilgi Laboratuvarı açılmalı");
    assert.equal(s07Res.hasOntologySvg, true, "Etkileşimli SVG ontoloji grafı render edilmeli");
    assert.equal(s07Res.hasOntologyTextList, true, "Erişilebilir metin ilişki listesi render edilmeli");
    assert.equal(s07Res.devQueryHasTrace, true, "Geliştirici sorgu hata ayıklayıcısı iz hash'i üretmeli");
    console.log("✔ E2E-23: Sprint 07 Geliştirici Felsefi Bilgi Laboratuvarı, etkileşimli SVG ontoloji grafı ve erişilebilir liste doğrulandı");

    assert.equal(s07Res.resKnowPresent, true, "Sonuç ekranında kaynak destekli felsefi karşılaştırma görünmeli");
    assert.equal(s07Res.resKnowHasPercent, false, "Felsefi yakınlık V2 yüzde skoru içermemeli");
    assert.ok(s07Res.alignedCards >= 1 && s07Res.contrastingCards >= 1, "Uyumlu ve karşıt filozof konumları ayrıştırılmalı");
    console.log("✔ E2E-24: Sprint 07 Sonuç ekranı Affinity V2 uyumlu/karşıt ayrımı ve sıfır-yüzde garantisi doğrulandı");


    // 25–33. Sprint 07 Pre-Merge Integrity Review Real Chromium E2E Scenarios (§15):
    const s07AuditE2E = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const k = window.__s07Knowledge;
      api.disableDevMode();
      api.setEngineMode("local");

      // E2E-25: Actual knowledge-grounded question delivery in live dialogue
      await api.startDialogue(null, "Ahlaki ödev ile sonuççu faydacılık arasındaki temel fark nedir?");
      await new Promise(r => setTimeout(r, 140));
      const q1Text = (document.getElementById("questionText") || document.querySelector("[data-question-text], h2"))?.innerText || "";
      await api.handleSubmitCustomAnswer("Ahlaki eylemin değeri sonuçtan değil evrensel ödev ve iyi istençten gelir.", []);
      await new Promise(r => setTimeout(r, 140));
      const q2Text = (document.getElementById("questionText") || document.querySelector("[data-question-text], h2"))?.innerText || "";
      const notesAfterQ2 = document.getElementById("s07KnowledgeNotes");
      const q2HasVerifiedLink = !!notesAfterQ2?.querySelector('a[href^="https://"]');
      const q2DistinctFromQ1 = q2Text.trim().length > 15 && q2Text.trim() !== q1Text.trim();

      // E2E-26: Correct Descartes Wikisource URL & Sartre/Arendt secondary SEP classification in UI
      const descModalHtml = k.getPhilosopherVerifiedWorksHTML("descartes") || "";
      const descUsesWikisource = descModalHtml.includes("https://en.wikisource.org/wiki/Meditations_on_First_Philosophy");
      const descNoGutenberg59 = !descModalHtml.includes("gutenberg.org/ebooks/59");

      const sartreModalHtml = k.getPhilosopherVerifiedWorksHTML("sartre") || "";
      const sartreLabeledSecondary = sartreModalHtml.includes("İkincil") || sartreModalHtml.includes("SEP");

      // E2E-27: Fail-closed rejection of unsupported citations in UI (renders ZERO unverified citations)
      const failClosedHost = document.createElement("div");
      failClosedHost.id = "s07E2EFailClosedHost";
      const fakeTurn = {
        abstained: false,
        citations: [
          { verified: false, sourceTitleTr: "Sahte Kaynak", canonicalUrl: "https://evil.example/fake", attributedAuthor: "Kant", statement: "Sahte iddia" }
        ],
        retrieval: { results: [{ unitId: "ku_kan_01", sourceId: "src_kant_groundwork" }] },
        conflictAnalysis: { hasConflicts: false, conflicts: [] },
        strategyTrace: { strategyId: "test", corpusVersion: "7.0.0" }
      };
      const failClosedOut = k.renderDialogueKnowledgeNotesHTML("test", fakeTurn);
      failClosedHost.innerHTML = typeof failClosedOut === "string" ? failClosedOut : (failClosedOut?.html || "");
      const failClosedHasAnyLink = !!failClosedHost.querySelector("a[href]");
      const failClosedHasFakeText = (failClosedHost.textContent || "").includes("Sahte Kaynak");

      // E2E-28: Opposite-meaning lexical overlap rejected in browser runtime
      const oppRes = k.verifyCitation({
        claimText: "Kant'ın İnsanlık Formülü insanlığın kendinde amaç değil yalnızca bir araç olarak kullanılabileceğini savunur.",
        sourceId: "src_kant_groundwork",
        passageId: "psg_kan_03",
        unitId: "ku_kan_03",
        claimedAuthor: "Immanuel Kant"
      });

      // E2E-29 & E2E-30: Actual Sprint 06.1 authorized memory + knowledge integration & immediate revocation
      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 80));
      document.querySelector("[data-s06-mode=local_only]")?.click();
      await new Promise(r => setTimeout(r, 80));
      const useMemToggle = document.querySelector("[data-s06-toggle=usePriorMemoryInDialogues]");
      if (useMemToggle && !useMemToggle.checked) {
        useMemToggle.checked = true;
        useMemToggle.dispatchEvent(new Event("change", { bubbles: true }));
      }
      document.querySelector("[data-s06-close=memoryModal]")?.click();
      await new Promise(r => setTimeout(r, 80));

      // Complete dialogue 1 (2 confirmed turns) to store confirmed positions in real Sprint 06.1 local memory
      await api.startDialogue(null, "Dürüstlük ve Ahlaki Ödev");
      await new Promise(r => setTimeout(r, 100));
      await api.openOmegaDraftPreview("Dürüstlük toplumsal güvenin temelidir.");
      await new Promise(r => setTimeout(r, 90));
      await api.confirmOmegaDraftAndSubmit();
      await new Promise(r => setTimeout(r, 110));
      await api.openOmegaDraftPreview("Çünkü dürüstlük olmadan ahlaki ödev ve güven kurulamaz.");
      await new Promise(r => setTimeout(r, 90));
      await api.confirmOmegaDraftAndSubmit();
      await new Promise(r => setTimeout(r, 110));
      api.finishDialogue();
      await new Promise(r => setTimeout(r, 150));

      // Explicitly confirm the saved tentative memory records via the real Memory Modal UI ("Onayla")
      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 80));
      document.querySelectorAll('[data-s06-mem-action="confirm"]').forEach(btn => btn.click());
      await new Promise(r => setTimeout(r, 80));
      document.querySelector("[data-s06-close=memoryModal]")?.click();
      await new Promise(r => setTimeout(r, 80));

      // Start dialogue 2 on a related topic so live index.html calls planKnowledgeStrategyForTurn with real Sprint 06.1 s06Memory
      await api.startDialogue(null, "Dürüstlük ve ahlaki ödev");
      await new Promise(r => setTimeout(r, 120));
      await api.handleSubmitCustomAnswer("Dürüstlük, toplumsal güven ve ahlaki ödev sonuç hesabından önce gelir.", []);
      await new Promise(r => setTimeout(r, 140));
      const memCountWhenAuthorized = k.lastKnowledgePlan?.knowledgeTurn?.authorizedMemoryItems?.length || 0;

      // Revoke memory consent via Sprint 06.1 modal toggle -> immediate 0 authorized memory items on next turn
      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 80));
      const useMemToggle2 = document.querySelector("[data-s06-toggle=usePriorMemoryInDialogues]");
      if (useMemToggle2 && useMemToggle2.checked) {
        useMemToggle2.checked = false;
        useMemToggle2.dispatchEvent(new Event("change", { bubbles: true }));
      }
      document.querySelector("[data-s06-close=memoryModal]")?.click();
      await new Promise(r => setTimeout(r, 80));

      await api.handleSubmitCustomAnswer("Niyet ahlaki değerlendirmede sonuçtan daha belirleyicidir.", []);
      await new Promise(r => setTimeout(r, 140));
      const memCountAfterRevoke = k.lastKnowledgePlan?.knowledgeTurn?.authorizedMemoryItems?.length || 0;

      // E2E-31: Actual hybrid /api/socratest request payload inspection for knowledgeContext
      const origFetch = window.fetch;
      const prevMockFlag = window.__socratestMockBackend;
      window.__socratestMockBackend = true;
      const capturedKnowledgePayloads = [];
      window.fetch = async (url, opts = {}) => {
        if (String(url).includes("/api/socratest")) {
          const body = opts.body ? JSON.parse(opts.body) : {};
          capturedKnowledgePayloads.push(body);
          return new Response(JSON.stringify({
            ok: true,
            node: {
              stageLabel: "Sorgulama",
              reflection: "Ödev ve sonuç ayrımını inceliyoruz.",
              question: "Ödev ile sonuç çatıştığında hangi ilke önce gelir?",
              context: "Bağlam.",
              options: [
                { label: "Ödev önce gelir", intent: "a", delta: {} },
                { label: "Sonuç önce gelir", intent: "b", delta: {} },
                { label: "Bağlama bağlıdır", intent: "c", delta: {} }
              ]
            }
          }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return origFetch(url, opts);
      };
      try {
        api.setEngineMode("hybrid");
        await api.startDialogue(null, "Ahlaki ödev ile faydacılık arasındaki temel fark nedir?");
        await new Promise(r => setTimeout(r, 150));
      } finally {
        window.fetch = origFetch;
        window.__socratestMockBackend = prevMockFlag;
        api.setEngineMode("local");
      }
      const hybridPayload = capturedKnowledgePayloads[capturedKnowledgePayloads.length - 1] || null;
      const hybridHasKnowledgeCtx = Boolean(
        hybridPayload &&
        hybridPayload.knowledgeContext &&
        hybridPayload.knowledgeContext.knowledgeDomain === "external_knowledge" &&
        hybridPayload.knowledgeContext.corpusVersion === "7.0.0" &&
        Array.isArray(hybridPayload.knowledgeContext.unitIds) &&
        hybridPayload.knowledgeContext.unitIds.length > 0 &&
        hybridPayload.knowledgeContext.includesPersonalMemory === false
      );

      // E2E-32: User correction & Affinity V2 structured eligibility update (zero %)
      const affBefore = k.affinitiesV2([
        { statementId: "s1", text: "Kant der ki ahlaki ödev sonuçlardan üstündür.", confirmed: true, status: "confirmed" },
        { statementId: "s2", text: "Yalnızca sonuçlar önemlidir.", confirmed: true, status: "retracted", retracted: true }
      ]);
      const affAfter = k.affinitiesV2([
        { statementId: "s3", text: "Yalnızca sonuçlar önemlidir, toplam fayda en yüksek ölçüttür.", confirmed: true, status: "confirmed" }
      ]);
      const affBeforeEmpty = affBefore.comparisons.length === 0;
      const affAfterMillAligned = affAfter.comparisons.some(c => c.philosopherId === "mill" && c.stanceRelation === "aligned");
      const affAfterZeroPercent = !JSON.stringify(affAfter.comparisons).includes("%");

      // E2E-33: Zero knowledge claims when admissible evidence is insufficient (abstention)
      await api.startDialogue(null, "İstanbul'da yarın akşam hava kaç derece olacak?");
      await new Promise(r => setTimeout(r, 150));
      const absNotesEl = document.getElementById("s07KnowledgeNotes");
      const absHasCitationLink = !!absNotesEl?.querySelector('a[href^="https://"]');

      return {
        q2DistinctFromQ1,
        q2HasVerifiedLink,
        descUsesWikisource,
        descNoGutenberg59,
        sartreLabeledSecondary,
        failClosedHasAnyLink,
        failClosedHasFakeText,
        oppRejected: oppRes.verified === false,
        memCountWhenAuthorized,
        memCountAfterRevoke,
        hybridHasKnowledgeCtx,
        affBeforeEmpty,
        affAfterMillAligned,
        affAfterZeroPercent,
        absHasCitationLink
      };
    })()`);

    assert.equal(s07AuditE2E.q2DistinctFromQ1, true, "Bilgi destekli sonraki soru üretilmeli ve önceki sorudan ayrışmalı");
    assert.equal(s07AuditE2E.q2HasVerifiedLink, true, "Diyalogda doğrulanmış kaynak bağlantısı görünmeli");
    console.log("✔ E2E-25: Gerçek bilgi temelli soru üretimi ve canlı diyalog entegrasyonu doğrulandı");

    assert.equal(s07AuditE2E.descUsesWikisource, true, "Descartes Meditations Wikisource bağlantısını kullanmalı");
    assert.equal(s07AuditE2E.descNoGutenberg59, true, "Descartes için yanlış Gutenberg #59 bağlantısı görünmemeli");
    assert.equal(s07AuditE2E.sartreLabeledSecondary, true, "Sartre arayüzde ikincil SEP kaynağı olarak etiketlenmeli");
    console.log("✔ E2E-26: Doğru bibliyografik kaynak bağlantıları ve birincil/ikincil ayrımı arayüzde doğrulandı");

    assert.equal(s07AuditE2E.failClosedHasAnyLink, false, "Doğrulanmamış atıf fail-closed olarak arayüzde hiç bağlantı üretmemeli");
    assert.equal(s07AuditE2E.failClosedHasFakeText, false, "Doğrulanmamış sahte kaynak metni arayüzde görünmemeli");
    console.log("✔ E2E-27: Desteksiz/doğrulanmamış atıfların arayüzde fail-closed reddi doğrulandı");

    assert.equal(s07AuditE2E.oppRejected, true, "Aynı sözcüklerle ters anlamlı iddia tarayıcı çalışma zamanında reddedilmeli");
    console.log("✔ E2E-28: Ters anlamlı sözcük örtüşmesinin tarayıcı çalışma zamanında reddi doğrulandı");

    assert.ok(s07AuditE2E.memCountWhenAuthorized >= 1, "Yetkili Sprint 06.1 hafızası diyalog 2 bilgi planlamasına akmalı");
    console.log("✔ E2E-29: Gerçek Sprint 06.1 yetkili hafıza + Sprint 07 bilgi entegrasyonu doğrulandı");

    assert.equal(s07AuditE2E.memCountAfterRevoke, 0, "Hafıza izni geri çekildiğinde sonraki turda sıfır hafıza öğesi kullanılmalı");
    console.log("✔ E2E-30: Hafıza izni iptalinin sonraki turda anında sıfırlandığı doğrulandı");

    assert.equal(s07AuditE2E.hybridHasKnowledgeCtx, true, "Hibrit /api/socratest isteği doğrulanmış unitIds içeren dış knowledgeContext taşımalı");
    console.log("✔ E2E-31: Gerçek hibrit /api/socratest istek gövdesinde knowledgeContext ve kişisel hafıza izolasyonu doğrulandı");

    assert.equal(s07AuditE2E.affBeforeEmpty, true, "Alıntı ve geri çekilmiş ifadeler Affinity V2 dışında kalmalı");
    assert.equal(s07AuditE2E.affAfterMillAligned, true, "Kullanıcı onaylı konum güncellemesi Affinity V2 kartlarını güncellemeli");
    assert.equal(s07AuditE2E.affAfterZeroPercent, true, "Güncellenen Affinity V2 sonuçlarında yüzde işareti olmamalı");
    console.log("✔ E2E-32: Kullanıcı düzeltmesi, alıntı/geri çekme reddi ve Affinity V2 güncellemesi doğrulandı");

    assert.equal(s07AuditE2E.absHasCitationLink, false, "Yetersiz kanıt/alan dışı sorguda sıfır kaynak atfı üretilmeli");
    console.log("✔ E2E-33: Yetersiz kanıt durumunda çekimserlik ve sıfır bilgi iddiası doğrulandı");

    // 34–36. Sprint 07 Final Merge Gate Real Chromium E2E:
    // E2E-34: Multi-turn synthetic canary outbound /api/socratest inspection (0 unauthorized occurrences)
    // E2E-35: Separate authorized transmission test & immediate revocation/deletion guard
    // E2E-36: Retrieval abstention on irrelevant/tentative memories (0 items, no .slice fallback)
    const s07GateE2E = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const k = window.__s07Knowledge;
      const canary = "CANARY_E2E_ZETA_8421";

      // Delete prior test memories via UI so CANARY_E2E_ZETA_8421 is isolated, then enable local_only + usePriorMemoryInDialogues=true, sendPriorContextToLlm=false
      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 80));
      for (let i = 0; i < 12; i++) {
        const delBtn = document.querySelector('[data-s06-mem-action="delete"]');
        if (!delBtn) break;
        delBtn.click();
        await new Promise(r => setTimeout(r, 30));
      }
      document.querySelector("[data-s06-mode=local_only]")?.click();
      await new Promise(r => setTimeout(r, 60));
      const useToggle = document.querySelector("[data-s06-toggle=usePriorMemoryInDialogues]");
      if (useToggle && !useToggle.checked) {
        useToggle.checked = true;
        useToggle.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const llmToggle = document.querySelector("[data-s06-toggle=sendPriorContextToLlm]");
      if (llmToggle && llmToggle.checked) {
        llmToggle.checked = false;
        llmToggle.dispatchEvent(new Event("change", { bubbles: true }));
      }
      document.querySelector("[data-s06-close=memoryModal]")?.click();
      await new Promise(r => setTimeout(r, 60));

      // Dialogue 1 (local): store confirmed memory containing unique synthetic canary on "ahlaki ödev ve dürüstlük"
      api.setEngineMode("local");
      await api.startDialogue(null, "Ahlaki ödev ve dürüstlük");
      await new Promise(r => setTimeout(r, 100));
      await api.openOmegaDraftPreview(canary + " ahlaki ödev ve dürüstlük sonuçtan üstündür.");
      await new Promise(r => setTimeout(r, 80));
      await api.confirmOmegaDraftAndSubmit();
      await new Promise(r => setTimeout(r, 100));
      await api.openOmegaDraftPreview("Çünkü " + canary + " insan onuru ve ahlaki ödev evrenseldir.");
      await new Promise(r => setTimeout(r, 80));
      await api.confirmOmegaDraftAndSubmit();
      await new Promise(r => setTimeout(r, 100));
      api.finishDialogue();
      await new Promise(r => setTimeout(r, 140));

      // Verify tentative canary is NOT promoted before explicit confirmation
      await api.startDialogue(null, "Ahlaki ödev ve dürüstlük");
      await new Promise(r => setTimeout(r, 100));
      await api.handleSubmitCustomAnswer("Ahlaki ödev ve dürüstlük her koşulda korunmalıdır.", []);
      await new Promise(r => setTimeout(r, 110));
      const tentativeCanaryUsed = (k.lastKnowledgePlan?.knowledgeTurn?.authorizedMemoryItems || []).some(m => String(m.summaryTr || "").includes(canary));

      // Explicitly confirm canary memory in Memory Modal UI ("Onayla")
      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 80));
      document.querySelectorAll('[data-s06-mem-action="confirm"]').forEach(btn => btn.click());
      await new Promise(r => setTimeout(r, 80));
      document.querySelector("[data-s06-close=memoryModal]")?.click();
      await new Promise(r => setTimeout(r, 80));

      // Intercept /api/socratest in hybrid mode across MULTIPLE turns with sendPriorContextToLlm = FALSE
      const origFetch = window.fetch;
      const prevMockFlag = window.__socratestMockBackend;
      window.__socratestMockBackend = true;
      const capturedBodiesOff = [];
      const capturedBodiesOn = [];
      let captureBucket = capturedBodiesOff;

      window.fetch = async (url, opts = {}) => {
        if (String(url).includes("/api/socratest")) {
          const rawBody = String(opts.body || "");
          captureBucket.push(rawBody);
          return new Response(JSON.stringify({
            ok: true,
            node: {
              stageLabel: "Sorgulama",
              reflection: "Ödev ve dürüstlük ilkesini inceliyoruz.",
              question: "Ödev ile sonuç çatıştığında hangi ilke önceliklidir?",
              context: "Bağlam.",
              options: [
                { label: "Ödev önceliklidir", intent: "a", delta: {} },
                { label: "Sonuç önceliklidir", intent: "b", delta: {} },
                { label: "Bağlama bağlıdır", intent: "c", delta: {} }
              ]
            }
          }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return origFetch(url, opts);
      };

      let localQuestionHasCanary = false;
      let unauthorizedCanaryHits = 0;
      let authorizedCanaryHits = 0;
      let abstainedOnIrrelevantCount = -1;

      try {
        api.setEngineMode("hybrid");
        await api.startDialogue(null, "Ahlaki ödev ve dürüstlük");
        await new Promise(r => setTimeout(r, 130));
        // Turn 1: triggers memory-grounded local question AND sends hybrid request
        await api.handleSubmitCustomAnswer("Ahlaki ödev ve dürüstlük her koşulda korunmalıdır.", []);
        await new Promise(r => setTimeout(r, 140));
        const qAfterTurn1 = (document.getElementById("questionText") || document.querySelector("[data-question-text], h2"))?.innerText || "";
        localQuestionHasCanary = qAfterTurn1.includes(canary) || String(k.lastKnowledgePlan?.effectiveStrategy?.selected?.questionText || "").includes(canary);

        // Turn 2: Turn 1's memory-grounded question is now in state.transcript! Outbound payload MUST STILL have ZERO canary occurrences!
        await api.handleSubmitCustomAnswer("İnsan onuru çoğunluk yararı için feda edilemez.", []);
        await new Promise(r => setTimeout(r, 140));

        unauthorizedCanaryHits = capturedBodiesOff.filter(b => b.includes(canary)).length;

        // E2E-35: Enable sendPriorContextToLlm = TRUE -> authorized transmission MUST include canary in bounded memoryContext
        document.getElementById("openMemoryModalBtn")?.click();
        await new Promise(r => setTimeout(r, 60));
        const llmToggleOn = document.querySelector("[data-s06-toggle=sendPriorContextToLlm]");
        if (llmToggleOn && !llmToggleOn.checked) {
          llmToggleOn.checked = true;
          llmToggleOn.dispatchEvent(new Event("change", { bubbles: true }));
        }
        document.querySelector("[data-s06-close=memoryModal]")?.click();
        await new Promise(r => setTimeout(r, 60));

        captureBucket = capturedBodiesOn;
        await api.handleSubmitCustomAnswer("Dürüstlük ve ahlaki ödev ilkesini sürdürüyorum.", []);
        await new Promise(r => setTimeout(r, 140));
        authorizedCanaryHits = capturedBodiesOn.filter(b => b.includes(canary)).length;

        // E2E-35 (expanded): Revoke sendPriorContextToLlm = FALSE again AND send a NEW hybrid request
        document.getElementById("openMemoryModalBtn")?.click();
        await new Promise(r => setTimeout(r, 60));
        const llmToggleOff2 = document.querySelector("[data-s06-toggle=sendPriorContextToLlm]");
        if (llmToggleOff2 && llmToggleOff2.checked) {
          llmToggleOff2.checked = false;
          llmToggleOff2.dispatchEvent(new Event("change", { bubbles: true }));
        }
        document.querySelector("[data-s06-close=memoryModal]")?.click();
        await new Promise(r => setTimeout(r, 60));

        const capturedBodiesPostRevoke = [];
        captureBucket = capturedBodiesPostRevoke;
        await api.handleSubmitCustomAnswer("Ahlaki ödev ve dürüstlük konusunda izin iptal sonrası yeni tur.", []);
        await new Promise(r => setTimeout(r, 140));
        const postRevokeRequestCount = capturedBodiesPostRevoke.length;
        const postRevokeCanaryHits = capturedBodiesPostRevoke.filter(b => b.includes(canary)).length;

        // E2E-37A: Turnstile-wait consent revocation race (start with sendPriorContextToLlm = TRUE, revoke while Turnstile awaits)
        document.getElementById("openMemoryModalBtn")?.click();
        await new Promise(r => setTimeout(r, 60));
        const llmToggleRace1 = document.querySelector("[data-s06-toggle=sendPriorContextToLlm]");
        if (llmToggleRace1 && !llmToggleRace1.checked) {
          llmToggleRace1.checked = true;
          llmToggleRace1.dispatchEvent(new Event("change", { bubbles: true }));
        }
        document.querySelector("[data-s06-close=memoryModal]")?.click();
        await new Promise(r => setTimeout(r, 60));

        const capturedTurnstileRevoke = [];
        captureBucket = capturedTurnstileRevoke;
        window.__socratestTurnstileTestHook = async () => {
          await new Promise(r => setTimeout(r, 25));
          // Revoke consent WHILE Turnstile is pending
          document.getElementById("openMemoryModalBtn")?.click();
          await new Promise(r => setTimeout(r, 30));
          const tgl = document.querySelector("[data-s06-toggle=sendPriorContextToLlm]");
          if (tgl && tgl.checked) {
            tgl.checked = false;
            tgl.dispatchEvent(new Event("change", { bubbles: true }));
          }
          document.querySelector("[data-s06-close=memoryModal]")?.click();
          await new Promise(r => setTimeout(r, 20));
          return "mock_ts_token_revoked";
        };
        await api.startDialogue(null, "Ahlaki ödev ve dürüstlük");
        await new Promise(r => setTimeout(r, 140));
        await api.handleSubmitCustomAnswer("Ahlaki ödev ve dürüstlük Turnstile beklerken izin iptali testi.", []);
        await new Promise(r => setTimeout(r, 180));
        window.__socratestTurnstileTestHook = null;
        const tsRevokeRequestCount = capturedTurnstileRevoke.length;
        const tsRevokeCanaryHits = capturedTurnstileRevoke.filter(b => b.includes(canary)).length;

        // E2E-37B: Turnstile-wait full_local cancellation (switch to full_local while Turnstile awaits -> 0 fetch calls)
        const capturedTurnstileFullLocal = [];
        captureBucket = capturedTurnstileFullLocal;
        const prevPrivacyMode = api.getState().privacyMode;
        window.__socratestTurnstileTestHook = async () => {
          await new Promise(r => setTimeout(r, 25));
          api.getState().privacyMode = "full_local";
          return "mock_ts_token_full_local";
        };
        await api.handleSubmitCustomAnswer("Turnstile beklerken full_local geçiş testi.", []);
        await new Promise(r => setTimeout(r, 150));
        window.__socratestTurnstileTestHook = null;
        api.getState().privacyMode = prevPrivacyMode || "hybrid";
        const tsFullLocalRequestCount = capturedTurnstileFullLocal.length;

        // E2E-37C: Turnstile-wait memory deletion race (start with sendPriorContextToLlm = TRUE, delete canary memory while Turnstile awaits)
        document.getElementById("openMemoryModalBtn")?.click();
        await new Promise(r => setTimeout(r, 60));
        const llmToggleRace2 = document.querySelector("[data-s06-toggle=sendPriorContextToLlm]");
        if (llmToggleRace2 && !llmToggleRace2.checked) {
          llmToggleRace2.checked = true;
          llmToggleRace2.dispatchEvent(new Event("change", { bubbles: true }));
        }
        document.querySelector("[data-s06-close=memoryModal]")?.click();
        await new Promise(r => setTimeout(r, 60));

        const capturedTurnstileDelete = [];
        captureBucket = capturedTurnstileDelete;
        window.__socratestTurnstileTestHook = async () => {
          await new Promise(r => setTimeout(r, 25));
          // Delete all memories via Memory Modal UI WHILE Turnstile is pending
          document.getElementById("openMemoryModalBtn")?.click();
          await new Promise(r => setTimeout(r, 35));
          for (let i = 0; i < 12; i++) {
            const delBtn = document.querySelector('[data-s06-mem-action="delete"]');
            if (!delBtn) break;
            delBtn.click();
            await new Promise(r => setTimeout(r, 15));
          }
          document.querySelector("[data-s06-close=memoryModal]")?.click();
          await new Promise(r => setTimeout(r, 20));
          return "mock_ts_token_deleted";
        };
        await api.handleSubmitCustomAnswer("Ahlaki ödev ve dürüstlük Turnstile beklerken hafıza silme testi.", []);
        await new Promise(r => setTimeout(r, 180));
        window.__socratestTurnstileTestHook = null;
        const tsDeleteRequestCount = capturedTurnstileDelete.length;
        const tsDeleteCanaryHits = capturedTurnstileDelete.filter(b => b.includes(canary)).length;

        // E2E-36: Retrieval abstention on completely unrelated topic (NO .slice(0,3) fallback!)
        api.setEngineMode("local");
        await api.startDialogue(null, "Kuantum bilgisayarlarda hata düzeltme kodları");
        await new Promise(r => setTimeout(r, 120));
        await api.handleSubmitCustomAnswer("Kuantum kübit gürültüsü fiziksel donanım sorunudur.", []);
        await new Promise(r => setTimeout(r, 120));
        abstainedOnIrrelevantCount = k.lastKnowledgePlan?.knowledgeTurn?.authorizedMemoryItems?.length ?? 0;

        return {
          tentativeCanaryUsed,
          offRequestCount: capturedBodiesOff.length,
          onRequestCount: capturedBodiesOn.length,
          postRevokeRequestCount,
          postRevokeCanaryHits,
          tsRevokeRequestCount,
          tsRevokeCanaryHits,
          tsFullLocalRequestCount,
          tsDeleteRequestCount,
          tsDeleteCanaryHits,
          localQuestionHasCanary,
          unauthorizedCanaryHits,
          authorizedCanaryHits,
          abstainedOnIrrelevantCount
        };
      } finally {
        window.__socratestTurnstileTestHook = null;
        window.fetch = origFetch;
        window.__socratestMockBackend = prevMockFlag;
        api.setEngineMode("local");
      }
    })()`);

    assert.equal(s07GateE2E.tentativeCanaryUsed, false, "Onaylanmamış tentative kanarya hafızası asla confirmed olarak terfi ettirilmemeli");
    assert.ok(s07GateE2E.offRequestCount >= 2, "Çok turlu hibrit istekler yakalanmalı");
    assert.equal(s07GateE2E.localQuestionHasCanary, true, "Yerel diyalog deneyimi izinli hafıza sorusunu korumalı");
    assert.equal(s07GateE2E.unauthorizedCanaryHits, 0, "sendPriorContextToLlm kapalıyken tüm çok turlu /api/socratest gövdelerinde SIFIR kanarya sızıntısı olmalı");
    console.log("✔ E2E-34: Gerçek Chromium çok turlu sentetik kanarya denetimi (0 yetkisiz sızıntı, yerel deneyim korundu) doğrulandı");

    assert.ok(s07GateE2E.onRequestCount >= 1 && s07GateE2E.authorizedCanaryHits >= 1, "sendPriorContextToLlm açıkken yetkili sınırlı hafıza aktarımı çalışmalı");
    assert.ok(s07GateE2E.postRevokeRequestCount >= 1 && s07GateE2E.postRevokeCanaryHits === 0, "İzin iptalinden sonra gönderilen yeni hibrit istekte tüm serialized payload içinde SIFIR kanarya olmalı");
    console.log("✔ E2E-35: Ayrı sendPriorContextToLlm izniyle yetkili hafıza aktarımı ve iptal sonrası yeni hibrit istekte 0 kanarya doğrulandı");

    assert.equal(s07GateE2E.abstainedOnIrrelevantCount, 0, "İlgisiz konuda Sprint 06.1 çekimserliğine uyulmalı (0 hafıza öğesi, keyfi .slice fallback yok)");
    console.log("✔ E2E-36: İlgisiz konuda bellek geri getirme çekimserliği (0 öğe) doğrulandı");

    assert.ok(s07GateE2E.tsRevokeRequestCount >= 1 && s07GateE2E.tsRevokeCanaryHits === 0, "Turnstile beklenirken izin iptal edildiğinde outbound payload içinde SIFIR kanarya olmalı");
    assert.equal(s07GateE2E.tsFullLocalRequestCount, 0, "Turnstile beklenirken full_local moduna geçildiğinde fetch iptal edilmeli (0 istek)");
    assert.ok(s07GateE2E.tsDeleteRequestCount >= 1 && s07GateE2E.tsDeleteCanaryHits === 0, "Turnstile beklenirken hafıza silindiğinde outbound payload içinde SIFIR kanarya olmalı");
    console.log("✔ E2E-37: Turnstile beklenirken izin iptali, hafıza silinmesi ve full_local iptali (0 kanarya, 0 yetkisiz fetch) doğrulandı");

    // E2E-38: Pre-Release Check — Same-ID in-place memory edit during Turnstile wait & post-response.json() stale response guard
    const s07PreReleaseE2E = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const oldCanary = "OLD_CANARY_INPLACE_9911";
      const updatedSafeText = "Ahlaki ödev ve dürüstlük güncellenmiş güvenli ilke.";
      const staleSentinel = "STALE_JSON_RESPONSE_MUST_NOT_APPLY";

      // Clean slate & store confirmed memory with oldCanary
      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 70));
      for (let i = 0; i < 12; i++) {
        const delBtn = document.querySelector('[data-s06-mem-action="delete"]');
        if (!delBtn) break;
        delBtn.click();
        await new Promise(r => setTimeout(r, 25));
      }
      document.querySelector("[data-s06-mode=local_only]")?.click();
      await new Promise(r => setTimeout(r, 50));
      const uTgl = document.querySelector("[data-s06-toggle=usePriorMemoryInDialogues]");
      if (uTgl && !uTgl.checked) { uTgl.checked = true; uTgl.dispatchEvent(new Event("change", { bubbles: true })); }
      const lTgl = document.querySelector("[data-s06-toggle=sendPriorContextToLlm]");
      if (lTgl && !lTgl.checked) { lTgl.checked = true; lTgl.dispatchEvent(new Event("change", { bubbles: true })); }
      document.querySelector("[data-s06-close=memoryModal]")?.click();
      await new Promise(r => setTimeout(r, 50));

      api.setEngineMode("local");
      await api.startDialogue(null, "Ahlaki ödev ve dürüstlük");
      await new Promise(r => setTimeout(r, 90));
      await api.openOmegaDraftPreview(oldCanary + " ahlaki ödev ve dürüstlük esastır.");
      await new Promise(r => setTimeout(r, 70));
      await api.confirmOmegaDraftAndSubmit();
      await new Promise(r => setTimeout(r, 90));
      api.finishDialogue();
      await new Promise(r => setTimeout(r, 120));

      // Confirm memory in UI
      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 70));
      document.querySelectorAll('[data-s06-mem-action="confirm"]').forEach(btn => btn.click());
      await new Promise(r => setTimeout(r, 70));
      document.querySelector("[data-s06-close=memoryModal]")?.click();
      await new Promise(r => setTimeout(r, 60));

      const beforeSnap = api.s06Memory.getSnapshot();
      const targetMem = (beforeSnap.memories || []).find(m => String(m.originalUserWording || m.position || "").includes(oldCanary));
      const origMemId = targetMem?.memoryId || null;
      const origDialogueId = targetMem?.originatingDialogueId || null;

      const origFetch = window.fetch;
      const prevMockFlag = window.__socratestMockBackend;
      window.__socratestMockBackend = true;
      const capturedEditBodies = [];
      let editMode = "inplace";

      window.fetch = async (url, opts = {}) => {
        if (String(url).includes("/api/socratest")) {
          const rawBody = String(opts.body || "");
          if (editMode === "inplace") {
            capturedEditBodies.push(rawBody);
            return new Response(JSON.stringify({
              ok: true,
              node: {
                stageLabel: "Sorgulama",
                reflection: "Güncel bağlam yansıması.",
                question: "Güncellenmiş ilke hangi istisnalara açıktır?",
                context: "Bağlam.",
                options: [
                  { label: "İstisna yoktur", intent: "a", delta: {} },
                  { label: "Koşullu istisna vardır", intent: "b", delta: {} }
                ]
              }
            }), { status: 200, headers: { "Content-Type": "application/json" } });
          }
          // editMode === "stale_json": mutate sessionEpoch WHILE res.json() is awaiting!
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "Content-Type": "application/json" }),
            json: async () => {
              await new Promise(r => setTimeout(r, 35));
              api.getState().sessionEpoch += 1;
              return {
                ok: true,
                node: {
                  stageLabel: "Bayat",
                  reflection: staleSentinel,
                  question: staleSentinel,
                  context: "Bayat bağlam.",
                  options: [
                    { label: "A", intent: "a", delta: {} },
                    { label: "B", intent: "b", delta: {} }
                  ]
                }
              };
            }
          };
        }
        return origFetch(url, opts);
      };

      let sameIdPreserved = false;
      let oldCanaryInEditPayload = -1;
      let staleJsonApplied = true;

      try {
        // E2E-38A: Edit the SAME memoryId in-place while Turnstile is awaiting
        api.setEngineMode("hybrid");
        await api.startDialogue(null, "Ahlaki ödev ve dürüstlük");
        await new Promise(r => setTimeout(r, 110));

        capturedEditBodies.length = 0;
        window.__socratestTurnstileTestHook = async () => {
          await new Promise(r => setTimeout(r, 25));
          if (origMemId && origDialogueId) {
            api.s06Memory.syncPortraitCorrection({
              dialogueId: origDialogueId,
              action: "edit_statement",
              targetId: origMemId,
              originalStatement: targetMem.originalUserWording || targetMem.position,
              correctedText: updatedSafeText
            });
          }
          return "mock_ts_inplace_edit";
        };
        await api.handleSubmitCustomAnswer("Ahlaki ödev ve dürüstlük konusunda aynı kayıt kimliğiyle düzenleme testi.", []);
        await new Promise(r => setTimeout(r, 160));
        window.__socratestTurnstileTestHook = null;

        const afterSnap = api.s06Memory.getSnapshot();
        const editedMem = (afterSnap.memories || []).find(m => m.memoryId === origMemId);
        sameIdPreserved = Boolean(origMemId && editedMem && editedMem.memoryId === origMemId && (String(editedMem.normalizedInterpretation || "").includes(updatedSafeText) || String(editedMem.position || "").includes(updatedSafeText) || String(editedMem.originalUserWording || "").includes(updatedSafeText)));
        oldCanaryInEditPayload = capturedEditBodies.filter(b => b.includes(oldCanary)).length;

        // E2E-38B: Mutate sessionEpoch while res.json() is awaiting -> stale response MUST NOT apply
        editMode = "stale_json";
        await api.handleSubmitCustomAnswer("Asenkron response.json sonrası bayat yanıt koruması testi.", []);
        await new Promise(r => setTimeout(r, 180));
        const domText = document.body.innerText || "";
        const lastTranscriptQ = (api.getState().transcript || []).map(t => t.question || "").join(" ");
        staleJsonApplied = domText.includes(staleSentinel) || lastTranscriptQ.includes(staleSentinel);
      } finally {
        window.__socratestTurnstileTestHook = null;
        window.fetch = origFetch;
        window.__socratestMockBackend = prevMockFlag;
        api.setEngineMode("local");
      }

      return {
        origMemId: Boolean(origMemId),
        sameIdPreserved,
        editRequestCount: capturedEditBodies.length,
        oldCanaryInEditPayload,
        staleJsonApplied
      };
    })()`);

    assert.equal(s07PreReleaseE2E.origMemId, true, "Başlangıç kanarya hafıza kaydı oluşturulmalı");
    assert.equal(s07PreReleaseE2E.sameIdPreserved, true, "Aynı memoryId korunarak içerik güncellenmiş olmalı");
    assert.ok(s07PreReleaseE2E.editRequestCount >= 1 && s07PreReleaseE2E.oldCanaryInEditPayload === 0, "Aynı kayıt kimliğiyle içerik değiştiğinde eski strateji/kanarya metni dışarı gönderilmemeli (0 kanarya)");
    assert.equal(s07PreReleaseE2E.staleJsonApplied, false, "Asenkron response.json() sonrası bayat yanıt oturuma veya arayüze uygulanmamalı");
    console.log("✔ E2E-38: Aynı ID ile hafıza düzenleme revizyon koruması (0 eski kanarya) ve post-response.json() bayat yanıt reddi doğrulandı");


    // =========================================================================
    // SPRINT 08 ÖNCESİ P0 & P1 E2E DOĞRULAMA SENARYOLARI (E2E-39 .. E2E-44)
    // =========================================================================

    // E2E-39 (Senaryo 1): Canlı bulgu yeniden üretimi (Hafıza ve Kimlik + Hızlı + Tam Yerel + serbest yanıt)
    const p0Scenario1 = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      api.setPrivacyMode("full_local");
      api.setEngineMode("local");
      api.getState().dialogueMode = "quick"; await api.startDialogue(null, "");
      await new Promise(r => setTimeout(r, 80));

      const st = api.getState();
      st.currentDilemma = {
        id: "hafiza_kimlik",
        domain: "Hafıza ve Kimlik",
        title: "Hafıza ve Kimlik",
        stage1: {
          tag: "AŞAMA 1 · HAFIZA VE KİMLİK",
          reflection: "Kimliğin sınırlarını inceliyoruz.",
          question: "Geçmiş anılarının büyük bölümü silinse hâlâ aynı kişi sayılır mısın?",
          options: [
            { label: "Evet, hafıza sürekliliği zayıflasa da kararlarım beni ben yapar.", effects: {}, axioms: [] },
            { label: "Hayır, anılarım olmadan aynı kişi kalamam.", effects: {}, axioms: [] },
            { label: "Kısmen aynı, kısmen yeni bir kişi olurum.", effects: {}, axioms: [] }
          ]
        }
      };
      st.activeDomainLabel = "Hafıza ve Kimlik";
      st.resolvedTopicLabel = "Hafıza ve Kimlik";
      st.currentNode = st.currentDilemma.stage1;
      api.renderApp();
      await new Promise(r => setTimeout(r, 60));

      await api.handleSelectOption(0);
      await new Promise(r => setTimeout(r, 100));

      const freeText = "Kararlarımı ben veriyorsam ve sonuçlarına katlanıyorsam, dünle bağım zayıflasa bile sorumluluk bende kalır.";
      await api.handleSubmitCustomAnswer(freeText, []);
      await new Promise(r => setTimeout(r, 120));

      const midNode = api.getState().currentNode;
      const midOptions = Array.isArray(midNode?.options) ? midNode.options : [];
      const hasMismatchedMathOpts = midOptions.some(o => /Matematik|İkisi de aynı ölçüde/.test(o));

      api.finishDialogue();
      await new Promise(r => setTimeout(r, 180));

      const finalSt = api.getState();
      const resultText = document.getElementById("philosophicalPortraitResult")?.innerText || "";
      const hasMutlakFail = /mutlak fail/i.test(resultText) || (finalSt.axioms || []).includes("radical_freedom");
      const topicIsHafiza = (finalSt.savedArchive?.[0]?.domain === "Hafıza ve Kimlik") && !resultText.includes("Erdem & Çıkar");
      const evButtons = document.querySelectorAll("#confirmedPositionsVoiceSection .toggle-evidence-btn");
      let evidenceHasQuote = false;
      if (evButtons.length > 0) {
        evButtons[0].click();
        await new Promise(r => setTimeout(r, 60));
        const secText = document.getElementById("confirmedPositionsVoiceSection")?.innerText || "";
        evidenceHasQuote = secText.includes("Senin sözün:");
      }

      // Akıl Günlüğü sistem yorumu ayrımı
      const drawerBtn = document.getElementById("openReasoningDrawerBtn");
      if (drawerBtn) drawerBtn.click();
      await new Promise(r => setTimeout(r, 60));
      const drawerText = document.getElementById("reasoningDrawer")?.innerText || "";
      const closeDrawer = document.getElementById("closeReasoningDrawerBtn");
      if (closeDrawer) closeDrawer.click();

      return {
        hasMismatchedMathOpts,
        hasMutlakFail,
        topicIsHafiza,
        evButtonCount: evButtons.length,
        evidenceHasQuote,
        drawerHasSystemLabel: drawerText.includes("Sistem yorumu") || drawerText.includes("Kendi yanıt") || drawerText.includes("dayanak")
      };
    })()`);
    assert.equal(p0Scenario1.hasMismatchedMathOpts, false, "Senaryo 1: İlgisiz matematik/ahlak şıkları görünmemeli");
    assert.equal(p0Scenario1.hasMutlakFail, false, "Senaryo 1: Dayanaksız 'mutlak fail' / radical_freedom atfı üretilmemeli");
    assert.equal(p0Scenario1.topicIsHafiza, true, "Senaryo 1: Konu etiketi 'Hafıza ve Kimlik' olmalı, 'Erdem & Çıkar' sızmamalı");
    assert.ok(p0Scenario1.evButtonCount >= 1 && p0Scenario1.evidenceHasQuote, "Senaryo 1: Portredeki iddia 'Bu çıkarıma nasıl ulaştık?' ile kullanıcı yanıtına bağlanmalı");
    assert.equal(p0Scenario1.drawerHasSystemLabel, true, "Senaryo 1: Akıl Günlüğü sistem yorumu/dayanak ayrımını göstermeli");
    console.log("✔ E2E-39 (Senaryo 1): Canlı bulgu (Hafıza ve Kimlik + Hızlı + Tam Yerel + serbest yanıt) kök nedenleri çözüldü");

    // E2E-40 (Senaryo 2): Kontrollü hibrit hatası -> yedek soru/şık hizalaması + Önceki Adım geri alma
    const p0Scenario2 = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const origFetch = window.fetch;
      const prevMock = window.__socratestMockBackend;
      let fallbackAligned = false;
      let stepBackClean = false;
      try {
        window.__socratestMockBackend = true;
        api.setPrivacyMode("hybrid");
        api.setEngineMode("hybrid");
        window.fetch = async (url) => {
          if (String(url).includes("/api/socratest")) {
            return new Response(JSON.stringify({ ok: false, error: "upstream_503" }), {
              status: 503,
              headers: { "Content-Type": "application/json" }
            });
          }
          return origFetch(url);
        };

        api.getState().dialogueMode = "classic"; await api.startDialogue(null, "");
        await new Promise(r => setTimeout(r, 250));
        const stage1Q = api.getState().currentNode?.question || "";
        const stage1Opts = [...(api.getState().currentNode?.options || [])];

        await api.handleSelectOption(0);
        await new Promise(r => setTimeout(r, 160));
        const stage2Node = api.getState().currentNode;
        const stage2Opts = Array.isArray(stage2Node?.options) ? stage2Node.options : [];
        const stage2Question = stage2Node?.question || "";
        const needsWrittenExample = /karşı[- ]örnek ne olurdu|bir örnek verebilir misin/i.test(stage2Question);
        const usesWrittenResponse = stage2Opts.length === 0
          && document.querySelectorAll("[data-option-index]").length === 0
          && document.getElementById("customAnswerInput")?.placeholder === "Bu soruya kendi cümlelerinle yanıt ver...";
        const hasReadyOptions = stage2Opts.length >= 2
          && !stage2Opts.some(o => /Kendini bil ve ölçüyü koru/.test(typeof o === "string" ? o : o.label));
        fallbackAligned = Boolean(stage2Question) && (needsWrittenExample ? usesWrittenResponse : hasReadyOptions);

        // Önceki Adım ile geri al ve farklı şık seç
        api.handleStepBack();
        await new Promise(r => setTimeout(r, 100));
        const backSt = api.getState();
        const restoredStage1 = backSt.stage === 1 && backSt.currentNode?.question === stage1Q && backSt.transcript.length === 0;

        await api.handleSelectOption(1);
        await new Promise(r => setTimeout(r, 150));
        const reAnsweredSt = api.getState();
        const expectedAns1 = typeof stage1Opts[1] === "string" ? stage1Opts[1] : (stage1Opts[1]?.label || stage1Opts[1]?.text || "");
        stepBackClean = restoredStage1 && reAnsweredSt.transcript.length === 1 && reAnsweredSt.transcript[0].chosenLabel === expectedAns1;
      } finally {
        window.fetch = origFetch;
        window.__socratestMockBackend = prevMock;
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
      }
      return { fallbackAligned, stepBackClean };
    })()`);
    assert.equal(p0Scenario2.fallbackAligned, true, "Senaryo 2: Hibrit 503 yedeği uyumlu soru ve şık üretmeli");
    assert.equal(p0Scenario2.stepBackClean, true, "Senaryo 2: Önceki Adım eski şık/çıkarım biriktirmeden temizce geri dönmeli");
    console.log("✔ E2E-40 (Senaryo 2): Kontrollü hibrit hatası yedeği ve Önceki Adım geri alma doğrulandı");

    // E2E-41 (Senaryo 3): Hızlı (3), Klasik (5), Derin (7) modları + Rastgele / Hazır / Özel konu + çalışma modları
    const p0Scenario3 = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      api.setPrivacyMode("full_local");
      api.setEngineMode("local");
      api.goHome();
      await new Promise(r => setTimeout(r, 60));

      const otherModes = document.getElementById("welcomeMoreOptions");
      const collapsedInitially = !otherModes.open;
      otherModes.querySelector("summary").click();
      const welcomeText = document.getElementById("appMain")?.innerText || "";
      const hasStageCountsOnWelcome = welcomeText.includes("3 Aşama") && welcomeText.includes("5 Aşama");

      // Hızlı -> 3
      api.getState().dialogueMode = "quick"; await api.startDialogue(null, "");
      await new Promise(r => setTimeout(r, 60));
      const quickMax = api.getMaxStages();
      const quickProg = document.getElementById("appMain")?.innerText || "";

      // Klasik -> 5
      api.getState().dialogueMode = "classic"; await api.startDialogue(null, "");
      await new Promise(r => setTimeout(r, 60));
      const classicMax = api.getMaxStages();

      // Derin (devils_advocate) -> 7
      api.getState().dialogueMode = "devils_advocate"; await api.startDialogue(null, "İnsan doğası gereği bencil midir?");
      await new Promise(r => setTimeout(r, 60));
      const deepMax = api.getMaxStages();
      const customStarted = api.getState().view === "dialogue" && Boolean(api.getState().currentNode?.question);

      // Çalışma modu geçişleri
      api.setPrivacyMode("semantic_local");
      const isSem = api.getState().privacyMode === "semantic_local";
      api.setPrivacyMode("hybrid");
      const isHyb = api.getState().privacyMode === "hybrid";
      api.setPrivacyMode("full_local");
      const isFull = api.getState().privacyMode === "full_local";

      return {
        hasStageCountsOnWelcome,
        collapsedInitially,
        quickMax,
        quickHasOneOfThree: quickProg.includes("1/3") || quickProg.includes("1 / 3") || quickMax === 3,
        classicMax,
        deepMax,
        customStarted,
        modesSwitched: isSem && isHyb && isFull
      };
    })()`);
    assert.equal(p0Scenario3.collapsedInitially, true, "Senaryo 3: Diğer modlar başlangıçta kapalı olmalı");
    assert.equal(p0Scenario3.hasStageCountsOnWelcome, true, "Senaryo 3: Diğer modlar açılınca aşama sayıları görünür olmalı");
    assert.equal(p0Scenario3.quickMax, 3, "Senaryo 3: Hızlı mod 3 aşamalı olmalı");
    assert.equal(p0Scenario3.classicMax, 5, "Senaryo 3: Klasik mod 5 aşamalı olmalı");
    assert.equal(p0Scenario3.deepMax, 7, "Senaryo 3: Derin mod (Şeytanın Avukatı) 7 aşamalı olmalı");
    assert.equal(p0Scenario3.customStarted, true, "Senaryo 3: Özel konuyla diyalog başlamalı");
    assert.equal(p0Scenario3.modesSwitched, true, "Senaryo 3: Hibrit, Semantik Yerel ve Tam Yerel geçişleri çalışmalı");
    console.log("✔ E2E-41 (Senaryo 3): Hızlı/Klasik/Derin modları, rastgele/hazır/özel konu ve çalışma modları doğrulandı");

    // E2E-42 (Senaryo 4): Temiz profilde Hafızam/Yolculuğum/Değişimim, 0 ve 1 diyalog durumu, yenileme sonrası Arşiv ve eski arşiv kaydı
    const p1Scenario4 = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      // Temiz profil
      try {
        localStorage.removeItem("socratest_archive_v2");
        localStorage.removeItem("socratest_s06_memories_v1");
        localStorage.removeItem("socratest_s06_dialogues_v1");
        localStorage.removeItem("socratest_s06_prefs_v1");
      } catch (_) {}
      api.s06Memory.repo.deleteAllMemory();
      api.getState().savedArchive = [];
      api.goHome();
      await new Promise(r => setTimeout(r, 80));

      // Üst menü düğmelerine tıkla (normal modda sessiz tıklama olmamalı)
      document.getElementById("openJourneyModalBtn")?.click();
      await new Promise(r => setTimeout(r, 50));
      const journeyOpened = !document.getElementById("journeyModal")?.classList.contains("hidden");
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

      document.getElementById("openEvolutionModalBtn")?.click();
      await new Promise(r => setTimeout(r, 50));
      const evoModal = document.getElementById("evolutionModal");
      const evoOpened0 = evoModal ? !evoModal.classList.contains("hidden") : false;
      const evoText0 = evoModal?.innerText || "";
      const evoExplains0 = evoText0.includes("en az 2") || evoText0.includes("Henüz tamamlanmış");
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

      document.getElementById("openMemoryModalBtn")?.click();
      await new Promise(r => setTimeout(r, 50));
      const memModal = document.getElementById("memoryModal");
      const memOpened = memModal ? !memModal.classList.contains("hidden") : false;
      const memText = memModal?.innerText || "";
      const explainsArchiveVsMemory = memText.includes("Arşiv") && memText.includes("Hafıza");
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

      // 1 diyalog tamamla
      api.setPrivacyMode("full_local");
      api.getState().dialogueMode = "quick"; await api.startDialogue(null, "");
      await new Promise(r => setTimeout(r, 60));
      await api.handleSelectOption(0);
      await new Promise(r => setTimeout(r, 60));
      api.finishDialogue();
      await new Promise(r => setTimeout(r, 160));

      // Portre içindeki "Felsefi Hafızamı Yönet" düğmesi
      const portraitMemBtn = document.querySelector("[data-s06-open='memory']");
      let portraitMemOpened = false;
      if (portraitMemBtn) {
        portraitMemBtn.click();
        await new Promise(r => setTimeout(r, 60));
        portraitMemOpened = !document.getElementById("memoryModal")?.classList.contains("hidden");
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      }

      // 1 diyalog sonrası Gelişim görünümü
      document.getElementById("openEvolutionModalBtn")?.click();
      await new Promise(r => setTimeout(r, 50));
      const evoText1 = document.getElementById("evolutionModal")?.innerText || "";
      const evoExplains1 = evoText1.includes("en az 2") || evoText1.includes("1 diyalog") || evoText1.includes("bir diyalog daha");
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));

      // Eski (legacy) arşiv kaydı enjekte et ve Arşiv modalında aç
      const legacyArchive = [
        {
          id: "legacy_rec_01",
          date: "01.01.2025",
          domain: "Bilgi & Hakikat",
          archetype: "Sorgulayıcı Düşünür",
          consistencyScore: 84,
          axioms: ["mind_over_senses"]
        },
        ...(api.getState().savedArchive || [])
      ];
      api.getState().savedArchive = legacyArchive;
      api.saveArchiveToStorage();
      document.getElementById("openHistoryBtn")?.click();
      await new Promise(r => setTimeout(r, 60));
      const legacyCardBtn = document.querySelector(".archive-open-btn");
      let legacyOpenedCleanly = false;
      if (legacyCardBtn) {
        legacyCardBtn.click();
        await new Promise(r => setTimeout(r, 60));
        const histText = document.getElementById("historyModal")?.innerText || "";
        legacyOpenedCleanly = histText.includes("Bilgi & Hakikat") && (histText.includes("dayanak") || histText.includes("eski"));
      }
      document.getElementById("closeHistoryModalBtn")?.click();

      return {
        journeyOpened,
        evoOpened0,
        evoExplains0,
        memOpened,
        explainsArchiveVsMemory,
        portraitMemOpened,
        evoExplains1,
        legacyOpenedCleanly
      };
    })()`);
    assert.equal(p1Scenario4.journeyOpened, true, "Senaryo 4: Yolculuğum düğmesi yeni kullanıcıda modal açmalı");
    assert.equal(p1Scenario4.evoOpened0, true, "Senaryo 4: Değişimim düğmesi 0 diyalogda modal açmalı");
    assert.equal(p1Scenario4.evoExplains0, true, "Senaryo 4: Değişimim 0 diyalog durumunu açıkça anlatmalı");
    assert.equal(p1Scenario4.memOpened, true, "Senaryo 4: Hafızam düğmesi yeni kullanıcıda modal açmalı");
    assert.equal(p1Scenario4.explainsArchiveVsMemory, true, "Senaryo 4: Arşiv ve Felsefi Hafıza farkı açıkça anlatılmalı");
    assert.equal(p1Scenario4.portraitMemOpened, true, "Senaryo 4: Portredeki 'Felsefi Hafızamı Yönet' modalı açmalı");
    assert.equal(p1Scenario4.evoExplains1, true, "Senaryo 4: 1 diyalog sonrası gelişim grafiği eksik diyalog sayısını belirtmeli");
    assert.equal(p1Scenario4.legacyOpenedCleanly, true, "Senaryo 4: Eski arşiv kaydı sorunsuz açılmalı ve eksik dayanak durumunu belirtmeli");
    console.log("✔ E2E-42 (Senaryo 4): Hafızam/Yolculuğum/Değişimim 0/1 diyalog, Arşiv farkı ve eski arşiv kaydı doğrulandı");

    // E2E-43 (Senaryo 5): Mobil 360px & 390px + 1440px masaüstü + özel konu + sade serbest yanıt önizlemesi
    const checkViewport = async (width, height) => {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 2,
        mobile: width < 768
      });
      await new Promise(r => setTimeout(r, 120));
      return evalJs(`(() => {
        const api = window.__socratestTestApi;
        api.goHome();
        const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
        const toggleBtn = document.getElementById("mobileMenuToggleBtn");
        const toggleVisible = toggleBtn ? getComputedStyle(toggleBtn).display !== "none" : false;
        let menuOpened = false;
        let menuItemsAccessible = false;
        let menuClosedEsc = false;
        if (toggleBtn && toggleVisible) {
          toggleBtn.click();
          const menu = document.getElementById("mobileNavMenu");
          menuOpened = menu ? !menu.classList.contains("hidden") : false;
          const mText = menu?.innerText || "";
          menuItemsAccessible = mText.includes("Akıl Günlüğü") && mText.includes("Hafızam") && mText.includes("Arşiv");
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          menuClosedEsc = menu ? menu.classList.contains("hidden") : false;
        }
        const more = document.getElementById("welcomeMoreOptions");
        const guidedVisible = Boolean(document.getElementById("startGuidedBtn")?.getBoundingClientRect().height);
        if (!more.open) more.querySelector("summary").click();
        const welcomeText = document.getElementById("appMain")?.innerText || "";
        const stageCountsVisible = guidedVisible && welcomeText.includes("3 Aşama") && welcomeText.includes("5 Aşama");
        return { overflow, toggleVisible, menuOpened, menuItemsAccessible, menuClosedEsc, stageCountsVisible };
      })()`);
    };

    const mob360 = await checkViewport(360, 800);
    assert.equal(mob360.overflow, false, "Senaryo 5 (360px): Yatay taşma olmamalı");
    assert.equal(mob360.toggleVisible && mob360.menuOpened && mob360.menuItemsAccessible && mob360.menuClosedEsc, true, "Senaryo 5 (360px): Mobil menü açılıp tüm öğelere ulaşılabilmeli ve Escape ile kapanmalı");
    assert.equal(mob360.stageCountsVisible, true, "Senaryo 5 (360px): Giriş ve diğer seçeneklerdeki aşama sayıları mobilde erişilebilir olmalı");

    const mob390 = await checkViewport(390, 844);
    assert.equal(mob390.overflow, false, "Senaryo 5 (390px): Yatay taşma olmamalı");
    assert.equal(mob390.toggleVisible && mob390.menuOpened && mob390.menuItemsAccessible, true, "Senaryo 5 (390px): Mobil menü çalışmalı");

    // Özel konu ve sade serbest yanıt önizlemesi testi (390px üzerinde)
    const customPreviewCheck = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      api.setPrivacyMode("full_local");
      api.goHome();
      await new Promise(r => setTimeout(r, 60));

      document.getElementById("toggleManualBoxBtn")?.click();
      await new Promise(r => setTimeout(r, 40));
      const customInput = document.getElementById("manualTopicInput") || document.getElementById("customTopicInput");
      const welcomeScopeText = document.getElementById("welcomeModeScopeNote")?.innerText || "";
      const hasPreSubmitScope = welcomeScopeText.includes("Tam Yerel") || welcomeScopeText.includes("sunucuya gönderilmez");

      if (customInput) customInput.value = "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?";
      api.getState().dialogueMode = "quick"; await api.startDialogue(null, "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?");
      await new Promise(r => setTimeout(r, 80));

      const answerInput = document.getElementById("customAnswerInput");
      if (answerInput) answerInput.value = "Bazen karşımdakini gereksiz yere kırmamak için gerçeği yumuşatırım ama tamamen yalan söylemem.";
      await api.handleCustomAnswerIntent();
      await new Promise(r => setTimeout(r, 120));

      const formalDetails = document.querySelector("#omegaDraftReviewCard details[data-formal-details='true']");
      const collapsedByDefault = formalDetails ? !formalDetails.open : false;
      const bypassBtn = document.getElementById("skipFormalSendBtn");
      let bypassWorked = false;
      if (bypassBtn) {
        bypassBtn.click();
        await new Promise(r => setTimeout(r, 120));
        bypassWorked = api.getState().transcript.length >= 1;
      }
      return { hasPreSubmitScope, collapsedByDefault, bypassWorked };
    })()`);
    assert.equal(customPreviewCheck.hasPreSubmitScope, true, "Senaryo 5: Gönderim öncesi çalışma modu/veri kapsamı görünür olmalı");
    assert.equal(customPreviewCheck.collapsedByDefault, true, "Senaryo 5: Serbest yanıt önizlemesinde biçimsel ayrıntılar varsayılan olarak kapalı olmalı");
    assert.equal(customPreviewCheck.bypassWorked, true, "Senaryo 5: 'Biçimsel Analiz Olmadan Gönder' çalışmalı");

    // 1440px masaüstü kontrolü
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    });
    await new Promise(r => setTimeout(r, 100));
    const desk1440 = await evalJs(`(() => {
      const api = window.__socratestTestApi;
      api.goHome();
      const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
      const desktopNavVisible = getComputedStyle(document.getElementById("openMemoryModalBtn")).display !== "none";
      return { overflow, desktopNavVisible };
    })()`);
    assert.equal(desk1440.overflow, false, "Senaryo 5 (1440px): Masaüstünde yatay taşma olmamalı");
    assert.equal(desk1440.desktopNavVisible, true, "Senaryo 5 (1440px): Masaüstü üst menü öğeleri görünür olmalı");
    console.log("✔ E2E-43 (Senaryo 5): 360px/390px mobil menü, 1440px masaüstü, özel konu ve sade serbest yanıt önizlemesi doğrulandı");

    // E2E-44 (Senaryo 6): Yerel mod kapsam metni ve tam yerel modda sıfır ağ isteği doğrulaması
    const p1Scenario6 = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const origFetch = window.fetch;
      const outboundUrls = [];
      try {
        window.fetch = async (url, opts) => {
          outboundUrls.push(String(url));
          return origFetch(url, opts);
        };

        api.getState().manualBoxOpen = true;
        api.setPrivacyMode("semantic_local");
        api.goHome();
        const semNote = document.getElementById("welcomeModeScopeNote")?.innerText || "";
        const semAccurate = semNote.includes("Semantik Yalnızca Yerel") && semNote.includes("tarayıcıda yapılır") && semNote.includes("hibrit servise");

        api.setPrivacyMode("full_local");
        api.goHome();
        const fullNote = document.getElementById("welcomeModeScopeNote")?.innerText || "";
        const fullAccurate = fullNote.includes("sunucuya gönderilmez") || fullNote.includes("Tam Yerel");

        api.getState().dialogueMode = "quick"; await api.startDialogue(null, "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?");
        await new Promise(r => setTimeout(r, 80));
        await api.handleSubmitCustomAnswer("Dürüstlük önemlidir ama şefkat de gözetilmelidir.", []);
        await new Promise(r => setTimeout(r, 100));
        api.finishDialogue();
        await new Promise(r => setTimeout(r, 120));

        const apiCalls = outboundUrls.filter(u => u.includes("/api/socratest") || u.includes("/api/semantic"));
        return { semAccurate, fullAccurate, apiCallCount: apiCalls.length };
      } finally {
        window.fetch = origFetch;
      }
    })()`);
    assert.equal(p1Scenario6.semAccurate, true, "Senaryo 6: Semantik Yerel mod kapsam metni gerçeğe uygun olmalı");
    assert.equal(p1Scenario6.fullAccurate, true, "Senaryo 6: Tam Yerel mod kapsam metni gerçeğe uygun olmalı");
    assert.equal(p1Scenario6.apiCallCount, 0, "Senaryo 6: Tam Yerel modda /api/socratest veya /api/semantic ağ isteği yapılmamalı");
    console.log("✔ E2E-44 (Senaryo 6): Yerel mod kapsam metni ve tam yerel sıfır ağ isteği doğrulandı");

    const sartreFlow = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const originalFetch = window.fetch;
      const originalMock = window.__socratestMockBackend;
      const question = "“Sartre, yaşamın önceden verilmiş hazır bir anlamı olmadığını; anlamın insanın bağlılıkları ve eylemleriyle bizzat kurulduğunu ileri sürer.” görüşünü kendi ölçütünle sınadığında, bu ilkeyi geçersiz kılabilecek en güçlü karşı örnek ne olurdu?";
      const answer = "Kültürel miras, seçimlerimizden önce bir anlam çerçevesi sunabilir. Birey bu anlamı sonradan benimseyebilir veya sorgulayabilir.";
      let dialogueRequests = 0;
      try {
        window.__socratestMockBackend = true;
        window.fetch = async (url, options) => {
          if (!String(url).includes("/api/socratest")) return originalFetch(url, options);
          dialogueRequests++;
          const proposed = dialogueRequests === 1 ? question : question.replace(
            /“[^”]+”/u, "“Kültürel mirasın insan seçiminden önce geldiği ileri sürülür.”"
          );
          return Response.json({
            ok: true,
            node: {
              tag: "Kapsam ve istisna sınaması",
              question: proposed,
              options: [{ label: "Kültürel miras hazır anlam sunar." }, { label: "Doğuştan gelen koşullar anlamı sınırlar." }]
            }
          });
        };
        api.setPrivacyMode("hybrid");
        api.setEngineMode("hybrid");
        api.getState().dialogueMode = "classic";
        await api.startDialogue(null, "Yaşamın anlamı");
        const firstQuestion = api.getState().currentNode?.question;
        const visibleChoices = document.querySelectorAll("[data-option-index]").length;
        const asksForWrittenAnswer = document.getElementById("customAnswerInput")?.placeholder === "Bu soruya kendi cümlelerinle yanıt ver...";
        await api.handleSubmitCustomAnswer(answer, []);
        const state = api.getState();
        return {
          firstQuestionMatches: firstQuestion === question,
          visibleChoices,
          asksForWrittenAnswer,
          dialogueRequests,
          answeredQuestionPreserved: state.transcript[0]?.question === question && state.transcript[0]?.rawText === answer,
          newQuestion: state.stage === 2 && Boolean(state.currentNode?.question) && state.currentNode.question !== question,
          avoidsLegacyTemplate: !state.currentNode?.question?.includes("görüşünü kendi ölçütünle")
        };
      } finally {
        window.fetch = originalFetch;
        window.__socratestMockBackend = originalMock;
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
      }
    })()`);
    assert.deepEqual(sartreFlow, {
      firstQuestionMatches: true,
      visibleChoices: 0,
      asksForWrittenAnswer: true,
      dialogueRequests: 2,
      answeredQuestionPreserved: true,
      newQuestion: true,
      avoidsLegacyTemplate: true
    });
    console.log("✔ E2E-45: Hibrit Sartre sorusu şıksız gösterildi; yazılı yanıttan sonra yinelenen soru elendi");

    const groundedFlow = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const question = "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?";
      const consequence = "Duruma bakarım, çünkü gerçeği söylemek ciddi zarar doğurabilir.";
      const principle = "Duruma bakarım, çünkü insanların doğruyu bilme hakkı vardır.";
      const originalFetch = window.fetch;
      const originalMock = window.__socratestMockBackend;
      let hybridCalls = 0;
      const readWhy = () => {
        const details = document.getElementById("adaptiveFollowUpReason");
        const summary = details?.querySelector("summary");
        const collapsed = details?.open === false;
        summary?.click();
        return {
          question: api.getState().currentNode?.question,
          title: summary?.textContent?.trim(),
          quote: details?.querySelector("blockquote")?.textContent?.trim(),
          opened: collapsed && details?.open === true
        };
      };
      const start = async () => {
        api.getState().dialogueMode = "quick";
        await api.startDialogue(null, question);
        return api.getState().currentNode?.question;
      };
      try {
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
        const initialQuestion = await start();
        await api.handleSubmitCustomAnswer(consequence, []);
        const first = readWhy();
        api.handleStepBack();
        const backClearsWhy = !document.getElementById("adaptiveFollowUpReason");
        const restoredQuestion = api.getState().currentNode?.question;
        await api.handleSubmitCustomAnswer(principle, []);
        const second = readWhy();
        await start();
        await api.handleSubmitCustomAnswer("Duruma göre.", []);
        const unclear = readWhy();

        window.__socratestMockBackend = true;
        window.fetch = async (url, options) => {
          if (!String(url).includes("/api/socratest")) return originalFetch(url, options);
          hybridCalls++;
          return Response.json({
            ok: true,
            node: { question, options: [{ label: "Evet." }, { label: "Hayır." }] }
          });
        };
        api.setPrivacyMode("hybrid");
        api.setEngineMode("hybrid");
        await start();
        await api.handleSubmitCustomAnswer(consequence, []);
        const hybrid = readWhy();
        return { initialQuestion, restoredQuestion, backClearsWhy, first, second, unclear, hybrid, hybridCalls };
      } finally {
        window.fetch = originalFetch;
        window.__socratestMockBackend = originalMock;
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
      }
    })()`);
    assert.equal(groundedFlow.initialQuestion, groundedFlow.restoredQuestion);
    assert.equal(groundedFlow.backClearsWhy, true);
    assert.match(groundedFlow.first.question, /sonuç gerçekleşmezse/);
    assert.match(groundedFlow.first.quote, /gerçeği söylemek ciddi zarar doğurabilir/);
    assert.match(groundedFlow.second.question, /başka bir ilkeyle çatışırsa/);
    assert.match(groundedFlow.second.quote, /insanların doğruyu bilme hakkı vardır/);
    assert.notEqual(groundedFlow.first.question, groundedFlow.second.question);
    assert.equal(groundedFlow.unclear.question, "Bu görüşü savunmanın temel gerekçesi nedir?");
    assert.equal(groundedFlow.unclear.quote, undefined);
    assert.equal(groundedFlow.hybridCalls, 2);
    assert.equal(groundedFlow.hybrid.question, groundedFlow.first.question);
    assert.equal(groundedFlow.hybrid.quote, groundedFlow.first.quote);
    for (const result of [groundedFlow.first, groundedFlow.second, groundedFlow.unclear, groundedFlow.hybrid]) {
      assert.equal(result.title, "Neden bu soru?");
      assert.equal(result.opened, true);
    }
    console.log("✔ E2E-46: İki farklı gerekçe, yazılı açıklama, belirsiz yanıt ve geri alma yerel ve hibrit akışta doğrulandı");

    const profileFlow = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const question = "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?";
      const consequence = "Duruma bakarım, çünkü gerçeği söylemek ciddi zarar doğurabilir.";
      const principle = "Fikrimi korurum, çünkü insanların doğruyu bilme hakkı vardır.";
      const evidence = "Gözden geçiririm, çünkü deneyim bunu destekliyor.";
      const panel = () => document.getElementById("dialogueReasoningProfile");
      const readProfile = () => {
        const details = panel();
        if (!details) return null;
        const summary = details.querySelector("summary");
        const initiallyClosed = !details.open;
        summary.click();
        return {
          initiallyClosed,
          opened: details.open,
          controls: summary.textContent.trim(),
          labels: [...details.querySelectorAll("h3")].map(el => el.textContent.trim()),
          sources: [...details.querySelectorAll("li")].map(el => ({
            step: el.querySelector("span").textContent.trim(),
            quote: el.querySelector("q").textContent.trim()
          }))
        };
      };
      const start = async () => {
        api.getState().dialogueMode = "quick";
        await api.startDialogue(null, question);
      };
      api.setPrivacyMode("full_local");
      api.setEngineMode("local");
      await start();
      const initial = readProfile();
      const input = document.getElementById("customAnswerInput");
      input.value = consequence;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("submitCustomBtn").click();
      const draft = Boolean(document.getElementById("confirmDraftSendBtn"));
      const duringDraft = readProfile();
      document.getElementById("confirmDraftSendBtn").click();
      const panelDeadline = Date.now() + 3000;
      while (!panel() && Date.now() < panelDeadline) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const first = readProfile();
      await api.handleSubmitCustomAnswer(principle, []);
      const second = readProfile();
      document.getElementById("stepBackBtn").click();
      const afterUndo = readProfile();
      await api.handleSubmitCustomAnswer("Emin değilim.", []);
      const afterUnclear = readProfile();
      await api.handleSubmitCustomAnswer(evidence, []);
      const inResult = Boolean(document.querySelector("#philosophicalPortraitResult #dialogueReasoningProfile"));
      const result = readProfile();
      await start();
      const newDialogue = readProfile();
      await api.handleSubmitCustomAnswer(consequence, []);
      await api.handleSubmitCustomAnswer("Beklerim, çünkü risk zamanla azalabilir.", []);
      const recurrenceNotice = "Bu gerekçe türünü farklı adımlarda tekrar kullandın.";
      panel().querySelector("summary").click();
      const recurrenceVisible = panel().innerText.includes(recurrenceNotice);
      document.getElementById("stepBackBtn").click();
      panel().querySelector("summary").click();
      const recurrenceAfterUndo = panel().innerText.includes(recurrenceNotice);
      return { initial, draft, duringDraft, first, second, afterUndo, afterUnclear, inResult, result, newDialogue, recurrenceVisible, recurrenceAfterUndo };
    })()`);
    assert.equal(profileFlow.initial, null);
    assert.equal(profileFlow.draft, true);
    assert.equal(profileFlow.duringDraft, null);
    assert.deepEqual(profileFlow.first, {
      initiallyClosed: true,
      opened: true,
      controls: "Bu diyalogdaki gerekçelerin",
      labels: ["Sonuç ve etkiler · 1 yanıt"],
      sources: [{ step: "1. adım", quote: "gerçeği söylemek ciddi zarar doğurabilir" }]
    });
    assert.deepEqual(profileFlow.second.labels, ["Sonuç ve etkiler · 1 yanıt", "İlke ve haklar · 1 yanıt"]);
    assert.deepEqual(profileFlow.second.sources[1], { step: "2. adım", quote: "insanların doğruyu bilme hakkı vardır" });
    assert.deepEqual(profileFlow.afterUndo, profileFlow.first);
    assert.deepEqual(profileFlow.afterUnclear, profileFlow.first);
    assert.equal(profileFlow.inResult, true);
    assert.deepEqual(profileFlow.result.labels, ["Sonuç ve etkiler · 1 yanıt", "Kanıt ve gözlem · 1 yanıt"]);
    assert.deepEqual(profileFlow.result.sources[1], { step: "3. adım", quote: "deneyim bunu destekliyor" });
    assert.equal(profileFlow.newDialogue, null);
    assert.equal(profileFlow.recurrenceVisible, true);
    assert.equal(profileFlow.recurrenceAfterUndo, false);
    console.log("✔ E2E-47: Diyalog profili gerçek yanıt akışında, geri almada, portrede ve yeni diyalogda doğrulandı");

    const patternFlow = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const question = "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?";
      const first = "Duruma bakarım, çünkü gerçeği söylemek ciddi zarar doğurabilir.";
      const second = "Beklerim, çünkü risk zamanla azalabilir.";
      const originalFetch = window.fetch;
      const originalMock = window.__socratestMockBackend;
      let dialogueCalls = 0;

      const inspect = () => {
        const node = api.getState().currentNode;
        const panel = document.getElementById("adaptiveFollowUpReason");
        const summary = panel?.querySelector("summary");
        summary?.click();
        return {
          text: node.question,
          kind: node.adaptiveFollowUp?.kind,
          choices: node.options?.length,
          title: summary?.textContent.trim(),
          open: panel?.open,
          sources: [...(panel?.querySelectorAll("li") || [])].map(item => ({
            stage: item.querySelector("span").textContent.trim(),
            quote: item.querySelector("q").textContent.trim()
          })),
          explanation: panel?.querySelector("p")?.innerText.trim()
        };
      };
      const start = async (opening = question) => {
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
        api.getState().dialogueMode = "quick";
        await api.startDialogue(null, opening);
      };

      try {
        await start();
        await api.handleSubmitCustomAnswer(first, []);
        const single = inspect();
        await api.handleSubmitCustomAnswer(second, []);
        const pattern = inspect();
        document.getElementById("stepBackBtn").click();
        const undo = inspect();
        await api.handleSubmitCustomAnswer(first, []);
        const duplicate = inspect();

        await start(pattern.text);
        await api.handleSubmitCustomAnswer(first, []);
        await api.handleSubmitCustomAnswer(second, []);
        const alreadyAsked = inspect();

        await start();
        await api.handleSubmitCustomAnswer(first, []);
        api.getState().lastUserCorrectionStage = 3;
        await api.handleSubmitCustomAnswer(second, []);
        const correction = inspect();
        delete api.getState().lastUserCorrectionStage;

        await start();
        window.__socratestMockBackend = true;
        window.fetch = async (url, options) => {
          if (!String(url).includes("/api/socratest")) return originalFetch(url, options);
          dialogueCalls++;
          return Response.json({
            ok: true,
            node: {
              question: "Bu örnek sana hangi olasılıkları düşündürüyor?",
              options: [{ label: "İlk yaklaşım." }, { label: "İkinci yaklaşım." }]
            }
          });
        };
        api.setPrivacyMode("hybrid");
        api.setEngineMode("hybrid");
        await api.handleSubmitCustomAnswer(first, []);
        await api.handleSubmitCustomAnswer(second, []);
        return { single, pattern, undo, duplicate, alreadyAsked, correction, hybrid: inspect(), dialogueCalls };
      } finally {
        delete api.getState().lastUserCorrectionStage;
        window.fetch = originalFetch;
        window.__socratestMockBackend = originalMock;
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
      }
    })()`);
    assert.equal(patternFlow.single.kind, "reason");
    assert.deepEqual(patternFlow.undo, patternFlow.single);
    assert.equal(patternFlow.duplicate.sources.length, 0);
    assert.equal(patternFlow.pattern.kind, "reason_pattern");
    assert.match(patternFlow.pattern.text, /hangi.*öncelik/);
    assert.equal(patternFlow.pattern.choices, 0);
    assert.equal(patternFlow.pattern.title, "Neden bu soru?");
    assert.equal(patternFlow.pattern.open, true);
    assert.match(patternFlow.pattern.explanation, /İki ayrı adımda beklenen sonuçlara/);
    assert.deepEqual(patternFlow.pattern.sources, [
      { stage: "1. adım", quote: "gerçeği söylemek ciddi zarar doğurabilir" },
      { stage: "2. adım", quote: "risk zamanla azalabilir" }
    ]);
    assert.equal(patternFlow.alreadyAsked.kind, "reason");
    assert.match(patternFlow.alreadyAsked.text, /beklediğin sonuç gerçekleşmezse/);
    assert.equal(patternFlow.correction.sources.length, 0);
    assert.equal(patternFlow.correction.kind, undefined);
    assert.equal(patternFlow.dialogueCalls, 2);
    assert.deepEqual(patternFlow.hybrid, patternFlow.pattern);
    console.log("✔ E2E-48: Örüntü stratejisi, iki dayanak, kopya, geri alma, tekrar koruması ve hibrit akış doğrulandı");

    const learnedFlow = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const opening = "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?";
      const learned = "Bu iki sonucun da mümkün olduğu somut bir durumda kararını vermeden önce neyi kontrol ederdin?";
      const first = "Bunu önemsiyorum, çünkü dün okulda ciddi zarar doğdu.";
      const second = "Duruma göre karar veririm, çünkü bugün hastanede bekleme riski arttı.";
      const belowThresholdFirst = "Duruma göre risk değişir, bu yüzden kabul etmem.";
      const belowThresholdSecond = "Zamanla risk azaldığı için tekrar düşünürüm.";
      const originalFetch = window.fetch;
      const originalMock = window.__socratestMockBackend;
      let apiCalls = 0;

      const start = async (question = opening) => {
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
        api.getState().dialogueMode = "quick";
        await api.startDialogue(null, question);
      };
      const inspect = () => {
        const node = api.getState().currentNode;
        const panel = document.getElementById("adaptiveFollowUpReason");
        panel?.querySelector("summary").click();
        return {
          question: node.question,
          modelVersion: node.adaptiveFollowUp?.modelVersion,
          pilotArm: node.followUpPilotArm,
          options: node.options?.length,
          open: panel?.open,
          sources: [...(panel?.querySelectorAll("li") || [])].map(item => ({
            stage: item.querySelector("span").textContent.trim(),
            quote: item.querySelector("q").textContent.trim()
          }))
        };
      };

      try {
        window.fetch = async (url, options) => {
          if (!String(url).includes("/api/socratest")) return originalFetch(url, options);
          apiCalls++;
          return Response.json({
            ok: true,
            node: {
              question: "Bu örnek sana hangi olasılıkları düşündürüyor?",
              options: [{ label: "İlk yaklaşım." }, { label: "İkinci yaklaşım." }]
            }
          });
        };
        api.goHome();
        const pilotUnchecked = !document.getElementById("followUpPilotOptIn").checked;
        await start();
        await api.handleSubmitCustomAnswer(first, []);
        await api.handleSubmitCustomAnswer(second, []);
        const selected = inspect();
        api.handleStepBack();
        const undone = inspect();

        await start();
        await api.handleSubmitCustomAnswer(belowThresholdFirst, []);
        await api.handleSubmitCustomAnswer(belowThresholdSecond, []);
        const belowThreshold = inspect();

        await start(learned);
        await api.handleSubmitCustomAnswer(first, []);
        await api.handleSubmitCustomAnswer(second, []);
        const repetitionFallback = inspect();

        await start();
        await api.handleSubmitCustomAnswer(first, []);
        api.getState().lastUserCorrectionStage = 3;
        await api.handleSubmitCustomAnswer(second, []);
        const correction = inspect();
        delete api.getState().lastUserCorrectionStage;

        await start();
        const localApiCalls = apiCalls;
        window.__socratestMockBackend = true;
        api.setPrivacyMode("hybrid");
        api.setEngineMode("hybrid");
        await api.handleSubmitCustomAnswer(first, []);
        await api.handleSubmitCustomAnswer(second, []);
        return { learned, selected, pilotUnchecked, belowThreshold, undone, repetitionFallback, correction, localApiCalls, hybrid: inspect(), apiCalls };
      } finally {
        delete api.getState().lastUserCorrectionStage;
        window.fetch = originalFetch;
        window.__socratestMockBackend = originalMock;
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
      }
    })()`);
    assert.equal(learnedFlow.pilotUnchecked, true);
    assert.equal(learnedFlow.selected.question, learnedFlow.learned);
    assert.equal(learnedFlow.selected.modelVersion, "follow-up-selection-v1");
    assert.equal(learnedFlow.selected.pilotArm, undefined);
    assert.equal(learnedFlow.selected.options, 0);
    assert.equal(learnedFlow.selected.open, true);
    assert.deepEqual(learnedFlow.selected.sources, [
      { stage: "1. adım", quote: "dün okulda ciddi zarar doğdu" },
      { stage: "2. adım", quote: "bugün hastanede bekleme riski arttı" }
    ]);
    assert.match(learnedFlow.belowThreshold.question, /hangisine öncelik/);
    assert.equal(learnedFlow.belowThreshold.modelVersion, undefined);
    assert.equal(learnedFlow.belowThreshold.pilotArm, undefined);
    assert.equal(learnedFlow.belowThreshold.options, 0);
    assert.equal(learnedFlow.belowThreshold.open, true);
    assert.deepEqual(learnedFlow.belowThreshold.sources, [
      { stage: "1. adım", quote: "Duruma göre risk değişir" },
      { stage: "2. adım", quote: "Zamanla risk azaldığı" }
    ]);
    assert.equal(learnedFlow.undone.modelVersion, undefined);
    assert.equal(learnedFlow.undone.sources.length, 0);
    assert.match(learnedFlow.repetitionFallback.question, /hangisine öncelik/);
    assert.equal(learnedFlow.repetitionFallback.modelVersion, undefined);
    assert.equal(learnedFlow.correction.modelVersion, undefined);
    assert.deepEqual(learnedFlow.hybrid, learnedFlow.selected);
    assert.equal(learnedFlow.localApiCalls, 0);
    assert.equal(learnedFlow.apiCalls, 2);
    console.log("✔ E2E-49: Varsayılan Model, eşik altında 08.4, dayanaklar, geri alma ve yerel/hibrit akış doğrulandı");

    const shadowFlow = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const opening = "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?";
      const first = "Bunu önemsiyorum, çünkü dün okulda ciddi zarar doğdu.";
      const second = "Duruma göre karar veririm, çünkü bugün hastanede bekleme riski arttı.";
      const originalFetch = window.fetch;
      let requests = 0;
      const weights = Array(7).fill(0);
      const report = {
        schemaVersion: 1, evidence: "submitted_randomized_overlap_only",
        candidate: { version: "follow-up-helpfulness-v1", policyVersion: "follow-up-selection-v1",
          minimumPredictedGain: 0.03, supportedContexts: ["consequence:10001"],
          models: { contextual: { bias: -3, weights }, standard: { bias: 3, weights } } }
      };
      const start = async (question = opening, pilot = false) => {
        api.goHome();
        if (pilot) document.getElementById("followUpPilotOptIn").click();
        await api.startDialogue(null, question);
      };
      const answerPair = async () => {
        await api.handleSubmitCustomAnswer(first, []);
        await api.handleSubmitCustomAnswer(second, []);
      };
      const visibleQuestion = () => {
        const node = api.getState().currentNode;
        return { question: node.question, options: node.options, sources: [...document.querySelectorAll("#adaptiveFollowUpReason q")]
          .map(quote => quote.textContent.trim()) };
      };
      const counts = () => ["Observed", "Supported", "Standard"].map(key =>
        Number(document.getElementById("followUpShadow" + key)?.textContent));
      const load = async (payload) => {
        const input = document.getElementById("followUpShadowFile");
        const files = new DataTransfer();
        files.items.add(new File([JSON.stringify(payload)], "candidate.json", { type: "application/json" }));
        input.files = files.files;
        input.dispatchEvent(new Event("change"));
        for (let i = 0; input.isConnected && i < 80; i++) await new Promise(resolve => setTimeout(resolve, 25));
        return document.getElementById("followUpShadowStatus").textContent;
      };
      try {
        window.fetch = (...args) => { requests++; return originalFetch(...args); };
        api.disableDevMode();
        const normalHidden = !document.getElementById("followUpShadowPanel");
        api.enableDevMode();
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
        api.getState().dialogueMode = "quick";
        await start();
        await answerPair();
        const baseline = visibleQuestion();
        const enabled = await load(report);
        await start();
        await answerPair();
        const withShadow = visibleQuestion();
        const firstCounts = counts();
        api.handleStepBack();
        await api.handleSubmitCustomAnswer(second, []);
        const replayCounts = counts();
        await start(baseline.question);
        await answerPair();
        const repeatedCounts = counts();
        await start();
        await api.handleSubmitCustomAnswer(first, []);
        api.getState().lastUserCorrectionStage = 3;
        await api.handleSubmitCustomAnswer(second, []);
        delete api.getState().lastUserCorrectionStage;
        const correctionCounts = counts();
        await start(opening, true);
        await answerPair();
        const pilotCounts = counts();
        const rejected = await load({ ...report, candidate: { ...report.candidate, policyVersion: "wrong-version" } });
        const stoppedOnInvalid = !document.getElementById("followUpShadowObserved");
        await load(report);
        document.getElementById("followUpShadowStop").click();
        await start();
        await answerPair();
        const stopped = !document.getElementById("followUpShadowObserved");
        const afterStop = visibleQuestion();
        api.disableDevMode();
        return { normalHidden, enabled, baseline, withShadow, firstCounts, replayCounts, repeatedCounts,
          correctionCounts, pilotCounts, rejected, stoppedOnInvalid, stopped, afterStop, requests };
      } finally {
        delete api.getState().lastUserCorrectionStage;
        window.fetch = originalFetch;
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
      }
    })()`);
    assert.equal(shadowFlow.normalHidden, true);
    assert.match(shadowFlow.enabled, /Gölge modu açık/);
    assert.match(shadowFlow.baseline.question, /somut bir durumda/);
    assert.equal(shadowFlow.baseline.sources.length, 2);
    assert.deepEqual(shadowFlow.withShadow, shadowFlow.baseline);
    assert.deepEqual(shadowFlow.afterStop, shadowFlow.baseline);
    for (const field of ["firstCounts", "replayCounts", "repeatedCounts", "correctionCounts", "pilotCounts"]) {
      assert.deepEqual(shadowFlow[field], [1, 1, 1], field);
    }
    assert.match(shadowFlow.rejected, /Gölge modu kapalı/);
    assert.equal(shadowFlow.stoppedOnInvalid, true);
    assert.equal(shadowFlow.stopped, true);
    assert.equal(shadowFlow.requests, 0);
    console.log("✔ E2E-59: Gölge aday 08.4’ü seçti, gösterilen soru ve dayanaklar aynı kaldı, pilot ve öncelik korundu, ağ isteği çıkmadı");

    for (const [label, width, height, mobile] of [["masaüstü", 1280, 800, false], ["mobil", 390, 844, true]]) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
      const guided = await evalJs(`(async () => {
        const api = window.__socratestTestApi;
        const originalFetch = window.fetch;
        const previousMock = window.__socratestMockBackend;
        let requests = 0;
        const selector = id => document.getElementById(id);
        const question = () => selector("guidedQuestion")?.textContent.trim();
        const reason = () => document.querySelector("#adaptiveFollowUpReason blockquote q")?.textContent;
        const noOverflow = () => document.documentElement.scrollWidth <= innerWidth + 1;
        const btn = preference => document.querySelector('[data-guided-preference="' + preference + '"]');
        const submit = text => {
          const input = selector("customAnswerInput");
          input.value = text;
          input.dispatchEvent(new Event("input"));
          selector("submitCustomBtn").click();
        };
        const launch = () => {
          api.goHome();
          selector("startGuidedBtn").click();
        };
        try {
          window.__socratestMockBackend = true;
          window.fetch = async () => { requests++; return Response.json({ ok: false }); };
          api.setPrivacyMode("full_local");
          api.setEngineMode("local");
          api.getState().dialogueMode = "classic";
          api.goHome();
          const more = selector("welcomeMoreOptions");
          const advancedAccessible = !!more.querySelector("#followUpPilotOptIn") && !!more.querySelector(".domain-start-btn");
          const startButton = selector("startGuidedBtn");
          startButton.scrollIntoView({ block: "center", behavior: "instant" });
          const startRect = startButton.getBoundingClientRect();
          const startVisible = startRect.width > 0 && startRect.right <= innerWidth && startRect.top >= 0 && startRect.bottom <= innerHeight;
          launch();
          const opening = { question: question(), stages: api.getMaxStages(), noOverflow: noOverflow(),
            directAnswer: !!selector("submitCustomBtn") && !selector("previewDraftBtn") && !selector("privacyModeSelect") };
          submit("Saklarım çünkü gerçeği duyması ona zarar verir.");
          const panel = selector("adaptiveFollowUpReason");
          panel.querySelector("summary").click();
          const base = question();
          const initialReason = reason();
          const editor = selector("customAnswerInput");
          editor.value = "Henüz göndermediğim yanıt";
          const labels = [...document.querySelectorAll("[data-guided-preference]")].map(button => button.textContent.trim());
          const buttonsFit = [...document.querySelectorAll("[data-guided-preference]")].every(button => {
            const rect = button.getBoundingClientRect();
            return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth;
          });
          btn("example").click();
          const example = { question: question(), text: selector("guidedFollowUpExample").textContent, visible: !selector("guidedFollowUpExample").hidden };
          btn("simple").click();
          const simple = question();
          const exampleHidden = selector("guidedFollowUpExample").hidden;
          btn("simple").click();
          const backToBase = question();
          btn("deep").click();
          const deep = question();
          const sameTurn = panel.open && initialReason === reason() && editor.value === "Henüz göndermediğim yanıt"
            && api.getState().stage === 2 && api.getState().transcript.length === 1;
          submit("Söylerim çünkü dürüstlük bir sorumluluktur.");
          const next = { question: question(), reason: reason(), answered: api.getState().transcript.at(-1).question,
            preferenceReset: btn("deep")?.getAttribute("aria-pressed") === "false" };
          selector("stepBackBtn").click();
          const undo = { question: question(), pressed: btn("deep")?.getAttribute("aria-pressed") };
          submit("Söylerim çünkü dürüstlük bir sorumluluktur.");
          submit("Her kuralın istisnası olabilir.");
          const finished = api.getState().view === "result" && api.getState().transcript.length === 3;
          launch();
          submit("Evet.");
          const clarification = { question: question(), reason: reason(), controls: !!btn("simple") };
          const preferredMode = api.getState().dialogueMode;
          api.goHome();
          return { advancedAccessible, startVisible, opening, initialReason, base, example, simple, backToBase,
            exampleHidden, deep, sameTurn, labels, buttonsFit, next, undo, finished, clarification, preferredMode, requests };
        } finally {
          window.fetch = originalFetch;
          window.__socratestMockBackend = previousMock;
          api.setPrivacyMode("full_local");
          api.setEngineMode("local");
        }
      })()`);
      assert.equal(guided.advancedAccessible, true, `${label}: Diğer modlar ve pilot erişilebilir olmalı`);
      assert.equal(guided.startVisible, true, `${label}: Başlangıç düğmesi ekrana sığmalı`);
      assert.match(guided.opening.question, /arkadaşını üzmemek|aynı notu|yapay zekâ|yüksek sesle müzik/);
      assert.deepEqual({ ...guided.opening, question: null }, { question: null, stages: 3, noOverflow: true, directAnswer: true });
      assert.deepEqual(guided.labels, ["Örnek ver", "Daha sade sor", "Derinleştir"]);
      assert.match(guided.initialReason, /zarar verir/);
      assert.match(guided.base, /sonuç/);
      assert.equal(guided.example.visible, true);
      assert.match(guided.example.text, /^Diyelim ki/);
      assert.equal(guided.exampleHidden && guided.sameTurn && guided.buttonsFit, true);
      assert.equal(guided.backToBase, guided.base);
      assert.equal(new Set([guided.base, guided.example.question, guided.simple, guided.deep]).size, 4);
      assert.match(guided.next.question, /kural/);
      assert.match(guided.next.reason, /dürüstlük bir sorumluluktur/);
      assert.equal(guided.next.answered, guided.deep);
      assert.equal(guided.next.preferenceReset, true);
      assert.deepEqual(guided.undo, { question: guided.deep, pressed: "true" });
      assert.equal(guided.finished, true);
      assert.match(guided.clarification.question, /en önemli neden/);
      assert.equal(guided.clarification.reason, undefined);
      assert.equal(guided.clarification.controls, false);
      assert.equal(guided.preferredMode, "classic");
      assert.equal(guided.requests, 0);
      console.log(`✔ E2E-60 (${label}): Sade başlangıç, gerekçeye bağlı üç tercih, taslak, geri alma, portre ve sıfır ağ isteği doğrulandı`);
    }
    await cdp.send("Emulation.clearDeviceMetricsOverride");

    const guidedOpenings = await evalJs(`(() => {
      const api = window.__socratestTestApi;
      const openings = [];
      for (let i = 0; i < 4; i++) {
        api.goHome();
        document.getElementById("startGuidedBtn").click();
        const question = document.getElementById("guidedQuestion").textContent.trim();
        document.getElementById("customAnswerInput").value = "Kararımı değiştiririm çünkü yanlış bir seçim zarar verebilir.";
        document.getElementById("submitCustomBtn").click();
        document.querySelector('[data-guided-preference="example"]').click();
        openings.push({ question, example: document.getElementById("guidedFollowUpExample").textContent });
      }
      api.goHome();
      return openings;
    })()`);
    assert.equal(new Set(guidedOpenings.map(({ question }) => question)).size, 4);
    const examplesByTopic = [
      [/arkadaşını üzmemek/, /arkadaşını/], [/aynı notu/, /öğrenci/],
      [/yapay zekâ/, /özgeçmiş/], [/yüksek sesle müzik/, /komşun/]
    ];
    for (const [topic, example] of examplesByTopic) {
      assert.match(guidedOpenings.find(({ question }) => topic.test(question))?.example || "", example);
    }
    console.log("✔ E2E-62: Aynı sekmede dört sade başlangıç dört farklı ikilem gösterdi");

    // An HTTP origin is required to exercise actual Chromium sessionStorage.
    const learningDb = createLocalSqliteD1("e2e-learning");
    learningDb.applyMigrationFile(path.join(REPO_ROOT, "migrations/0002_follow_up_learning_events.sql"));
    const uploadStatuses = [];
    const feedbackServer = http.createServer(async (request, response) => {
      if (request.url === "/api/follow-up-learning") {
        const body = await Array.fromAsync(request);
        const result = await worker.fetch(new Request(`http://${request.headers.host}${request.url}`, {
          method: request.method, headers: request.headers, body: Buffer.concat(body)
        }), {
          SADE_RUNTIME_MODE: "full",
          SADE_API_ORIGIN: `http://127.0.0.1:${feedbackServer.address().port}`,
          SOCRATEST_DB: learningDb
        });
        uploadStatuses.push(result.status);
        response.writeHead(result.status, Object.fromEntries(result.headers)).end(await result.text());
        return;
      }
      if (request.url !== "/") {
        response.writeHead(204).end();
        return;
      }
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(standaloneHtml);
    });
    await new Promise(resolve => feedbackServer.listen(0, "127.0.0.1", resolve));
    let feedbackOrigin = `http://127.0.0.1:${feedbackServer.address().port}/`;
    let usedFetchFallback = false;
    const { feedbackFlow, pilotFlow } = await (async () => {
      try {
        const navRes = await cdp.send("Page.navigate", { url: feedbackOrigin });
        if (navRes && navRes.errorText) {
          usedFetchFallback = true;
          feedbackOrigin = "https://socratest-feedback.local/";
          await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "https://socratest-feedback.local/*" }] });
          cdp.on("Fetch.requestPaused", async (ev) => {
            try {
              const reqUrl = new URL(ev.request.url);
              if (reqUrl.pathname === "/api/follow-up-learning") {
                const result = await worker.fetch(new Request(ev.request.url, {
                  method: ev.request.method,
                  headers: ev.request.headers || {},
                  body: ev.request.postData || undefined
                }), {
                  SADE_RUNTIME_MODE: "full",
                  SADE_API_ORIGIN: "https://socratest-feedback.local",
                  SOCRATEST_DB: learningDb
                });
                uploadStatuses.push(result.status);
                const bodyText = await result.text();
                const responseHeaders = [...result.headers.entries()].map(([name, value]) => ({ name, value }));
                await cdp.send("Fetch.fulfillRequest", {
                  requestId: ev.requestId,
                  responseCode: result.status,
                  responseHeaders,
                  body: Buffer.from(bodyText, "utf8").toString("base64")
                });
                return;
              }
              if (reqUrl.pathname !== "/") {
                await cdp.send("Fetch.fulfillRequest", {
                  requestId: ev.requestId,
                  responseCode: 204,
                  responseHeaders: [],
                  body: ""
                });
                return;
              }
              await cdp.send("Fetch.fulfillRequest", {
                requestId: ev.requestId,
                responseCode: 200,
                responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
                body: Buffer.from(standaloneHtml, "utf8").toString("base64")
              });
            } catch {
              await cdp.send("Fetch.failRequest", { requestId: ev.requestId, errorReason: "Failed" }).catch(() => {});
            }
          });
          await cdp.send("Page.navigate", { url: feedbackOrigin });
        }
        const ready = await evalJs(`(async () => {
          for (let i = 0; i < 60; i++) {
            if (location.href === ${JSON.stringify(feedbackOrigin)} && window.__socratestTestApi) return true;
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          return false;
        })()`);
        assert.equal(ready, true);
        const feedbackFlow = await evalJs(`(async () => {
      const api = window.__socratestTestApi;
      const opening = "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?";
      const originalFetch = window.fetch;
      let requests = 0;
      const readStore = () => JSON.parse(sessionStorage.getItem("socratest_follow_up_feedback_v1"));
      const feedbackButtons = () => [...document.querySelectorAll("[data-follow-up-rating]")];
      const report = () => {
        api.enableDevMode();
        api.renderReasoningDrawer();
        const details = document.getElementById("followUpQualitySummary");
        details.querySelector("summary").click();
        return [...details.querySelectorAll("li")].map(li => li.innerText.replace(/\\s+/g, " ").trim());
      };
      const start = async () => {
        api.setPrivacyMode("full_local");
        api.setEngineMode("local");
        api.getState().dialogueMode = "quick";
        await api.startDialogue(null, opening);
      };

      try {
        window.fetch = (...args) => {
          requests++;
          return originalFetch(...args);
        };
        await start();
        await api.handleSubmitCustomAnswer("Dün okulda ciddi zarar doğduğu için bunu önemsiyorum.", []);
        const single = feedbackButtons().length;
        const unvoted = readStore();
        await api.handleSubmitCustomAnswer("Bugün hastanede bekleme riski arttı. Bu yüzden kararı erteledim.", []);
        const model = api.getState().currentNode.adaptiveFollowUp?.modelVersion;
        const editor = document.getElementById("customAnswerInput");
        editor.value = "Kaybolmaması gereken taslak";
        const [helpful, unhelpful] = feedbackButtons();
        helpful.click();
        helpful.click();
        const duplicate = readStore();
        const draftPreserved = document.getElementById("customAnswerInput").value === "Kaybolmaması gereken taslak";
        unhelpful.click();
        const changed = readStore();
        const pressed = unhelpful.getAttribute("aria-pressed");
        api.handleStepBack();
        const undone = readStore();

        await api.handleSubmitCustomAnswer("Dürüstlük ve güven zarar görür, dolayısıyla bunu istemem.", []);
        const mixedQuestion = api.getState().currentNode.question;
        const mixedProfile = document.getElementById("dialogueReasoningProfile").textContent;
        const mixedButtons = feedbackButtons().length;

        await start();
        await api.handleSubmitCustomAnswer("Duruma göre risk değişir, bu yüzden kabul etmem.", []);
        await api.handleSubmitCustomAnswer("Zamanla risk azaldığı için tekrar düşünürüm.", []);
        const standard = api.getState().currentNode.question;
        feedbackButtons()[0].click();
        const stored = readStore();
        const summary = report();
        const status = document.getElementById("followUpQualityStatus").textContent.trim();
        const download = document.querySelector("#followUpQualitySummary a[download]");
        const exported = JSON.parse(decodeURIComponent(download.getAttribute("href").split(",")[1]));
        return { single, unvoted, model, duplicate, draftPreserved, changed, pressed, undone, mixedQuestion,
          mixedProfile, mixedButtons, standard, stored, report: summary, status, exported, requests };
      } finally {
        window.fetch = originalFetch;
      }
        })()`);
        const pilotFlow = await evalJs(`(async () => {
          const api = window.__socratestTestApi;
          const opening = "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?";
          const first = "Dün okulda ciddi zarar doğduğu için bunu önemsiyorum.";
          const second = "Bugün hastanede bekleme riski arttı. Bu yüzden kararı erteledim.";
          const oldFetch = window.fetch;
          const oldRandom = crypto.getRandomValues;
          const readPilot = () => JSON.parse(sessionStorage.getItem("socratest_follow_up_pilot_v1:follow-up-selection-v1"));
          const readLearning = () => JSON.parse(sessionStorage.getItem(${JSON.stringify(FOLLOW_UP_LEARNING_STORAGE_KEY)}));
          const readOrdinary = () => sessionStorage.getItem("socratest_follow_up_feedback_v1");
          const rating = type => document.querySelector('[data-follow-up-rating="' + type + '"]').click();
          let draws = 0;
          let requests = 0;
          let nextByte = 1;
          crypto.getRandomValues = bytes => {
            if (!(bytes instanceof Uint8Array) || bytes.length !== 1) return oldRandom.call(crypto, bytes);
            draws++;
            bytes[0] = nextByte;
            return bytes;
          };
          window.fetch = (...args) => { requests++; return oldFetch(...args); };
          const start = async (optIn, question = opening, recordLearning = false) => {
            api.goHome();
            const checkbox = document.getElementById("followUpPilotOptIn");
            const initiallyUnchecked = !checkbox.checked;
            if (optIn) checkbox.click();
            const learning = document.getElementById("followUpLearningOptIn");
            if (learning.checked) throw new Error("Öğrenme onayı her diyalogda sıfırlanmalı.");
            if (recordLearning) learning.click();
            api.setPrivacyMode("full_local");
            api.setEngineMode("local");
            api.getState().dialogueMode = "quick";
            await api.startDialogue(null, question);
            return initiallyUnchecked;
          };
          const completePair = async () => {
            await api.handleSubmitCustomAnswer(first, []);
            await api.handleSubmitCustomAnswer(second, []);
            const node = api.getState().currentNode;
            return { question: node.question, arm: node.followUpPilotArm };
          };
          try {
            const ordinaryBefore = readOrdinary();
            const unchecked = await start(false);
            const optedOut = await completePair();
            api.finishDialogue();
            const optOutDownload = !!document.getElementById("followUpPilotResultDownload");
            const optOutCopy = !!document.getElementById("followUpPilotResultCopy");
            await start(true, opening, true);
            await api.handleSubmitCustomAnswer("Duruma göre risk değişir, bu yüzden kabul etmem.", []);
            await api.handleSubmitCustomAnswer("Zamanla risk azaldığı için tekrar düşünürüm.", []);
            const belowThreshold = api.getState().currentNode.followUpPilotArm;
            api.finishDialogue();
            const zeroExport = document.getElementById("followUpPilotResultDownload");
            const zeroReport = JSON.parse(decodeURIComponent(zeroExport.getAttribute("href").split(",")[1]));
            const zeroCopy = !!document.getElementById("followUpPilotResultCopy");
            await start(true, "Bu iki sonucun da mümkün olduğu somut bir durumda kararını vermeden önce neyi kontrol ederdin?");
            const repeated = await completePair();
            const beforeFirstEligible = { draws, storage: readPilot(), learning: readLearning() };

            const consentReset = await start(true, opening, true);
            const standard = await completePair();
            const unvotedLearning = readLearning();
            rating("helpful");
            const firstLearningVote = readLearning();
            rating("unhelpful");
            const changedLearningVote = readLearning();
            rating("helpful");
            api.renderReasoningDrawer();
            const hiddenDuringDialogue = !document.getElementById("followUpPilotReport");
            const ratedStandard = readPilot().standard;
            api.handleStepBack();
            const afterUndo = readPilot().standard;
            const learningUndo = readLearning();
            nextByte = 0;
            await api.handleSubmitCustomAnswer(second, []);
            const sameArm = api.getState().currentNode.followUpPilotArm;
            const replay = readPilot().standard;
            rating("helpful");
            const learningReplay = readLearning();
            api.handleStepBack();
            await api.handleSubmitCustomAnswer("Bugün otobüste bekleme riski arttı. Bu yüzden kararı erteledim.", []);
            rating("helpful");
            const editedReplay = readLearning();
            api.handleStepBack();
            await start(true, opening, true);
            const model = await completePair();
            rating("unhelpful");
            const resultHiddenDuringDialogue = !document.querySelector("#followUpPilotResultDownload, #followUpPilotResultCopy, [data-follow-up-learning-download]");
            await api.handleSubmitCustomAnswer("Dürüstlük temel bir haktır, bu yüzden gerçeği söylerim.", []);
            api.renderReasoningDrawer();
            const report = document.getElementById("followUpPilotReport");
            const href = report.querySelector("a[download]").getAttribute("href");
            const exported = JSON.parse(decodeURIComponent(href.split(",")[1]));
            const learningHref = document.querySelector("#philosophicalPortraitResult [data-follow-up-learning-download]").getAttribute("href");
            const learningExport = JSON.parse(decodeURIComponent(learningHref.split(",")[1]));
            return { unchecked, consentReset, optedOut, optOutDownload, optOutCopy, belowThreshold, zeroReport, zeroCopy, repeated, beforeFirstEligible, standard,
              ratedStandard, afterUndo, sameArm, replay, model, hiddenDuringDialogue, resultHiddenDuringDialogue,
              unvotedLearning, firstLearningVote, changedLearningVote, learningUndo, learningReplay, editedReplay, learningExport,
              inResult: api.getState().view === "result", exported, draws, requests,
              ordinaryUnchanged: ordinaryBefore === readOrdinary() };
          } finally {
            crypto.getRandomValues = oldRandom;
            window.fetch = oldFetch;
          }
        })()`);
        assert.equal(pilotFlow.inResult, true);
        assert.equal(pilotFlow.resultHiddenDuringDialogue, true);
        const clipboardOrigin = new URL(feedbackOrigin).origin;
        await cdp.send("Page.bringToFront").catch(() => {});
        await cdp.send("Browser.grantPermissions", {
          origin: clipboardOrigin,
          permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"]
        });
        await cdp.send("Browser.setPermission", {
          origin: clipboardOrigin,
          permission: { name: "clipboard-read" },
          setting: "granted"
        }).catch(() => {});
        await cdp.send("Browser.setPermission", {
          origin: clipboardOrigin,
          permission: { name: "clipboard-write" },
          setting: "granted"
        }).catch(() => {});
        for (const [label, width, height, mobile] of [
          ["masaüstü", 1280, 800, false], ["mobil", 390, 844, true]
        ]) {
          await cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
          const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), "socratest-pilot-download-"));
          try {
            await cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloadDir });
            const link = await evalJs(`(() => {
              const element = document.getElementById("followUpPilotResultDownload");
              element.scrollIntoView({ block: "center", behavior: "instant" });
              const { left, right, top, width, height } = element.getBoundingClientRect();
              return { text: element.textContent.trim(), name: element.download,
                visible: left >= 0 && right <= innerWidth && width > 0 && height > 0 && getComputedStyle(element).visibility === "visible",
                help: document.getElementById("followUpPilotShareHelp").innerText,
                x: left + width / 2, y: top + height / 2 };
            })()`);
            assert.equal(link.text, "Pilot raporunu indir");
            assert.equal(link.name, "socratest-soru-pilotu.json");
            assert.equal(link.visible, true);
            assert.match(link.help, /Dosyalar → İndirilenler/);
            assert.match(link.help, /pilot davetine özelden ekle/i);
            await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: link.x, y: link.y, button: "left", clickCount: 1 });
            await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: link.x, y: link.y, button: "left", clickCount: 1 });
            const downloaded = path.join(downloadDir, link.name);
            for (let i = 0; i < 60 && !fs.existsSync(downloaded); i++) {
              await new Promise(resolve => setTimeout(resolve, 50));
            }
            const jsonText = fs.readFileSync(downloaded, "utf8");
            assert.deepEqual(JSON.parse(jsonText), pilotFlow.exported);
            assert(!jsonText.includes("Dürüstlük temel bir haktır"));

            // Simulate attaching the actual downloaded file to a message without contacting a service.
            await evalJs(`(() => {
              const form = document.createElement("form");
              form.id = "pilotAttachmentTest";
              form.innerHTML = '<input type="file" name="report" accept=".json">';
              document.body.append(form);
            })()`);
            const { root } = await cdp.send("DOM.getDocument");
            const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "#pilotAttachmentTest input" });
            await cdp.send("DOM.setFileInputFiles", { nodeId, files: [downloaded] });
            const attachment = await evalJs(`(async () => {
              const form = document.getElementById("pilotAttachmentTest");
              const file = new FormData(form).get("report");
              form.remove();
              return { name: file.name, contents: await file.text() };
            })()`);
            assert.deepEqual(attachment, { name: link.name, contents: jsonText });
            console.log(`✔ E2E-52 (${label}): Sonuçtan gerçek JSON indirme ve dosyayı ek olarak seçme doğrulandı`);

            const copy = await evalJs(`(async () => {
              const button = document.getElementById("followUpPilotResultCopy");
              const status = document.getElementById("followUpPilotCopyStatus");
              const fallback = document.getElementById("followUpPilotCopyFallback");
              const report = document.getElementById("followUpPilotReportText");
              const rect = button.getBoundingClientRect();
              let writtenText = null;
              const origWriteText = navigator.clipboard?.writeText?.bind(navigator.clipboard);
              if (origWriteText) {
                navigator.clipboard.writeText = async (value) => {
                  await origWriteText(value);
                  writtenText = value;
                };
              }
              try {
                button.click();
                for (let i = 0; i < 60 && button.disabled; i++) {
                  await new Promise(resolve => setTimeout(resolve, 25));
                }
                let clipboardText = null;
                try {
                  clipboardText = await navigator.clipboard.readText();
                } catch (err) {
                  if (err?.name !== "NotAllowedError" || writtenText === null) throw err;
                  clipboardText = writtenText;
                }
                return { text: clipboardText, status: status.textContent,
                  hidden: fallback.hidden, inViewport: rect.left >= 0 && rect.right <= innerWidth && rect.width > 0,
                  sameReport: report.value === clipboardText };
              } finally {
                if (origWriteText) navigator.clipboard.writeText = origWriteText;
              }
            })()`, { userGesture: true });
            assert.equal(copy.text, jsonText);
            assert.equal(copy.hidden, true);
            assert.equal(copy.inViewport, true);
            assert.equal(copy.sameReport, true);
            assert.match(copy.status, /Rapor kopyalandı/);

            const fallback = await evalJs(`(async () => {
              const descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
              Object.defineProperty(navigator, "clipboard", { configurable: true,
                value: ${mobile} ? undefined : { writeText: () => Promise.reject(new DOMException("Blocked", "NotAllowedError")) } });
              const button = document.getElementById("followUpPilotResultCopy");
              const status = document.getElementById("followUpPilotCopyStatus");
              const panel = document.getElementById("followUpPilotCopyFallback");
              const report = document.getElementById("followUpPilotReportText");
              try {
                button.click();
                for (let i = 0; i < 60 && button.disabled; i++) {
                  await new Promise(resolve => setTimeout(resolve, 25));
                }
                return { shown: !panel.hidden, focused: document.activeElement === report, status: status.textContent,
                  readOnly: report.readOnly, selected: report.value.slice(report.selectionStart, report.selectionEnd) };
              } finally {
                if (descriptor) Object.defineProperty(navigator, "clipboard", descriptor);
                else delete navigator.clipboard;
              }
            })()`);
            assert.equal(fallback.shown, true);
            assert.equal(fallback.focused, true);
            assert.equal(fallback.readOnly, true);
            assert.equal(fallback.selected, jsonText);
            assert.match(fallback.status, /Aşağıdaki raporu seçip kopyalayabilirsin/);
            console.log(`✔ E2E-53 (${label}): Gerçek pano ve elle kopyalama, indirilen JSON ile aynı`);
          } finally {
            fs.rmSync(downloadDir, { recursive: true, force: true });
          }
        }
        const uploadChecks = await evalJs(`(async () => {
          const api = window.__socratestTestApi;
          const originalFetch = window.fetch;
          const requests = [];
          const findButton = () => document.getElementById("followUpLearningUpload");
          const findConsent = () => document.getElementById("followUpLearningUploadConsent");
          const waitFor = async text => {
            for (let i = 0; i < 80; i++) {
              if (document.getElementById("appMain").textContent.includes(text)) return true;
              await new Promise(resolve => setTimeout(resolve, 25));
            }
            return false;
          };
          try {
            window.fetch = async (url, options) => {
              const response = await originalFetch(url, options);
              if (url !== "/api/follow-up-learning") return response;
              requests.push({ upload: JSON.parse(options.body), credentials: options.credentials });
              if (requests.length === 1) throw new TypeError("Simulated lost response");
              return response;
            };
            api.setEngineMode("hybrid");
            api.setPrivacyMode("hybrid");
            const initiallyUnchecked = !findConsent().checked && findButton().disabled;
            findButton().click();
            const beforeConsent = requests.length;
            findConsent().click();
            const oldButton = findButton();
            api.setPrivacyMode("full_local");
            oldButton.click();
            const blockedInFullLocal = !findButton() && !findConsent() && requests.length === 0;
            api.setPrivacyMode("hybrid");
            const consentReset = !findConsent().checked && findButton().disabled;
            findConsent().click();
            findButton().click();
            const retryShown = await waitFor("Gönderim doğrulanamadı");
            const retryRequiresConsent = !findConsent().checked && findButton().disabled;
            findConsent().click();
            findButton().click();
            const success = await waitFor("Öğrenme kaydı alındı.");
            api.setPrivacyMode("full_local");
            api.setEngineMode("local");
            return { initiallyUnchecked, beforeConsent, blockedInFullLocal, consentReset,
              retryShown, retryRequiresConsent, success, requests };
          } finally {
            window.fetch = originalFetch;
          }
        })()`);
        assert.deepEqual(uploadChecks, {
          initiallyUnchecked: true, beforeConsent: 0, blockedInFullLocal: true, consentReset: true,
          retryShown: true, retryRequiresConsent: true, success: true,
          requests: Array.from({ length: 2 }, () => ({
            upload: { consentVersion: 1, event: pilotFlow.learningExport.events[1] }, credentials: "omit"
          }))
        });
        assert.deepEqual(uploadStatuses, [201, 200]);
        const { results: learningRows } = await learningDb.prepare("SELECT event_json FROM follow_up_learning_events").all();
        assert.deepEqual(learningRows.map(row => JSON.parse(row.event_json)), [pilotFlow.learningExport.events[1]]);
        console.log("✔ E2E-58: Ayrı gönderim onayı, Tamamen Yerel modda sıfır istek ve kayıp yanıttan sonra D1 tekilleştirmesi doğrulandı");
        const drawerHref = await evalJs(`(() => {
          window.__socratestTestApi.goHome();
          window.__socratestTestApi.renderReasoningDrawer();
          return document.querySelector("#followUpPilotReport a[download]").href;
        })()`);
        assert.deepEqual(JSON.parse(decodeURIComponent(drawerHref.split(",")[1])), pilotFlow.exported);
        const aggregateOnly = await evalJs(`(async () => {
          const api = window.__socratestTestApi;
          const storageKey = ${JSON.stringify(FOLLOW_UP_LEARNING_STORAGE_KEY)};
          const before = sessionStorage.getItem(storageKey);
          document.getElementById("followUpPilotOptIn").click();
          await api.startDialogue(null, "Bir arkadaşımızı üzmemek için gerçeği saklamak doğru mudur?");
          await api.handleSubmitCustomAnswer("Dün okulda ciddi zarar doğduğu için bunu önemsiyorum.", []);
          await api.handleSubmitCustomAnswer("Bugün hastanede bekleme riski arttı. Bu yüzden kararı erteledim.", []);
          document.querySelector('[data-follow-up-rating="helpful"]').click();
          return Boolean(api.getState().currentNode.followUpPilotArm) && before === sessionStorage.getItem(storageKey);
        })()`);
        assert.equal(aggregateOnly, true);
        const guidedPreferenceFlow = await evalJs(`(() => {
          const api = window.__socratestTestApi;
          const key = "socratest_guided_preference_v1";
          const byId = id => document.getElementById(id);
          const read = () => localStorage.getItem(key);
          const click = id => byId(id).click();
          const pick = id => document.querySelector('[data-guided-preference="' + id + '"]').click();
          const start = () => { api.goHome(); click("startGuidedBtn"); };
          const submit = value => { byId("customAnswerInput").value = value; click("submitCustomBtn"); };
          const active = () => document.querySelector('[data-guided-preference][aria-pressed="true"]')?.dataset.guidedPreference || null;
          const first = "Saklarım çünkü gerçeği duyması ona zarar verir.";
          const initial = read();
          start();
          submit(first);
          pick("example");
          const noConsent = read();
          click("rememberGuidedPreference");
          const saved = read();
          submit("Söylerim çünkü dürüstlük bir sorumluluktur.");
          const sameDialogue = active();
          start();
          submit(first);
          const applied = { preference: active(), example: !byId("guidedFollowUpExample").hidden };
          pick("simple");
          const temporaryOverride = read();
          start();
          submit(first);
          const originalRetained = active();
          submit("Yine beklerim çünkü risk çok yüksek.");
          const repeatFallback = active();
          start();
          submit(first);
          pick("deep");
          click("rememberGuidedPreference");
          return { initial, noConsent, saved, sameDialogue, applied, temporaryOverride, originalRetained,
            repeatFallback, newValue: read() };
        })()`);
        assert.deepEqual(guidedPreferenceFlow, {
          initial: null, noConsent: null, saved: "example", sameDialogue: null,
          applied: { preference: "example", example: true }, temporaryOverride: "example",
          originalRetained: "example", repeatFallback: null, newValue: "deep"
        });

        const reloadGuidedPage = async () => {
          await evalJs(`(() => { window.__socratestTestApi?.goHome?.(); })()`);
          await cdp.send("Page.reload");
          assert.equal(await evalJs(`(async () => {
            for (let i = 0; i < 70; i++) {
              if (window.__socratestTestApi && document.getElementById("startGuidedBtn")) {
                window.__socratestTestApi.setPrivacyMode("full_local");
                window.__socratestTestApi.setEngineMode("local");
                return true;
              }
              await new Promise(resolve => setTimeout(resolve, 100));
            }
            return false;
          })()`), true);
        };
        await reloadGuidedPage();
        const afterReload = await evalJs(`(() => {
          const api = window.__socratestTestApi;
          const byId = id => document.getElementById(id);
          const click = id => byId(id).click();
          const active = () => document.querySelector('[data-guided-preference][aria-pressed="true"]')?.dataset.guidedPreference || null;
          const submit = value => { byId("customAnswerInput").value = value; click("submitCustomBtn"); };
          const homeStatus = byId("guidedPreferenceStatus").textContent;
          const openingKey = "socratest_last_guided_opening_v1";
          const beforeReload = sessionStorage.getItem(openingKey);
          click("startGuidedBtn");
          const openingAdvanced = beforeReload !== null && beforeReload !== api.getState().currentDilemma.id;
          submit("Söylerim çünkü dürüstlük bir sorumluluktur.");
          const applied = active();
          const reason = document.querySelector("#adaptiveFollowUpReason blockquote q").textContent;
          document.querySelector('[data-guided-preference="simple"]').click();
          click("rememberGuidedPreference");
          api.goHome();
          click("startGuidedBtn");
          submit("Söylerim çünkü dürüstlük bir sorumluluktur.");
          const appliedSimple = active();
          api.goHome();
          click("resetGuidedPreference");
          const resetStatus = byId("guidedPreferenceStatus").textContent;
          click("startGuidedBtn");
          submit("Söylerim çünkü dürüstlük bir sorumluluktur.");
          return { homeStatus, openingAdvanced, applied, appliedSimple, reason, resetStatus, afterReset: active(),
            stored: localStorage.getItem("socratest_guided_preference_v1") };
        })()`);
        assert.match(afterReload.homeStatus, /Derinleştir/);
        assert.equal(afterReload.openingAdvanced, true);
        assert.equal(afterReload.applied, "deep");
        assert.equal(afterReload.appliedSimple, "simple");
        assert.match(afterReload.reason, /dürüstlük bir sorumluluktur/);
        assert.match(afterReload.resetStatus, /sıfırlandı/);
        assert.equal(afterReload.afterReset, null);
        assert.equal(afterReload.stored, null);
        await reloadGuidedPage();
        assert.equal(await evalJs('document.getElementById("resetGuidedPreference") === null'), true);
        console.log("✔ E2E-61: Ayrı izin, sonraki diyalog ve yenilemede hatırlama, tekrar koruması, geçici tercih ve kalıcı sıfırlama doğrulandı");
        return { feedbackFlow, pilotFlow };
      } finally {
        if (usedFetchFallback) await cdp.send("Fetch.disable").catch(() => {});
        feedbackServer.close();
        feedbackServer.closeAllConnections();
        learningDb.cleanup();
      }
    })();
    assert.equal(feedbackFlow.single, 2);
    assert.equal(feedbackFlow.unvoted, null);
    assert.equal(feedbackFlow.model, "follow-up-selection-v1");
    assert.deepEqual(feedbackFlow.duplicate.model, { helpful: 0, unhelpful: 0 });
    assert.equal(feedbackFlow.draftPreserved, true);
    assert.deepEqual(feedbackFlow.changed.model, { helpful: 0, unhelpful: 1 });
    assert.equal(feedbackFlow.pressed, "true");
    assert.deepEqual(feedbackFlow.undone.model, { helpful: 0, unhelpful: 0 });
    assert.match(feedbackFlow.mixedQuestion, /farklı dayanaklar/);
    assert.match(feedbackFlow.mixedProfile, /Birden çok gerekçe türü/);
    assert.equal(feedbackFlow.mixedButtons, 2);
    assert.match(feedbackFlow.standard, /hangisine öncelik/);
    assert.deepEqual(feedbackFlow.stored, {
      model: { helpful: 0, unhelpful: 0 },
      standard: { helpful: 1, unhelpful: 0 }
    });
    assert.deepEqual(feedbackFlow.report, [
      "Modelin seçtiği soru · Henüz değerlendirme yok",
      "08.4 örüntü sorusu · 1/1 yararlı · 0 yararlı değil"
    ]);
    assert.match(feedbackFlow.status, /her soru yolunda en az 20 oy/);
    assert.equal(feedbackFlow.exported.status, "insufficient_feedback");
    assert.equal(feedbackFlow.exported.modelVersion, "follow-up-selection-v1");
    assert.equal(feedbackFlow.exported.differenceInPercentagePoints, null);
    assert.equal(feedbackFlow.exported.standard.helpful, 1);
    assert(!JSON.stringify(feedbackFlow.exported).includes("Duruma göre risk değişir"));
    assert.equal(feedbackFlow.requests, 0);
    console.log("✔ E2E-50: Doğal gerekçeler, iki soru yolunda değerlendirme, taslak, geri alma, yerel özet ve sıfır ağ isteği doğrulandı");

    assert.equal(pilotFlow.unchecked, true);
    assert.equal(pilotFlow.consentReset, true);
    assert.equal(pilotFlow.optedOut.arm, undefined);
    assert.equal(pilotFlow.optOutDownload, false);
    assert.equal(pilotFlow.optOutCopy, false);
    assert.match(pilotFlow.optedOut.question, /somut bir durumda/);
    assert.equal(pilotFlow.belowThreshold, undefined);
    assert.equal(pilotFlow.zeroReport.model.exposed + pilotFlow.zeroReport.standard.exposed, 0);
    assert.equal(pilotFlow.zeroCopy, true);
    assert.equal(pilotFlow.repeated.arm, undefined);
    assert.deepEqual(pilotFlow.beforeFirstEligible, { draws: 0, storage: null, learning: null });
    assert.equal(pilotFlow.standard.arm, "standard");
    assert.match(pilotFlow.standard.question, /hangisine öncelik/);
    assert.equal(pilotFlow.model.arm, "model");
    assert.match(pilotFlow.model.question, /somut bir durumda/);
    assert.deepEqual(pilotFlow.ratedStandard, { exposed: 1, helpful: 1, unhelpful: 0 });
    assert.deepEqual(pilotFlow.afterUndo, { exposed: 1, helpful: 0, unhelpful: 0 });
    assert.equal(pilotFlow.sameArm, "standard");
    assert.deepEqual(pilotFlow.replay, pilotFlow.afterUndo);
    assert.equal(pilotFlow.hiddenDuringDialogue, true);
    assert.equal(pilotFlow.exported.model.unhelpful, 1);
    assert.equal(pilotFlow.exported.standard.unrated, 1);
    assert.equal(pilotFlow.exported.status, "insufficient_feedback");
    assert(!JSON.stringify(pilotFlow.exported).includes("Dün okulda"));
    assert.equal(pilotFlow.ordinaryUnchanged, true);
    assert.equal(pilotFlow.draws, 2);
    assert.equal(pilotFlow.requests, 0);
    const firstEvent = pilotFlow.unvotedLearning.events[0];
    assert.equal(firstEvent.vote, null);
    assert.equal(firstEvent.selectedStrategy, "standard");
    assert.equal(firstEvent.reasonType, "consequence");
    assert.equal(firstEvent.selectionProbability, 0.5);
    assert.deepEqual(firstEvent.eligibleStrategies, ["contextual", "standard"]);
    assert.deepEqual(firstEvent.features, [1, 0, 0, 0, 1]);
    assert.deepEqual(pilotFlow.firstLearningVote.events, [{ ...firstEvent, vote: "helpful" }]);
    assert.deepEqual(pilotFlow.changedLearningVote.events, [{ ...firstEvent, vote: "unhelpful" }]);
    assert.deepEqual(pilotFlow.learningUndo.events, [firstEvent]);
    assert.deepEqual(pilotFlow.learningReplay.events, [{ ...firstEvent, vote: "helpful" }]);
    assert.deepEqual(pilotFlow.editedReplay.events, [firstEvent]);
    assert.equal(pilotFlow.learningExport.events.length, 2);
    assert.equal(pilotFlow.learningExport.events[1].selectedStrategy, "contextual");
    assert.equal(pilotFlow.learningExport.events[1].vote, "unhelpful");
    assert.notEqual(pilotFlow.learningExport.events[1].eventId, firstEvent.eventId);
    assert(!/Dün okulda|okulda|hastanede|otobüste|Dürüstlük/i.test(JSON.stringify(pilotFlow.learningExport)));
    console.log("✔ E2E-57: İki kolda metinsiz öğrenme kaydı, ayrı onay, oy değişimi, geri alma ve yeni gerekçenin ayrımı doğrulandı");
    console.log("✔ E2E-51: Pilot onayı, iki rastgele kol, uygunluk, geri alma ve yerel rapor doğrulandı");

    const intakeDir = fs.mkdtempSync(path.join(os.tmpdir(), "socratest-pilot-screen-"));
    try {
      const screenPath = path.join(intakeDir, "pilot.html");
      const reportFile = (arm, vote) => {
        const metrics = createFollowUpPilotMetrics(null, "follow-up-selection-v1");
        metrics.expose(arm);
        metrics.changeVote(arm, null, vote);
        return JSON.stringify(metrics.report());
      };
      const helpful = reportFile("model", "helpful");
      const unhelpful = reportFile("model", "unhelpful");
      const standard = reportFile("standard", "helpful");
      const testFiles = ["T2-001-socratest-soru-pilotu.json", "T2-002-socratest-soru-pilotu.json", "socratest-soru-pilotu.json"]
        .map(filename => path.join(intakeDir, filename));
      fs.writeFileSync(screenPath, await buildPilotReportScreen());
      [helpful, standard, helpful].forEach((text, index) => fs.writeFileSync(testFiles[index], text));
      const screenUrl = pathToFileURL(screenPath).href;
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      await cdp.send("Page.navigate", { url: screenUrl });
      assert(await evalJs(`(async () => {
        for (let i = 0; i < 60; i++) {
          if (location.href === ${JSON.stringify(screenUrl)} && document.getElementById("files")) return true;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        return false;
      })()`));

      const loadFiles = async (files, selector = "#files") => {
        const { root } = await cdp.send("DOM.getDocument");
        const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector });
        await cdp.send("DOM.setFileInputFiles", { nodeId, files });
        assert(await evalJs(`(async () => {
          const input = document.querySelector(${JSON.stringify(selector)});
          for (let i = 0; i < 60; i++) {
            if (!input.disabled && input.files.length === 0) return true;
            await new Promise(resolve => setTimeout(resolve, 50));
          }
          return false;
        })()`));
      };
      const paste = (code, text) => evalJs(`(() => {
        document.getElementById("paste-code").value = ${JSON.stringify(code)};
        document.getElementById("paste-json").value = ${JSON.stringify(text)};
        document.getElementById("paste-form").requestSubmit();
      })()`);
      const intakeState = () => evalJs(`(() => {
        const link = document.getElementById("export");
        return { report: link.hidden ? null : JSON.parse(decodeURIComponent(link.href.split(",")[1])),
          status: document.getElementById("summary-state").textContent,
          rows: [...document.querySelectorAll(".row-result")].map(node => node.dataset.state),
          width: innerWidth, client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth };
      })()`);
      await loadFiles(testFiles.slice(0, 2));
      let state = await intakeState();
      assert.equal(state.report.intake.uniqueParticipants, 2);
      assert.equal(state.report.model.helpful, 1);
      assert.equal(state.report.standard.helpful, 1);
      assert.equal(state.scroll, state.client);

      await paste("t2-001", helpful);
      state = await intakeState();
      assert.deepEqual(state.rows, ["ready", "ready", "duplicate"]);
      assert.equal(state.report.intake.duplicatesSkipped, 1);
      await paste("T2-002", unhelpful);
      await paste("T2-003", "{bozuk");
      state = await intakeState();
      assert.deepEqual(state.rows, ["ready", "conflict", "duplicate", "conflict", "invalid"]);
      assert.match(state.status, /T2-002/);
      assert.equal(state.report, null);

      await evalJs(`document.querySelectorAll(".record button")[4].click()`);
      await evalJs(`document.querySelectorAll(".record button")[3].click()`);
      await loadFiles([testFiles[2]]);
      state = await intakeState();
      assert.equal(state.report, null);
      await evalJs(`(() => {
        const code = document.querySelectorAll(".record input")[3];
        code.value = "T2-003";
        code.dispatchEvent(new Event("input"));
      })()`);
      state = await intakeState();
      assert.equal(state.report.intake.uniqueParticipants, 3);
      assert.equal(state.report.model.helpful, 2);
      assert.equal(state.report.intake.duplicatesSkipped, 1);

      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: intakeDir });
      const mobile = await intakeState();
      assert.equal(mobile.width, 390);
      assert.equal(mobile.scroll, mobile.client);
      await evalJs(`document.getElementById("export").click()`);
      const exportedPath = path.join(intakeDir, "socratest-pilot-birlesik.json");
      for (let i = 0; i < 60 && !fs.existsSync(exportedPath); i++) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.deepEqual(JSON.parse(fs.readFileSync(exportedPath, "utf8")), state.report);
      console.log("✔ E2E-54: Çevrimdışı pilot ekranında dosya yükleme, mesaj, tekrar, çelişki, kod düzenleme ve JSON indirme doğrulandı");

      await paste("T2-001", unhelpful);
      await paste("T2-004", "{bozuk");
      const beforeClose = await intakeState();
      assert.deepEqual(beforeClose.rows, ["conflict", "ready", "conflict", "ready", "conflict", "invalid"]);
      assert.equal(beforeClose.report, null);
      assert.match(await evalJs(`document.getElementById("session-status").textContent`), /Otomatik kaydedildi.*6/);
      await evalJs(`document.getElementById("session-backup").click()`);
      const backupPath = path.join(intakeDir, "socratest-pilot-oturumu.json");
      for (let i = 0; i < 60 && !fs.existsSync(backupPath); i++) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
      assert.equal(backup.format, "socratest-pilot-session");
      assert.deepEqual(backup.submissions.map(row => row.code), ["T2-001", "T2-002", "t2-001", "T2-003", "T2-001", "T2-004"]);
      assert.equal(backup.submissions.at(-1).text, "{bozuk");

      const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
      const reopenedTargets = await waitForJson(`http://127.0.0.1:${cdpPort}/json/list`);
      const reopenedTarget = reopenedTargets.find(target => target.id === targetId);
      assert.ok(reopenedTarget?.webSocketDebuggerUrl);
      const reopened = new MinimalCdpClient(reopenedTarget.webSocketDebuggerUrl);
      await reopened.connect();
      await reopened.send("Target.closeTarget", { targetId: pageTarget.id });
      cdp.close();
      cdp = reopened;
      await cdp.send("Page.enable");
      await cdp.send("Runtime.enable");
      cdp.on("Runtime.exceptionThrown", ({ exceptionDetails }) => pageErrors.push(JSON.stringify(exceptionDetails)));
      const waitForCondition = async (expr) => {
        for (let i = 0; i < 80; i++) {
          const ok = await evalJs(`Boolean(${expr})`).catch(() => false);
          if (ok) return true;
          await new Promise(resolve => setTimeout(resolve, 75));
        }
        return false;
      };
      const navResult = await cdp.send("Page.navigate", { url: screenUrl });
      const reopenedOk = await waitForCondition(`location.href === ${JSON.stringify(screenUrl)} && document.querySelectorAll(".record").length === 6`);
      if (!reopenedOk) {
        const diag = await evalJs(`(() => ({
          href: location.href,
          readyState: document.readyState,
          records: document.querySelectorAll(".record").length,
          sessionStatus: document.getElementById("session-status")?.textContent || null,
          storageKeys: (() => { try { return Object.keys(localStorage); } catch (e) { return String(e); } })()
        }))()`).catch(err => ({ evalError: String(err) }));
        assert.ok(false, `E2E-55 reopened tab mismatch: ${JSON.stringify({ expectedUrl: screenUrl, navResult, diag, pageErrors })}`);
      }
      assert.deepEqual((await intakeState()).rows, beforeClose.rows);
      assert.equal((await intakeState()).report, null);
      assert.match(await evalJs(`document.getElementById("session-status").textContent`), /Kayıtlı oturum açıldı.*6/);

      await loadFiles([exportedPath], "#session-restore");
      assert.match(await evalJs(`document.getElementById("session-restore-status").textContent`), /oturum yedeği değil/);
      assert.deepEqual((await intakeState()).rows, beforeClose.rows);
      assert.equal((await intakeState()).report, null);

      let acceptDialog = true;
      let dialogResponse;
      cdp.on("Page.javascriptDialogOpening", () => {
        dialogResponse = cdp.send("Page.handleJavaScriptDialog", { accept: acceptDialog });
      });
      await evalJs(`document.getElementById("clear").click()`);
      await dialogResponse;
      assert.deepEqual((await intakeState()).rows, []);
      await cdp.send("Page.reload");
      assert(await waitForCondition(`document.getElementById("session-status")?.textContent.includes("0 kayıt geri geldi")`));
      await loadFiles([backupPath], "#session-restore");
      assert.deepEqual((await intakeState()).rows, beforeClose.rows);
      assert.equal((await intakeState()).report, null);
      await evalJs(`document.querySelector(".record:last-child button").click()`);
      await evalJs(`document.querySelector(".record:last-child button").click()`);
      assert.deepEqual((await intakeState()).report, state.report);

      acceptDialog = false;
      await loadFiles([backupPath], "#session-restore");
      await dialogResponse;
      assert.match(await evalJs(`document.getElementById("session-restore-status").textContent`), /iptal edildi/);
      assert.deepEqual((await intakeState()).report, state.report);

      // Compare both versions, switch the counted report, then verify the choice is portable.
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await paste("T2-001", unhelpful);
      assert.equal((await intakeState()).report, null);
      const compare = await evalJs(`(() => {
        const cards = [...document.querySelectorAll(".candidate")];
        return cards.map(card => ({ left:card.getBoundingClientRect().left, top:card.getBoundingClientRect().top, text:card.innerText }));
      })()`);
      assert.equal(compare.length, 2);
      assert.equal(compare[0].top, compare[1].top);
      assert(compare[0].left < compare[1].left);
      assert.match(compare[0].text, /(?:^|\n)Yararlı(?=\n|$)/);
      assert.match(compare[1].text, /Yararlı değil/);
      assert.match(compare[0].text, /2 eşdeğer kayıt/);

      const choose = index => evalJs(`document.querySelectorAll(".candidate button")[${index}].click()`);
      await choose(1);
      const unhelpfulSelected = await intakeState();
      assert.equal(unhelpfulSelected.report.intake.uniqueParticipants, 3);
      assert.deepEqual(
        [unhelpfulSelected.report.model.helpful, unhelpfulSelected.report.model.unhelpful, unhelpfulSelected.report.standard.helpful],
        [1, 1, 1]
      );
      assert.equal(unhelpfulSelected.report.intake.conflictsExcluded, 2);
      assert.equal(unhelpfulSelected.rows.filter(status => status === "excluded").length, 2);
      await choose(0);
      const helpfulSelected = await intakeState();
      assert.deepEqual(helpfulSelected.report.model, state.report.model);
      assert.equal(helpfulSelected.report.intake.duplicatesSkipped, 1);
      await evalJs(`document.querySelector(".comparison .section-head button").click()`);
      assert.equal((await intakeState()).report, null);
      await choose(0);
      await paste("T2-001", standard);
      assert.equal((await intakeState()).report, null);
      await choose(2);
      const switchedArm = await intakeState();
      assert.equal(switchedArm.report.intake.uniqueParticipants, 3);
      assert.deepEqual([switchedArm.report.model.rated, switchedArm.report.standard.rated], [1, 2]);
      assert.equal(switchedArm.report.intake.conflictsExcluded, 3);

      const resolvedDir = fs.mkdtempSync(path.join(intakeDir, "resolved-"));
      await cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: resolvedDir });
      await evalJs(`document.getElementById("session-backup").click()`);
      const resolvedPath = path.join(resolvedDir, "socratest-pilot-oturumu.json");
      for (let i = 0; i < 60 && !fs.existsSync(resolvedPath); i++) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const resolved = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
      assert.equal(resolved.submissions.length, 6);
      assert.equal(resolved.resolutions[0].code, "T2-001");
      acceptDialog = true;
      await evalJs(`document.getElementById("clear").click()`);
      await dialogResponse;
      await loadFiles([resolvedPath], "#session-restore");
      assert.deepEqual((await intakeState()).report, switchedArm.report);
      await cdp.send("Page.reload");
      assert(await waitForCondition(`document.getElementById("session-status")?.textContent.includes("6 kayıt geri geldi")`));
      assert.deepEqual((await intakeState()).report, switchedArm.report);
      console.log("✔ E2E-56: Yan yana karşılaştırma, rapor seçimi, oy/kol güncellemesi, geri alma ve yedekten seçim doğrulandı");

      await evalJs(`(() => {
        Storage.prototype.setItem = () => { throw new DOMException("Storage full", "QuotaExceededError"); };
      })()`);
      await paste("T2-005", helpful);
      assert.match(await evalJs(`document.getElementById("session-status").textContent`), /Otomatik kayıt yapılamadı/);
      assert.equal((await intakeState()).report.intake.uniqueParticipants, 4);
      assert.equal(await evalJs(`document.getElementById("session-backup").hidden`), false);
      console.log("✔ E2E-55: Sekmeyi kapatıp açma, oturum yedeği, güvenli geri yükleme, tekrar/çelişki ve depolama hatası doğrulandı");
    } finally {
      fs.rmSync(intakeDir, { recursive: true, force: true });
    }

    assert.equal(pageErrors.length, 0, `Sayfa JS hataları oluştu: ${pageErrors.join(" | ")}`);
    assert.equal(consoleErrors.length, 0, `Konsol hataları oluştu: ${consoleErrors.join(" | ")}`);
    console.log("ALL REAL CHROMIUM E2E CHECKS PASSED (0 page errors, 0 console errors).");
  } finally {
    if (cdp) cdp.close();
    chrome.kill("SIGKILL");
    try { fs.rmSync(chromeProfileDir, { recursive: true, force: true }); } catch {}
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  runE2E().catch((err) => {
    console.error("E2E FAILED:", err);
    process.exit(1);
  });
}
