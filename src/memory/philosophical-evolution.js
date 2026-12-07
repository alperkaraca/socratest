/**
 * Socratest Sprint 06 — Philosophical Evolution & Longitudinal Portrait (§24, §25)
 *
 * Strictly non-judgmental & non-scoring:
 * - Never labels opinion changes as intellectual progress or deterioration.
 * - Never assigns a philosophical development, intelligence, or moral maturity score.
 * - Enforces minimum evidence coverage for Longitudinal Portrait (at least 2 distinct dialogues).
 */

export const MIN_DIALOGUES_FOR_LONGITUDINAL_PORTRAIT = 2;

export function buildPhilosophicalEvolution({ dialogues = [], memories = [], revisions = [] } = {}) {
  const activeMemories = (memories || []).filter(m => m && m.status !== "deleted");
  const sortedMemories = [...activeMemories].sort((a, b) => Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0));
  const memById = new Map(sortedMemories.map(m => [m.memoryId, m]));

  const firstExpressed = [];
  const reaffirmed = [];
  const clarified = [];
  const qualified = [];
  const revised = [];
  const unresolved = [];

  const seenConceptFirst = new Set();
  for (const m of sortedMemories) {
    if (!seenConceptFirst.has(m.concept)) {
      seenConceptFirst.add(m.concept);
      firstExpressed.push({
        memoryId: m.memoryId,
        date: m.createdAt,
        concept: m.concept,
        statement: m.originalUserWording || m.position,
        context: m.context,
        originatingDialogueId: m.originatingDialogueId
      });
    }
    if (m.lastReaffirmedAt) {
      reaffirmed.push({
        memoryId: m.memoryId,
        firstDate: m.createdAt,
        reaffirmedAt: m.lastReaffirmedAt,
        concept: m.concept,
        statement: m.position,
        explanationTr: "Bu ilkeyi birden fazla diyalogda tutarlı biçimde yeniden doğruladın."
      });
    }
  }

  for (const rev of revisions || []) {
    const prior = memById.get(rev.priorMemoryId);
    const next = memById.get(rev.nextMemoryId);
    if (!prior || !next) continue;

    const item = {
      revisionId: rev.revisionId,
      transitionKind: rev.transitionKind,
      priorDate: prior.createdAt,
      priorStatement: prior.originalUserWording || prior.position,
      nextDate: next.createdAt,
      nextStatement: next.originalUserWording || next.position,
      concept: next.concept || prior.concept,
      explanationTr: rev.explanationTr
    };

    if (rev.transitionKind === "reaffirmation") reaffirmed.push(item);
    else if (rev.transitionKind === "clarification" || rev.transitionKind === "scope_restriction") clarified.push(item);
    else if (rev.transitionKind === "qualification" || rev.transitionKind === "exception_introduction" || rev.transitionKind === "value_reprioritization") qualified.push(item);
    else if (rev.transitionKind === "explicit_belief_revision" || rev.transitionKind === "retraction") revised.push(item);
    else if (rev.transitionKind === "unresolved_tension") unresolved.push(item);
  }

  for (const d of (dialogues || []).filter(x => x && x.status !== "deleted")) {
    for (const q of d.unresolvedQuestions || []) {
      unresolved.push({
        dialogueId: d.dialogueId,
        date: d.date,
        questionText: q,
        explanationTr: `“${d.topic}” diyaloğunda açık bırakılan soru.`
      });
    }
  }

  return {
    schemaVersion: "1.0.0",
    assignsDevelopmentScore: false,
    judgesChangeAsProgressOrDeterioration: false,
    disclaimerTr: "Düşüncelerindeki değişimler bir ilerleme ya da gerileme puanı değil; yeni bağlamlar, istisnalar ve felsefi derinleşme adımları olarak gösterilir.",
    categories: {
      firstExpressed,
      reaffirmed,
      clarified,
      qualified,
      revised,
      unresolved
    },
    totalRecordedTransitions: (revisions || []).length
  };
}

