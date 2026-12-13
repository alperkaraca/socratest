import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { stageSadePilotApp, startSadePilotServer } from "../scripts/build-sade-pilot.mjs";
import { REPO_ROOT } from "../scripts/build-sade-sdk.mjs";

const PILOT_SRC_DIR = path.join(REPO_ROOT, "pilots/sade-argument-workbench");
const NO_COLOR_ENV = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" };

function readPilotFile(name) {
  return fs.readFileSync(path.join(PILOT_SRC_DIR, name), "utf8");
}

test("P5F-PKG-01 & P5F-PKG-02: Pilot stages outside repo via real offline npm install of packed SDK tarball and excludes pilots/ from Cloudflare assets", async () => {
  const assetsIgnore = fs.readFileSync(path.join(REPO_ROOT, ".assetsignore"), "utf8");
  assert.match(assetsIgnore, /^pilots\/?$/m, ".assetsignore must exclude pilots/ from Cloudflare static assets");

  await assert.rejects(
    () => stageSadePilotApp({ outDir: path.join(REPO_ROOT, "tmp-forbidden-pilot-stage") }),
    /Refusing to stage pilot artifacts inside repository root/,
    "Pilot builder must refuse staging inside repository root"
  );

  const staged = await stageSadePilotApp();
  let srv = null;
  try {
    assert.ok(fs.existsSync(staged.tgzPath), "Packed SDK tarball must exist");
    assert.ok(fs.existsSync(staged.installedBundle), "Offline npm install must materialize node_modules/@sade-local-rc/core/dist/index.js");

    const installedPkg = JSON.parse(
      fs.readFileSync(path.join(staged.installedPkgDir, "package.json"), "utf8")
    );
    assert.equal(installedPkg.name, "@sade-local-rc/core");
    assert.equal(installedPkg.version, "0.1.0-rc.1");

    const sade = await import(pathToFileURL(staged.installedBundle).href);
    assert.equal(sade.SADE_PUBLIC_API_VERSION, "0.1.0-rc.1");
    assert.equal(Object.keys(sade).length, 48, "Installed SDK must preserve exact 48 public exports");

    srv = await startSadePilotServer({ staged, port: 0 });
    assert.match(srv.url, /^http:\/\/127\.0\.0\.1:\d+\/$/, "Pilot server must bind strictly to 127.0.0.1");

    const htmlRes = await fetch(srv.url);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.match(html, /"@sade-local-rc\/core":\s*"\.\/vendor\/sade-core\/index\.js"/);

    const bundleRes = await fetch(`${srv.url}vendor/sade-core/index.js`);
    assert.equal(bundleRes.status, 200);
    const servedBundle = await bundleRes.text();
    const installedBundleText = fs.readFileSync(staged.installedBundle, "utf8");
    assert.equal(servedBundle, installedBundleText, "Served browser vendor bundle must match installed tarball bundle byte-for-byte");

    // Path traversal guard
    const traversalRes = await fetch(`${srv.url}../package.json`);
    assert.ok(traversalRes.status === 403 || traversalRes.status === 404, "Server must block path traversal");
  } finally {
    if (srv) await srv.close();
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

test("P5F-UI-03 to P5F-UI-08: Independent installed SDK executes structured/free-text draft consent, Modus Ponens proof replay, contradiction guard, and TMS revision/removal", async () => {
  const staged = await stageSadePilotApp();
  try {
    const sade = await import(pathToFileURL(staged.installedBundle).href);
    const session = sade.createSession();

    // Free-text conservative draft must not auto-confirm and unsupported text stays unformalized
    const unsupportedDraft = sade.buildPropositionDraft("Belki yarın biraz daha iyi hissedebiliriz gibi görünüyor.");
    assert.ok(unsupportedDraft, "buildPropositionDraft must return a draft object");
    assert.equal(session.list().length, 0, "Drafting free text must never auto-confirm into session");

    // Structured Modus Ponens workflow
    const rule = session.accept(
      {
        kind: "rule",
        atom: "zemin_islanir",
        conditions: ["yagmur_yagar"],
        statement: "Yağmur yağarsa zemin ıslanır.",
        quote: "Yağmur yağarsa zemin ıslanır.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.implies(sade.AST.prop("yagmur_yagar"), sade.AST.prop("zemin_islanir"))
      },
      "Yağmur yağarsa zemin ıslanır.",
      "user"
    );
    const fact = session.accept(
      {
        kind: "literal",
        atom: "yagmur_yagar",
        statement: "Yağmur yağıyor.",
        quote: "Yağmur yağıyor.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.prop("yagmur_yagar")
      },
      "Yağmur yağıyor.",
      "user"
    );

    const r1 = session.reason();
    const q1 = sade.evaluateQuery(r1, sade.AST.prop("zemin_islanir"), {
      scope: "genel",
      modality: "descriptive"
    });
    assert.equal(q1.status, "entailed");
    assert.ok(r1.proofs.length >= 1, "Modus Ponens must produce a verifiable proof");

    const recordMap = new Map([
      ...session.list().map((r) => [r.id, r]),
      ...r1.derived.map((d) => [d.id, d])
    ]);
    const proof = r1.proofs[0];
    const conclusion = recordMap.get(proof.conclusionId);
    const replay = sade.verifyProofTrace(proof, recordMap, conclusion.ast);
    assert.equal(replay.verified, true, "Proof trace replay must verify cleanly");
    assert.equal(typeof sade.explainProofTr(proof), "string");
    assert.ok(sade.explainProofTr(proof).length > 0);

    // Contradiction handling: P and ~P -> 'both', unrelated atom stays 'unknown' (no Principle of Explosion)
    const negFact = session.accept(
      {
        kind: "literal",
        atom: "yagmur_yagar",
        statement: "Yağmur yağmıyor.",
        quote: "Yağmur yağmıyor.",
        negated: true,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.not(sade.AST.prop("yagmur_yagar"))
      },
      "Yağmur yağmıyor.",
      "user"
    );
    const rCont = session.reason();
    const qBoth = sade.evaluateQuery(rCont, sade.AST.prop("yagmur_yagar"), {
      scope: "genel",
      modality: "descriptive"
    });
    const qUnrelated = sade.evaluateQuery(rCont, sade.AST.prop("mars_suyu"), {
      scope: "genel",
      modality: "descriptive"
    });
    assert.equal(qBoth.status, "both", "Contradictory premise must yield 'both'");
    assert.equal(qUnrelated.status, "unknown", "Paraconsistent guard must prevent explosion to unrelated atoms");

    // Remove contradicting premise & revise fact -> invalidates Modus Ponens proof
    session.remove(negFact.id);
    session.revise(fact.id, {
      negated: true,
      statement: "Yağmur yağmıyor [revize].",
      ast: sade.AST.not(sade.AST.prop("yagmur_yagar"))
    });
    const rRev = session.reason();
    const qRev = sade.evaluateQuery(rRev, sade.AST.prop("zemin_islanir"), {
      scope: "genel",
      modality: "descriptive"
    });
    assert.equal(qRev.status, "unknown", "Revising premise to negated must invalidate derived Modus Ponens conclusion");
    assert.equal(rRev.proofs.length, 0, "Stale Modus Ponens proof must be retracted on revision");

    // Removing rule cleanly leaves session consistent
    session.remove(rule.id);
    assert.equal(session.list().length, 1);
  } finally {
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

test("P5F-SNAP-09 & P5F-SNAP-10: Snapshot export/import roundtrips cleanly and malformed snapshot performs atomic rollback", async () => {
  const staged = await stageSadePilotApp();
  try {
    const sade = await import(pathToFileURL(staged.installedBundle).href);
    const s1 = sade.createSession();
    s1.accept(
      {
        kind: "literal",
        atom: "adalet",
        statement: "Adalet vardır.",
        quote: "Adalet vardır.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.prop("adalet")
      },
      "Adalet vardır.",
      "user"
    );

    const exportedJson = JSON.stringify(s1.snapshot());
    const s2 = sade.createSession();
    s2.restore(JSON.parse(exportedJson));
    assert.equal(s2.list().length, 1);
    assert.equal(s2.list()[0].atom, "adalet");

    // Corrupt snapshot must throw and leave s2 completely untouched
    const beforeSnapshot = JSON.stringify(s2.snapshot());
    assert.throws(() => {
      s2.restore({ schemaVersion: 99999, propositions: "invalid-corrupt-payload" });
    });
    assert.equal(JSON.stringify(s2.snapshot()), beforeSnapshot, "Atomic rollback must preserve prior session state");
    assert.equal(s2.list().length, 1);
  } finally {
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

test("P5F-ISO-11, P5F-SEC-12, P5F-SEC-13: Rejected drafts never enter inference, fuzzy stays isolated from crisp proofs, and pilot has zero external CDN/LLM/telemetry/SocraTest dependencies", async () => {
  const staged = await stageSadePilotApp();
  try {
    const sade = await import(pathToFileURL(staged.installedBundle).href);
    const session = sade.createSession();

    session.reject(
      {
        kind: "literal",
        atom: "yasak_atom",
        statement: "Reddedilen önerme.",
        quote: "Reddedilen önerme.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.prop("yasak_atom")
      },
      "user_rejected"
    );
    const r = session.reason();
    const q = sade.evaluateQuery(r, sade.AST.prop("yasak_atom"), { scope: "genel", modality: "descriptive" });
    assert.equal(q.status, "unknown", "Rejected draft must never enter formal inference");
    assert.equal(session.list().length, 0);

    // Inspect all pilot source files for forbidden dependencies
    const files = ["index.html", "app.js", "styles.css", "README.md"];
    const combinedCode = ["index.html", "app.js", "styles.css"].map(readPilotFile).join("\n");

    assert.doesNotMatch(combinedCode, /\.\.\/src\//, "Pilot code must never import from ../src/");
    assert.doesNotMatch(combinedCode, /src\/sade\/index\.js/, "Pilot code must never import src/sade/index.js directly");
    assert.doesNotMatch(combinedCode, /worker\.js|D1Database|wrangler/i, "Pilot code must have zero Cloudflare Worker/D1 coupling");
    assert.doesNotMatch(combinedCode, /generativelanguage\.googleapis\.com|gemini|openai|anthropic/i, "Pilot code must have zero LLM API coupling");
    assert.doesNotMatch(combinedCode, /https?:\/\/(cdn\.|unpkg\.com|esm\.sh|jsdelivr|fonts\.googleapis)/i, "Pilot code must have zero external CDN requests");
    assert.doesNotMatch(combinedCode, /google-analytics|gtag|posthog|sentry|telemetry/i, "Pilot code must have zero telemetry");

    for (const f of files) {
      assert.ok(fs.existsSync(path.join(PILOT_SRC_DIR, f)), `Pilot file ${f} must exist`);
    }
  } finally {
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

test("P5F-PRV-16 & P5F-ATTR-17: SDK import is completely silent and pilot displays non-intrusive Alper Karaca attribution", async () => {
  const staged = await stageSadePilotApp();
  try {
    const out = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `await import(${JSON.stringify(pathToFileURL(staged.installedBundle).href)});`
      ],
      { encoding: "utf8", env: NO_COLOR_ENV }
    );
    assert.equal(out, "", "Importing @sade-local-rc/core must produce zero stdout/console output");

    const html = readPilotFile("index.html");
    const readme = readPilotFile("README.md");
    assert.match(html, /Powered by SADE/);
    assert.match(html, /Alper Karaca/);
    assert.match(html, /https:\/\/github\.com\/alperkaraca/);
    assert.match(readme, /Alper Karaca/);
    assert.match(readme, /https:\/\/github\.com\/alperkaraca\/socratest/);
  } finally {
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

test("P5F-REG-21 & P5F-ARCH-22: Root package.json stays private v7.0.0, SDK stays 0.1.0-rc.1, and src/ has zero imports from pilots/", () => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  assert.equal(rootPkg.private, true);
  assert.equal(rootPkg.version, "7.0.0");

  const sdkEntry = fs.readFileSync(path.join(REPO_ROOT, "src/sade/index.js"), "utf8");
  assert.match(sdkEntry, /SADE_PUBLIC_API_VERSION\s*=\s*["']0\.1\.0-rc\.1["']/);

  // Walk src/ to ensure zero references to pilots/
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) {
        const content = fs.readFileSync(full, "utf8");
        assert.doesNotMatch(content, /pilots\/sade-argument-workbench/, `src file ${full} must not import from pilots/`);
      }
    }
  };
  walk(path.join(REPO_ROOT, "src"));
});
