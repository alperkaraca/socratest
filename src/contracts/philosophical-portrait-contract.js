/**
 * Socratest Sprint 05 Addendum (§36–§39) — Philosophical Portrait & Dialogue Continuity Contracts
 *
 * Pure, UI-independent, storage-independent data contracts preparing Sprint 05.5
 * without prematurely redesigning the result screen or introducing Sprint 06 cross-session memory.
 */

export const PORTRAIT_EPISTEMIC_CATEGORIES = Object.freeze([
  "user_confirmed_position",
  "context_dependent_belief",
  "inferred_tendency",
  "unresolved_question",
  "hypothetical_interpretation",
  "heuristic_similarity",
  "insufficient_evidence"
]);

export const MIN_TURNS_FOR_PORTRAIT_SYNTHESIS = 3;

export const SPRINT_05_5_READINESS_STATUS = Object.freeze({
  personalizedPortraitUi: "planned_sprint_05_5",
  evidenceGroundedMaieuticSynthesisUi: "planned_sprint_05_5",
  illustratedPhilosophicalAffinitiesUi: "planned_sprint_05_5",
  expandablePhilosopherExplanationsUi: "planned_sprint_05_5",
  exploreFurtherShortcutsUi: "planned_sprint_05_5",
  socratesFinalQuestionUi: "planned_sprint_05_5",
  directNewDialogueInitiationUi: "planned_sprint_05_5",
  persistentCrossSessionMemory: "planned_sprint_06",
  portraitDataContract: "ready_in_v5_0_0",
  continuitySeedContract: "ready_in_v5_0_0"
});

/**
 * Creates a scientifically bounded Philosophical Portrait data contract (§37).
 * - Enforces explicit epistemic category tagging on every item.
 * - Never labels philosopher similarity scores as calibrated probabilities.
 * - Flags short dialogues (< 3 turns) as insufficient_evidence for full worldview claims.
 * - Always preserves user freedom to disagree (`userCanDisagree: true`).
 */
export function createPhilosophicalPortraitContract(input = {}) {
  const turnCount = Number.isFinite(input.turnCount) ? input.turnCount : 0;
  const isShortDialogue = turnCount < MIN_TURNS_FOR_PORTRAIT_SYNTHESIS;

  const normalizeEntry = (entry, fallbackCategory) => {
    const category = PORTRAIT_EPISTEMIC_CATEGORIES.includes(entry?.epistemicCategory)
      ? entry.epistemicCategory
      : fallbackCategory;
    const evidenceIds = Array.isArray(entry?.evidenceIds) ? entry.evidenceIds.filter(Boolean) : [];
    return {
      statementId: entry?.statementId || `stmt_${Math.random().toString(36).slice(2, 8)}`,
      textTr: String(entry?.textTr || "").trim(),
      epistemicCategory: evidenceIds.length === 0 && category === "user_confirmed_position"
        ? "insufficient_evidence"
        : category,
      contextScope: entry?.contextScope || "genel",
      evidenceIds,
      userCanDisagree: true
    };
  };

  const confirmedPositions = (input.confirmedPositions || []).map(e => normalizeEntry(e, "user_confirmed_position"));
  const contextDependentBeliefs = (input.contextDependentBeliefs || []).map(e => normalizeEntry(e, "context_dependent_belief"));
  const inferredTendencies = (input.inferredTendencies || []).map(e => normalizeEntry(e, "inferred_tendency"));
  const unresolvedQuestions = (input.unresolvedQuestions || []).map(e => normalizeEntry(e, "unresolved_question"));
  const hypotheticalInterpretations = (input.hypotheticalInterpretations || []).map(e => normalizeEntry(e, "hypothetical_interpretation"));

  const affinities = (input.philosopherAffinities || []).map(a => ({
    philosopherId: a.philosopherId || a.name || "unknown",
    philosopherName: a.philosopherName || a.name || "Bilinmeyen",
    epistemicCategory: "heuristic_similarity",
    heuristicScore: typeof a.heuristicScore === "number" ? Math.max(0, Math.min(1, a.heuristicScore)) : null,
    isCalibratedProbability: false,
    calibrationDisclaimerTr: "Bu benzerlik oranı istatistiksel bir olasılık değil, yalnızca bu diyalogdaki ifadelere dayalı sezgisel bir yakınlık göstergesidir.",
    similaritiesTr: Array.isArray(a.similaritiesTr) ? a.similaritiesTr : [],
    differencesTr: Array.isArray(a.differencesTr) ? a.differencesTr : [],
    evidenceIds: Array.isArray(a.evidenceIds) ? a.evidenceIds.filter(Boolean) : []
  }));

  const insufficientEvidenceWarnings = [];
  if (isShortDialogue) {
    insufficientEvidenceWarnings.push({
      code: "short_dialogue_worldview_guard",
      epistemicCategory: "insufficient_evidence",
      messageTr: "Kısa bir diyalog kapsamlı bir dünya görüşünü belirlemek için yeterli değildir; bu özet yalnızca bu oturumda ifade edilen düşünceleri yansıtır."
    });
  }
  if (confirmedPositions.length === 0) {
    insufficientEvidenceWarnings.push({
      code: "no_confirmed_positions",
      epistemicCategory: "insufficient_evidence",
      messageTr: "Henüz kullanıcı tarafından doğrulanmış açık bir felsefi konum kaydedilmedi."
    });
  }

  return {
    contractVersion: "1.0.0",
    dialogueId: input.dialogueId || null,
    turnCount,
    isShortDialogue,
    establishesCompleteWorldview: false,
    userCanDisagree: true,
    disagreementNoticeTr: "Bu felsefi portre kesin bir etiket değildir; katılmadığınız noktaları düzeltebilir veya yeni bir diyalogda yeniden sorgulayabilirsiniz.",
    confirmedPositions,
    contextDependentBeliefs,
    inferredTendencies,
    unresolvedQuestions,
    hypotheticalInterpretations,
    philosopherAffinities: affinities,
    insufficientEvidenceWarnings
  };
}

