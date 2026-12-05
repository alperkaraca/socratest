/**
 * Socratest Sprint 04 — Repetition Control for Socratic Question Selection
 *
 * Computes a deterministic repetition penalty in [0, 1] by comparing:
 * 1. Exact targetFindingId / templateId overlap with previously asked questions
 * 2. Token Jaccard similarity against previously asked question texts
 * 3. Consecutive strategy repetition penalty
 */
function tokenizeTr(text) {
  return new Set(
    String(text || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(w => w.length >= 3)
  );
}

function jaccard(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 0;
  let inter = 0;
  for (const x of setA) {
    if (setB.has(x)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function computeRepetitionPenalty(candidate, dialogueState = {}) {
  const asked = Array.isArray(dialogueState.previouslyAskedQuestions)
    ? dialogueState.previouslyAskedQuestions
    : [];
  const prevStrategies = Array.isArray(dialogueState.previousStrategies)
    ? dialogueState.previousStrategies
    : [];

  if (asked.length === 0) {
    return { penalty: 0, isDuplicate: false, reason: "no_history" };
  }

  const candTokens = tokenizeTr(candidate.questionText);
  let maxSim = 0;
  let exactTargetMatch = false;

  for (const prev of asked) {
    const sim = jaccard(candTokens, tokenizeTr(prev.questionText));
    if (sim > maxSim) maxSim = sim;

    const prevTargets = new Set(prev.targetFindingIds || []);
    const sharesFinding = (candidate.targetFindingIds || []).some(id => prevTargets.has(id));
    if (sharesFinding && prev.strategyType === candidate.strategyType) {
      exactTargetMatch = true;
    }
    if (prev.templateId && prev.templateId === candidate.templateId && prev.targetArgumentId === candidate.targetArgumentId) {
      exactTargetMatch = true;
    }
  }

  let penalty = 0;
  if (exactTargetMatch || maxSim >= 0.72) {
    penalty = 0.95;
  } else if (maxSim >= 0.45) {
    penalty = 0.55;
  } else if (prevStrategies.length > 0 && prevStrategies[prevStrategies.length - 1] === candidate.strategyType) {
    penalty = 0.25;
  }

  return {
    penalty: Number(penalty.toFixed(4)),
    isDuplicate: exactTargetMatch || maxSim >= 0.72,
    maxTextSimilarity: Number(maxSim.toFixed(4)),
    reason: exactTargetMatch ? "same_target_and_strategy" : (maxSim >= 0.72 ? "high_text_similarity" : "ok")
  };
}
