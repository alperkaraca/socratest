import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { buildSadeSdkPackage, REPO_ROOT } from "../scripts/build-sade-sdk.mjs";

test("SC-R0.1: installed SDK agrees with its strict TypeScript runtime contracts", async t => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "sade-rc2-contract-"));
  t.after(() => fs.rmSync(workDir, { recursive: true, force: true }));
  const stage = await buildSadeSdkPackage({ outDir: workDir });
  const [pack] = JSON.parse(execFileSync(
    "npm", ["pack", "--json", "--ignore-scripts", stage.packageDir], { cwd: workDir, encoding: "utf8" }
  ));
  const consumer = path.join(workDir, "consumer");
  fs.mkdirSync(consumer);
  fs.writeFileSync(path.join(consumer, "package.json"), JSON.stringify({
    name: "sade-runtime-contract-consumer", private: true, type: "module"
  }));
  execFileSync("npm", [
    "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", path.join(workDir, pack.filename)
  ], { cwd: consumer });
  fs.copyFileSync(
    path.join(REPO_ROOT, "tests/fixtures/sade-typescript-consumer/runtime-contract.ts"),
    path.join(consumer, "runtime-contract.ts")
  );
  fs.writeFileSync(path.join(consumer, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      strict: true, skipLibCheck: false, noUnusedLocals: true, noUnusedParameters: true,
      noEmitOnError: true, target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext",
      outDir: "out"
    },
    files: ["runtime-contract.ts"]
  }));
  const tsc = path.join(REPO_ROOT, "node_modules/typescript/bin/tsc");
  const diagnostics = execFileSync(process.execPath, [tsc, "--project", "tsconfig.json"], {
    cwd: consumer,
    encoding: "utf8"
  });
  assert.equal(diagnostics, "");
  const installed = await import(pathToFileURL(path.join(consumer, "out/runtime-contract.js")).href);
  for (const [name, contract] of Object.entries(installed.runtimeContracts)) {
    await t.test(name, contract);
  }
});
