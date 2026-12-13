/**
 * SocraTest — Phase 5A: SADE Core Extraction Audit & Independent Reasoning Parity Tests
 *
 * Audit-first verification proving:
 *   1. SADE Core runs independently in pure Node.js with zero DOM, storage, Worker, D1, or Gemini API dependencies.
 *   2. All 11 reasoning integrity invariants hold under standalone Core invocation.
 *   3. Standalone Core produces bit-for-bit equivalent results to SocraTest's browser adapter across 5 multi-domain fixtures
 *      covering all 10 required verification dimensions (not just final scores).
 *   4. Transitive closure of src/core/session.js is 100% pure ECMAScript with zero circular imports or UI/server leakage.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createSession } from "../src/core/session.js";
import { AST } from "../src/reasoning/ast.js";
import { runReasoningRouter } from "../src/reasoning/router.js";
import { verifyProofTrace } from "../src/reasoning/proof.js";
import { createFuzzyWorkspace } from "../src/reasoning/fuzzy/router-adapter.js";
import { evaluateMembership } from "../src/reasoning/fuzzy/membership.js";
import { createBrowserSadeAdapter } from "../src/adapters/browser-engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function makeLiteralDraft(quote, atom, overrides = {}) {
  const scope = overrides.scope || overrides.context || "genel";
  return {
    kind: "literal",
    atom,
    statement: quote,
    quote,
    scope,
    situationalContext: scope,
    temporalContext: "genel",
    negated: false,
    polarity: "affirmative",
    modality: "descriptive",
    quantifier: "no_quantifier",
    speaker: "user",
    speechAct: "assertion",
    epistemicStatus: "committed",
    semanticCategory: "factual_claim",
    conditions: [],
    exceptions: [],
    reasons: [],
    values: [],
    formalizationStatus: "formalizable",
    astConfirmed: true,
    ast: AST.prop(atom),
    ...overrides
  };
}

function makeRuleDraft(quote, antecedent, consequent, overrides = {}) {
  const scope = overrides.scope || overrides.context || "genel";
  return {
    kind: "rule",
    atom: consequent,
    conditions: [antecedent],
    exceptions: [],
    reasons: [],
    values: [],
    statement: quote,
    quote,
    scope,
    situationalContext: scope,
    temporalContext: "genel",
    negated: false,
    polarity: "affirmative",
    modality: "descriptive",
    quantifier: "no_quantifier",
    speaker: "user",
    speechAct: "assertion",
    epistemicStatus: "committed",
    semanticCategory: "conditional_rule",
    formalizationStatus: "formalizable",
    astConfirmed: true,
    ast: AST.implies(AST.prop(antecedent), AST.prop(consequent)),
    ...overrides
  };
}

test("P5A-IND-1: SADE Core runs all 11 reasoning workflows in pure Node.js with zero DOM, storage, Worker, D1, or Gemini dependencies", () => {
  // Verify pure Node.js environment without browser globals
  assert.equal(typeof globalThis.window, "undefined", "Standalone Core must not require window");
  assert.equal(typeof globalThis.document, "undefined", "Standalone Core must not require document");
  // Node 25/26 exposes built-in Web Storage (`sessionStorage`/`localStorage`) natively;
  // verify SADE Core never writes to it if present (static zero-reference check is in P5A-ARCH-4).
  const initialSessionStorageLen =
    typeof globalThis.sessionStorage === "object" && globalThis.sessionStorage
      ? globalThis.sessionStorage.length
      : 0;

  // 1. Empty session creation
  const session = createSession();
  assert.equal(session.list().length, 0);
  if (typeof globalThis.sessionStorage === "object" && globalThis.sessionStorage) {
    assert.equal(globalThis.sessionStorage.length, initialSessionStorageLen, "Standalone Core must never write to sessionStorage");
  }

  // 2. User-confirmed propositions (Modus Ponens: P, P -> Q => Q)
  const pRec = session.accept(
    makeLiteralDraft("Adalet eşitlik gerektirir.", "adalet_esitlik_gerektirir", { context: "kamusal_dagitim" }),
    "Adalet eşitlik gerektirir."
  );
  const impRec = session.accept(
    makeRuleDraft(
      "Adalet eşitlik gerektiriyorsa fırsat eşitliği zorunludur.",
      "adalet_esitlik_gerektirir",
      "firsat_esitligi_zorunludur",
      { context: "kamusal_dagitim" }
    ),
    "Adalet eşitlik gerektiriyorsa fırsat eşitliği zorunludur."
  );
  assert.equal(session.list().length, 2);

  // 3. Logical inference & 5. Multi-logic routing
  const reasoning = session.reason();
  assert.ok(Array.isArray(reasoning.derived), "runReasoningRouter must return derived list");
  const mpDerived = reasoning.derived.find(
    (d) =>
      d.atom === "firsat_esitligi_zorunludur" ||
      d.formulaKey === "firsat_esitligi_zorunludur" ||
      d.key === "firsat_esitligi_zorunludur" ||
      d.ast?.atom === "firsat_esitligi_zorunludur"
  );
  assert.ok(mpDerived, "Modus Ponens must derive firsat_esitligi_zorunludur");

  // 6. Proof trace verification & replay (genuine passes, tampered fails)
  assert.ok(Array.isArray(reasoning.proofs) && reasoning.proofs.length >= 1, "Derived conclusion must produce a proof trace");
  const mpProof = reasoning.proofs.find((pr) => pr.conclusionId === mpDerived.id) || reasoning.proofs[0];
  const recordMap = new Map();
  for (const r of session.list()) recordMap.set(r.id, r);
  for (const d of reasoning.derived) recordMap.set(d.id, d);
  const validReplay = verifyProofTrace(mpProof, recordMap, mpDerived.ast);
  assert.equal(validReplay.verified, true, "Genuine proof trace must verify");
  const invalidReplay = verifyProofTrace(mpProof, recordMap, AST.prop("uydurma_sonuc"));
  assert.equal(invalidReplay.verified, false, "Tampered proof conclusion must be rejected");

  // 4. Contradiction vs context separation
  const diffCtxSession = createSession();
  diffCtxSession.accept(
    makeLiteralDraft("Sınavda sessiz olmak gerekir.", "sessiz_ol", { context: "sinav_salonu" }),
    "Sınavda sessiz olmak gerekir."
  );
  diffCtxSession.accept(
    makeLiteralDraft("Tartışma kulübünde sessiz olmak gerekmez.", "sessiz_ol", {
      context: "tartisma_kulubu",
      negated: true,
      polarity: "negative",
      ast: AST.not(AST.prop("sessiz_ol"))
    }),
    "Tartışma kulübünde sessiz olmak gerekmez."
  );
  const diffGraph = diffCtxSession.graph();
  const directContradictions = (diffGraph.tensions || []).filter(
    (t) => t.kind === "direct_contradiction" || t.type === "direct_contradiction"
  );
  assert.equal(directContradictions.length, 0, "Distinct contexts must not trigger direct contradiction");

  // 7. TMS revision & retraction
  session.revise(pRec.id, {
    negated: true,
    polarity: "negative",
    ast: AST.not(AST.prop("adalet_esitlik_gerektirir")),
    astConfirmed: true
  });
  const afterRevise = session.reason();
  assert.equal(
    afterRevise.derived.some(
      (d) =>
        d.atom === "firsat_esitligi_zorunludur" ||
        d.formulaKey === "firsat_esitligi_zorunludur" ||
        d.ast?.atom === "firsat_esitligi_zorunludur"
    ),
    false,
    "Revising P to !P must invalidate prior Modus Ponens derivation"
  );
  session.remove(impRec.id);
  assert.equal(session.list().length, 1);

  // 8. Fuzzy membership, inference & defuzzification
  const mfEval = evaluateMembership(
    { membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 0.5, c: 1 }, domainMin: 0, domainMax: 1 },
    0.5
  );
  assert.equal(mfEval.status, "defined");
  assert.equal(mfEval.value, 1);
  const fw = createFuzzyWorkspace();
  fw.addConcept({ conceptId: "ozgurluk", label: "Özgürlük", domain: [0, 1], context: "bireysel_secim" });
  fw.addConcept({ conceptId: "sorumluluk", label: "Sorumluluk", domain: [0, 1], context: "bireysel_secim" });
  fw.addSet({ setId: "ozgurluk_yuksek", conceptId: "ozgurluk", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.5, b: 1, c: 1 }, domainMin: 0, domainMax: 1 });
  fw.addSet({ setId: "sorumluluk_yuksek", conceptId: "sorumluluk", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.5, b: 1, c: 1 }, domainMin: 0, domainMax: 1 });
  fw.addObservation({
    observationId: "obs_1",
    conceptId: "ozgurluk",
    value: 0.85,
    provenance: "user_confirmed",
    context: "bireysel_secim"
  });
  fw.addRule({
    ruleId: "r1",
    antecedents: [{ conceptId: "ozgurluk", setId: "ozgurluk_yuksek" }],
    consequent: { conceptId: "sorumluluk", setId: "sorumluluk_yuksek" },
    operatorFamily: "min_max",
    provenance: "user_confirmed",
    context: "bireysel_secim"
  });
  const fuzzyEval = fw.evaluate();
  const fuzzyState = fw.getState();
  assert.equal(fuzzyState.concepts.length, 2);
  assert.equal(fuzzyState.observations.length, 1);
  assert.ok(fuzzyEval && typeof fuzzyEval === "object", "Fuzzy workspace evaluate() must succeed in Node.js");

  // 9. Argumentation analysis
  const argSession = createSession();
  argSession.accept(
    makeLiteralDraft("Herkes kendi seçimlerinin sorumluluğunu taşımalıdır.", "sorumluluk_tasimali"),
    "Herkes kendi seçimlerinin sorumluluğunu taşımalıdır."
  );
  const arg = argSession.analyzeArguments();
  assert.ok(arg && typeof arg === "object" && Array.isArray(arg.components));

  // 10. Deterministic Socratic strategy selection
  const s1 = argSession.selectStrategy({ activeTopic: "Sorumluluk", dialogueTurnId: "turn_1" });
  const s2 = argSession.selectStrategy({ activeTopic: "Sorumluluk", dialogueTurnId: "turn_1" });
  assert.equal(s1.selectedStrategy, s2.selectedStrategy, "Same inputs must select identical strategy");
  assert.equal(s1.question, s2.question, "Same inputs must produce identical question");

  // 11. Snapshot / restore equivalence
  const snap = argSession.snapshot();
  const restored = createSession();
  restored.restore(snap);
  assert.deepEqual(restored.list(), argSession.list());
  assert.equal(
    restored.selectStrategy({ activeTopic: "Sorumluluk", dialogueTurnId: "turn_1" }).selectedStrategy,
    s1.selectedStrategy
  );
});

test("P5A-INV-2: Standalone SADE Core preserves all reasoning integrity contracts (no explosion, Is-Ought firewall, no unconfirmed inference, rejection isolation)", () => {
  // 1. Paraconsistent explosion protection: P and !P must NEVER derive unrelated Q
  const pSession = createSession();
  pSession.accept(makeLiteralDraft("İfade P doğrudur.", "p_id"), "İfade P doğrudur.");
  pSession.accept(
    makeLiteralDraft("İfade P doğru değildir.", "p_id", {
      negated: true,
      polarity: "negative",
      ast: AST.not(AST.prop("p_id"))
    }),
    "İfade P doğru değildir."
  );
  const pRes = pSession.reason();
  assert.equal(
    pRes.derived.some((d) => d.atom === "ilgisiz_q" || d.ast?.atom === "ilgisiz_q"),
    false,
    "Contradictory premises must never cause Principle of Explosion"
  );

  // 2. Unconfirmed / unformalized proposition never enters formal inference
  const uSession = createSession();
  uSession.accept(
    makeLiteralDraft("Belki özgürlük mutlak değildir.", "ozgurluk_mutlak", {
      kind: "unformalized",
      formalizable: false,
      astConfirmed: false,
      ast: null,
      epistemicStatus: "tentative"
    }),
    "Belki özgürlük mutlak değildir."
  );
  const uRes = uSession.reason();
  assert.equal(uRes.derived.length, 0, "Unconfirmed/unformalized proposition must not trigger formal derivations");

  // 3. Deontic / Is-Ought firewall: descriptive fact never derives O(P)
  const isoRes = runReasoningRouter([
    {
      id: "prop_1",
      kind: "literal",
      atom: "insanlar_rekabet_eder",
      negated: false,
      polarity: "affirmative",
      modality: "descriptive",
      formalizable: true,
      astConfirmed: true,
      ast: AST.prop("insanlar_rekabet_eder")
    }
  ]);
  const hasNormativeLeak = (isoRes.derived || []).some(
    (d) => d.modality === "normative" || (d.ast && (d.ast.type === "deontic" || d.ast.operator === "O" || d.ast.operator === "F"))
  );
  assert.equal(hasNormativeLeak, false, "Descriptive fact must never cross Is-Ought firewall");

  // 4. Rejected interpretation is recorded in rejected list and never treated as confirmed belief
  const rSession = createSession();
  rSession.reject({ atom: "reddedilen_yorum", text: "Kullanıcı bunu reddetti." }, "user_rejected");
  assert.equal(rSession.list().length, 0, "Rejected draft must not enter confirmed propositions");
  assert.equal(rSession.snapshot().rejected.length, 1);
});

test("P5A-PARITY-3: Standalone Core vs SocraTest createBrowserSadeAdapter({ localOnly: true }) exact 10-field parity across 5 multi-domain fixtures", () => {
  const results = [];

  function runPair(fixtureName, setupFn) {
    const standalone = createSession();
    const appAdapter = createBrowserSadeAdapter({ localOnly: true });

    setupFn(standalone);
    setupFn(appAdapter.session);

    const sReasoning = standalone.reason();
    const aReasoning = appAdapter.session.reason();
    const sGraph = standalone.graph();
    const aGraph = appAdapter.session.graph();
    const sArg = standalone.analyzeArguments();
    const aArg = appAdapter.session.analyzeArguments();
    const sStrat = standalone.selectStrategy({ argumentation: sArg, activeTopic: "Etik", dialogueTurnId: "turn_parity" });
    const aStrat = appAdapter.session.selectStrategy({ argumentation: aArg, activeTopic: "Etik", dialogueTurnId: "turn_parity" });

    // 1. Confirmed propositions & semantic attributes
    assert.deepEqual(standalone.list(), appAdapter.session.list(), `${fixtureName}: propositions mismatch`);
    // 2. Derived propositions
    assert.deepEqual(sReasoning.derived, aReasoning.derived, `${fixtureName}: derived mismatch`);
    // 3. Proof trace & replay parity
    for (let i = 0; i < sReasoning.derived.length; i++) {
      const sp = sReasoning.derived[i].proof;
      const ap = aReasoning.derived[i].proof;
      assert.deepEqual(sp, ap, `${fixtureName}: proof trace ${i} mismatch`);
      if (sp) {
        const sMap = new Map(standalone.list().map((r) => [r.id, r]));
        const aMap = new Map(appAdapter.session.list().map((r) => [r.id, r]));
        assert.deepEqual(
          verifyProofTrace(sp, sMap, sReasoning.derived[i].ast),
          verifyProofTrace(ap, aMap, aReasoning.derived[i].ast),
          `${fixtureName}: proof replay ${i} mismatch`
        );
      }
    }
    // 4. Argumentation relations
    assert.deepEqual(sArg.relations, aArg.relations, `${fixtureName}: argumentation relations mismatch`);
    // 5. Tension & ambiguity classes
    assert.deepEqual(sGraph.tensions, aGraph.tensions, `${fixtureName}: tensions mismatch`);
    assert.deepEqual(sGraph.ambiguities || [], aGraph.ambiguities || [], `${fixtureName}: ambiguities mismatch`);
    // 6. Fuzzy results (normalize monotonic module-level inferenceId & elapsedMs)
    const normFuzzy = (fz) => {
      if (!fz) return fz;
      const c = structuredClone(fz);
      if (Array.isArray(c.evaluations)) {
        for (const ev of c.evaluations) {
          delete ev.elapsedMs;
          if (ev.trace) delete ev.trace.inferenceId;
        }
      }
      return c;
    };
    assert.deepEqual(normFuzzy(sReasoning.fuzzy), normFuzzy(aReasoning.fuzzy), `${fixtureName}: fuzzy results mismatch`);
    // 7. Socratic strategy type
    assert.equal(sStrat.selectedStrategy, aStrat.selectedStrategy, `${fixtureName}: selectedStrategy mismatch`);
    // 8. Question grounding & trace
    assert.equal(sStrat.question, aStrat.question, `${fixtureName}: strategy question mismatch`);
    assert.deepEqual(sStrat.trace?.selectedTarget || null, aStrat.trace?.selectedTarget || null, `${fixtureName}: trace target mismatch`);
    // 9 & 10. Snapshot / restore parity
    const sRestored = createSession();
    sRestored.restore(standalone.snapshot());
    const aRestored = createBrowserSadeAdapter({ localOnly: true });
    aRestored.restore(appAdapter.snapshot());
    assert.deepEqual(sRestored.list(), aRestored.session.list(), `${fixtureName}: restored propositions mismatch`);
    assert.deepEqual(sRestored.reason().derived, aRestored.session.reason().derived, `${fixtureName}: restored derived mismatch`);

    results.push({ fixtureName, status: "PASS" });
  }

  // Fixture 1: Modus Ponens + Contradiction
  runPair("F1_modus_ponens_and_contradiction", (sess) => {
    sess.accept(makeLiteralDraft("Doğru söylemek ödevdir.", "dogru_soylemek_odev"), "Doğru söylemek ödevdir.");
    sess.accept(makeRuleDraft("Doğru söylemek ödevse yalan yasaktır.", "dogru_soylemek_odev", "yalan_yasak"), "Doğru söylemek ödevse yalan yasaktır.");
    sess.accept(makeLiteralDraft("Yalan yasak değildir.", "yalan_yasak", { negated: true, polarity: "negative", ast: AST.not(AST.prop("yalan_yasak")) }), "Yalan yasak değildir.");
  });

  // Fixture 2: Distinct contexts (context difference, not contradiction)
  runPair("F2_context_separation", (sess) => {
    sess.accept(makeLiteralDraft("Aile içinde şeffaflık gerekir.", "seffaflik", { context: "aile" }), "Aile içinde şeffaflık gerekir.");
    sess.accept(makeLiteralDraft("Devlet güvenliğinde şeffaflık gerekmez.", "seffaflik", { context: "devlet_guvenligi", negated: true, polarity: "negative", ast: AST.not(AST.prop("seffaflik")) }), "Devlet güvenliğinde şeffaflık gerekmez.");
  });

  // Fixture 3: TMS Revision invalidation
  runPair("F3_tms_revision_invalidation", (sess) => {
    const r1 = sess.accept(makeLiteralDraft("Özgür irade vardır.", "ozgur_irade"), "Özgür irade vardır.");
    sess.accept(makeRuleDraft("Özgür irade varsa ahlaki sorumluluk vardır.", "ozgur_irade", "ahlaki_sorumluluk"), "Özgür irade varsa ahlaki sorumluluk vardır.");
    sess.revise(r1.id, { negated: true, polarity: "negative", ast: AST.not(AST.prop("ozgur_irade")), astConfirmed: true });
  });

  // Fixture 4: Fuzzy workspace concept + confirmed observation + Mamdani rule
  runPair("F4_fuzzy_confirmed_observation", (sess) => {
    sess.fuzzy.addConcept({ conceptId: "adalet", label: "Adalet", domainMin: 0, domainMax: 1, context: "toplum", userConfirmed: true, provenance: "user_confirmed" });
    sess.fuzzy.addConcept({ conceptId: "guven", label: "Güven", domainMin: 0, domainMax: 1, context: "toplum", userConfirmed: true, provenance: "user_confirmed" });
    sess.fuzzy.addSet({ setId: "adalet_yuksek", conceptId: "adalet", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.5, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: "toplum", userConfirmed: true, provenance: "user_confirmed" });
    sess.fuzzy.addSet({ setId: "guven_yuksek", conceptId: "guven", label: "Yüksek", membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0.5, b: 1, c: 1 }, domainMin: 0, domainMax: 1, context: "toplum", userConfirmed: true, provenance: "user_confirmed" });
    sess.fuzzy.addObservation({ observationId: "obs_adalet", conceptId: "adalet", observedValue: 0.8, userConfirmed: true, provenance: "user_confirmed", context: "toplum" });
    sess.fuzzy.addRule({
      ruleId: "r_adalet_guven",
      antecedents: [{ conceptId: "adalet", setId: "adalet_yuksek" }],
      consequent: { conceptId: "guven", setId: "guven_yuksek" },
      operatorFamily: "min_max",
      userConfirmed: true,
      provenance: "user_confirmed",
      context: "toplum"
    });
  });

  // Fixture 5: Rejected draft + accepted normative claim
  runPair("F5_rejection_and_normative_claim", (sess) => {
    sess.reject({ atom: "sahte_atif", text: "Başkası söyledi." }, "attributed_to_other");
    sess.accept(makeLiteralDraft("İnsan onuru korunmalıdır.", "insan_onuru_korunmali", { modality: "normative" }), "İnsan onuru korunmalıdır.");
  });

  assert.equal(results.length, 5, "All 5 parity fixtures must execute (zero skipped)");
  assert.equal(results.filter((r) => r.status === "PASS").length, 5);
});

test("P5A-ARCH-4: Transitive closure of src/core/session.js has zero browser/Node/product imports and zero DFS cycles across Core and all src/", () => {
  const importRe = /(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;

  // Helper: collect all local relative dependencies of a module
  const getDeps = (rel) => {
    const full = path.join(REPO_ROOT, rel);
    const code = fs.readFileSync(full, "utf8");
    const deps = [];
    for (const m of code.matchAll(importRe)) {
      const spec = m[1];
      if (!spec.startsWith(".")) continue;
      deps.push(path.normalize(path.join(path.dirname(rel), spec)));
    }
    return { code, deps };
  };

  // True DFS recursion-stack cycle detector (0=unvisited, 1=visiting, 2=visited)
  const detectCyclesFrom = (entryPoints, onVisitNode = null) => {
    const color = new Map();
    const stack = [];
    const cycles = [];

    const dfs = (rel) => {
      color.set(rel, 1);
      stack.push(rel);
      const { code, deps } = getDeps(rel);
      if (onVisitNode) onVisitNode(rel, code, deps);
      for (const dep of deps) {
        const c = color.get(dep) || 0;
        if (c === 1) {
          const cycleStart = stack.indexOf(dep);
          cycles.push([...stack.slice(cycleStart), dep]);
        } else if (c === 0) {
          dfs(dep);
        }
      }
      stack.pop();
      color.set(rel, 2);
    };

    for (const entry of entryPoints) {
      if ((color.get(entry) || 0) === 0) dfs(entry);
    }
    return { visited: color, cycles };
  };

  // 1. Check src/core/session.js transitive closure for purity + zero cycles
  const coreCheck = detectCyclesFrom(["src/core/session.js"], (rel, code, deps) => {
    const stripped = code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
    for (const forbidden of [
      /\bwindow\b/,
      /\bdocument\b/,
      /\blocalStorage\b/,
      /\bsessionStorage\b/,
      /\bfetch\s*\(/,
      /\bprocess\b/,
      /\bcrypto\b/
    ]) {
      assert.equal(forbidden.test(stripped), false, `${rel} must not reference ${forbidden}`);
    }
    for (const dep of deps) {
      assert.equal(
        /^src\/(ui|controllers|server|experience|memory|knowledge|adapters|data)\//.test(dep),
        false,
        `Core closure ${rel} must not depend on ${dep}`
      );
    }
  });

  assert.equal(coreCheck.cycles.length, 0, `Circular imports in Core closure: ${JSON.stringify(coreCheck.cycles)}`);
  assert.ok(coreCheck.visited.size >= 45, `Expected full SADE Core closure (>=45 modules), got ${coreCheck.visited.size}`);

  // 2. Check ALL modules under src/ for circular dependencies via true DFS recursion stack
  const walkSrc = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkSrc(full));
      else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) {
        out.push(path.relative(REPO_ROOT, full));
      }
    }
    return out;
  };
  const allSrcFiles = walkSrc(path.join(REPO_ROOT, "src"));
  const fullSrcCheck = detectCyclesFrom(allSrcFiles);
  assert.equal(fullSrcCheck.cycles.length, 0, `Circular imports detected in src/: ${JSON.stringify(fullSrcCheck.cycles)}`);
  assert.ok(allSrcFiles.length >= 60, `Expected >=60 modules in src/, got ${allSrcFiles.length}`);
});
