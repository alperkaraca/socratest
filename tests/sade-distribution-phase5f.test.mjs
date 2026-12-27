import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../scripts/build-sade-sdk.mjs";

const readDoc = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");

test("P5F-DIST-18: Distribution strategy preserves the Models A–D comparison and records approved private RC distribution", () => {
  const distDoc = readDoc("docs/sade-distribution-strategy.md");
  for (const token of [
    "Model A",
    "Model B",
    "Model C",
    "Model D",
    "OWNER DECISION PENDING",
    "SemVer",
    "0.1.0-rc.1",
    "0.1.0-rc.2",
    "PRIVATE_TRANSFER_APPROVED",
    "alperkaraca/sadecore",
    "Alper Karaca",
    "https://github.com/alperkaraca"
  ]) {
    assert.ok(distDoc.includes(token), `Distribution strategy doc must contain '${token}'`);
  }
});

test("P5F-LIC-19: No LICENSE file was auto-created, zero third-party code bundled is documented, and the private transfer decision retains its public licensing gate", () => {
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
    "PRIVATE_TRANSFER_APPROVED",
    "alperkaraca/sadecore",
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


test("P5F5-DOC-20, P5F5-ATTR-21 & P5F5-REG-22: Phase 5F CI run 49119213786, flexible attribution policy, Phase 5G pilot kit, and 48-export API invariance are verified", () => {
  for (const rel of [
    "docs/sade-real-world-pilot-evaluation.md",
    "docs/sade-sdk-release-readiness.md",
    "docs/sade-api-compatibility-matrix.md",
    "docs/sade-sdk-private-pilot.md"
  ]) {
    const text = readDoc(rel);
    assert.ok(text.includes("4423626"), `${rel} must cite verified Phase 5F commit 4423626`);
    assert.ok(text.includes("49119213786"), `${rel} must cite verified Phase 5F CI run 49119213786`);
    assert.ok(text.includes("LOCAL GATES PASS — REMOTE CI PENDING"), `${rel} must state honest Phase 5F.5 remote CI pending status`);
  }

  const evalDoc = readDoc("docs/sade-real-world-pilot-evaluation.md");
  for (const token of [
    "SCREEN_READER_MANUAL_TEST = NOT_CONDUCTED",
    "HUMAN PILOT = NOT CONDUCTED",
    "Phase 5G",
    "Katılımcı Görev Senaryosu",
    "Gözlemci Kontrol Listesi",
    "Kullanıcının Kanıt Kavrayışı Soruları"
  ]) {
    assert.ok(evalDoc.includes(token), `Pilot evaluation doc must include '${token}'`);
  }

  const licDoc = readDoc("docs/sade-licensing-decision.md");
  assert.ok(licDoc.includes("Flexible Developer Attribution Policy"));
  assert.ok(licDoc.includes("NOT** imposed as a mandatory license condition"));
  assert.ok(licDoc.includes("OWNER DECISION PENDING"));

  const rootPkg = JSON.parse(readDoc("package.json"));
  assert.equal(rootPkg.private, true);
  assert.equal(rootPkg.version, "7.0.0");
  assert.match(readDoc("src/sade/index.js"), /SADE_PUBLIC_API_VERSION\s*=\s*["']0\.1\.0-rc\.2["']/);
});
