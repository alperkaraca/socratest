import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../scripts/build-sade-sdk.mjs";

const readDoc = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");

test("P5F-DIST-18: Distribution strategy covers Models A–D, recommends Model A until gates close, and defines SemVer/RC/rollback policy", () => {
  const distDoc = readDoc("docs/sade-distribution-strategy.md");
  for (const token of [
    "Model A",
    "Model B",
    "Model C",
    "Model D",
    "OWNER DECISION PENDING",
    "SemVer",
    "0.1.0-rc.1",
    "Alper Karaca",
    "https://github.com/alperkaraca"
  ]) {
    assert.ok(distDoc.includes(token), `Distribution strategy doc must contain '${token}'`);
  }
});

test("P5F-LIC-19: No LICENSE file was auto-created, zero third-party code bundled is documented, and licensing decision stays OWNER DECISION PENDING", () => {
  for (const name of ["LICENSE", "LICENSE.md", "LICENSE.txt"]) {
    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, name)),
      false,
      `Phase 5F must NOT auto-create ${name} without explicit owner decision`
    );
  }

  const licDoc = readDoc("docs/sade-licensing-decision.md");
  for (const token of [
    "MIT",
    "Apache-2.0",
    "MPL-2.0",
    "Commercial",
    "Dual-Licensing",
    "OWNER DECISION PENDING",
    "NO LICENSE FILE IN REPOSITORY ROOT",
    "zero third-party npm runtime dependencies",
    "Alper Karaca"
  ]) {
    assert.ok(licDoc.includes(token), `Licensing decision doc must contain '${token}'`);
  }
});

test("P5F-VERS-20: Pilot evaluation and CI readiness docs honestly separate verified CI run 49056062262, unconducted human pilot, and pending Phase 5F CI", () => {
  const evalDoc = readDoc("docs/sade-real-world-pilot-evaluation.md");
  for (const token of [
    "READY FOR CONTROLLED USER PILOT",
    "HUMAN PILOT NOT CONDUCTED",
    "NOT_CONDUCTED — HUMAN PILOT PENDING",
    "OWNER DECISION PENDING",
    "49056062262",
    "af36281",
    "PENDING NEW CI VERIFICATION",
    "Alper Karaca"
  ]) {
    assert.ok(evalDoc.includes(token), `Pilot evaluation doc must contain '${token}'`);
  }

  for (const rel of [
    "docs/sade-sdk-release-readiness.md",
    "docs/sade-api-compatibility-matrix.md",
    "docs/sade-sdk-private-pilot.md"
  ]) {
    const text = readDoc(rel);
    assert.ok(text.includes("49056062262"), `${rel} must record latest verified CI run 49056062262`);
    assert.ok(text.includes("af36281"), `${rel} must record latest verified commit af36281`);
    assert.equal(text.includes("NOT_RUN_PENDING_PUSH"), false, `${rel} must not contain stale NOT_RUN_PENDING_PUSH`);
  }
});
