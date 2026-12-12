/**
 * Dialogue Scoring, Choice Effects, Heuristic Tensions & Consistency Report (Phase 5B).
 *
 * Product-layer pure domain helpers with explicit inputs and zero side effects.
 * Preserves strict separation between SADE Core verified formal findings and
 * legacy heuristic philosophical axiom tensions (zero double-penalty, context
 * differences never penalized as logical failure, non-calibrated heuristic score).
 */

import { CONTRADICTION_RULES } from "../data/axiom-rules.js";

function defaultClamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function detectTensions({
  axioms = [],
  axiomSources = {},
  contradictionRules = CONTRADICTION_RULES
} = {}) {
  const axiomList = Array.isArray(axioms) ? axioms : [];
  const sources = axiomSources && typeof axiomSources === "object" ? axiomSources : {};
  const found = [];
  contradictionRules.forEach(rule => {
    if (axiomList.includes(rule.a) && axiomList.includes(rule.b)) {
      const srcA = sources[rule.a] || null;
      const srcB = sources[rule.b] || null;
      // Only surface tensions that have concrete supporting answer quotes
      if (!srcA || !srcA.quote || !srcB || !srcB.quote) return;
      found.push({
        ...rule,
        sourceA: srcA,
        sourceB: srcB
      });
    }
  });
  return found;
}

export function computeChoiceEffects(
  stateSlice = {},
  option = {},
  sourceMeta = null,
  { contradictionRules = CONTRADICTION_RULES, clampFn = defaultClamp } = {}
) {
  const vectors = { ...(stateSlice.vectors || {}) };
  const poleWeights = {};
  const srcPoleWeights = stateSlice.poleWeights && typeof stateSlice.poleWeights === "object"
    ? stateSlice.poleWeights
    : {};
  Object.keys(srcPoleWeights).forEach(axis => {
    const pw = srcPoleWeights[axis];
    poleWeights[axis] = pw && typeof pw === "object"
      ? { neg: Number(pw.neg) || 0, pos: Number(pw.pos) || 0 }
      : { neg: 0, pos: 0 };
  });
  const axioms = Array.isArray(stateSlice.axioms) ? [...stateSlice.axioms] : [];
  const axiomSources = {};
  const srcAxiomSources = stateSlice.axiomSources && typeof stateSlice.axiomSources === "object"
    ? stateSlice.axiomSources
    : {};
  Object.keys(srcAxiomSources).forEach(k => {
    axiomSources[k] = srcAxiomSources[k] ? { ...srcAxiomSources[k] } : srcAxiomSources[k];
  });

  if (option && option.effects) {
    Object.keys(option.effects).forEach(axis => {
      if (axis in vectors) {
        const delta = Number(option.effects[axis]) || 0;
        vectors[axis] = clampFn(vectors[axis] + delta, -100, 100);
        if (!poleWeights[axis]) poleWeights[axis] = { neg: 0, pos: 0 };
        if (delta > 0) poleWeights[axis].pos = clampFn(poleWeights[axis].pos + delta, 0, 100);
        if (delta < 0) poleWeights[axis].neg = clampFn(poleWeights[axis].neg + Math.abs(delta), 0, 100);
      }
    });
  }

  if (option && Array.isArray(option.axioms)) {
    option.axioms.forEach(ax => {
      if (!axioms.includes(ax)) {
        axioms.push(ax);
      }
      if (sourceMeta && !axiomSources[ax]) {
        axiomSources[ax] = { ...sourceMeta };
      }
    });
  }

  const tensionsDetected = detectTensions({ axioms, axiomSources, contradictionRules });
  return {
    vectors,
    poleWeights,
    axioms,
    axiomSources,
    tensionsDetected
  };
}

