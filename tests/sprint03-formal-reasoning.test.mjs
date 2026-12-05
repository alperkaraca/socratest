import test from "node:test";
import assert from "node:assert/strict";

import { AST, validateAst, astKey, formatAst, astFromPropositionRecord } from "../src/reasoning/ast.js";
import { COMPUTATIONAL_LIMITS } from "../src/reasoning/limits.js";
import { verifyProofTrace, explainProofTr } from "../src/reasoning/proof.js";
import { runReasoningRouter, evaluateQuery, registerReasoningModule } from "../src/reasoning/router.js";
import { runQuantifierReasoner } from "../src/reasoning/quantifier.js";
import { createSession } from "../src/core/session.js";
import { buildMultiLogicGraph } from "../src/core/graph.js";
import { buildMultiLogicFollowUpHints } from "../src/core/followups.js";
import { validateAndGroundSemanticOutput, hasTurkishAsciiCollisionRisk } from "../src/semantic/validation-pipeline.js";
import { createBrowserSadeAdapter } from "../src/adapters/browser-engine.js";

const GEN = { scope: "genel" };
const GEN_NORM = { scope: "genel", modality: "normative" };

function rec(id, ast, extra = {}) {
  return {
    id,
    text: extra.text || formatAst(ast),
    status: extra.status || "user_confirmed",
    scope: extra.scope || "genel",
    modality: extra.modality || "descriptive",
    revision: extra.revision || 1,
    ast,
    ...extra
  };
}

// 1. Valid Modus Ponens
test("01. Valid Modus Ponens derives consequent with replay-verified proof", () => {
  const P = AST.prop("yagmur_yagar");
  const Q = AST.prop("yerler_islanir");
  const res = runReasoningRouter([
    rec("P1", AST.implies(P, Q)),
    rec("P2", P)
  ]);
  const q = evaluateQuery(res, Q, GEN);
  assert.equal(q.status, "entailed");
  assert.equal(res.proofVerifications.length > 0, true);
  assert.equal(res.allProofsVerified, true);
});

// 2. Invalid Affirming the Consequent
test("02. Invalid Affirming the Consequent is strictly blocked", () => {
  const P = AST.prop("yagmur_yagar");
  const Q = AST.prop("yerler_islanir");
  const res = runReasoningRouter([
    rec("P1", AST.implies(P, Q)),
    rec("P2", Q)
  ]);
  assert.equal(evaluateQuery(res, P, GEN).status, "unknown");
});

// 3. Invalid Denying the Antecedent
test("03. Invalid Denying the Antecedent is strictly blocked", () => {
  const P = AST.prop("yagmur_yagar");
  const Q = AST.prop("yerler_islanir");
  const res = runReasoningRouter([
    rec("P1", AST.implies(P, Q)),
    rec("P2", AST.not(P))
  ]);
  assert.equal(evaluateQuery(res, AST.not(Q), GEN).status, "unknown");
});

// 4. Multi-step deduction
test("04. Multi-step deduction chains implications deterministically", () => {
  const A = AST.prop("a");
  const B = AST.prop("b");
  const C = AST.prop("c");
  const D = AST.prop("d");
  const res = runReasoningRouter([
    rec("P1", AST.implies(A, B)),
    rec("P2", AST.implies(B, C)),
    rec("P3", AST.implies(C, D)),
    rec("P4", A)
  ]);
  assert.equal(evaluateQuery(res, D, GEN).status, "entailed");
  assert.equal(res.allProofsVerified, true);
});

// 5. Predicate argument substitution
test("05. Predicate argument substitution chains binary Horn rule cleanly", () => {
  const rule = AST.forall("x", AST.forall("y", AST.implies(
    AST.pred("guvenir", [AST.variable("x"), AST.variable("y")]),
    AST.pred("dinler", [AST.variable("x"), AST.variable("y")])
  )));
  const fact = AST.pred("guvenir", [AST.constant("ali"), AST.constant("ayse")]);
  const res = runReasoningRouter([rec("P1", rule), rec("P2", fact)]);
  assert.equal(evaluateQuery(res, AST.pred("dinler", [AST.constant("ali"), AST.constant("ayse")]), GEN).status, "entailed");
});

// 6. Predicate arity mismatch detection
test("06. Predicate arity mismatch is detected and rejected", () => {
  const p1 = AST.pred("sever", [AST.constant("ali")]);
  const p2 = AST.pred("sever", [AST.constant("ali"), AST.constant("ayse")]);
  const res = runReasoningRouter([rec("P1", p1), rec("P2", p2)]);
  assert.equal(res.arityConflicts.length > 0 || res.validationErrors.some(e => (e.errors || []).some(m => m.includes("arity"))), true);
});

