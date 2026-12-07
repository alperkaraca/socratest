/**
 * Socratest Sprint 07 (v7.0.0) — Epistemic Intelligence & Source Conflict Management (§19–§22)
 *
 * Implements:
 *  - Explicit epistemic status transitions (validated against ALLOWED_EPISTEMIC_TRANSITIONS)
 *  - Multi-dimensional epistemic assessment (NO single universal "truth score")
 *  - 6-type philosophical disagreement detection & preservation (no false consensus)
 *  - Historical/Platonic/Socratest distinction check for Socrates references
 */

import {
  EPISTEMIC_STATUSES,
  ALLOWED_EPISTEMIC_TRANSITIONS,
  DISAGREEMENT_TYPES
} from "./knowledge-model.js";
import { SOURCE_BY_ID } from "./source-registry.js";

export const EPISTEMIC_ENGINE_VERSION = "7.0.0";

/**
 * Validate and perform an epistemic status transition (§19).
 */
export function transitionEpistemicStatus(currentStatus, targetStatus, justification = "") {
  if (!(Array.isArray(EPISTEMIC_STATUSES) ? EPISTEMIC_STATUSES : Object.keys(EPISTEMIC_STATUSES)).includes(currentStatus)) {
    return { allowed: false, reason: `invalid_current_status:${currentStatus}` };
  }
  if (!(Array.isArray(EPISTEMIC_STATUSES) ? EPISTEMIC_STATUSES : Object.keys(EPISTEMIC_STATUSES)).includes(targetStatus)) {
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
  const isAcademicRef = src?.sourceType === "academic_encyclopedia_reference";

  const sourceReliability = isPrimary
    ? "primary_canonical_work"
    : isAcademicRef
      ? "peer_reviewed_academic_reference"
      : "secondary_curated_source";

  const textualSupport = unit.translationStatus === "original_turkish_analytical_summary"
    ? "original_analytical_summary_grounded_in_verified_work"
    : "direct_public_domain_excerpt";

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
  if (unit.translationStatus === "original_turkish_analytical_summary") {
    epistemicCaveatsTr.push("Metin doğrudan çeviri alıntısı değil, doğrulanmış esere dayalı özgün Türkçe analitik özettir.");
  }
  if (unit.epistemicStatus === "disputed_philosophical_claim" || unit.interpretationStatus === "debated") {
    epistemicCaveatsTr.push("Bu konum felsefe literatüründe tartışmalıdır ve tekil doğru olarak sunulmaz.");
  }

  return {
    unitId: unit.unitId,
    claimId: unit.claimId,
    epistemicStatus: unit.epistemicStatus,
    // Explicitly no single truthScore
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

/**
 * §21 Detect and classify disagreements across a set of retrieved philosophical knowledge units.
 * Preserves competing viewpoints cleanly without manufacturing false consensus.
 */
export function analyzeSourceConflicts(units = []) {
  const conflicts = [];
  const seenPairs = new Set();

  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const a = units[i];
      const b = units[j];
      if (!a || !b || a.philosopherId === b.philosopherId) continue;

      const pairKey = [a.unitId, b.unitId].sort().join("::");
      if (seenPairs.has(pairKey)) continue;

      const sharedConcepts = (a.concepts || []).filter(c => (b.concepts || []).includes(c));
      const sameAxisOpposite = a.stanceAxis && b.stanceAxis && a.stanceAxis === b.stanceAxis &&
        a.stanceDirection && b.stanceDirection && a.stanceDirection !== b.stanceDirection;

      // Classify disagreement type
      let disagreementType = null;
      let explanationTr = "";

      if (sameAxisOpposite) {
        if (["duty_vs_consequence", "virtue_vs_rule", "harm_principle", "moral_absolutism", "justice_as_fairness"].includes(a.stanceAxis)) {
          disagreementType = "normative_disagreement";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} ve ${b.philosopherNameTr || b.attributedAuthor}, aynı ahlaki/normatif eksende (${a.stanceAxis}) farklı öncelikler savunur.`;
        } else if (["free_will_vs_determinism", "freedom_vs_security", "state_authority"].includes(a.stanceAxis)) {
          disagreementType = "historical_context_difference";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} ile ${b.philosopherNameTr || b.attributedAuthor} bu kavramı farklı kuramsal çerçeveler içinden kurar.`;
        } else if (["rationalism_vs_empiricism", "epistemic_certainty", "causality_epistemology"].includes(a.stanceAxis)) {
          disagreementType = "factual_disagreement";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} ve ${b.philosopherNameTr || b.attributedAuthor}, bilginin ve nedenselliğin kaynağı konusunda deneyimsel ve akılcı temeller arasında ayrışır.`;
        } else {
          disagreementType = "interpretive_disagreement";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} ile ${b.philosopherNameTr || b.attributedAuthor} bu konuda karşıt yorumlar geliştirir.`;
        }
      } else if (sharedConcepts.length > 0 && a.philosophicalSchool !== b.philosophicalSchool) {
        // Check well-known conceptual / historical tensions
        const conceptsSet = new Set(sharedConcepts);
        if (conceptsSet.has("liberty") && conceptsSet.has("authority")) {
          disagreementType = "normative_disagreement";
          explanationTr = `Özgürlük ve otorite dengesinde ${a.philosopherNameTr || a.attributedAuthor} ile ${b.philosopherNameTr || b.attributedAuthor} farklı öncelikler tanımlar.`;
        } else if (conceptsSet.has("free_will") || conceptsSet.has("determinism")) {
          disagreementType = "terminological_disagreement";
          explanationTr = `Özgür irade ve belirlenim kavramları ${a.philosopherNameTr || a.attributedAuthor} ile ${b.philosopherNameTr || b.attributedAuthor} tarafından farklı tanımlanır.`;
        } else if (conceptsSet.has("moral_relativism") || conceptsSet.has("moral_obligation") || conceptsSet.has("truth")) {
          disagreementType = "normative_disagreement";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} (${a.philosophicalSchool}) ile ${b.philosopherNameTr || b.attributedAuthor} (${b.philosophicalSchool}) ahlaki yükümlülük ve hakikatin kaynağı konusunda ayrışır.`;
        } else if (conceptsSet.has("justice") || conceptsSet.has("duty") || conceptsSet.has("consequentialism")) {
          disagreementType = "historical_context_difference";
          explanationTr = `${a.philosopherNameTr || a.attributedAuthor} (${a.philosophicalSchool}) ile ${b.philosopherNameTr || b.attributedAuthor} (${b.philosophicalSchool}) ortak kavramı farklı felsefi geleneklerden değerlendirir.`;
        }
      }

      if (disagreementType && DISAGREEMENT_TYPES.includes(disagreementType)) {
        seenPairs.add(pairKey);
        conflicts.push({
          conflictId: `cnf_${conflicts.length + 1}`,
          disagreementType,
          sharedConcepts,
          stanceAxis: sameAxisOpposite ? a.stanceAxis : null,
          positionA: {
            unitId: a.unitId,
            philosopherId: a.philosopherId,
            philosopherNameTr: a.philosopherNameTr || a.attributedAuthor,
            school: a.philosophicalSchool,
            statement: a.statement
          },
          positionB: {
            unitId: b.unitId,
            philosopherId: b.philosopherId,
            philosopherNameTr: b.philosopherNameTr || b.attributedAuthor,
            school: b.philosophicalSchool,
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
    synthesisPolicy: "preserve_competing_views_without_false_consensus"
  };
}
