/**
 * Socratest Sprint 04 — Stateful Dialogue Strategy State (Session-Scoped)
 *
 * Tracks active topic, focus, confirmed/unresolved assumptions, previous strategies,
 * previously asked questions, resolved findings, rejected interpretations,
 * topic changes, and session preferences.
 * Fully compatible with Snapshot / Restore / Undo / Revision invalidation.
 * No remote persistent user memory is created.
 */
import { normalizeWhitespace } from "../core/model.js";
import { STRATEGY_SCHEMA_VERSION } from "./model.js";

export function createDialogueStrategyState() {
  let revision = 0;
  let activeTopic = "";
  let currentArgumentFocus = null;
  const confirmedAssumptions = new Set();
  const unresolvedAssumptions = new Set();
  const previousStrategies = [];
  const previouslyAskedQuestions = [];
  const resolvedFindings = new Set();
  const rejectedInterpretations = new Set();
  const userRequestedTopicChanges = [];
  let sessionPreferences = {
    preferConciseQuestions: false,
    userWantsToEndDialogue: false
  };

  return {
    getRevision() {
      return revision;
    },
    setActiveTopic(topic, isUserRequestedChange = false) {
      const next = normalizeWhitespace(topic || "");
      if (isUserRequestedChange && activeTopic && next && next !== activeTopic) {
        userRequestedTopicChanges.push({ from: activeTopic, to: next, revision: revision + 1 });
      }
      activeTopic = next;
      revision += 1;
    },
    setCurrentArgumentFocus(argId) {
      currentArgumentFocus = argId || null;
      revision += 1;
    },
    confirmAssumption(id) {
      if (!id) return;
      unresolvedAssumptions.delete(id);
      rejectedInterpretations.delete(id);
      confirmedAssumptions.add(id);
      revision += 1;
    },
    rejectInterpretation(id) {
      if (!id) return;
      confirmedAssumptions.delete(id);
      unresolvedAssumptions.delete(id);
      rejectedInterpretations.add(id);
      revision += 1;
    },
    addUnresolvedAssumption(id) {
      if (!id || confirmedAssumptions.has(id) || rejectedInterpretations.has(id)) return;
      unresolvedAssumptions.add(id);
      revision += 1;
    },
    markFindingResolved(findingId) {
      if (!findingId) return;
      resolvedFindings.add(findingId);
      revision += 1;
    },
    recordAskedQuestion(questionCandidate) {
      if (!questionCandidate) return;
      previousStrategies.push(questionCandidate.strategyType);
      previouslyAskedQuestions.push({
        questionId: questionCandidate.questionId,
        strategyType: questionCandidate.strategyType,
        templateId: questionCandidate.templateId,
        targetArgumentId: questionCandidate.targetArgumentId,
        targetFindingIds: [...(questionCandidate.targetFindingIds || [])],
        questionText: questionCandidate.questionText,
        revision: revision + 1
      });
      revision += 1;
    },
    setPreference(key, value) {
      sessionPreferences = { ...sessionPreferences, [key]: value };
      revision += 1;
    },
    invalidateOnRevision() {
      // Clears stale resolved markers when underlying propositions/fuzzy state change
      resolvedFindings.clear();
      revision += 1;
    },
    getState() {
      return structuredClone({
        schemaVersion: STRATEGY_SCHEMA_VERSION,
        revision,
        activeTopic,
        currentArgumentFocus,
        confirmedAssumptions: [...confirmedAssumptions],
        unresolvedAssumptions: [...unresolvedAssumptions],
        previousStrategies: [...previousStrategies],
        previouslyAskedQuestions: [...previouslyAskedQuestions],
        resolvedFindings: [...resolvedFindings],
        rejectedInterpretations: [...rejectedInterpretations],
        userRequestedTopicChanges: [...userRequestedTopicChanges],
        sessionPreferences
      });
    },
    snapshot() {
      return this.getState();
    },
    restore(snap) {
      if (snap === null || snap === undefined) {
        confirmedAssumptions.clear();
        unresolvedAssumptions.clear();
        previousStrategies.length = 0;
        previouslyAskedQuestions.length = 0;
        resolvedFindings.clear();
        rejectedInterpretations.clear();
        userRequestedTopicChanges.length = 0;
        revision = 0;
        activeTopic = "";
        currentArgumentFocus = null;
        sessionPreferences = { preferConciseQuestions: false, userWantsToEndDialogue: false };
        return;
      }
      const makeErr = (code, msg) => { const e = new Error(msg); e.code = code; return e; };
      if (typeof snap !== "object" || Array.isArray(snap)) {
        throw makeErr("snapshot_restore_failed", "Geçersiz strategy snapshot nesnesi.");
      }
      if (snap.schemaVersion !== undefined && snap.schemaVersion !== null && snap.schemaVersion !== STRATEGY_SCHEMA_VERSION) {
        throw makeErr("schema_mismatch", `Desteklenmeyen strategy snapshot sürümü: ${String(snap.schemaVersion)}.`);
      }
      const arrayKeys = [
        "confirmedAssumptions", "unresolvedAssumptions", "previousStrategies",
        "previouslyAskedQuestions", "resolvedFindings", "rejectedInterpretations",
        "userRequestedTopicChanges"
      ];
      for (const k of arrayKeys) {
        if (snap[k] !== undefined && !Array.isArray(snap[k])) {
          throw makeErr("snapshot_restore_failed", `Strategy snapshot ${k} alanı dizi olmalıdır.`);
        }
      }
      let nextAsked, nextTopicChanges;
      try {
        nextAsked = (snap.previouslyAskedQuestions || []).map(x => structuredClone(x));
        nextTopicChanges = (snap.userRequestedTopicChanges || []).map(x => structuredClone(x));
      } catch {
        throw makeErr("snapshot_restore_failed", "Klonlanamayan strategy snapshot alanı.");
      }
      // Atomic commit
      confirmedAssumptions.clear();
      unresolvedAssumptions.clear();
      previousStrategies.length = 0;
      previouslyAskedQuestions.length = 0;
      resolvedFindings.clear();
      rejectedInterpretations.clear();
      userRequestedTopicChanges.length = 0;
      revision = Number.isInteger(snap.revision) ? snap.revision : 0;
      activeTopic = snap.activeTopic || "";
      currentArgumentFocus = snap.currentArgumentFocus || null;
      for (const x of snap.confirmedAssumptions || []) confirmedAssumptions.add(x);
      for (const x of snap.unresolvedAssumptions || []) unresolvedAssumptions.add(x);
      for (const x of snap.previousStrategies || []) previousStrategies.push(x);
      for (const x of nextAsked) previouslyAskedQuestions.push(x);
      for (const x of snap.resolvedFindings || []) resolvedFindings.add(x);
      for (const x of snap.rejectedInterpretations || []) rejectedInterpretations.add(x);
      for (const x of nextTopicChanges) userRequestedTopicChanges.push(x);
      sessionPreferences = {
        preferConciseQuestions: Boolean(snap.sessionPreferences?.preferConciseQuestions),
        userWantsToEndDialogue: Boolean(snap.sessionPreferences?.userWantsToEndDialogue)
      };
    },
    clear() {
      this.restore(null);
    }
  };
}
