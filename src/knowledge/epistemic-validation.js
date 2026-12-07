/**
 * Socratest Sprint 07 (v7.0.0) — Epistemic Intelligence & Proposition-Level Conflict Management (§19–§22 + Pre-Merge Review §8)
 *
 * Implements:
 *  - Explicit epistemic status transitions (validated against ALLOWED_EPISTEMIC_TRANSITIONS)
 *  - Multi-dimensional epistemic assessment (NO single universal "truth score")
 *  - Proposition-level philosophical disagreement detection & preservation (NO false consensus,
 *    and NO inferring disagreement merely because two philosophers from different schools share a concept)
 *  - Explicit distinction between:
 *      1. actual_opposition (same stanceAxis, opposing stanceDirections)
 *      2. partial_disagreement (attested cross-axis normative/epistemic tension pair)
 *      3. terminological_ambiguity (distinct senses of an ambiguous concept, e.g., liberty vs free_will)
 *      4. contextual_difference (explicitly attested distinct historical/normative scopes)
 *      5. conceptual_association_only (shared concept WITHOUT proposition-level opposition — NOT a conflict)
 */

import {
  EPISTEMIC_STATUSES,
  ALLOWED_EPISTEMIC_TRANSITIONS,
  DISAGREEMENT_TYPES
} from "./knowledge-model.js";
import { SOURCE_BY_ID } from "./source-registry.js";

export const EPISTEMIC_ENGINE_VERSION = "7.0.0";

// Explicit attested cross-axis partial tensions (proposition-level, NOT merely school difference)
const ATTESTED_PARTIAL_TENSION_PAIRS = Object.freeze([
  { axisA: "free_will_vs_determinism", dirA: "determinist", axisB: "compatibilism", dirB: "pro", type: "partial_disagreement", labelTr: "Katı belirlenimcilik ile bağdaşırcılık arasındaki sorumluluk gerilimi" },
  { axisA: "free_will_vs_determinism", dirA: "radical_freedom", axisB: "compatibilism", dirB: "pro", type: "partial_disagreement", labelTr: "Radikal özgürlük ile bağdaşırcı özgürlük arasındaki kapsam gerilimi" },
  { axisA: "deontology_vs_consequentialism", dirA: "deontology", axisB: "virtue_ethics", dirB: "pro", type: "partial_disagreement", labelTr: "Kural/ödev temelli etik ile karakter/erdem temelli etik arasındaki öncelik farkı" },
  { axisA: "deontology_vs_consequentialism", dirA: "consequentialism", axisB: "virtue_ethics", dirB: "pro", type: "partial_disagreement", labelTr: "Sonuççu fayda hesabı ile erdem odaklı iyi yaşam arasındaki ölçüt farkı" },
  { axisA: "human_dignity", dirA: "pro", axisB: "deontology_vs_consequentialism", dirB: "consequentialism", type: "normative_disagreement", labelTr: "İnsan onurunun araçsallaştırılmazlığı ile toplam fayda ölçütü arasındaki normatif gerilim" },
  { axisA: "epistemic_humility", dirA: "pro", axisB: "rational_epistemology", dirB: "pro", type: "interpretive_disagreement", labelTr: "Sokratik kuşkucu alçakgönüllülük ile akılcı kesinlik arayışı arasındaki gerilim" },
  { axisA: "independent_moral_standard", dirA: "pro", axisB: "genealogical_critique", dirB: "pro", type: "normative_disagreement", labelTr: "Evrensel/bağımsız ahlak ölçütü ile tarihsel-soykütüksel değer eleştirisi arasındaki gerilim" }
]);

