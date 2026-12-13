import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { stageSadePilotApp } from "../scripts/build-sade-pilot.mjs";

test("P5F5-SNAP-01 to P5F5-SNAP-05: Snapshot import guard blocks {}, null, [], malformed/unsupported snapshots, requires explicit confirmation for empty snapshots, and preserves legacy compatibility", async () => {
  const staged = await stageSadePilotApp();
  try {
    const sade = await import(pathToFileURL(staged.installedBundle).href);
    const pilot = await import(pathToFileURL(path.join(staged.publicDir, "app.js")).href);

    const session = sade.createSession();
    session.accept(
      {
        kind: "literal",
        atom: "yağmur",
        statement: "Yağmur yağıyor.",
        quote: "Yağmur yağıyor.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.prop("yağmur")
      },
      "Yağmur yağıyor.",
      "user"
    );
    const baselineSnap = JSON.stringify(session.snapshot());

    // P5F5-SNAP-01: {} must be rejected without touching session
    const emptyObjRes = pilot.validateImportableSnapshot("{}", {
      schemaVersion: sade.SCHEMA_VERSION,
      currentPropositionCount: session.list().length
    });
    assert.equal(emptyObjRes.ok, false);
    assert.equal(emptyObjRes.code, "empty_object");
    assert.equal(JSON.stringify(session.snapshot()), baselineSnap);

    // P5F5-SNAP-02: null, [], primitives, invalid JSON, {"version":1}, unsupported version, duplicate ID, corrupt AST
    const invalidInputs = [
      "null",
      "[]",
      "42",
      '"text"',
      "{broken-json",
      '{"version":1}',
      '{"version":99,"propositions":[]}',
      '{"propositions":[],"unknownField":true}',
      JSON.stringify({
        version: sade.SCHEMA_VERSION,
        propositions: [
          { id: "p1", ast: { type: "prop", name: "a" } },
          { id: "p1", ast: { type: "prop", name: "b" } }
        ]
      }),
      JSON.stringify({
        version: sade.SCHEMA_VERSION,
        propositions: [{ id: "p1", ast: "not-an-ast" }]
      })
    ];
    for (const raw of invalidInputs) {
      const res = pilot.validateImportableSnapshot(raw, {
        schemaVersion: sade.SCHEMA_VERSION,
        currentPropositionCount: session.list().length
      });
      assert.equal(res.ok, false, `Expected rejection for invalid input: ${raw}`);
    }
    assert.equal(JSON.stringify(session.snapshot()), baselineSnap);

    // P5F5-SNAP-03: Valid non-empty snapshot & valid legacy snapshot (without version field) succeed
    const validCurrent = pilot.validateImportableSnapshot(baselineSnap, {
      schemaVersion: sade.SCHEMA_VERSION,
      currentPropositionCount: 0
    });
    assert.equal(validCurrent.ok, true);
    assert.equal(validCurrent.requiresEmptyConfirmation, false);

    const legacySnap = { propositions: session.snapshot().propositions };
    const validLegacy = pilot.validateImportableSnapshot(JSON.stringify(legacySnap), {
      schemaVersion: sade.SCHEMA_VERSION,
      currentPropositionCount: 0
    });
    assert.equal(validLegacy.ok, true);
    assert.equal(validLegacy.requiresEmptyConfirmation, false);
    const restoredLegacy = sade.createSession();
    restoredLegacy.restore(validLegacy.snapshot);
    assert.equal(restoredLegacy.list().length, 1);

    // P5F5-SNAP-04 & P5F5-SNAP-05: Valid empty snapshot over non-empty session requires explicit confirmation
    const emptyValid = pilot.validateImportableSnapshot(
      JSON.stringify({ version: sade.SCHEMA_VERSION, propositions: [] }),
      {
        schemaVersion: sade.SCHEMA_VERSION,
        currentPropositionCount: session.list().length
      }
    );
    assert.equal(emptyValid.ok, true);
    assert.equal(emptyValid.requiresEmptyConfirmation, true);
    assert.match(emptyValid.confirmationMessage, /boş bir oturum içeriyor/i);
    // Canceling leaves session unchanged
    assert.equal(JSON.stringify(session.snapshot()), baselineSnap);

    // Confirming clears cleanly via SDK restore
    session.restore(emptyValid.snapshot);
    assert.equal(session.list().length, 0);

    // SDK legacy restore(null) contract remains untouched
    const legacyClearSession = sade.createSession();
    legacyClearSession.restore(null);
    assert.equal(legacyClearSession.list().length, 0);
  } finally {
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});

test("P5F5-TR-06, P5F5-TR-07 & P5F5-TR-08: Turkish Unicode semantic identity preserves I/İ/ı/i distinctions, matches NFC/NFD canonically, rejects colliding punctuation, and stays consistent across rule/query/restore", async () => {
  const staged = await stageSadePilotApp();
  try {
    const sade = await import(pathToFileURL(staged.installedBundle).href);
    const pilot = await import(pathToFileURL(path.join(staged.publicDir, "app.js")).href);

    // P5F5-TR-06: Mandatory distinct pairs
    assert.notEqual(pilot.normalizeAtom("ILIK"), pilot.normalizeAtom("İLİK"));
    assert.equal(pilot.normalizeAtom("ILIK"), "ılık");
    assert.equal(pilot.normalizeAtom("İLİK"), "ilik");

    assert.notEqual(pilot.normalizeAtom("SIK"), pilot.normalizeAtom("SİK"));
    assert.equal(pilot.normalizeAtom("SIK"), "sık");
    assert.equal(pilot.normalizeAtom("SİK"), "sik");

    assert.notEqual(pilot.normalizeAtom("OLUMLU"), pilot.normalizeAtom("ÖLÜMLÜ"));
    assert.equal(pilot.normalizeAtom("OLUMLU"), "olumlu");
    assert.equal(pilot.normalizeAtom("ÖLÜMLÜ"), "ölümlü");

    // Same identity pairs
    assert.equal(pilot.normalizeAtom("KİŞİ"), pilot.normalizeAtom("kişi"));
    assert.equal(pilot.normalizeAtom("KİŞİ"), "kişi");

    // P5F5-TR-07: NFC vs NFD equivalence
    const nfc = "ŞEFFAFLIK".normalize("NFC");
    const nfd = "ŞEFFAFLIK".normalize("NFD");
    assert.notEqual(nfc, nfd);
    assert.equal(pilot.normalizeAtom(nfc), pilot.normalizeAtom(nfd));
    assert.equal(pilot.normalizeAtom(nfc), "şeffaflık");

    // Invalid punctuation must be rejected rather than silently colliding
    assert.equal(pilot.normalizeAtom("a@b"), "");
    assert.equal(pilot.normalizeAtom("a#b"), "");
    assert.equal(pilot.normalizeAtom("   "), "");

    // P5F5-TR-08: Rule, query, revision, and snapshot restore consistency with Turkish Unicode atoms
    const session = sade.createSession();
    const aIlik = pilot.normalizeAtom("ILIK");
    const aIlikDot = pilot.normalizeAtom("İLİK");
    const aResult = pilot.normalizeAtom("ŞEFFAFLIK".normalize("NFD"));

    session.accept(
      {
        kind: "rule",
        atom: aResult,
        conditions: [aIlik],
        statement: "Ilık ise şeffaflık vardır.",
        quote: "Ilık ise şeffaflık vardır.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.implies(sade.AST.prop(aIlik), sade.AST.prop(aResult))
      },
      "Ilık ise şeffaflık vardır.",
      "user"
    );
    session.accept(
      {
        kind: "literal",
        atom: aIlikDot,
        statement: "İlik vardır.",
        quote: "İlik vardır.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.prop(aIlikDot)
      },
      "İlik vardır.",
      "user"
    );

    // İLİK must NOT trigger rule for ILIK
    const rNoMatch = session.reason();
    const qNoMatch = sade.evaluateQuery(rNoMatch, sade.AST.prop(pilot.normalizeAtom("ŞEFFAFLIK".normalize("NFC"))), {
      scope: "genel",
      modality: "descriptive"
    });
    assert.equal(qNoMatch.status, "unknown", "İLİK must never falsely trigger rule conditioned on ILIK");

    // Adding ILIK triggers rule for ŞEFFAFLIK (NFC/NFD match)
    session.accept(
      {
        kind: "literal",
        atom: aIlik,
        statement: "Ilık vardır.",
        quote: "Ilık vardır.",
        negated: false,
        modality: "descriptive",
        scope: "genel",
        ast: sade.AST.prop(aIlik)
      },
      "Ilık vardır.",
      "user"
    );
    const rMatch = session.reason();
    const qMatch = sade.evaluateQuery(rMatch, sade.AST.prop(pilot.normalizeAtom("ŞEFFAFLIK".normalize("NFC"))), {
      scope: "genel",
      modality: "descriptive"
    });
    assert.equal(qMatch.status, "entailed");

    // Snapshot & restore preserves exact Turkish canonical identity
    const snap = JSON.stringify(session.snapshot());
    const s2 = sade.createSession();
    s2.restore(JSON.parse(snap));
    const qRestored = sade.evaluateQuery(s2.reason(), sade.AST.prop(pilot.normalizeAtom("ŞEFFAFLIK")), {
      scope: "genel",
      modality: "descriptive"
    });
    assert.equal(qRestored.status, "entailed");
  } finally {
    fs.rmSync(staged.workDir, { recursive: true, force: true });
  }
});