/**
 * Validates that every personalized statement in a portrait contract has valid epistemic tagging
 * and evidence grounding (or is explicitly marked insufficient_evidence).
 */
export function validatePortraitEvidenceGrounding(portrait) {
  const errors = [];
  if (!portrait || typeof portrait !== "object") {
    return { valid: false, errors: ["portrait_missing"] };
  }
  if (portrait.establishesCompleteWorldview !== false) {
    errors.push("must_not_claim_complete_worldview");
  }
  if (portrait.userCanDisagree !== true) {
    errors.push("user_disagreement_freedom_required");
  }
  for (const pos of portrait.confirmedPositions || []) {
    if (pos.epistemicCategory === "user_confirmed_position" && (!pos.evidenceIds || pos.evidenceIds.length === 0)) {
      errors.push(`ungrounded_confirmed_position:${pos.statementId}`);
    }
  }
  for (const aff of portrait.philosopherAffinities || []) {
    if (aff.isCalibratedProbability !== false) {
      errors.push(`affinity_marked_as_calibrated_probability:${aff.philosopherId}`);
    }
    if (aff.epistemicCategory !== "heuristic_similarity") {
      errors.push(`affinity_invalid_category:${aff.philosopherId}`);
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Creates a consent-gated Dialogue Continuity Seed (§38) so a recommended question
 * can initiate a new dialogue without silently transferring private data or overwriting the parent.
 */
export function createDialogueContinuitySeed(input = {}) {
  const consent = Boolean(input.userConsentForContextTransfer);
  return {
    contractVersion: "1.0.0",
    parentDialogueId: input.parentDialogueId || null,
    originatingQuestion: String(input.originatingQuestion || "").trim(),
    relatedConcept: String(input.relatedConcept || "").trim(),
    unresolvedIssue: String(input.unresolvedIssue || "").trim(),
    userConsentForContextTransfer: consent,
    overwritesParentDialogue: false,
    // Strictly omit parent confirmed propositions unless explicit user consent is granted
    relevantConfirmedPropositions: consent && Array.isArray(input.relevantConfirmedPropositions)
      ? input.relevantConfirmedPropositions.map(p => ({ id: p.id, statement: p.statement, scope: p.scope || "genel" }))
      : []
  };
}
