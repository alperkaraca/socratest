import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SADE_PUBLIC_API_VERSION } from "../src/sade/index.js";
import { buildSadeSdkPackage } from "../scripts/build-sade-sdk.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

test("P5E-CI-08: .github/workflows/sade-sdk-ci.yml enforces read-only permissions, npm ci, and Node 22/24/26 matrix", () => {
  const wfPath = path.join(REPO_ROOT, ".github/workflows/sade-sdk-ci.yml");
  assert.ok(fs.existsSync(wfPath), "CI workflow file must exist");
  const wf = fs.readFileSync(wfPath, "utf8");
  assert.match(wf, /permissions:\s*\n\s+contents:\s*read/);
  assert.match(wf, /node-version:\s*\[22,\s*24,\s*26\]/);
  assert.match(wf, /\bnpm ci\b/);
  assert.equal(/node-version:\s*\[[^\]]*\b(18|20)\b/.test(wf), false, "EOL Node 18/20 must not be in CI matrix");
});

test("P5E-CI-09: CI workflow executes typecheck, controlled-concurrency unit tests, Chromium E2E, 5 evals, and reproducible SDK build", () => {
  const wf = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/sade-sdk-ci.yml"), "utf8");
  for (const required of [
    "npm run sade:typecheck",
    "node --test --test-concurrency=2 tests/*.test.mjs",
    "node examples/sade-standalone.mjs",
    "node examples/sade-multi-session-service.mjs",
    "node scripts/build-sade-sdk.mjs",
    "npm pack --dry-run --json --ignore-scripts",
    "npm run test:e2e",
    "npm run test:e2e:22-3-1",
    "npm run eval:formal",
    "npm run eval:fuzzy",
    "npm run eval:argumentation",
    "npm run eval:strategy",
    "npm run eval:symbolic",
    "CHROMIUM_PATH"
  ]) {
    assert.ok(wf.includes(required), `CI workflow missing required step: ${required}`);
  }
});

test("P5E-BLD-10: scripts/build-sade-sdk.mjs refuses to build inside repository root", async () => {
  await assert.rejects(
    () => buildSadeSdkPackage({ outDir: path.join(REPO_ROOT, "dist") }),
    /Refusing to write SDK build artifacts inside repository root/
  );
});

test("P5E-BLD-11: consecutive clean SDK builds are byte-identical (reproducible SHA-256)", async () => {
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), "sade-repro-1-"));
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "sade-repro-2-"));
  try {
    const b1 = await buildSadeSdkPackage({ outDir: dir1 });
    const b2 = await buildSadeSdkPackage({ outDir: dir2 });
    assert.equal(b1.files.bundle.sha256, b2.files.bundle.sha256, "dist/index.js SHA-256 must be reproducible");
    assert.equal(b1.files.types.sha256, b2.files.types.sha256, "dist/index.d.ts SHA-256 must be reproducible");
    assert.equal(b1.files.bundle.bytes, b2.files.bundle.bytes);
    assert.equal(b1.files.types.bytes, b2.files.types.bytes);
  } finally {
    fs.rmSync(dir1, { recursive: true, force: true });
    fs.rmSync(dir2, { recursive: true, force: true });
  }
});

test("P5E-BLD-12: npm pack --dry-run packs exactly 4 files with zero secret, UI, or local-path leaks", async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-pack-dry-"));
  try {
    const buildRes = await buildSadeSdkPackage({ outDir: workDir });
    const dryRaw = execFileSync(
      "npm",
      ["pack", "--dry-run", "--json", "--ignore-scripts", buildRes.packageDir],
      { cwd: workDir, encoding: "utf8" }
    );
    const parsed = JSON.parse(dryRaw);
    const files = parsed[0].files.map((f) => f.path).sort();
    assert.deepEqual(files, ["README.md", "dist/index.d.ts", "dist/index.js", "package.json"]);

    const bundleText = fs.readFileSync(buildRes.files.bundle.path, "utf8");
    for (const forbidden of [
      "SOCRATEST_DB",
      "browser-engine.js",
      "GEMINI_API_KEY",
      "/working_dir/",
      "/Users/",
      "localStorage"
    ]) {
      assert.equal(bundleText.includes(forbidden), false, `Forbidden token leaked into dist/index.js: ${forbidden}`);
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

test("P5E-HYG-13: root package.json stays private, preserves app version 7.0.0, and API remains 0.1.0-rc.1", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.private, true);
  assert.equal(pkg.version, "7.0.0");
  assert.equal(pkg.exports, undefined, "Root package.json must not expose package exports");
  assert.equal(SADE_PUBLIC_API_VERSION, "0.1.0-rc.1");
});

test("P5E-HYG-14: .gitignore and .assetsignore guard SDK outputs and repo root has zero permanent build artifacts", () => {
  const gitignore = fs.readFileSync(path.join(REPO_ROOT, ".gitignore"), "utf8");
  const assetsignore = fs.readFileSync(path.join(REPO_ROOT, ".assetsignore"), "utf8");
  for (const pattern of ["dist/", "*.tgz", "sade-package/"]) {
    assert.ok(gitignore.includes(pattern), `.gitignore missing ${pattern}`);
    assert.ok(assetsignore.includes(pattern), `.assetsignore missing ${pattern}`);
  }
  assert.equal(fs.existsSync(path.join(REPO_ROOT, "dist")), false);
  assert.equal(fs.existsSync(path.join(REPO_ROOT, "sade-package")), false);
  const tgzFiles = fs.readdirSync(REPO_ROOT).filter((f) => f.endsWith(".tgz"));
  assert.deepEqual(tgzFiles, []);
});
