/**
 * Socratest Sprint 03.1 — Semantic-to-AST Bridge
 *
 * Safe, deterministic bridge from Sprint 02 Canonical Semantic Drafts (local or Gemini)
 * to Sprint 03 Formal AST candidates.
 *
 * Architectural guarantees:
 * - Never executes formal reasoning prior to explicit user confirmation.
 * - Never trusts an LLM-proposed AST merely because it is structurally valid; validates
 *   grounding, predicate arity, variable binding, quantifier scope, and context identity.
 * - Preserves Sprint 02 unformalized safety boundaries for ambiguous, attributed,
 *   hypothetical, epistemic-uncertain, or unsupported expressions.
 * - Produces a plain-Turkish human-readable explanation (`explanationTr`) for every candidate
 *   so the user can verify the formal interpretation before confirming.
 */
import { normalizeWhitespace, term } from "../core/model.js";
import { AST, FORMAL_AST_VERSION, validateAst, formatAst, astFromPropositionRecord } from "../reasoning/ast.js";
import { routeFormulaModule } from "../reasoning/router.js";
function foldTrAscii(str) {
  return String(str || "")
    .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i")
    .replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u");
}
function hasTurkishAsciiCollisionRisk(turkishAtomA, turkishAtomB) {
  const a = term(String(turkishAtomA || ""));
  const b = term(String(turkishAtomB || ""));
  if (!a || !b || a === b) return false;
  return foldTrAscii(a) === foldTrAscii(b);
}

const COPULA_SUFFIX_RE = /(?:lardır|lerdir|tırlar|tirler|turlar|türler|dırlar|dirler|durlar|dürler|dır|dir|dur|dür|tır|tir|tur|tür)$/i;
const PLURAL_SUFFIX_RE = /(?:lar|ler)$/i;
const DEFEASIBLE_MARKER_RE = /(?:^|\s)(genellikle|normalde|çoğunlukla|kural olarak|varsayılan olarak|olağan koşullarda)(?=$|[\s.,!?;:])/i;
const UNIVERSAL_CATEGORICAL_RE = /^(?:bütün|tüm|her)\s+([a-zçğıöşü]{2,32})\s+(.+?)[.!?]?$/i;
const GROUND_IS_A_RE = /^([A-ZÇĞİÖŞÜa-zçğıöşü]{2,32})\s+(?:bir\s+)?([a-zçğıöşü]{2,36}?)(?:dır|dir|dur|dür|tır|tir|tur|tür)[.!?]?$/i;
const GROUND_NEG_IS_A_RE = /^([A-ZÇĞİÖŞÜa-zçğıöşü]{2,32})\s+(?:bir\s+)?([a-zçğıöşü]{2,36}?)\s+değil(?:dir)?[.!?]?$/i;
const DEFEASIBLE_CLASS_RE = /^([a-zçğıöşü]{2,32})\s+(?:genellikle|normalde|çoğunlukla|kural olarak|varsayılan olarak)\s+(.+?)[.!?]?$/i;

const KNOWN_ENTITY_ALIASES = Object.freeze({
  sokrates: "socrates",
  socrates: "socrates",
  eflatun: "platon",
  platon: "platon",
  aristo: "aristoteles",
  aristoteles: "aristoteles"
});

const NON_FORMALIZABLE_CATEGORIES = new Set([
  "attributed_belief",
  "quotation",
  "question",
  "wish",
  "hypothesis",
  "possibility",
  "epistemic_uncertainty"
]);

