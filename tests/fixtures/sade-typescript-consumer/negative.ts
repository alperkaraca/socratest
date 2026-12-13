/**
 * Negative TypeScript Consumer Contract Verification (Phase 5E)
 * Every `@ts-expect-error` line MUST fail typechecking; if any line accidentally
 * compiles without error, `tsc --noEmit` fails (unused @ts-expect-error).
 */
import {
  createSession,
  AST,
  evaluateQuery,
  type QueryStatus
} from "@sade-local-rc/core";

const session = createSession();

// 1. Invalid modality must be rejected
session.accept(
  {
    kind: "literal",
    atom: "a",
    statement: "A",
    quote: "A",
    negated: false,
    scope: "genel",
    // @ts-expect-error invalid modality literal
    modality: "speculative"
  },
  "A"
);

// 2. Invalid proposition kind must be rejected
session.accept(
  {
    // @ts-expect-error invalid kind literal
    kind: "hypothesis",
    atom: "a",
    statement: "A",
    quote: "A",
    negated: false,
    modality: "descriptive",
    scope: "genel"
  },
  "A"
);

// 3. Rule draft without required `conditions` array must be rejected
session.accept(
  // @ts-expect-error rule draft requires conditions: string[]
  {
    kind: "rule",
    atom: "b",
    statement: "A -> B",
    quote: "A -> B",
    negated: false,
    modality: "descriptive",
    scope: "genel"
  },
  "A -> B"
);

// 4. Invalid deontic operator in AST.norm must be rejected
// @ts-expect-error invalid deontic operator
AST.norm("MUST", AST.prop("a"));

// 5. Invalid AST node passed to AST.implies must be rejected
// @ts-expect-error raw string is not a FormalAstNode
AST.implies("a", AST.prop("b"));

// 6. Invalid relation type must be rejected
// @ts-expect-error unsupported relation type
session.relate("p1", "p2", "contradicts_everything");

// 7. Invalid query status comparison must be rejected
const res = session.reason();
const q = evaluateQuery(res, AST.prop("a"));
// @ts-expect-error "proven_true" is not a valid QueryStatus
export const badStatus: QueryStatus = "proven_true";
export const goodStatus: QueryStatus = q.status;
