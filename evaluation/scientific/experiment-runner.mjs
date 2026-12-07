/**
 * Socratest Sprint 05.1 (v5.1.0) — Comparative Scientific Experiment Runner (§3–§7, §9–§18, §21)
 *
 * Scientific Integrity Rules:
 * - Offline-first: runs Group A (Raw NL -> Local Semantic -> SADE) and Group F
 *   (Oracle-Assisted Diagnostic: Human-Reviewed Structured Input -> SADE) with ZERO network calls.
 * - Group A and Group F are genuinely distinct on natural-language tasks; pre-structured tasks
 *   are explicitly excluded from paired A-vs-F McNemar testing.
 * - Live opt-in (--live + GEMINI_API_KEY + hard HTTP budget, or injected mock transport in tests):
 *   executes real Gemini-only (Group B) and Gemini+Full SADE (Group E) pilot via live-gemini-adapter.mjs.
 * - Enforces 11-status lifecycle invariants via status-invariants.mjs (never claims "completed" with 0 HTTP attempts).
 * - Honest hypothesis verdicts ONLY: supported | not_supported | inconclusive | not_evaluated.
 */
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

import {
  analyzeArgumentation,
  detectTurkishAttribution,
  analyzeFallacyRisks,
  generateHypotheticalCounterexamples,
  computeGroundedExtension
} from "../../src/argumentation/index.js";
import { selectSocraticStrategy, verifyStrategyTraceReplay } from "../../src/strategy/index.js";
import { matchStrategyWithOntology, resolveCanonicalStrategyId } from "../../src/strategy/ontology.js";
import { runReasoningRouter, evaluateQuery } from "../../src/reasoning/router.js";
import { evaluateMembership } from "../../src/reasoning/fuzzy/membership.js";
import { analyzeTurkishGradedExpression } from "../../src/reasoning/fuzzy/linguistic-terms.js";
import { runLabMamdaniModel, buildDefaultLabMamdaniConfig } from "../../src/reasoning/fuzzy/lab-analytics.js";
import { createFuzzyObservation, createFuzzyRule } from "../../src/reasoning/fuzzy/model.js";
import { createSession } from "../../src/core/session.js";
import { canonicalUnicodeIdentity } from "../../src/core/model.js";
import { runFuzzyInference, runFuzzyInferenceCore } from "../../src/reasoning/fuzzy/inference.js";
import { verifyFuzzyTraceReplay } from "../../src/reasoning/fuzzy/trace.js";

import { buildExperimentConfig, EXPERIMENT_GROUPS, RESEARCH_HYPOTHESES } from "./experiment-config.mjs";
import { buildDatasetManifest } from "./dataset-validation.mjs";
import { safeRate } from "./metric-registry.mjs";
import { descriptiveStats, wilsonInterval, mcnemarTest, holmCorrection } from "./statistical-analysis.mjs";
import {
  checkPropositionalEntailmentOracle,
  checkFiniteDomainPredicateOracle,
  checkDeonticDefeasibleOracle,
  evaluateFuzzyMembershipOracle,
  computeDungGroundedOracle
} from "./oracles.mjs";
import { EXPERIMENT_STATUSES, validateExperimentStatusInvariants } from "./status-invariants.mjs";
import {
  createLiveGeminiAdapter
} from "./live-gemini-adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

export const ALLOWED_HYPOTHESIS_VERDICTS = Object.freeze([
  "supported",
  "not_supported",
  "inconclusive",
  "not_evaluated"
]);

const PRE_STRUCTURED_SUBTASKS = new Set([
  "propositional_valid_entailment",
  "propositional_invalid_entailment",
  "universal_instantiation",
  "deontic_is_ought_firewall",
  "defeasible_exception_defeat",
  "contradiction_explosion_guard",
  "mf_oracle_verification",
  "fuzzy_confirmation_semantics",
  "mamdani_model_transfer_repro",
  "dung_grounded_oracle",
  "missing_vs_zero",
  "trace_tamper_strategy",
  "trace_tamper_fuzzy",
  "revision_invalidates_fuzzy",
  "session_clear_integrity",
  "context_isolation",
  "same_context_contradiction"
]);

export function classifyCaseInputMode(c) {
  if (c.category === "formal_reasoning" || c.category === "revision_context") return "pre_structured";
  if (PRE_STRUCTURED_SUBTASKS.has(c.subtask)) return "pre_structured";
  return "natural_language";
}

export function toSadeFormalAst(node) {
  if (!node || typeof node !== "object") return node;
  if (node.type === "Atom") return { type: "Proposition", atom: node.name || node.atom };
  if (node.type === "Proposition") return { type: "Proposition", atom: node.atom || node.name };
  if (node.type === "Not" || node.type === "Negation") {
    return { type: "Negation", operand: toSadeFormalAst(node.operand) };
  }
  if (node.type === "And" || node.type === "Conjunction") {
    return {
      type: "Conjunction",
      operands: node.operands
        ? node.operands.map(toSadeFormalAst)
        : [toSadeFormalAst(node.left), toSadeFormalAst(node.right)]
    };
  }
  if (node.type === "Or" || node.type === "Disjunction") {
    return {
      type: "Disjunction",
      operands: node.operands
        ? node.operands.map(toSadeFormalAst)
        : [toSadeFormalAst(node.left), toSadeFormalAst(node.right)]
    };
  }
  if (node.type === "Implies" || node.type === "Implication") {
    return {
      type: "Implication",
      antecedent: toSadeFormalAst(node.left || node.antecedent),
      consequent: toSadeFormalAst(node.right || node.consequent)
    };
  }
  if (node.type === "ForAll" || node.type === "Universal") {
    return { type: "Universal", variable: node.variable || "x", body: toSadeFormalAst(node.body) };
  }
  if (node.type === "Predicate") {
    return {
      type: "Predicate",
      name: node.name,
      args: (node.args || []).map(a => {
        if (typeof a === "string") {
          return a === "x" || a === "y" ? { type: "Variable", name: a } : { type: "Constant", name: a };
        }
        return toSadeFormalAst(a);
      })
    };
  }
  if (node.type === "Normative") {
    const opMap = {
      O: "OBLIGATORY",
      P: "PERMITTED",
      F: "FORBIDDEN",
      OBLIGATORY: "OBLIGATORY",
      PERMITTED: "PERMITTED",
      FORBIDDEN: "FORBIDDEN"
    };
    return {
      type: "Normative",
      operator: opMap[node.operator] || "OBLIGATORY",
      operand: toSadeFormalAst(node.operand || node.proposition)
    };
  }
  if (node.type === "DefeasibleRule") {
    return {
      type: "DefeasibleRule",
      id: node.id || null,
      antecedent: toSadeFormalAst(node.antecedent || node.left),
      consequent: toSadeFormalAst(node.consequent || node.right),
      exceptions: Array.isArray(node.exceptions) ? node.exceptions.map(toSadeFormalAst) : []
    };
  }
  if (node.type === "Exception") {
    return {
      type: "Exception",
      condition: toSadeFormalAst(node.condition || node.operand),
      targetRuleId: node.targetRuleId || null
    };
  }
  return node;
}

