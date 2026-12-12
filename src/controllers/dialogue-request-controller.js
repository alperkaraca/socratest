/**
 * Dialogue Hybrid Request & Portrait Synthesis Controller Module
 * (Frontend Modularization Phase 4B — Aşama 4).
 *
 * Orchestrates privacy-gated hybrid node requests, live memory consent &
 * revision verification, outbound payload sanitization, stale async response
 * guards, AI philosopher matching, and hybrid portrait synthesis via explicit
 * dependencies.
 *
 * Security order invariant (Sprint 06 / Sprint 07):
 *   1. Acquire Turnstile token
 *   2. Re-evaluate live consent, sendPriorContextToLlm, memory revision & sessionEpoch
 *   3. Build & sanitize outbound payload (s07Knowledge.sanitizeOutboundPayload)
 *   4. Send fetch with AbortController timeout
 *   5. Re-validate post-fetch AND post-response.json() before applying any result
 */

export function createDialogueRequestController({
  state,
  sade,
  s06Memory,
  s07Knowledge,
  doc = typeof document !== "undefined" ? document : null,
  fetchImpl = typeof fetch === "function" ? (...args) => fetch(...args) : null,
  AbortControllerImpl = typeof AbortController === "function" ? AbortController : null,
  setTimeoutImpl = setTimeout,
  clearTimeoutImpl = clearTimeout,
  apiEndpoint = "/api/socratest",
  canReachBackend = () => false,
  getTurnstileTokenPayload = async () => ({}),
  constants = {},
  helpers = {}
} = {}) {
  const {
    AXIOM_LABELS = {},
    SADE_BRAIN_MODEL = null
  } = constants;

  const {
    buildSocraticMoveBrief,
    recommendSadeMoveFromExperience,
    requiresWrittenExample,
    recordSeenTheme = () => {},
    showToast = () => {},
    revealPhilosophersInPlace = () => {},
    renderReasoningDrawer = () => {}
  } = helpers;

  function readFreshMemoryGateState() {
    try {
      const currentFullLocal = state.privacyMode === "full_local" || !canReachBackend();
      if (currentFullLocal) {
        return {
          fullLocal: true,
          allowMemoryToLlm: false,
          revisionKey: "full_local",
          activeConfirmedIds: new Set()
        };
      }
      const snap = typeof s06Memory.getSnapshot === "function" ? s06Memory.getSnapshot() : null;
      const prefs = snap?.preferences || null;
      // Fail-closed: require explicit boolean true from both stored preference and controller gate
      const explicitPref = Boolean(prefs && prefs.mode !== "off" && prefs.sendPriorContextToLlm === true);
      const controllerCheck = typeof s06Memory.canSendPriorContextToLlm === "function"
        ? s06Memory.canSendPriorContextToLlm(false) === true
        : false;
      const allowMemoryToLlm = explicitPref === true && controllerCheck === true;

      const memories = Array.isArray(snap?.memories) ? snap.memories : [];
      const activeConfirmedIds = new Set();
      const revParts = [];
      for (const m of memories) {
        if (!m || typeof m !== "object") continue;
        const id = String(m.memoryId || m.id || "");
        const rev = Number(m.memoryRevision ?? m.revision ?? 0);
        const st = String(m.status || "");
        const conf = String(m.confirmationStatus || "");
        const retracted = m.retracted === true || Boolean(m.deletedAt);
        const updatedAt = String(m.updatedAt || "");
        const wording = `${m.originalUserWording || ""}|${m.normalizedInterpretation || ""}|${m.summaryTr || ""}|${m.position || ""}`;
        let h = 2166136261;
        for (let i = 0; i < wording.length; i++) {
          h ^= wording.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        const contentDigest = (h >>> 0).toString(16);
        revParts.push(`${id}:${rev}:${st}:${conf}:${retracted ? 1 : 0}:${updatedAt}:${contentDigest}`);
        if (id && !retracted && (st === "confirmed" || st === "active_confirmed") && conf === "user_confirmed") {
          activeConfirmedIds.add(id);
        }
      }
      revParts.sort();
      const revisionKey = `${prefs?.mode || "unknown"}|${prefs?.usePriorMemoryInDialogues === true ? 1 : 0}|${prefs?.sendPriorContextToLlm === true ? 1 : 0}|${revParts.join(",")}`;
      return {
        fullLocal: false,
        allowMemoryToLlm,
        revisionKey,
        activeConfirmedIds
      };
    } catch (_) {
      // Fail-closed on any ambiguous or throwing consent/snapshot state
      return {
        fullLocal: false,
        allowMemoryToLlm: false,
        revisionKey: "error_fail_closed",
        activeConfirmedIds: new Set()
      };
    }
  }

  async function requestHybridNode(stage, domainLabel, customAnswer, sadeStrategy = null) {
    if (!canReachBackend() || state.privacyMode === "full_local") return null;

    const reqEpoch = state.sessionEpoch;
    const preGate = readFreshMemoryGateState();
    if (preGate.fullLocal) return null;

    const controller = AbortControllerImpl ? new AbortControllerImpl() : null;
    const timeoutId = setTimeoutImpl(() => controller && controller.abort(), 14000);

    try {
      // 1. Acquire Turnstile token BEFORE assembling outbound memory context or payload
      const turnstilePayload = await getTurnstileTokenPayload();

      // 2. Immediately before fetch: re-verify session validity, full_local mode,
      //    live memory consent, and memory revision/deletion state (fail-closed)
      const postGate = readFreshMemoryGateState();
      if (
        state.sessionEpoch !== reqEpoch ||
        postGate.fullLocal ||
        state.privacyMode === "full_local" ||
        !canReachBackend()
      ) {
        clearTimeoutImpl(timeoutId);
        return null;
      }

      const allowMemoryToLlm = postGate.allowMemoryToLlm === true;
      const isFullLocal = false;
      const revisionChangedDuringTurnstile = postGate.revisionKey !== preGate.revisionKey;

      // If memory revision changed while Turnstile awaited (e.g. same-ID in-place edit or deletion),
      // never reuse stale pre-Turnstile historical strategy content: rebuild fresh or fall back safely.
      let effectiveStrategy = sadeStrategy;
      if (revisionChangedDuringTurnstile && sadeStrategy) {
        let rebuilt = null;
        try {
          const freshPlan = s07Knowledge.planKnowledgeStrategyForTurn({
            statementText: customAnswer || state.customTopic || domainLabel || "",
            sadeSession: sade?.session || null,
            sadeStrategy: null,
            memoryController: s06Memory,
            dialogueId: state.dialogueId || "",
            isFullLocalMode: isFullLocal
          });
          rebuilt = freshPlan?.effectiveStrategy?.selected || null;
        } catch (_) {
          rebuilt = null;
        }
        if (rebuilt && !rebuilt.containsHistoricalMemory && !rebuilt.memoryProvenance?.derivedFromHistoricalMemory) {
          effectiveStrategy = rebuilt;
        } else if (sadeStrategy.containsHistoricalMemory || sadeStrategy.memoryProvenance?.derivedFromHistoricalMemory) {
          effectiveStrategy = sadeStrategy.externalSafeQuestionText ? {
            questionId: String(sadeStrategy.questionId || "").replace(/continuity_with_tradition_bridge/g, "external_safe"),
            strategyType: String(sadeStrategy.strategyType || "").includes("continuity_with_tradition_bridge")
              ? "knowledge_scope_and_exception_test"
              : sadeStrategy.strategyType,
            questionText: sadeStrategy.externalSafeQuestionText,
            rationale: sadeStrategy.externalSafeRationale || "",
            externalSafeQuestionText: sadeStrategy.externalSafeQuestionText,
            externalSafeRationale: sadeStrategy.externalSafeRationale || "",
            containsHistoricalMemory: false,
            memoryProvenance: null
          } : null;
        }
      }

      // Rebuild outbound payload freshly from post-Turnstile consent & memory revision state
      const rawPayload = {
        stage,
        dialogueMode: state.dialogueMode || "classic",
        domain: domainLabel || "rastgele",
        customTopic: state.customTopic || "",
        customAnswer: customAnswer || "",
        vectors: state.vectors,
        axioms: state.axioms,
        tensions: state.tensionsDetected.map(t => ({
          title: t.title,
          a: AXIOM_LABELS[t.a] || t.a,
          b: AXIOM_LABELS[t.b] || t.b
        })),
        formalFindings: state.formalFindings.slice(-3),
        sadeMoveBrief: null,
        sadeStrategy: effectiveStrategy ? {
          questionId: effectiveStrategy.questionId,
          strategyType: effectiveStrategy.strategyType,
          questionText: effectiveStrategy.questionText,
          rationale: effectiveStrategy.rationale || "",
          externalSafeQuestionText: effectiveStrategy.externalSafeQuestionText || null,
          externalSafeRationale: effectiveStrategy.externalSafeRationale || "",
          containsHistoricalMemory: Boolean(effectiveStrategy.containsHistoricalMemory),
          memoryProvenance: effectiveStrategy.memoryProvenance || null
        } : null,
        memoryContext: (() => {
          try {
            if (!allowMemoryToLlm) {
              return null;
            }
            const ctx = s06Memory.planAuthorizedCrossDialogueContext({
              currentText: customAnswer || state.customTopic || domainLabel || "",
              currentTopic: state.customTopic || domainLabel || "",
              currentDialogueId: state.dialogueId || "",
              isFullLocalMode: isFullLocal
            });
            return (ctx && ctx.llmAuthorized === true && ctx.boundedLlmContext) ? ctx.boundedLlmContext : null;
          } catch (_) {
            return null;
          }
        })(),
        knowledgeContext: (() => {
          try {
            return s07Knowledge.buildHybridKnowledgePayload({
              statementText: customAnswer || state.customTopic || domainLabel || "",
              isFullLocalMode: isFullLocal,
              existingTurn: revisionChangedDuringTurnstile ? null : (state.lastKnowledgePlan?.knowledgeTurn || null)
            });
          } catch (_) {
            return null;
          }
        })(),
        transcript: state.transcript,
        seenThemes: state.seenThemes,
        ...turnstilePayload
      };

      const sanitizedPayload = s07Knowledge.sanitizeOutboundPayload(rawPayload, {
        allowHistoricalMemoryToLlm: allowMemoryToLlm,
        memoryController: s06Memory,
        activeConfirmedMemoryIds: postGate.activeConfirmedIds,
        memoryRevisionChanged: revisionChangedDuringTurnstile
      });
      const outboundPayload = {
        ...sanitizedPayload,
        sadeMoveBrief: (customAnswer && !state.followUpPilot) ? buildSocraticMoveBrief({
          answerText: customAnswer,
          transcript: sanitizedPayload.transcript || [],
          domain: domainLabel || "",
          customTopic: state.customTopic || "",
          strategy: sanitizedPayload.sadeStrategy || null,
          guidedPreference: state.guidedDialogue ? state.guidedDialoguePreference : null,
          learnedHint: recommendSadeMoveFromExperience(state.sadeExperience),
          experienceStore: state.sadeExperience,
          brainModel: SADE_BRAIN_MODEL,
          tensionsDetected: state.tensionsDetected,
          formalFindings: state.formalFindings
        }) : null
      };

      const res = await fetchImpl(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify(outboundPayload)
      });
      clearTimeoutImpl(timeoutId);

      // 3. Stale async response guard: discard if Undo/new session/full_local/consent revocation/memory revision changed in-flight
      const afterFetchGate = readFreshMemoryGateState();
      if (
        state.sessionEpoch !== reqEpoch ||
        afterFetchGate.fullLocal ||
        state.privacyMode === "full_local" ||
        (allowMemoryToLlm && !afterFetchGate.allowMemoryToLlm) ||
        (allowMemoryToLlm && afterFetchGate.revisionKey !== postGate.revisionKey)
      ) {
        return null;
      }

      let data = null;
      try { data = await res.json(); } catch (e) {}

      // 4. Post-response.json() stale async guard: re-verify session, full_local, consent & memory revision
      //    so a response parsed after an in-flight state mutation is NEVER applied to the session
      const afterJsonGate = readFreshMemoryGateState();
      if (
        state.sessionEpoch !== reqEpoch ||
        afterJsonGate.fullLocal ||
        state.privacyMode === "full_local" ||
        (allowMemoryToLlm && !afterJsonGate.allowMemoryToLlm) ||
        afterJsonGate.revisionKey !== postGate.revisionKey
      ) {
        return null;
      }

      if (res.status === 429 || (data && data.rateLimited)) {
        const waitSec = (data && data.retryAfter) ? data.retryAfter : 30;
        state.rateLimitInfo = { remaining: 0, limit: Number(res.headers.get("X-RateLimit-Limit")) || 30, retryAfter: waitSec };
        showToast(`Hız sınırı aşıldı (${waitSec} sn). Yerleşik motorla devam ediliyor.`);
        return null;
      }

      if (!res.ok) return null;
      if (data && data.rateLimit) {
        state.rateLimitInfo = data.rateLimit;
      }
      if (data && data.ok && data.node && Array.isArray(data.node.options) && data.node.options.length >= 2) {
        state.activeSource = "gemini";
        if (data.node.themeKey) recordSeenTheme(data.node.themeKey);
        return requiresWrittenExample(data.node.question) ? { ...data.node, options: [] } : data.node;
      }
      return null;
    } catch (err) {
      clearTimeoutImpl(timeoutId);
      return null;
    }
  }

  async function fetchAIMatchedPhilosophers(archetype) {
    const reqEpoch = state.sessionEpoch;
    const activeDialogueId = state.dialogueId;
    const controller = AbortControllerImpl ? new AbortControllerImpl() : null;
    const tid = setTimeoutImpl(() => controller && controller.abort(), 14000);
    try {
      const res = await fetchImpl(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          mode: "match_philosophers",
          ...(await getTurnstileTokenPayload()),
          archetypeName: archetype.name,
          vectors: state.vectors,
          axioms: state.axioms.map(a => AXIOM_LABELS[a] || a),
          transcript: state.transcript
        })
      });
      clearTimeoutImpl(tid);
      if (res.ok && state.sessionEpoch === reqEpoch && state.dialogueId === activeDialogueId && state.privacyMode !== "full_local") {
        const data = await res.json();
        if (state.sessionEpoch !== reqEpoch || state.dialogueId !== activeDialogueId || state.privacyMode === "full_local") {
          return;
        }
        if (data && data.rateLimit) state.rateLimitInfo = data.rateLimit;
        if (data && data.ok && Array.isArray(data.philosophers) && data.philosophers.length >= 2) {
          state.aiMatchedPhilosophers = data.philosophers;
          data.philosophers.forEach(p => {
            state.philosopherInsightCache[p.id] = {
              bio: p.bio,
              connection: p.connection,
              source: "gemini"
            };
          });
        }
      }
    } catch (e) {
      clearTimeoutImpl(tid);
    } finally {
      if (state.dialogueId === activeDialogueId) {
        state.isMatchingPhilosophers = false;
        if (state.view === "result" && state.philosopherRevealDone) {
          revealPhilosophersInPlace();
          renderReasoningDrawer();
        }
      }
    }
  }

  function applyHybridPortraitToDom() {
    const hp = state.hybridPortrait;
    if (!hp || state.view !== "result" || !doc) return;
    const titleEl = doc.getElementById("portraitMainTitle");
    const summaryEl = doc.getElementById("portraitMainSummary");
    const narrativeEl = doc.getElementById("maieuticNarrativeText");
    const finalQEl = doc.getElementById("socratesFinalQuestionText");
    const badgeEl = doc.getElementById("portraitSourceBadge");
    if (titleEl && hp.portraitTitle) titleEl.textContent = hp.portraitTitle;
    if (summaryEl && hp.portraitSummary) summaryEl.textContent = hp.portraitSummary;
    if (narrativeEl && hp.maieuticSynthesis) narrativeEl.textContent = hp.maieuticSynthesis;
    if (finalQEl && hp.closingQuestion) finalQEl.textContent = `“${hp.closingQuestion}”`;
    if (badgeEl) badgeEl.textContent = "SADE kanıtları · Gemini özgün sentezi";
  }

  async function fetchHybridPortraitSynthesis(portraitRes) {
    if (!canReachBackend()) return;
    const reqEpoch = state.sessionEpoch;
    const activeDialogueId = state.dialogueId;
    const controller = AbortControllerImpl ? new AbortControllerImpl() : null;
    const tid = setTimeoutImpl(() => controller && controller.abort(), 14000);
    try {
      const evidence = portraitRes?.evidence || {};
      const confirmedStatements = (evidence.confirmedUserStatements || [])
        .map(s => s.effectiveText || s.text || "")
        .filter(Boolean)
        .slice(0, 8);
      const concepts = (evidence.concepts || evidence.observedConcepts || [])
        .map(c => c.labelTr || c.key || "")
        .filter(Boolean)
        .slice(0, 6);
      const tensions = (portraitRes?.portrait?.tensions || state.tensionsDetected || [])
        .map(t => t.titleTr || t.title || "")
        .filter(Boolean)
        .slice(0, 4);
      const lastCustom = [...(state.transcript || [])].reverse().find(t => t?.isCustom)?.rawText || "";
      const toneBrief = buildSocraticMoveBrief({ answerText: lastCustom, transcript: state.transcript });

      const res = await fetchImpl(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          mode: "portrait_synthesis",
          ...(await getTurnstileTokenPayload()),
          topic: portraitRes?.portrait?.topic || state.customTopic || state.activeDomainLabel || "Felsefi Sorgulama",
          dialogueMode: state.guidedDialogue ? "guided" : (state.dialogueMode || "classic"),
          toneRegister: toneBrief?.toneRegister || "balanced",
          confirmedStatements,
          concepts,
          tensions,
          transcript: (state.transcript || []).slice(-7).map(t => ({
            question: t.question || "",
            rawText: t.rawText || "",
            chosenLabel: t.chosenLabel || ""
          }))
        })
      });
      clearTimeoutImpl(tid);
      if (
        res.ok &&
        state.view === "result" &&
        state.dialogueId === activeDialogueId &&
        state.sessionEpoch === reqEpoch &&
        state.privacyMode !== "full_local"
      ) {
        const data = await res.json();
        if (
          state.view !== "result" ||
          state.dialogueId !== activeDialogueId ||
          state.sessionEpoch !== reqEpoch ||
          state.privacyMode === "full_local"
        ) {
          return;
        }
        if (data && data.rateLimit) state.rateLimitInfo = data.rateLimit;
        if (data && data.ok && data.portrait && data.portrait.portraitTitle) {
          state.hybridPortrait = data.portrait;
          applyHybridPortraitToDom();
        }
      }
    } catch (_) {
      clearTimeoutImpl(tid);
    } finally {
      if (state.dialogueId === activeDialogueId) {
        state.isSynthesizingPortrait = false;
        const badgeEl = doc ? doc.getElementById("portraitSourceBadge") : null;
        if (badgeEl && !state.hybridPortrait && state.view === "result") {
          badgeEl.textContent = "SADE yerel kanıt sentezi";
        }
      }
    }
  }

  return {
    readFreshMemoryGateState,
    requestHybridNode,
    fetchAIMatchedPhilosophers,
    applyHybridPortraitToDom,
    fetchHybridPortraitSynthesis
  };
}
