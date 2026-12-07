/**
 * Socratest Sprint 05.5 (v5.5.0) — Philosophical Portrait & Dialogue Continuity Contracts
 *
 * Pure, UI-independent, storage-independent data contracts supporting:
 * - Evidence-grounded Philosophical Portrait (Sprint 05.5, §7)
 * - Consent-gated Dialogue Continuity & Philosophical Journey foundation (§18, §27)
 * - Sprint 06 Philosophical Evolution forward compatibility (§28)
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
  personalizedPortraitUi: "implemented_v5_5_0",
  evidenceGroundedMaieuticSynthesisUi: "implemented_v5_5_0",
  illustratedPhilosophicalAffinitiesUi: "implemented_v5_5_0",
  expandablePhilosopherExplanationsUi: "implemented_v5_5_0",
  exploreFurtherShortcutsUi: "implemented_v5_5_0",
  socratesFinalQuestionUi: "implemented_v5_5_0",
  directNewDialogueInitiationUi: "implemented_v5_5_0",
  persistentCrossSessionMemory: "planned_sprint_06",
  portraitDataContract: "implemented_v5_5_0",
  continuitySeedContract: "implemented_v5_5_0"
});

export const CONTEXT_TRANSFER_MODES = Object.freeze([
  "question_only",
  "with_verified_context"
]);

function normalizeEvidenceIds(arr) {
  return Array.isArray(arr) ? [...new Set(arr.filter(Boolean).map(String))] : [];
}

/**
 * Creates a scientifically bounded Philosophical Portrait data contract (§7, §37).
 * - Enforces explicit epistemic category tagging on every item.
 * - Never labels philosopher similarity scores as calibrated probabilities.
 * - Flags short dialogues (< 3 turns) or insufficient evidence without manufacturing worldview claims.
 * - Always preserves user freedom to disagree (`userCanDisagree: true`).
 */