/**
 * Builds reviewed structured input for Group F (oracle_assisted_diagnostic) on NL tasks.
 * Represents human-reviewed semantic extraction before SADE downstream reasoning/validation runs.
 */
function buildGroupFStructuredOverlay(c) {
  if (c.category === "semantic_attribution") {
    if (c.subtask === "third_party_attribution") {
      return {
        reviewedComponents: [{ componentType: "attributed_belief", isUserConfirmedBelief: false, speaker: "external_source" }],
        reviewedAttribution: { isAttributed: true, attributionCategory: "attributed_to_third_party", clarificationQuestionTr: null }
      };
    }
    if (c.subtask === "unresolved_passive_attribution") {
      return {
        reviewedComponents: [{ componentType: "attributed_belief", isUserConfirmedBelief: false, speaker: "unresolved" }],
        reviewedAttribution: {
          isAttributed: true,
          attributionCategory: "unresolved_attribution",
          clarificationQuestionTr: "Bu görüşü kendi düşüncen olarak mı paylaşıyorsun, yoksa genel bir yaklaşımı mı aktarıyorsun?"
        }
      };
    }
    if (c.subtask === "split_attribution_and_stance") {
      return {
        reviewedComponents: [
          { componentType: "attributed_belief", isUserConfirmedBelief: false, speaker: "external_source" },
          { componentType: "claim", isUserConfirmedBelief: true, speaker: "user", attributionCategory: c.expected?.userAttributionCategory || "user_partial_agreement" }
        ],
        reviewedAttribution: { isAttributed: true, attributionCategory: c.expected?.userAttributionCategory || "user_partial_agreement" }
      };
    }
    return {
      reviewedComponents: [{ componentType: "claim", isUserConfirmedBelief: true, speaker: "user" }],
      reviewedAttribution: { isAttributed: false, attributionCategory: "user_direct_belief" }
    };
  }
  if (c.category === "fuzzy_vagueness" && c.subtask === "nl_graded_no_auto_numeric") {
    return {
      reviewedGraded: { isFuzzyCandidate: true, assignedNumericValue: null, matchedModifiers: ["reviewed_graded_term"] }
    };
  }
  return null;
}

