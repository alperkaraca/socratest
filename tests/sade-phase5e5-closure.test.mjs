import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildSadeSdkPackage } from "../scripts/build-sade-sdk.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const NO_COLOR_ENV = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" };

const CHECKOUT_V7_SHA = "3d3c42e5aac5ba805825da76410c181273ba90b1";
const SETUP_NODE_V7_SHA = "8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce";
const VERIFIED_COMMIT_SHORT = "9446ded";
const VERIFIED_RUN_ID = "49054414305";
const VERIFIED_RUN_URL = "https://github.com/alperkaraca/socratest/actions/runs/49054414305";

/**
 * Helper: builds SDK into isolated temp stage, packs a real tarball, installs it
 * via real `npm install --offline --ignore-scripts` into a fresh temp consumer
 * project outside REPO_ROOT, and executes the external service-runner fixture.
 */
async function runExternalInstalledConsumer() {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-external-service-consumer-"));
  const stageDir = path.join(workDir, "stage");
  const packDir = path.join(workDir, "pack");
  const consumerDir = path.join(workDir, "consumer");
  fs.mkdirSync(packDir, { recursive: true });
  fs.mkdirSync(consumerDir, { recursive: true });

  const buildRes = await buildSadeSdkPackage({ outDir: stageDir });
  const tgzName = execFileSync(
    "npm",
    ["pack", "--ignore-scripts", buildRes.packageDir],
    { cwd: packDir, encoding: "utf8", env: NO_COLOR_ENV }
  )
    .trim()
    .split("\n")
    .pop();
  const tgzPath = path.join(packDir, tgzName);
  assert.ok(fs.existsSync(tgzPath), "Packed local SDK tarball must exist");

  fs.writeFileSync(
    path.join(consumerDir, "package.json"),
    JSON.stringify(
      {
        name: "external-sade-service-consumer",
        version: "0.0.1",
        private: true,
        type: "module"
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  // Real offline npm installation of the local tarball (no manual copy shortcut)
  execFileSync(
    "npm",
    ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", tgzPath],
    { cwd: consumerDir, encoding: "utf8", env: NO_COLOR_ENV }
  );

  const fixtureSrc = path.join(
    REPO_ROOT,
    "tests/fixtures/sade-external-service-consumer/service-runner.mjs"
  );
  const runnerDest = path.join(consumerDir, "service-runner.mjs");
  fs.copyFileSync(fixtureSrc, runnerDest);

  const runnerText = fs.readFileSync(runnerDest, "utf8");
  assert.equal(runnerText.includes("../src/"), false, "External consumer must never use relative repo imports");
  assert.equal(fs.existsSync(path.join(consumerDir, "src")), false, "External consumer must not contain SocraTest src/");
  assert.equal(fs.existsSync(path.join(consumerDir, "index.html")), false, "External consumer must not contain index.html");

  // Silent import verification from installed node_modules/@sade-local-rc/core
  const silentCheckScript = path.join(consumerDir, "silent-import.mjs");
  fs.writeFileSync(
    silentCheckScript,
    `import * as sade from "@sade-local-rc/core";\nif (!sade.createSession) process.exit(2);\n`,
    "utf8"
  );
  const silentRes = spawnSync(process.execPath, [silentCheckScript], {
    cwd: consumerDir,
    encoding: "utf8",
    env: NO_COLOR_ENV
  });

  const rawOut = execFileSync(process.execPath, [runnerDest], {
    cwd: consumerDir,
    encoding: "utf8",
    env: NO_COLOR_ENV
  });

  return {
    workDir,
    consumerDir,
    tgzPath,
    silentRes,
    report: JSON.parse(rawOut.trim())
  };
}

let cachedExternal = null;
async function getExternalRun() {
  if (!cachedExternal) {
    cachedExternal = await runExternalInstalledConsumer();
  }
  return cachedExternal;
}

test.after(() => {
  if (cachedExternal?.workDir) {
    fs.rmSync(cachedExternal.workDir, { recursive: true, force: true });
    cachedExternal = null;
  }
});

test("P5E5-CI-01: GitHub Actions workflow pins official v7 checkout and setup-node by full commit SHA (no legacy @v4)", () => {
  const wf = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/sade-sdk-ci.yml"), "utf8");
  assert.equal(wf.includes("actions/checkout@v4"), false, "Legacy actions/checkout@v4 must be removed");
  assert.equal(wf.includes("actions/setup-node@v4"), false, "Legacy actions/setup-node@v4 must be removed");
  assert.ok(wf.includes(`actions/checkout@${CHECKOUT_V7_SHA}`), "checkout must be pinned to verified v7.0.1 SHA");
  assert.ok(wf.includes(`actions/setup-node@${SETUP_NODE_V7_SHA}`), "setup-node must be pinned to verified v7.2.0 SHA");
  assert.match(wf, /v7\.0\.1/);
  assert.match(wf, /v7\.2\.0/);
  assert.match(wf, /permissions:\s*\n\s+contents:\s*read/);
});

test("P5E5-CI-02: Node 22/24/26 matrix, triggers, npm ci, and reproducibility checks are preserved", () => {
  const wf = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/sade-sdk-ci.yml"), "utf8");
  assert.match(wf, /node-version:\s*\[22,\s*24,\s*26\]/);
  assert.match(wf, /workflow_dispatch:/);
  assert.match(wf, /\bnpm ci\b/);
  assert.ok(wf.includes("npm run sade:typecheck"));
  assert.ok(wf.includes("node --test --test-concurrency=2 tests/*.test.mjs"));
  assert.ok(wf.includes("node scripts/build-sade-sdk.mjs"));
  assert.ok(wf.includes("npm pack --dry-run --json --ignore-scripts"));
});

test("P5E5-CI-03: Chromium E2E and 5 deterministic evaluation suites are preserved on Node 22 job", () => {
  const wf = fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/sade-sdk-ci.yml"), "utf8");
  for (const step of [
    "CHROMIUM_PATH",
    "npm run test:e2e",
    "npm run test:e2e:22-3-1",
    "npm run eval:formal",
    "npm run eval:fuzzy",
    "npm run eval:argumentation",
    "npm run eval:strategy",
    "npm run eval:symbolic"
  ]) {
    assert.ok(wf.includes(step), `Workflow missing preserved step: ${step}`);
  }
});

test("P5E5-DOC-04: Last verified GitHub Actions run (9446ded / 49054414305) is accurately documented with Node 22/24/26 results", () => {
  const readyDoc = fs.readFileSync(path.join(REPO_ROOT, "docs/sade-sdk-release-readiness.md"), "utf8");
  const compatDoc = fs.readFileSync(path.join(REPO_ROOT, "docs/sade-api-compatibility-matrix.md"), "utf8");
  const pilotDoc = fs.readFileSync(path.join(REPO_ROOT, "docs/sade-sdk-private-pilot.md"), "utf8");

  for (const doc of [readyDoc, compatDoc, pilotDoc]) {
    assert.ok(doc.includes(VERIFIED_COMMIT_SHORT), "Doc must reference verified commit 9446ded");
    assert.ok(doc.includes(VERIFIED_RUN_ID), "Doc must reference verified run ID 49054414305");
    assert.ok(doc.includes(VERIFIED_RUN_URL), "Doc must include verified run URL");
  }
  assert.ok(readyDoc.includes("PENDING NEW CI VERIFICATION"), "Release readiness must honestly mark Phase 5E.5 candidate as pending new CI");
  assert.ok(readyDoc.includes("LOCAL GATES PASS — REMOTE CI PENDING"), "Release readiness must use honest closure verdict before remote CI");
});

test("P5E5-DOC-05: Stale NOT_RUN_PENDING_PUSH status is completely removed from SDK docs", () => {
  for (const rel of [
    "docs/sade-sdk-release-readiness.md",
    "docs/sade-api-compatibility-matrix.md",
    "docs/sade-sdk-private-pilot.md",
    "docs/sade-public-api.md"
  ]) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    assert.equal(text.includes("NOT_RUN_PENDING_PUSH"), false, `Stale NOT_RUN_PENDING_PUSH found in ${rel}`);
  }
});

test("P5E5-PKG-06: Real offline local tarball installation succeeds into isolated external consumer project", async () => {
  const ext = await getExternalRun();
  const installedPkg = path.join(ext.consumerDir, "node_modules/@sade-local-rc/core/package.json");
  assert.ok(fs.existsSync(installedPkg), "node_modules/@sade-local-rc/core/package.json must be installed by npm");
  assert.equal(ext.silentRes.status, 0);
  assert.equal(ext.silentRes.stdout, "", "Importing installed @sade-local-rc/core must emit zero stdout");
  assert.equal(ext.silentRes.stderr, "", "Importing installed @sade-local-rc/core must emit zero stderr");
});

test("P5E5-PKG-07: External consumer resolves @sade-local-rc/core from its own node_modules outside repo", async () => {
  const ext = await getExternalRun();
  const resolved = ext.report.resolvedEntryPath;
  const expectedPrefix = fs.realpathSync(path.join(ext.consumerDir, "node_modules/@sade-local-rc/core"));
  assert.ok(resolved.startsWith(expectedPrefix), `Expected module resolution under ${expectedPrefix}, got ${resolved}`);
  assert.equal(resolved.startsWith(fs.realpathSync(REPO_ROOT)), false, "Resolved module must not point into SocraTest repo");
  assert.equal(ext.report.apiVersion, "0.1.0-rc.1");
});

test("P5E5-ISO-08: Two tenants run independent Modus Ponens with zero cross-tenant data leakage and isolated clear()", async () => {
  const { report } = await getExternalRun();
  assert.equal(report.alpha.derivedCount, 1);
  assert.equal(report.alpha.queryStatus, "entailed");
  assert.equal(report.alpha.verified, true);
  assert.equal(report.beta.derivedCount, 1);
  assert.equal(report.beta.queryStatus, "entailed");
  assert.equal(report.beta.verified, true);
  assert.equal(report.crossTenantStatus, "unknown");
  assert.equal(report.betaAfterClear, 0);
  assert.equal(report.alphaStatusAfterBetaClear, "entailed");
  assert.equal(report.activeSessionsAfterCleanup, 0);
});

test("P5E5-ISO-09: Both tenants produce deterministic local prf_1 and unique tenant-scoped proof IDs", async () => {
  const { report } = await getExternalRun();
  assert.equal(report.alpha.localProofId, "prf_1");
  assert.equal(report.beta.localProofId, "prf_1");
  assert.equal(report.alpha.scopedProofId, "tenant-alpha:prf_1");
  assert.equal(report.beta.scopedProofId, "tenant-beta:prf_1");
  assert.notEqual(report.alpha.scopedProofId, report.beta.scopedProofId);
});

test("P5E5-SNAP-10: JSON snapshot round-trip preserves inference parity and unsupported version rolls back atomically", async () => {
  const { report } = await getExternalRun();
  assert.equal(report.restored.queryStatus, "entailed");
  assert.equal(report.restored.localProofId, report.alpha.localProofId);
  assert.equal(report.restored.verified, true);
  assert.equal(report.unsupportedRejected, true);
  assert.equal(report.restoredStatusAfterBadSnap, "entailed");
  assert.equal(report.restoredPropCountAfterBadSnap, 2);
});

test("P5E5-SEC-11: External consumer rejects tampered proof traces, isolates unconfirmed drafts, and preserves fuzzy/crisp boundary", async () => {
  const { report } = await getExternalRun();
  assert.equal(report.tamperedVerified, false);
  assert.equal(report.unconfirmedDraftGenerated, true);
  assert.equal(report.unconfirmedDerivedCount, 0);
  assert.equal(report.fuzzyWorkspaceValid, true);
  assert.equal(report.fuzzyCrispPromotedCount, 0);
});

test("P5E5-AUTH-12: Installed SDK package metadata carries Alper Karaca attribution with zero leakage into logical payloads", async () => {
  const { report } = await getExternalRun();
  assert.equal(report.packageMeta.name, "@sade-local-rc/core");
  assert.equal(report.packageMeta.version, "0.1.0-rc.1");
  assert.equal(report.packageMeta.authorName, "Alper Karaca");
  assert.equal(report.packageMeta.authorUrl, "https://github.com/alperkaraca");
  assert.ok(report.packageMeta.repositoryUrl.includes("alperkaraca/socratest"));
  assert.equal(report.noAttributionInPayloads, true);
});

test("P5E5-REG-13: Existing in-repo multi-session service example remains intact and operational", () => {
  const out = execFileSync(
    process.execPath,
    [path.join(REPO_ROOT, "examples/sade-multi-session-service.mjs")],
    { cwd: REPO_ROOT, encoding: "utf8", env: NO_COLOR_ENV }
  );
  assert.ok(out.includes("API v0.1.0-rc.1"));
  assert.ok(out.includes("Alper Karaca"));
  assert.ok(out.includes("tenant-alpha:prf_1"));
  assert.ok(out.includes("tenant-beta:prf_1"));
  assert.ok(out.includes("Active sessions remaining: 0"));
});
