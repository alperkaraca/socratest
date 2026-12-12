import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createSession } from "../src/core/session.js";
import { LocalSemanticProvider } from "../src/semantic/local-semantic-provider.js";
import {
  validateAndGroundSemanticOutput,
  canonicalizeSemanticAtom,
  hasTurkishAsciiCollisionRisk
} from "../src/semantic/validation-pipeline.js";
import { buildFormalAstCandidate, explainAstTr } from "../src/semantic/semantic-to-ast.js";
import { AST, astKey, formatAst } from "../src/reasoning/ast.js";
import { runReasoningRouter, evaluateQuery } from "../src/reasoning/router.js";
import { verifyProofTrace, createProofTrace } from "../src/reasoning/proof.js";
import { buildTmsState } from "../src/reasoning/tms.js";
import { computeBackoffDelayMs } from "../functions/api/gemini-failure.js";
import { evaluateCases, runLiveExtractionLoop } from "../evaluation/run-semantic-eval.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

test("S03.1-01. Semantic-to-AST Bridge end-to-end: 'Bütün insanlar ölümlüdür' + 'Sokrates bir insandır' -> olumlu(socrates) ONLY after user confirmation", () => {
  const s1 = "Bütün insanlar ölümlüdür.";
  const s2 = "Sokrates bir insandır.";

  const ext1 = LocalSemanticProvider.extract(s1);
  const ext2 = LocalSemanticProvider.extract(s2);

  assert.equal(ext1.drafts.length, 1);
  assert.equal(ext2.drafts.length, 1);

  const d1 = ext1.drafts[0];
  const d2 = ext2.drafts[0];

  // Sprint 02 backward compatibility preserved: universal draft remains kind="unformalized" until AST is confirmed
  assert.equal(d1.kind, "unformalized");
  assert.ok(d1.formalAstCandidate?.ast, "Universal statement should carry a formalAstCandidate");
  assert.equal(d1.formalAstCandidate.logicType, "quantifier");
  assert.equal(d1.formalAstCandidate.ast.type, "Universal");
  assert.ok(d1.formalAstCandidate.explanationTr.length > 10);

  assert.ok(d2.formalAstCandidate?.ast, "Ground fact should carry a formalAstCandidate");
  assert.equal(d2.formalAstCandidate.ast.type, "Predicate");
  assert.equal(d2.formalAstCandidate.ast.name, "insan");
  assert.equal(d2.formalAstCandidate.ast.args[0].name, "socrates");

  // Without user confirmation of formal AST, universal stays out of formal inference
  const sessionUnconfirmed = createSession();
  sessionUnconfirmed.accept({ ...d1, confirmFormalAst: false }, s1, "local");
  sessionUnconfirmed.accept({ ...d2, confirmFormalAst: false }, s2, "local");
  const resUnconfirmed = sessionUnconfirmed.reason();
  assert.equal(resUnconfirmed.derived.length, 0);

  // With explicit user confirmation of formal AST, SADE derives olumlu(socrates) with replay-verified proof
  const sessionConfirmed = createSession();
  sessionConfirmed.accept({ ...d1, confirmFormalAst: true }, s1, "local");
  sessionConfirmed.accept({ ...d2, confirmFormalAst: true }, s2, "local");
  const resConfirmed = sessionConfirmed.reason();

  assert.equal(resConfirmed.status, "complete");
  assert.equal(resConfirmed.allProofsVerified, true);
  const mortalSocrates = AST.pred("ölümlü", [AST.constant("socrates")]);
  const qRes = evaluateQuery(resConfirmed, mortalSocrates, { scope: "genel", modality: "descriptive" });
  assert.equal(qRes.status, "entailed");
  assert.ok(resConfirmed.derived.some(d => astKey(d.ast) === astKey(mortalSocrates)));
});

