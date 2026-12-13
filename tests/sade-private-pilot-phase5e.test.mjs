import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createSession, AST, verifyProofTrace } from "../src/sade/index.js";
import { createMultiSessionReasoningService } from "../examples/sade-multi-session-service.mjs";
import { buildSadeSdkPackage } from "../scripts/build-sade-sdk.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const NO_COLOR_ENV = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" };

test("P5E-PILOT-15: examples/sade-standalone.mjs runs cleanly with attribution and verified parity", () => {
  const out = execFileSync(process.execPath, [path.join(REPO_ROOT, "examples/sade-standalone.mjs")], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    env: NO_COLOR_ENV
  });
  assert.ok(out.includes("API v0.1.0-rc.1"));
  assert.ok(out.includes("Alper Karaca"));
  assert.ok(out.includes("https://github.com/alperkaraca"));
  assert.ok(out.includes("Replay verified: true"));
  assert.ok(out.includes("Exact parity with Session A: true"));
});

test("P5E-PILOT-16: examples/sade-multi-session-service.mjs isolates tenants, scopes proof IDs, and cleans up", () => {
  const out = execFileSync(
    process.execPath,
    [path.join(REPO_ROOT, "examples/sade-multi-session-service.mjs")],
    { cwd: REPO_ROOT, encoding: "utf8", env: NO_COLOR_ENV }
  );
  assert.ok(out.includes("Alper Karaca"));
  assert.ok(out.includes("tenant-alpha:prf_1"));
  assert.ok(out.includes("tenant-beta:prf_1"));
  assert.ok(out.includes("Alpha querying Beta's conclusion: unknown"));
  assert.ok(out.includes("Local Proof ID parity: true"));
  assert.ok(out.includes("Active sessions remaining: 0"));
});

test("P5E-PILOT-17: multi-session service protects active tenant state via atomic rollback on malformed snapshot", () => {
  const service = createMultiSessionReasoningService();
  service.createTenantSession("tenant-guard");
  service.acceptConfirmed(
    "tenant-guard",
    {
      kind: "literal",
      atom: "ilk_onay",
      statement: "İlk onaylı önerme.",
      quote: "İlk onaylı önerme.",
      negated: false,
      modality: "descriptive",
      scope: "genel",
      ast: AST.prop("ilk_onay")
    },
    "İlk onaylı önerme."
  );

  assert.throws(() => {
    service.restoreSnapshotJson(
      "tenant-guard",
      JSON.stringify({ version: 99, propositions: [] })
    );
  });

  const report = service.evaluateAndVerify("tenant-guard", AST.prop("ilk_onay"), {
    scope: "genel",
    modality: "descriptive"
  });
  assert.equal(report.propositionCount, 1);
  assert.equal(report.queryStatus, "entailed");
  service.destroyTenantSession("tenant-guard");
});

test("P5E-PILOT-18: Phase 5E/5E.5 docs document Node 22/24/26 policy, verified CI run, honest pending candidate status, attribution, and scientific caveat", () => {
  const pilotDoc = fs.readFileSync(path.join(REPO_ROOT, "docs/sade-sdk-private-pilot.md"), "utf8");
  const compatDoc = fs.readFileSync(path.join(REPO_ROOT, "docs/sade-api-compatibility-matrix.md"), "utf8");
  const readyDoc = fs.readFileSync(path.join(REPO_ROOT, "docs/sade-sdk-release-readiness.md"), "utf8");
  const apiDoc = fs.readFileSync(path.join(REPO_ROOT, "docs/sade-public-api.md"), "utf8");

  assert.ok(pilotDoc.includes("Pilot A") && pilotDoc.includes("Pilot D"));
  assert.ok(pilotDoc.includes("automated/synthetic") || pilotDoc.includes("otomatik ve sentetik"));
  assert.ok(compatDoc.includes("Node.js 22") && compatDoc.includes("Node.js 24") && compatDoc.includes("Node.js 26"));
  assert.ok(compatDoc.includes("EOL"));
  assert.equal(readyDoc.includes("NOT_RUN_PENDING_PUSH"), false, "Stale NOT_RUN_PENDING_PUSH must be removed");
  assert.equal(compatDoc.includes("NOT_RUN_PENDING_PUSH"), false, "Stale NOT_RUN_PENDING_PUSH must be removed from compatibility matrix");
  assert.ok(readyDoc.includes("9446ded") && readyDoc.includes("49054414305"));
  assert.ok(readyDoc.includes("https://github.com/alperkaraca/socratest/actions/runs/49054414305"));
  assert.ok(readyDoc.includes("PENDING NEW CI VERIFICATION"));
  assert.ok(apiDoc.includes("types/sade-public-api.d.ts"));
  for (const doc of [pilotDoc, compatDoc, readyDoc, apiDoc]) {
    assert.ok(doc.includes("Alper Karaca"), "Each SDK doc must credit Alper Karaca");
    assert.ok(doc.includes("dış dünyada doğru olduğunu kanıtlamaz"), "Each SDK doc must include scientific integrity caveat");
  }
});

