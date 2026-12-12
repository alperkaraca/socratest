/**
 * Arena Duel Controller Module (Frontend Modularization Phase 3B.2).
 * Manages Philosopher Arena panel critiques, rotation, 3-round duel lifecycle,
 * and race-guarded hybrid/local reply submission via explicit dependencies.
 * Never owns global state or alters SADE scoring/verdict rules.
 */

export function getArenaDuelKey(critique, idx) {
  return String(critique?.id || critique?.name || `arena_${idx}`);
}

export function buildLocalArenaCritiquesForState({
  state,
  archetype,
  customPanel = null,
  axiomLabels = {},
  resolveCurrentArenaPanel
}) {
  const topicLabel = (state.customTopic || state.activeDomainLabel || "bu mesele").trim();
  const shortTopic = topicLabel.length > 68 ? `${topicLabel.slice(0, 65)}...` : topicLabel;
  const topAxiom = state.axioms.length ? (axiomLabels[state.axioms[0]] || state.axioms[0]) : archetype.motto;
  const panel = Array.isArray(customPanel) && customPanel.length === 4
    ? customPanel
    : resolveCurrentArenaPanel(false);
  return panel.map((p, idx) => {
    if (idx === 0 || p.id === "socrates") {
      return {
        id: "socrates",
        name: "Sokrates",
        tradition: p.tradition || "Antik Atina · Sokratik Yöntem",
        stance: p.stance || "Sorgulayan Diyalektik",
        response: `“${shortTopic}” üzerine “${topAxiom}” çizgisinde belirgin bir omurga kurmuşsun. Ancak bu ölçütü hiç bedel ödemediğin değil, en değer verdiğin şeyi riske attığın bir örnekte de aynı kesinlikle savunabilir misin?`
      };
    }
    const tpl = p.challengeTemplateTr
      || `“{topic}” üzerine kurduğun bu ölçüt kendi içinde tutarlı görünüyor; fakat farklı bir felsefi gelenekten baktığında en kırılgan noktası neresi?`;
    return {
      id: p.id,
      name: p.name,
      tradition: p.tradition,
      stance: p.stance,
      response: tpl.replace(/\{topic\}/g, shortTopic)
    };
  });
}