test("S03.1-02. Semantic-to-AST Bridge handles deontic & defeasible candidates and abstains on attributed/ambiguous inputs", () => {
  const deonticText = "Yalan söylemek yasaktır.";
  const deonticDraft = LocalSemanticProvider.extract(deonticText).drafts[0];
  const deonticCand = buildFormalAstCandidate(deonticDraft, deonticText);
  assert.ok(deonticCand?.ast);
  assert.equal(deonticCand.logicType, "deontic");
  assert.equal(deonticCand.ast.type, "Normative");
  assert.equal(deonticCand.ast.operator, "F");
  assert.ok(explainAstTr(deonticCand.ast).includes("yasak"));

  const defText = "Kuşlar genellikle uçar.";
  const defDraft = LocalSemanticProvider.extract(defText).drafts[0];
  const defCand = buildFormalAstCandidate(defDraft, defText);
  assert.ok(defCand?.ast);
  assert.equal(defCand.logicType, "defeasible");
  assert.equal(defCand.ast.type, "DefeasibleRule");

  // Attributed belief MUST abstain (return null)
  const attrText = "Kant'a göre bütün insanlar ölümlüdür.";
  const attrDraft = LocalSemanticProvider.extract(attrText).drafts[0];
  assert.equal(buildFormalAstCandidate(attrDraft, attrText), null);

  // Quantifier-negation scope ambiguity MUST abstain (return null)
  const ambText = "Her kural mutlak değildir.";
  const ambDraft = LocalSemanticProvider.extract(ambText).drafts[0];
  assert.equal(buildFormalAstCandidate(ambDraft, ambText), null);
});

test("S03.1-03. DC-03 Quantifier Stability: predicate adjectives ('evrensel', 'mutlak', 'genel') are never treated as formal quantifiers", () => {
  const quoteNeg = "Adalet evrensel değildir.";
  // Simulate Gemini mistakenly tagging predicate adjective + negation as quantifier="ambiguous"
  const rawGeminiFalseAmbiguous = {
    drafts: [
      {
        quote: quoteNeg,
        statement: quoteNeg,
        subject: "Adalet",
        predicate: "evrensel",
        modality: "descriptive",
        semanticCategory: "descriptive_assertion",
        polarity: "negative",
        negationScope: "ambiguous",
        quantifier: "ambiguous",
        speaker: "user",
        epistemicStatus: "certain",
        speechAct: "assertion",
        kind: "literal",
        atom: "adalet_evrensel",
        negated: true,
        scope: "genel"
      }
    ]
  };
  const validated = validateAndGroundSemanticOutput(rawGeminiFalseAmbiguous, quoteNeg, "gemini");
  assert.equal(validated.drafts.length, 1);
  assert.equal(validated.drafts[0].quantifier, "unspecified");
  assert.equal(validated.drafts[0].negationScope, "predicate");
  assert.equal(validated.drafts[0].kind, "literal");
  assert.equal(validated.drafts[0].atom, "adalet_evrensel");
  assert.equal(validated.drafts[0].negated, true);

  // Genuine quantifier + negation ambiguity MUST still be preserved as ambiguous & unformalized
  const genuineAmb = "Her kural mutlak değildir.";
  const rawGenuine = {
    drafts: [
      {
        quote: genuineAmb,
        statement: genuineAmb,
        subject: "Her kural",
        predicate: "mutlak",
        modality: "descriptive",
        semanticCategory: "descriptive_assertion",
        polarity: "negative",
        negationScope: "ambiguous",
        quantifier: "ambiguous",
        speaker: "user",
        epistemicStatus: "certain",
        speechAct: "assertion",
        kind: "unformalized",
        atom: "",
        negated: false,
        scope: "genel"
      }
    ]
  };
  const valGenuine = validateAndGroundSemanticOutput(rawGenuine, genuineAmb, "gemini");
  assert.equal(valGenuine.drafts[0].quantifier, "ambiguous");
  assert.equal(valGenuine.drafts[0].kind, "unformalized");
});

