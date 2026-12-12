/**
 * Dialogue Flow & Lifecycle Controller Module
 * (Frontend Modularization Phase 4B — Aşama 5).
 *
 * Orchestrates Socratic dialogue lifecycle transitions (start, guided start,
 * option selection, custom free-text submission, Omega proposition draft
 * preview/enrichment/confirmation/cancellation, node finalization, Undo/step
 * back, adaptive deepening, and dialogue completion) via explicit dependencies.
 */

export function createDialogueFlowController({
  state,
  sade,
  s06Memory,
  win = typeof window !== "undefined" ? window : null,
  doc = typeof document !== "undefined" ? document : null,
  sessionStorageImpl = null,
  AbortControllerImpl = typeof AbortController === "function" ? AbortController : null,
  setTimeoutImpl = setTimeout,
  requestAnimationFrameImpl = typeof requestAnimationFrame === "function" ? requestAnimationFrame : null,
  canReachBackend = () => false,
  requestHybridNode,
  fetchAIMatchedPhilosophers,
  fetchHybridPortraitSynthesis,
  constants = {},
  helpers = {}
} = {}) {
  const {
    AXIOM_LABELS = {},
    MAX_ACCEPTED = 24,
    FOLLOW_UP_MODEL = {},
    SADE_BRAIN_MODEL = null
  } = constants;

  const {
    getStageMeta,
    getMaxStages,
    applySadeStrategyToDialogueNode,
    buildAlignedStageTagForStrategy,
    buildAlignedOptionsForStrategyQuestion,
    getAskedDialogueQuestions,
    buildGuidedFollowUp,
    buildPatternGroundedCandidates,
    buildAnswerGroundedFollowUp,
    requiresWrittenExample,
    pickNonRepeatingQuestion,
    selectFollowUpPilotCandidate,
    buildSocraticMoveBrief,
    recommendSadeMoveFromExperience,
    recordSadeTurnExperience,
    observeFollowUpShadow,
    getFollowUpShadow = () => null,
    followUpPilotMetrics,
    followUpLearningEvents,
    followUpLearningFeatures,
    updateAxiomBadge = () => {},
    render = () => {},
    renderReasoningDrawer = () => {},
    showToast = () => {},
    clonePoleWeights,
    createEmptyPoleWeights,
    cancelActiveSemanticRequest = () => {},
    summarizeSemanticDraftsTr,
    buildOmegaClaimDrafts,
    detectTurkishTerminationRequest,
    normalizeTermTr,
    createFuzzyObservation,
    syncSadeState = () => {},
    analyzeLocalCustomAnswer,
    detectLocalFallacy,
    applyChoiceEffects,
    resolveLiveStrategyForNextTurn,
    buildLocalNextNode,
    buildLocalCustomOpening,
    pickRandomDilemma,
    readRememberedGuidedPreference,
    nextGuidedOpening,
    recordSeenTheme = () => {},
    invalidateActiveArenaDuelRequest = () => {},
    clearResultRevealTimers = () => {},
    changeFollowUpVote = () => {},
    evaluateAdaptiveDeepening,
    computeArchetype,
    computeConsistencyScore,
    buildCurrentPortraitResult,
    saveArchiveToStorage = () => {},
    prefersReducedMotion = () => false,
    revealPhilosophersInPlace = () => {},
    fetchHybridStep = null
  } = helpers;

  function scrollTopSmooth() {
    if (win && typeof win.scrollTo === "function") {
      win.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function finalizeNextDialogueNode(rawNode, strategyForTurn, nextStage, sourceMode) {
    const revId = sade.session?.strategyState?.getRevision?.() ?? 0;
    const turnId = `stage_${nextStage}_t_${state.transcript.length}_r_${revId}`;
    const kQuestion = (strategyForTurn && strategyForTurn.knowledgeStrategyActive && strategyForTurn.selected?.questionText)
      ? String(strategyForTurn.selected.questionText).trim()
      : "";
    const kQuestionChanged = Boolean(kQuestion) && kQuestion !== String(rawNode?.question || "").trim();
    let boundNode = kQuestion
      ? {
          ...rawNode,
          tag: kQuestionChanged
            ? buildAlignedStageTagForStrategy(nextStage, strategyForTurn.selected)
            : rawNode.tag,
          question: kQuestion,
          context: kQuestionChanged
            ? (strategyForTurn.selected.plainUserExplanationTr || "Bu soru, önceki yanıtındaki ilkeyi doğrudan sınamak için oluşturuldu.")
            : (rawNode.context || strategyForTurn.selected.plainUserExplanationTr || null),
          options: kQuestionChanged
            ? buildAlignedOptionsForStrategyQuestion(kQuestion, {
                strategyType: strategyForTurn.selected.strategyType,
                stage: nextStage
              })
            : rawNode.options,
          containsHistoricalMemory: Boolean(strategyForTurn.selected.containsHistoricalMemory),
          externalSafeQuestion: strategyForTurn.selected.externalSafeQuestionText || null,
          memoryProvenance: strategyForTurn.selected.memoryProvenance || null,
          sadeStrategyMeta: {
            ...strategyForTurn.selected,
            knowledgeStrategyActive: true,
            knowledgeTraceHash: strategyForTurn.knowledgeTraceHash || null,
            geminiQuestionOverridden: sourceMode === "gemini" && rawNode.question !== kQuestion
          }
        }
      : applySadeStrategyToDialogueNode(rawNode, strategyForTurn, {
          stage: nextStage,
          turnId,
          revisionId: revId,
          sourceMode,
          propositions: state.confirmedPropositions,
          argumentation: state.argumentation,
          fuzzy: state.multiLogicReasoning?.fuzzy || null
        });
    const askedQuestions = getAskedDialogueQuestions();
    const lastAnswer = state.transcript.at(-1);
    const hasPriority = (state.elenchusTriggered && !state.elenchusTriggered.resolved)
      || state.lastUserCorrectionStage === nextStage
      || boundNode.containsHistoricalMemory
      || boundNode.sadeStrategyMeta?.containsHistoricalMemory
      || ["contradiction_probe", "contradiction_clarification", "elenchus_conflict", "user_correction", "repair_misinterpretation"].includes(
        boundNode.sadeStrategyMeta?.strategyType
      );
    const canAdapt = lastAnswer?.isCustom && !hasPriority;
    let adaptiveCandidates = [];
    if (canAdapt && state.guidedDialogue) {
      const guided = buildGuidedFollowUp(lastAnswer.rawText, state.currentDilemma);
      adaptiveCandidates = [guided, {
        ...guided,
        question: guided.variants ? "Ne değişirse bu gerekçe karar vermene yetmez?" : "Hangi düşünce kararında en çok rol oynadı?"
      }];
    } else if (canAdapt) {
      adaptiveCandidates = [
        ...buildPatternGroundedCandidates(state.transcript),
        buildAnswerGroundedFollowUp(lastAnswer.rawText, {
          clarifyUnmarked: !boundNode.sadeStrategyMeta && !requiresWrittenExample(lastAnswer.question)
        })
      ].filter(Boolean);
    }
    const eligiblePatternCandidates = state.followUpPilot || (state.devMode && getFollowUpShadow())
      ? adaptiveCandidates.filter(candidate => candidate.kind === "reason_pattern"
        && pickNonRepeatingQuestion([candidate.question], askedQuestions) === candidate.question)
      : [];
    const pilotSelection = state.followUpPilot && selectFollowUpPilotCandidate(
      eligiblePatternCandidates, state.followUpPilot.assignment, nextStage
    );
    const adaptiveQuestion = adaptiveCandidates.length && !pilotSelection
      ? pickNonRepeatingQuestion(adaptiveCandidates.map(candidate => candidate.question), askedQuestions)
      : null;
    const adaptiveFollowUp = pilotSelection?.candidate
      ?? adaptiveCandidates.find(candidate => candidate.question === adaptiveQuestion);
    const hasImprovisedHybridTurn = sourceMode === "gemini"
      && !state.followUpPilot
      && !pilotSelection
      && !hasPriority
      && lastAnswer?.isCustom
      && typeof rawNode?.question === "string"
      && rawNode.question.trim().length > 10
      && pickNonRepeatingQuestion([rawNode.question], askedQuestions) === rawNode.question
      && (state.guidedDialogue || (Array.isArray(rawNode.options) && rawNode.options.length >= 2))
      && !requiresWrittenExample(rawNode.question);
    let improvisedMoveBrief = null;
    if (hasImprovisedHybridTurn) {
      const moveBrief = buildSocraticMoveBrief({
        answerText: lastAnswer.rawText,
        transcript: state.transcript,
        domain: state.domain || "",
        customTopic: state.customTopic || "",
        strategy: strategyForTurn?.selected || null,
        guidedPreference: state.guidedDialogue ? state.guidedDialoguePreference : null,
        learnedHint: recommendSadeMoveFromExperience(state.sadeExperience),
        experienceStore: state.sadeExperience,
        brainModel: SADE_BRAIN_MODEL,
        currentEffects: lastAnswer.effects || null,
        tensionsDetected: state.tensionsDetected,
        formalFindings: state.formalFindings
      });
      improvisedMoveBrief = moveBrief;
      if (moveBrief?.longRangeTension) {
        state.lastLongRangeTension = moveBrief.longRangeTension;
      }
      const hybridExplanation = moveBrief?.anchorTerms?.length
        ? `SADE yanıtındaki “${moveBrief.anchorTerms.slice(0, 3).join(", ")}” odağını seçti; bu soruyu sana özel doğaçladım.`
        : (moveBrief?.explanation || "Yanıtındaki temel düşünceyi doğrudan sınamak için bu soruyu sana özel oluşturdum.");
      boundNode = {
        ...boundNode,
        tag: rawNode.tag || buildAlignedStageTagForStrategy(nextStage),
        reflection: rawNode.reflection || boundNode.reflection || "",
        question: rawNode.question,
        context: rawNode.context || boundNode.context || null,
        options: state.guidedDialogue ? [] : rawNode.options,
        ...(state.guidedDialogue && adaptiveFollowUp ? {
          guidedBase: adaptiveFollowUp,
          guidedPreference: state.guidedDialoguePreference || null
        } : {}),
        adaptiveFollowUp: adaptiveFollowUp
          ? { ...adaptiveFollowUp, question: rawNode.question, explanation: hybridExplanation, improvised: true, moveType: moveBrief?.moveType || null, toneRegister: moveBrief?.toneRegister || null }
          : (moveBrief ? { kind: "reason", quote: moveBrief.userQuote, question: rawNode.question, explanation: hybridExplanation, improvised: true, moveType: moveBrief.moveType, toneRegister: moveBrief.toneRegister } : null)
      };
    } else if (adaptiveFollowUp) {
      const preference = state.guidedDialoguePreference;
      const preferredVariant = adaptiveFollowUp.variants?.[preference];
      const applyPreference = preferredVariant
        && pickNonRepeatingQuestion([preferredVariant.question], askedQuestions) === preferredVariant.question;
      const presented = applyPreference ? { ...adaptiveFollowUp, ...preferredVariant } : adaptiveFollowUp;
      boundNode = {
        tag: buildAlignedStageTagForStrategy(nextStage),
        question: presented.question,
        adaptiveFollowUp: presented,
        ...(state.guidedDialogue ? {
          guidedBase: adaptiveFollowUp,
          guidedPreference: applyPreference ? preference : null
        } : {}),
        ...(pilotSelection ? { followUpPilotArm: pilotSelection.arm } : {}),
        options: []
      };
    }
    const freshQuestion = pickNonRepeatingQuestion([boundNode.question], askedQuestions);
    if (!freshQuestion) return null;
    if (freshQuestion !== boundNode.question) {
      boundNode = {
        tag: buildAlignedStageTagForStrategy(nextStage),
        question: freshQuestion,
        context: "Önceki yanıtından hareketle bu soruya kendi sözlerinle yanıt ver.",
        options: []
      };
    } else if (requiresWrittenExample(boundNode.question)) {
      boundNode.options = [];
    }
    if (boundNode.sadeStrategyMeta) {
      const meta = boundNode.sadeStrategyMeta;
      const deliveryRecord = {
        ...meta,
        turnId,
        selectedQuestionId: meta.questionId,
        selectedStrategy: meta.strategyType,
        selectedQuestionText: meta.questionText,
        realizedQuestionText: boundNode.question || meta.questionText,
        deliveredQuestionText: boundNode.question || meta.questionText,
        groundingRefs: Array.isArray(meta.groundingRefs) ? [...meta.groundingRefs] : [],
        selectionTraceId: meta.traceId || null,
        reasoningRevision: revId,
        deliveryStatus: meta.geminiQuestionOverridden ? "delivered_deterministic_override" : (sourceMode === "hybrid" ? "delivered_hybrid_aligned" : "delivered_deterministic"),
        fallbackUsed: Boolean(meta.fallbackUsed || sourceMode === "local_fallback")
      };
      boundNode.sadeStrategyMeta = deliveryRecord;
      if (meta.strategyType === "knowledge_scope_and_exception_test") {
        const delivered = deliveryRecord.deliveredQuestionText;
        state.recentKnowledgeScopeQuestions = [
          ...state.recentKnowledgeScopeQuestions.filter(question => question !== delivered), delivered
        ].slice(-3);
      }
      const history = sade.session?.strategyState?.getState?.()?.previouslyAskedQuestions || [];
      const alreadyRecorded = history.some(q => q.questionId === meta.questionId && q.questionText === deliveryRecord.deliveredQuestionText);
      if (!alreadyRecorded && typeof sade.session?.strategyState?.recordAskedQuestion === "function") {
        sade.session.strategyState.recordAskedQuestion({
          turnId,
          questionId: meta.questionId,
          strategyType: meta.strategyType,
          questionText: deliveryRecord.deliveredQuestionText,
          targetPropositionIds: meta.targetPropositionIds,
          targetFindingIds: meta.targetFindingIds
        });
      }
      state.activeStrategyTurn = deliveryRecord;
      if (!Array.isArray(state.deliveredTurnLog)) state.deliveredTurnLog = [];
      state.deliveredTurnLog.push(deliveryRecord);
    } else {
      state.activeStrategyTurn = null;
    }
    if (lastAnswer) {
      const turnMeta = recordSadeTurnExperience({
        answerText: lastAnswer.rawText || lastAnswer.chosenLabel || "",
        strategy: strategyForTurn?.selected || null,
        sourceMode,
        moveBrief: improvisedMoveBrief
      });
      if (turnMeta) {
        boundNode.sadeTurnMeta = turnMeta;
      }
    }
    observeFollowUpShadow(boundNode, eligiblePatternCandidates);
    return boundNode;
  }

  function showNextDialogueNode(rawNode, strategyForTurn, nextStage, sourceMode) {
    const node = finalizeNextDialogueNode(rawNode, strategyForTurn, nextStage, sourceMode);
    if (!node) {
      state.stage = state.transcript.at(-1)?.stage ?? state.stage;
      finishDialogue();
      return;
    }
    if (node.followUpPilotArm && !state.followUpPilot.assignment) {
      state.followUpPilot.assignment = { stage: nextStage, arm: node.followUpPilotArm };
      followUpPilotMetrics.expose(node.followUpPilotArm);
      if (state.followUpPilot.recordLearning) {
        const followUp = node.adaptiveFollowUp;
        state.followUpPilot.learningEvent = {
          id: followUpLearningEvents.recordExposure({
            policyVersion: FOLLOW_UP_MODEL.version,
            reasonType: followUp.reasonType,
            features: followUpLearningFeatures(followUp.sources.map(source => source.quote)),
            arm: node.followUpPilotArm
          }),
          originalFollowUp: followUp
        };
      }
    }
    const learningEvent = state.followUpPilot?.learningEvent;
    if (node.followUpPilotArm && learningEvent?.id) {
      // Undo keeps the first exposure. Only a replay with the same grounds may update its vote.
      const original = learningEvent.originalFollowUp;
      const followUp = node.adaptiveFollowUp;
      if (original.reasonType === followUp.reasonType && original.sources.length === followUp.sources.length
        && original.sources.every(({ stage, quote }, index) =>
          stage === followUp.sources[index].stage && quote === followUp.sources[index].quote)) {
        node.followUpLearningEventId = learningEvent.id;
      }
    }
    state.currentNode = node;
    updateAxiomBadge();
    render();
    renderReasoningDrawer();
  }

  function captureHistorySnapshot() {
    return {
      stage: state.stage,
      currentNode: state.currentNode,
      vectors: { ...state.vectors },
      poleWeights: clonePoleWeights(state.poleWeights),
      axioms: [...state.axioms],
      tensionsDetected: [...state.tensionsDetected],
      fallaciesDetected: [...state.fallaciesDetected],
      lastFallacyNote: state.lastFallacyNote,
      sadeSnapshot: sade.snapshot(),
      axiomSources: { ...state.axiomSources },
      confirmedPropositions: state.confirmedPropositions.map(p => ({ ...p })),
      formalFindings: state.formalFindings.map(f => ({ ...f })),
      lastFollowUpHint: state.lastFollowUpHint,
      activeStrategyTurn: state.activeStrategyTurn ? JSON.parse(JSON.stringify(state.activeStrategyTurn)) : null,
      elenchusTriggered: state.elenchusTriggered ? { ...state.elenchusTriggered } : null,
      transcript: state.transcript.map(t => ({ ...t }))
    };
  }

  async function enrichOmegaDraftWithGemini(text, reqSeq, epoch) {
    if (state.semanticLocalOnly || state.privacyMode === "full_local") {
      return { applied: false, stale: true, reason: "local_only" };
    }
    cancelActiveSemanticRequest();
    const controller = AbortControllerImpl ? new AbortControllerImpl() : null;
    state._activeSemanticAbort = controller;
    try {
      const res = await sade.extractSemanticDrafts(text, {
        localOnly: Boolean(state.semanticLocalOnly || state.privacyMode === "full_local"),
        signal: controller ? controller.signal : undefined,
        context: {
          stage: state.stage,
          question: state.currentNode?.question || ""
        }
      });
      // Stale / Privacy / User-Edit guard: NEVER overwrite user edits, rejections, local mode switch, Undo, or new session
      if (
        reqSeq !== state.semanticRequestSeq ||
        epoch !== state.sessionEpoch ||
        state.semanticLocalOnly ||
        state.privacyMode === "full_local" ||
        !state.pendingOmegaDraft ||
        state.pendingOmegaDraft.rawText !== text ||
        state.pendingOmegaDraft.stale ||
        state.pendingOmegaDraft.cleared ||
        state.pendingOmegaDraft.userEdited
      ) {
        return { applied: false, stale: true };
      }
      if (res && res.ok && Array.isArray(res.drafts) && res.drafts.length > 0) {
        const isGemini = res.provider === "gemini";
        state.pendingOmegaDraft = {
          ...state.pendingOmegaDraft,
          claims: isGemini ? res.drafts.map((d, idx) => ({ ...d, draftIndex: idx, included: true })) : state.pendingOmegaDraft.claims,
          provider: res.provider,
          sourceLabel: res.sourceLabel || (isGemini ? "Gemini Semantik Analiz" : "Yerel Semantik Yedek"),
          isFallback: Boolean(res.isFallback),
          fallbackReason: res.fallbackReason || null,
          fallbackDetail: res.fallbackDetail || "",
          summaryTr: res.summaryTr || summarizeSemanticDraftsTr(isGemini ? res.drafts : state.pendingOmegaDraft.claims),
          isLoadingSemantic: false,
          telemetry: res.telemetry || null
        };
        render();
        return { applied: true, provider: res.provider };
      }
    } catch (_) {
      // Silent transparent fallback to already-rendered local draft
    } finally {
      if (state._activeSemanticAbort === controller) {
        state._activeSemanticAbort = null;
      }
    }
    if (
      reqSeq === state.semanticRequestSeq &&
      epoch === state.sessionEpoch &&
      state.pendingOmegaDraft &&
      state.pendingOmegaDraft.rawText === text &&
      !state.pendingOmegaDraft.userEdited
    ) {
      state.pendingOmegaDraft.isLoadingSemantic = false;
      state.pendingOmegaDraft.isFallback = true;
      state.pendingOmegaDraft.sourceLabel = "Yerel Semantik Yedek";
      render();
    }
    return { applied: false, stale: false };
  }

  function openOmegaDraftPreview(overrideText = null, options = {}) {
    if (state.guidedDialogue) return false;
    const input = doc ? doc.getElementById("customAnswerInput") : null;
    const text = (typeof overrideText === "string" && overrideText.trim())
      ? overrideText.trim()
      : (input ? input.value.trim() : "");
    if (text.length < 4) {
      showToast("Önerme taslağı çıkarmak için önce düşünceni yaz.");
      if (input && typeof input.focus === "function") input.focus();
      return false;
    }
    state.semanticRequestSeq += 1;
    const reqSeq = state.semanticRequestSeq;
    const epoch = state.sessionEpoch;
    const localClaims = buildOmegaClaimDrafts(text).map((c, idx) => ({ ...c, draftIndex: idx, included: true }));
    const isLocalBlocked = Boolean(state.semanticLocalOnly || state.privacyMode === "full_local");
    const canRemote = !isLocalBlocked && (Boolean(options.forceRemote) || Boolean(win && win.location && win.location.protocol !== "file:"));

    state.pendingOmegaDraft = {
      rawText: text,
      stale: false,
      cleared: false,
      userEdited: false,
      requestSeq: reqSeq,
      sessionEpoch: epoch,
      provider: "local",
      sourceLabel: "Yerel Semantik Yedek",
      isFallback: !canRemote,
      fallbackReason: state.semanticLocalOnly ? "local_only_preference" : null,
      fallbackDetail: state.semanticLocalOnly ? "Yalnızca yerel çözümleme etkin; metin sunucuya gönderilmedi." : "",
      isLoadingSemantic: canRemote,
      summaryTr: summarizeSemanticDraftsTr(localClaims),
      claims: localClaims,
      telemetry: null
    };
    render();
    if (canRemote) {
      enrichOmegaDraftWithGemini(text, reqSeq, epoch);
    }
    return true;
  }

  function handleCustomAnswerIntent(overrideText = null) {
    if (state.isLoading) return;
    const input = doc ? doc.getElementById("customAnswerInput") : null;
    const text = (typeof overrideText === "string" && overrideText.trim())
      ? overrideText.trim()
      : (input ? input.value.trim() : "");
    if (text.length < 4) {
      showToast("Lütfen düşünceni en az birkaç kelimeyle ifade et.");
      if (input && typeof input.focus === "function") input.focus();
      return;
    }
    if (detectTurkishTerminationRequest(text)) {
      state.pendingOmegaDraft = null;
      if (input) input.value = "";
      showToast("Diyalog isteğin üzerine sonlandırılıyor; felsefi portren hazırlanıyor.");
      finishDialogue();
      return;
    }
    if (state.guidedDialogue) return handleSubmitCustomAnswer(text, []);
    // Automatically open or refresh proposition draft so free-text answers never silently bypass confirmation
    if (!state.pendingOmegaDraft || state.pendingOmegaDraft.rawText !== text || state.pendingOmegaDraft.stale) {
      openOmegaDraftPreview(text);
      return;
    }
    confirmOmegaDraftAndSubmit();
  }

  function cancelOmegaDraft() {
    state.semanticRequestSeq += 1;
    if (state.pendingOmegaDraft && Array.isArray(state.pendingOmegaDraft.claims)) {
      state.pendingOmegaDraft.claims.forEach(c => sade.reject(c, "user_cancelled"));
    }
    state.pendingOmegaDraft = null;
    render();
  }

  function submitCustomWithoutFormal() {
    if (!state.pendingOmegaDraft) return;
    state.semanticRequestSeq += 1;
    const input = doc ? doc.getElementById("customAnswerInput") : null;
    const liveText = input ? input.value.trim() : "";
    const rawSource = (liveText.length >= 4) ? liveText : state.pendingOmegaDraft.rawText;
    if (Array.isArray(state.pendingOmegaDraft.claims)) {
      state.pendingOmegaDraft.claims.forEach(c => sade.reject(c, "user_skipped_formal"));
    }
    state.pendingOmegaDraft = null;
    handleSubmitCustomAnswer(rawSource, []);
  }

  function confirmOmegaDraftAndSubmit() {
    if (!state.pendingOmegaDraft || !Array.isArray(state.pendingOmegaDraft.claims)) return;
    state.semanticRequestSeq += 1;
    const input = doc ? doc.getElementById("customAnswerInput") : null;
    const hasLiveInput = Boolean(input && (input.id === "customAnswerInput" || input.tagName === "TEXTAREA"));
    const liveText = hasLiveInput ? String(input.value || "").trim() : "";

    if (state.pendingOmegaDraft.cleared || (hasLiveInput && liveText.length === 0)) {
      // User deleted all text after creating draft — never confirm old draft
      state.pendingOmegaDraft.claims.forEach(c => sade.reject(c, "user_cleared_text"));
      state.pendingOmegaDraft = null;
      showToast("Metin silindiği için eski önerme taslağı iptal edildi.");
      render();
      return;
    }
    if (hasLiveInput && liveText.length < 4) {
      state.pendingOmegaDraft = null;
      showToast("Metin çok kısa; lütfen düşünceni en az birkaç kelimeyle yaz.");
      render();
      return;
    }
    if (hasLiveInput && liveText !== state.pendingOmegaDraft.rawText) {
      // Stale draft guard: text changed after draft generation — refresh instead of confirming outdated claims
      openOmegaDraftPreview(liveText);
      showToast("Metnin değiştiği için önerme taslağı güncellendi. Lütfen tekrar onayla.");
      return;
    }

    const currentStageInfo = getStageMeta(state.stage);
    const stageLabel = `${currentStageInfo.roman}. ${currentStageInfo.name} (Serbest Yanıt)`;
    const rawSource = state.pendingOmegaDraft.rawText;
    const draftOrigin = state.pendingOmegaDraft.provider === "gemini" ? "gemini" : "local";

    // Capture snapshot BEFORE accepting this step's propositions so Undo restores pre-confirmation SADE state
    const preSubmitSnapshot = captureHistorySnapshot();

    const batchItems = [];
    state.pendingOmegaDraft.claims.forEach((claim, idx) => {
      const includeEl = doc ? doc.getElementById(`draftIncludeCheckbox_${idx}`) : null;
      const isIncluded = includeEl && typeof includeEl.checked === "boolean"
        ? includeEl.checked
        : (claim.included !== false);
      if (!isIncluded) {
        sade.reject(claim, "user_unselected");
        return;
      }
      const scopeEl = doc ? doc.getElementById(`draftScopeInput_${idx}`) : null;
      const modEl = doc ? doc.getElementById(`draftModalitySelect_${idx}`) : null;
      const polEl = doc ? doc.getElementById(`draftPolaritySelect_${idx}`) : null;
      const rawScope = normalizeTermTr((scopeEl && scopeEl.value) ? scopeEl.value : claim.scope).slice(0, 84) || "genel";
      const kind = claim.kind === "unformalized" ? "unformalized" : (claim.kind || "literal");
      const safeAtom = kind === "unformalized" ? "" : String(claim.atom || "").slice(0, 84);
      const confirmAstEl = doc ? doc.getElementById(`draftConfirmAstCheckbox_${idx}`) : null;
      const hasFormalAstCandidate = Boolean(claim.formalAstCandidate && claim.formalAstCandidate.ast);
      const confirmFormalAst = hasFormalAstCandidate
        ? (confirmAstEl && typeof confirmAstEl.checked === "boolean" ? confirmAstEl.checked : claim.confirmFormalAst !== false)
        : false;
      const draftPayload = {
        ...claim,
        confirmFormalAst,
        quote: String(claim.quote || rawSource).slice(0, 1180),
        statement: String(claim.statement || claim.quote || rawSource).slice(0, 1180),
        concept: String(claim.concept || "").slice(0, 84),
        scope: rawScope,
        modality: (modEl && modEl.value) ? modEl.value : claim.modality,
        kind: safeAtom ? kind : "unformalized",
        atom: safeAtom,
        negated: safeAtom ? ((polEl && polEl.value) ? polEl.value === "negated" : Boolean(claim.negated)) : false,
        conditions: (safeAtom && kind === "rule" && Array.isArray(claim.conditions)) ? claim.conditions.map(c => String(c).slice(0, 84)).filter(Boolean) : [],
        exceptions: Array.isArray(claim.exceptions) ? claim.exceptions.map(c => String(c).slice(0, 84)).filter(Boolean) : [],
        reasons: Array.isArray(claim.reasons) ? claim.reasons.map(c => String(c).slice(0, 84)).filter(Boolean) : [],
        values: Array.isArray(claim.values) ? claim.values.map(c => String(c).slice(0, 84)).filter(Boolean) : [],
        stage: state.stage,
        stageLabel
      };
      const fuzzyOptEl = doc ? doc.getElementById(`draftEnableFuzzyNumeric_${idx}`) : null;
      const fuzzyCtxEl = doc ? doc.getElementById(`draftFuzzyContext_${idx}`) : null;
      const fuzzyDegEl = doc ? doc.getElementById(`draftFuzzyDegree_${idx}`) : null;
      const userEnabledFuzzyNumeric = Boolean(fuzzyOptEl && fuzzyOptEl.checked);
      const rawFuzzyDeg = fuzzyDegEl && String(fuzzyDegEl.value || "").trim() !== "" ? Number(fuzzyDegEl.value) : null;
      const validFuzzyDeg = userEnabledFuzzyNumeric && typeof rawFuzzyDeg === "number" && Number.isFinite(rawFuzzyDeg) && rawFuzzyDeg >= 0 && rawFuzzyDeg <= 1 ? rawFuzzyDeg : null;
      const fuzzyCtxVal = (fuzzyCtxEl && fuzzyCtxEl.value) ? fuzzyCtxEl.value.trim().slice(0, 48) : (claim.fuzzyCandidate?.context || rawScope);

      batchItems.push({
        draft: draftPayload,
        source: rawSource,
        origin: draftOrigin,
        fuzzyNumericConfirm: (claim.fuzzyCandidate && claim.fuzzyCandidate.isFuzzyCandidate)
          ? {
              qualitativeChoice: (doc ? doc.getElementById(`draftFuzzyQualitative_${idx}`)?.value : null) || "skip",
              enabled: userEnabledFuzzyNumeric,
              degree: validFuzzyDeg,
              contextLabel: fuzzyCtxVal || "genel",
              conceptId: claim.fuzzyCandidate.targetConcept || "özgürlük",
              clarificationQuestionTr: claim.fuzzyCandidate.clarificationQuestionTr || "",
              sourceText: claim.quote || rawSource
            }
          : null
      });
    });

    let newlyConfirmed = [];
    try {
      const res = sade.acceptMany(batchItems.map(({ draft, source, origin }) => ({ draft, source, origin })));
      newlyConfirmed = res.records;
      const fw = sade.session?.fuzzy;
      if (fw) {
        for (const item of batchItems) {
          const fc = item.fuzzyNumericConfirm;
          if (!fc) continue;
          if (fc.enabled && fc.degree !== null) {
            const ctxId = fc.contextLabel.toLocaleLowerCase("tr-TR").replace(/[^a-zçğıöşü0-9]+/giu, "_") || "genel";
            fw.addObservation(createFuzzyObservation({
              observationId: `user_obs_${ctxId}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
              conceptId: fc.conceptId,
              subject: fc.contextLabel,
              membershipDegree: fc.degree,
              context: { contextId: ctxId, label: fc.contextLabel },
              provenance: "user_confirmed",
              userConfirmed: true,
              sourceQuote: fc.sourceText
            }));
            const pend = fw.listCandidates().find(c => c.conceptId === fc.conceptId && c.status === "pending_confirmation");
            if (pend && typeof fw.confirmFuzzyCandidate === "function") {
              fw.confirmFuzzyCandidate(pend.candidateId, { numericValue: fc.degree, contextId: ctxId, userConfirmed: true });
            }
          } else {
            const existingPend = fw.listCandidates().find(c => c.conceptId === fc.conceptId && c.status === "pending_confirmation");
            if (existingPend) {
              if (fc.qualitativeChoice === "binary_reject" && typeof fw.rejectFuzzyCandidate === "function") {
                fw.rejectFuzzyCandidate(existingPend.candidateId, "user_selected_binary_view");
              } else if (["degrees_exist", "depends_on_context", "unsure", "own_explanation"].includes(fc.qualitativeChoice) && typeof fw.confirmFuzzyCandidate === "function") {
                // Qualitative confirmation ONLY — strictly NO numeric membershipDegree assigned
                fw.confirmFuzzyCandidate(existingPend.candidateId, {
                  qualitativeDegree: fc.qualitativeChoice,
                  contextId: fc.contextLabel.toLocaleLowerCase("tr-TR").replace(/[^a-zçğıöşü0-9]+/giu, "_") || "genel"
                });
              } else if (fc.clarificationQuestionTr) {
                existingPend.clarificationQuestionTr = fc.clarificationQuestionTr;
                existingPend.confirmationPromptTr = fc.clarificationQuestionTr;
              }
            }
          }
        }
      }
    } catch (err) {
      const msg = err && err.message ? err.message : "Önerme taslakları doğrulanamadı.";
      if (msg.includes(String(MAX_ACCEPTED)) || msg.includes("24")) {
        showToast(`Oturumda en fazla ${MAX_ACCEPTED} onaylı önerme tutulabilir. Biçimsel analiz olmadan devam edebilirsin.`);
      } else {
        showToast(`${msg} Biçimsel analiz olmadan devam edebilirsin.`);
      }
      syncSadeState();
      render();
      return;
    }

    syncSadeState();
    state.pendingOmegaDraft = null;
    handleSubmitCustomAnswer(rawSource, newlyConfirmed, preSubmitSnapshot);
  }

  async function handleSubmitCustomAnswer(overrideText, confirmedClaims = null, preCapturedSnapshot = null) {
    if (state.isLoading) return;
    state.customDraft = "";
    const input = doc ? doc.getElementById("customAnswerInput") : null;
    const text = (typeof overrideText === "string" && overrideText.trim())
      ? overrideText.trim()
      : (input ? input.value.trim() : "");
    if (text.length < 4) {
      showToast("Lütfen düşünceni en az birkaç kelimeyle ifade et.");
      if (input && typeof input.focus === "function") input.focus();
      return;
    }

    state.historySnapshots.push(preCapturedSnapshot || captureHistorySnapshot());

    const currentStageInfo = getStageMeta(state.stage);
    const localAnalysis = analyzeLocalCustomAnswer(text);
    const localFallacy = detectLocalFallacy(text);
    const maxSt = getMaxStages();

    const customSourceMeta = {
      stage: state.stage,
      stageLabel: `${currentStageInfo.roman}. ${currentStageInfo.name} (Serbest Yanıt)`,
      question: state.currentNode?.question || "",
      quote: text,
      sourceType: "custom_heuristic",
      confirmedScopes: Array.isArray(confirmedClaims) ? confirmedClaims.map(c => c.scope) : []
    };
    // Apply local analysis immediately if offline or final stage
    if (!canReachBackend() || state.stage >= maxSt) {
      applyChoiceEffects(localAnalysis, customSourceMeta);
      state.lastFallacyNote = localFallacy;
      if (localFallacy && !state.fallaciesDetected.some(f => f.name === localFallacy.name)) {
        state.fallaciesDetected.push({ ...localFallacy, stage: state.stage });
      }
    }

    const transcriptIdx = state.transcript.length;
    state.transcript.push({
      stage: state.stage,
      stageLabel: `${currentStageInfo.roman}. ${currentStageInfo.name} (Serbest Yanıt)`,
      roleName: currentStageInfo.name,
      isCustom: true,
      rawText: text,
      question: state.currentNode.question,
      containsHistoricalMemory: Boolean(state.currentNode?.containsHistoricalMemory || state.currentNode?.sadeStrategyMeta?.containsHistoricalMemory),
      externalSafeQuestion: state.currentNode?.externalSafeQuestion || state.currentNode?.sadeStrategyMeta?.externalSafeQuestionText || null,
      chosenLabel: `“${text}”`,
      chosenSub: "Kullanıcının kendi ifadesi",
      effects: { ...localAnalysis.effects },
      fallacy: localFallacy,
      confirmedPropositions: Array.isArray(confirmedClaims) ? confirmedClaims.map(c => ({ ...c })) : [],
      inferredAxioms: localAnalysis.axioms.map(a => AXIOM_LABELS[a] || a)
    });

    if (state.stage === 4 && state.elenchusTriggered) {
      state.elenchusTriggered.resolved = true;
      state.elenchusTriggered.resolutionType = "custom_synthesis";
    }

    if (state.stage >= maxSt) {
      finishDialogue();
      return;
    }

    const nextStage = state.stage + 1;
    state.stage = nextStage;
    updateAxiomBadge();

    let elenchusBadge = null;
    if (nextStage === 4 && state.tensionsDetected.length > 0) {
      const rule = state.tensionsDetected[0];
      state.elenchusTriggered = {
        type: "contradiction",
        title: rule.title,
        axiomA: AXIOM_LABELS[rule.a],
        axiomB: AXIOM_LABELS[rule.b],
        resolved: false
      };
      elenchusBadge = { a: AXIOM_LABELS[rule.a], b: AXIOM_LABELS[rule.b] };
    }

    const strategyForTurn = resolveLiveStrategyForNextTurn(text);

    if (canReachBackend()) {
      state.isLoading = true;
      render();
      scrollTopSmooth();
      const sessionEpoch = state.sessionEpoch;
      const aiNode = await requestHybridNode(nextStage, state.activeDomainLabel, text, strategyForTurn?.selected || null);
      if (sessionEpoch !== state.sessionEpoch || state.view !== "dialogue") return;
      state.isLoading = false;
      if (aiNode) {
        const hasStructuredAiAnalysis = Boolean(
          aiNode.answerAnalysis && typeof aiNode.answerAnalysis === "object" && (
            Array.isArray(aiNode.answerAnalysis.axioms) ||
            (aiNode.answerAnalysis.effects && typeof aiNode.answerAnalysis.effects === "object")
          )
        );
        const analysis = hasStructuredAiAnalysis
          ? { effects: aiNode.answerAnalysis.effects || {}, axioms: Array.isArray(aiNode.answerAnalysis.axioms) ? aiNode.answerAnalysis.axioms : [] }
          : localAnalysis;
        applyChoiceEffects(analysis, customSourceMeta);
        const aiFallacy = (aiNode.answerAnalysis && aiNode.answerAnalysis.fallacyCheck && aiNode.answerAnalysis.fallacyCheck.detected)
          ? aiNode.answerAnalysis.fallacyCheck
          : localFallacy;
        state.lastFallacyNote = aiFallacy || null;
        if (aiFallacy && !state.fallaciesDetected.some(f => f.name === aiFallacy.name)) {
          state.fallaciesDetected.push({ ...aiFallacy, stage: state.stage - 1 });
        }
        if (state.transcript[transcriptIdx]) {
          state.transcript[transcriptIdx].inferredAxioms = analysis.axioms.map(a => AXIOM_LABELS[a] || a);
          state.transcript[transcriptIdx].effects = { ...(analysis.effects || localAnalysis.effects) };
          state.transcript[transcriptIdx].fallacy = aiFallacy || null;
        }
        if (nextStage === 4 && !elenchusBadge && state.tensionsDetected.length > 0) {
          const rule = state.tensionsDetected[0];
          elenchusBadge = { a: AXIOM_LABELS[rule.a], b: AXIOM_LABELS[rule.b] };
        }
        showNextDialogueNode({ ...aiNode, elenchusBadge }, strategyForTurn, nextStage, "gemini");
        return;
      }
      // Fallback if backend failed after not applying localAnalysis
      applyChoiceEffects(localAnalysis, customSourceMeta);
    }

    state.activeSource = "local";
    const snippet = text.length > 90 ? text.slice(0, 87) + "..." : text;
    const fallbackNode = buildLocalNextNode(nextStage, {
      label: text,
      reflection: `“${snippet}” diyerek özgün bir bakış açısı getirdin. Şimdi bu yaklaşımının mantıksal sınırını birlikte sınayalım:`
    });
    showNextDialogueNode(fallbackNode, strategyForTurn, nextStage, "local");
    scrollTopSmooth();
  }

  async function startDialogueFlow(preferredDilemma, manualTopicText, continuationPayload = null, { guided = false } = {}) {
    state.guidedDialogue = guided;
    if (guided) {
      cancelActiveSemanticRequest();
      state.rememberedGuidedPreference = readRememberedGuidedPreference();
    }
    state.guidedDialoguePreference = guided ? state.rememberedGuidedPreference : null;
    const cleanCustomTopic = typeof manualTopicText === "string" ? manualTopicText.trim().slice(0, 260) : "";
    state.followUpPilot = !guided && state.followUpPilotRequested
      ? { assignment: null, recordLearning: state.followUpLearningRequested }
      : null;
    state.followUpPilotRequested = false;
    state.followUpLearningRequested = false;
    state.isLoading = false;
    state.customTopic = cleanCustomTopic;
    state.dialogueId = (continuationPayload && continuationPayload.childDialogueId)
      ? continuationPayload.childDialogueId
      : ("dlg_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5));
    state.parentDialogueId = (continuationPayload && continuationPayload.seed)
      ? continuationPayload.seed.parentDialogueId
      : null;
    state.continuitySeed = (continuationPayload && continuationPayload.seed)
      ? continuationPayload.seed
      : null;
    state.contextTransferOptIn = false;
    state.portraitResult = null;
    state.lastKnowledgePlan = null;
    state.portraitUserCorrections = [];
    state.portraitReasoningRevision = 1;
    state.openEvidenceClaimId = null;
    state.openCorrectionClaimId = null;
    state.detailedAnalysisExpanded = false;
    state.activeLaunchGuard = false;
    const fallbackDilemma = preferredDilemma || pickRandomDilemma(state.lastDilemmaId);
    state.currentDilemma = fallbackDilemma;
    state.lastDilemmaId = fallbackDilemma.id;
    state.activeDomainLabel = cleanCustomTopic
      ? (cleanCustomTopic.length > 36 ? cleanCustomTopic.slice(0, 33) + "..." : cleanCustomTopic)
      : (preferredDilemma ? preferredDilemma.domain : "rastgele");
    state.stage = 1;
    state.vectors = { epistemology: 0, ethics: 0, agency: 0, ontology: 0, society: 0, meaning: 0 };
    state.poleWeights = createEmptyPoleWeights();
    state.axioms = [];
    state.axiomSources = {};
    state.tensionsDetected = [];
    state.openRelationId = null;
    state.fallaciesDetected = [];
    state.lastFallacyNote = null;
    state.sessionEpoch += 1;
    state.semanticRequestSeq += 1;
    state.pendingOmegaDraft = null;
    state.customDraft = "";
    sade.clear();
    syncSadeState();
    state.lastFollowUpHint = null;
    state.activeStrategyTurn = null;
    state.elenchusTriggered = null;
    state.adaptiveDeepeningUsed = false;
    state.adaptiveBonusStages = 0;
    state.lastLongRangeTension = null;
    state.adaptiveDeepeningOffer = null;
    state.transcript = [];
    state.selectedMapNodeIdx = 0;
    state.philosopherInsightCache = {};
    state.aiMatchedPhilosophers = null;
    state.isMatchingPhilosophers = false;
    state.hybridPortrait = null;
    state.isSynthesizingPortrait = false;
    state.arenaCritiques = null;
    state.arenaSeenIds = [];
    state.activeArenaDuel = null;
    state.isLoadingArenaDuel = false;
    state.arenaDuelDraft = "";
    invalidateActiveArenaDuelRequest();
    state.arenaDuelHistory = {};
    state.isLoadingArena = false;
    clearResultRevealTimers();
    state.resultRevealDone = false;
    state.philosopherRevealDone = false;
    state.philosopherChipsAnimated = false;
    state.historySnapshots = [];
    state.view = "dialogue";
    updateAxiomBadge();

    if (canReachBackend()) {
      state.isLoading = true;
      render();
      scrollTopSmooth();
      const sessionEpoch = state.sessionEpoch;
      const aiNode = await requestHybridNode(1, state.activeDomainLabel);
      if (sessionEpoch !== state.sessionEpoch || state.view !== "dialogue") return;
      state.isLoading = false;
      if (aiNode) {
        const extractTopicFromTag = (tagStr) => {
          const raw = String(tagStr || "").trim();
          if (!raw) return "";
          const parts = raw.split("·");
          const candidate = (parts.length > 1 ? parts.slice(1).join("·") : raw).trim();
          if (!candidate || /^soru\s+[ivx0-9]+$/i.test(candidate)) return "";
          return candidate
            .toLocaleLowerCase("tr-TR")
            .replace(/(^|\s|&\s*)([a-zçğıöşü])/gu, (m, p1, p2) => p1 + p2.toLocaleUpperCase("tr-TR"))
            .replace(/\bVe\b/g, "ve")
            .replace(/\bİle\b/g, "ile");
        };
        const resolvedTopic = cleanCustomTopic
          ? state.activeDomainLabel
          : (aiNode.theme || aiNode.domain || extractTopicFromTag(aiNode.tag) || (preferredDilemma ? preferredDilemma.domain : ""));
        if (resolvedTopic && resolvedTopic.toLocaleLowerCase("tr-TR") !== "rastgele") {
          state.activeDomainLabel = resolvedTopic;
          state.openingTopicLabel = resolvedTopic;
        }
        state.currentNode = {
          ...aiNode,
          elenchusBadge: null
        };
        render();
        renderReasoningDrawer();
        return;
      }
    }

    // Local built-in rational fallback
    state.activeSource = "local";
    if (cleanCustomTopic) {
      state.openingTopicLabel = state.activeDomainLabel;
      recordSeenTheme(cleanCustomTopic.slice(0, 40));
      state.currentNode = buildLocalCustomOpening(cleanCustomTopic);
    } else {
      state.activeDomainLabel = fallbackDilemma.domain;
      state.openingTopicLabel = fallbackDilemma.domain;
      recordSeenTheme(fallbackDilemma.domain);
      state.currentNode = {
        tag: `SORU I · ${fallbackDilemma.domain.toUpperCase()}`,
        reflection: null,
        elenchusBadge: null,
        question: fallbackDilemma.question,
        context: fallbackDilemma.context,
        options: fallbackDilemma.options
      };
    }
    render();
    renderReasoningDrawer();
    scrollTopSmooth();
  }

  function startGuidedDialogue() {
    const key = "socratest_last_guided_opening_v1";
    let previousId = state.lastGuidedOpeningId;
    try { previousId ||= sessionStorageImpl?.getItem(key); } catch {}

    const opening = nextGuidedOpening(previousId);
    state.lastGuidedOpeningId = opening.id;
    // Remember only the opening ID for this tab. / Bu sekmede yalnızca açılışın kimliğini tut.
    try { sessionStorageImpl?.setItem(key, opening.id); } catch {}
    return startDialogueFlow({
      ...opening,
      context: "Ne yapardın? Bir cümleyle nedenini yaz.",
      options: []
    }, null, null, { guided: true });
  }

  async function handleSelectOption(optionIndex) {
    if (state.isLoading) return;
    const opt = state.currentNode && state.currentNode.options[optionIndex];
    if (!opt) return;

    state.historySnapshots.push({
      stage: state.stage,
      currentNode: state.currentNode,
      vectors: { ...state.vectors },
      poleWeights: clonePoleWeights(state.poleWeights),
      axioms: [...state.axioms],
      tensionsDetected: [...state.tensionsDetected],
      fallaciesDetected: [...state.fallaciesDetected],
      lastFallacyNote: state.lastFallacyNote,
      sadeSnapshot: sade.snapshot(),
      axiomSources: { ...state.axiomSources },
      confirmedPropositions: state.confirmedPropositions.map(p => ({ ...p })),
      formalFindings: state.formalFindings.map(f => ({ ...f })),
      lastFollowUpHint: state.lastFollowUpHint,
      activeStrategyTurn: state.activeStrategyTurn ? JSON.parse(JSON.stringify(state.activeStrategyTurn)) : null,
      elenchusTriggered: state.elenchusTriggered ? { ...state.elenchusTriggered } : null,
      transcript: state.transcript.map(t => ({ ...t }))
    });

    const currentStageInfo = getStageMeta(state.stage);
    state.customDraft = "";
    state.lastFallacyNote = null;
    applyChoiceEffects(opt, {
      stage: state.stage,
      stageLabel: `${currentStageInfo.roman}. ${currentStageInfo.name}`,
      question: state.currentNode?.question || "",
      quote: opt.label,
      sourceType: "choice",
      confirmedScopes: []
    });

    state.transcript.push({
      stage: state.stage,
      stageLabel: `${currentStageInfo.roman}. ${currentStageInfo.name}`,
      roleName: currentStageInfo.name,
      isCustom: false,
      question: state.currentNode.question,
      containsHistoricalMemory: Boolean(state.currentNode?.containsHistoricalMemory || state.currentNode?.sadeStrategyMeta?.containsHistoricalMemory),
      externalSafeQuestion: state.currentNode?.externalSafeQuestion || state.currentNode?.sadeStrategyMeta?.externalSafeQuestionText || null,
      chosenLabel: opt.label,
      chosenSub: opt.sub || "",
      effects: opt.effects ? { ...opt.effects } : {},
      fallacy: null,
      inferredAxioms: (opt.axioms || []).map(a => AXIOM_LABELS[a] || a)
    });

    if (state.stage === 4 && state.elenchusTriggered) {
      state.elenchusTriggered.resolved = true;
      state.elenchusTriggered.resolutionType = opt.resolveType || "answered";
    }

    if (state.stage >= getMaxStages()) {
      finishDialogue();
      return;
    }

    const nextStage = state.stage + 1;
    state.stage = nextStage;
    updateAxiomBadge();

    // Prepare Elenchus metadata on stage 4 before hybrid request
    let elenchusBadge = null;
    if (nextStage === 4 && state.tensionsDetected.length > 0) {
      const rule = state.tensionsDetected[0];
      state.elenchusTriggered = {
        type: "contradiction",
        title: rule.title,
        axiomA: AXIOM_LABELS[rule.a],
        axiomB: AXIOM_LABELS[rule.b],
        resolved: false
      };
      elenchusBadge = {
        a: AXIOM_LABELS[rule.a],
        b: AXIOM_LABELS[rule.b]
      };
    }

    const strategyForTurn = resolveLiveStrategyForNextTurn(opt?.label || "");

    if (canReachBackend()) {
      state.isLoading = true;
      render();
      scrollTopSmooth();
      const sessionEpoch = state.sessionEpoch;
      const aiNode = await requestHybridNode(nextStage, state.activeDomainLabel, opt?.label || "", strategyForTurn?.selected || null);
      if (sessionEpoch !== state.sessionEpoch || state.view !== "dialogue") return;
      state.isLoading = false;
      if (aiNode) {
        showNextDialogueNode({
          ...aiNode,
          elenchusBadge
        }, strategyForTurn, nextStage, "gemini");
        return;
      }
    }

    state.activeSource = "local";
    showNextDialogueNode(buildLocalNextNode(nextStage, opt), strategyForTurn, nextStage, "local");
    scrollTopSmooth();
  }

  function handleStepBack() {
    if (state.isLoading || !state.historySnapshots.length) return;
    state.sessionEpoch += 1;
    state.semanticRequestSeq += 1;
    const prev = state.historySnapshots.pop();
    const abandonedNode = state.currentNode;
    if (abandonedNode?.followUpRating) {
      changeFollowUpVote(abandonedNode, null);
    }
    state.stage = prev.stage;
    state.currentNode = prev.currentNode;
    state.vectors = prev.vectors;
    state.poleWeights = prev.poleWeights || createEmptyPoleWeights();
    state.axioms = prev.axioms;
    state.tensionsDetected = prev.tensionsDetected;
    state.fallaciesDetected = prev.fallaciesDetected || [];
    state.lastFallacyNote = prev.lastFallacyNote || null;
    state.pendingOmegaDraft = null;
    state.lastKnowledgePlan = null;
    state.axiomSources = prev.axiomSources ? { ...prev.axiomSources } : {};
    state.confirmedPropositions = Array.isArray(prev.confirmedPropositions) ? prev.confirmedPropositions.map(p => ({ ...p })) : [];
    state.formalFindings = Array.isArray(prev.formalFindings) ? prev.formalFindings.map(f => ({ ...f })) : [];
    state.lastFollowUpHint = prev.lastFollowUpHint || null;
    if (prev.sadeSnapshot) {
      sade.restore(prev.sadeSnapshot);
      syncSadeState();
    } else {
      sade.clear();
      syncSadeState();
    }
    state.activeStrategyTurn = prev.activeStrategyTurn ? JSON.parse(JSON.stringify(prev.activeStrategyTurn)) : null;
    state.elenchusTriggered = prev.elenchusTriggered;
    if (typeof prev.adaptiveDeepeningUsed === "boolean") state.adaptiveDeepeningUsed = prev.adaptiveDeepeningUsed;
    if (typeof prev.adaptiveBonusStages === "number") state.adaptiveBonusStages = prev.adaptiveBonusStages;
    state.lastLongRangeTension = prev.lastLongRangeTension || null;
    state.adaptiveDeepeningOffer = null;
    state.transcript = prev.transcript;
    updateAxiomBadge();
    render();
    renderReasoningDrawer();
  }

  async function triggerAdaptiveDeepening() {
    if (state.isLoading || state.adaptiveDeepeningUsed || !state.adaptiveDeepeningOffer?.shouldOffer) {
      return false;
    }
    const offer = state.adaptiveDeepeningOffer;
    const tension = offer.tension;
    if (!tension) return false;
    clearResultRevealTimers();
    state.adaptiveDeepeningUsed = true;
    state.adaptiveBonusStages = 1;
    state._sadeFinalSignalDialogueId = null;
    state.adaptiveDeepeningOffer = null;
    state.lastLongRangeTension = tension;
    const nextStage = state.transcript.length + 1;
    state.stage = nextStage;
    state.view = "dialogue";

    const fallbackNode = {
      tag: "DERİNLEŞME TURU · SINIR SINAMASI",
      reflection: tension.summaryTr,
      question: tension.confrontationPromptTr,
      context: `${tension.earlierStage}. turdaki duruşun ile ${tension.currentStage}. turdaki yanıtın arasındaki sınırı netleştirmek için SADE tarafından açılan ek tur.`,
      options: state.guidedDialogue ? [] : [
        {
          label: "Önceki ilkem geçerliliğini korur; son yanıtım yalnızca dar bir istisnaydı",
          sub: "Genel kuralı koruyup istisnanın sınırını daraltıyorum.",
          effects: { ethics: 8, epistemology: 6 },
          axioms: []
        },
        {
          label: "Somut koşullar ve insan etkisi, soyut ilkeden daha belirleyicidir",
          sub: "İlkeyi mutlak görmek yerine duruma göre esnetiyorum.",
          effects: { ethics: -8, society: 6 },
          axioms: []
        },
        {
          label: "İkisi arasında henüz tam çizemediğim bir gerilim var; ölçütü yeniden kurmalıyım",
          sub: "Kendi yaklaşımımdaki sınır belirsizliğini kabul ediyorum.",
          effects: { epistemology: 10 },
          axioms: []
        }
      ],
      adaptiveFollowUp: {
        kind: "boundary_confrontation",
        quote: tension.currentQuote,
        question: tension.confrontationPromptTr,
        explanation: tension.explanationTr,
        improvised: false,
        moveType: "boundary_confrontation",
        toneRegister: "balanced"
      }
    };

    const lastTurn = state.transcript[state.transcript.length - 1];
    const lastAnswerText = lastTurn?.rawText || lastTurn?.chosenLabel || "";
    if (canReachBackend() && typeof fetchHybridStep === "function") {
      state.isLoading = true;
      render();
      try {
        const strategyForTurn = resolveLiveStrategyForNextTurn(lastAnswerText);
        const hybridNode = await fetchHybridStep(nextStage, lastAnswerText, null, strategyForTurn?.selected || null);
        state.isLoading = false;
        if (hybridNode && typeof hybridNode.question === "string" && hybridNode.question.trim().length > 10) {
          state.currentNode = {
            ...fallbackNode,
            reflection: hybridNode.reflection || fallbackNode.reflection,
            question: hybridNode.question,
            options: state.guidedDialogue ? [] : (Array.isArray(hybridNode.options) && hybridNode.options.length >= 2 ? hybridNode.options : fallbackNode.options),
            adaptiveFollowUp: {
              ...fallbackNode.adaptiveFollowUp,
              question: hybridNode.question,
              improvised: true
            }
          };
          state.activeSource = "gemini";
          render();
          if (state.drawerOpen) renderReasoningDrawer();
          return true;
        }
      } catch (_) {
        state.isLoading = false;
      }
    }

    state.currentNode = fallbackNode;
    render();
    if (state.drawerOpen) renderReasoningDrawer();
    return true;
  }

  function finishDialogue() {
    state.adaptiveDeepeningOffer = evaluateAdaptiveDeepening({
      transcript: state.transcript,
      tensionsDetected: state.tensionsDetected,
      formalFindings: state.formalFindings,
      adaptiveDeepeningUsed: state.adaptiveDeepeningUsed
    });
    if (state.adaptiveDeepeningOffer?.tension) {
      state.lastLongRangeTension = state.adaptiveDeepeningOffer.tension;
    }
    if (state.dialogueId && state._sadeFinalSignalDialogueId !== state.dialogueId) {
      state._sadeFinalSignalDialogueId = state.dialogueId;
      const finalAnswer = Array.isArray(state.transcript) && state.transcript.length
        ? state.transcript[state.transcript.length - 1]
        : null;
      if (finalAnswer) {
        recordSadeTurnExperience({
          answerText: finalAnswer.rawText || finalAnswer.chosenLabel || "",
          strategy: state.activeStrategyTurn || null,
          sourceMode: state.activeSource === "gemini" ? "gemini" : "local"
        });
      }
    }
    const archetype = computeArchetype();
    const consistency = computeConsistencyScore();
    const portraitRes = buildCurrentPortraitResult();
    const entry = {
      id: Date.now(),
      dialogueId: state.dialogueId,
      parentDialogueId: state.parentDialogueId || null,
      originatingQuestionText: state.continuitySeed ? state.continuitySeed.originatingQuestionText : null,
      timestamp: Date.now(),
      date: new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
      domain: state.activeDomainLabel !== "rastgele"
        ? state.activeDomainLabel
        : (state.currentDilemma ? state.currentDilemma.domain : "Felsefi Diyalog"),
      archetypeName: portraitRes.portrait.portraitTitle || archetype.name,
      portraitVersion: portraitRes.portrait.portraitVersion || "5.5.0",
      greek: archetype.greek,
      consistency,
      axiomCount: state.axioms.length,
      vectors: { ...state.vectors },
      source: state.activeSource,
      openingTopic: state.openingTopicLabel || null,
      topicShiftNote: state.topicShiftNote || "",
      portraitSummary: portraitRes.portrait.portraitSummary || "",
      confirmedPositions: (portraitRes.portrait.confirmedPositions || []).slice(0, 6).map(cp => ({
        claimId: cp.claimId,
        textTr: cp.textTr,
        supportingQuote: cp.supportingQuote || "",
        supportingQuestion: cp.supportingQuestion || "",
        relevantContext: cp.relevantContext || ""
      })),
      transcript: (state.transcript || []).map(t => ({
        stage: t.stage,
        stageLabel: t.stageLabel,
        question: t.question,
        chosenLabel: t.chosenLabel,
        isCustom: Boolean(t.isCustom)
      }))
    };
    // Prevent duplicate archive entries for the same dialogueId (§17)
    state.savedArchive = state.savedArchive.filter(a => String(a.dialogueId || "") !== String(state.dialogueId));
    state.savedArchive.unshift(entry);
    saveArchiveToStorage();
    try {
      s06Memory.recordCompletedDialogue({
        dialogueId: state.dialogueId,
        parentDialogueId: state.parentDialogueId || null,
        originatingQuestionText: state.continuitySeed ? state.continuitySeed.originatingQuestionText : null,
        topic: entry.domain,
        portraitResult: portraitRes,
        transcript: state.transcript,
        vectors: state.vectors,
        consistencyScore: consistency
      });
    } catch (_) {}
    clearResultRevealTimers();
    const reduced = prefersReducedMotion() || typeof requestAnimationFrameImpl !== "function";
    state.resultRevealDone = reduced;
    state.philosopherRevealDone = reduced;
    state.philosopherChipsAnimated = reduced;
    state.view = "result";
    updateAxiomBadge();
    if (canReachBackend()) {
      state.isMatchingPhilosophers = true;
    }
    render();
    scrollTopSmooth();
    if (!reduced) {
      state._philRevealTimer = setTimeoutImpl(() => {
        state.philosopherRevealDone = true;
        state._philRevealTimer = null;
        if (state.view === "result" && !state.isMatchingPhilosophers) {
          revealPhilosophersInPlace();
        }
      }, 1750);
    }
    if (canReachBackend()) {
      state.isSynthesizingPortrait = true;
      fetchAIMatchedPhilosophers(archetype);
      fetchHybridPortraitSynthesis(portraitRes);
    }
  }

  return {
    finalizeNextDialogueNode,
    showNextDialogueNode,
    captureHistorySnapshot,
    enrichOmegaDraftWithGemini,
    openOmegaDraftPreview,
    handleCustomAnswerIntent,
    cancelOmegaDraft,
    submitCustomWithoutFormal,
    confirmOmegaDraftAndSubmit,
    handleSubmitCustomAnswer,
    startDialogueFlow,
    startGuidedDialogue,
    handleSelectOption,
    handleStepBack,
    triggerAdaptiveDeepening,
    finishDialogue
  };
}
