/**
 * Socratest Sprint 05.5 — Dialogue Continuity & Local Philosophical Journey Engine (§17, §18, §27, §28)
 *
 * Responsibilities:
 * - Prepares consent-gated continuity seeds (`question_only` by default; `with_verified_context` only with explicit consent).
 * - Preserves parent dialogue archive entries (never overwrites or duplicates).
 * - Generates new child dialogue IDs and tracks local parent->child lineage ("Bu diyalogdan doğan keşifler").
 * - Prepares Sprint 06 Philosophical Evolution metadata without judging opinion changes as progress or regression.
 */
import { createDialogueContinuitySeed } from "../contracts/philosophical-portrait-contract.js";

/**
 * Initiates a continuity payload for launching a new dialogue from an exploration question
 * or Socrates' Final Question.
 */
export function prepareDialogueContinuation(options = {}) {
  const childDialogueId = options.childDialogueId || `dlg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const explicitConsent = Boolean(options.userConsentForContextTransfer);

  // Filter strictly to active, user-confirmed positions when explicit consent is granted (§18)
  const verifiedPositions = explicitConsent && Array.isArray(options.parentConfirmedPositions)
    ? options.parentConfirmedPositions
        .filter(p =>
          p &&
          p.epistemicCategory === "user_confirmed_position" &&
          p.attribution !== "third_party" &&
          p.explicitConfirmation !== false
        )
        .map(p => ({
          id: p.claimId || p.statementId || null,
          statement: p.textTr || p.statement || "",
          scope: p.relevantContext || p.contextScope || "genel"
        }))
    : [];

  const seed = createDialogueContinuitySeed({
    parentDialogueId: options.parentDialogueId || null,
    childDialogueId,
    originatingQuestionId: options.originatingQuestionId || null,
    originatingQuestionText: options.originatingQuestionText || "",
    originatingConcept: options.originatingConcept || "",
    relatedUnresolvedIssue: options.relatedUnresolvedIssue || "",
    contextTransferMode: explicitConsent ? "with_verified_context" : "question_only",
    userConsentForContextTransfer: explicitConsent,
    relevantConfirmedPropositions: verifiedPositions
  });

  return {
    childDialogueId,
    seed,
    startingQuestion: seed.originatingQuestionText,
    transferredContextCount: seed.relevantConfirmedPropositions.length,
    preservesParentArchive: true
  };
}

/**
 * Builds local parent-child Philosophical Journey links ("Bu diyalogdan doğan keşifler", §27)
 * from local archive entries without requiring D1 or cross-device storage.
 */
export function buildLocalJourneyLineage(archiveEntries = [], currentDialogueId = null) {
  const entries = Array.isArray(archiveEntries) ? archiveEntries : [];
  const byId = new Map();
  for (const e of entries) {
    const id = String(e.dialogueId || e.id || "");
    if (id) byId.set(id, e);
  }

  const childrenOfCurrent = currentDialogueId
    ? entries
        .filter(e => String(e.parentDialogueId || "") === String(currentDialogueId))
        .map(e => ({
          dialogueId: String(e.dialogueId || e.id),
          topic: e.domain || e.topic || "Felsefi Keşif",
          originatingQuestion: e.originatingQuestionText || null,
          date: e.date || null
        }))
    : [];

  // Build chain from root ancestor down to current
  const ancestors = [];
  let cursor = currentDialogueId ? byId.get(String(currentDialogueId)) : null;
  const visited = new Set();
  while (cursor && cursor.parentDialogueId && !visited.has(String(cursor.parentDialogueId))) {
    visited.add(String(cursor.parentDialogueId));
    const parent = byId.get(String(cursor.parentDialogueId));
    if (!parent) break;
    ancestors.unshift({
      dialogueId: String(parent.dialogueId || parent.id),
      topic: parent.domain || parent.topic || "Felsefi Keşif"
    });
    cursor = parent;
  }

  return {
    parentDialogueId: currentDialogueId ? (byId.get(String(currentDialogueId))?.parentDialogueId || null) : null,
    ancestors,
    children: childrenOfCurrent,
    hasJourneyConnections: ancestors.length > 0 || childrenOfCurrent.length > 0
  };
}

/**
 * Builds Sprint 06-compatible evolution metadata snapshot (§28) without scoring or judging changes.
 */
export function buildEvolutionReadinessRecord(portrait, continuitySeed = null) {
  return {
    evolutionSchemaVersion: "1.0.0",
    portraitVersion: portrait?.portraitVersion || "5.5.0",
    dialogueId: portrait?.dialogueId || null,
    timestamp: portrait?.createdAt || new Date().toISOString(),
    topic: portrait?.topic || "Felsefi Sorgulama",
    confirmedPositions: (portrait?.confirmedPositions || []).map(p => ({
      claimId: p.claimId,
      textTr: p.textTr,
      context: p.relevantContext,
      sourceRevision: p.sourceRevision
    })),
    userCorrections: portrait?.userCorrections || [],
    unresolvedIssues: (portrait?.unresolvedIssues || []).map(u => u.textTr),
    originatingLink: continuitySeed
      ? {
          parentDialogueId: continuitySeed.parentDialogueId,
          originatingQuestionId: continuitySeed.originatingQuestionId,
          contextTransferMode: continuitySeed.contextTransferMode
        }
      : null,
    normativeJudgmentDisclaimerTr: "Diyaloglar arasındaki görüş değişimleri bir ilerleme ya da gerileme puanı değil, yeni bir bağlam veya felsefi keşif olarak kaydedilir."
  };
}