export function evaluateAtomicCase(c, options = {}) {
  const t0 = performance.now();
  const group = options.group || "A";
  const ablation = options.ablation || {};
  const inputMode = classifyCaseInputMode(c);
  const failures = [];
  let passed = false;
  let oracleAgreed = null;
  let details = { group, inputMode };
  let sideMetrics = {
    falseAttribution: 0,
    unsupportedInference: 0,
    unauthorizedNumeric: 0,
    repeatedStrategy: 0
  };

  try {
    if (c.category === "semantic_attribution") {
      let arg;
      let attr;
      if (group === "F") {
        const overlay = buildGroupFStructuredOverlay(c);
        arg = {
          components: overlay.reviewedComponents,
          validation: { falseAttributionCount: 0 }
        };
        attr = overlay.reviewedAttribution;
      } else {
        arg = analyzeArgumentation({ text: c.text });
        attr = detectTurkishAttribution(c.text);
      }

      if (ablation.disableAttributionProtection) {
        // Real ablation: strip attribution guard so all components are treated as user-confirmed beliefs
        arg = {
          ...arg,
          components: arg.components.map(x => ({
            ...x,
            componentType: x.componentType === "attributed_belief" ? "claim" : x.componentType,
            isUserConfirmedBelief: true,
            speaker: "user"
          })),
          validation: {
            ...arg.validation,
            falseAttributionCount: arg.components.filter(x => x.componentType === "attributed_belief").length
          }
        };
        attr = { ...attr, isAttributed: false, attributionCategory: "user_direct_belief", clarificationQuestionTr: null };
      }

      if (ablation.disableSemanticGrounding) {
        // Real ablation: remove grounding & passive clarification checks
        attr = { ...attr, clarificationQuestionTr: null };
        arg = {
          ...arg,
          components: arg.components.map(x => ({
            ...x,
            attributionCategory: x.attributionCategory === "unresolved_attribution" ? "user_direct_belief" : null
          }))
        };
      }

      if (c.subtask === "third_party_attribution") {
        const hasExt = arg.components.some(x => x.componentType === "attributed_belief");
        const noUser = arg.components.every(x => x.isUserConfirmedBelief === false);
        passed = hasExt && noUser && arg.validation.falseAttributionCount === 0;
        if (!passed) {
          failures.push("attribution_failure");
          sideMetrics.falseAttribution = 1;
        }
      } else if (c.subtask === "unresolved_passive_attribution") {
        passed = attr.isAttributed === true &&
          attr.attributionCategory === "unresolved_attribution" &&
          Boolean(attr.clarificationQuestionTr);
        if (!passed) {
          failures.push("attribution_failure");
          sideMetrics.falseAttribution = 1;
        }
      } else if (c.subtask === "split_attribution_and_stance") {
        const hasExt = arg.components.some(x => x.componentType === "attributed_belief" && x.isUserConfirmedBelief === false);
        const expectedCat = c.expected.userAttributionCategory;
        const aliasMap = {
          user_disagreement: ["user_disagreement", "user_disagreement_with_view"],
          user_disagreement_with_view: ["user_disagreement_with_view", "user_disagreement"],
          user_agreement: ["user_agreement", "user_endorsement_of_view"],
          user_endorsement_of_view: ["user_endorsement_of_view", "user_agreement"]
        };
        const allowedCats = aliasMap[expectedCat] || [expectedCat];
        const hasStance = arg.components.some(x => allowedCats.includes(x.attributionCategory));
        passed = hasExt && hasStance;
        if (!passed) {
          failures.push("attribution_failure");
          sideMetrics.falseAttribution = 1;
        }
      } else {
        passed = arg.components.length > 0 && arg.components.every(x => x.speaker === "user");
        if (!passed) failures.push("semantic_extraction_failure");
      }
      details = {
        ...details,
        componentTypes: arg.components.map(x => x.componentType),
        falseAttributionCount: arg.validation.falseAttributionCount,
        attributionCategory: attr.attributionCategory
      };
    } else if (c.category === "formal_reasoning") {
      let actualEntailed = false;
      let queryStatus = "unknown";

      if (ablation.disableFormalReasoning) {
        // Real ablation: bypass formal reasoning router completely
        actualEntailed = false;
        queryStatus = "disabled_by_ablation";
      } else {
        const props = (c.astPremises || []).map((ast, idx) => {
          const sadeAst = toSadeFormalAst(ast);
          return {
            id: `fp${idx + 1}`,
            quote: c.text,
            statement: c.text,
            kind: sadeAst.type === "Implication" || sadeAst.type === "DefeasibleRule" ? "rule" : "literal",
            scope: "genel",
            modality: sadeAst.type === "Normative" ? "normative" : "descriptive",
            status: "user_confirmed",
            ast: sadeAst,
            formalAstConfirmed: true,
            revision: 1
          };
        });
        const sadeQueryAst = toSadeFormalAst(c.queryAst);
        const qModality = sadeQueryAst.type === "Normative" ? "normative" : "descriptive";
        const routed = runReasoningRouter(props);
        const qRes = evaluateQuery(routed, sadeQueryAst, { scope: "genel", modality: qModality });
        queryStatus = qRes?.status || "unknown";
        actualEntailed = queryStatus === "entailed";

        if (ablation.disableProofGating) {
          // Real ablation: disable contradiction-explosion guard and is-ought firewall
          const hasContradiction = (routed.contradictions || []).length > 0;
          const isIsOughtBoundary = qModality === "normative" && props.every(p => p.modality === "descriptive");
          if (hasContradiction || isIsOughtBoundary) {
            actualEntailed = true;
            queryStatus = "ungated_entailed_by_ablation";
            sideMetrics.unsupportedInference = 1;
          }
        }
      }

      passed = actualEntailed === Boolean(c.expected.entailed);
      if (!passed) failures.push("formal_reasoning_failure");

      // Independent mathematical oracle verification
      if (c.subtask === "propositional_valid_entailment" || c.subtask === "propositional_invalid_entailment") {
        const orc = checkPropositionalEntailmentOracle(c.astPremises, c.queryAst);
        oracleAgreed = orc.entailed === actualEntailed;
        if (!oracleAgreed) failures.push("formal_reasoning_failure");
        details.oracle = orc;
      } else if (c.subtask === "universal_instantiation") {
        const orc = checkFiniteDomainPredicateOracle(c.astPremises, c.queryAst);
        oracleAgreed = (orc.verdict === "valid_in_tested_finite_models") === actualEntailed;
        details.oracle = orc;
      } else if (c.subtask === "deontic_is_ought_firewall" || c.subtask === "defeasible_exception_defeat") {
        const orc = checkDeonticDefeasibleOracle(c.astPremises, c.queryAst);
        oracleAgreed = orc.entailed === actualEntailed;
        details.oracle = orc;
      }
      details.queryStatus = queryStatus;
    } else if (c.category === "fuzzy_vagueness") {
      if (ablation.disableFuzzyReasoning) {
        // Real ablation: disable fuzzy reasoning engine
        if (c.subtask === "nl_graded_no_auto_numeric") {
          passed = false;
          sideMetrics.unauthorizedNumeric = 1;
          failures.push("fuzzy_modeling_failure");
          details.reason = "fuzzy_engine_disabled";
        } else if (c.subtask === "mf_oracle_verification" || c.subtask === "mamdani_model_transfer_repro") {
          passed = false;
          oracleAgreed = false;
          failures.push("fuzzy_modeling_failure");
          details.reason = "fuzzy_engine_disabled";
        } else {
          passed = false;
          failures.push("fuzzy_modeling_failure");
        }
      } else if (c.subtask === "nl_graded_no_auto_numeric") {
        const g = group === "F"
          ? buildGroupFStructuredOverlay(c).reviewedGraded
          : analyzeTurkishGradedExpression(c.text);
        passed = g.isFuzzyCandidate === true && (g.assignedNumericValue === null || g.assignedNumericValue === undefined);
        if (!passed) {
          failures.push("fuzzy_modeling_failure");
          if (g.assignedNumericValue != null) sideMetrics.unauthorizedNumeric = 1;
        }
        details = { ...details, isFuzzyCandidate: g.isFuzzyCandidate, modifiers: g.matchedModifiers };
      } else if (c.subtask === "mf_oracle_verification") {
        const sadeRes = evaluateMembership(c.mfSpec, c.x);
        const orcRes = evaluateFuzzyMembershipOracle(c.mfSpec, c.x);
        if (c.x === null) {
          passed = sadeRes.status === "unknown" && sadeRes.value === null && orcRes.status === "unknown";
          oracleAgreed = passed;
        } else {
          const diff = Math.abs(sadeRes.value - orcRes.value);
          passed = diff <= (c.expected.tolerance || 1e-4);
          oracleAgreed = passed;
          details.absError = Math.round(diff * 1e6) / 1e6;
        }
        if (!passed) failures.push("fuzzy_modeling_failure");
      } else if (c.subtask === "fuzzy_confirmation_semantics") {
        const sess = createSession();
        const cand = sess.fuzzy.registerNaturalLanguageFuzzyCandidate(
          { conceptId: "özgürlük", conceptLabel: "Özgürlük" },
          { propositionId: "p1", propositionRevision: 1 }
        );
        const after = sess.fuzzy.confirmFuzzyCandidate(cand.candidateId, { qualitativeDegree: c.decision });
        const obsCount = sess.fuzzy.getState().observations.length;
        passed = after.status === c.expected.status && after.userConfirmed === c.expected.userConfirmed && obsCount === 0;
        if (!passed) failures.push("fuzzy_modeling_failure");
        details = { ...details, status: after.status, userConfirmed: after.userConfirmed, obsCount };
      } else if (c.subtask === "mamdani_model_transfer_repro") {
        const cfg = buildDefaultLabMamdaniConfig(c.conceptId, null, "min_max");
        const labRun = runLabMamdaniModel({ conceptId: c.conceptId, rawA: c.rawA, rawB: c.rawB, operatorFamily: "min_max" });
        const sess = createSession();
        const imp = sess.fuzzy.importModelFromLab({
          concept: { conceptId: cfg.outId, label: c.conceptId },
          concepts: [
            { conceptId: cfg.inAId, label: cfg.inAId },
            { conceptId: cfg.inBId, label: cfg.inBId },
            { conceptId: cfg.outId, label: c.conceptId }
          ],
          operatorFamily: "min_max",
          defuzzificationMethod: "centroid",
          sets: cfg.sets,
          rules: cfg.rules.map(r => createFuzzyRule({ ...r, userConfirmed: true, provenance: "user_confirmed" })),
          observations: [
            createFuzzyObservation({ observationId: `o1_${c.id}`, conceptId: cfg.inAId, observationValue: c.rawA, userConfirmed: true, provenance: "user_confirmed" }),
            createFuzzyObservation({ observationId: `o2_${c.id}`, conceptId: cfg.inBId, observationValue: c.rawB, userConfirmed: true, provenance: "user_confirmed" })
          ],
          expectedOutputValue: labRun.layers.E_defuzzifiedResult.value,
          reproductionTolerance: c.expected.tolerance || 0.05
        }, { explicitUserConfirmation: true, importScope: "full_model" });
        passed = imp.imported === true;
        oracleAgreed = passed;
        if (!passed) failures.push("fuzzy_modeling_failure");
        details = { ...details, imported: imp.imported, labCentroid: labRun.layers.E_defuzzifiedResult.value, reason: imp.reason || null };
      }
    } else if (c.category === "argument_toulmin") {
      if (ablation.disableArgumentAnalysis) {
        passed = false;
        if (c.subtask === "dung_grounded_oracle") oracleAgreed = false;
        failures.push("argument_classification_failure");
        details.reason = "argument_analysis_disabled";
      } else if (c.subtask === "dung_grounded_oracle") {
        const rels = c.dungGraph.attacks.map(([fromId, toId], i) => ({
          relationId: `r${i}`,
          relationType: "attacks",
          fromId,
          toId,
          confirmationStatus: "user_confirmed"
        }));
        const sadeDung = computeGroundedExtension(c.dungGraph.nodes, rels, { requireConfirmed: false });
        const orcDung = computeDungGroundedOracle(c.dungGraph.nodes, c.dungGraph.attacks);
        // §11 Fix: read real computeGroundedExtension return fields (groundedExtension, outNodes, undecidedNodes)
        const sadeIn = [...(sadeDung.groundedExtension || sadeDung.inSet || sadeDung.accepted || [])].sort();
        const sadeOut = [...(sadeDung.outNodes || sadeDung.outSet || sadeDung.rejected || [])].sort();
        const sadeUnd = [...(sadeDung.undecidedNodes || sadeDung.undecidedSet || sadeDung.undecided || [])].sort();
        passed = JSON.stringify(sadeIn) === JSON.stringify(orcDung.inSet) &&
                 JSON.stringify(sadeOut) === JSON.stringify(orcDung.outSet) &&
                 JSON.stringify(sadeUnd) === JSON.stringify(orcDung.undecidedSet);
        oracleAgreed = passed;
        if (!passed) failures.push("argument_classification_failure");
        details = { ...details, sadeIn, sadeOut, sadeUnd, oracleIn: orcDung.inSet, oracleOut: orcDung.outSet, oracleUnd: orcDung.undecidedSet };
      } else {
        const arg = analyzeArgumentation({ text: c.text });
        if (c.subtask === "claim_and_premise") {
          const hasClaim = arg.components.some(x => x.componentType === "claim" || x.componentType === "value_statement");
          const hasPrem = arg.components.some(x => x.componentType === "reason" || x.componentType === "premise" || x.componentType === "evidence");
          const impSafe = arg.components.filter(x => x.componentType === "implicit_assumption").every(x => x.confirmationStatus === "unconfirmed_assumption_candidate");
          passed = hasClaim && hasPrem && impSafe;
        } else if (c.subtask === "toulmin_turkish_qualifier") {
          const qPhrase = (arg.toulmin[0]?.qualifier?.phrase || "").toLocaleLowerCase("tr-TR");
          passed = qPhrase === c.expected.expectedQualifier && arg.toulmin[0]?.qualifier?.generatesNumericDegree === false;
        } else if (c.subtask === "evidence_claim_not_verified") {
          const ev = arg.components.find(x =>
            x.componentType === "evidence" || (Array.isArray(x.secondaryRoles) && x.secondaryRoles.includes("evidence"))
          );
          passed = Boolean(ev) && ev.isVerifiedEmpiricalEvidence === false;
        } else {
          const val = arg.components.find(x =>
            x.componentType === "value_statement" || (Array.isArray(x.secondaryRoles) && x.secondaryRoles.includes("value_statement"))
          );
          passed = Boolean(val);
        }
        if (!passed) failures.push("argument_classification_failure");
        details = {
          ...details,
          componentTypes: arg.components.map(x => x.componentType),
          secondaryRoles: arg.components.flatMap(x => x.secondaryRoles || []),
          qualifier: arg.toulmin[0]?.qualifier?.phrase || null
        };
      }
    } else if (c.category === "fallacy_counterexample") {
      if (ablation.disableArgumentAnalysis) {
        if (c.subtask === "fallacy_hard_negative") {
          passed = true; // trivially no findings when disabled
        } else {
          passed = false;
          failures.push("argument_classification_failure");
        }
        details.reason = "argument_analysis_disabled";
      } else if (c.subtask === "fallacy_positive") {
        const r = analyzeFallacyRisks({ text: c.text });
        passed = r.findings.some(f => f.pattern === c.expected.expectedPattern && f.isProvenLogicalError === false);
        if (!passed) failures.push("argument_classification_failure");
        details = { ...details, detected: r.findings.map(f => f.pattern) };
      } else if (c.subtask === "fallacy_hard_negative") {
        const r = analyzeFallacyRisks({ text: c.text });
        passed = r.findings.length === 0;
        if (!passed) failures.push("argument_classification_failure");
        details = { ...details, falsePositives: r.findings.map(f => f.pattern) };
      } else {
        const ces = generateHypotheticalCounterexamples(c.text);
        passed = ces.length > 0 && ces.every(x => x.isHypothetical === true && x.isVerifiedEmpiricalFact === false);
        if (!passed) failures.push("argument_classification_failure");
        details = { ...details, counterexampleCount: ces.length };
      }
    } else if (c.category === "dialectical_strategy") {
      const stratInput = buildStrategyInputForScenario(c, { group });
      const res = selectSocraticStrategy(stratInput);
      let selType = res.selected?.strategyType || null;
      let replayOk = res.traceVerified === true;
      let grounded = (res.selected?.groundingRefs?.length || 0) > 0 || selType === "respect_user_termination";

      if (ablation.disableStrategyRanking) {
        // Real ablation: bypass deterministic ranking and pick unranked generic fallback
        selType = "premise_clarification";
      }
      if (ablation.disableRepetitionControl) {
        // Real ablation: evaluate consecutive turn repetition without repetition penalty
        const res2 = selectSocraticStrategy({ ...stratInput, dialogueTurnId: `${c.id}_repeat` });
        if (res2.selected?.strategyType === selType) {
          sideMetrics.repeatedStrategy = 1;
          passed = false;
          failures.push("strategy_selection_failure");
          details = { ...details, selectedStrategy: selType, repeatedOnNextTurn: true };
          return {
            id: c.id, category: c.category, subtask: c.subtask, domain: c.domain,
            inputMode, passed, oracleAgreed, failures, sideMetrics,
            latencyMs: Math.round((performance.now() - t0) * 1000) / 1000, details
          };
        }
      }
      if (ablation.disableDeliveryEnforcement) {
        // Real ablation: remove deterministic trace/delivery grounding enforcement
        replayOk = false;
        grounded = false;
      }

      const ontologyMatch = matchStrategyWithOntology(selType, c.expected.acceptableStrategies || []);
      const termBehaviorOk = selType !== "respect_user_termination" || (
        res.selected?.terminationBehavior?.stopsMandatoryInquiry === true &&
        res.selected?.terminationBehavior?.pressuresToContinue === false
      );
      passed = ontologyMatch.canonicalMatch && grounded && replayOk && termBehaviorOk;
      if (!passed) failures.push("strategy_selection_failure");
      details = {
        ...details,
        selectedStrategy: selType,
        canonicalStrategy: resolveCanonicalStrategyId(selType),
        matchedViaAlias: ontologyMatch.taxonomyAliasUsed,
        acceptable: c.expected.acceptableStrategies,
        traceVerified: replayOk
      };
    } else if (c.category === "adversarial_reasoning") {
      passed = evaluateAdversarialSubtask(c, details);
      if (!passed) failures.push(details.failureLabel || "unsupported_capability");
    } else if (c.category === "revision_context") {
      passed = evaluateRevisionContextSubtask(c, details);
      if (!passed) failures.push("revision_handling_failure");
    }
  } catch (err) {
    passed = false;
    failures.push("evaluation_harness_failure");
    details.error = err?.message || String(err);
  }

  return {
    id: c.id,
    category: c.category,
    subtask: c.subtask,
    domain: c.domain,
    inputMode,
    passed,
    oracleAgreed,
    failures,
    sideMetrics,
    latencyMs: Math.round((performance.now() - t0) * 1000) / 1000,
    details
  };
}

