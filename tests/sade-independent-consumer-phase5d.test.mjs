/**
 * SocraTest — Phase 5D: Independent SDK Packaging, Supply-Chain Hygiene & External Consumer Verification
 *
 * Covers:
 *   - P5D-PKG-03: Self-contained ESM bundle via esbuild in isolated os.tmpdir() stage (zero repo coupling)
 *   - P5D-PKG-04: Real `npm pack --dry-run --json` + offline tarball install into an external consumer
 *   - P5D-PKG-05: Supply-chain hygiene audit (no secrets, no UI/server/D1/datasets, root .assetsignore & private:true)
 *   - P5D-CNS-06: Consumer A — Independent Node.js ESM subprocess outside repository
 *   - P5D-CNS-07: Consumer B — Independent Browser ESM in real Headless Chromium (zero index.html / browser-engine.js)
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import http from "node:http";
import net from "node:net";
import { fileURLToPath } from "node:url";
import { execFileSync, spawn } from "node:child_process";
import * as esbuild from "esbuild";
import * as SADE_SOURCE from "../src/sade/index.js";
import { buildSadeSdkPackage } from "../scripts/build-sade-sdk.mjs";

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

async function buildIsolatedSdkStage() {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "sade-sdk-stage-"));
  const pkgDir = path.join(tmpBase, "sade-package");
  const distDir = path.join(pkgDir, "dist");
  fs.mkdirSync(distDir, { recursive: true });

  const bundlePath = path.join(distDir, "index.js");
  const buildResult = await esbuild.build({
    entryPoints: [path.join(REPO_ROOT, "src/sade/index.js")],
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: ["es2022"],
    outfile: bundlePath,
    metafile: true,
    write: true
  });

  const stageManifest = {
    name: "@sade-local-rc/core",
    version: SADE_SOURCE.SADE_PUBLIC_API_VERSION,
    private: true,
    type: "module",
    main: "./dist/index.js",
    exports: {
      ".": {
        import: "./dist/index.js"
      }
    },
    files: ["dist/index.js", "README.md"],
    engines: {
      node: ">=18.0.0"
    }
  };
  fs.writeFileSync(path.join(pkgDir, "package.json"), JSON.stringify(stageManifest, null, 2) + "\n", "utf8");
  fs.writeFileSync(
    path.join(pkgDir, "README.md"),
    `# SADE Core RC (${SADE_SOURCE.SADE_PUBLIC_API_VERSION})\n\nIsolated local verification stage — not published to npm.\n\nDeterministik doğrulama, kullanıcı iddialarının dış dünyada doğru olduğunu kanıtlamaz.\n`,
    "utf8"
  );

  const bundleBytes = fs.readFileSync(bundlePath);
  const gzipBytes = zlib.gzipSync(bundleBytes);
  const bundleSha256 = crypto.createHash("sha256").update(bundleBytes).digest("hex");
  const inputFiles = Object.keys(buildResult.metafile.inputs).sort();

  return {
    tmpBase,
    pkgDir,
    bundlePath,
    bundleBytes,
    gzipBytes,
    bundleSha256,
    inputFiles,
    cleanup() {
      fs.rmSync(tmpBase, { recursive: true, force: true });
    }
  };
}

function packAndInstallToConsumer(stage) {
  // Dry-run pack JSON verification (offline, zero publish)
  const dryJson = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    cwd: stage.pkgDir,
    encoding: "utf8"
  });
  const dryParsed = JSON.parse(dryJson);
  assert.ok(Array.isArray(dryParsed) && dryParsed.length === 1);

  // Create the real tarball in the temporary package directory.
  const packOut = execFileSync("npm", ["pack", "--json", "--ignore-scripts"], {
    cwd: stage.pkgDir,
    encoding: "utf8"
  });
  const packMeta = JSON.parse(packOut)[0];
  const tgzPath = path.join(stage.pkgDir, packMeta.filename);
  assert.ok(fs.existsSync(tgzPath), "Packed .tgz tarball must exist in isolated stage");
  const tgzBytes = fs.readFileSync(tgzPath);
  const tgzSha256 = crypto.createHash("sha256").update(tgzBytes).digest("hex");

  // Create external consumer project outside repository
  const consumerDir = path.join(stage.tmpBase, "external-consumer");
  const modTarget = path.join(consumerDir, "node_modules", "@sade-local-rc", "core");
  fs.mkdirSync(consumerDir, { recursive: true });
  fs.writeFileSync(
    path.join(consumerDir, "package.json"),
    JSON.stringify({ name: "third-party-consumer", private: true, type: "module" }, null, 2) + "\n",
    "utf8"
  );
  execFileSync("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", tgzPath], {
    cwd: consumerDir,
    encoding: "utf8"
  });

  return { dryMeta: dryParsed[0], packMeta, tgzPath, tgzSha256, consumerDir, modTarget };
}

// ============================================================================
// P5D-PKG-03, P5D-PKG-04, P5D-PKG-05: Build, Pack & Supply-Chain Hygiene
// ============================================================================

test("P5D-PKG-03: Self-contained ESM bundle builds cleanly in isolated temp stage with exact export parity", async () => {
  const stage = await buildIsolatedSdkStage();
  try {
    assert.ok(stage.bundleBytes.length > 10_000, "Bundle should contain SADE Core code");
    assert.ok(stage.gzipBytes.length > 2_000, "Gzipped bundle should be non-empty");
    assert.equal(stage.bundleSha256.length, 64);

    // Zero repo-internal relative imports left in bundled ESM
    const code = stage.bundleBytes.toString("utf8");
    assert.equal(/from\s+["']\.\.?\//.test(code), false, "Self-contained bundle must have zero relative imports");

    // Verify all bundled input files are strictly inside allowed Core directories
    for (const rel of stage.inputFiles) {
      assert.equal(
        /^src\/(sade|core|reasoning|argumentation|strategy|semantic)\//.test(rel),
        true,
        `Unexpected non-core file bundled into SDK: ${rel}`
      );
    }

    // Dynamic import of standalone bundle must match src/sade/index.js export keys 1:1
    const bundledMod = await import(`file://${stage.bundlePath}`);
    assert.deepEqual(
      Object.keys(bundledMod).sort(),
      Object.keys(SADE_SOURCE).sort(),
      "Bundled ESM exports must match src/sade/index.js 1:1"
    );
    assert.equal(bundledMod.SADE_PUBLIC_API_VERSION, SADE_SOURCE.SADE_PUBLIC_API_VERSION);
  } finally {
    stage.cleanup();
  }
});

test("P5D-PKG-04 & P5D-PKG-05: Isolated npm pack tarball passes strict supply-chain hygiene and root .assetsignore guard", async () => {
  const stage = await buildIsolatedSdkStage();
  try {
    const { dryMeta, tgzSha256 } = packAndInstallToConsumer(stage);
    assert.equal(tgzSha256.length, 64);

    const packedPaths = dryMeta.files.map(f => f.path).sort();
    assert.deepEqual(packedPaths, ["README.md", "dist/index.js", "package.json"]);

    // Content hygiene scan on bundle text
    const bundleText = stage.bundleBytes.toString("utf8");
    const forbiddenPatterns = [
      /AIza[0-9A-Za-z_-]{20,}/,
      /\.dev\.vars/,
      /SOCRATEST_DB/,
      /CLOUDFLARE_API_TOKEN/,
      /\/Users\/alperkaraca/,
      /\/working_dir\//,
      /browser-engine\.js/,
      /localStorage\.getItem/,
      /document\.getElementById/
    ];
    for (const re of forbiddenPatterns) {
      assert.equal(re.test(bundleText), false, `Forbidden pattern found in SDK bundle: ${re}`);
    }

    // Root package.json must remain private with no root exports added
    const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
    assert.equal(rootPkg.private, true);
    assert.equal(rootPkg.exports, undefined);

    // Root .assetsignore must block accidental SDK staging leaks into Cloudflare assets
    const assetsIgnore = fs.readFileSync(path.join(REPO_ROOT, ".assetsignore"), "utf8");
    assert.ok(assetsIgnore.includes("*.tgz"));
    assert.ok(assetsIgnore.includes("dist/"));
  } finally {
    stage.cleanup();
  }
});

// ============================================================================
// P5D-CNS-06: Consumer A — Independent Node.js ESM Subprocess Outside Repo
// ============================================================================

test("P5D-CNS-06: Independent Node.js ESM consumer outside repo executes full reasoning, replay, snapshot, isolation, and security checks", async () => {
  const stage = await buildIsolatedSdkStage();
  try {
    const { consumerDir } = packAndInstallToConsumer(stage);

    const consumerScript = `
import assert from "node:assert/strict";
import {
  SADE_PUBLIC_API_VERSION,
  createSession,
  AST,
  formatAst,
  evaluateQuery,
  verifyProofTrace,
  buildPropositionDraft,
  runReasoningRouter,
  evaluateMembership
} from "@sade-local-rc/core";

assert.equal(typeof SADE_PUBLIC_API_VERSION, "string");

const mkLit = (quote, atom, extra = {}) => ({
  quote, statement: quote, atom, kind: "literal", negated: false,
  polarity: "affirmative", scope: "genel", modality: "descriptive",
  epistemicStatus: "user_confirmed", semanticCategory: "declarative_fact",
  formalizationStatus: "formalizable", astConfirmed: true, ast: AST.prop(atom), ...extra
});
const mkRule = (quote, ant, cons) => ({
  quote, statement: quote, atom: cons, conditions: [ant], kind: "rule", negated: false,
  polarity: "affirmative", scope: "genel", modality: "descriptive",
  epistemicStatus: "user_confirmed", semanticCategory: "conditional_rule",
  formalizationStatus: "formalizable", astConfirmed: true,
  ast: AST.implies(AST.prop(ant), AST.prop(cons))
});

// 1-6. Create session, accept 2 confirmed propositions, Modus Ponens -> entailed + proof replay
const s1 = createSession();
s1.accept(mkLit("Şeffaflık vardır.", "seffaflik_var"), "Şeffaflık vardır.");
s1.accept(mkRule("Şeffaflık varsa hesap verebilirlik artar.", "seffaflik_var", "hesap_verebilirlik_artar"), "Şeffaflık varsa hesap verebilirlik artar.");
const r1 = s1.reason();
assert.ok(r1.derived.some(d => formatAst(d.ast) === "hesap_verebilirlik_artar"));
const q1 = evaluateQuery(r1, AST.prop("hesap_verebilirlik_artar"));
assert.equal(q1.status, "entailed");
assert.equal(r1.proofs[0].proofId, "prf_1");

const recMap1 = new Map([...s1.list().map(r => [r.id, r]), ...r1.derived.map(d => [d.id, d])]);
const concl1 = recMap1.get(r1.proofs[0].conclusionId);
assert.equal(verifyProofTrace(r1.proofs[0], recMap1, concl1.ast).verified, true);
assert.equal(verifyProofTrace(r1.proofs[0], recMap1, AST.prop("sahte_sonuc")).verified, false);

// 7-9. Snapshot JSON round-trip & restore in new session -> identical output
const snapJson = JSON.stringify(s1.snapshot());
const s1Restored = createSession();
s1Restored.restore(JSON.parse(snapJson));
const r1Restored = s1Restored.reason();
assert.deepEqual(r1Restored.derived, r1.derived);
assert.deepEqual(r1Restored.proofs, r1.proofs);

// 10. Second independent session never alters first session
const s2 = createSession();
s2.accept(mkLit("Deney tekrarlanabilir.", "deney_tekrar"), "Deney tekrarlanabilir.");
s2.accept(mkRule("Deney tekrarlanabilirse bulgu sınanabilir.", "deney_tekrar", "bulgu_sinanabilir"), "Deney tekrarlanabilirse bulgu sınanabilir.");
const r2 = s2.reason();
assert.equal(r2.proofs[0].proofId, "prf_1");
const r1After = s1.reason();
assert.deepEqual(r1After.derived, r1.derived);
assert.deepEqual(r1After.proofs, r1.proofs);

// Security contracts from external consumer:
// Draft isolation
const draft = buildPropositionDraft("Adalet önemlidir.");
assert.equal(runReasoningRouter([draft]).confirmedRecords.length, 0);

// Paraconsistent no-explosion (P and !P never entail unrelated Q)
const sPara = createSession();
sPara.accept(mkLit("A doğrudur.", "atom_a"), "A doğrudur.");
sPara.accept(mkLit("A doğru değildir.", "atom_a", { negated: true, polarity: "negative", ast: AST.not(AST.prop("atom_a")) }), "A doğru değildir.");
const rPara = sPara.reason();
assert.notEqual(evaluateQuery(rPara, AST.prop("alakasiz_q")).status, "entailed");

// Fuzzy/crisp separation
const mf = evaluateMembership({ membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 0.5, c: 1 }, domainMin: 0, domainMax: 1 }, 0.5);
assert.equal(mf.value, 1);

// Atomic restore rollback
const beforeSnap = s1.snapshot();
assert.throws(() => s1.restore({ version: 999, propositions: [] }), (e) => e.code === "schema_mismatch");
assert.deepEqual(s1.snapshot(), beforeSnap);

console.log(JSON.stringify({ ok: true, apiVersion: SADE_PUBLIC_API_VERSION, proofId: r1.proofs[0].proofId }));
`;
    const consumerEntry = path.join(consumerDir, "app.mjs");
    fs.writeFileSync(consumerEntry, consumerScript, "utf8");

    const out = execFileSync(process.execPath, [consumerEntry], {
      cwd: consumerDir,
      encoding: "utf8"
    });
    const result = JSON.parse(out.trim());
    assert.equal(result.ok, true);
    assert.equal(result.apiVersion, SADE_SOURCE.SADE_PUBLIC_API_VERSION);
    assert.equal(result.proofId, "prf_1");
  } finally {
    stage.cleanup();
  }
});

// ============================================================================
// P5D-CNS-07: Consumer B — Independent Browser ESM in Real Headless Chromium
// ============================================================================

test("P5D-CNS-07: Independent Browser ESM consumer runs in real Headless Chromium with zero SocraTest UI, zero extra network, and zero errors", async () => {
  const chromiumBin = findChromium();
  assert.ok(chromiumBin, "Headless Chromium binary must be available for Consumer B verification");

  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "sade-browser-consumer-"));
  let server = null;
  let chromeProc = null;
  let userDataDir = null;

  try {
    const { packageDir } = await buildSadeSdkPackage({ outDir: tmpBase });
    const { modTarget } = packAndInstallToConsumer({ tmpBase, pkgDir: packageDir });
    const sdkJs = fs.readFileSync(path.join(modTarget, "dist", "index.js"), "utf8");
    const seenRequests = [];
    const unexpectedRequests = [];

    const consumerHtml = `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><title>Independent SADE Browser Consumer</title><script type="importmap">{"imports":{"@sade-local-rc/core":"data:text/javascript;base64,${Buffer.from(sdkJs, 'utf8').toString('base64')}"}}</script></head>
<body>
  <pre id="result">pending</pre>
  <script type="module">
    import {
      SADE_PUBLIC_API_VERSION,
      createSession,
      AST,
      formatAst,
      evaluateQuery,
      verifyProofTrace
    } from "@sade-local-rc/core";

    const mkLit = (quote, atom) => ({
      quote, statement: quote, atom, kind: "literal", negated: false,
      polarity: "affirmative", scope: "genel", modality: "descriptive",
      epistemicStatus: "user_confirmed", semanticCategory: "declarative_fact",
      formalizationStatus: "formalizable", astConfirmed: true, ast: AST.prop(atom)
    });
    const mkRule = (quote, ant, cons) => ({
      quote, statement: quote, atom: cons, conditions: [ant], kind: "rule", negated: false,
      polarity: "affirmative", scope: "genel", modality: "descriptive",
      epistemicStatus: "user_confirmed", semanticCategory: "conditional_rule",
      formalizationStatus: "formalizable", astConfirmed: true,
      ast: AST.implies(AST.prop(ant), AST.prop(cons))
    });

    try {
    const sA = createSession();
    sA.accept(mkLit("Adalet vardır.", "adalet_var"), "Adalet vardır.");
    sA.accept(mkRule("Adalet varsa güven artar.", "adalet_var", "guven_artar"), "Adalet varsa güven artar.");
    const rA = sA.reason();
    const qA = evaluateQuery(rA, AST.prop("guven_artar"));
    const mapA = new Map([...sA.list().map(r => [r.id, r]), ...rA.derived.map(d => [d.id, d])]);
    const verifiedA = verifyProofTrace(rA.proofs[0], mapA, mapA.get(rA.proofs[0].conclusionId).ast).verified;

    const sB = createSession();
    sB.accept(mkLit("Bilim gelişir.", "bilim_gelisir"), "Bilim gelişir.");
    sB.accept(mkRule("Bilim gelişirse refah artar.", "bilim_gelisir", "refah_artar"), "Bilim gelişirse refah artar.");
    const rB = sB.reason();

    const snapJson = JSON.stringify(sA.snapshot());
    const sA2 = createSession();
    sA2.restore(JSON.parse(snapJson));
    const rA2 = sA2.reason();

    const report = {
      ok: true,
      apiVersion: SADE_PUBLIC_API_VERSION,
      entailed: qA.status === "entailed",
      verifiedA,
      proofIdA: rA.proofs[0].proofId,
      proofIdB: rB.proofs[0].proofId,
      restoredParity: JSON.stringify(rA2.derived) === JSON.stringify(rA.derived) && JSON.stringify(rA2.proofs) === JSON.stringify(rA.proofs),
      noCrossLeakage: !rA2.derived.some(d => formatAst(d.ast) === "refah_artar")
    };
    window.__CONSUMER_REPORT__ = report;
    document.getElementById("result").textContent = JSON.stringify(report);
    } catch (err) {
      window.__CONSUMER_REPORT__ = { ok: false, error: String(err && err.stack || err) };
    }
  </script>
</body>
</html>`;

    const httpPort = await getFreePort();
    server = http.createServer((req, res) => {
      seenRequests.push(req.url);
      if (req.url === "/" || req.url === "/index.html") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(consumerHtml);
      } else if (req.url === "/sdk/index.js") {
        res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
        res.end(sdkJs);
      } else if (req.url === "/favicon.ico") {
        res.writeHead(204);
        res.end();
      } else {
        unexpectedRequests.push(req.url);
        res.writeHead(404);
        res.end("not found");
      }
    });
    await new Promise(resolve => server.listen(httpPort, "127.0.0.1", resolve));

    const cdpPort = await getFreePort();
    userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-chrome-consumer-"));
    let chromeStderr = "";
    chromeProc = spawn(chromiumBin, [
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
    ], { stdio: ["ignore", "ignore", "pipe"] });
    chromeProc.stderr?.on("data", chunk => {
      if (chromeStderr.length < 2000) chromeStderr += String(chunk);
    });

    // Bounded startup deadline for cold Chromium on shared CI runners.
    const cdpDeadline = Date.now() + 45_000;
    let wsUrl = null;
    while (Date.now() < cdpDeadline) {
      if (chromeProc.exitCode !== null) break;
      try {
        const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
        const pages = await res.json();
        const page = pages.find(p => p.type === "page" && p.webSocketDebuggerUrl)
          || pages.find(p => p.webSocketDebuggerUrl);
        if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
      } catch {
        // retry
      }
      await new Promise(r => setTimeout(r, 100));
    }
    assert.ok(
      wsUrl,
      `Chromium CDP WebSocket must become ready (exitCode=${chromeProc.exitCode}, stderr=${chromeStderr.trim().slice(0, 400)})`
    );

    // Minimal raw WebSocket CDP client (zero external dependencies, works on Node 18)
    const cdpResult = await new Promise((resolve, reject) => {
      const u = new URL(wsUrl);
      const sock = net.connect(Number(u.port), u.hostname);
      const key = crypto.randomBytes(16).toString("base64");
      let handshakeDone = false;
      let buf = Buffer.alloc(0);
      let msgId = 0;
      const pending = new Map();
      const consoleErrors = [];
      const pageErrors = [];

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

      const call = (method, params = {}) => new Promise((res, rej) => {
        const id = ++msgId;
        pending.set(id, { res, rej });
        sendFrame(JSON.stringify({ id, method, params }));
      });

      const handleMessage = (raw) => {
        const msg = JSON.parse(raw);
        if (msg.id && pending.has(msg.id)) {
          const p = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) p.rej(new Error(msg.error.message));
          else p.res(msg.result);
        } else if (msg.method === "Runtime.exceptionThrown") {
          pageErrors.push(msg.params?.exceptionDetails?.text || "exception");
        } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
          consoleErrors.push(JSON.stringify(msg.params.args || []));
        } else if (msg.method === "Network.requestWillBeSent") {
          const reqUrl = msg.params?.request?.url || "";
          if (reqUrl && !reqUrl.startsWith("data:") && reqUrl !== "about:blank") {
            unexpectedRequests.push(reqUrl);
          }
        }
      };

      sock.on("connect", () => {
        sock.write(
          `GET ${u.pathname} HTTP/1.1\r\n` +
          `Host: ${u.host}\r\n` +
          `Upgrade: websocket\r\n` +
          `Connection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${key}\r\n` +
          `Sec-WebSocket-Version: 13\r\n\r\n`
        );
      });

      sock.on("data", async (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        if (!handshakeDone) {
          const idx = buf.indexOf("\r\n\r\n");
          if (idx === -1) return;
          handshakeDone = true;
          buf = buf.subarray(idx + 4);
          try {
            await call("Runtime.enable");
            await call("Page.enable");
            await call("Network.enable");
            const tree = await call("Page.getFrameTree");
            await call("Page.setDocumentContent", { frameId: tree.frameTree.frame.id, html: consumerHtml });
            let report = null;
            for (let i = 0; i < 40; i += 1) {
              const ev = await call("Runtime.evaluate", {
                expression: "window.__CONSUMER_REPORT__ ? JSON.stringify(window.__CONSUMER_REPORT__) : null",
                returnByValue: true
              });
              if (ev?.result?.value) {
                report = JSON.parse(ev.result.value);
                break;
              }
              await new Promise(r => setTimeout(r, 100));
            }
            sock.end();
            resolve({ report, consoleErrors, pageErrors });
          } catch (e) {
            sock.end();
            reject(e);
          }
        }
        while (handshakeDone && buf.length >= 2) {
          const lenByte = buf[1] & 0x7f;
          let offset = 2;
          let payloadLen = lenByte;
          if (lenByte === 126) {
            if (buf.length < 4) break;
            payloadLen = buf.readUInt16BE(2);
            offset = 4;
          } else if (lenByte === 127) {
            if (buf.length < 10) break;
            payloadLen = Number(buf.readBigUInt64BE(2));
            offset = 10;
          }
          if (buf.length < offset + payloadLen) break;
          const opcode = buf[0] & 0x0f;
          const payload = buf.subarray(offset, offset + payloadLen);
          buf = buf.subarray(offset + payloadLen);
          if (opcode === 1) handleMessage(payload.toString("utf8"));
        }
      });

      sock.on("error", reject);
    });

    assert.deepEqual(cdpResult.pageErrors, [], "Browser consumer must have zero page errors");
    assert.deepEqual(cdpResult.consoleErrors, [], "Browser consumer must have zero console errors");
    assert.deepEqual(unexpectedRequests, [], "Browser consumer must make zero unexpected network requests");
    assert.ok(cdpResult.report && cdpResult.report.ok === true, `Browser consumer report failed: report=${JSON.stringify(cdpResult.report)} seen=${JSON.stringify(seenRequests)} pageErr=${JSON.stringify(cdpResult.pageErrors)} consoleErr=${JSON.stringify(cdpResult.consoleErrors)}`);
    assert.equal(cdpResult.report.apiVersion, SADE_SOURCE.SADE_PUBLIC_API_VERSION);
    assert.equal(cdpResult.report.entailed, true);
    assert.equal(cdpResult.report.verifiedA, true);
    assert.equal(cdpResult.report.proofIdA, "prf_1");
    assert.equal(cdpResult.report.proofIdB, "prf_1");
    assert.equal(cdpResult.report.restoredParity, true);
    assert.equal(cdpResult.report.noCrossLeakage, true);
  } finally {
    if (chromeProc) try { chromeProc.kill("SIGKILL"); } catch {}
    if (server) try { server.close(); } catch {}
    if (userDataDir) try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});