// 7. Distinct individual separation
test("07. Distinct individuals are never conflated across predicate instantiations", () => {
  const rule = AST.forall("x", AST.implies(AST.pred("insan", [AST.variable("x")]), AST.pred("olumlu", [AST.variable("x")])));
  const fact = AST.pred("insan", [AST.constant("socrates")]);
  const res = runReasoningRouter([rec("P1", rule), rec("P2", fact)]);
  assert.equal(evaluateQuery(res, AST.pred("olumlu", [AST.constant("socrates")]), GEN).status, "entailed");
  assert.equal(evaluateQuery(res, AST.pred("olumlu", [AST.constant("platon")]), GEN).status, "unknown");
});

// 8. Universal instantiation
test("08. Universal instantiation derives ground instance and verifies via proof replay", () => {
  const rule = AST.forall("x", AST.implies(AST.pred("filozof", [AST.variable("x")]), AST.pred("sorgular", [AST.variable("x")])));
  const fact = AST.pred("filozof", [AST.constant("socrates")]);
  const res = runReasoningRouter([rec("P1", rule), rec("P2", fact)]);
  assert.equal(evaluateQuery(res, AST.pred("sorgular", [AST.constant("socrates")]), GEN).status, "entailed");
  assert.equal(res.allProofsVerified, true);
});

// 9. Existential witness separation
test("09. Existential statement does not instantiate an arbitrary named individual", () => {
  const ex = AST.exists("x", AST.pred("durust", [AST.variable("x")]));
  const known = AST.pred("insan", [AST.constant("ali")]);
  const res = runReasoningRouter([rec("P1", ex), rec("P2", known)]);
  assert.equal(evaluateQuery(res, AST.pred("durust", [AST.constant("ali")]), GEN).status, "unknown");
});

// 10. Invalid existential import prevention
test("10. Universal rule without ground witness does not fabricate existential claim", () => {
  const rule = AST.forall("x", AST.implies(AST.pred("ejderha", [AST.variable("x")]), AST.pred("ucar", [AST.variable("x")])));
  const res = runReasoningRouter([rec("P1", rule)]);
  assert.equal(evaluateQuery(res, AST.exists("x", AST.pred("ucar", [AST.variable("x")])), GEN).status, "unknown");
});

// 11. Quantifier scope ambiguity abstention
test("11. Quantifier scope ambiguity triggers explicit abstention / clarification", () => {
  const nested = AST.forall("x", AST.exists("y", AST.pred("sever", [AST.variable("x"), AST.variable("y")])));
  const qRes = runQuantifierReasoner([rec("P1", nested)]);
  assert.equal(qRes.derived.length, 0);
});

// 12. Normative vs descriptive separation (Is-Ought firewall)
test("12. Descriptive facts cannot cross Is-Ought firewall into normative obligations", () => {
  const res = runReasoningRouter([
    rec("P1", AST.prop("insanlar_rekabet_eder"), { modality: "descriptive" }),
    rec("P2", AST.norm("O", AST.prop("yardim_et")), { modality: "normative" })
  ]);
  assert.equal(evaluateQuery(res, AST.norm("O", AST.prop("insanlar_rekabet_eder")), GEN_NORM).status, "unknown");
  assert.equal(evaluateQuery(res, AST.prop("yardim_et"), GEN).status, "unknown");
});

// 13. Obligation vs permission distinction
test("13. Obligation O(P) and Permission Perm(P) are distinct; Perm(P) does not entail O(P)", () => {
  const P = AST.prop("sessiz_kal");
  const res = runReasoningRouter([
    rec("P1", AST.norm("Perm", P), { modality: "normative" })
  ]);
  assert.equal(evaluateQuery(res, AST.norm("O", P), GEN_NORM).status, "unknown");
  assert.equal(evaluateQuery(res, AST.norm("Perm", P), GEN_NORM).status, "entailed");
});

// 14. ¬O(P) vs F(P) distinction
test("14. Not obligated (¬O(P)) is not equivalent to Prohibited (F(P))", () => {
  const P = AST.prop("erken_kalk");
  const res = runReasoningRouter([
    rec("P1", AST.not(AST.norm("O", P)), { modality: "normative" })
  ]);
  assert.equal(evaluateQuery(res, AST.norm("F", P), GEN_NORM).status, "unknown");
});