// Concepts with documented terminological ambiguity across distinct philosophical senses
const TERMINOLOGICAL_SENSE_PAIRS = Object.freeze([
  { conceptA: "liberty", conceptB: "free_will", noteTr: "Siyasal özgürlük (dış müdahalesizlik) ile metafizik özgür irade (nedensel bağımsızlık) farklı felsefi anlamlarda kullanılmaktadır." },
  { conceptA: "liberty", conceptB: "autonomy", noteTr: "Dış müdahalesizlik anlamındaki özgürlük ile ahlaki öz-yasama anlamındaki özerklik farklı kavramlardır." },
  { conceptA: "justice", conceptB: "utility", noteTr: "Hak/adalet önceliği ile toplumsal fayda ölçütü farklı normatif ölçütlere dayanır." }
]);

/**
 * Validate and perform an epistemic status transition (§19).
 */
export function transitionEpistemicStatus(currentStatus, targetStatus, justification = "") {
  const validKeys = Array.isArray(EPISTEMIC_STATUSES) ? EPISTEMIC_STATUSES : Object.keys(EPISTEMIC_STATUSES);
  if (!validKeys.includes(currentStatus)) {
    return { allowed: false, reason: `invalid_current_status:${currentStatus}` };
  }
  if (!validKeys.includes(targetStatus)) {
    return { allowed: false, reason: `invalid_target_status:${targetStatus}` };
  }
  if (currentStatus === targetStatus) {
    return { allowed: true, from: currentStatus, to: targetStatus, unchanged: true };
  }
  const allowedTargets = ALLOWED_EPISTEMIC_TRANSITIONS[currentStatus] || [];
  if (!allowedTargets.includes(targetStatus)) {
    return {
      allowed: false,
      from: currentStatus,
      to: targetStatus,
      reason: `disallowed_transition:${currentStatus}->${targetStatus}`
    };
  }
  return {
    allowed: true,
    from: currentStatus,
    to: targetStatus,
    justification: String(justification || "").trim() || "explicit_evidence_update"
  };
}

/**
 * §20 Multi-dimensional epistemic assessment of a knowledge unit.
 * Explicitly avoids collapsing philosophical claims into a single universal "truth score".
 */
export function assessEpistemicProfile(unit) {
  const src = SOURCE_BY_ID[unit.sourceId];
  const isPrimary = src?.sourceType === "primary_philosophical_work";
  const isAcademicRef = src?.sourceType === "academic_encyclopedia_entry" || src?.sourceType === "academic_encyclopedia_reference";

  const sourceReliability = isPrimary
    ? "primary_canonical_work_metadata_verified"
    : isAcademicRef
      ? "secondary_academic_encyclopedia_reference"
      : "secondary_curated_source";

  const textualSupport = unit.originalPassageInspected
    ? "direct_public_domain_excerpt"
    : "original_analytical_summary_grounded_in_verified_metadata";

  const interpretiveConsensus = unit.interpretationStatus === "widely_attested"
    ? "widely_attested_in_scholarship"
    : unit.interpretationStatus === "debated"
      ? "scholarly_interpretation_debated"
      : "framework_specific";

  const historicalScope = unit.historicalContext || "belirtilmemiş tarihsel bağlam";

  const epistemicCaveatsTr = [];
  if (unit.philosopherId === "socrates") {
    epistemicCaveatsTr.push("Tarihsel Sokrates'in yazılı eseri yoktur; bu bilgi Platon'un edebi diyaloğundaki aktarıma dayanır.");
  }
  if (!isPrimary && isAcademicRef) {
    epistemicCaveatsTr.push("Bağlantı verilen kaynak doğrudan birincil eser değil, Stanford Felsefe Ansiklopedisi (SEP) ikincil akademik referansıdır.");
  }
  if (unit.translationStatus === "original_turkish_analytical_summary") {
    epistemicCaveatsTr.push("Metin doğrudan çeviri alıntısı değil, doğrulanmış bibliyografik kayda dayalı özgün Türkçe analitik özettir.");
  }
  if (unit.epistemicStatus === "disputed_interpretation" || unit.interpretationStatus === "debated") {
    epistemicCaveatsTr.push("Bu konum felsefe literatüründe tartışmalıdır ve tekil doğru olarak sunulmaz.");
  }

  return {
    unitId: unit.unitId,
    claimId: unit.claimId,
    epistemicStatus: unit.epistemicStatus,
    universalTruthScore: null,
    dimensions: {
      sourceReliability,
      textualSupport,
      interpretiveConsensus,
      historicalScope,
      conceptualPrecision: (unit.concepts || []).length >= 2 ? "multi_concept_anchored" : "single_concept_anchored"
    },
    epistemicCaveatsTr
  };
}