function cleanIdentTr(raw, options = {}) {
  let w = term(String(raw || "")).replace(/[^a-zçğıöşü0-9\s_-]/g, " ").trim();
  if (!w) return "";
  w = w.split(/\s+/).slice(0, 3).join("_");
  if (options.stripCopula && w.length > 4) {
    const stripped = w.replace(COPULA_SUFFIX_RE, "");
    if (stripped.length >= 2) w = stripped;
  }
  if (options.stripPlural && w.length > 5) {
    const singular = w.replace(PLURAL_SUFFIX_RE, "");
    if (singular.length >= 3) w = singular;
  }
  // Sprint 03.5 Pre-flight 3.1: preserve Turkish Unicode NFC identity (never collapse ölümlü -> olumlu, sık -> şık, ılık -> ilik)
  return w.replace(/[^a-zçğıöşü0-9_]/gu, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
}

function canonicalEntityName(raw) {
  const base = cleanIdentTr(raw, { stripCopula: false, stripPlural: false });
  if (!base) return "";
  return KNOWN_ENTITY_ALIASES[base] || base;
}

function isRealNegativeWord(text) {
  return /(?:değil|değildir|yoktur|olmaz|[a-zçğıöşü]{2,}(?:maz|mez|madı|medi|mıyor|miyor|muyor|müyor))(?=$|[\s.,!?;:])/i.test(text);
}

/**
 * Generates a plain, accessible Turkish explanation of a Formal AST for user verification.
 */
export function explainAstTr(ast) {
  if (!ast || typeof ast !== "object") return "";
  switch (ast.type) {
    case "Proposition":
      return `"${ast.atom}" ifadesinin doğru olduğu kabul edilir.`;
    case "Negation":
      if (ast.operand?.type === "Normative" && ast.operand.operator === "O") {
        return `"${formatAst(ast.operand.operand)}" eylemi için zorunluluk olmadığı (yapmama serbestisi) belirtilir.`;
      }
      if (ast.operand?.type === "Predicate") {
        const args = (ast.operand.args || []).map(a => a.name).join(", ");
        return `"${args}" için "${ast.operand.name}" özelliğinin geçerli OLMADIĞI belirtilir.`;
      }
      return `"${formatAst(ast.operand)}" ifadesinin geçerli OLMADIĞI belirtilir.`;
    case "Predicate": {
      const args = (ast.args || []).map(a => a.name).join(", ");
      return `"${args}" için "${ast.name}" özelliği geçerlidir.`;
    }
    case "Implication":
      return `Eğer "${formatAst(ast.antecedent)}" geçerliyse, "${formatAst(ast.consequent)}" sonucuna ulaşılır.`;
    case "Universal":
      if (ast.body?.type === "Implication") {
        return `Her ${ast.variable} için: eğer ${formatAst(ast.body.antecedent)} ise, ${formatAst(ast.body.consequent)} geçerlidir.`;
      }
      return `Her ${ast.variable} için ${formatAst(ast.body)} geçerlidir.`;
    case "Existential":
      return `En az bir ${ast.variable} için ${formatAst(ast.body)} geçerlidir.`;
    case "Normative": {
      const opLabel = ast.operator === "O"
        ? "zorunludur (yükümlülük)"
        : (ast.operator === "F" ? "yasaktır" : "izinlidir");
      if (ast.condition) {
        return `"${formatAst(ast.condition)}" koşulunda "${formatAst(ast.operand)}" ${opLabel}.`;
      }
      return `"${formatAst(ast.operand)}" ${opLabel}.`;
    }
    case "DefeasibleRule": {
      const exc = Array.isArray(ast.exceptions) && ast.exceptions.length
        ? ` (istisna: ${ast.exceptions.map(formatAst).join(", ")})`
        : "";
      return `Olağan koşullarda ${formatAst(ast.antecedent)} ise genellikle ${formatAst(ast.consequent)}${exc}.`;
    }
    default:
      return formatAst(ast);
  }
}

/**
 * Deterministically derives a Formal AST candidate from a validated semantic draft + source text.
 * Returns null if the draft is ambiguous, non-assertive, attributed, or unsupported.
 */
export function buildFormalAstCandidate(draft, sourceText = "") {
  if (!draft || typeof draft !== "object") return null;

  // Hard abstention boundaries: never formalize other speakers, attributions, questions, wishes, hypotheses, uncertainty
  if (draft.speaker === "other" || draft.speaker === "unspecified") return null;
  if (NON_FORMALIZABLE_CATEGORIES.has(draft.semanticCategory)) return null;
  if (draft.epistemicStatus && draft.epistemicStatus !== "certain" && draft.epistemicStatus !== "asserted") return null;
  if (draft.quantifier === "ambiguous" || draft.negationScope === "ambiguous") return null;

  const quote = normalizeWhitespace(draft.quote || draft.statement || sourceText || "");
  if (!quote) return null;
  const lower = term(quote);

  let ast = null;
  let bridgeStrategy = "";

  // 0. If draft already carries an explicit AST (e.g., from LLM candidate or direct editor), validate it strictly
  if (draft.ast && typeof draft.ast === "object") {
    const vExplicit = validateAst(draft.ast, {
      context: { scope: draft.scope || "genel", modality: draft.modality || "descriptive" }
    });
    if (vExplicit.valid) {
      return {
        version: FORMAL_AST_VERSION,
        ast: draft.ast,
        module: routeFormulaModule(draft.ast),
        formula: formatAst(draft.ast),
        explanationTr: explainAstTr(draft.ast),
        strategy: "validated_explicit_ast",
        grounded: true,
        validated: true,
        requiresConfirmation: true
      };
    }
    return null;
  }

  // 1. Universal Categorical Rule: "Bütün/Tüm/Her <S> <P>'dir." -> ∀x (S(x) → P(x))
  // Explicitly block negated universal statements ("Her insan özgür değildir.") due to quantifier-negation scope ambiguity.
  if (draft.quantifier === "universal" || /^(?:bütün|tüm|her)\s+/i.test(lower)) {
    if (isRealNegativeWord(lower) || draft.negated || draft.polarity === "negative") {
      return null; // Quantifier + negation ambiguity: abstain!
    }
    const m = quote.match(UNIVERSAL_CATEGORICAL_RE);
    if (m) {
      const rawSubj = m[1];
      const rawPred = m[2].replace(/\s+bir\s+/i, " ").trim();
      // Reject nested quantifiers like "Herkes birini sever" or "Her insan birini..."
      if (/(?:birini|bir şey|bazı|kimi|herkes)/i.test(rawPred)) return null;
      const subjPred = cleanIdentTr(rawSubj, { stripCopula: false, stripPlural: true });
      const concPred = cleanIdentTr(rawPred, { stripCopula: true, stripPlural: false });
      if (subjPred && concPred && subjPred !== concPred && !hasTurkishAsciiCollisionRisk(rawSubj, rawPred)) {
        ast = AST.forall(
          "x",
          AST.implies(
            AST.pred(subjPred, [AST.variable("x")]),
            AST.pred(concPred, [AST.variable("x")])
          )
        );
        bridgeStrategy = "universal_categorical_rule";
      }
    }
  }

  // 2. Defeasible Categorical Rule: "<S>(ler) genellikle/normalde <P>." -> S(x) ⇒ P(x)
  if (!ast && DEFEASIBLE_MARKER_RE.test(lower)) {
    const m = quote.match(DEFEASIBLE_CLASS_RE);
    if (m) {
      const rawSubj = m[1];
      const rawPred = m[2].trim();
      const subjPred = cleanIdentTr(rawSubj, { stripCopula: false, stripPlural: true });
      const isNeg = isRealNegativeWord(rawPred);
      const predClean = rawPred.replace(/\s+değil(?:dir)?$/i, "").trim();
      const concPred = cleanIdentTr(predClean, { stripCopula: true, stripPlural: false });
      if (subjPred && concPred && subjPred !== concPred) {
        const concNode = isNeg
          ? AST.not(AST.pred(concPred, [AST.variable("x")]))
          : AST.pred(concPred, [AST.variable("x")]);
        ast = AST.defeasible(AST.pred(subjPred, [AST.variable("x")]), concNode);
        bridgeStrategy = "defeasible_categorical_rule";
      }
    }
  }

  // 3. Controlled Deontic Normative Expressions: O(P), F(P), Perm(P), ¬O(P)
  if (!ast && draft.modality === "normative") {
    const baseAtom = cleanIdentTr(draft.atom || draft.predicate || draft.statement, { stripCopula: true });
    if (baseAtom) {
      if (draft.semanticCategory === "normative_prohibition") {
        ast = AST.norm("F", AST.prop(baseAtom));
        bridgeStrategy = "deontic_prohibition";
      } else if (draft.semanticCategory === "normative_permission") {
        ast = draft.negationScope === "obligation"
          ? AST.not(AST.norm("O", AST.prop(baseAtom)))
          : AST.norm("Perm", AST.prop(baseAtom));
        bridgeStrategy = draft.negationScope === "obligation" ? "deontic_not_obligated" : "deontic_permission";
      } else if (draft.semanticCategory === "normative_obligation") {
        const target = draft.negated ? AST.not(AST.prop(baseAtom)) : AST.prop(baseAtom);
        ast = AST.norm("O", target);
        bridgeStrategy = "deontic_obligation";
      }
    }
  }

  // 4. Ground Predicate Classification: "<Entity> bir <Class>'dır." / "<Entity> <Class> değildir."
  if (!ast && (!draft.quantifier || draft.quantifier === "no_quantifier" || draft.quantifier === "unspecified")) {
    const mNeg = quote.match(GROUND_NEG_IS_A_RE);
    const mPos = !mNeg ? quote.match(GROUND_IS_A_RE) : null;
    if (mNeg) {
      const entity = canonicalEntityName(mNeg[1]);
      const pred = cleanIdentTr(mNeg[2], { stripCopula: true, stripPlural: false });
      // Require explicit named entity or concrete singular subject (not generic abstract copula like "Adalet evrensel değildir")
      const isNamedOrIndefinite = /\bbir\b/i.test(quote) || Boolean(KNOWN_ENTITY_ALIASES[cleanIdentTr(mNeg[1])]);
      if (isNamedOrIndefinite && entity && pred && entity !== pred) {
        ast = AST.not(AST.pred(pred, [AST.constant(entity)]));
        bridgeStrategy = "ground_predicate_negative";
      }
    } else if (mPos) {
      const entity = canonicalEntityName(mPos[1]);
      const pred = cleanIdentTr(mPos[2], { stripCopula: true, stripPlural: false });
      const isNamedOrIndefinite = /\bbir\b/i.test(quote) || Boolean(KNOWN_ENTITY_ALIASES[cleanIdentTr(mPos[1])]);
      if (isNamedOrIndefinite && entity && pred && entity !== pred) {
        ast = AST.pred(pred, [AST.constant(entity)]);
        bridgeStrategy = "ground_predicate_positive";
      }
    }
  }

  // 5. Fallback to standard Sprint 01/02 propositional literal/rule AST bridge
  if (!ast && draft.kind !== "unformalized" && draft.atom) {
    ast = astFromPropositionRecord(draft);
    bridgeStrategy = draft.kind === "rule" ? "propositional_rule" : "propositional_literal";
  }

  if (!ast) return null;

  const validation = validateAst(ast, {
    context: {
      scope: draft.scope || "genel",
      modality: draft.modality || "descriptive"
    }
  });
  if (!validation.valid) {
    return null;
  }

  const routedMod = routeFormulaModule(ast);
  return {
    version: FORMAL_AST_VERSION,
    ast,
    module: routedMod,
    logicType: routedMod,
    formula: formatAst(ast),
    explanationTr: explainAstTr(ast),
    strategy: bridgeStrategy,
    grounded: true,
    validated: true,
    requiresConfirmation: true
  };
}