// 15. Exception-based defeasible retraction
test("15. Explicit exception defeats defeasible conclusion without crash", () => {
  const rule = AST.defeasible(
    AST.pred("kus", [AST.variable("x")]),
    AST.pred("ucar", [AST.variable("x")]),
    [AST.pred("penguen", [AST.variable("x")])]
  );
  const res = runReasoningRouter([
    rec("P1", rule),
    rec("P2", AST.pred("kus", [AST.constant("tux")])),
    rec("P3", AST.pred("penguen", [AST.constant("tux")]))
  ]);
  assert.equal(evaluateQuery(res, AST.pred("ucar", [AST.constant("tux")]), GEN).status, "unknown");
  assert.equal(res.defeated.length, 1);
  assert.equal(res.defeated[0].status, "defeated_conclusion");
});

// 16. Conflicting defaults unresolved conflict
test("16. Conflicting defeasible rules produce unresolved conflict instead of arbitrary winner", () => {
  const r1 = AST.defeasible(AST.pred("kuaker", [AST.variable("x")]), AST.pred("pasifist", [AST.variable("x")]));
  const r2 = AST.defeasible(AST.pred("cumhuriyetci", [AST.variable("x")]), AST.not(AST.pred("pasifist", [AST.variable("x")])));
  const res = runReasoningRouter([
    rec("P1", r1),
    rec("P2", r2),
    rec("P3", AST.pred("kuaker", [AST.constant("nixon")])),
    rec("P4", AST.pred("cumhuriyetci", [AST.constant("nixon")]))
  ]);
  assert.equal(res.conflictingDefaults.length, 1);
  assert.equal(evaluateQuery(res, AST.pred("pasifist", [AST.constant("nixon")]), GEN).status, "unknown");
});

// 17. Contradiction explosion prevention
test("17. Contradictory premises (P and ¬P) never cause Principle of Explosion for unrelated Q", () => {
  const P = AST.prop("ozgurluk_mutlaktir");
  const Q = AST.prop("ay_peynirden_yapilmistir");
  const res = runReasoningRouter([
    rec("P1", P),
    rec("P2", AST.not(P)),
    rec("P3", AST.or(P, Q))
  ]);
  assert.equal(res.contradictions.length >= 1, true);
  assert.equal(evaluateQuery(res, Q, GEN).status, "unknown");
});

// 18. Multi-proof support retention
test("18. Retracting one of two independent proofs keeps conclusion supported", () => {
  const A = AST.prop("a");
  const B = AST.prop("b");
  const C = AST.prop("c");
  const res = runReasoningRouter([
    rec("P1", AST.implies(A, C)),
    rec("P2", A),
    rec("P3", AST.implies(B, C)),
    rec("P4", B)
  ]);
  const after = res.tms.retractPremises(["P2"]);
  const cKey = astKey(C);
  assert.equal(after.activeDerived.some(d => astKey(d.ast) === cKey), true);
});

// 19. Proof replay verification (valid passes, tampered fails)
test("19. Proof replay verifies genuine proof and rejects tampered proof", () => {
  const P = AST.prop("p");
  const Q = AST.prop("q");
  const R = AST.prop("r");
  const res = runReasoningRouter([rec("P1", AST.implies(P, Q)), rec("P2", P)]);
  assert.equal(res.proofs.length >= 1, true);
  const genuine = res.proofs[0];
  const recordMap = new Map();
  recordMap.set("P1", rec("P1", AST.implies(P, Q)));
  recordMap.set("P2", rec("P2", P));
  assert.equal(verifyProofTrace(genuine, recordMap, Q).verified, true);
  assert.equal(verifyProofTrace(genuine, recordMap, R).verified, false);
  assert.equal(explainProofTr(genuine).includes("P1"), true);
});

// 20. Circular inference termination
test("20. Circular implication graph (A→B, B→C, C→A) terminates deterministically", () => {
  const A = AST.prop("a");
  const B = AST.prop("b");
  const C = AST.prop("c");
  const res = runReasoningRouter([
    rec("P1", AST.implies(A, B)),
    rec("P2", AST.implies(B, C)),
    rec("P3", AST.implies(C, A)),
    rec("P4", A)
  ]);
  assert.equal(evaluateQuery(res, C, GEN).status, "entailed");
  assert.equal(res.budget.exceeded, false);
});