function matchPartialTensionPair(a, b) {
  if (!a.stanceAxis || !b.stanceAxis) return null;
  for (const p of ATTESTED_PARTIAL_TENSION_PAIRS) {
    const fwd = a.stanceAxis === p.axisA && a.stanceDirection === p.dirA && b.stanceAxis === p.axisB && b.stanceDirection === p.dirB;
    const rev = b.stanceAxis === p.axisA && b.stanceDirection === p.dirA && a.stanceAxis === p.axisB && a.stanceDirection === p.dirB;
    if (fwd || rev) return p;
  }
  return null;
}

function matchTerminologicalSenseDifference(a, b) {
  const setA = new Set(a.concepts || []);
  const setB = new Set(b.concepts || []);
  for (const pair of TERMINOLOGICAL_SENSE_PAIRS) {
    const aHasAOnly = setA.has(pair.conceptA) && !setA.has(pair.conceptB);
    const bHasBOnly = setB.has(pair.conceptB) && !setB.has(pair.conceptA);
    const aHasBOnly = setA.has(pair.conceptB) && !setA.has(pair.conceptA);
    const bHasAOnly = setB.has(pair.conceptA) && !setB.has(pair.conceptB);
    if ((aHasAOnly && bHasBOnly) || (aHasBOnly && bHasAOnly)) {
      return pair;
    }
  }
  return null;
}

/**
 * §21 + Pre-Merge Review §8: Proposition-level philosophical conflict detection.
 *
 * Strictly requires explicit proposition-level evidence (opposing stanceDirections on a shared stanceAxis,
 * attested partial-tension pairs, or explicit terminological sense divergence).
 * NEVER infers disagreement merely because two philosophers from different schools share a concept.
 */
