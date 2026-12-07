/**
 * Socratest Sprint 06 — Philosophical Journey Engine (§23)
 *
 * Builds the user-facing "Felsefi Yolculuğum" experience:
 * - Chronological dialogue timeline
 * - Parent->child exploration chains (e.g. Dürüstlük -> Niyet ve Sonuç -> Sorumluluk)
 * - Topic clusters & explored concepts
 * - Unresolved questions & ready-to-launch exploration invitations
 */

export function buildPhilosophicalJourney({ dialogues = [], memories = [] } = {}) {
  const activeDialogues = (dialogues || [])
    .filter(d => d && d.status !== "deleted")
    .sort((a, b) => Date.parse(a.date || 0) - Date.parse(b.date || 0));

  const byId = new Map(activeDialogues.map(d => [String(d.dialogueId), d]));
  const childrenByParent = new Map();
  for (const d of activeDialogues) {
    if (d.parentDialogueId) {
      const pid = String(d.parentDialogueId);
      if (!childrenByParent.has(pid)) childrenByParent.set(pid, []);
      childrenByParent.get(pid).push(d);
    }
  }

  // Build parent->child journey chains starting from root dialogues
  const chains = [];
  const roots = activeDialogues.filter(d => !d.parentDialogueId || !byId.has(String(d.parentDialogueId)));
  for (const root of roots) {
    const chain = [];
    const visited = new Set();
    const walk = (node) => {
      if (!node || visited.has(String(node.dialogueId))) return;
      visited.add(String(node.dialogueId));
      chain.push({
        dialogueId: node.dialogueId,
        topic: node.topic,
        date: node.date,
        originatingQuestionText: node.originatingQuestionText || null
      });
      for (const child of childrenByParent.get(String(node.dialogueId)) || []) {
        walk(child);
      }
    };
    walk(root);
    if (chain.length > 0) {
      chains.push({
        rootDialogueId: root.dialogueId,
        length: chain.length,
        pathLabelTr: chain.map(c => c.topic).join(" → "),
        nodes: chain
      });
    }
  }

  // Explored concepts across active dialogues and semantic memories
  const conceptCounts = new Map();
  for (const d of activeDialogues) {
    for (const c of d.concepts || []) {
      conceptCounts.set(c, (conceptCounts.get(c) || 0) + 1);
    }
  }
  for (const m of (memories || []).filter(m => m && m.status !== "deleted")) {
    for (const c of [m.concept, ...(m.concepts || [])].filter(Boolean)) {
      if (c === "genel") continue;
      conceptCounts.set(c, (conceptCounts.get(c) || 0) + 1);
    }
  }
  const exploredConcepts = [...conceptCounts.entries()]
    .map(([concept, count]) => ({ concept, count }))
    .sort((a, b) => b.count - a.count || a.concept.localeCompare(b.concept));

  // Unresolved questions
  const unresolvedQuestions = [];
  const seenQ = new Set();
  for (const d of [...activeDialogues].reverse()) {
    for (const q of d.unresolvedQuestions || []) {
      const clean = String(q || "").trim();
      if (!clean || seenQ.has(clean)) continue;
      seenQ.add(clean);
      unresolvedQuestions.push({
        questionText: clean,
        dialogueId: d.dialogueId,
        topic: d.topic,
        date: d.date
      });
    }
  }

  // Exploration invitations
  const invitations = unresolvedQuestions.slice(0, 3).map((uq, idx) => ({
    invitationId: `inv_${idx + 1}`,
    questionText: uq.questionText,
    sourceDialogueId: uq.dialogueId,
    sourceTopic: uq.topic,
    reasonTr: `“${uq.topic}” diyaloğunda açık kalan bu soruyu yeni bir sorgulamada derinleştirebilirsin.`
  }));

  return {
    totalDialogues: activeDialogues.length,
    timeline: activeDialogues.map(d => ({
      dialogueId: d.dialogueId,
      date: d.date,
      topic: d.topic,
      summaryTr: d.summaryTr || d.portraitSummary?.portraitSummary || "",
      parentDialogueId: d.parentDialogueId || null,
      originatingQuestionText: d.originatingQuestionText || null,
      concepts: d.concepts || [],
      unresolvedCount: (d.unresolvedQuestions || []).length
    })),
    chains,
    exploredConcepts,
    unresolvedQuestions,
    invitations
  };
}