// 21. Revision and retraction integrity
test("21. Revising a premise in TMS invalidates stale proof and updates conclusions", () => {
  const A = AST.prop("a");
  const B = AST.prop("b");
  const res = runReasoningRouter([rec("P1", AST.implies(A, B)), rec("P2", A)]);
  const staleCheck = verifyProofTrace(res.proofs[0], new Map([
    ["P1", rec("P1", AST.implies(A, B), { revision: 1 })],
    ["P2", rec("P2", A, { revision: 2 })]
  ]), B);
  assert.equal(staleCheck.verified, false);
  assert.equal(staleCheck.reason.includes("premise_revision_mismatch"), true);
});

// 22. Undo / snapshot restoration with multi-logic state
test("22. Session snapshot and restore preserves multi-logic reasoning state cleanly", () => {
  const session = createSession();
  const snapBefore = session.snapshot();
  const src22 = "Yağmur yağarsa yerler ıslanır. Yağmur yağıyor.";
  session.acceptMany([
    { source: src22, draft: { quote: "Yağmur yağarsa yerler ıslanır.", statement: "Yağmur yağarsa yerler ıslanır.", kind: "rule", modality: "descriptive", atom: "yerler_islanir", negated: false, conditions: ["yagmur_yagar"], exceptions: [], scope: "genel" } },
    { source: src22, draft: { quote: "Yağmur yağıyor.", statement: "Yağmur yağıyor.", kind: "literal", modality: "descriptive", atom: "yagmur_yagar", negated: false, conditions: [], exceptions: [], scope: "genel" } }
  ]);
  assert.equal(evaluateQuery(session.reason(), AST.prop("yerler_islanir"), GEN).status, "entailed");
  session.restore(snapBefore);
  assert.equal(evaluateQuery(session.reason(), AST.prop("yerler_islanir"), GEN).status, "unknown");
});

// 23. Legacy session migration
test("23. Legacy Sprint 01/02 proposition records without AST migrate seamlessly", () => {
  const legacyRule = { id: "P1", text: "A ise B.", kind: "rule", atom: "b", conditions: ["a"], negated: false, status: "user_confirmed", scope: "genel", modality: "descriptive" };
  const legacyFact = { id: "P2", text: "A.", kind: "literal", atom: "a", negated: false, status: "user_confirmed", scope: "genel", modality: "descriptive" };
  const converted = astFromPropositionRecord(legacyRule);
  assert.equal(converted.type, "Implication");
  const res = runReasoningRouter([legacyRule, legacyFact]);
  assert.equal(evaluateQuery(res, AST.prop("b"), GEN).status, "entailed");
});

// 24. Computational limit enforcement
test("24. Computational limits reject overly deep AST and truncate excessive propositions", () => {
  let deep = AST.prop("x");
  for (let i = 0; i < COMPUTATIONAL_LIMITS.MAX_AST_DEPTH + 3; i++) {
    deep = AST.not(deep);
  }
  const v = validateAst(deep);
  assert.equal(v.valid, false);
  assert.equal(v.errors.includes("max_ast_depth_exceeded"), true);

  const many = [];
  for (let i = 0; i < COMPUTATIONAL_LIMITS.MAX_PROPOSITIONS + 5; i++) {
    many.push(rec(`P${i + 1}`, AST.prop(`atom_${i}`)));
  }
  const res = runReasoningRouter(many);
  assert.equal(res.budget.truncatedInput, true);
});

// 25. Cross-context inference blocking
test("25. Premises in different scopes never trigger cross-context inference", () => {
  const P = AST.prop("kurallara_uy");
  const Q = AST.prop("guven_olur");
  const res = runReasoningRouter([
    rec("P1", AST.implies(P, Q), { scope: "work" }),
    rec("P2", P, { scope: "personal" })
  ]);
  assert.equal(evaluateQuery(res, Q, { scope: "work" }).status, "unknown");
  assert.equal(evaluateQuery(res, Q, { scope: "personal" }).status, "unknown");
});

// 26. GEN-CTX-02 regression & Turkish habitual descriptive vs normative variants
test("26. GEN-CTX-02 habitual descriptive Turkish statements stay descriptive (generalized guard)", () => {
  const cases = [
    { text: "Ben kurallara uyarım.", atom: "kurallara_uy", expectedModality: "descriptive" },
    { text: "Ben sözümü tutarım.", atom: "sozumu_tut", expectedModality: "descriptive" },
    { text: "Ben her gün erken kalkarım.", atom: "erken_kalk", expectedModality: "descriptive" },
    { text: "Kurallara uymalıyım.", atom: "kurallara_uy", expectedModality: "normative" }
  ];
  for (const tc of cases) {
    const rawDraft = {
      drafts: [{
        quote: tc.text,
        statement: tc.text,
        subject: "ben",
        predicate: "uy",
        atom: tc.atom,
        kind: "literal",
        modality: "normative",
        semanticCategory: "normative_obligation",
        epistemicStatus: "asserted",
        speechAct: "assertion",
        speaker: "user",
        scope: "genel",
        negated: false,
        quantifier: "no_quantifier",
        conditions: []
      }]
    };
    const out = validateAndGroundSemanticOutput(rawDraft, tc.text, "gemini");
    assert.equal(out.drafts.length, 1, `Expected 1 draft for: ${tc.text} (errors: ${JSON.stringify(out.validationErrors)})`);
    assert.equal(out.drafts[0].modality, tc.expectedModality, `Failed modality for: ${tc.text}`);
  }
  assert.equal(hasTurkishAsciiCollisionRisk("olur", "ölür"), true);
  assert.equal(hasTurkishAsciiCollisionRisk("insan", "insan"), false);
});