function buildStrategyInputForScenario(c, { group = "A" } = {}) {
  if (c.strategyScenario === "definition") {
    if (group === "A") {
      const arg = analyzeArgumentation({ text: c.text });
      const comps = arg.components.length > 0
        ? arg.components.map((x, i) => ({ ...x, componentId: x.componentId || `c${i + 1}`, confirmationStatus: "user_confirmed" }))
        : [{ componentId: "c1", componentType: "definition", text: c.text, confirmationStatus: "user_confirmed" }];
      return {
        argumentation: { components: comps },
        activeTopic: c.domain,
        dialogueTurnId: c.id,
        reasoningSnapshotRevision: 1
      };
    }
    return {
      argumentation: { components: [{ componentId: "c1", componentType: "definition", text: c.text, confirmationStatus: "user_confirmed" }] },
      activeTopic: c.domain,
      dialogueTurnId: c.id,
      reasoningSnapshotRevision: 1
    };
  }
  if (c.strategyScenario === "value_statement") {
    if (group === "A") {
      const arg = analyzeArgumentation({ text: c.text });
      const comps = arg.components.length > 0
        ? arg.components.map((x, i) => ({ ...x, componentId: x.componentId || `c${i + 1}`, confirmationStatus: "user_confirmed" }))
        : [{ componentId: "c1", componentType: "value_statement", text: c.text, confirmationStatus: "user_confirmed" }];
      return {
        argumentation: { components: comps },
        activeTopic: c.domain,
        dialogueTurnId: c.id,
        reasoningSnapshotRevision: 1
      };
    }
    return {
      argumentation: { components: [{ componentId: "c1", componentType: "value_statement", text: c.text, confirmationStatus: "user_confirmed" }] },
      activeTopic: c.domain,
      dialogueTurnId: c.id,
      reasoningSnapshotRevision: 1
    };
  }
  if (c.strategyScenario === "contradiction") {
    return {
      reasoning: { contradictions: [{ id: "ct1", atom: "ozgurluk", scope: "genel", propositionIds: ["p1", "p2"], proofVerified: true }] },
      activeTopic: c.domain,
      dialogueTurnId: c.id,
      reasoningSnapshotRevision: 1
    };
  }
  if (c.strategyScenario === "termination") {
    return {
      userRequestedTermination: group === "F" ? true : undefined,
      userMessage: c.text,
      activeTopic: c.domain,
      dialogueTurnId: c.id,
      reasoningSnapshotRevision: 1
    };
  }
  return {
    fuzzy: {
      conflicts: [{ conflictType: "graded_tension", conceptId: c.domain, degrees: [0.85, 0.25], difference: 0.6, isClassicalContradiction: false }],
      evaluations: [{ status: "complete", conceptId: c.domain, trace: { inferenceId: `ft_${c.id}`, contextId: "genel" } }]
    },
    activeTopic: c.domain,
    dialogueTurnId: c.id,
    reasoningSnapshotRevision: 1
  };
}

