/**
 * SADE — Standalone Node.js SDK Demonstration (Phase 5C–5E)
 *
 * Project: SocraTest / SADE
 * Creator & Lead Developer: Alper Karaca (https://github.com/alperkaraca)
 * Repository: https://github.com/alperkaraca/socratest
 *
 * Runs purely in Node.js with zero browser globals, zero Cloudflare Workers,
 * zero D1 database, and zero Gemini API keys.
 *
 * Usage:
 *   node examples/sade-standalone.mjs
 */

import {
  SADE_PUBLIC_API_VERSION,
  createSession,
  AST,
  formatAst,
  verifyProofTrace,
  evaluateQuery
} from "../src/sade/index.js";

function makeConfirmedLiteral(quote, atom, scope = "kamusal_etik") {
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
    ast: AST.prop(atom)
  };
}

function makeConfirmedRule(quote, antecedent, consequent, scope = "kamusal_etik") {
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
    ast: AST.implies(AST.prop(antecedent), AST.prop(consequent))
  };
}

console.log(`=== SADE Standalone SDK Demo (API v${SADE_PUBLIC_API_VERSION}) ===`);
console.log("Project: SocraTest / SADE | Lead Developer: Alper Karaca (https://github.com/alperkaraca)");

// 1. Session A: User-confirmed Modus Ponens derivation
const sessionA = createSession();
sessionA.accept(
  makeConfirmedLiteral("Şeffaflık hesap verebilirliği sağlar.", "seffaflik_hesap_verebilirlik"),
  "Şeffaflık hesap verebilirliği sağlar.",
  "user"
);
sessionA.accept(
  makeConfirmedRule(
    "Şeffaflık hesap verebilirliği sağlıyorsa kamusal güven güçlenir.",
    "seffaflik_hesap_verebilirlik",
    "kamusal_guven_guclenir"
  ),
  "Şeffaflık hesap verebilirliği sağlıyorsa kamusal güven güçlenir.",
  "user"
);

const resA = sessionA.reason();
const derivedA = resA.derived[0];
const proofA = resA.proofs.find(p => p.conclusionId === derivedA.id);
const recordMapA = new Map([
  ...sessionA.list().map(r => [r.id, r]),
  ...resA.derived.map(d => [d.id, d])
]);
const replayA = verifyProofTrace(proofA, recordMapA, derivedA.ast);
const queryA = evaluateQuery(resA, AST.prop("kamusal_guven_guclenir"), {
  scope: "kamusal_etik",
  modality: "descriptive"
});

console.log("[Session A] Derived:", formatAst(derivedA.ast), "| Proof ID:", proofA.proofId, "| Replay verified:", replayA.verified);
console.log("[Session A] Query(kamusal_guven_guclenir):", queryA.status);

// 2. Independent Session B: Runs on a different domain without affecting Session A
const sessionB = createSession();
sessionB.accept(
  makeConfirmedLiteral("Deneysel gözlem tekrarlanabilir.", "deneysel_gozlem", "bilim_felsefesi"),
  "Deneysel gözlem tekrarlanabilir.",
  "user"
);
sessionB.accept(
  makeConfirmedRule(
    "Deneysel gözlem tekrarlanabiliyorsa hipotez sınanabilir.",
    "deneysel_gozlem",
    "hipotez_sinanabilir",
    "bilim_felsefesi"
  ),
  "Deneysel gözlem tekrarlanabiliyorsa hipotez sınanabilir.",
  "user"
);
const resB = sessionB.reason();
console.log("[Session B] Derived:", formatAst(resB.derived[0].ast), "| Proof ID:", resB.proofs[0].proofId, "| All verified:", resB.allProofsVerified);

// 3. Snapshot & Restore of Session A into a fresh Session A2
const snapA = sessionA.snapshot();
const restoredA = createSession();
restoredA.restore(snapA);
const resA2 = restoredA.reason();
console.log(
  "[Session A2 Restored] Propositions:",
  restoredA.list().length,
  "| Derived:",
  formatAst(resA2.derived[0].ast),
  "| Proof ID:",
  resA2.proofs[0].proofId,
  "| Exact parity with Session A:",
  formatAst(resA2.derived[0].ast) === formatAst(derivedA.ast) && resA2.proofs[0].proofId === proofA.proofId
);