/**
 * §25 Optional Multi-Dialogue Longitudinal Philosophical Portrait.
 * Enforces minimum coverage (>= 2 distinct completed dialogues and >= 2 active memories).
 */
export function buildLongitudinalPortrait({ dialogues = [], memories = [], revisions = [] } = {}) {
  const activeDialogues = (dialogues || []).filter(d => d && d.status !== "deleted");
  const activeMemories = (memories || []).filter(m => m && (m.status === "confirmed" || m.status === "tentative"));
  const distinctDialogueIds = new Set([
    ...activeDialogues.map(d => d.dialogueId),
    ...activeMemories.map(m => m.originatingDialogueId).filter(Boolean)
  ]);

  const hasSufficientCoverage = distinctDialogueIds.size >= MIN_DIALOGUES_FOR_LONGITUDINAL_PORTRAIT && activeMemories.length >= 2;

  if (!hasSufficientCoverage) {
    return {
      portraitKind: "longitudinal_portrait",
      hasSufficientCoverage: false,
      dialogueCount: distinctDialogueIds.size,
      activeMemoryCount: activeMemories.length,
      establishesCompleteIdentity: false,
      userCanDisagree: true,
      insufficientCoverageMessageTr: "Uzunlamasına bir felsefi portre oluşturabilmek için en az iki farklı tamamlanmış diyalogdan onaylı düşünce kaydı gerekir. Mevcut kayıtlar genel bir düşünsel kimlik çıkarmak için henüz yeterli değildir.",
      recurrentPrinciples: [],
      recurringQuestions: [],
      contextDependentPositions: [],
      explicitRevisions: [],
      unresolvedTensions: []
    };
  }

  const conceptFreq = new Map();
  for (const m of activeMemories) {
    for (const c of [m.concept, ...(m.concepts || [])].filter(x => x && x !== "genel")) {
      const list = conceptFreq.get(c) || [];
      list.push(m);
      conceptFreq.set(c, list);
    }
  }

  const recurrentPrinciples = [...conceptFreq.entries()]
    .filter(([, list]) => list.length >= 1)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 4)
    .map(([concept, list]) => ({
      concept,
      occurrences: list.length,
      supportingMemoryIds: list.map(m => m.memoryId),
      latestPositionTr: list[list.length - 1].position,
      evidenceQuotes: list.map(m => m.originalUserWording).slice(0, 3)
    }));

  const contextDependentPositions = activeMemories
    .filter(m => m.context && m.context !== "genel")
    .map(m => ({
      memoryId: m.memoryId,
      context: m.context,
      positionTr: m.position,
      originatingDialogueId: m.originatingDialogueId
    }));

  const explicitRevisions = (revisions || [])
    .filter(r => r.transitionKind === "explicit_belief_revision" || r.transitionKind === "qualification" || r.transitionKind === "exception_introduction")
    .map(r => ({
      revisionId: r.revisionId,
      transitionKind: r.transitionKind,
      priorMemoryId: r.priorMemoryId,
      nextMemoryId: r.nextMemoryId,
      explanationTr: r.explanationTr
    }));

  const recurringQuestions = [];
  for (const d of activeDialogues) {
    for (const q of d.unresolvedQuestions || []) {
      recurringQuestions.push({ dialogueId: d.dialogueId, topic: d.topic, questionText: q });
    }
  }

  return {
    portraitKind: "longitudinal_portrait",
    hasSufficientCoverage: true,
    dialogueCount: distinctDialogueIds.size,
    activeMemoryCount: activeMemories.length,
    establishesCompleteIdentity: false,
    userCanDisagree: true,
    disclaimerTr: "Bu özet yalnızca onayladığın kayıtlı diyaloglarına dayanır; tüm felsefi kimliğini temsil etmez ve istediğin her noktayı düzeltebilirsin.",
    recurrentPrinciples,
    recurringQuestions: recurringQuestions.slice(0, 5),
    contextDependentPositions,
    explicitRevisions,
    unresolvedTensions: (revisions || []).filter(r => r.transitionKind === "unresolved_tension")
  };
}