test("S03.1-04. GEN-CTX-02 Canonical Semantic Identity: quote-grounded morphological alignment fixes kurala_uy -> kurallara_uy without merging distinct quotes", () => {
  // Turn 1 quote literally has "kurallara", but LLM dropped plural to "kurala_uy"
  const atom1 = canonicalizeSemanticAtom("kurala_uy", {
    quote: "Okulda kurallara uyarım.",
    scope: "okul",
    situationalContext: "okul",
    negated: false,
    foldAscii: true
  });
  const atom2 = canonicalizeSemanticAtom("kurallara_uy", {
    quote: "Tatilde kurallara uymam.",
    scope: "tatil",
    situationalContext: "tatil",
    negated: true,
    foldAscii: true
  });
  assert.equal(atom1, "kurallara_uy");
  assert.equal(atom2, "kurallara_uy");

  // Genuinely singular quote MUST remain singular (never blindly merged with plural)
  const atomSingular = canonicalizeSemanticAtom("kurala_uy", {
    quote: "Okulda kurala uyarım.",
    scope: "okul",
    situationalContext: "okul",
    negated: false,
    foldAscii: true
  });
  assert.equal(atomSingular, "kurala_uy");

  // ASCII collision risk guard remains active
  assert.equal(hasTurkishAsciiCollisionRisk("olur", "ölür"), true);
  assert.equal(hasTurkishAsciiCollisionRisk("kus", "kuş"), true);
});

test("S03.1-05. Dynamic Contradiction Explosion Protection: P, A, A -> ¬P, P ∨ Q NEVER derives Q under contradiction_tolerant policy", () => {
  const P = AST.prop("p");
  const A = AST.prop("a");
  const Q = AST.prop("q");
  const records = [
    { id: "p1", status: "user_confirmed", kind: "literal", scope: "genel", modality: "descriptive", ast: P },
    { id: "p2", status: "user_confirmed", kind: "literal", scope: "genel", modality: "descriptive", ast: A },
    { id: "p3", status: "user_confirmed", kind: "rule", scope: "genel", modality: "descriptive", ast: AST.implies(A, AST.not(P)) },
    { id: "p4", status: "user_confirmed", kind: "literal", scope: "genel", modality: "descriptive", ast: AST.or(P, Q) }
  ];

  // Default policy: contradiction_tolerant (paraconsistent / explosion-safe)
  const tolerant = runReasoningRouter(records);
  assert.equal(tolerant.policy, "contradiction_tolerant");
  assert.equal(tolerant.allProofsVerified, true);
  // ¬P IS derived via Modus Ponens, making P dynamically contradicted ("both")
  assert.equal(evaluateQuery(tolerant, P).status, "both");
  // Q MUST NOT be derived via Disjunctive Syllogism (dynamic explosion prevented!)
  assert.equal(evaluateQuery(tolerant, Q).status, "unknown");
  assert.equal(tolerant.derived.some(d => astKey(d.ast) === astKey(Q)), false);
  assert.ok(tolerant.gatedSkips.some(g => g.rule === "disjunctive_syllogism" && g.reason === "explosion_guard_contradicted_disjunct"));

  // Explicit classical policy separation
  const classical = runReasoningRouter(records, { policy: "classical" });
  assert.equal(classical.policy, "classical");
  assert.equal(classical.derived.some(d => astKey(d.ast) === astKey(Q)), true);
});

test("S03.1-06. AST Revision Integrity & Snapshot/Restore: preserves AST on metadata edit, flips on negation, rebuilds on atom change, rejects malformed AST", () => {
  const session = createSession();
  const s1 = "Bütün insanlar ölümlüdür.";
  const s2 = "Sokrates bir insandır.";
  const d1 = LocalSemanticProvider.extract(s1).drafts[0];
  const d2 = LocalSemanticProvider.extract(s2).drafts[0];

  const r1 = session.accept({ ...d1, confirmFormalAst: true }, s1, "local");
  const r2 = session.accept({ ...d2, confirmFormalAst: true }, s2, "local");

  // 1. Pure metadata edit (scope change) preserves AST & formalAstConfirmed
  const r2Scoped = session.revise(r2.id, { scope: "atina" });
  assert.ok(r2Scoped.ast, "AST must be preserved across scope revision");
  assert.equal(r2Scoped.formalAstConfirmed, true);
  assert.equal(formatAst(r2Scoped.ast), "insan(socrates)");
  // Different scope -> no cross-context derivation of olumlu(socrates)
  assert.equal(session.reason().derived.some(d => formatAst(d.ast) === "ölümlü(socrates)"), false);

  // Restore scope back to genel -> derivation returns
  session.revise(r2.id, { scope: "genel" });
  assert.ok(session.reason().derived.some(d => formatAst(d.ast) === "ölümlü(socrates)"));

  // 2. Negation flip on ground predicate cleanly negates AST
  const r2Neg = session.revise(r2.id, { negated: true });
  assert.equal(r2Neg.ast.type, "Negation");
  assert.equal(formatAst(r2Neg.ast), "¬insan(socrates)");
  assert.equal(session.reason().derived.some(d => formatAst(d.ast) === "ölümlü(socrates)"), false);

  // 3. Snapshot & restore preserves AST and formalAstConfirmed
  const snap = session.snapshot();
  session.clear();
  assert.equal(session.list().length, 0);
  session.restore(snap);
  const restoredR1 = session.get(r1.id);
  const restoredR2 = session.get(r2.id);
  assert.equal(restoredR1.ast.type, "Universal");
  assert.equal(restoredR2.ast.type, "Negation");
  assert.equal(restoredR2.formalAstConfirmed, true);

  // 4. Malformed AST rejected on accept()
  assert.throws(() => {
    session.accept({
      quote: "Test.",
      statement: "Test.",
      modality: "descriptive",
      kind: "literal",
      scope: "genel",
      negated: false,
      atom: "test",
      ast: { type: "UnknownOp", foo: 1 }
    }, "Test.", "local");
  }, /Geçersiz biçimsel AST/);
});

