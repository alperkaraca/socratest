/**
 * SADE Research Console — Isolated Builder & Local Server (Phase 5G.2)
 *
 * Project: SocraTest / SADE
 * Creator & Lead Developer: Alper Karaca (https://github.com/alperkaraca)
 * Repository: https://github.com/alperkaraca/socratest
 *
 * Stages:
 *   1. Real offline `@sade-local-rc/core@0.1.0-rc.1` tarball install outside REPO_ROOT
 *   2. Fail-closed verified active Track A protocol (`1.1.0`) from `protocol-manifest.json`
 *   3. Browser-bundled authoritative schema + analytics engine (`human-pilot-schema.mjs` + `pilot-analytics.mjs`)
 *   4. Embedded SADE Argument Workbench (`workbench/`) + SADE Research Console (`index.html`, `app.js`, `styles.css`, `session-machine.mjs`)
 *
 * Serves strictly on 127.0.0.1 with zero external network dependencies.
 *
 * Usage:
 *   node scripts/build-sade-research.mjs [--out /path/to/dir] [--serve] [--port 4174]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import { REPO_ROOT } from "./build-sade-sdk.mjs";
import { stageSadePilotApp } from "./build-sade-pilot.mjs";
import { loadProtocolRegistry, loadDraftProtocols, ACTIVE_PROTOCOL_VERSIONS, verifyProtocolFreezeActivationEligibility } from "../evaluation/protocols/registry.mjs";

const __filename = fileURLToPath(import.meta.url);
const CONSOLE_SRC_DIR = path.join(REPO_ROOT, "pilots/sade-research-console");
const EXPERIENCE_SRC_DIR = path.join(REPO_ROOT, "pilots/sade-participant-experience");
const FROZEN_SDK = Object.freeze({
  commit: "93d69ff2238b059a138e21bef7f881bdfc963e6e",
  version: "0.1.0-rc.1",
  bundleSha256: "69fe6e2e0ae899f4bffc16d63792ec793d404fc5db59378f1d6d598a77fc5acc",
  typesSha256: "083a8b4470aa79e8bfea8c9961c97151d6c06a135f2f72fd3955ce55c3ebb8b1"
});

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml"
};

function buildFrozenResearchSdk(workDir) {
  fs.mkdirSync(workDir, { recursive: true });
  const source = fs.mkdtempSync(path.join(workDir, "frozen-sdk-source-"));
  try {
    const archive = execFileSync(
      "git",
      ["archive", FROZEN_SDK.commit, "src", "types/sade-public-api.d.ts", "scripts/build-sade-sdk.mjs"],
      { cwd: REPO_ROOT, maxBuffer: 16 * 1024 * 1024 }
    );
    execFileSync("tar", ["-xf", "-", "-C", source], { input: archive });
    const require = createRequire(import.meta.url);
    const nodeModules = path.join(source, "node_modules");
    fs.mkdirSync(nodeModules);
    fs.symlinkSync(path.dirname(require.resolve("esbuild/package.json")), path.join(nodeModules, "esbuild"), "junction");

    const sdkBuild = JSON.parse(execFileSync(
      process.execPath,
      ["scripts/build-sade-sdk.mjs", "--out", path.join(workDir, "frozen-sdk-stage"), "--json"],
      { cwd: source, encoding: "utf8" }
    ));
    if (sdkBuild.version !== FROZEN_SDK.version ||
        sdkBuild.files.bundle.sha256 !== FROZEN_SDK.bundleSha256 ||
        sdkBuild.files.types.sha256 !== FROZEN_SDK.typesSha256) {
      throw new Error("Frozen research SDK failed its version or SHA-256 check.");
    }
    return sdkBuild;
  } finally {
    fs.rmSync(source, { recursive: true, force: true });
  }
}

export async function stageSadeResearchConsole(options = {}) {
  // 1. Fail-closed verification of active Track A protocol against approved manifest
  const registry = loadProtocolRegistry();
  const activeVersion = ACTIVE_PROTOCOL_VERSIONS["sade-track-a-human-usability"];
  const activeProtocol = registry.get("sade-track-a-human-usability", activeVersion);
  if (!activeProtocol) {
    throw new Error(`Active Track A protocol ${activeVersion} missing from verified registry.`);
  }

  const workDir = options.outDir
    ? path.resolve(options.outDir)
    : fs.mkdtempSync(path.join(os.tmpdir(), "sade-research-console-"));

  const relToRepo = path.relative(REPO_ROOT, workDir);
  if (!relToRepo.startsWith("..") && !path.isAbsolute(relToRepo)) {
    throw new Error(`Refusing to stage research console inside repository root: ${workDir}`);
  }

  // 2. Stage real offline SADE Argument Workbench (tarball install)
  const pilotStage = await stageSadePilotApp({
    outDir: path.join(workDir, "workbench-stage"),
    sdkBuild: buildFrozenResearchSdk(workDir)
  });

  const publicDir = path.join(workDir, "public");
  const workbenchPublicDir = path.join(publicDir, "workbench");
  const evalVendorDir = path.join(publicDir, "vendor/eval");
  fs.mkdirSync(workbenchPublicDir, { recursive: true });
  fs.mkdirSync(evalVendorDir, { recursive: true });

  // Copy staged Workbench (including its offline-installed vendor/sade-core/index.js)
  fs.cpSync(pilotStage.publicDir, workbenchPublicDir, { recursive: true });

  // 3. Bundle authoritative browser-safe evaluation engine (reusing exact schema & analytics modules!)
  const entryShim = path.join(workDir, "eval-browser-entry.mjs");
  fs.writeFileSync(
    entryShim,
    [
      `export * from ${JSON.stringify(path.join(REPO_ROOT, "evaluation/protocols/human-pilot-schema.mjs"))};`,
      `export * from ${JSON.stringify(path.join(REPO_ROOT, "evaluation/protocols/pilot-analytics.mjs"))};`,
      `export * from ${JSON.stringify(path.join(REPO_ROOT, "evaluation/protocols/pilot-verdict.mjs"))};`
    ].join("\n") + "\n",
    "utf8"
  );

  await esbuild({
    entryPoints: [entryShim],
    bundle: true,
    format: "esm",
    platform: "browser",
    outfile: path.join(evalVendorDir, "eval-engine.js"),
    sourcemap: false
  });

  // 4. Write verified active protocol JSON & synthetic verification fixture (strictly isolated)
  fs.writeFileSync(
    path.join(evalVendorDir, "active-protocol.json"),
    JSON.stringify(activeProtocol, null, 2) + "\n",
    "utf8"
  );

  // 5. Copy Research Console frontend files
  for (const filename of ["index.html", "app.js", "styles.css", "session-machine.mjs"]) {
    fs.copyFileSync(path.join(CONSOLE_SRC_DIR, filename), path.join(publicDir, filename));
  }

  // 6. Stage Human-Centered Participant Experience Layer (/experience/)
  // Prefers an approved frozen protocol from protocol-manifest.json when promoted by owner;
  // otherwise stages the review-pending draft protocol with human_participant strictly locked.
  const draftRegistry = loadDraftProtocols();
  const frozenExperienceProtocol = registry.get("sade-track-a-participant-experience", "1.0.0");
  const experienceDraftProtocol = frozenExperienceProtocol || draftRegistry.get("sade-track-a-participant-experience", "1.0.0");
  const experienceActivationCheck = experienceDraftProtocol
    ? verifyProtocolFreezeActivationEligibility(experienceDraftProtocol, {
        manifest: registry.manifest,
        expectedSdkVersion: FROZEN_SDK.version,
        sdkArtifactHash: pilotStage.sdkBuild.files.bundle.sha256
      })
    : null;
  if (experienceDraftProtocol && fs.existsSync(EXPERIENCE_SRC_DIR)) {
    const experiencePublicDir = path.join(publicDir, "experience");
    fs.mkdirSync(experiencePublicDir, { recursive: true });
    fs.writeFileSync(
      path.join(evalVendorDir, "participant-experience-protocol.json"),
      JSON.stringify(experienceDraftProtocol, null, 2) + "\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(evalVendorDir, "participant-experience-activation.json"),
      JSON.stringify(
        {
          protocolId: experienceDraftProtocol.protocolId,
          version: experienceDraftProtocol.version,
          status: experienceDraftProtocol.status,
          fingerprint: experienceDraftProtocol.fingerprint,
          sdkVersion: experienceDraftProtocol.sdkVersion,
          sdkArtifactHash: pilotStage.sdkBuild.files.bundle.sha256,
          ...experienceActivationCheck
        },
        null,
        2
      ) + "\n",
      "utf8"
    );
    for (const filename of ["index.html", "app.js", "styles.css", "experience-engine.mjs"]) {
      fs.copyFileSync(path.join(EXPERIENCE_SRC_DIR, filename), path.join(experiencePublicDir, filename));
    }
  }

  return {
    workDir,
    publicDir,
    activeProtocol,
    experienceDraftProtocol,
    experienceProtocol: experienceDraftProtocol,
    experienceActivationCheck,
    pilotStage
  };
}

export async function startSadeResearchServer(options = {}) {
  const staged = options.staged || (await stageSadeResearchConsole({ outDir: options.outDir }));
  const requestedPort = Number.isInteger(options.port) ? options.port : 4174;

  const server = http.createServer((req, res) => {
    const method = String(req.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, {
        "Content-Type": "text/plain; charset=utf-8",
        "Allow": "GET, HEAD",
        "X-Content-Type-Options": "nosniff"
      });
      res.end("Method Not Allowed");
      return;
    }

    const rawUrl = String(req.url || "/");
    if (rawUrl.includes("\0") || /%00/i.test(rawUrl)) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Bad Request");
      return;
    }

    const rawPathOnly = rawUrl.split("?")[0].split("#")[0];
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(rawPathOnly);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Bad Request");
      return;
    }
    if (decodedPath.includes("..") || decodedPath.includes("\\")) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Forbidden");
      return;
    }

    if (decodedPath === "/") decodedPath = "/index.html";
    if (decodedPath === "/workbench" || decodedPath === "/workbench/") decodedPath = "/workbench/index.html";
    if (decodedPath === "/experience") {
      const qIdx = rawUrl.indexOf("?");
      const safeQuery = qIdx >= 0 ? rawUrl.slice(qIdx).split("#")[0] : "";
      res.writeHead(308, {
        "Location": `/experience/${safeQuery}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      });
      res.end();
      return;
    }
    if (decodedPath === "/experience/") decodedPath = "/experience/index.html";

    const segments = decodedPath.split("/").filter(Boolean);
    if (segments.some((s) => s === ".." || s === "." || s.startsWith("."))) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Forbidden");
      return;
    }

    const targetPath = path.resolve(staged.publicDir, "." + decodedPath);
    const rel = path.relative(staged.publicDir, targetPath);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Forbidden");
      return;
    }

    if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Not Found");
      return;
    }

    const ext = path.extname(targetPath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    if (method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(targetPath).pipe(res);
  });

  const autoPort = Boolean(options.autoPort);
  const listenOnPort = (p) =>
    new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(p, "127.0.0.1", () => {
        server.removeListener("error", reject);
        resolve();
      });
    });

  try {
    await listenOnPort(requestedPort);
  } catch (err) {
    if (err && err.code === "EADDRINUSE" && autoPort && requestedPort !== 0) {
      await listenOnPort(0);
    } else if (err && err.code === "EADDRINUSE") {
      const friendly = new Error(
        `Port ${requestedPort} (127.0.0.1) zaten başka bir süreç tarafından kullanılıyor. ` +
        `Hiçbir süreç otomatik sonlandırılmadı ve seçilen port sessizce değiştirilmedi. ` +
        `Farklı bir portla başlatmak için: node scripts/build-sade-research.mjs --serve --port ${requestedPort + 1} ` +
        `veya otomatik boş port seçimi için: node scripts/build-sade-research.mjs --serve --auto-port`
      );
      friendly.code = "EADDRINUSE";
      friendly.port = requestedPort;
      throw friendly;
    } else {
      throw err;
    }
  }

  const addr = server.address();
  const url = `http://127.0.0.1:${addr.port}/`;
  return {
    server,
    url,
    port: addr.port,
    requestedPort,
    staged,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  let outDir = null;
  let serve = false;
  let port = 4174;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--out" && args[i + 1]) {
      outDir = args[i + 1];
      i += 1;
    } else if (args[i] === "--serve") {
      serve = true;
    } else if (args[i] === "--port" && args[i + 1]) {
      port = Number(args[i + 1]);
      i += 1;
    } else if (args[i] === "--auto-port") {
      port = 0;
    }
  }

  const staged = await stageSadeResearchConsole({ outDir });
  console.log("SADE Research Console — SocraTest / SADE by Alper Karaca (https://github.com/alperkaraca)");
  console.log(`Active Protocol: ${staged.activeProtocol.protocolId}@${staged.activeProtocol.version} (${staged.activeProtocol.status})`);
  console.log(`Protocol SHA-256: ${staged.activeProtocol.fingerprint}`);
  console.log(`SDK Artifact SHA-256: ${staged.pilotStage.sdkBuild.files.bundle.sha256}`);
  console.log(`Stage Dir: ${staged.publicDir}`);

  if (serve) {
    try {
      const running = await startSadeResearchServer({ staged, port });
      console.log(`Local Research Console URL: ${running.url}`);
      if (staged.experienceDraftProtocol) {
        console.log(`Human-Centered Participant Experience URL (${staged.experienceDraftProtocol.status.toUpperCase()}): ${running.url}experience/`);
      }
      console.log("Local-only 127.0.0.1 server active. Press Ctrl+C to stop.");
      const cleanup = async () => {
        await running.close();
        if (!outDir) {
          try { fs.rmSync(staged.workDir, { recursive: true, force: true }); } catch {}
        }
        process.exit(0);
      };
      process.once("SIGINT", cleanup);
      process.once("SIGTERM", cleanup);
    } catch (err) {
      console.error(`Hata: ${err.message}`);
      if (!outDir) {
        try { fs.rmSync(staged.workDir, { recursive: true, force: true }); } catch {}
      }
      process.exit(1);
    }
  }
}