export function computeConsistencyReport(
  inputSnapshot = {},
  { clampFn = defaultClamp } = {}
) {
  const sadeGraph = inputSnapshot.sadeGraph;
  const formalFindings = Array.isArray(inputSnapshot.formalFindings) ? inputSnapshot.formalFindings : [];
  const tensionsDetected = Array.isArray(inputSnapshot.tensionsDetected) ? inputSnapshot.tensionsDetected : [];
  const fallaciesDetected = Array.isArray(inputSnapshot.fallaciesDetected) ? inputSnapshot.fallaciesDetected : [];
  const elenchusTriggered = inputSnapshot.elenchusTriggered || null;
  const transcript = Array.isArray(inputSnapshot.transcript) ? inputSnapshot.transcript : [];
  const axioms = Array.isArray(inputSnapshot.axioms) ? inputSnapshot.axioms : [];
  const derivedInferences = Array.isArray(inputSnapshot.derivedInferences) ? inputSnapshot.derivedInferences : [];

  // 1. SADE verified formal findings (Single Source of Truth — deduplicated by node pair)
  const sadeEdges = (sadeGraph && Array.isArray(sadeGraph.edges)) ? sadeGraph.edges : [];
  const formalContradictionKeys = new Set();
  const contextualNuanceKeys = new Set();

  const registerSadeRelation = (rel, srcId, tgtId) => {
    const pairKey = [srcId || "", tgtId || ""].sort().join("::");
    if (rel === "contradicts") {
      formalContradictionKeys.add(pairKey);
    } else if (
      rel === "context_difference" ||
      rel === "scope_uncertain" ||
      rel === "conditional_tension" ||
      rel === "exception_to" ||
      rel === "blocks" ||
      rel === "value_tension"
    ) {
      contextualNuanceKeys.add(`${rel}:${pairKey}`);
    }
  };

  sadeEdges.forEach(e => registerSadeRelation(e.relation, e.source, e.target));
  formalFindings.forEach(f => registerSadeRelation(f.type, f.sourceId, f.targetId));

  const formalContradictionCount = formalContradictionKeys.size;
  const contextualNuanceCount = contextualNuanceKeys.size;

  // 2. Legacy heuristic philosophical axiom tensions (strictly separated from SADE formal contradictions; never double-penalized)
  let axiomLogicalCount = 0;
  let axiomNuanceCount = 0;
  let legacyWeightedPenalty = 0;
  const seenLegacyIds = new Set();

  tensionsDetected.forEach(t => {
    if (!t || t.fromSade) return;
    const key = t.id || `${t.a || ""}_${t.b || ""}`;
    if (seenLegacyIds.has(key)) return;
    seenLegacyIds.add(key);
    const sev = typeof t.severity === "number" ? t.severity : 0.7;
    if (t.taxonomy === "logical_contradiction") {
      axiomLogicalCount += 1;
      // Zero double-penalty: when SADE already has verified formal contradictions,
      // heuristic axiom contradictions carry 0 additional logical penalty.
      if (formalContradictionCount === 0) {
        legacyWeightedPenalty += Math.round(sev * 14);
      }
    } else {
      axiomNuanceCount += 1;
      legacyWeightedPenalty += Math.round(sev * 6);
    }
  });

  // Contextual differences, scope uncertainties, and conditional exceptions are NOT penalized as logical failure
  const formalPenalty = Math.min(36, formalContradictionCount * 16);
  const fallacyPenalty = Math.min(12, fallaciesDetected.length * 5);

  let resolutionBonus = 0;
  if (elenchusTriggered && elenchusTriggered.resolved) {
    resolutionBonus = elenchusTriggered.resolutionType === "synthesize" || elenchusTriggered.resolutionType === "custom_synthesis" ? 11 : 6;
  }

  let justificationBonus = 0;
  let customCount = 0;
  transcript.forEach(item => {
    if (item.isCustom && item.rawText) {
      customCount += 1;
      const hasConnector = /(çünkü|ancak|fakat|dolayısıyla|koşuluyla|rağmen|oysa|örneğin)/i.test(item.rawText);
      if (item.rawText.length >= 45 && hasConnector) justificationBonus += 4;
      else if (item.rawText.length >= 25) justificationBonus += 2;
    }
  });
  justificationBonus = Math.min(8, justificationBonus);

  const turns = transcript.length;
  const base = turns === 0 ? 100 : 94;
  const score = clampFn(Math.round(base - formalPenalty - legacyWeightedPenalty - fallacyPenalty + resolutionBonus + justificationBonus), 38, 98);

  const rawConf = 38 + Math.min(turns, 6) * 8 + Math.min(axioms.length, 6) * 2 + Math.min(customCount, 3) * 4;
  const confidencePct = clampFn(rawConf, 40, 94);
  const confidenceLabel = confidencePct >= 78 ? "Yüksek" : confidencePct >= 60 ? "Orta" : "Düşük";

  const derivedCount = derivedInferences.length;
  return {
    score,
    isHeuristic: true,
    formalReport: {
      isFormal: true,
      verifiedContradictions: formalContradictionCount,
      contextualNuances: contextualNuanceCount,
      derivedInferences: derivedCount
    },
    heuristicReport: {
      isHeuristic: true,
      score,
      axiomTensionCount: axiomLogicalCount + axiomNuanceCount,
      axiomLogicalCount,
      axiomNuanceCount,
      fallacyCount: fallaciesDetected.length,
      confidencePct,
      confidenceLabel
    },
    formalContradictionCount,
    contextualNuanceCount,
    axiomTensionCount: axiomLogicalCount + axiomNuanceCount,
    axiomLogicalCount,
    axiomNuanceCount,
    logicalCount: formalContradictionCount > 0 ? formalContradictionCount : axiomLogicalCount,
    nuanceCount: axiomNuanceCount + contextualNuanceCount,
    fallacyCount: fallaciesDetected.length,
    confidencePct,
    confidenceLabel
  };
}
