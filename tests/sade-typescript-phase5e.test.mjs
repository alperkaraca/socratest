import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as sadeApi from "../src/sade/index.js";
import { buildSadeSdkPackage } from "../scripts/build-sade-sdk.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const DTS_PATH = path.join(REPO_ROOT, "types/sade-public-api.d.ts");
const TSC_BIN = path.join(REPO_ROOT, "node_modules/.bin/tsc");

test("P5E-TYPE-01: types/sade-public-api.d.ts declares all 48 runtime exports of src/sade/index.js", () => {
  assert.ok(fs.existsSync(DTS_PATH), "types/sade-public-api.d.ts must exist");
  const dts = fs.readFileSync(DTS_PATH, "utf8");
  const runtimeExports = Object.keys(sadeApi).sort();
  assert.equal(runtimeExports.length, 48, "Expected 48 public exports in src/sade/index.js");

  const declared = new Set();
  for (const m of dts.matchAll(/^export\s+declare\s+(?:const|function)\s+([A-Za-z0-9_]+)/gm)) {
    declared.add(m[1]);
  }

  const missing = runtimeExports.filter((name) => !declared.has(name));
  const extra = [...declared].filter((name) => !runtimeExports.includes(name));
  assert.deepEqual(missing, [], `Missing .d.ts declarations: ${missing.join(", ")}`);
  assert.deepEqual(extra, [], `Unexpected extra value declarations: ${extra.join(", ")}`);
});

test("P5E-TYPE-02: types/sade-public-api.d.ts contains zero `any` cheating", () => {
  const dts = fs.readFileSync(DTS_PATH, "utf8");
  const stripped = dts.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.equal(/\bany\b/.test(stripped), false, "types/sade-public-api.d.ts must not use `any`");
});

test("P5E-TYPE-03: strict tsc --noEmit passes positive and @ts-expect-error negative consumer fixtures", () => {
  const tsconfig = path.join(REPO_ROOT, "tests/fixtures/sade-typescript-consumer/tsconfig.json");
  const out = execFileSync(TSC_BIN, ["--project", tsconfig, "--noEmit"], {
    cwd: REPO_ROOT,
    encoding: "utf8"
  });
  assert.equal(out.trim(), "", "tsc should exit cleanly with no diagnostics");
});

test("P5E-TYPE-04: FormalAstNode covers all 13 AST node types and restore() accepts unknown", () => {
  const dts = fs.readFileSync(DTS_PATH, "utf8");
  const expectedNodes = [
    "Proposition",
    "Constant",
    "Variable",
    "Predicate",
    "Negation",
    "Conjunction",
    "Disjunction",
    "Implication",
    "Universal",
    "Existential",
    "Normative",
    "DefeasibleRule",
    "Exception"
  ];
  for (const nodeType of expectedNodes) {
    assert.ok(
      dts.includes(`readonly type: "${nodeType}"`),
      `Missing discriminated AST node type: ${nodeType}`
    );
  }
  assert.match(dts, /restore\(snap:\s*unknown\):\s*void;/);
});

test("P5E-TYPE-05: TmsState honestly types retractPremises method and structuredClone caveat", () => {
  const dts = fs.readFileSync(DTS_PATH, "utf8");
  assert.match(dts, /export interface TmsState[\s\S]*retractPremises\(/);
  assert.match(dts, /structuredClone/);
});

test("P5E-TYPE-06: built SDK tarball resolves both JS ESM and dist/index.d.ts in isolated external TypeScript consumer", async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-ts-tarball-"));
  try {
    const buildRes = await buildSadeSdkPackage({ outDir: path.join(workDir, "stage") });
    const packDir = path.join(workDir, "pack");
    fs.mkdirSync(packDir, { recursive: true });
    const tgzName = execFileSync(
      "npm",
      ["pack", "--ignore-scripts", buildRes.packageDir],
      { cwd: packDir, encoding: "utf8" }
    ).trim().split("\n").pop();
    const tgzPath = path.join(packDir, tgzName);

    const consumerDir = path.join(workDir, "consumer");
    const pkgInstallDir = path.join(consumerDir, "node_modules/@sade-local-rc/core");
    fs.mkdirSync(pkgInstallDir, { recursive: true });
    execFileSync("tar", ["-xzf", tgzPath, "--strip-components=1", "-C", pkgInstallDir]);

    fs.writeFileSync(
      path.join(consumerDir, "package.json"),
      JSON.stringify({ name: "ts-tarball-consumer", private: true, type: "module" }, null, 2)
    );
    fs.writeFileSync(
      path.join(consumerDir, "tsconfig.json"),
      JSON.stringify(
        {
          compilerOptions: {
            strict: true,
            noEmit: true,
            target: "ES2022",
            module: "NodeNext",
            moduleResolution: "NodeNext",
            skipLibCheck: false
          },
          include: ["./consumer.ts"]
        },
        null,
        2
      )
    );
    fs.writeFileSync(
      path.join(consumerDir, "consumer.ts"),
      `import { SADE_PUBLIC_API_VERSION, createSession, AST, evaluateQuery } from "@sade-local-rc/core";
const v: "0.1.0-rc.1" = SADE_PUBLIC_API_VERSION;
const s = createSession();
s.accept({
  kind: "literal",
  atom: "a",
  statement: "A",
  quote: "A",
  negated: false,
  modality: "descriptive",
  scope: "genel",
  ast: AST.prop("a")
}, "A", "user");
const res = s.reason();
const q = evaluateQuery(res, AST.prop("a"));
export const out = { v, status: q.status };
`
    );

    const tscOut = execFileSync(TSC_BIN, ["--project", path.join(consumerDir, "tsconfig.json"), "--noEmit"], {
      cwd: consumerDir,
      encoding: "utf8"
    });
    assert.equal(tscOut.trim(), "");

    // Verify runtime ESM resolution from the exact same installed tarball
    const runtimeCheck = path.join(consumerDir, "run.mjs");
    fs.writeFileSync(
      runtimeCheck,
      `import { SADE_PUBLIC_API_VERSION, createSession, AST, evaluateQuery } from "@sade-local-rc/core";
const s = createSession();
s.accept({ kind: "literal", atom: "a", statement: "A", quote: "A", negated: false, modality: "descriptive", scope: "genel", ast: AST.prop("a") }, "A", "user");
const q = evaluateQuery(s.reason(), AST.prop("a"));
console.log(JSON.stringify({ version: SADE_PUBLIC_API_VERSION, status: q.status }));
`
    );
    const runOut = JSON.parse(execFileSync(process.execPath, [runtimeCheck], { cwd: consumerDir, encoding: "utf8" }));
    assert.equal(runOut.version, "0.1.0-rc.1");
    assert.equal(runOut.status, "entailed");
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

test("P5E-TYPE-07: staged dist/index.d.ts is byte-identical to types/sade-public-api.d.ts", async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-dts-parity-"));
  try {
    const buildRes = await buildSadeSdkPackage({ outDir: workDir });
    const srcBuf = fs.readFileSync(DTS_PATH);
    const builtBuf = fs.readFileSync(buildRes.files.types.path);
    assert.equal(Buffer.compare(srcBuf, builtBuf), 0, "dist/index.d.ts must match types/sade-public-api.d.ts byte-for-byte");
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});