export function createPhilosophicalPortraitContract(input = {}) {
  const turnCount = Number.isFinite(input.turnCount) ? input.turnCount : 0;
  const isShortDialogue = typeof input.isShortDialogue === "boolean"
    ? input.isShortDialogue
    : turnCount < MIN_TURNS_FOR_PORTRAIT_SYNTHESIS;
  const reasoningRevision = Number.isFinite(input.reasoningRevision) ? input.reasoningRevision : 1;

  const normalizeEntry = (entry, fallbackCategory, idx = 0) => {
    const category = PORTRAIT_EPISTEMIC_CATEGORIES.includes(entry?.epistemicCategory)
      ? entry.epistemicCategory
      : fallbackCategory;
    const evidenceIds = normalizeEvidenceIds(
      entry?.evidenceIds || entry?.supportingStatementIds || []
    );
    const propositionIds = normalizeEvidenceIds(entry?.supportingPropositionIds || []);
    const claimId = entry?.claimId || entry?.statementId || `claim_${fallbackCategory}_${idx + 1}`;
    const hasEvidence = evidenceIds.length > 0 || propositionIds.length > 0;
    const finalCategory = (!hasEvidence && category === "user_confirmed_position")
      ? "insufficient_evidence"
      : category;

    return {
      claimId,
      statementId: entry?.statementId || claimId,
      textTr: String(entry?.textTr || "").trim(),
      epistemicCategory: finalCategory,
      supportingStatementIds: evidenceIds,
      supportingPropositionIds: propositionIds,
      evidenceIds,
      contextScope: entry?.contextScope || entry?.relevantContext || "genel",
      relevantContext: entry?.relevantContext || entry?.contextScope || "genel",
      sourceRevision: Number.isFinite(entry?.sourceRevision) ? entry.sourceRevision : reasoningRevision,
      explicitConfirmation: Boolean(entry?.explicitConfirmation ?? (finalCategory === "user_confirmed_position")),
      isTentative: Boolean(entry?.isTentative ?? (finalCategory !== "user_confirmed_position")),
      supportingQuote: entry?.supportingQuote ? String(entry.supportingQuote) : null,
      supportingQuestion: entry?.supportingQuestion ? String(entry.supportingQuestion) : null,
      attribution: entry?.attribution || "self",
      userCanDisagree: true
    };
  };

  const confirmedPositions = (input.confirmedPositions || []).map((e, i) => normalizeEntry(e, "user_confirmed_position", i));
  const contextualPositions = (input.contextualPositions || input.contextDependentBeliefs || []).map((e, i) => normalizeEntry(e, "context_dependent_belief", i));
  const inferredTendencies = (input.inferredTendencies || []).map((e, i) => normalizeEntry(e, "inferred_tendency", i));
  const reasoningPrinciples = (input.reasoningPrinciples || []).map((e, i) => normalizeEntry(e, "inferred_tendency", i));
  const valuePriorities = (input.valuePriorities || []).map((e, i) => normalizeEntry(e, "context_dependent_belief", i));
  const philosophicalTensions = (input.philosophicalTensions || []).map((e, i) => ({
    ...normalizeEntry(e, "unresolved_question", i),
    tensionKind: e?.tensionKind || "value_tension",
    isFormalContradiction: Boolean(e?.isFormalContradiction),
    poleA: e?.poleA || null,
    poleB: e?.poleB || null
  }));
  const unresolvedIssues = (input.unresolvedIssues || input.unresolvedQuestions || []).map((e, i) => normalizeEntry(e, "unresolved_question", i));
  const hypotheticalInterpretations = (input.hypotheticalInterpretations || []).map((e, i) => normalizeEntry(e, "hypothetical_interpretation", i));
  const maieuticDiscoveries = (input.maieuticDiscoveries || []).map((e, i) => normalizeEntry(e, "user_confirmed_position", i));
  const philosophicalStrengths = (input.philosophicalStrengths || []).map((e, i) => normalizeEntry(e, "inferred_tendency", i));

  const affinities = (input.philosopherAffinities || input.philosophicalAffinities || []).map(a => ({
    philosopherId: a.philosopherId || a.id || a.name || "unknown",
    philosopherName: a.philosopherName || a.name || "Bilinmeyen",
    era: a.era || "",
    tradition: a.tradition || "",
    portraitAsset: a.portraitAsset || null,
    epistemicCategory: "heuristic_similarity",
    affinityBandTr: a.affinityBandTr || "Kısmi kavramsal yakınlık",
    heuristicScore: typeof a.heuristicScore === "number" ? Math.max(0, Math.min(1, a.heuristicScore)) : null,
    isCalibratedProbability: false,
    calibrationDisclaimerTr: "Bu düşünsel yakınlık istatistiksel bir olasılık veya kesin bir kimlik ölçümü değil, yalnızca bu diyalogda ifade ettiğin görüşlere dayalı kavramsal bir benzeşimdir.",
    briefSimilarityTr: String(a.briefSimilarityTr || (Array.isArray(a.similaritiesTr) ? a.similaritiesTr[0] : "") || "").trim(),
    briefDifferenceTr: String(a.briefDifferenceTr || (Array.isArray(a.differencesTr) ? a.differencesTr[0] : "") || "").trim(),
    philosopherViewTr: String(a.philosopherViewTr || "").trim(),
    userConnectionTr: String(a.userConnectionTr || "").trim(),
    differencesAndUnknownsTr: String(a.differencesAndUnknownsTr || "").trim(),
    recommendedConceptTr: String(a.recommendedConceptTr || "").trim(),
    sourceNoteTr: a.sourceNoteTr ? String(a.sourceNoteTr).trim() : null,
    similaritiesTr: Array.isArray(a.similaritiesTr) ? a.similaritiesTr : [],
    differencesTr: Array.isArray(a.differencesTr) ? a.differencesTr : [],
    evidenceIds: normalizeEvidenceIds(a.evidenceIds || [])
  }));

  const insufficientEvidenceWarnings = Array.isArray(input.uncertaintyWarnings)
    ? [...input.uncertaintyWarnings]
    : [];
  if (isShortDialogue && !insufficientEvidenceWarnings.some(w => w.code === "short_dialogue_worldview_guard")) {
    insufficientEvidenceWarnings.push({
      code: "short_dialogue_worldview_guard",
      epistemicCategory: "insufficient_evidence",
      messageTr: "Kısa bir diyalog kapsamlı bir dünya görüşünü belirlemek için yeterli değildir; bu özet yalnızca bu oturumda ifade ettiğin düşünceleri yansıtır."
    });
  }
  if (confirmedPositions.length === 0 && !insufficientEvidenceWarnings.some(w => w.code === "no_confirmed_positions")) {
    insufficientEvidenceWarnings.push({
      code: "no_confirmed_positions",
      epistemicCategory: "insufficient_evidence",
      messageTr: "Bu diyalogda henüz senin açıkça onayladığın bir felsefi konum kesinleşmedi; aşağıdaki gözlemler yalnızca geçici izlenimlerdir."
    });
  }

  return {
    contractVersion: "2.0.0",
    portraitVersion: "5.5.0",
    portraitId: input.portraitId || `prt_${Date.now().toString(36)}`,
    dialogueId: input.dialogueId || null,
    reasoningRevision,
    topic: String(input.topic || "Felsefi Sorgulama").trim(),
    turnCount,
    isShortDialogue,
    evidenceQuality: input.evidenceQuality || (isShortDialogue ? "limited" : (confirmedPositions.length > 0 ? "sufficient" : "insufficient")),
    establishesCompleteWorldview: false,
    userCanDisagree: true,
    disagreementNoticeTr: "Bu felsefi portre kesin bir etiket değildir; katılmadığın noktaları düzeltebilir, kaldırabilir veya yeni bir diyalogda yeniden sorgulayabilirsin.",
    portraitTitle: String(input.portraitTitle || (isShortDialogue ? "Bu konudaki ilk düşünsel keşiflerin" : "Felsefi Sorgulama Keşfin")).trim(),
    portraitSummary: String(input.portraitSummary || "").trim(),
    maieuticNarrativeTr: String(input.maieuticNarrativeTr || "").trim(),
    synthesisAchieved: Boolean(input.synthesisAchieved),
    confirmedPositions,
    contextualPositions,
    contextDependentBeliefs: contextualPositions,
    inferredTendencies,
    reasoningPrinciples,
    valuePriorities,
    philosophicalTensions,
    unresolvedIssues,
    unresolvedQuestions: unresolvedIssues,
    hypotheticalInterpretations,
    maieuticDiscoveries,
    philosophicalStrengths,
    philosophicalAffinities: affinities,
    philosopherAffinities: affinities,
    explorationQuestions: Array.isArray(input.explorationQuestions) ? input.explorationQuestions : [],
    finalQuestion: input.finalQuestion || null,
    evidenceReferences: Array.isArray(input.evidenceReferences) ? input.evidenceReferences : [],
    axisCoverage: input.axisCoverage || null,
    consistencySummary: input.consistencySummary || null,
    uncertaintyWarnings: insufficientEvidenceWarnings,
    insufficientEvidenceWarnings,
    generationProvenance: {
      mode: input.generationProvenance?.mode || "deterministic_local",
      sadeVersion: input.generationProvenance?.sadeVersion || "5.5.0",
      usedRemoteLlm: Boolean(input.generationProvenance?.usedRemoteLlm),
      fallbackUsed: Boolean(input.generationProvenance?.fallbackUsed),
      validatedAt: input.generationProvenance?.validatedAt || new Date().toISOString()
    },
    userVerificationStatus: input.userVerificationStatus || "pending_user_review",
    userCorrections: Array.isArray(input.userCorrections) ? input.userCorrections : [],
    createdAt: input.createdAt || new Date().toISOString()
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
      errors.push(`ungrounded_confirmed_position:${pos.statementId || pos.claimId}`);
    }
  }
  for (const aff of portrait.philosopherAffinities || portrait.philosophicalAffinities || []) {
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
 * Creates a consent-gated Dialogue Continuity Seed (§18, §38) so a recommended question
 * or Socrates' Final Question can initiate a new dialogue without silently transferring
 * private data or overwriting the parent dialogue.
 */
export function createDialogueContinuitySeed(input = {}) {
  const consent = Boolean(input.userConsentForContextTransfer || input.contextTransferMode === "with_verified_context");
  const mode = consent ? "with_verified_context" : "question_only";
  const questionText = String(input.originatingQuestionText || input.originatingQuestion || "").trim();
  const concept = String(input.originatingConcept || input.relatedConcept || "").trim();
  const unresolvedIssue = String(input.relatedUnresolvedIssue || input.unresolvedIssue || "").trim();

  // Strictly omit parent confirmed propositions unless explicit user consent is granted
  // and filter out any third-party, rejected, stale, or unconfirmed propositions.
  const verifiedProps = consent && Array.isArray(input.relevantConfirmedPropositions)
    ? input.relevantConfirmedPropositions
        .filter(p =>
          p &&
          p.speaker !== "third_party" &&
          p.attribution !== "third_party" &&
          p.isUserConfirmedBelief !== false &&
          p.status !== "rejected" &&
          p.status !== "retracted" &&
          p.status !== "stale"
        )
        .map(p => ({
          id: p.id || p.propositionId || null,
          statement: String(p.statement || p.quote || "").trim(),
          scope: p.scope || p.contextScope || "genel"
        }))
        .filter(p => p.statement.length > 0)
    : [];

  return {
    contractVersion: "2.0.0",
    parentDialogueId: input.parentDialogueId || null,
    childDialogueId: input.childDialogueId || null,
    originatingQuestionId: input.originatingQuestionId || `q_${Date.now().toString(36)}`,
    originatingQuestionText: questionText,
    originatingQuestion: questionText,
    originatingConcept: concept,
    relatedConcept: concept,
    relatedUnresolvedIssue: unresolvedIssue,
    unresolvedIssue,
    contextTransferMode: mode,
    userConsentForContextTransfer: consent,
    consentEvent: consent
      ? {
          granted: true,
          grantedAt: input.consentEvent?.grantedAt || new Date().toISOString(),
          mode: "explicit_user_opt_in"
        }
      : {
          granted: false,
          grantedAt: null,
          mode: "default_question_only"
        },
    overwritesParentDialogue: false,
    relevantConfirmedPropositions: verifiedProps,
    createdAt: input.createdAt || new Date().toISOString()
  };
}