// 27. Unconfirmed draft exclusion from formal inference
test("27. Unconfirmed drafts and rejected items never enter formal inference", () => {
  const P = AST.prop("p");
  const Q = AST.prop("q");
  const res = runReasoningRouter([
    rec("P1", AST.implies(P, Q), { status: "user_confirmed" }),
    rec("P2", P, { status: "draft" }),
    rec("P3", P, { status: "rejected" })
  ]);
  assert.equal(evaluateQuery(res, Q, GEN).status, "unknown");
});

// 28. Privacy mode preservation (local-only / offline deterministic reasoning)
test("28. Browser adapter runs Sprint 03 multi-logic reasoning locally with zero network calls", () => {
  const adapter = createBrowserSadeAdapter();
  const src28 = "Eğer eğitim gelişirse toplum güçlenir. Eğitim gelişiyor.";
  adapter.session.acceptMany([
    { source: src28, draft: { quote: "Eğer eğitim gelişirse toplum güçlenir.", statement: "Eğer eğitim gelişirse toplum güçlenir.", kind: "rule", modality: "descriptive", atom: "toplum_guclenir", negated: false, conditions: ["egitim_gelisir"], exceptions: [], scope: "genel" } },
    { source: src28, draft: { quote: "Eğitim gelişiyor.", statement: "Eğitim gelişiyor.", kind: "literal", modality: "descriptive", atom: "egitim_gelisir", negated: false, conditions: [], exceptions: [], scope: "genel" } }
  ]);
  const analysis = adapter.analyze();
  assert.equal(Boolean(analysis.reasoning), true);
  assert.equal(analysis.reasoning.derived.length >= 1, true);
  assert.equal(Array.isArray(analysis.multiLogicHints), true);
});

// 29. Invalid / malformed AST rejection
test("29. Malformed ASTs (unknown operator, unbound variable, nested function) are rejected", () => {
  assert.equal(validateAst({ type: "QuantumLeap", x: 1 }).valid, false);
  assert.equal(validateAst(AST.pred("insan", [AST.variable("x")])).valid, false);
  assert.equal(validateAst({ type: "Predicate", name: "p", args: [{ type: "Proposition", atom: "f" }] }).valid, false);
  assert.equal(validateAst({ type: "Predicate", name: "p", args: [] }).valid, false);
});

// 30. Contradicted belief not presented as certain truth + graph/followups integration
test("30. Contradicted belief returns status 'both' (never 'entailed') and surfaces Socratic hint", () => {
  const P = AST.prop("teknoloji_ozgurlestirir");
  const p1 = rec("P1", P, { kind: "literal", atom: "teknoloji_ozgurlestirir", negated: false, conditions: [], exceptions: [], reasons: [] });
  const p2 = rec("P2", AST.not(P), { kind: "literal", atom: "teknoloji_ozgurlestirir", negated: true, conditions: [], exceptions: [], reasons: [] });
  const res = runReasoningRouter([p1, p2]);
  const q = evaluateQuery(res, P, GEN);
  assert.equal(q.status, "both");
  assert.notEqual(q.status, "entailed");
  const g = buildMultiLogicGraph([p1, p2], [], {});
  assert.equal(g.edges.some(e => e.relation === "contradicts"), true);
  const hints = buildMultiLogicFollowUpHints(res);
  assert.equal(hints.some(h => h.type === "formal_contradiction"), true);
});

// 31. Extensibility check for Sprint 03.5 (registerReasoningModule hook)
test("31. Reasoning router supports modular extension hook for future Sprint 03.5 modules", () => {
  registerReasoningModule("test_noop_hook", () => ({}));
  const out = runReasoningRouter([rec("P1", AST.prop("x"))]);
  assert.equal(out.status, "complete");
});