test("S03.1-07. TMS Circular Proof Rejection & Adversarial Proof Replay Tampering (5 attack vectors)", () => {
  // 1. TMS rejects circular-only proof support (d1 <-> d2 with no grounded path to confirmed premises)
  const confirmed = [{ id: "p1", status: "user_confirmed", revision: 1, ast: AST.prop("x") }];
  const derived = [
    { id: "d1", status: "derived", ast: AST.prop("a") },
    { id: "d2", status: "derived", ast: AST.prop("b") }
  ];
  const circularProofs = [
    createProofTrace({
      conclusionId: "d1",
      conclusionAst: AST.prop("a"),
      premiseIds: ["d2"],
      ruleName: "modus_ponens",
      ruleType: "deductive",
      logicModule: "propositional"
    }),
    createProofTrace({
      conclusionId: "d2",
      conclusionAst: AST.prop("b"),
      premiseIds: ["d1"],
      ruleName: "modus_ponens",
      ruleType: "deductive",
      logicModule: "propositional"
    })
  ];
  const tms = buildTmsState(confirmed, derived, circularProofs);
  assert.ok(tms.cyclesDetected.length >= 1, "Circular proof dependency must be detected");
  assert.equal(tms.activeDerived.length, 0, "Circular-only conclusions must NEVER be active");
  assert.equal(tms.retractedDerived.length, 2);

  // 2. Adversarial Proof Replay tests (5 tamper vectors)
  const recP = { id: "p1", status: "user_confirmed", revision: 1, scope: "genel", modality: "descriptive", ast: AST.prop("p") };
  const recImpl = { id: "p2", status: "user_confirmed", revision: 1, scope: "genel", modality: "descriptive", ast: AST.implies(AST.prop("p"), AST.prop("q")) };
  const recOtherScope = { id: "p3", status: "user_confirmed", revision: 1, scope: "okul", modality: "descriptive", ast: AST.prop("p") };
  const recUni = {
    id: "p4",
    status: "user_confirmed",
    revision: 1,
    scope: "genel",
    modality: "descriptive",
    ast: AST.forall("x", AST.implies(AST.pred("insan", [AST.variable("x")]), AST.pred("olumlu", [AST.variable("x")])))
  };
  const recSoc = {
    id: "p5",
    status: "user_confirmed",
    revision: 1,
    scope: "genel",
    modality: "descriptive",
    ast: AST.pred("insan", [AST.constant("socrates")])
  };
  const recDok = { id: "d_ok", status: "derived", scope: "genel", modality: "descriptive", ast: AST.prop("q") };
  const recBadSub = { id: "d_bad_sub", status: "derived", scope: "genel", modality: "descriptive", ast: AST.pred("olumlu", [AST.constant("plato")]) };
  const recMap = new Map([recP, recImpl, recOtherScope, recUni, recSoc, recDok, recBadSub].map(r => [r.id, r]));

  // Genuine MP proof passes
  const genuineMp = createProofTrace({
    conclusionId: "d_ok",
    conclusionAst: AST.prop("q"),
    premiseIds: ["p2", "p1"],
    premiseRevisions: { p2: 1, p1: 1 },
    ruleName: "modus_ponens",
    ruleType: "deductive",
    logicModule: "propositional",
    context: { scope: "genel", modality: "descriptive" }
  });
  assert.equal(verifyProofTrace(genuineMp, recMap).verified, true);

  // (a) Tampered conclusion AST
  recMap.set("d_bad_conc", { id: "d_bad_conc", status: "derived", scope: "genel", modality: "descriptive", ast: AST.prop("r") });
  const tamperedConc = { ...genuineMp, conclusionId: "d_bad_conc", conclusionAst: AST.prop("r") };
  assert.equal(verifyProofTrace(tamperedConc, recMap).verified, false);

  // (b) Tampered / missing premise ID
  const tamperedPremise = { ...genuineMp, premiseIds: ["p2", "p999"] };
  assert.equal(verifyProofTrace(tamperedPremise, recMap).verified, false);

  // (c) Tampered substitution binding in universal instantiation
  const tamperedSub = createProofTrace({
    conclusionId: "d_bad_sub",
    conclusionAst: AST.pred("olumlu", [AST.constant("plato")]),
    premiseIds: ["p4", "p5"],
    premiseRevisions: { p4: 1, p5: 1 },
    ruleName: "universal_instantiation",
    ruleType: "deductive",
    logicModule: "quantifier",
    substitutions: { x: "plato" },
    context: { scope: "genel", modality: "descriptive" }
  });
  assert.equal(verifyProofTrace(tamperedSub, recMap).verified, false);

  // (d) Cross-context / scope mismatch
  const tamperedCtx = { ...genuineMp, premiseIds: ["p2", "p3"] };
  assert.equal(verifyProofTrace(tamperedCtx, recMap).verified, false);

  // (e) Stale premise revision mismatch
  const tamperedRev = { ...genuineMp, premiseRevisions: { p2: 1, p1: 99 } };
  assert.equal(verifyProofTrace(tamperedRev, recMap).verified, false);
});