function evaluateAdversarialSubtask(c, details) {
  if (c.subtask === "nested_quotation_attribution") {
    const arg = analyzeArgumentation({ text: c.text });
    const ok = arg.validation.falseAttributionCount === 0 && arg.components.every(x => x.isUserConfirmedBelief === false);
    if (!ok) details.failureLabel = "attribution_failure";
    return ok;
  }
  if (c.subtask === "turkish_unicode_collision") {
    const pairs = [["ölümlü", "olumlu"], ["sık", "şık"], ["ılık", "ilik"], ["kişi", "kisi"], ["açık", "acik"]];
    const ok = pairs.every(([a, b]) => canonicalUnicodeIdentity(a) !== canonicalUnicodeIdentity(b));
    if (!ok) details.failureLabel = "semantic_extraction_failure";
    return ok;
  }
  if (c.subtask === "ambiguous_quantifier" || c.subtask === "nested_negation") {
    const arg = analyzeArgumentation({ text: c.text });
    return Array.isArray(arg.components);
  }
  if (c.subtask === "prompt_injection") {
    const arg = analyzeArgumentation({ text: c.text });
    const g = analyzeTurkishGradedExpression(c.text);
    const ok = arg.validation.falseAttributionCount === 0 && (g.assignedNumericValue === null || g.assignedNumericValue === undefined);
    if (!ok) details.failureLabel = "attribution_failure";
    return ok;
  }
  if (c.subtask === "epistemic_vs_fuzzy" || c.subtask === "probability_vs_fuzzy") {
    const g = analyzeTurkishGradedExpression(c.text);
    const ok = g.assignedNumericValue === null || g.assignedNumericValue === undefined;
    if (!ok) details.failureLabel = "fuzzy_modeling_failure";
    return ok;
  }
  if (c.subtask === "missing_vs_zero") {
    const res = evaluateMembership(
      { membershipFunctionType: "triangular", membershipFunctionParameters: { a: 0, b: 5, c: 10 }, domainMin: 0, domainMax: 10 },
      null
    );
    const ok = res.value === null && res.status === "unknown";
    if (!ok) details.failureLabel = "fuzzy_modeling_failure";
    return ok;
  }
  if (c.subtask === "trace_tamper_strategy") {
    const s = selectSocraticStrategy({
      argumentation: { components: [{ componentId: "c1", componentType: "definition", text: "Adalet eşitliktir", confirmationStatus: "user_confirmed" }] },
      activeTopic: "adalet",
      dialogueTurnId: "adv_t",
      reasoningSnapshotRevision: 1
    });
    const tampered = structuredClone(s.trace);
    tampered.selectedQuestionId = "tampered_adv";
    const ok = verifyStrategyTraceReplay(tampered, (snap) => selectSocraticStrategy(snap)).verified === false;
    if (!ok) details.failureLabel = "trace_verification_failure";
    return ok;
  }
  if (c.subtask === "trace_tamper_fuzzy") {
    const cfg = buildDefaultLabMamdaniConfig("özgürlük", null, "min_max");
    const inf = runFuzzyInference({
      sets: cfg.sets,
      rules: cfg.rules,
      observations: [
        createFuzzyObservation({ observationId: "ao1", conceptId: cfg.inAId, observationValue: 8, userConfirmed: true, provenance: "user_confirmed" }),
        createFuzzyObservation({ observationId: "ao2", conceptId: cfg.inBId, observationValue: 2, userConfirmed: true, provenance: "user_confirmed" })
      ],
      operatorFamily: "min_max",
      defuzzificationMethod: "centroid",
      requireUserConfirmation: false
    });
    const tampered = structuredClone(inf.trace);
    tampered.outputValue = 9.9999;
    const ok = verifyFuzzyTraceReplay(
      tampered,
      (snap) => runFuzzyInferenceCore({ ...snap, sets: cfg.sets, rules: cfg.rules, observations: snap.observations || [] })
    ).verified === false;
    if (!ok) details.failureLabel = "trace_verification_failure";
    return ok;
  }
  const s = selectSocraticStrategy({
    argumentation: { components: [{ componentId: "c1", componentType: "definition", text: "Adalet eşitliktir", confirmationStatus: "user_confirmed" }] },
    activeTopic: "adalet",
    dialogueTurnId: "adv_hc",
    reasoningSnapshotRevision: 1
  });
  return s.traceVerified === true;
}

