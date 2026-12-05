/**
 * Socratest Sprint 04 — Grounded Question Candidate Generator
 *
 * Generates bounded, grounded QuestionCandidate records from verified findings:
 * - Attribution / third-party clarification (safety tier 1)
 * - Quantifier / scope / concept ambiguity (safety tier 2)
 * - Fuzzy candidates, graded tension & threshold clarification (tier 2/3)
 * - Toulmin missing grounds, implicit warrant verification, rebuttal/exception (tier 3)
 * - Verified formal contradictions / formal errors (tier 4 — ONLY over verified proofs & confirmed beliefs)
 * - Counterexamples & argumentation scheme critical questions (tier 5)
 * - Reflective synthesis (tier 6)
 */
import { STRATEGY_LIMITS, createQuestionCandidate } from "./model.js";
import { getPlainUserExplanationTr } from "./question-templates.js";

export function generateQuestionCandidates(input = {}) {
  const candidates = [];
  let seq = 0;

  const argAnalysis = input.argumentation || {};
  const reasoning = input.reasoning || {};
  const fuzzy = input.fuzzy || reasoning.fuzzy || {};
  const propositions = Array.isArray(input.propositions) ? input.propositions : [];
  const activeTopic = input.activeTopic || "";

  const pushCand = (data) => {
    if (candidates.length >= STRATEGY_LIMITS.MAX_QUESTION_CANDIDATES) return;
    seq += 1;
    candidates.push(createQuestionCandidate({
      index: seq,
      plainUserExplanationTr: getPlainUserExplanationTr(data.strategyType),
      ...data
    }));
  };

  // 1. Third-party attributed beliefs -> clarify user's own stance (NEVER attribute external view)
  const attributedComps = (argAnalysis.components || []).filter(c => c.componentType === "attributed_belief" || (c.speaker && c.speaker !== "user"));
  for (const ac of attributedComps.slice(0, 2)) {
    if (ac.componentType === "assumption") continue;
    pushCand({
      questionId: `q_attr_${ac.componentId}`,
      strategyType: "premise_clarification",
      targetArgumentId: ac.componentId,
      targetFindingIds: [`attr_${ac.componentId}`],
      templateId: "tpl_attribution_clarify",
      questionText: `Az önce aktardığın bu görüşü (${ac.attribution !== "third_party" ? ac.attribution : "başkalarının görüşü"}) sen de benimsiyor musun, yoksa yalnızca bir bakış açısı olarak mı paylaşıyorsun?`,
      rationale: "Üçüncü tarafa atfedilen bir görüşün kullanıcıya ait inanç olarak yanlış işlenmesini önlemek için açıklık gerekiyor.",
      groundingRefs: [{ type: "component", id: ac.componentId, quote: ac.text }],
      contextId: ac.context || "genel",
      priorityFeatures: {
        relevance: 0.95,
        grounding: 1.0,
        unresolvedIssueImportance: 0.98,
        logicalDependency: 0.95,
        clarificationNeed: 0.98,
        heuristicClarificationUtility: 0.92,
        dialogueContinuity: 0.85,
        novelty: 0.9,
        answerability: 0.95,
        cognitiveLoad: 0.2,
        leadingQuestionRisk: 0.05
      }
    });
  }

  // 2. Quantifier / scope ambiguity or unconfirmed AST
  const unconfirmedAstProps = propositions.filter(p => p.astReconfirmationRequired || p.scope === "belirsiz");
  for (const p of unconfirmedAstProps.slice(0, 2)) {
    pushCand({
      questionId: `q_scope_${p.id}`,
      strategyType: p.quantifier === "ambiguous" ? "quantifier_clarification" : "scope_clarification",
      targetPropositionIds: [p.id],
      targetFindingIds: [`scope_${p.id}`],
      templateId: "tpl_scope_clarify",
      questionText: `"${p.quote || p.statement}" düşüncen bütün durumlar için mi geçerli, yoksa belirli bir bağlam veya koşul için mi geçerli?`,
      rationale: "Kapsam veya niceleyici belirsizliği giderilmeden kesin mantıksal çıkarım yapılması güvenli değil.",
      groundingRefs: [{ type: "proposition", id: p.id, quote: p.quote || p.statement }],
      contextId: p.scope || "genel",
      priorityFeatures: {
        relevance: 0.9,
        grounding: 1.0,
        unresolvedIssueImportance: 0.92,
        logicalDependency: 0.92,
        clarificationNeed: 0.95,
        heuristicClarificationUtility: 0.88,
        dialogueContinuity: 0.85,
        novelty: 0.85,
        answerability: 0.92,
        cognitiveLoad: 0.22,
        leadingQuestionRisk: 0.05
      }
    });
  }

  // 3. Fuzzy pending candidates, graded tension & conceptual threshold
  const pendingFuzzy = Array.isArray(fuzzy.pendingCandidates) ? fuzzy.pendingCandidates : [];
  for (const fc of pendingFuzzy.slice(0, 2)) {
    pushCand({
      questionId: `q_fuzzy_cand_${fc.candidateId}`,
      strategyType: "fuzzy_boundary_exploration",
      targetFindingIds: [`fuzzy_${fc.candidateId}`],
      templateId: "tpl_fuzzy_candidate_confirm",
      questionText: fc.clarificationQuestionTr || fc.confirmationPromptTr || `"${fc.conceptLabel || fc.conceptId}" kavramının farklı dereceleri olduğunu mu düşünüyorsun?`,
      rationale: "Dereceli doğal dil ifadesi tespit edildi; sayısal değer atanmadan önce kavramsal derecelendirme doğrulanmalıdır.",
      groundingRefs: [{ type: "fuzzy_candidate", id: fc.candidateId, quote: fc.sourceText || fc.conceptLabel }],
      contextId: fc.contextId || "genel",
      priorityFeatures: {
        relevance: 0.88,
        grounding: 0.95,
        unresolvedIssueImportance: 0.86,
        logicalDependency: 0.82,
        clarificationNeed: 0.88,
        heuristicClarificationUtility: 0.85,
        dialogueContinuity: 0.88,
        novelty: 0.86,
        answerability: 0.94,
        cognitiveLoad: 0.2,
        leadingQuestionRisk: 0.04
      }
    });
  }

  const fuzzyConflicts = Array.isArray(fuzzy.conflicts) ? fuzzy.conflicts : [];
  for (const conf of fuzzyConflicts.slice(0, 2)) {
    const isTension = conf.conflictType === "graded_tension";
    pushCand({
      questionId: `q_fuzzy_${conf.conflictType}_${conf.conceptId}`,
      strategyType: isTension ? "fuzzy_boundary_exploration" : "threshold_clarification",
      targetFindingIds: [`fuzzy_conflict_${conf.conceptId}_${conf.conflictType}`],
      templateId: isTension ? "tpl_fuzzy_graded_tension" : "tpl_fuzzy_threshold",
      questionText: isTension
        ? `"${conf.conceptId}" kavramının bir boyutundaki eksiklik başka bir boyuttaki yüksek düzeyle telafi edilebilir mi?`
        : `"${conf.conceptId}" kavramının karşılanmış sayılabilmesi için ölçütlerin hangi düzeyde sağlanması gerekir?`,
      rationale: isTension
        ? "Kavramın boyutları arasında dereceli gerilim mevcut (klasik çelişki değil); boyutlar arası ilişki netleştirilebilir."
        : "Kavramın ölçütleri birbirine yaklaştığında eşik veya tanım sınırı sorgulaması ön plana çıkar.",
      groundingRefs: [{ type: "fuzzy_conflict", id: conf.conceptId, detail: conf.conflictType }],
      contextId: "genel",
      priorityFeatures: {
        relevance: 0.9,
        grounding: 0.95,
        unresolvedIssueImportance: isTension ? 0.88 : 0.78,
        logicalDependency: 0.8,
        clarificationNeed: 0.84,
        heuristicClarificationUtility: 0.86,
        dialogueContinuity: 0.85,
        novelty: 0.84,
        answerability: 0.9,
        cognitiveLoad: 0.25,
        leadingQuestionRisk: 0.05
      }
    });
  }

  // If user-confirmed fuzzy observations exist with no conflict yet -> context/threshold clarification
  const getObsDegree = (o) => {
    if (!o) return null;
    if (typeof o.membershipDegree === "number") return o.membershipDegree;
    if (typeof o.membershipDegree?.value === "number") return o.membershipDegree.value;
    return null;
  };
  const confirmedFuzzyObs = (Array.isArray(fuzzy.observations) ? fuzzy.observations : []).filter(
    o => o && o.userConfirmed === true && o.provenance === "user_confirmed" && getObsDegree(o) !== null
  );
  if (fuzzyConflicts.length === 0 && confirmedFuzzyObs.length > 0) {
    const latestObs = confirmedFuzzyObs[confirmedFuzzyObs.length - 1];
    const degNum = getObsDegree(latestObs);
    const cLabel = latestObs.conceptId || activeTopic || "bu kavram";
    const ctxLabel = latestObs.context?.label || latestObs.context?.contextId || latestObs.subject || "bu bağlam";
    const degStr = Number(degNum).toFixed(2);
    pushCand({
      questionId: `q_fuzzy_confirmed_${latestObs.observationId || seq}`,
      strategyType: "threshold_clarification",
      targetFindingIds: [`fuzzy_confirmed_${latestObs.observationId || cLabel}`],
      templateId: "tpl_fuzzy_confirmed_degree",
      questionText: `"${ctxLabel}" bağlamında "${cLabel}" için ${degStr} düzeyini onayladın; sence bu kavramın gerçekten sağlanmış sayılması için hangi eşik düzeyine ulaşması gerekir?`,
      rationale: `Kullanıcının "${ctxLabel}" bağlamı için açıkça onayladığı (${degStr}) bulanık değerlendirme temelinde kavramsal eşik sorgulanıyor.`,
      groundingRefs: [{ type: "fuzzy_observation", id: latestObs.observationId || cLabel, conceptId: cLabel, context: ctxLabel, membershipDegree: degNum }],
      contextId: latestObs.context?.contextId || "genel",
      priorityFeatures: {
        relevance: 0.94,
        grounding: 1.0,
        unresolvedIssueImportance: 0.9,
        logicalDependency: 0.86,
        clarificationNeed: 0.88,
        heuristicClarificationUtility: 0.9,
        dialogueContinuity: 0.92,
        novelty: 0.88,
        answerability: 0.94,
        cognitiveLoad: 0.2,
        leadingQuestionRisk: 0.03
      }
    });
  }

  // If fuzzy evaluation exists with no tension (balanced/high criteria) -> threshold clarification
  const fuzzyEvals = Array.isArray(fuzzy.evaluations) ? fuzzy.evaluations : [];
  if (fuzzyConflicts.length === 0 && fuzzyEvals.some(e => e.status === "complete")) {
    const firstEv = fuzzyEvals.find(e => e.status === "complete");
    const cId = firstEv.conceptId || "kavram";
    pushCand({
      questionId: `q_fuzzy_threshold_${cId}`,
      strategyType: "threshold_clarification",
      targetFindingIds: [`fuzzy_threshold_${cId}`],
      templateId: "tpl_fuzzy_threshold_balanced",
      questionText: `Bir durumun "${cId}" açısından yeterli sayılabilmesi için bu ölçütlerin hangi düzeyde karşılanması gerekir?`,
      rationale: "Ölçütler arasında belirgin gerilim azaldığı için kavramsal eşik ve sınır ölçütü sorgulaması uygundur.",
      groundingRefs: [{ type: "fuzzy_evaluation", id: firstEv.trace?.inferenceId || cId, conceptId: cId }],
      contextId: firstEv.trace?.contextId || "genel",
      priorityFeatures: {
        relevance: 0.86,
        grounding: 0.95,
        unresolvedIssueImportance: 0.78,
        logicalDependency: 0.75,
        clarificationNeed: 0.8,
        heuristicClarificationUtility: 0.82,
        dialogueContinuity: 0.85,
        novelty: 0.82,
        answerability: 0.9,
        cognitiveLoad: 0.24,
        leadingQuestionRisk: 0.05
      }
    });
  }

  // 4. Toulmin implicit assumptions (warrants), missing grounds, and exceptions/rebuttals
  for (const t of (argAnalysis.toulmin || []).slice(0, 3)) {
    const argRec = (argAnalysis.arguments || []).find(a => a.argumentId === t.argumentId);
    if (argRec && argRec.speaker && argRec.speaker !== "user") continue;

    if (t.warrant && t.warrant.confirmationStatus === "unconfirmed_assumption_candidate") {
      pushCand({
        questionId: `q_warrant_${t.argumentId}`,
        strategyType: "implicit_assumption_verification",
        targetArgumentId: t.argumentId,
        targetFindingIds: [`warrant_${t.argumentId}`],
        templateId: "tpl_implicit_warrant",
        questionText: t.warrant.verificationQuestionTr || `Gerekçen ile sonucun arasında "${t.warrant.text}" varsayımını mı temel alıyorsun?`,
        rationale: "Kullanıcının sonucu destekleyen bir gerekçesi var; ancak gerekçe ile sonuç arasındaki bağlantı henüz açıkça onaylanmadı.",
        groundingRefs: [{ type: "argument", id: t.argumentId, quote: t.summaryTr }],
        contextId: argRec?.context || "genel",
        priorityFeatures: {
          relevance: 0.94,
          grounding: 0.98,
          unresolvedIssueImportance: 0.91,
          logicalDependency: 0.9,
          clarificationNeed: 0.9,
          heuristicClarificationUtility: 0.92,
          dialogueContinuity: 0.9,
          novelty: 0.88,
          answerability: 0.92,
          cognitiveLoad: 0.22,
          leadingQuestionRisk: 0.04
        }
      });
    }

    if (t.rebuttal && t.rebuttal.length > 0) {
      pushCand({
        questionId: `q_rebuttal_${t.argumentId}`,
        strategyType: "value_conflict_exploration",
        targetArgumentId: t.argumentId,
        targetFindingIds: [`rebuttal_${t.argumentId}`],
        templateId: "tpl_exception_priority",
        questionText: `Belirttiğin istisna ("${t.rebuttal[0].text}") ile temel ilken karşı karşıya geldiğinde hangisine öncelik vermemiz gerektiğini belirleyen ölçüt nedir?`,
        rationale: "Kullanıcı temel ilkesine bir istisna tanımlamış; bu çelişki değil, değer önceliğini netleştirme fırsatıdır.",
        groundingRefs: [{ type: "rebuttal", id: t.rebuttal[0].componentId, quote: t.rebuttal[0].text }],
        contextId: argRec?.context || "genel",
        priorityFeatures: {
          relevance: 0.92,
          grounding: 0.96,
          unresolvedIssueImportance: 0.88,
          logicalDependency: 0.84,
          clarificationNeed: 0.85,
          heuristicClarificationUtility: 0.9,
          dialogueContinuity: 0.9,
          novelty: 0.86,
          answerability: 0.9,
          cognitiveLoad: 0.25,
          leadingQuestionRisk: 0.04
        }
      });
    }

    if ((t.grounds || t.data || []).length === 0 && t.claim) {
      pushCand({
        questionId: `q_grounds_${t.argumentId}`,
        strategyType: "evidence_request",
        targetArgumentId: t.argumentId,
        targetFindingIds: [`missing_grounds_${t.argumentId}`],
        templateId: "tpl_evidence_request",
        questionText: `"${t.claim.text}" düşünceni destekleyen en temel gerekçe veya deneyim senin için nedir?`,
        rationale: "İddia ifade edilmiş ancak arkasındaki gerekçe henüz paylaşılmamış.",
        groundingRefs: [{ type: "claim", id: t.claim.componentId, quote: t.claim.text }],
        contextId: argRec?.context || "genel",
        priorityFeatures: {
          relevance: 0.88,
          grounding: 0.95,
          unresolvedIssueImportance: 0.84,
          logicalDependency: 0.85,
          clarificationNeed: 0.86,
          heuristicClarificationUtility: 0.86,
          dialogueContinuity: 0.88,
          novelty: 0.85,
          answerability: 0.94,
          cognitiveLoad: 0.18,
          leadingQuestionRisk: 0.03
        }
      });
    }
  }

  // 5. Verified formal contradictions / formal errors (STRICTLY excluding invalid proofs!)
  const verifiedContradictions = (reasoning.contradictions || []).filter(c => !c.isFromInvalidProof);
  for (const con of verifiedContradictions.slice(0, 2)) {
    pushCand({
      questionId: `q_contra_${con.id || seq}`,
      strategyType: "consistency_examination",
      targetPropositionIds: con.propositionIds || [],
      targetFindingIds: [`contra_${con.id || seq}`],
      templateId: "tpl_consistency_exam",
      questionText: "Onayladığın bu iki düşüncenin aynı bağlamda birlikte geçerli olması güç görünüyor; bunlardan birinin kapsamını daraltmak ya da yeniden tanımlamak ister misin?",
      rationale: "Aynı bağlamda doğrulanmış iki önerme arasında mantıksal gerilim tespit edildi.",
      groundingRefs: [{ type: "contradiction", id: con.id || "contra", detail: con.summary || "verified_contradiction" }],
      contextId: con.scope || "genel",
      priorityFeatures: {
        relevance: 0.95,
        grounding: 1.0,
        unresolvedIssueImportance: 0.94,
        logicalDependency: 0.92,
        clarificationNeed: 0.9,
        heuristicClarificationUtility: 0.9,
        dialogueContinuity: 0.86,
        novelty: 0.88,
        answerability: 0.88,
        cognitiveLoad: 0.28,
        leadingQuestionRisk: 0.06
      }
    });
  }

  // 6. Fallacy findings (formal error vs informal risk — always non-accusatory!)
  for (const ff of (argAnalysis.fallacies?.findings || []).slice(0, 2)) {
    pushCand({
      questionId: `q_fallacy_${ff.findingId}`,
      strategyType: ff.category === "formal" ? "consistency_examination" : "alternative_hypothesis_exploration",
      targetArgumentId: ff.affectedArgumentId,
      targetFindingIds: [ff.findingId],
      templateId: `tpl_risk_${ff.pattern}`,
      questionText: ff.socraticQuestionTr,
      rationale: ff.detectionRationaleTr || "Olası argümantatif risk veya alternatif yorum netleştirme gereksinimi nedeniyle seçildi.",
      groundingRefs: [{ type: "fallacy_risk", id: ff.findingId, pattern: ff.pattern }],
      priorityFeatures: {
        relevance: 0.89,
        grounding: 0.92,
        unresolvedIssueImportance: ff.category === "formal" ? 0.9 : 0.8,
        logicalDependency: ff.category === "formal" ? 0.88 : 0.76,
        clarificationNeed: 0.82,
        heuristicClarificationUtility: 0.84,
        dialogueContinuity: 0.85,
        novelty: 0.85,
        answerability: 0.9,
        cognitiveLoad: 0.24,
        leadingQuestionRisk: 0.05
      }
    });
  }

  // 7. Hypothetical counterexamples for universal/absolute claims
  for (const hce of (argAnalysis.counterexamples?.hypothetical || []).slice(0, 2)) {
    pushCand({
      questionId: `q_ce_${hce.counterexampleId}`,
      strategyType: "counterexample_exploration",
      targetArgumentId: hce.targetArgumentId,
      targetFindingIds: [hce.counterexampleId],
      templateId: `tpl_ce_${hce.counterexampleType}`,
      questionText: hce.promptTr,
      rationale: "Mutlak veya evrensel bir ilkenin sınırlarını varsayımsal bir düşünce deneyiyle incelemek açıklık sağlar.",
      groundingRefs: [{ type: "counterexample", id: hce.counterexampleId, isHypothetical: true }],
      priorityFeatures: {
        relevance: 0.88,
        grounding: 0.92,
        unresolvedIssueImportance: 0.82,
        logicalDependency: 0.78,
        clarificationNeed: 0.8,
        heuristicClarificationUtility: 0.87,
        dialogueContinuity: 0.86,
        novelty: 0.9,
        answerability: 0.9,
        cognitiveLoad: 0.26,
        leadingQuestionRisk: 0.05
      }
    });
  }

  // 8. Argumentation scheme critical questions
  for (const sch of (argAnalysis.schemes || []).slice(0, 2)) {
    const cq = sch.criticalQuestions?.[0];
    if (!cq) continue;
    const stratMap = {
      authority: "evidence_request",
      analogy: "perspective_comparison",
      causal: "alternative_hypothesis_exploration",
      consequences: "consequence_examination",
      definition: "definition_refinement",
      generalization: "exception_testing",
      example: "exception_testing",
      practical_reasoning: "consequence_examination",
      deductive: "premise_clarification"
    };
    pushCand({
      questionId: `q_scheme_${sch.schemeId}_${cq.cqId}`,
      strategyType: stratMap[sch.schemeId] || "concept_clarification",
      targetFindingIds: [`scheme_${sch.schemeId}`],
      templateId: cq.cqId,
      questionText: cq.questionTr,
      rationale: `"${sch.labelTr}" şeması için suçlayıcı olmayan kritik soru.`,
      groundingRefs: [{ type: "scheme", id: sch.schemeId, cue: sch.matchedCue }],
      priorityFeatures: {
        relevance: 0.84,
        grounding: 0.9,
        unresolvedIssueImportance: 0.75,
        logicalDependency: 0.72,
        clarificationNeed: 0.78,
        heuristicClarificationUtility: 0.8,
        dialogueContinuity: 0.84,
        novelty: 0.85,
        answerability: 0.92,
        cognitiveLoad: 0.22,
        leadingQuestionRisk: 0.04
      }
    });
  }

  // 8b. Deontic / Normative conflict findings -> value_conflict_exploration
  for (const df of (reasoning.deonticFindings || []).slice(0, 2)) {
    pushCand({
      questionId: `q_deontic_${seq}`,
      strategyType: "value_conflict_exploration",
      targetFindingIds: [df.id || `deontic_${seq}`],
      templateId: "tpl_value_conflict",
      questionText: `"${activeTopic || "Bu konu"}" bağlamında iki farklı ilke veya ödev çatıştığında hangisine öncelik vermeyi daha anlamlı buluyorsun?`,
      rationale: "Normatif / ödev çatışması tespit edildi; değer önceliğini netleştirmek gerekir.",
      groundingRefs: [{ type: "deontic_finding", id: df.relation || "normative_conflict" }],
      priorityFeatures: { relevance: 0.92, grounding: 0.95, unresolvedIssueImportance: 0.9, logicalDependency: 0.88, clarificationNeed: 0.88, heuristicClarificationUtility: 0.88, dialogueContinuity: 0.85, novelty: 0.85, answerability: 0.9, cognitiveLoad: 0.24, leadingQuestionRisk: 0.03 }
    });
  }

  // 8c. Defeated defaults -> exception_testing
  for (const def of (reasoning.defeated || []).slice(0, 2)) {
    pushCand({
      questionId: `q_defeated_${seq}`,
      strategyType: "exception_testing",
      targetFindingIds: [def.id || `defeated_${seq}`],
      templateId: "tpl_exception_testing",
      questionText: `Varsayılan kuralın bir istisna nedeniyle geçersiz kaldığı bu durumda, istisnanın sınırını nasıl çizersin?`,
      rationale: "Varsayılan çıkarım bir istisna nedeniyle geri çekildi; istisna sınırlarını test etmek gerekir.",
      groundingRefs: [{ type: "defeasible_defeat", id: def.conclusionFormula || "defeated" }],
      priorityFeatures: { relevance: 0.9, grounding: 0.92, unresolvedIssueImportance: 0.88, logicalDependency: 0.86, clarificationNeed: 0.86, heuristicClarificationUtility: 0.85, dialogueContinuity: 0.84, novelty: 0.84, answerability: 0.9, cognitiveLoad: 0.22, leadingQuestionRisk: 0.03 }
    });
  }

  // 8d. Fuzzy missing_context -> scope_clarification
  for (const fe of (fuzzy.evaluations || []).slice(0, 2)) {
    if (fe.status === "missing_context") {
      pushCand({
        questionId: `q_fuzzy_ctx_${seq}`,
        strategyType: "scope_clarification",
        targetFindingIds: [`fuzzy_ctx_${fe.conceptId || seq}`],
        templateId: "tpl_scope_clarification",
        questionText: `"${fe.conceptId || activeTopic || "Bu kavram"}" için yaptığın değerlendirme hangi bağlam veya koşullar altında geçerli?`,
        rationale: "Dereceli kavram değerlendirmesi için bağlam bilgisi eksik.",
        groundingRefs: [{ type: "fuzzy_evaluation", id: fe.conceptId || "missing_context" }],
        priorityFeatures: { relevance: 0.9, grounding: 0.92, unresolvedIssueImportance: 0.86, logicalDependency: 0.82, clarificationNeed: 0.9, heuristicClarificationUtility: 0.86, dialogueContinuity: 0.85, novelty: 0.85, answerability: 0.94, cognitiveLoad: 0.2, leadingQuestionRisk: 0.02 }
      });
    }
  }

  // 8e. Semantic drafts (universal quantifier or vague scope)
  for (const d of (input.semantic?.drafts || []).slice(0, 2)) {
    if (d.quantifier === "universal") {
      pushCand({
        questionId: `q_quant_${seq}`,
        strategyType: "quantifier_clarification",
        targetFindingIds: [`quant_${seq}`],
        templateId: "tpl_quantifier_clarification",
        questionText: `"${d.text || activeTopic}" derken istisnasız bütün durumları mı yoksa genel bir eğilimi mi kastediyorsun?`,
        rationale: "Evrensel niceleyici kullanıldı; istisnasız genelleme mi yoksa eğilim mi kastedildiğini netleştirmek gerekir.",
        groundingRefs: [{ type: "semantic_draft", id: d.id || "universal_quantifier" }],
        priorityFeatures: { relevance: 0.9, grounding: 0.9, unresolvedIssueImportance: 0.85, logicalDependency: 0.84, clarificationNeed: 0.88, heuristicClarificationUtility: 0.86, dialogueContinuity: 0.85, novelty: 0.85, answerability: 0.93, cognitiveLoad: 0.2, leadingQuestionRisk: 0.02 }
      });
    } else if (d.scope === "belirsiz" || d.scope === "unclear") {
      pushCand({
        questionId: `q_scope_${seq}`,
        strategyType: "scope_clarification",
        targetFindingIds: [`scope_${seq}`],
        templateId: "tpl_scope_clarification",
        questionText: `"${d.text || activeTopic}" düşüncesinin hangi bağlam ve sınırlar içinde geçerli olduğunu biraz netleştirebilir misin?`,
        rationale: "Önermenin geçerlilik kapsamı henüz belirsiz.",
        groundingRefs: [{ type: "semantic_draft", id: d.id || "unclear_scope" }],
        priorityFeatures: { relevance: 0.88, grounding: 0.9, unresolvedIssueImportance: 0.84, logicalDependency: 0.82, clarificationNeed: 0.88, heuristicClarificationUtility: 0.85, dialogueContinuity: 0.85, novelty: 0.84, answerability: 0.94, cognitiveLoad: 0.18, leadingQuestionRisk: 0.02 }
      });
    }
  }

  // 8f. Argument components: unconfirmed assumption, definition, value_statement
  for (const comp of (input.argumentation?.components || []).slice(0, 4)) {
    if (comp.componentType === "assumption" && comp.confirmationStatus === "unconfirmed_assumption_candidate") {
      pushCand({
        questionId: `q_comp_assump_${comp.componentId || seq}`,
        strategyType: "implicit_assumption_verification",
        targetFindingIds: [comp.componentId || `assump_${seq}`],
        templateId: "tpl_implicit_assumption",
        questionText: `"${comp.text}" düşüncesini de arka planda bir varsayım olarak kabul ediyor musun, yoksa farklı bir ilkeye mi dayanıyorsun?`,
        rationale: "Onaylanmamış örtük varsayım adayı tespit edildi; kullanıcıya onay sorulmalıdır.",
        groundingRefs: [{ type: "assumption_candidate", id: comp.componentId || "assump" }],
        priorityFeatures: { relevance: 0.92, grounding: 0.92, unresolvedIssueImportance: 0.88, logicalDependency: 0.86, clarificationNeed: 0.88, heuristicClarificationUtility: 0.87, dialogueContinuity: 0.86, novelty: 0.86, answerability: 0.92, cognitiveLoad: 0.2, leadingQuestionRisk: 0.02 }
      });
    } else if (comp.componentType === "definition") {
      pushCand({
        questionId: `q_comp_def_${comp.componentId || seq}`,
        strategyType: "definition_refinement",
        targetFindingIds: [comp.componentId || `def_${seq}`],
        templateId: "tpl_definition_refinement",
        questionText: `"${comp.text}" tanımının kapsadığı ve dışarıda bıraktığı sınır durumlarını nasıl ayırt edersin?`,
        rationale: "Kavram tanımı önerildi; sınır ve yeterlilik koşullarını inceltmek gerekir.",
        groundingRefs: [{ type: "argument_component", id: comp.componentId || "def" }],
        priorityFeatures: { relevance: 0.95, grounding: 0.96, unresolvedIssueImportance: 0.93, logicalDependency: 0.9, clarificationNeed: 0.92, heuristicClarificationUtility: 0.92, dialogueContinuity: 0.9, novelty: 0.9, answerability: 0.95, cognitiveLoad: 0.15, leadingQuestionRisk: 0.02 }
      });
    } else if (comp.componentType === "value_statement") {
      pushCand({
        questionId: `q_comp_val_${comp.componentId || seq}`,
        strategyType: "value_conflict_exploration",
        targetFindingIds: [comp.componentId || `val_${seq}`],
        templateId: "tpl_value_conflict",
        questionText: `"${comp.text}" değer yargısı başka bir temel ilkeyle gerilime girdiğinde hangi ölçütü esas alırsın?`,
        rationale: "Değer yargısı ifade edildi; rakip değerlerle ilişkisini incelemek faydalıdır.",
        groundingRefs: [{ type: "argument_component", id: comp.componentId || "val" }],
        priorityFeatures: { relevance: 0.95, grounding: 0.96, unresolvedIssueImportance: 0.93, logicalDependency: 0.9, clarificationNeed: 0.92, heuristicClarificationUtility: 0.91, dialogueContinuity: 0.9, novelty: 0.9, answerability: 0.94, cognitiveLoad: 0.15, leadingQuestionRisk: 0.02 }
      });
    } else if (comp.componentType === "claim" && comp.confirmationStatus === "user_confirmed" && !(input.argumentation?.components || []).some(other => other.componentType === "premise" || other.componentType === "evidence")) {
      pushCand({
        questionId: `q_comp_claim_${comp.componentId || seq}`,
        strategyType: "evidence_request",
        targetFindingIds: [comp.componentId || `claim_${seq}`],
        templateId: "tpl_evidence_request",
        questionText: `"${comp.text}" düşünceni destekleyen en temel gerekçe veya dayanak senin için nedir?`,
        rationale: "Onaylanmış bir iddia ifade edildi ancak onu destekleyen gerekçe veya kanıt henüz paylaşılmadı.",
        groundingRefs: [{ type: "argument_component", id: comp.componentId || "claim", quote: comp.text }],
        priorityFeatures: { relevance: 0.89, grounding: 0.95, unresolvedIssueImportance: 0.85, logicalDependency: 0.85, clarificationNeed: 0.86, heuristicClarificationUtility: 0.86, dialogueContinuity: 0.88, novelty: 0.86, answerability: 0.94, cognitiveLoad: 0.18, leadingQuestionRisk: 0.03 }
      });
    }
  }

  // 9. Always provide a grounded reflective synthesis fallback if nothing else or as low-priority alternative
  if (candidates.length === 0 || input.includeSynthesisCandidate) {
    const topicLabel = activeTopic || "bu konu";
    pushCand({
      questionId: "q_reflective_synthesis_1",
      strategyType: "reflective_synthesis",
      targetFindingIds: ["synthesis_turn"],
      templateId: "tpl_reflective_synthesis",
      questionText: `Buraya kadar "${topicLabel}" hakkında konuştuğumuz noktaları düşündüğünde, senin için en belirleyici ilkeyi tek cümleyle nasıl ifade edersin?`,
      rationale: "Mevcut düşünceleri kullanıcının kendi sözleriyle sentezlemesine alan açar.",
      groundingRefs: [{ type: "dialogue_state", id: "active_topic", topic: topicLabel }],
      priorityFeatures: {
        relevance: 0.75,
        grounding: 0.85,
        unresolvedIssueImportance: 0.55,
        logicalDependency: 0.5,
        clarificationNeed: 0.6,
        heuristicClarificationUtility: 0.65,
        dialogueContinuity: 0.85,
        novelty: 0.7,
        answerability: 0.95,
        cognitiveLoad: 0.2,
        leadingQuestionRisk: 0.02
      }
    });
  }

  return candidates;
}