export function analyzeSourceConflicts(units = []) {
  const conflicts = [];
  const conceptualAssociations = [];
  const seenPairs = new Set();

  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const a = units[i];
      const b = units[j];
      if (!a || !b || a.philosopherId === b.philosopherId) continue;

      const pairKey = [a.unitId, b.unitId].sort().join("::");
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const sharedConcepts = (a.concepts || []).filter(c => (b.concepts || []).includes(c));
      const sameAxis = Boolean(a.stanceAxis && b.stanceAxis && a.stanceAxis === b.stanceAxis);
      const sameAxisOpposite = sameAxis && Boolean(a.stanceDirection && b.stanceDirection && a.stanceDirection !== b.stanceDirection);
      const explicitOpposingRef =
        (Array.isArray(a.opposingEvidence) && a.opposingEvidence.includes(b.unitId)) ||
        (Array.isArray(b.opposingEvidence) && b.opposingEvidence.includes(a.unitId));

      let disagreementType = null;
      let relationCategory = null;
      let explanationTr = "";
      let evidenceBasis = null;

      if (sameAxisOpposite || explicitOpposingRef) {
        relationCategory = "actual_opposition";
        evidenceBasis = sameAxisOpposite
          ? `explicit_opposing_stance_axis:${a.stanceAxis}(${a.stanceDirection}_vs_${b.stanceDirection})`
          : "explicit_opposing_unit_reference";

        if (["deontology_vs_consequentialism", "duty_vs_consequence", "human_dignity", "absolute_honesty", "harm_principle", "moral_absolutism", "individual_judgment"].includes(a.stanceAxis)) {
          disagreementType = "normative_disagreement";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} ve ${b.philosopherNameTr || b.attributedAuthor}, aynı normatif eksende (${a.stanceAxis}) doğrudan karşıt önermeler savunur.`;
        } else if (["rational_epistemology", "epistemic_certainty", "causality_epistemology"].includes(a.stanceAxis)) {
          disagreementType = "factual_disagreement";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} ve ${b.philosopherNameTr || b.attributedAuthor}, bilginin ve nedenselliğin kaynağı konusunda doğrudan karşıt epistemik tezler ileri sürer.`;
        } else if (["free_will_vs_determinism"].includes(a.stanceAxis)) {
          disagreementType = "interpretive_disagreement";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} ve ${b.philosopherNameTr || b.attributedAuthor}, özgür irade ile nedensel belirlenim ilişkisinde karşıt önermeler savunur.`;
        } else {
          disagreementType = "interpretive_disagreement";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} ile ${b.philosopherNameTr || b.attributedAuthor} bu önerme ekseninde doğrudan karşıt konumlar savunur.`;
        }
      } else {
        const partial = matchPartialTensionPair(a, b);
        if (partial) {
          relationCategory = "partial_disagreement";
          evidenceBasis = `attested_partial_tension:${a.stanceAxis}(${a.stanceDirection})_vs_${b.stanceAxis}(${b.stanceDirection})`;
          disagreementType = DISAGREEMENT_TYPES.includes(partial.type) ? partial.type : "normative_disagreement";
          explanationTr = `${partial.labelTr}: ${a.philosopherNameTr || a.attributedAuthor} ile ${b.philosopherNameTr || b.attributedAuthor} farklı öncelik ölçütleri kullanır.`;
        } else {
          const termDiff = matchTerminologicalSenseDifference(a, b);
          if (termDiff && sharedConcepts.length > 0) {
            relationCategory = "terminological_ambiguity";
            evidenceBasis = `terminological_sense_divergence:${termDiff.conceptA}_vs_${termDiff.conceptB}`;
            disagreementType = "terminological_disagreement";
            explanationTr = termDiff.noteTr;
          } else if (sharedConcepts.length > 0) {
            // Shared concept WITHOUT proposition-level opposition is NOT a conflict!
            conceptualAssociations.push({
              relationCategory: "conceptual_association_only",
              isDisagreement: false,
              sharedConcepts,
              unitA: a.unitId,
              unitB: b.unitId,
              philosopherA: a.philosopherNameTr || a.attributedAuthor,
              philosopherB: b.philosopherNameTr || b.attributedAuthor,
              noteTr: "Ortak kavram paylaşımı tek başına felsefi çelişki veya karşıtlık kanıtı değildir."
            });
          }
        }
      }

      if (disagreementType && DISAGREEMENT_TYPES.includes(disagreementType)) {
        conflicts.push({
          conflictId: `cnf_${conflicts.length + 1}`,
          disagreementType,
          relationCategory,
          evidenceBasis,
          sharedConcepts,
          stanceAxis: sameAxisOpposite ? a.stanceAxis : null,
          positionA: {
            unitId: a.unitId,
            philosopherId: a.philosopherId,
            philosopherNameTr: a.philosopherNameTr || a.attributedAuthor,
            school: a.philosophicalSchool,
            stanceAxis: a.stanceAxis || null,
            stanceDirection: a.stanceDirection || null,
            statement: a.statement
          },
          positionB: {
            unitId: b.unitId,
            philosopherId: b.philosopherId,
            philosopherNameTr: b.philosopherNameTr || b.attributedAuthor,
            school: b.philosophicalSchool,
            stanceAxis: b.stanceAxis || null,
            stanceDirection: b.stanceDirection || null,
            statement: b.statement
          },
          explanationTr,
          falseConsensusAvoided: true
        });
      }
    }
  }

  return {
    hasConflicts: conflicts.length > 0,
    conflictCount: conflicts.length,
    conflicts,
    conceptualAssociations,
    synthesisPolicy: "preserve_competing_views_without_false_consensus"
  };
}
