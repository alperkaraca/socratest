/**
 * Arena Feedback, Reflective Review, Corrective Dialogue & User Contribution Controller
 * (Frontend Modularization Phase 3B.2).
 * Preserves all 10 consent, revocation, race-guard, full_local, HTTP 403/410/503,
 * HttpOnly cookie boundary, and non-auto-promotion invariants via explicit dependencies.
 */

export function createArenaLearningController({
  state,
  doc = typeof document !== "undefined" ? document : null,
  fetchImpl = (...args) => fetch(...args),
  canReachBackend,
  invalidateActiveArenaDuelRequest,
  persistActiveDuelHistory,
  syncSessionCheckpointNow = () => {},
  render = () => {},
  showToast = () => {},
  endpoints = {},
  constants = {},
  engine = {}
}) {
  const {
    arenaDuelLearningEndpoint,
    reflectiveReviewEndpoint,
    correctiveDialogueEndpoint,
    userContributionEndpoint
  } = endpoints;

  const {
    arenaDuelTokenHeader,
    arenaDuelTextConsentVersion,
    arenaDuelFeedbackReasonMaxLength = 500,
    consentScopes = {},
    explainableFeedbackTypes = [],
    userContributionConsentScope,
    userContributionConsentVersion
  } = constants;

  const {
    buildArenaDuelLearningEvent,
    sanitizeFeedbackReason,
    analyzeReflectiveFeedback,
    validateReflectiveReviewResult,
    isCorrectiveDialogueEligible,
    generateCorrectiveDialogueCandidate,
    validateCorrectiveDialogueResult,
    scanContributionPii,
    scanIndirectPersonalDetailsTr,
    buildUserContributionCandidate
  } = engine;

  function abortInFlightArenaDuelUploads(filterDuelId = null) {
    const controllers = state.arenaDuelUploadControllers || {};
    for (const [evId, entry] of Object.entries(controllers)) {
      if (!filterDuelId || entry?.duelId === filterDuelId) {
        try { entry?.controller?.abort(); } catch (_) {}
        delete controllers[evId];
        if (state.arenaDuelInFlightUploads) delete state.arenaDuelInFlightUploads[evId];
        if (state.arenaDuelPendingFeedback) delete state.arenaDuelPendingFeedback[evId];
      }
    }
  }

  function setArenaDuelTextConsent(enabled) {
    const next = Boolean(enabled);
    state.arenaDuelTextConsent = next;
    state.arenaDuelConsentSeq = (state.arenaDuelConsentSeq || 0) + 1;
    if (!next) {
      // Cleanly abort both any in-flight philosopher reply AND any in-flight learning uploads
      // so isLoadingArenaDuel is never left stuck true.
      invalidateActiveArenaDuelRequest();
      abortInFlightArenaDuelUploads();
    }
    render();
  }

  function getArenaDuelAuthHeaders(duelId, includeJsonContentType = true) {
    const headers = {};
    if (includeJsonContentType) headers["Content-Type"] = "application/json";
    const token = duelId && state.arenaDuelAccessTokens ? state.arenaDuelAccessTokens[duelId] : null;
    if (token) headers[arenaDuelTokenHeader] = token;
    return headers;
  }

  function ensureClientDuelToken(duelId) {
    if (!duelId) return null;
    if (!state.arenaDuelAccessTokens) state.arenaDuelAccessTokens = {};
    if (state.arenaDuelAccessTokens[duelId]) return state.arenaDuelAccessTokens[duelId];
    try {
      if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
        const buf = new Uint8Array(32);
        globalThis.crypto.getRandomValues(buf);
        const hex = Array.from(buf).map((b) => b.toString(16).padStart(2, "0")).join("");
        state.arenaDuelAccessTokens[duelId] = hex;
        return hex;
      }
    } catch (_) {}
    return null;
  }

  async function patchArenaDuelFeedbackNow(eventId, feedbackValue, feedbackReason, consentSeq, duelId, feedbackId = null) {
    if (!canReachBackend() || !state.arenaDuelTextConsent) return { skipped: true };
    if (consentSeq !== state.arenaDuelConsentSeq) return { skipped: true };
    if (duelId && state.arenaDuelRevokedDuels && state.arenaDuelRevokedDuels[duelId]) return { skipped: true };
    const allowReason = explainableFeedbackTypes.includes(feedbackValue);
    const effectiveReason = allowReason ? sanitizeFeedbackReason(feedbackReason) : null;
    try {
      const res = await fetchImpl(arenaDuelLearningEndpoint, {
        method: "PATCH",
        headers: getArenaDuelAuthHeaders(duelId, true),
        body: JSON.stringify({
          eventId,
          feedbackId: feedbackId || `fb_${eventId}`,
          userFeedback: feedbackValue,
          feedbackReason: effectiveReason
        })
      });
      if (res && res.ok) {
        const pending = state.arenaDuelPendingFeedback && state.arenaDuelPendingFeedback[eventId];
        if (pending && pending.value === feedbackValue && (pending.reason || null) === effectiveReason) {
          delete state.arenaDuelPendingFeedback[eventId];
        }
        return { ok: true, status: res.status };
      }
      return { ok: false, status: res ? res.status : 0 };
    } catch (_) {
      return { ok: false, status: 0 };
    }
  }

  async function uploadArenaDuelTurnIfConsented(duelSession, roundRecord) {
    if (!canReachBackend() || !state.arenaDuelTextConsent) return { skipped: true };
    if (!duelSession || !roundRecord) return { skipped: true };
    if (state.arenaDuelRevokedDuels && state.arenaDuelRevokedDuels[duelSession.duelId]) {
      return { skipped: true, revoked: true };
    }
    const consentSeq = state.arenaDuelConsentSeq || 0;
    const payload = buildArenaDuelLearningEvent({
      eventId: roundRecord.turnId,
      duelSession,
      roundRecord,
      consentScope: consentScopes.DUEL_TEXT_CONTRIBUTION,
      consentVersion: arenaDuelTextConsentVersion
    });
    if (!payload) return { skipped: true };

    if (!state.arenaDuelUploadControllers) state.arenaDuelUploadControllers = {};
    if (!state.arenaDuelInFlightUploads) state.arenaDuelInFlightUploads = {};
    const controller = new AbortController();
    state.arenaDuelUploadControllers[payload.eventId] = { duelId: duelSession.duelId, controller };
    state.arenaDuelInFlightUploads[payload.eventId] = true;

    try {
      const res = await fetchImpl(arenaDuelLearningEndpoint, {
        method: "POST",
        headers: getArenaDuelAuthHeaders(duelSession.duelId, true),
        signal: controller.signal,
        body: JSON.stringify(payload)
      });
      if (res && res.status === 410) {
        if (!state.arenaDuelRevokedDuels) state.arenaDuelRevokedDuels = {};
        state.arenaDuelRevokedDuels[duelSession.duelId] = true;
        return { ok: false, revoked: true, status: 410 };
      }
      if (res && res.ok) {
        let body = null;
        try { body = await res.json(); } catch (_) {}
        if (body && body.accessToken && duelSession.duelId) {
          if (!state.arenaDuelAccessTokens) state.arenaDuelAccessTokens = {};
          state.arenaDuelAccessTokens[duelSession.duelId] = body.accessToken;
        }
        if (
          !state.arenaDuelTextConsent ||
          consentSeq !== state.arenaDuelConsentSeq ||
          (state.arenaDuelRevokedDuels && state.arenaDuelRevokedDuels[duelSession.duelId])
        ) {
          return { ok: false, aborted: true };
        }
        if (!state.arenaDuelSubmittedIds.includes(payload.eventId)) {
          state.arenaDuelSubmittedIds.push(payload.eventId);
        }
        // Flush any user feedback or explanation queued while the initial POST was still in flight
        const pending = state.arenaDuelPendingFeedback && state.arenaDuelPendingFeedback[payload.eventId];
        const latestFeedback = pending ? pending.value : roundRecord.userFeedback;
        const latestReason = pending ? pending.reason : roundRecord.feedbackReason;
        const payloadReason = payload.feedback ? payload.feedback.reason : null;
        if (pending || latestFeedback !== payload.userFeedback || (latestReason || null) !== (payloadReason || null)) {
          const flushed = await patchArenaDuelFeedbackNow(
            payload.eventId,
            latestFeedback,
            latestReason,
            consentSeq,
            duelSession.duelId,
            roundRecord.feedbackId
          );
          if (flushed && flushed.ok) {
            roundRecord.feedbackStatus = "Sunucuda kaydedildi.";
            render();
          } else if (flushed && !flushed.skipped) {
            roundRecord.feedbackStatus = "Gönderim başarısız.";
            render();
          }
        }
        return { ok: true, eventId: payload.eventId };
      }
      return { ok: false, status: res ? res.status : 0 };
    } catch (_) {
      return { ok: false, aborted: controller.signal.aborted };
    } finally {
      if (state.arenaDuelUploadControllers && state.arenaDuelUploadControllers[payload.eventId]?.controller === controller) {
        delete state.arenaDuelUploadControllers[payload.eventId];
      }
      if (state.arenaDuelInFlightUploads) {
        delete state.arenaDuelInFlightUploads[payload.eventId];
      }
    }
  }

  function updateArenaDuelFeedbackDraft(roundIndex, draftText) {
    const duel = state.activeArenaDuel;
    if (!duel || !duel.rounds[roundIndex]) return;
    const target = duel.rounds[roundIndex];
    target.feedbackDraftReason = String(draftText || "").slice(0, arenaDuelFeedbackReasonMaxLength);
    persistActiveDuelHistory(duel);
    // Never send to server on keystroke; only update local character counter if present.
    const counterEl = doc?.getElementById(`arenaDuelFbCounter_${roundIndex}`);
    if (counterEl) {
      counterEl.textContent = `${target.feedbackDraftReason.length} / ${arenaDuelFeedbackReasonMaxLength}`;
    }
  }

  async function syncArenaDuelFeedbackToServer(duel, target, successStatusLabel) {
    if (!canReachBackend()) {
      target.feedbackStatus = "Yalnızca yerel olarak saklandı.";
      render();
      return { ok: true, scope: "local_only" };
    }
    if (!state.arenaDuelTextConsent || !target.turnId) {
      target.feedbackStatus = "Cihazda kaydedildi.";
      render();
      return { ok: true, scope: "device_only" };
    }
    if (state.arenaDuelRevokedDuels && state.arenaDuelRevokedDuels[duel.duelId]) {
      target.feedbackStatus = "Yalnızca yerel olarak saklandı.";
      render();
      return { ok: false, revoked: true };
    }

    const consentSeq = state.arenaDuelConsentSeq || 0;
    const allowReason = explainableFeedbackTypes.includes(target.userFeedback);
    const effectiveReason = allowReason ? sanitizeFeedbackReason(target.feedbackReason) : null;

    if (!state.arenaDuelPendingFeedback) state.arenaDuelPendingFeedback = {};
    state.arenaDuelPendingFeedback[target.turnId] = {
      value: target.userFeedback,
      reason: effectiveReason,
      duelId: duel.duelId,
      consentSeq
    };

    target.feedbackStatus = "Gönderiliyor...";
    render();

    // If the initial turn POST is still in-flight, let its completion handler flush the latest vote/reason
    if (state.arenaDuelInFlightUploads && state.arenaDuelInFlightUploads[target.turnId]) {
      return { queued: true, eventId: target.turnId };
    }

    if (!state.arenaDuelSubmittedIds.includes(target.turnId)) {
      const upRes = await uploadArenaDuelTurnIfConsented(duel, target);
      if (upRes && upRes.ok) {
        target.feedbackStatus = successStatusLabel || "Sunucuda kaydedildi.";
        render();
        return upRes;
      }
      target.feedbackStatus = "Gönderim başarısız.";
      render();
      return upRes || { ok: false };
    }

    let patchRes = await patchArenaDuelFeedbackNow(
      target.turnId,
      target.userFeedback,
      effectiveReason,
      consentSeq,
      duel.duelId,
      target.feedbackId
    );
    if (!patchRes.ok && patchRes.status === 404 && state.arenaDuelTextConsent && consentSeq === state.arenaDuelConsentSeq) {
      patchRes = await uploadArenaDuelTurnIfConsented(duel, target);
    }
    if (patchRes && patchRes.ok) {
      target.feedbackStatus = successStatusLabel || "Geri bildirim güncellendi.";
    } else if (patchRes && !patchRes.skipped) {
      target.feedbackStatus = "Gönderim başarısız.";
    }
    render();
    return patchRes;
  }

  async function sendArenaDuelFeedback(roundIndex, feedbackValue) {
    const duel = state.activeArenaDuel;
    if (!duel || !duel.rounds[roundIndex]) return;
    const target = duel.rounds[roundIndex];
    const prevFeedback = target.userFeedback;
    const nextFeedback = prevFeedback === feedbackValue ? null : feedbackValue;
    const nowIso = new Date().toISOString();

    target.userFeedback = nextFeedback;
    if (!target.feedbackId && target.turnId) target.feedbackId = `fb_${target.turnId}`;
    if (!target.feedbackCreatedAt && nextFeedback) target.feedbackCreatedAt = nowIso;
    target.feedbackUpdatedAt = nowIso;

    // Preserve typed draft locally when switching away to helpful/null,
    // but NEVER transmit or keep saved reason active for helpful/null.
    if (!explainableFeedbackTypes.includes(nextFeedback)) {
      if (target.feedbackReason && !target.feedbackDraftReason) {
        target.feedbackDraftReason = target.feedbackReason;
      }
      target.feedbackReason = null;
      target.reflectiveReview = null;
      target.reflectiveReviewError = null;
      target.correctiveDialogue = null;
      target.correctiveDialogueError = null;
      target.correctiveDialogueLoading = false;
    }

    persistActiveDuelHistory(duel);
    const label = nextFeedback === null
      ? "Geri bildirim silindi."
      : (prevFeedback ? "Geri bildirim güncellendi." : "Sunucuda kaydedildi.");
    return await syncArenaDuelFeedbackToServer(duel, target, label);
  }

  async function saveArenaDuelFeedbackReason(roundIndex, overrideReason = null) {
    const duel = state.activeArenaDuel;
    if (!duel || !duel.rounds[roundIndex]) return { ok: false };
    const target = duel.rounds[roundIndex];
    if (!explainableFeedbackTypes.includes(target.userFeedback)) {
      return { ok: false, skipped: true };
    }

    const textareaEl = doc?.getElementById(`arenaDuelFbReason_${roundIndex}`);
    const domText = textareaEl && typeof textareaEl.value === "string" && textareaEl.value.length > 0
      ? textareaEl.value
      : "";
    const rawText = typeof overrideReason === "string"
      ? overrideReason
      : (domText || target.feedbackDraftReason || "");
    const cleaned = sanitizeFeedbackReason(rawText);
    const wasSaved = Boolean(target.feedbackReason);
    const nowIso = new Date().toISOString();

    target.feedbackDraftReason = cleaned || "";
    target.feedbackReason = cleaned;
    if (!target.feedbackCreatedAt) target.feedbackCreatedAt = nowIso;
    target.feedbackUpdatedAt = nowIso;
    persistActiveDuelHistory(duel);

    const label = cleaned === null
      ? "Geri bildirim silindi."
      : (wasSaved ? "Geri bildirim güncellendi." : "Sunucuda kaydedildi.");
    return await syncArenaDuelFeedbackToServer(duel, target, label);
  }

  async function deleteArenaDuelFeedbackReason(roundIndex) {
    const duel = state.activeArenaDuel;
    if (!duel || !duel.rounds[roundIndex]) return { ok: false };
    const target = duel.rounds[roundIndex];
    target.feedbackReason = null;
    target.feedbackDraftReason = "";
    target.reflectiveReview = null;
    target.reflectiveReviewError = null;
    target.correctiveDialogue = null;
    target.correctiveDialogueError = null;
    target.correctiveDialogueLoading = false;
    target.feedbackUpdatedAt = new Date().toISOString();
    persistActiveDuelHistory(duel);

    if (!canReachBackend() || !state.arenaDuelTextConsent) {
      target.feedbackStatus = "Geri bildirim silindi.";
      render();
      return { ok: true, scope: "local" };
    }
    return await syncArenaDuelFeedbackToServer(duel, target, "Geri bildirim silindi.");
  }

  async function requestArenaDuelReflectiveReview(roundIndex) {
    const duel = state.activeArenaDuel;
    if (!duel || !duel.rounds[roundIndex]) return { ok: false, code: "no_round" };
    const target = duel.rounds[roundIndex];
    if (!explainableFeedbackTypes.includes(target.userFeedback)) {
      return { ok: false, code: "not_objection" };
    }

    const reqSeq = (target.reflectiveReviewReqSeq || 0) + 1;
    target.reflectiveReviewReqSeq = reqSeq;
    const startDuelId = duel.duelId;
    const startFeedbackType = target.userFeedback;
    const startFeedbackUpdatedAt = target.feedbackUpdatedAt;
    const startConsentSeq = state.arenaDuelConsentSeq || 0;

    const isReviewStillValid = () => Boolean(
      state.activeArenaDuel &&
      state.activeArenaDuel.duelId === startDuelId &&
      state.activeArenaDuel.rounds[roundIndex] === target &&
      target.reflectiveReviewReqSeq === reqSeq &&
      target.userFeedback === startFeedbackType &&
      target.feedbackUpdatedAt === startFeedbackUpdatedAt &&
      !state.arenaDuelRevokedDuels?.[startDuelId] &&
      (state.arenaDuelConsentSeq || 0) === startConsentSeq
    );

    target.reflectiveReviewLoading = true;
    target.reflectiveReviewError = null;
    render();

    const priorTurns = (duel.rounds || [])
      .filter((r) => r.round < target.round)
      .slice(-2)
      .map((r) => ({ userArgument: r.userArgument, philosopherReply: r.philosopherReply }));

    const sources = {
      userArgument: target.userArgument || "",
      philosopherReply: target.philosopherReply || "",
      openingCritique: duel.openingCritique || "",
      priorTurns
    };

    const resolvedEventId = target.eventId || target.turnId || null;
    const isSubmittedToServer = Boolean(
      resolvedEventId &&
      Array.isArray(state.arenaDuelSubmittedIds) &&
      state.arenaDuelSubmittedIds.includes(resolvedEventId)
    );
    const canUseServerReview = Boolean(
      canReachBackend() &&
      state.arenaDuelTextConsent &&
      isSubmittedToServer
    );

    if (canUseServerReview) {
      try {
        const res = await fetchImpl(reflectiveReviewEndpoint, {
          method: "POST",
          headers: getArenaDuelAuthHeaders(duel.duelId, true),
          body: JSON.stringify({ eventId: resolvedEventId, duelId: duel.duelId })
        });
        const data = await res.json().catch(() => null);
        if (!isReviewStillValid()) {
          target.reflectiveReviewLoading = false;
          return { ok: false, stale: true, code: "stale_response_ignored" };
        }
        target.reflectiveReviewLoading = false;
        if (res.ok && data?.ok && data.review) {
          const check = validateReflectiveReviewResult(data.review, sources);
          if (check.valid) {
            target.reflectiveReview = data.review;
            target.reflectiveReviewError = null;
            target.correctiveDialogue = null;
            target.correctiveDialogueError = null;
            persistActiveDuelHistory(duel);
            render();
            return { ok: true, mode: "server", review: data.review };
          }
        }
        target.reflectiveReview = null;
        target.correctiveDialogue = null;
        target.reflectiveReviewError = res.status === 410
          ? "Bu düello kaydı silindiği için sunucu incelemesi yapılamadı."
          : "SADE incelemesi şu an kullanılamıyor; geri bildirimin ve düello akışı etkilenmedi.";
        render();
        return { ok: false, status: res.status, code: data?.code || "analysis_unavailable" };
      } catch {
        if (!isReviewStillValid()) {
          target.reflectiveReviewLoading = false;
          return { ok: false, stale: true, code: "stale_response_ignored" };
        }
        target.reflectiveReviewLoading = false;
        target.reflectiveReview = null;
        target.correctiveDialogue = null;
        target.reflectiveReviewError = "SADE incelemesi şu an kullanılamıyor; geri bildirimin ve düello akışı etkilenmedi.";
        render();
        return { ok: false, code: "network_error" };
      }
    }

    // Pure local deterministic review (zero network calls in full_local or consent-off mode)
    try {
      const review = analyzeReflectiveFeedback({
        ...sources,
        philosopherId: duel.philosopher?.id || "socrates",
        philosopherPersonaVersion: duel.philosopher?.personaVersion,
        feedbackType: target.userFeedback,
        feedbackReason: target.feedbackReason || target.feedbackDraftReason || "",
        refereeEvaluation: {
          relevanceLabel: target.relevanceLabel,
          groundingSufficient: target.groundingSufficient
        },
        analysisMode: "local_deterministic"
      });
      const check = validateReflectiveReviewResult(review, sources);
      if (!isReviewStillValid()) {
        target.reflectiveReviewLoading = false;
        return { ok: false, stale: true, code: "stale_response_ignored" };
      }
      target.reflectiveReviewLoading = false;
      if (!check.valid) {
        target.reflectiveReview = null;
        target.correctiveDialogue = null;
        target.reflectiveReviewError = "Güvenilir kanıt doğrulaması yapılamadığı için değerlendirme gösterilemedi.";
        render();
        return { ok: false, code: "validation_failed" };
      }
      target.reflectiveReview = review;
      target.reflectiveReviewError = null;
      target.correctiveDialogue = null;
      target.correctiveDialogueError = null;
      persistActiveDuelHistory(duel);
      render();
      return { ok: true, mode: "local", review };
    } catch {
      target.reflectiveReviewLoading = false;
      target.reflectiveReview = null;
      target.correctiveDialogue = null;
      target.reflectiveReviewError = "SADE incelemesi şu an kullanılamıyor; geri bildirimin ve düello akışı etkilenmedi.";
      render();
      return { ok: false, code: "analysis_unavailable" };
    }
  }

  async function requestArenaDuelCorrectiveDialogue(roundIndex) {
    const duel = state.activeArenaDuel;
    if (!duel || !duel.rounds[roundIndex]) return { ok: false, code: "no_round" };
    const target = duel.rounds[roundIndex];
    if (!explainableFeedbackTypes.includes(target.userFeedback)) {
      return { ok: false, code: "not_objection" };
    }
    if (!isCorrectiveDialogueEligible(target.reflectiveReview)) {
      return { ok: false, code: "not_eligible_for_correction" };
    }
    if (target.correctiveDialogueLoading) {
      return { ok: false, code: "already_in_flight" };
    }

    const reqSeq = (target.correctiveDialogueReqSeq || 0) + 1;
    target.correctiveDialogueReqSeq = reqSeq;
    const startDuelId = duel.duelId;
    const startFeedbackType = target.userFeedback;
    const startFeedbackUpdatedAt = target.feedbackUpdatedAt;
    const startConsentSeq = state.arenaDuelConsentSeq || 0;
    const startReviewRef = target.reflectiveReview;

    const isCorrectiveStillValid = () => Boolean(
      state.activeArenaDuel &&
      state.activeArenaDuel.duelId === startDuelId &&
      state.activeArenaDuel.rounds[roundIndex] === target &&
      target.correctiveDialogueReqSeq === reqSeq &&
      target.userFeedback === startFeedbackType &&
      target.feedbackUpdatedAt === startFeedbackUpdatedAt &&
      target.reflectiveReview === startReviewRef &&
      !state.arenaDuelRevokedDuels?.[startDuelId] &&
      (state.arenaDuelConsentSeq || 0) === startConsentSeq
    );

    target.correctiveDialogueLoading = true;
    target.correctiveDialogueError = null;
    render();

    const priorTurns = (duel.rounds || [])
      .filter((r) => r.round < target.round)
      .slice(-2)
      .map((r) => ({ userArgument: r.userArgument, philosopherReply: r.philosopherReply }));

    const sources = {
      userArgument: target.userArgument || "",
      philosopherReply: target.philosopherReply || "",
      openingCritique: duel.openingCritique || "",
      priorTurns
    };

    const resolvedEventId = target.eventId || target.turnId || null;
    const isSubmittedToServer = Boolean(
      resolvedEventId &&
      Array.isArray(state.arenaDuelSubmittedIds) &&
      state.arenaDuelSubmittedIds.includes(resolvedEventId)
    );
    const canUseServerCorrective = Boolean(
      canReachBackend() &&
      state.arenaDuelTextConsent &&
      isSubmittedToServer
    );

    if (canUseServerCorrective) {
      try {
        const res = await fetchImpl(correctiveDialogueEndpoint, {
          method: "POST",
          headers: getArenaDuelAuthHeaders(duel.duelId, true),
          body: JSON.stringify({ eventId: resolvedEventId, duelId: duel.duelId })
        });
        const data = await res.json().catch(() => null);
        if (!isCorrectiveStillValid()) {
          target.correctiveDialogueLoading = false;
          return { ok: false, stale: true, code: "stale_response_ignored" };
        }
        target.correctiveDialogueLoading = false;
        if (res.ok && data?.ok && data.corrective) {
          const check = validateCorrectiveDialogueResult(data.corrective, sources);
          if (check.valid) {
            target.correctiveDialogue = data.corrective;
            target.correctiveDialogueError = null;
            persistActiveDuelHistory(duel);
            render();
            return { ok: true, mode: "server", corrective: data.corrective };
          }
        }
        if (res.status === 410) {
          target.correctiveDialogue = null;
          target.correctiveDialogueError = "Bu düello kaydı silindiği için düzeltici yanıt oluşturulamadı.";
          render();
          return { ok: false, status: 410, code: "duel_revoked" };
        }
        // Fall through cleanly to local deterministic fallback on transient server errors
      } catch {
        if (!isCorrectiveStillValid()) {
          target.correctiveDialogueLoading = false;
          return { ok: false, stale: true, code: "stale_response_ignored" };
        }
      }
    }

    // Pure local deterministic corrective annotation (zero network calls in full_local / consent-off / fallback)
    try {
      const candidate = generateCorrectiveDialogueCandidate({
        duelId: duel.duelId,
        turnId: target.turnId || `turn_${roundIndex + 1}`,
        eventId: resolvedEventId || target.turnId || `evt_${roundIndex + 1}`,
        roundNumber: target.round || (roundIndex + 1),
        ...sources,
        philosopherId: duel.philosopher?.id || "socrates",
        philosopherPersonaVersion: duel.philosopher?.personaVersion,
        feedbackType: target.userFeedback,
        feedbackReason: target.feedbackReason || target.feedbackDraftReason || "",
        reflectiveReview: target.reflectiveReview,
        sourceMode: "local_deterministic"
      });
      const check = validateCorrectiveDialogueResult(candidate, sources);
      if (!isCorrectiveStillValid()) {
        target.correctiveDialogueLoading = false;
        return { ok: false, stale: true, code: "stale_response_ignored" };
      }
      target.correctiveDialogueLoading = false;
      if (!check.valid || candidate.outcomeMode === "unavailable") {
        target.correctiveDialogue = null;
        target.correctiveDialogueError = "Güvenilir kanıt doğrulaması yapılamadığı için düzeltici yanıt gösterilemedi.";
        render();
        return { ok: false, code: "validation_failed" };
      }
      target.correctiveDialogue = candidate;
      target.correctiveDialogueError = null;
      persistActiveDuelHistory(duel);
      render();
      return { ok: true, mode: "local", corrective: candidate };
    } catch {
      target.correctiveDialogueLoading = false;
      target.correctiveDialogue = null;
      target.correctiveDialogueError = "Düzeltici yanıt şu an oluşturulamadı; mevcut konuşma ve skorların etkilenmedi.";
      render();
      return { ok: false, code: "analysis_unavailable" };
    }
  }

  function scrubRevokedDuelLocalData(duelId) {
    if (!duelId) return;
    const duelsToScrub = [];
    if (state.activeArenaDuel?.duelId === duelId) duelsToScrub.push(state.activeArenaDuel);
    if (state.arenaDuelHistory && typeof state.arenaDuelHistory === "object") {
      for (const d of Object.values(state.arenaDuelHistory)) {
        if (d?.duelId === duelId) duelsToScrub.push(d);
      }
    }
    const removedIds = new Set();
    for (const duel of duelsToScrub) {
      const rounds = Array.isArray(duel.rounds) ? duel.rounds : [];
      for (const r of rounds) {
        if (r.turnId) removedIds.add(r.turnId);
        r.reflectiveReview = null;
        r.reflectiveReviewLoading = false;
        r.correctiveDialogue = null;
        r.correctiveDialogueLoading = false;
      }
    }
    if (removedIds.size > 0) {
      state.arenaDuelSubmittedIds = (state.arenaDuelSubmittedIds || []).filter((id) => !removedIds.has(id));
    }
  }

  function setUserContributionOptIn(enabled) {
    state.userContributionOptIn = Boolean(enabled) && canReachBackend();
    state.userContributionStatusMsg = "";
    render();
  }

  async function submitUserContribution() {
    const duel = state.activeArenaDuel;
    if (!canReachBackend() || !state.userContributionOptIn || !duel) return;
    const content = String(state.userContributionDraft || "").trim();
    const pii = scanContributionPii(content);
    if (pii.hasPii) {
      state.userContributionStatusMsg = "Kişisel veri (e-posta, telefon, kimlik/IBAN veya anahtar) tespit edildi; katkı gönderilmedi.";
      render();
      return;
    }
    const preview = buildUserContributionCandidate({
      sourceDuelId: duel.duelId,
      topic: duel.topic || "",
      content,
      consent: {
        granted: true,
        scope: userContributionConsentScope,
        version: userContributionConsentVersion
      }
    });
    if (!preview.ok) {
      state.userContributionStatusMsg = "Katkı en az 5 anlamlı sözcükten oluşan, güvenli bir felsefi gözlem veya karşı-örnek olmalıdır.";
      render();
      return;
    }
    const indirectWarn = scanIndirectPersonalDetailsTr(content);
    const headers = {
      "Content-Type": "application/json",
      "X-Socratest-Intent": "user-contribution"
    };
    const tok = state.arenaDuelAccessTokens?.[duel.duelId];
    if (tok) headers[arenaDuelTokenHeader] = tok;
    try {
      const res = await fetchImpl(userContributionEndpoint, {
        method: "POST",
        credentials: "same-origin",
        headers,
        body: JSON.stringify({
          sourceDuelId: duel.duelId,
          topic: duel.topic || "",
          content,
          consent: {
            granted: true,
            scope: userContributionConsentScope,
            version: userContributionConsentVersion
          }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.contribution?.contributionId) {
        if (data.accessToken) {
          state.arenaDuelAccessTokens = { ...(state.arenaDuelAccessTokens || {}), [duel.duelId]: data.accessToken };
        }
        if (!state.userContributionSubmittedIds.includes(data.contribution.contributionId)) {
          state.userContributionSubmittedIds = [...state.userContributionSubmittedIds, data.contribution.contributionId];
        }
        state.userContributionDraft = "";
        const codeNote = data.revocationCode ? ` (Çerez silinirse geri çekme kodu: ${data.revocationCode})` : "";
        const warnNote = indirectWarn.hasIndirectDetails ? " Not: Dolaylı kişisel ayrıntı içerebileceği için karantina incelemesine yönlendirildi." : "";
        state.userContributionStatusMsg = `Gönüllü düşünsel katkınız inceleme adayı olarak kaydedildi; doğrulanmadan SADE davranışını değiştirmez.${warnNote}${codeNote}`;
      } else {
        state.userContributionStatusMsg = "Katkı kaydedilemedi; gizlilik, sahiplik veya izin kapısından geçmedi.";
      }
    } catch {
      state.userContributionStatusMsg = "Katkı gönderilemedi; bağlantı hatası.";
    }
    render();
  }

  async function revokeUserContributions(duelId) {
    if (!canReachBackend() || !duelId) return;
    const headers = { "X-Socratest-Intent": "user-contribution" };
    const tok = state.arenaDuelAccessTokens?.[duelId];
    if (tok) headers[arenaDuelTokenHeader] = tok;
    try {
      const res = await fetchImpl(`${userContributionEndpoint}?duelId=${encodeURIComponent(duelId)}`, {
        method: "DELETE",
        credentials: "same-origin",
        headers
      });
      if (res.ok) {
        state.userContributionSubmittedIds = [];
        state.userContributionOptIn = false;
        state.userContributionStatusMsg = "Bu düellodan paylaşılan kullanıcı katkıları silindi ve geri çekildi.";
      } else {
        state.userContributionStatusMsg = "Katkı silme isteği tamamlanamadı.";
      }
    } catch {
      state.userContributionStatusMsg = "Katkı silme isteği tamamlanamadı.";
    }
    render();
  }

  async function withdrawArenaDuelTextData(duelId) {
    state.arenaDuelTextConsent = false;
    state.arenaDuelConsentSeq = (state.arenaDuelConsentSeq || 0) + 1;
    if (duelId) {
      if (!state.arenaDuelRevokedDuels) state.arenaDuelRevokedDuels = {};
      state.arenaDuelRevokedDuels[duelId] = true;
      scrubRevokedDuelLocalData(duelId);
    }
    invalidateActiveArenaDuelRequest();
    abortInFlightArenaDuelUploads();
    if (typeof syncSessionCheckpointNow === "function") {
      syncSessionCheckpointNow({ syncPersistentIfPresent: true });
    }
    render();

    if (!canReachBackend() || !duelId) {
      return { ok: false, skipped: true, localCleared: true };
    }
    const hasInMemoryToken = Boolean(state.arenaDuelAccessTokens && state.arenaDuelAccessTokens[duelId]);
    const isPostReloadRestored = Boolean(state.arenaDuelRestoredFromCheckpoint && state.arenaDuelRestoredFromCheckpoint[duelId]);
    if (isPostReloadRestored && !hasInMemoryToken) {
      showToast("Yerel kayıtlar temizlendi ve paylaşım kapatıldı. Güvenlik belirteci tarayıcıda tutulmadığı için sayfa yenilemesi öncesi sunucu kayıtları bu sekmeden silinemez.");
      render();
      return { ok: false, localCleared: true, reason: "missing_in_memory_token_after_reload" };
    }
    ensureClientDuelToken(duelId);
    try {
      const res = await fetchImpl(`${arenaDuelLearningEndpoint}?duelId=${encodeURIComponent(duelId)}`, {
        method: "DELETE",
        headers: getArenaDuelAuthHeaders(duelId, false)
      });
      let body = null;
      try { body = await res.json(); } catch (_) {}
      if (res && res.ok && (!body || body.ok !== false)) {
        scrubRevokedDuelLocalData(duelId);
        if (typeof syncSessionCheckpointNow === "function") {
          syncSessionCheckpointNow({ syncPersistentIfPresent: true });
        }
        showToast("Bu düelloya ait paylaşılan metin kayıtları silindi.");
        render();
        return { ok: true, status: res.status };
      }
      showToast("Paylaşılan kayıtlar şu an silinemedi; lütfen tekrar dene.");
      render();
      return { ok: false, status: res ? res.status : 0 };
    } catch (_) {
      showToast("Paylaşılan kayıtlar şu an silinemedi; lütfen tekrar dene.");
      render();
      return { ok: false, status: 0 };
    }
  }

  return {
    abortInFlightArenaDuelUploads,
    setArenaDuelTextConsent,
    getArenaDuelAuthHeaders,
    ensureClientDuelToken,
    patchArenaDuelFeedbackNow,
    uploadArenaDuelTurnIfConsented,
    updateArenaDuelFeedbackDraft,
    syncArenaDuelFeedbackToServer,
    sendArenaDuelFeedback,
    saveArenaDuelFeedbackReason,
    deleteArenaDuelFeedbackReason,
    requestArenaDuelReflectiveReview,
    requestArenaDuelCorrectiveDialogue,
    scrubRevokedDuelLocalData,
    setUserContributionOptIn,
    submitUserContribution,
    revokeUserContributions,
    withdrawArenaDuelTextData
  };
}