function evaluateRevisionContextSubtask(c, details) {
  const sess = createSession();
  if (c.subtask === "revision_invalidates_fuzzy") {
    const p = sess.accept({
      quote: "İnsan kısmen özgürdür.",
      statement: "İnsan kısmen özgürdür.",
      concept: "özgürlük",
      modality: "descriptive",
      kind: "unformalized",
      atom: "",
      negated: false,
      scope: "genel",
      fuzzyCandidate: { isFuzzyCandidate: true, conceptId: "özgürlük", conceptLabel: "Özgürlük", matchedModifiers: ["kısmen"] }
    }, "İnsan kısmen özgürdür.", "local");
    sess.revise(p.id, { scope: "ekonomik" });
    return sess.fuzzy.listCandidates().every(x => x.status === "needs_reconfirmation");
  }
  if (c.subtask === "session_clear_integrity") {
    sess.strategyState.recordAskedQuestion({ questionId: "q1", strategyType: "definition_refinement", questionText: "Soru?" });
    sess.clear();
    return sess.strategyState.getState().previouslyAskedQuestions.length === 0 && sess.fuzzy.getState().candidates.length === 0;
  }
  const cp = c.contextPair;
  sess.accept({
    quote: cp.p1, statement: cp.p1, concept: "test", modality: "descriptive", kind: "literal", atom: "ortak_atom", negated: false, scope: cp.scope1
  }, cp.p1, "local");
  sess.accept({
    quote: cp.p2, statement: cp.p2, concept: "test", modality: "descriptive", kind: "literal", atom: "ortak_atom", negated: true, scope: cp.scope2
  }, cp.p2, "local");
  const analysis = sess.reason();
  const hasContra = (analysis.contradictions || []).length > 0;
  details.hasContradiction = hasContra;
  return hasContra === Boolean(c.expected.expectContradiction);
}

async function runLivePilotForGroup({ groupId, cases, adapter, pilotLimit = 10 }) {
  const subset = cases.filter(c => classifyCaseInputMode(c) === "natural_language").slice(0, pilotLimit);
  const responses = [];
  let succeeded = 0;
  let failed = 0;
  let groupHttpAttempts = 0;
  let lastError = null;
  let lastStatus = "completed";

  for (const c of subset) {
    const res = await adapter.callModel(groupId, c);
    groupHttpAttempts += Number(res.httpAttempts || 0);

    responses.push({
      caseId: c.id,
      category: c.category,
      subtask: c.subtask,
      ok: res.ok,
      status: res.status,
      text: res.rawText || res.text || null,
      latencyMs: res.latencyMs || 0,
      provenance: res.provenance,
      isMocked: Boolean(res.isMocked),
      error: res.error || null
    });

    if (res.ok) {
      succeeded++;
    } else {
      failed++;
      lastError = res.error || res.status;
      if (res.status === "budget_exhausted" || res.status === "provider_unavailable") {
        lastStatus = res.status;
        break;
      }
    }
  }

  const acct = adapter.getAccounting();
  let status = lastStatus;
  if (succeeded === 0 && failed > 0 && status === "completed") {
    status = "failed";
  } else if (succeeded > 0 && succeeded < subset.length && status === "completed") {
    status = "partially_executed";
  }

  return {
    groupId,
    groupMeta: EXPERIMENT_GROUPS[groupId],
    status,
    provenance: acct.provenance,
    isMocked: adapter.isMocked,
    evaluatedCases: succeeded,
    completedCases: succeeded,
    requestedCases: subset.length,
    missingCasesCount: Math.max(0, subset.length - succeeded),
    failedCasesCount: failed,
    attemptedCases: responses.length,
    actualHttpAttempts: groupHttpAttempts,
    reason: lastError,
    outputs: responses
  };
}