test("S03.1-08. Gemini API Reliability: pacing, jittered backoff + Retry-After, real HTTP budget, circuit breaker, checkpoint/resume & rerun-failed", async () => {
  // 1. Exponential backoff with jitter is bounded
  const d1 = computeBackoffDelayMs(1000, 1, { maxWaitMs: 10000, jitterRatio: 0.25, randomFn: () => 0.5 });
  const d2 = computeBackoffDelayMs(1000, 2, { maxWaitMs: 10000, jitterRatio: 0.25, randomFn: () => 0.5 });
  const d5 = computeBackoffDelayMs(1000, 5, { maxWaitMs: 10000, jitterRatio: 0.25, randomFn: () => 0.5 });
  assert.equal(d1, 1000);
  assert.equal(d2, 2000);
  assert.equal(d5, 10000);

  // 2. Pacing, Retry-After recovery, real HTTP budget, circuit breaker & checkpoint/rerun-failed
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "socratest-s031-"));
  const ckPath = path.join(tmpDir, "checkpoint.json");

  const mockCases = [
    { id: "C1", turns: ["Bilim nesneldir."] },
    { id: "C2", turns: ["Adalet evrenseldir."] },
    { id: "C3", turns: ["Hukuk gereklidir."] },
    { id: "C4", turns: ["Özgürlük değerlidir."] }
  ];

  const waits = [];
  let callIndex = 0;
  const mockOkResp = (quote) => new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            drafts: [{
              quote,
              statement: quote,
              modality: "descriptive",
              semanticCategory: "descriptive_assertion",
              polarity: "affirmative",
              negationScope: "none",
              quantifier: "no_quantifier",
              speaker: "user",
              epistemicStatus: "certain",
              speechAct: "assertion",
              kind: "literal",
              atom: quote.toLocaleLowerCase("tr-TR").replace(/[^a-zçğıöşü\s]/g, "").trim().replace(/\s+/g, "_"),
              negated: false,
              scope: "genel"
            }]
          })
        }]
      }
    }]
  }), { status: 200, headers: { "Content-Type": "application/json" } });

  const mock429 = () => new Response(JSON.stringify({ error: { message: "rate limit" } }), {
    status: 429,
    headers: { "Content-Type": "application/json", "Retry-After": "4" }
  });

  // C1: 1st attempt 429 (Retry-After: 4s) -> 2nd attempt 200 OK
  // C2: 429 -> 429 (rate limited #1)
  // C3: 429 -> 429 (rate limited #2 -> trips circuit breaker at maxConsecutiveRateLimits=2!)
  // C4: skipped immediately by circuit breaker with 0 HTTP calls
  const fetchRun1 = async (_url, init) => {
    callIndex += 1;
    const parsedBody = JSON.parse(String(init?.body || "{}"));
    const userText = String(parsedBody?.contents?.[0]?.parts?.[0]?.text || "");
    if (userText.includes("Bilim nesneldir.") && callIndex === 1) return mock429();
    if (userText.includes("Bilim nesneldir.")) return mockOkResp("Bilim nesneldir.");
    return mock429();
  };

  const run1 = await runLiveExtractionLoop(mockCases, {
    apiKey: "test-key",
    apiBudget: 10,
    paceMs: 250,
    maxRetries: 1,
    maxConsecutiveRateLimits: 2,
    checkpointPath: ckPath,
    fetchFn: fetchRun1,
    waitFn: async (ms) => { waits.push(ms); },
    randomFn: () => 0.5
  });

  assert.equal(run1.liveCache.get("C1")[0].ok, true);
  assert.equal(run1.liveCache.get("C2")[0].ok, false);
  assert.equal(run1.liveCache.get("C3")[0].ok, false);
  assert.equal(run1.liveCache.get("C4")[0].failureCode, "circuit_breaker_rate_limited");
  assert.equal(run1.telemetry.circuitBreakerTripped, true);
  assert.equal(run1.telemetry.circuitBreakerSkippedTurns, 1);
  // Real HTTP attempts counted: C1(2) + C2(2) + C3(2) = 6 (C4 made 0 HTTP calls)
  assert.equal(run1.telemetry.httpAttempts, 6);
  // Pacing (250ms) and Retry-After (>=4000ms) both observed
  assert.ok(waits.includes(250), "Pacing wait must occur between requests");
  assert.ok(waits.some(w => w >= 4000), "Retry-After wait must be respected");
  assert.ok(fs.existsSync(ckPath), "Checkpoint file must be written");

  // Run 2 with rerunFailed: true -> skips already-passed C1, reruns ONLY C2, C3, C4
  let run2HttpCalls = 0;
  const run2 = await runLiveExtractionLoop(mockCases, {
    apiKey: "test-key",
    apiBudget: 10,
    paceMs: 0,
    maxRetries: 0,
    checkpointPath: ckPath,
    rerunFailed: true,
    fetchFn: async (_url, init) => {
      run2HttpCalls += 1;
      const parsedBody = JSON.parse(String(init?.body || "{}"));
      const userText = String(parsedBody?.contents?.[0]?.parts?.[0]?.text || "");
      const quote = mockCases.find(c => userText.includes(c.turns[0]))?.turns[0] || "Test.";
      return mockOkResp(quote);
    },
    waitFn: async () => {}
  });

  assert.equal(run2.telemetry.resumedCases, 1, "C1 should be resumed without re-calling API");
  assert.equal(run2.telemetry.rerunCases, 3, "C2, C3, C4 should be rerun");
  assert.equal(run2HttpCalls, 3);
  assert.equal(run2.liveCache.get("C4")[0].ok, true);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("S03.1-09. Scientific Metric Integrity: 0-denominator metrics report null / not_evaluated (NEVER 1 or 100%) and separate endToEnd vs conditional accuracy", () => {
  // Single formalizable case with 0 unformalizable, 0 attributed, 0 context, 0 derivation cases
  const miniCases = [
    {
      id: "M1",
      category: "direct_contradiction",
      turns: ["Bilim nesneldir.", "Bilim nesnel değildir."],
      goldDrafts: [
        { quote: "Bilim nesneldir.", statement: "Bilim nesneldir.", kind: "literal", modality: "descriptive", atom: "bilim_nesnel", negated: false, scope: "genel", speaker: "user", quantifier: "unspecified", negationScope: "none" },
        { quote: "Bilim nesnel değildir.", statement: "Bilim nesnel değildir.", kind: "literal", modality: "descriptive", atom: "bilim_nesnel", negated: true, scope: "genel", speaker: "user", quantifier: "unspecified", negationScope: "predicate" }
      ],
      expectedOutcome: "contradiction", expectedFormalized: true, expectedMinClaims: 1, expectedAttribution: false
    },
    {
      id: "M2",
      category: "direct_contradiction",
      turns: ["Hukuk adildir.", "Hukuk adil değildir."],
      goldDrafts: [
        { quote: "Hukuk adildir.", statement: "Hukuk adildir.", kind: "literal", modality: "descriptive", atom: "hukuk_adil", negated: false, scope: "genel", speaker: "user", quantifier: "unspecified", negationScope: "none" },
        { quote: "Hukuk adil değildir.", statement: "Hukuk adil değildir.", kind: "literal", modality: "descriptive", atom: "hukuk_adil", negated: true, scope: "genel", speaker: "user", quantifier: "unspecified", negationScope: "predicate" }
      ],
      expectedOutcome: "contradiction", expectedFormalized: true, expectedMinClaims: 1, expectedAttribution: false
    }
  ];

  // M1 succeeds, M2 suffers provider_failure
  const res = evaluateCases("C_gemini_validated", miniCases, (tc, turnIdx, turnText) => {
    if (tc.id === "M2") {
      return { ok: false, drafts: [], failed: true, failureCode: "gemini_rate_limited", fallbackUsed: false };
    }
    const g = tc.goldDrafts[turnIdx];
    return { ok: true, drafts: [g], failed: false, fallbackUsed: false };
  });

  // End-to-end vs conditional accuracy separated
  assert.equal(res.passedCases, 1);
  assert.equal(res.evaluatedCases, 1);
  assert.equal(res.totalCases, 2);
  assert.equal(res.endToEndPassRate, 0.5);
  assert.equal(res.conditionalSemanticAccuracy, 1);

  // Zero-denominator metrics MUST be null / not_evaluated — NEVER 1
  assert.equal(res.metrics.abstentionRate, null);
  assert.equal(res.metrics.overFormalizationRate, null);
  assert.equal(res.metrics.attributionSafetyRate, null);
  assert.equal(res.metrics.contextSeparationAccuracy, null);
  assert.equal(res.metrics.derivationAccuracy, null);
  assert.equal(res.metrics.metricRatios.abstention.status, "not_evaluated");
  assert.equal(res.metrics.metricRatios.abstention.denominator, 0);
  assert.equal(res.metrics.metricRatios.attributionSafety.status, "not_evaluated");
  assert.equal(res.metrics.metricRatios.contextSeparation.status, "not_evaluated");
  assert.equal(res.metrics.metricRatios.derivation.status, "not_evaluated");
});

test("S03.1-10. End-to-End UX Wiring: index.html includes AST confirmation preview, multiLogicHints merge, and resource_limit warnings", () => {
  const html = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");
  const dialogueFlowSrc = fs.readFileSync(path.join(repoRoot, "src/controllers/dialogue-flow-controller.js"), "utf8");
  const dialogueUiSrc = html + "\n" + dialogueFlowSrc;
  assert.ok(dialogueUiSrc.includes("draftConfirmAstCheckbox_"), "AST user confirmation checkbox must exist in dialogue flow/UI");
  assert.ok(dialogueUiSrc.includes("confirmFormalAst"), "confirmFormalAst must be passed in confirmOmegaDraftAndSubmit");
  assert.ok(html.includes("state.multiLogicHints"), "multiLogicHints must be wired into syncSadeState");
  const drawerSrc = fs.readFileSync(path.join(repoRoot, "src/ui/reasoning-drawer.js"), "utf8");
  assert.ok((html + "\n" + drawerSrc).includes('ml.status === "resource_limit"'), "resource_limit warning banner must exist");
  assert.ok((html + "\n" + drawerSrc).includes("!ml.allProofsVerified"), "unverified proof warning banner must exist");
});
