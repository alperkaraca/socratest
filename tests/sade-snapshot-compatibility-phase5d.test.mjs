/**
 * SocraTest — Phase 5D: Snapshot Compatibility, Atomic Rollback & Error Contract Tests
 *
 * Covers:
 *   - P5D-SNAP-08: Current snapshot round-trip (JSON + structuredClone + full state parity)
 *   - P5D-SNAP-09: Legacy snapshot compatibility matrix (Legacy A–D, checkpoint strings, unsupported versions)
 *   - P5D-SNAP-10: Atomic restore failure behavior across 15 fault-injection vectors (Option A: Atomic Rollback)
 *   - P5D-ERR-11:  Error, status, resource_limit, and privacy-safe error message contracts
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  MAX_ACCEPTED,
  SCHEMA_VERSION,
  FUZZY_SCHEMA_VERSION,
  STRATEGY_SCHEMA_VERSION,
  AST,
  validateAst,
  formatAst,
  runReasoningRouter,
  verifyProofTrace,
  buildPropositionDraft,
  createFuzzyWorkspace,
  createDialogueStrategyState
} from "../src/sade/index.js";

function makeLiteral(quote, atom, overrides = {}) {
  return {
    quote,
    statement: quote,
    atom,
    kind: "literal",
    negated: false,
    polarity: "positive",
    scope: "genel",
    modality: "descriptive",
    epistemicStatus: "user_confirmed",
    semanticCategory: "declarative_fact",
    formalizationStatus: "formalizable",
    astConfirmed: true,
    ast: AST.prop(atom),
    ...overrides
  };
}

function makeRule(quote, ant, cons, overrides = {}) {
  return {
    quote,
    statement: quote,
    atom: cons,
    conditions: [ant],
    kind: "rule",
    negated: false,
    polarity: "positive",
    scope: "genel",
    modality: "descriptive",
    epistemicStatus: "user_confirmed",
    semanticCategory: "conditional_rule",
    formalizationStatus: "formalizable",
    astConfirmed: true,
    ast: AST.implies(AST.prop(ant), AST.prop(cons)),
    ...overrides
  };
}

function seedPopulatedSession() {
  const s = createSession();
  const p1 = s.accept(makeLiteral("Adalet önemlidir.", "adalet_onemli"), "Adalet önemlidir.");
  const p2 = s.accept(makeRule("Adalet önemliyse hukuk korunur.", "adalet_onemli", "hukuk_korunur"), "Adalet önemliyse hukuk korunur.");
  s.relate(p1.id, p2.id, "supports");
  s.reject({ quote: "Reddedilen yorum." }, "user_rejected");
  s.fuzzy.addConcept({ conceptId: "ozgurluk", label: "Özgürlük", domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
  s.fuzzy.addSet({ setId: "ozg_hi", conceptId: "ozgurluk", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.4, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: { contextId: "c1" }, userConfirmed: true, provenance: "user_confirmed" });
  s.fuzzy.addObservation({ observationId: "obs_ozg", conceptId: "ozgurluk", observationValue: 0.85, userConfirmed: true, provenance: "user_confirmed", context: { contextId: "c1" } });
  s.strategyState.setActiveTopic("Adalet ve Hukuk");
  s.strategyState.recordAskedQuestion({ questionId: "q1", questionText: "Adalet burada ne anlama geliyor?", strategyType: "clarify_concept", templateId: "tpl_1", targetArgumentId: "p1", targetFindingIds: [] });
  return s;
}

// ============================================================================
// P5D-SNAP-08: Current Snapshot Round-Trip
// ============================================================================

test("P5D-SNAP-08: Current snapshot round-trip preserves propositions, relations, rejected, fuzzy, strategy, and deterministic replay", () => {
  const s1 = seedPopulatedSession();
  const baseReason = s1.reason();
  const baseStrat = s1.selectStrategy({ activeTopic: "Adalet ve Hukuk", dialogueTurnId: "t1" });

  const snap = s1.snapshot();
  assert.equal(snap.version, SCHEMA_VERSION);
  assert.equal(snap.fuzzyState.schemaVersion, FUZZY_SCHEMA_VERSION);
  assert.equal(snap.strategyState.schemaVersion, STRATEGY_SCHEMA_VERSION);

  // Must survive both structuredClone and JSON.parse(JSON.stringify(...))
  const jsonRoundTrip = JSON.parse(JSON.stringify(snap));
  const cloneRoundTrip = structuredClone(snap);
  assert.deepEqual(jsonRoundTrip, cloneRoundTrip);

  const s2 = createSession();
  s2.restore(jsonRoundTrip);

  assert.deepEqual(s2.snapshot(), jsonRoundTrip);
  const r2 = s2.reason();
  assert.deepEqual(r2.derived, baseReason.derived);
  assert.deepEqual(r2.proofs, baseReason.proofs);

  const st2 = s2.selectStrategy({ activeTopic: "Adalet ve Hukuk", dialogueTurnId: "t1" });
  assert.equal(st2.trace.traceId, baseStrat.trace.traceId);
  assert.equal(st2.selectedStrategy, baseStrat.selectedStrategy);
});

// ============================================================================
// P5D-SNAP-09: Legacy Snapshot Compatibility Matrix
// ============================================================================

test("P5D-SNAP-09: Legacy snapshot compatibility matrix (Legacy A–D, checkpoint string versions, and unsupported version rejection)", () => {
  // Legacy A & B: Sprint 01/02 snapshot without `version`, without `ast`, without `fuzzyState`/`strategyState`
  const legacyNoAst = {
    sequence: 2,
    propositions: [
      { id: "p1", quote: "Özgürlük değerlidir.", atom: "ozgurluk_degerli", kind: "literal", polarity: "positive", scope: "genel", modality: "descriptive", status: "user_confirmed", revision: 1 },
      { id: "p2", quote: "Özgürlük değerliyse baskı azaltılır.", atom: "ozgurluk_degerli__implies__baski_azaltilir", kind: "rule", antecedent: "ozgurluk_degerli", consequent: "baski_azaltilir", polarity: "positive", scope: "genel", modality: "descriptive", status: "user_confirmed", revision: 1 }
    ],
    relations: []
  };
  const sLegacyA = createSession();
  sLegacyA.restore(legacyNoAst);
  assert.equal(sLegacyA.list().length, 2);
  assert.equal(sLegacyA.list()[0].ast, undefined);
  assert.equal(sLegacyA.reason().confirmedRecords.length, 2);

  // Legacy Checkpoint Format (src/experience/session-safety.js converts version to "1" or "sade-v1")
  const sBase = seedPopulatedSession();
  const baseSnap = sBase.snapshot();
  for (const ver of ["1", "sade-v1"]) {
    const sCp = createSession();
    sCp.restore({ ...baseSnap, version: ver });
    assert.equal(sCp.list().length, 2, `Checkpoint version ${ver} must restore cleanly`);
  }

  // Legacy C: Minimal fuzzy workspace snapshot without `schemaVersion` or `candidates`
  const sLegacyC = createSession();
  sLegacyC.restore({
    version: 1,
    sequence: 0,
    propositions: [],
    fuzzyState: {
      revision: 2,
      operatorFamily: "min_max",
      concepts: [{ conceptId: "adalet", label: "Adalet", domainMin: 0, domainMax: 1 }]
    }
  });
  assert.equal(sLegacyC.fuzzy.getState().concepts.length, 1);

  // Legacy D: Minimal strategy state snapshot without `schemaVersion` or optional arrays
  const sLegacyD = createSession();
  sLegacyD.restore({
    version: 1,
    sequence: 0,
    propositions: [],
    strategyState: {
      revision: 3,
      activeTopic: "Etik"
    }
  });
  assert.equal(sLegacyD.strategyState.getState().activeTopic, "Etik");

  // Unsupported future / bogus schema versions MUST be rejected fail-closed with schema_mismatch
  const sGuard = seedPopulatedSession();
  const before = sGuard.snapshot();
  for (const badVer of [2, 99, 0, -1, "2", "sade-v2", "future"]) {
    assert.throws(
      () => sGuard.restore({ ...baseSnap, version: badVer }),
      (err) => err && err.code === "schema_mismatch",
      `Unsupported snapshot version ${String(badVer)} must throw schema_mismatch`
    );
  }
  assert.throws(
    () => sGuard.restore({ ...baseSnap, fuzzyState: { ...baseSnap.fuzzyState, schemaVersion: 99 } }),
    (err) => err && err.code === "schema_mismatch"
  );
  assert.throws(
    () => sGuard.restore({ ...baseSnap, strategyState: { ...baseSnap.strategyState, schemaVersion: 99 } }),
    (err) => err && err.code === "schema_mismatch"
  );
  // Prior valid state must be completely untouched after all rejected attempts
  assert.deepEqual(sGuard.snapshot(), before);
});

// ============================================================================
// P5D-SNAP-10: Atomic Restore Failure Behavior (15 Fault-Injection Cases)
// ============================================================================

test("P5D-SNAP-10: Atomic rollback preserves prior session, fuzzy, and strategy state on every invalid/corrupt snapshot vector", () => {
  // 1 & 2. Intentional clean clear contracts: restore(null), restore(undefined), restore({})
  for (const clearInput of [null, undefined, {}]) {
    const sClear = seedPopulatedSession();
    sClear.restore(clearInput);
    assert.equal(sClear.list().length, 0);
    assert.equal(sClear.fuzzy.getState().concepts.length, 0);
    assert.equal(sClear.strategyState.getState().activeTopic, "");
  }

  // Prepare a populated session and capture its exact baseline snapshot
  const s = seedPopulatedSession();
  const baseline = s.snapshot();
  const validProp = baseline.propositions[0];

  const badVectors = [
    ["primitive string", "not-an-object", "snapshot_restore_failed"],
    ["array snapshot", [validProp], "snapshot_restore_failed"],
    ["Date instance", new Date(), "snapshot_restore_failed"],
    ["negative sequence", { ...baseline, sequence: -5 }, "snapshot_restore_failed"],
    ["non-array propositions", { ...baseline, propositions: "bad" }, "snapshot_restore_failed"],
    ["duplicate proposition IDs", { ...baseline, propositions: [validProp, { ...validProp, quote: "Dup" }] }, "snapshot_restore_failed"],
    ["invalid proposition revision", { ...baseline, propositions: [{ ...validProp, revision: 0 }] }, "snapshot_restore_failed"],
    ["malformed AST", { ...baseline, propositions: [{ ...validProp, ast: { type: "InvalidNodeType", foo: 1 } }] }, "snapshot_restore_failed"],
    ["invalid relation target", { ...baseline, relations: [{ source: "p1", target: "p999", relation: "supports" }] }, "snapshot_restore_failed"],
    ["uncloneable function in prop #2", { ...baseline, propositions: [validProp, { ...baseline.propositions[1], badFn: () => 1 }] }, "snapshot_restore_failed"],
    ["corrupt fuzzyState non-array concepts", { ...baseline, fuzzyState: { schemaVersion: 1, concepts: "broken" } }, "snapshot_restore_failed"],
    ["corrupt strategyState non-array previousStrategies", { ...baseline, strategyState: { schemaVersion: 1, previousStrategies: "broken" } }, "snapshot_restore_failed"],
    ["uncloneable strategyState triggers fuzzy rollback too", {
      ...baseline,
      fuzzyState: { schemaVersion: 1, revision: 99, concepts: [{ conceptId: "mutated_only_if_bug", label: "X", domainMin: 0, domainMax: 1 }] },
      strategyState: { schemaVersion: 1, previouslyAskedQuestions: [{ fn: () => {} }] }
    }, "snapshot_restore_failed"],
    ["dangerous __proto__ own key", JSON.parse('{"version":1,"__proto__":{"polluted":true},"propositions":[]}'), "snapshot_restore_failed"],
    ["dangerous constructor own key", { version: 1, constructor: {}, propositions: [] }, "snapshot_restore_failed"],
    ["resource_limit > MAX_ACCEPTED propositions", {
      version: 1,
      propositions: Array.from({ length: MAX_ACCEPTED + 1 }, (_, i) => ({ ...validProp, id: `p${i + 1}`, atom: `a_${i}` }))
    }, "resource_limit"],
    ["resource_limit > 48 relations", {
      ...baseline,
      relations: Array.from({ length: 49 }, () => ({ source: "p1", target: "p2", relation: "supports" }))
    }, "resource_limit"]
  ];

  for (const [label, badSnap, expectedCode] of badVectors) {
    assert.throws(
      () => s.restore(badSnap),
      (err) => err && err.code === expectedCode,
      `Fault vector "${label}" must throw with code=${expectedCode}`
    );
    // Atomic rollback check: ALL three layers (session, fuzzy, strategy) must equal baseline byte-for-byte
    assert.deepEqual(s.snapshot(), baseline, `Atomic rollback violated after fault vector: ${label}`);
  }

  // Standalone fuzzyWorkspace & strategyState direct restore atomicity checks
  const fw = createFuzzyWorkspace();
  fw.addConcept({ conceptId: "c_keep", label: "Keep", domainMin: 0, domainMax: 1 });
  const fwSnap = fw.snapshot();
  assert.throws(() => fw.restore({ schemaVersion: 1, concepts: "bad" }), (e) => e.code === "snapshot_restore_failed");
  assert.deepEqual(fw.snapshot(), fwSnap);

  const st = createDialogueStrategyState();
  st.setActiveTopic("Korunan Konu");
  const stSnap = st.snapshot();
  assert.throws(() => st.restore({ schemaVersion: 1, previousStrategies: "bad" }), (e) => e.code === "snapshot_restore_failed");
  assert.deepEqual(st.snapshot(), stSnap);
});

// ============================================================================
// P5D-ERR-11: Error, Status & Resource-Limit Contracts
// ============================================================================

test("P5D-ERR-11: Error, status, resource_limit, and privacy-safe error message contracts hold across public API", () => {
  // 1. Invalid AST rejected cleanly with structured errors
  const badAst = validateAst({ type: "UnknownOp", name: "x" });
  assert.equal(badAst.valid, false);
  assert.ok(Array.isArray(badAst.errors) && badAst.errors.length > 0);

  // 2. Session accept rejects malformed AST & > MAX_ACCEPTED & invalid relate
  const s = createSession();
  assert.throws(
    () => s.accept(makeLiteral("Özel gizli metin 12345.", "atom_x", { ast: { type: "BadNode" } }), "Özel gizli metin 12345."),
    (err) => err instanceof Error && !err.message.includes("Özel gizli metin 12345")
  );
  assert.throws(() => s.relate("p1", "p1", "supports"));
  assert.throws(() => s.relate("p1", "p2", "invalid_rel"));

  // 3. Unconfirmed drafts passed directly to runReasoningRouter never enter formal inference
  const draft = buildPropositionDraft("Adalet önemlidir.");
  const routerRes = runReasoningRouter([draft]);
  assert.equal(routerRes.confirmedRecords.length, 0);
  assert.equal(routerRes.derived.length, 0);

  // 4. Resource limit overflow never disguises itself as complete silent success
  const tooMany = Array.from({ length: 80 }, (_, i) => ({
    ...makeLiteral(`Önerme ${i}.`, `atom_${i}`),
    id: `p${i + 1}`,
    status: "user_confirmed",
    revision: 1
  }));
  const limitRes = runReasoningRouter(tooMany);
  assert.ok(
    limitRes.resourceLimitExceeded === true ||
      (Array.isArray(limitRes.warnings) && limitRes.warnings.some(w => /limit|sınır|truncat|aşı/i.test(String(w)))) ||
      limitRes.confirmedRecords.length < tooMany.length,
    "Exceeding computational limits must surface explicit truncation or warning"
  );

  // 5. Invalid proof trace is never marked verified
  const fakeVerify = verifyProofTrace({ proofId: "prf_1", rule: "modus_ponens", premises: ["p1"], conclusionId: "d1" }, new Map(), AST.prop("x"));
  assert.equal(fakeVerify.verified, false);
});
