/**
 * Independent Local Turkish Semantic Draft Boundary (Phase 5C).
 *
 * Shared single implementation owner for both `src/sade/index.js` and
 * `src/adapters/browser-engine.js`. Produces candidate proposition drafts ONLY —
 * generating a draft NEVER constitutes user confirmation or formal belief.
 *
 * Flow invariant:
 *   Draft generation -> validation -> explicit session.accept() -> formal inference.
 */

import {
  LocalSemanticProvider,
  splitIntoSemanticClauses,
  buildLocalSemanticDraft
} from "./local-semantic-provider.js";

const defaultLocalProvider = LocalSemanticProvider;

export function splitIntoClaims(rawText) {
  return splitIntoSemanticClauses(rawText);
}

/**
 * Conservative Turkish single-proposition draft extraction.
 * Candidate proposal only — never accepted until explicit user review & session.accept().
 */
export function buildPropositionDraft(rawText) {
  return buildLocalSemanticDraft(rawText, rawText);
}

/**
 * Splits a multi-clause Turkish input into candidate claim drafts.
 * Candidate proposals only — never accepted until explicit user review & session.accept().
 */
export function buildClaimDrafts(rawText) {
  const result = defaultLocalProvider.extract(rawText);
  return result.drafts.map((draft, idx) => ({
    ...draft,
    draftIndex: idx
  }));
}