test("P5E-AUTH-19: repo root metadata, source headers, README, index.html, and examples carry consistent Alper Karaca attribution", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.author?.name, "Alper Karaca");
  assert.equal(pkg.author?.url, "https://github.com/alperkaraca");
  assert.equal(pkg.homepage, "https://github.com/alperkaraca/socratest");
  assert.equal(pkg.repository?.url, "git+https://github.com/alperkaraca/socratest.git");

  for (const relPath of [
    "README.md",
    "src/sade/index.js",
    "types/sade-public-api.d.ts",
    "index.html",
    "examples/sade-standalone.mjs",
    "examples/sade-multi-session-service.mjs"
  ]) {
    const text = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
    assert.ok(text.includes("Alper Karaca"), `${relPath} missing Alper Karaca attribution`);
    assert.ok(text.includes("https://github.com/alperkaraca"), `${relPath} missing GitHub URL`);
  }
});

test("P5E-AUTH-20: staged isolated SDK package.json and README.md carry verified attribution and Node >=22 engine", async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-auth-pkg-"));
  try {
    const buildRes = await buildSadeSdkPackage({ outDir: workDir });
    const pkg = JSON.parse(fs.readFileSync(path.join(buildRes.packageDir, "package.json"), "utf8"));
    const readme = fs.readFileSync(path.join(buildRes.packageDir, "README.md"), "utf8");

    assert.equal(pkg.private, true);
    assert.equal(pkg.version, "0.1.0-rc.1");
    assert.equal(pkg.author?.name, "Alper Karaca");
    assert.equal(pkg.author?.url, "https://github.com/alperkaraca");
    assert.equal(pkg.repository?.url, "git+https://github.com/alperkaraca/socratest.git");
    assert.equal(pkg.engines?.node, ">=22.0.0");
    assert.equal(pkg.types, "./dist/index.d.ts");
    assert.equal(pkg.exports?.["."]?.types, "./dist/index.d.ts");
    assert.equal(pkg.exports?.["."]?.import, "./dist/index.js");
    assert.ok(readme.includes("Alper Karaca"));
    assert.ok(readme.includes("https://github.com/alperkaraca"));
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

test("P5E-AUTH-21: importing src/sade/index.js produces zero stdout and zero stderr output", () => {
  const tmpScript = path.join(os.tmpdir(), `sade-silent-import-${process.pid}-${Date.now()}.mjs`);
  try {
    const entryUrl = pathToFileURL(path.join(REPO_ROOT, "src/sade/index.js")).href;
    fs.writeFileSync(tmpScript, `import * as api from ${JSON.stringify(entryUrl)};\nif (!api.createSession) process.exit(2);\n`);
    const res = spawnSync(process.execPath, [tmpScript], { encoding: "utf8" });
    assert.equal(res.status, 0);
    assert.equal(res.stdout, "", "Importing src/sade/index.js must emit zero stdout");
    assert.equal(res.stderr, "", "Importing src/sade/index.js must emit zero stderr");
  } finally {
    fs.rmSync(tmpScript, { force: true });
  }
});

test("P5E-AUTH-22: attribution metadata never alters snapshot, reasoning, or proof trace payloads", () => {
  const session = createSession();
  session.accept(
    {
      kind: "literal",
      atom: "a",
      statement: "A doğrudur.",
      quote: "A doğrudur.",
      negated: false,
      modality: "descriptive",
      scope: "genel",
      ast: AST.prop("a")
    },
    "A doğrudur.",
    "user"
  );
  session.accept(
    {
      kind: "rule",
      atom: "b",
      conditions: ["a"],
      statement: "A ise B doğrudur.",
      quote: "A ise B doğrudur.",
      negated: false,
      modality: "descriptive",
      scope: "genel",
      ast: AST.implies(AST.prop("a"), AST.prop("b"))
    },
    "A ise B doğrudur.",
    "user"
  );
  const snapJson = JSON.stringify(session.snapshot());
  const reasonRes = session.reason();
  const proofJson = JSON.stringify(reasonRes.proofs);
  const recordMap = new Map([
    ...session.list().map((r) => [r.id, r]),
    ...reasonRes.derived.map((d) => [d.id, d])
  ]);
  const replay = verifyProofTrace(reasonRes.proofs[0], recordMap, reasonRes.derived[0].ast);

  assert.equal(replay.verified, true);
  assert.equal(snapJson.includes("Alper Karaca"), false);
  assert.equal(proofJson.includes("Alper Karaca"), false);
  assert.equal(snapJson.includes("github.com"), false);
  assert.equal(proofJson.includes("github.com"), false);
});