export function createArenaDuelController({
  state,
  doc = typeof document !== "undefined" ? document : null,
  fetchImpl = (...args) => fetch(...args),
  apiEndpoint,
  axiomLabels = {},
  arenaDuelMaxRounds = 3,
  canReachBackend,
  computeArchetype,
  resolveCurrentArenaPanel,
  getTurnstileTokenPayload,
  createArenaDuelSession,
  evaluateUserDuelMove,
  appendArenaDuelRound,
  buildLocalDuelReply,
  onAfterRoundAppended = () => {},
  syncSessionCheckpointNow = () => {},
  render = () => {},
  showToast = () => {}
}) {
  function buildLocalArenaCritiques(archetype, customPanel = null) {
    return buildLocalArenaCritiquesForState({
      state,
      archetype,
      customPanel,
      axiomLabels,
      resolveCurrentArenaPanel
    });
  }

  function invalidateActiveArenaDuelRequest() {
    state.arenaDuelSessionSeq = (state.arenaDuelSessionSeq || 0) + 1;
    if (state.activeArenaDuelAbortController) {
      try { state.activeArenaDuelAbortController.abort(); } catch (_) {}
      state.activeArenaDuelAbortController = null;
    }
    state.isLoadingArenaDuel = false;
  }

  function persistActiveDuelHistory(duel) {
    if (duel && state.arenaDuelKeepHistory) {
      const key = getArenaDuelKey(duel.philosopher, 0);
      if (!state.arenaDuelHistory) state.arenaDuelHistory = {};
      state.arenaDuelHistory[key] = duel;
    }
    if (typeof syncSessionCheckpointNow === "function") {
      syncSessionCheckpointNow({ syncPersistentIfPresent: true });
    }
  }

  async function runPhilosopherArena(rotate = false) {
    if (state.isLoadingArena) return;
    const archetype = computeArchetype();
    const panel = resolveCurrentArenaPanel(Boolean(rotate));
    const nextSeen = Array.from(new Set([
      ...(rotate ? (state.arenaSeenIds || []) : []),
      ...panel.filter((p) => p.id !== "socrates").map((p) => p.id)
    ]));
    state.arenaSeenIds = nextSeen.length >= 24 ? panel.filter((p) => p.id !== "socrates").map((p) => p.id) : nextSeen;
    if (!canReachBackend()) {
      state.arenaCritiques = buildLocalArenaCritiques(archetype, panel);
      render();
      return;
    }
    state.isLoadingArena = true;
    render();
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetchImpl(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode: "philosopher_arena",
          ...(await getTurnstileTokenPayload()),
          archetypeName: archetype.name,
          customTopic: state.customTopic || state.activeDomainLabel,
          axioms: state.axioms.map((a) => axiomLabels[a] || a),
          panelPhilosophers: panel.map((p) => ({ id: p.id, name: p.name, tradition: p.tradition, stance: p.stance })),
          transcript: state.transcript
        })
      });
      clearTimeout(tid);
      if (res.ok) {
        const data = await res.json();
        if (data && data.rateLimit) state.rateLimitInfo = data.rateLimit;
        if (data && data.ok && Array.isArray(data.critiques) && data.critiques.length >= 4) {
          state.arenaCritiques = data.critiques;
          state.isLoadingArena = false;
          render();
          if (state.scrollToArenaOnReady) {
            state.scrollToArenaOnReady = false;
            setTimeout(() => {
              const sec = doc?.getElementById("philosopherArenaSection");
              if (sec && typeof sec.scrollIntoView === "function") sec.scrollIntoView({ behavior: "smooth", block: "start" });
            }, 60);
          }
          return;
        }
      }
    } catch (_) {
      clearTimeout(tid);
    }
    state.arenaCritiques = buildLocalArenaCritiques(archetype, panel);
    state.isLoadingArena = false;
    render();
    if (state.scrollToArenaOnReady) {
      state.scrollToArenaOnReady = false;
      setTimeout(() => {
        const sec = doc?.getElementById("philosopherArenaSection");
        if (sec && typeof sec.scrollIntoView === "function") sec.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }

  function openArenaDuel(critiqueIdx) {
    if (!Array.isArray(state.arenaCritiques) || !state.arenaCritiques[critiqueIdx]) return;
    invalidateActiveArenaDuelRequest();
    const c = state.arenaCritiques[critiqueIdx];
    const key = getArenaDuelKey(c, critiqueIdx);
    const existing = state.arenaDuelKeepHistory && state.arenaDuelHistory && state.arenaDuelHistory[key];
    if (existing) {
      state.activeArenaDuel = existing;
    } else {
      const archetype = computeArchetype();
      const session = createArenaDuelSession({
        philosopher: {
          id: c.id || key,
          name: c.name,
          tradition: c.tradition,
          stance: c.stance
        },
        openingCritique: c.response,
        topic: state.customTopic || state.activeDomainLabel || "Felsefi sorgulama",
        userThesis: archetype.name,
        axioms: state.axioms.map((a) => axiomLabels[a] || a),
        maxRounds: arenaDuelMaxRounds
      });
      state.activeArenaDuel = session;
      if (state.arenaDuelKeepHistory) {
        if (!state.arenaDuelHistory) state.arenaDuelHistory = {};
        state.arenaDuelHistory[key] = session;
      }
    }
    state.arenaDuelDraft = "";
    render();
    setTimeout(() => {
      const panelEl = doc?.getElementById("arenaDuelPanel");
      if (panelEl && typeof panelEl.scrollIntoView === "function") {
        panelEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      const inputEl = doc?.getElementById("arenaDuelInput");
      if (inputEl && typeof inputEl.focus === "function") inputEl.focus();
    }, 60);
  }

  function closeArenaDuel() {
    invalidateActiveArenaDuelRequest();
    if (state.activeArenaDuel && state.arenaDuelKeepHistory) {
      const key = getArenaDuelKey(state.activeArenaDuel.philosopher, 0);
      if (!state.arenaDuelHistory) state.arenaDuelHistory = {};
      state.arenaDuelHistory[key] = state.activeArenaDuel;
    }
    state.activeArenaDuel = null;
    state.arenaDuelDraft = "";
    render();
  }

  async function submitArenaDuelArgument(overrideText = null) {
    const duel = state.activeArenaDuel;
    if (!duel || duel.status !== "active" || state.isLoadingArenaDuel) return;
    const inputEl = doc?.getElementById("arenaDuelInput");
    const rawText = String(
      typeof overrideText === "string"
        ? overrideText
        : ((inputEl ? inputEl.value : state.arenaDuelDraft) || "")
    ).trim();
    if (rawText.length < 4) {
      showToast("Karşı argümanını en az birkaç kelimeyle yaz.");
      return;
    }

    const key = getArenaDuelKey(duel.philosopher, 0);
    const reqSessionSeq = state.arenaDuelSessionSeq;
    const reqSeq = (state.arenaDuelRequestSeq || 0) + 1;
    state.arenaDuelRequestSeq = reqSeq;
    const reqDuelId = duel.duelId;

    const isStillCurrent = () => (
      reqSessionSeq === state.arenaDuelSessionSeq &&
      reqSeq === state.arenaDuelRequestSeq &&
      Boolean(state.activeArenaDuel) &&
      state.activeArenaDuel.duelId === reqDuelId
    );

    const localAnalysis = evaluateUserDuelMove(rawText, {
      openingCritique: duel.openingCritique,
      topic: duel.topic,
      lastPhilosopherReply: duel.rounds.length ? duel.rounds[duel.rounds.length - 1].philosopherReply : duel.openingCritique,
      axioms: duel.axioms,
      priorUserArguments: duel.rounds.map((r) => r.userArgument)
    });

    const applyReply = (replyObj) => {
      if (!isStillCurrent()) return false;
      const updated = appendArenaDuelRound(duel, {
        userArgument: rawText,
        philosopherReply: replyObj.philosopherReply,
        philosopherConceded: Boolean(replyObj.philosopherConceded),
        concededScope: replyObj.concededScope || "",
        sadeMoveType: replyObj.sadeMoveType || "probe_assumption",
        sadeNote: replyObj.refereeNote || replyObj.sadeNote || localAnalysis.sadeNote,
        source: replyObj.source || "local",
        modelVersion: replyObj.modelVersion || null,
        promptVersion: replyObj.promptVersion || null
      });
      state.activeArenaDuel = updated;
      if (state.arenaDuelKeepHistory) {
        if (!state.arenaDuelHistory) state.arenaDuelHistory = {};
        state.arenaDuelHistory[key] = updated;
      }
      state.arenaDuelDraft = "";
      state.isLoadingArenaDuel = false;
      state.activeArenaDuelAbortController = null;
      render();
      const lastRound = updated.rounds[updated.rounds.length - 1];
      if (lastRound) onAfterRoundAppended(updated, lastRound);
      return true;
    };

    if (!canReachBackend()) {
      const localRes = buildLocalDuelReply(duel, rawText);
      applyReply(localRes);
      return;
    }

    state.arenaDuelDraft = rawText;
    state.isLoadingArenaDuel = true;
    render();

    const history = [];
    for (const r of duel.rounds) {
      history.push({ role: "user", text: r.userArgument });
      history.push({ role: "philosopher", text: r.philosopherReply });
      if (r.correctiveDialogue && (r.correctiveDialogue.outcomeMode === "scoped_correction" || r.correctiveDialogue.outcomeMode === "partial_scoped_correction")) {
        history.push({
          role: "philosopher_correction_note",
          text: `Düzeltici not (${r.correctiveDialogue.correctionScopeLabelTr}): ${r.correctiveDialogue.reframedUserView} ${r.correctiveDialogue.preservedPhilosophicalObjection}`
        });
      }
    }

    const controller = new AbortController();
    state.activeArenaDuelAbortController = controller;
    const tid = setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetchImpl(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          mode: "arena_duel",
          ...(await getTurnstileTokenPayload()),
          philosopher: duel.philosopher,
          topic: duel.topic,
          openingCritique: duel.openingCritique,
          axioms: duel.axioms,
          history,
          userArgument: rawText,
          round: duel.rounds.length + 1,
          maxRounds: duel.maxRounds,
          sadeNote: localAnalysis.sadeNote
        })
      });
      clearTimeout(tid);
      if (!isStillCurrent()) return;
      if (res.ok) {
        const data = await res.json();
        if (!isStillCurrent()) return;
        if (data && data.rateLimit) state.rateLimitInfo = data.rateLimit;
        if (data && data.ok && data.reply && data.reply.philosopherReply) {
          applyReply({
            ...data.reply,
            modelVersion: data.model || null,
            source: "gemini"
          });
          return;
        }
      }
    } catch (_) {
      clearTimeout(tid);
      if (!isStillCurrent()) return;
    }

    if (!isStillCurrent()) return;
    const localFallback = buildLocalDuelReply(duel, rawText);
    applyReply(localFallback);
  }

  return {
    buildLocalArenaCritiques,
    invalidateActiveArenaDuelRequest,
    persistActiveDuelHistory,
    runPhilosopherArena,
    openArenaDuel,
    closeArenaDuel,
    submitArenaDuelArgument
  };
}
