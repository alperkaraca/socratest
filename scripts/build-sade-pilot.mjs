/**
 * SADE Argument Workbench — Isolated Pilot Builder & Local Server (Phase 5F)
 *
 * Project: SocraTest / SADE
 * Creator & Lead Developer: Alper Karaca (https://github.com/alperkaraca)
 * Repository: https://github.com/alperkaraca/socratest
 *
 * Builds the independent pilot product outside the SocraTest repository using
 * a real offline `npm install` of the packed `@sade-local-rc/core` tarball.
 * Never serves or imports `../src/sade/index.js` at runtime.
 *
 * Usage:
 *   node scripts/build-sade-pilot.mjs [--out /path/to/dir] [--serve] [--port 0]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildSadeSdkPackage, REPO_ROOT } from "./build-sade-sdk.mjs";

const __filename = fileURLToPath(import.meta.url);
const PILOT_SRC_DIR = path.join(REPO_ROOT, "pilots/sade-argument-workbench");
const NO_COLOR_ENV = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" };

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml"
};

/**
 * Stages the independent SADE Argument Workbench outside REPO_ROOT using a
 * real offline `npm install` of the locally packed `@sade-local-rc/core` tarball.
 */
export async function stageSadePilotApp(options = {}) {
  const workDir = options.outDir
    ? path.resolve(options.outDir)
    : fs.mkdtempSync(path.join(os.tmpdir(), "sade-pilot-workbench-"));

  const relToRepo = path.relative(REPO_ROOT, workDir);
  if (!relToRepo.startsWith("..") && !path.isAbsolute(relToRepo)) {
    throw new Error(`Refusing to stage pilot artifacts inside repository root: ${workDir}`);
  }

  const sdkStageDir = path.join(workDir, "sdk-stage");
  const packDir = path.join(workDir, "pack");
  const pilotDir = path.join(workDir, "pilot-app");
  const publicDir = path.join(pilotDir, "public");
  const vendorDir = path.join(publicDir, "vendor/sade-core");

  fs.mkdirSync(packDir, { recursive: true });
  fs.mkdirSync(vendorDir, { recursive: true });

  // 1. Build isolated SDK package
  const sdkBuild = options.sdkBuild ?? await buildSadeSdkPackage({ outDir: sdkStageDir });

  // 2. Pack real local tarball
  const tgzName = execFileSync(
    "npm",
    ["pack", "--ignore-scripts", sdkBuild.packageDir],
    { cwd: packDir, encoding: "utf8", env: NO_COLOR_ENV }
  )
    .trim()
    .split("\n")
    .pop();
  const tgzPath = path.join(packDir, tgzName);

  // 3. Install tarball offline into isolated pilot project
  fs.writeFileSync(
    path.join(pilotDir, "package.json"),
    JSON.stringify(
      {
        name: "sade-argument-workbench",
        version: "0.1.0-pilot",
        private: true,
        type: "module",
        description: "SADE Argument Workbench — Independent Pilot Product by Alper Karaca"
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  execFileSync(
    "npm",
    ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", tgzPath],
    { cwd: pilotDir, encoding: "utf8", env: NO_COLOR_ENV }
  );

  // 4. Copy installed SDK dist bundle & package metadata into browser-servable vendor dir
  const installedPkgDir = path.join(pilotDir, "node_modules/@sade-local-rc/core");
  const installedBundle = path.join(installedPkgDir, "dist/index.js");
  const installedPkgJson = path.join(installedPkgDir, "package.json");
  if (!fs.existsSync(installedBundle)) {
    throw new Error(`Installed SDK bundle missing at ${installedBundle}`);
  }
  fs.copyFileSync(installedBundle, path.join(vendorDir, "index.js"));
  fs.copyFileSync(installedPkgJson, path.join(vendorDir, "package.json"));

  // 5. Copy pilot frontend files
  for (const filename of ["index.html", "app.js", "styles.css", "README.md"]) {
    fs.copyFileSync(path.join(PILOT_SRC_DIR, filename), path.join(publicDir, filename));
  }

  return {
    workDir,
    pilotDir,
    publicDir,
    installedPkgDir,
    installedBundle,
    tgzPath,
    sdkBuild
  };
}

/**
 * Starts a local 127.0.0.1 HTTP server serving the staged independent pilot app.
 */
export async function startSadePilotServer(options = {}) {
  const staged = options.staged || (await stageSadePilotApp({ outDir: options.outDir }));
  const requestedPort = Number.isInteger(options.port) ? options.port : 0;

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

    let reqUrl;
    let relPath;
    try {
      reqUrl = new URL(rawUrl, "http://127.0.0.1");
      relPath = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Bad Request");
      return;
    }

    if (relPath.includes("\0") || relPath.includes("\\")) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Bad Request");
      return;
    }

    // Block raw or encoded path traversal and hidden dotfiles
    const rawPathPart = rawUrl.split("?")[0];
    if (/(?:^|\/)(?:\.\.|%2e%2e|%2e\.|\.%2e)(?:\/|$)/i.test(rawPathPart)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Forbidden");
      return;
    }

    if (relPath === "/") relPath = "/index.html";
    const segments = relPath.split("/").filter(Boolean);
    if (segments.some((seg) => seg === ".." || seg === "." || seg.startsWith("."))) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Forbidden");
      return;
    }

    const resolved = path.resolve(staged.publicDir, "." + relPath);
    if (!resolved.startsWith(staged.publicDir + path.sep) && resolved !== staged.publicDir) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Forbidden");
      return;
    }

    if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
      res.end("Not Found");
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    if (method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(resolved).pipe(res);
  });

  await new Promise((resolve) => server.listen(requestedPort, "127.0.0.1", resolve));
  const addr = server.address();
  const url = `http://127.0.0.1:${addr.port}/`;

  return {
    url,
    port: addr.port,
    staged,
    server,
    async close() {
      await new Promise((resolve) => server.close(resolve));
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const args = process.argv.slice(2);
  let outDir = null;
  let shouldServe = false;
  let port = 0;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--out" && args[i + 1]) {
      outDir = args[i + 1];
      i += 1;
    } else if (args[i] === "--serve") {
      shouldServe = true;
    } else if (args[i] === "--port" && args[i + 1]) {
      port = Number(args[i + 1]) || 0;
      i += 1;
    }
  }

  console.log("SADE Argument Workbench — Powered by SADE | Developed by Alper Karaca (https://github.com/alperkaraca)");
  if (shouldServe) {
    const running = await startSadePilotServer({ outDir, port });
    console.log(`Pilot staged at: ${running.staged.pilotDir}`);
    console.log(`SDK version: ${running.staged.sdkBuild.version}`);
    console.log(`Local server running at: ${running.url} (127.0.0.1 only, Ctrl+C to stop)`);
  } else {
    const staged = await stageSadePilotApp({ outDir });
    console.log(`Pilot staged at: ${staged.pilotDir}`);
    console.log(`Installed SDK: ${staged.installedPkgDir}`);
    console.log(`SDK version: ${staged.sdkBuild.version}`);
    console.log("Run with --serve to launch the local 127.0.0.1 pilot server.");
  }
}