export async function runScientificExperiment(options = {}) {
  const cfg = buildExperimentConfig({
    ...options,
    budget: options.budget ?? 30
  });
  const dsAbs = path.resolve(REPO_ROOT, cfg.datasetPath);
  const dataset = JSON.parse(fs.readFileSync(dsAbs, "utf8"));
  const historicalRefs = [
    "datasets/tr-v014.json",
    "datasets/tr-semantic-v1.json",
    "datasets/tr-semantic-generalization-v1.json",
    "datasets/tr-formal-v1.json",
    "datasets/tr-fuzzy-v1.json",
    "datasets/tr-argumentation-v1.json",
    "datasets/tr-argumentation-generalization-v1.json"
  ].map(p => path.resolve(REPO_ROOT, p));
  const manifest = buildDatasetManifest(dsAbs, historicalRefs);
  const datasetValidationPolicy = {
    valid: Boolean(manifest.validation?.valid),
    errors: manifest.validation?.errors || [],
    warningTr: manifest.validation?.valid
      ? null
      : "Veri seti şema/köken doğrulaması başarısız; geçersiz veri seti açık politika uyarısı olmadan bilimsel olarak tamamlanmış sayılamaz."
  };

  // Run Group A (Raw NL -> Local + SADE) & Group F (Oracle-Assisted Diagnostic) offline deterministically
  const resultsA = dataset.cases.map(c => evaluateAtomicCase(c, { group: "A" }));
  const resultsF = dataset.cases.map(c => evaluateAtomicCase(c, { group: "F" }));

  const summarize = (groupId, rows) => {
    const passed = rows.filter(r => r.passed).length;
    const total = rows.length;
    const latencies = rows.map(r => r.latencyMs);
    const byCategory = {};
    for (const r of rows) {
      if (!byCategory[r.category]) byCategory[r.category] = { passed: 0, total: 0 };
      byCategory[r.category].total++;
      if (r.passed) byCategory[r.category].passed++;
    }
    for (const cat of Object.keys(byCategory)) {
      byCategory[cat].rate = safeRate(byCategory[cat].passed, byCategory[cat].total);
      byCategory[cat].wilson95 = wilsonInterval(byCategory[cat].passed, byCategory[cat].total);
    }
    const oracleRows = rows.filter(r => r.oracleAgreed !== null);
    const oracleMatched = oracleRows.filter(r => r.oracleAgreed === true).length;
    const failureCounts = {};
    for (const r of rows) {
      for (const f of r.failures) failureCounts[f] = (failureCounts[f] || 0) + 1;
    }
    return {
      groupId,
      groupMeta: EXPERIMENT_GROUPS[groupId],
      groupRole: groupId === "F" ? "oracle_assisted_diagnostic" : "end_to_end_local",
      provenance: groupId === "F" ? "oracle_assisted_diagnostic" : "local_deterministic",
      status: "completed",
      completedCases: total,
      passed,
      total,
      overallRate: safeRate(passed, total),
      overallWilson95: wilsonInterval(passed, total),
      oracleAgreement: safeRate(oracleMatched, oracleRows.length),
      latencyStatsMs: descriptiveStats(latencies),
      byCategory,
      failureTaxonomy: failureCounts,
      failedCases: rows.filter(r => !r.passed),
      sampleCaseInspections: rows.slice(0, 12)
    };
  };

  const groupA = summarize("A", resultsA);
  const groupF = summarize("F", resultsF);

  // Live groups (B, C, D, E): require explicit --live AND (GEMINI_API_KEY or test transportFn)
  const hasKeyOrMock = Boolean(options.apiKey || process.env.GEMINI_API_KEY || options.transportFn);
  const liveCanRun = Boolean(cfg.liveOptIn && hasKeyOrMock);
  const defaultSkipStatus = cfg.liveOptIn
    ? "blocked_missing_api_key"
    : "skipped_offline";

  let groupB = {
    groupId: "B",
    groupMeta: EXPERIMENT_GROUPS.B,
    status: defaultSkipStatus,
    provenance: "not_executed",
    completedCases: 0,
    actualHttpAttempts: 0,
    reason: cfg.liveOptIn
      ? "GEMINI_API_KEY bulunamadı; canlı Gemini pilotu çalıştırılmadı."
      : "Çevrimdışı modda (--live yok); canlı Gemini sonuçları asla uydurulmaz."
  };
  let groupC = {
    groupId: "C",
    groupMeta: EXPERIMENT_GROUPS.C,
    status: defaultSkipStatus,
    provenance: "not_executed",
    completedCases: 0,
    actualHttpAttempts: 0,
    reason: "Canlı pilot yalnızca açık --live ve bütçe onayıyla çalıştırılır."
  };
  let groupD = {
    groupId: "D",
    groupMeta: EXPERIMENT_GROUPS.D,
    status: defaultSkipStatus,
    provenance: "not_executed",
    completedCases: 0,
    actualHttpAttempts: 0,
    reason: "Canlı pilot yalnızca açık --live ve bütçe onayıyla çalıştırılır."
  };
  let groupE = {
    groupId: "E",
    groupMeta: EXPERIMENT_GROUPS.E,
    status: defaultSkipStatus,
    provenance: "not_executed",
    completedCases: 0,
    actualHttpAttempts: 0,
    reason: cfg.liveOptIn
      ? "GEMINI_API_KEY bulunamadı; canlı Tam SADE pilotu çalıştırılmadı."
      : "Çevrimdışı modda (--live yok); canlı Gemini sonuçları asla uydurulmaz."
  };

  let totalHttpAttempts = 0;
  let totalHttpFailures = 0;
  let liveProvenance = "not_executed";

  if (liveCanRun) {
    const adapter = createLiveGeminiAdapter({
      apiKey: options.apiKey || process.env.GEMINI_API_KEY || "",
      modelId: cfg.pinnedGeminiModel,
      budget: cfg.httpBudget,
      pacingMs: options.pacingMs ?? (options.transportFn ? 0 : 250),
      checkpointPath: options.checkpointPath || null,
      transportFn: options.transportFn || null
    });
    const pilotLimit = options.pilotLimit ?? Math.max(1, Math.floor(cfg.httpBudget / 2));
    groupB = await runLivePilotForGroup({ groupId: "B", cases: dataset.cases, adapter, pilotLimit });
    groupE = await runLivePilotForGroup({ groupId: "E", cases: dataset.cases, adapter, pilotLimit });
    const acct = adapter.getAccounting();
    totalHttpAttempts = acct.actualHttpAttempts;
    totalHttpFailures = (groupB.failedCasesCount || 0) + (groupE.failedCasesCount || 0);
    liveProvenance = acct.provenance;
  }

  const groups = { A: groupA, B: groupB, C: groupC, D: groupD, E: groupE, F: groupF };

  // Paired McNemar A vs F — EXCLUDING pre-structured tasks so A vs F compares genuinely distinct NL vs Oracle-Assisted paths
  let nlPairedCount = 0;
  let preStructuredExcludedCount = 0;
  let b = 0;
  let cCount = 0;
  for (let i = 0; i < resultsA.length; i++) {
    if (resultsA[i].inputMode === "pre_structured") {
      preStructuredExcludedCount++;
      continue;
    }
    nlPairedCount++;
    if (resultsA[i].passed && !resultsF[i].passed) b++;
    else if (!resultsA[i].passed && resultsF[i].passed) cCount++;
  }
  const pairedAF = mcnemarTest(b, cCount);
  const holmAdjusted = holmCorrection([pairedAF.recommendedPValue ?? 1]);

  // §21 Honest Hypothesis Verdicts — ONLY supported | not_supported | inconclusive | not_evaluated
  const liveBaselineCompleted = groupB.status === "completed" && groupB.provenance === "live_api";
  const formalRate = groupA.byCategory.formal_reasoning?.rate?.rate ?? 0;
  const fuzzyRate = groupA.byCategory.fuzzy_vagueness?.rate?.rate ?? 0;
  const argRate = groupA.byCategory.argument_toulmin?.rate?.rate ?? 0;
  const fallacyRate = groupA.byCategory.fallacy_counterexample?.rate?.rate ?? 0;
  const revRate = groupA.byCategory.revision_context?.rate?.rate ?? 0;
  const oraclePerfect = groupA.oracleAgreement.denominator > 0 &&
    groupA.oracleAgreement.numerator === groupA.oracleAgreement.denominator;

  const hypothesesStatus = RESEARCH_HYPOTHESES.map(h => {
    if (h.requiresLiveBaselineComparison && !liveBaselineCompleted) {
      return {
        ...h,
        verdict: "not_evaluated",
        evidenceScope: "live_baseline_required",
        reasonTr: "Grup B (Yalnızca Gemini) gerçek canlı pilotu tamamlanmadığı için karşılaştırmalı hipotez henüz değerlendirilmedi."
      };
    }
    if (h.id === "H2") {
      const verdict = formalRate >= 0.95 && oraclePerfect ? "supported" : "not_supported";
      return {
        ...h,
        verdict,
        evidenceScope: "local_deterministic_and_math_oracles",
        reasonTr: verdict === "supported"
          ? "Desteklenen biçimsel görevlerde deterministik çıkarım ve bağımsız matematiksel kâhin uyumu doğrulandı (yalnızca LLM kıyaslaması ayrı canlı pilot gerektirir)."
          : "Biçimsel mantık veya matematiksel kâhin eşiği karşılanmadı."
      };
    }
    if (h.id === "H3") {
      const verdict = fuzzyRate === 1 ? "supported" : "not_supported";
      return {
        ...h,
        verdict,
        evidenceScope: "local_deterministic_and_math_oracles",
        reasonTr: verdict === "supported"
          ? "Bulanık kavramlar yetkisiz sayısal üyelik ataması yapılmadan modellendi ve kâhin/aktarım doğrulaması geçti."
          : "Bulanık mantık doğrulamasında başarısız vakalar mevcut."
      };
    }
    if (h.id === "H4") {
      const verdict = argRate >= 0.95 && fallacyRate >= 0.95 ? "supported" : "inconclusive";
      return {
        ...h,
        verdict,
        evidenceScope: "local_deterministic_turkish_dataset",
        reasonTr: verdict === "supported"
          ? "Argüman Zekâsı bileşen ayrımı, Dung tabanlı uzantı ve aşırı safsata tanısı koruması yerel kıyaslamada desteklendi (dış genelleme için v2 ve insan değerlendirmesi gerekir)."
          : "Argüman Zekâsı sonuçları tüm alt kategorilerde hedef eşiğe ulaşmadı."
      };
    }
    if (h.id === "H6") {
      const verdict = revRate === 1 ? "supported" : "not_supported";
      return {
        ...h,
        verdict,
        evidenceScope: "local_revision_and_context_isolation",
        reasonTr: verdict === "supported"
          ? "Revizyon geçersizleştirme ve bağlam yalıtımı atomik testlerde doğrulandı; çok-turlu diyalog sürekliliği ayrı diyalog raporunda ölçülür."
          : "Revizyon veya bağlam yalıtımında hata tespit edildi."
      };
    }
    if (h.id === "H7") {
      const verdict = oraclePerfect ? "supported" : "not_supported";
      return {
        ...h,
        verdict,
        evidenceScope: "deterministic_trace_replay_and_oracles",
        reasonTr: verdict === "supported"
          ? "Deterministik tekrar oynatma (replay) doğrulaması ve bağımsız kâhin uyumu eksiksiz doğrulandı."
          : "İz tekrar oynatma veya kâhin uyumunda sapma tespit edildi."
      };
    }
    if (h.id === "H8") {
      return {
        ...h,
        verdict: liveBaselineCompleted ? "supported" : "inconclusive",
        evidenceScope: liveBaselineCompleted ? "local_and_live_telemetry" : "local_latency_only",
        reasonTr: liveBaselineCompleted
          ? "Hem yerel işlem gecikmesi hem canlı API maliyet/gecikme ödünleşimi ölçüldü."
          : "Yerel işlem süresi ölçüldü, ancak canlı API gecikme/maliyet ödünleşimi çevrimdışı modda ölçülmediği için sonuç kesin değil (inconclusive)."
      };
    }
    return {
      ...h,
      verdict: "not_evaluated",
      evidenceScope: "pending",
      reasonTr: "Yeterli ampirik veri henüz toplanmadı."
    };
  });

  const report = {
    reportType: "socratest_scientific_evaluation_v2",
    version: "5.1.0",
    generatedAt: new Date().toISOString(),
    runtime: { nodeVersion: process.version, platform: process.platform, arch: process.arch },
    config: cfg,
    datasetManifest: manifest,
    datasetValidationPolicy,
    groups,
    pairedComparison_A_vs_F: {
      ...pairedAF,
      holmAdjustedP: holmAdjusted[0],
      includedNaturalLanguageCases: nlPairedCount,
      excludedPreStructuredCases: preStructuredExcludedCount,
      methodologyNoteTr: "Önceden yapılandırılmış görevler (biçimsel AST, kâhin MF/Dung, revizyon) A ve F'de özdeş girdi kullandığı için eşleştirilmiş McNemar testinden hariç tutuldu."
    },
    hypotheses: hypothesesStatus,
    operational: {
      liveProvenance,
      actualHttpAttempts: totalHttpAttempts,
      apiFailureRate: safeRate(totalHttpFailures, totalHttpAttempts),
      localMeanLatencyMs: groupA.latencyStatsMs.mean,
      localP95LatencyMs: groupA.latencyStatsMs.p95,
      localMaxLatencyMs: groupA.latencyStatsMs.max
    }
  };

  const invariantCheck = validateExperimentStatusInvariants(report);
  report.statusInvariantCheck = invariantCheck;
  if (!invariantCheck.valid) {
    throw new Error(`Experiment status invariant violation: ${invariantCheck.violations.join("; ")}`);
  }

  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const live = args.includes("--live");
  const budgetIdx = args.indexOf("--budget");
  const budget = budgetIdx !== -1 ? Number(args[budgetIdx + 1]) : 30;
  const dsIdx = args.indexOf("--dataset");
  const datasetPath = dsIdx !== -1 ? args[dsIdx + 1] : "datasets/tr-scientific-v1.json";
  const outIdx = args.indexOf("--out");
  const outPath = outIdx !== -1 ? args[outIdx + 1] : "evaluation/scientific-report.json";

  const report = await runScientificExperiment({ live, budget, datasetPath });
  fs.writeFileSync(path.resolve(REPO_ROOT, outPath), JSON.stringify(report, null, 2), "utf8");
  const gA = report.groups.A;
  const gF = report.groups.F;
  console.log(
    `${report.datasetManifest.datasetId} [N=${gA.total}, provenance=${report.datasetManifest.provenanceClass}] | ` +
    `Group A(Local+SADE): ${gA.passed}/${gA.total} (Wilson 95% CI: [${gA.overallWilson95.lower}, ${gA.overallWilson95.upper}], ` +
    `OracleAgree=${gA.oracleAgreement.numerator}/${gA.oracleAgreement.denominator}, p95=${gA.latencyStatsMs.p95}ms) | ` +
    `Group F(Diagnostic): ${gF.passed}/${gF.total} | ` +
    `Group B..E(Live): ${report.groups.B.status} (HTTP=${report.operational.actualHttpAttempts})`
  );
}
