/**
 * Socratest Sprint 06 — Philosophical Memory, Journey, Evolution & Lab UI Controller
 *
 * Implements:
 * - §23 Philosophical Journey ("Felsefi Yolculuğum")
 * - §24 Philosophical Evolution ("Düşüncelerimin Zaman İçindeki Değişimi")
 * - §25 Longitudinal Philosophical Portrait (optional, min 2 dialogues, evidence-grounded)
 * - §26 User Memory Controls ("Felsefi Hafızam" — 3 consent modes, granular controls, legacy import, confirm/correct/retract/delete/export/delete-all)
 * - §27 Restrained Result Screen Continuity Block
 * - §28 Developer-Only Memory Laboratory ("Felsefi Hafıza Laboratuvarı", synthetic demo data by default)
 * - §17–§20 Authorized Cross-Dialogue Memory Retrieval & Bounded Hybrid Context
 */

import {
  PhilosophicalMemoryRepository,
  MEMORY_CONSENT_MODES,
  CONSENT_MODE_LABELS_TR,
  verifyMemoryStrategyTrace,
  buildBoundedLlmMemoryContext,
  createEpisodicMemoryRecord,
  createSemanticMemoryRecord,
  buildPersonalPhilosophicalGraph,
  retrieveRelevantMemories,
  createDefaultMemoryPreferences,
  CloudMemoryClient
} from "../memory/index.js";

const CONSENT_DISCLAIMER_TR =
  "Felsefi hafızan tamamen senin kontrolündedir. Varsayılan olarak yalnızca cihazında saklanır, ham konuşma metinleri kaydedilmez ve dilediğin an onaylayabilir, düzeltebilir, geri çekebilir veya tamamen silebilirsin.";

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildSyntheticMemoryLabDemo() {
  const d1 = createEpisodicMemoryRecord({
    dialogueId: "demo_dlg_1",
    topic: "Dürüstlük",
    date: "2026-01-10T10:00:00.000Z",
    summaryTr: "Dürüstlüğün toplumsal güvenle ilişkisi üzerine sentetik örnek diyalog.",
    keyConcepts: ["dürüstlük", "güven", "adalet"]
  });
  const d2 = createEpisodicMemoryRecord({
    dialogueId: "demo_dlg_2",
    parentDialogueId: "demo_dlg_1",
    originatingQuestionText: "Dürüstlük birine zarar verecekse ilke nasıl esner?",
    topic: "Merhamet ve Dürüstlük",
    date: "2026-02-14T15:30:00.000Z",
    summaryTr: "Zarar önleme bağlamında dürüstlüğün yeniden değerlendirildiği sentetik örnek diyalog.",
    keyConcepts: ["dürüstlük", "merhamet", "sorumluluk"]
  });
  const m1 = createSemanticMemoryRecord({
    memoryId: "demo_mem_1",
    originatingDialogueId: "demo_dlg_1",
    supportingStatementIds: ["demo_s1"],
    originalUserWording: "Dürüstlük her koşulda zorunludur.",
    normalizedInterpretation: "Dürüstlük her koşulda zorunludur.",
    position: "Dürüstlük her koşulda zorunludur.",
    concepts: ["dürüstlük", "güven"],
    status: "superseded",
    createdAt: "2026-01-10T10:00:00.000Z",
    updatedAt: "2026-02-14T15:30:00.000Z"
  });
  const m2 = createSemanticMemoryRecord({
    memoryId: "demo_mem_2",
    originatingDialogueId: "demo_dlg_2",
    supportingStatementIds: ["demo_s2"],
    originalUserWording: "İstisnai zarar durumlarında merhamet dürüstlüğün önüne geçebilir.",
    normalizedInterpretation: "İstisnai zarar durumlarında merhamet dürüstlüğün önüne geçebilir.",
    position: "İstisnai zarar durumlarında merhamet dürüstlüğün önüne geçebilir.",
    concepts: ["dürüstlük", "merhamet", "sorumluluk"],
    status: "active_confirmed",
    createdAt: "2026-02-14T15:30:00.000Z",
    updatedAt: "2026-02-14T15:30:00.000Z"
  });
  const dialogues = [d1, d2];
  const memories = [m1, m2];
  const revisions = [
    {
      revisionId: "demo_rev_1",
      priorMemoryId: "demo_mem_1",
      nextMemoryId: "demo_mem_2",
      transitionKind: "qualified_with_exception",
      rationaleTr: "Zarar istisnasıyla ilke sınırlandırıldı."
    }
  ];
  const graph = buildPersonalPhilosophicalGraph({ dialogues, memories, revisions });
  const demoPrefs = createDefaultMemoryPreferences("local_device");
  demoPrefs.mode = MEMORY_CONSENT_MODES.LOCAL_ONLY;
  demoPrefs.saveDialogueSummaries = true;
  demoPrefs.savePhilosophicalPositions = true;
  demoPrefs.usePriorMemoryInDialogues = true;
  const retrieval = retrieveRelevantMemories({
    memories,
    currentText: "Dürüstlük ve zarar arasında kaldığımda ne yapmalıyım?",
    currentTopic: "Dürüstlük",
    preferences: demoPrefs,
    accountScope: "local_device",
    maxResults: 3
  });
  return { dialogues, memories, revisions, graph, retrieval };
}

function getMemoryDisplayText(m) {
  return m?.originalUserWording || m?.position || m?.normalizedInterpretation || "";
}

function formatExportAsMarkdown(exportObj) {
  const lines = [
    "# Socratest — Felsefi Hafızam (Dışa Aktarım)",
    "",
    `- Dışa Aktarım Tarihi: ${exportObj.exportedAt || new Date().toISOString()}`,
    `- Hafıza Modu: ${exportObj.preferences?.mode || "local_only"}`,
    `- Tamamlanan Diyalog: ${(exportObj.dialogues || []).length}`,
    `- Kayıtlı Felsefi Konum: ${(exportObj.memories || []).length}`,
    "",
    "## Tamamlanan Diyaloglar"
  ];
  for (const d of exportObj.dialogues || []) {
    lines.push(`- **${d.topic || "Felsefi Diyalog"}** (${String(d.date || "").slice(0, 10)}): ${d.summaryTr || ""}`);
  }
  lines.push("", "## Kayıtlı Felsefi Konumlar");
  for (const m of exportObj.memories || []) {
    lines.push(`- [${m.status}] “${getMemoryDisplayText(m)}” (${(m.concepts || []).join(", ")})`);
  }
  return lines.join("\n");
}

export function createSprint06MemoryController({
  getArchive = () => [],
  onStartTopicQuestion = () => {},
  onShowToast = () => {},
  isDevMode = () => false
} = {}) {
  const repo = new PhilosophicalMemoryRepository({
    storage: (() => { try { return typeof window !== "undefined" ? window.localStorage : null; } catch (_) { return null; } })()
  });

  const cloudClient = new CloudMemoryClient();
  let eventsBound = false;
  let labUsePersonalData = false;
  let lastRetrievalTrace = null;
  let pendingBoundedLlmContext = null;
  let lastCloudReadiness = {
    hasD1Binding: false,
    authFlagEnabled: false,
    hasAuthProviderConfig: false,
    hasAuthConfig: false,
    cloudMemoryFlagEnabled: false,
    ready: false,
    statusTr: "Bulut senkronizasyonu şu an kapalı. Yerel cihaz hafızası güvenle kullanılabilir."
  };

  function invalidatePendingContext(reason = "consent_or_memory_revoked") {
    pendingBoundedLlmContext = null;
    lastRetrievalTrace = {
      authorized: false,
      abstained: true,
      invalidated: true,
      reason,
      retrieved: []
    };
  }

  function canSendPriorContextToLlm(isFullLocalMode = false) {
    if (isFullLocalMode) return false;
    const prefs = repo.getPreferences();
    return Boolean(
      prefs
      && prefs.mode !== MEMORY_CONSENT_MODES.OFF
      && prefs.usePriorMemoryInDialogues === true
      && prefs.sendPriorContextToLlm === true
    );
  }

  async function refreshCloudReadiness() {
    try {
      if (typeof fetch !== "function" || typeof window === "undefined" || window.location.protocol === "file:" || window.location.protocol === "about:") {
        return lastCloudReadiness;
      }
      // §5 API Contract Correction: query /api/memory/status (never /api/memory/consent)
      const data = await cloudClient.getStatus();
      if (data && data.ok && data.readiness) {
        lastCloudReadiness = {
          hasD1Binding: Boolean(data.readiness.hasD1Binding),
          authFlagEnabled: Boolean(data.readiness.authFlagEnabled),
          hasAuthProviderConfig: Boolean(data.readiness.hasAuthProviderConfig),
          hasAuthConfig: Boolean(data.readiness.hasAuthConfig),
          cloudMemoryFlagEnabled: Boolean(data.readiness.cloudMemoryFlagEnabled),
          provider: data.readiness.provider || null,
          ready: Boolean(data.readiness.ready),
          statusTr: data.readiness.statusTr || lastCloudReadiness.statusTr
        };
      }
    } catch (_) {
      // Fail-closed: remain local_only / unavailable
    }
    return lastCloudReadiness;
  }

  async function syncCloudIfAuthenticated(fn) {
    const prefs = repo.getPreferences();
    if (!prefs || prefs.mode !== MEMORY_CONSENT_MODES.ACCOUNT_CLOUD || !lastCloudReadiness.ready || !cloudClient.authenticated) {
      return null;
    }
    try {
      return await fn(cloudClient);
    } catch (_) {
      return null;
    }
  }

  function getSnapshot() {
    return repo.getState();
  }

  function recordCompletedDialogue({ dialogueId, parentDialogueId, originatingQuestionText, topic, portraitResult, transcript, vectors, consistencyScore }) {
    const prefs = repo.getPreferences();
    if (!prefs || prefs.mode === MEMORY_CONSENT_MODES.OFF) {
      return { saved: false, reason: "consent_disabled" };
    }
    const portrait = portraitResult?.portrait || {};
    const evidence = portraitResult?.evidence || {};
    const confirmedStatements = (evidence.confirmedUserStatements || []).map(s => ({
      statementId: s.statementId,
      text: s.effectiveText || s.originalText || "",
      originalUserWording: s.originalText || s.effectiveText || "",
      context: s.scope || "genel",
      attribution: s.attribution || "self",
      authorshipCategory: s.authorshipCategory || "user_authored_statement",
      formalConfirmationStatus: s.formalConfirmationStatus || "not_formally_confirmed",
      explicitConfirmation: s.formalConfirmationStatus === "formally_confirmed"
    })).filter(s => s.text);

    return repo.recordCompletedDialogue({
      dialogueId,
      parentDialogueId: parentDialogueId || null,
      originatingQuestionText: originatingQuestionText || null,
      date: new Date().toISOString(),
      topic: topic || "Felsefi Diyalog",
      summaryTr: portrait.portraitSummary || "",
      portrait,
      evidence,
      confirmedStatements,
      candidates: confirmedStatements.map(s => ({
        supportingStatementIds: s.statementId ? [s.statementId] : [],
        originalUserWording: s.originalUserWording,
        normalizedInterpretation: s.text,
        position: s.text,
        context: s.context,
        attribution: s.attribution,
        authorshipCategory: s.authorshipCategory,
        formalConfirmationStatus: s.formalConfirmationStatus,
        explicitConfirmation: s.explicitConfirmation
      })),
      keyConcepts: (evidence.observedConcepts || []).map(c => c.labelTr || c.key).slice(0, 8),
      unresolvedQuestions: (portrait.explorationQuestions || []).map(q => q.questionText).slice(0, 3),
      philosopherAffinities: (portrait.philosophicalAffinities || []).map(a => a.philosopherId || a.name).slice(0, 4),
      vectors: vectors || null,
      consistencyScore: typeof consistencyScore === "number" ? consistencyScore : null,
      transcript: prefs.saveFullTranscripts ? (transcript || []) : []
    });
  }

  function syncPortraitCorrection({ dialogueId, action, targetId, originalStatement, correctedText, userNote }) {
    const snap = repo.getState();
    if (!snap || snap.preferences.mode === MEMORY_CONSENT_MODES.OFF) return { synced: false };
    const norm = (t) => String(t || "").trim().toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");
    const normOrig = norm(originalStatement);
    const match = (snap.memories || []).find(
      m => m.originatingDialogueId === dialogueId && (
        (targetId && ((m.supportingStatementIds || []).includes(targetId) || m.memoryId === targetId)) ||
        (normOrig && (norm(m.originalUserWording) === normOrig || norm(m.position) === normOrig))
      )
    );
    if (!match) return { synced: false };
    if (action === "remove_interpretation" || action === "remove_statement" || action === "retract_position") {
      repo.retractPosition(match.memoryId, userNote || "Portreden kaldırıldı");
      invalidatePendingContext("portrait_interpretation_removed");
      syncCloudIfAuthenticated(c => c.updatePosition(match.memoryId, { status: "retracted", expectedRevision: match.memoryRevision || 1 }));
      return { synced: true, memoryId: match.memoryId, status: "retracted" };
    }
    if ((action === "edit_statement" || action === "edit_interpretation") && correctedText) {
      repo.correctPosition(match.memoryId, correctedText);
      invalidatePendingContext("portrait_interpretation_edited");
      syncCloudIfAuthenticated(c => c.updatePosition(match.memoryId, { position: correctedText, normalizedInterpretation: correctedText, expectedRevision: match.memoryRevision || 1 }));
      return { synced: true, memoryId: match.memoryId, status: "corrected" };
    }
    if (action === "confirm_statement" || action === "confirm_interpretation") {
      repo.confirmPosition(match.memoryId);
      syncCloudIfAuthenticated(c => c.updatePosition(match.memoryId, { status: "confirmed", expectedRevision: match.memoryRevision || 1 }));
      return { synced: true, memoryId: match.memoryId, status: "confirmed" };
    }
    return { synced: false };
  }

  function planAuthorizedCrossDialogueContext({ currentText, currentTopic = "", currentContext = "genel", currentDialogueId = "", originatingQuestionText = "", isFullLocalMode = false }) {
    const prefs = repo.getPreferences();
    if (!prefs || prefs.mode === MEMORY_CONSENT_MODES.OFF || !prefs.usePriorMemoryInDialogues) {
      pendingBoundedLlmContext = null;
      lastRetrievalTrace = { authorized: false, llmAuthorized: false, abstained: true, reason: "cross_dialogue_consent_off", retrieved: [] };
      return { authorized: false, llmAuthorized: false, strategy: null, boundedLlmContext: null, trace: lastRetrievalTrace };
    }

    const plan = repo.planMemoryStrategy({
      currentText: currentText || currentTopic,
      currentTopic,
      currentContext,
      currentDialogueId,
      originatingQuestionText
    });

    if (!plan || !plan.usedMemory || !plan.strategyId) {
      pendingBoundedLlmContext = null;
      lastRetrievalTrace = {
        authorized: true,
        llmAuthorized: canSendPriorContextToLlm(isFullLocalMode),
        abstained: true,
        reason: plan?.trace?.strategySelectionRationale || "below_threshold_or_no_prior_memory",
        retrieved: plan?.trace?.retrievedMemoryIds || []
      };
      return { authorized: true, llmAuthorized: lastRetrievalTrace.llmAuthorized, strategy: null, boundedLlmContext: null, trace: lastRetrievalTrace };
    }

    const traceCheck = plan.trace
      ? verifyMemoryStrategyTrace(plan.trace, { currentMemories: repo.getState().memories, currentPreferences: prefs })
      : { valid: true, errors: [] };
    // §4 CRITICAL GEMINI MEMORY CONSENT GATE:
    // Memory retrieval permission alone does NOT authorize remote LLM transmission.
    // sendPriorContextToLlm MUST be explicitly enabled AND privacy mode must NOT be full_local.
    const llmAuthorized = canSendPriorContextToLlm(isFullLocalMode);
    let boundedLlmContext = null;
    if (traceCheck.valid && llmAuthorized) {
      const built = (plan.llmMemoryContext && Array.isArray(plan.llmMemoryContext.items) && plan.llmMemoryContext.items.length > 0)
        ? plan.llmMemoryContext
        : null;
      if (built) {
        boundedLlmContext = {
          ...built,
          consentAuthorized: true,
          strategyType: plan.strategyId || null
        };
      }
    }
    pendingBoundedLlmContext = boundedLlmContext;

    const strategyObj = traceCheck.valid
      ? {
          strategyId: plan.strategyId,
          deliveredQuestionTr: plan.deliveredQuestionTr,
          relationAnalysis: plan.relationAnalysis || null
        }
      : null;

    lastRetrievalTrace = {
      authorized: true,
      llmAuthorized,
      abstained: !traceCheck.valid,
      strategyType: strategyObj ? strategyObj.strategyId : null,
      questionTextTr: strategyObj ? strategyObj.deliveredQuestionTr : null,
      traceValid: traceCheck.valid,
      traceErrors: traceCheck.errors || [],
      retrieved: plan.trace?.retrievedMemoryIds || []
    };

    return {
      authorized: true,
      llmAuthorized,
      strategy: strategyObj,
      boundedLlmContext,
      trace: lastRetrievalTrace
    };
  }

  function renderResultContinuityBlock({ currentDialogueId, currentTopic, currentConcepts = [] }) {
    const snap = repo.getState();
    const prefs = snap.preferences;
    const pastDialogues = (snap.dialogues || []).filter(d => d.dialogueId !== currentDialogueId);
    const hasMemoryEnabled = prefs.mode !== MEMORY_CONSENT_MODES.OFF;

    if (!hasMemoryEnabled) {
      return `
        <div class="marble-card rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4" id="sprint06ResultContinuitySection">
          <div class="space-y-1">
            <div class="text-[10px] uppercase tracking-[0.18em] font-bold" style="color: var(--gold);">Felsefi Süreklilik · İsteğe Bağlı</div>
            <p class="text-xs sm:text-sm leading-relaxed" style="color: var(--ink-secondary);">
              Felsefi hafızan şu an kapalı; bu nedenle sonraki diyaloglarda geçmiş düşüncelerin otomatik hatırlanmaz. Tamamlanan bu diyaloğun özeti yalnızca bu tarayıcıdaki <strong>Diyalog Arşivi</strong>’nde saklanır. İstersen yerel felsefi hafızayı aşağıdan yönetebilirsin.
            </p>
          </div>
          <button type="button" data-s06-open="memory" class="btn-ghost px-4 py-2 rounded-full text-xs font-semibold shrink-0" style="border-color: var(--gold); color: var(--ink);">
            Felsefi Hafızamı Yönet
          </button>
        </div>
      `;
    }

    const relatedDialogues = pastDialogues.filter(d => {
      const epConcepts = new Set((d.keyConcepts || []).map(c => String(c).toLocaleLowerCase("tr-TR")));
      return currentConcepts.some(c => epConcepts.has(String(c).toLocaleLowerCase("tr-TR")))
        || String(d.topic || "").toLocaleLowerCase("tr-TR").includes(String(currentTopic || "").toLocaleLowerCase("tr-TR"));
    }).slice(0, 3);

    const relatedDialogueIds = new Set(relatedDialogues.map(d => d.dialogueId));
    const normalizedCurrentConcepts = new Set(
      (currentConcepts || []).map(c => String(c || "").toLocaleLowerCase("tr-TR")).filter(Boolean)
    );
    const topicTokens = String(currentTopic || "")
      .toLocaleLowerCase("tr-TR")
      .split(/[^a-zçğıöşü0-9]+/i)
      .filter(tok => tok.length >= 4 && !["felsefi", "diyalog", "konusu", "üzerine", "hakkında"].includes(tok));
    const seenMemoryTexts = new Set();
    const activeRelatedMemories = (snap.memories || [])
      .filter(m => m.originatingDialogueId !== currentDialogueId && (m.status === "active_confirmed" || m.status === "tentative"))
      .map(m => {
        let score = 0;
        if (relatedDialogueIds.has(m.originatingDialogueId)) score += 3;
        const memConcepts = (m.concepts || []).map(c => String(c || "").toLocaleLowerCase("tr-TR"));
        for (const c of memConcepts) {
          if (normalizedCurrentConcepts.has(c)) score += 2;
        }
        const displayLower = getMemoryDisplayText(m).toLocaleLowerCase("tr-TR");
        for (const tok of topicTokens) {
          if (displayLower.includes(tok)) score += 1;
        }
        const ts = Date.parse(m.updatedAt || m.createdAt || "") || 0;
        return { m, score, ts, displayLower };
      })
      .filter(item => item.score > 0)
      .sort((a, b) => (b.score - a.score) || (b.ts - a.ts))
      .filter(item => {
        if (!item.displayLower || seenMemoryTexts.has(item.displayLower)) return false;
        seenMemoryTexts.add(item.displayLower);
        return true;
      })
      .slice(0, 2)
      .map(item => item.m);

    const journey = repo.getJourney();
    const nextPrompt = journey.openQuestions?.[0]?.questionText
      || `${currentTopic} konusunda daha önce hiç sınamadığın istisna hangisi olabilir?`;

    return `
      <div class="marble-card rounded-3xl p-5 sm:p-6 space-y-4" id="sprint06ResultContinuitySection">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div class="text-[10px] uppercase tracking-[0.18em] font-bold" style="color: var(--gold);">Felsefi Yolculuk ve Süreklilik</div>
            <h3 class="font-serif-display text-xl font-bold" style="color: var(--ink);">Bu diyalog önceki düşüncelerinle nasıl bağlantılı?</h3>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button type="button" data-s06-open="journey" class="btn-ghost px-3 py-1.5 rounded-full text-xs font-medium">Felsefi Yolculuğum</button>
            <button type="button" data-s06-open="evolution" class="btn-ghost px-3 py-1.5 rounded-full text-xs font-medium">Zaman İçindeki Değişim</button>
            <button type="button" data-s06-open="memory" class="btn-ghost px-3 py-1.5 rounded-full text-xs font-medium">Felsefi Hafızam</button>
          </div>
        </div>

        ${relatedDialogues.length > 0 ? `
          <div class="space-y-1.5">
            <div class="text-xs font-semibold" style="color: var(--ink-secondary);">Daha önce keşfettiğin ilgili konular</div>
            <div class="flex flex-wrap gap-2">
              ${relatedDialogues.map(ep => `
                <span class="px-3 py-1 rounded-full text-xs border" style="background: var(--bg); border-color: var(--border); color: var(--ink);">
                  ${esc(ep.topic)} <span class="opacity-65">(${esc(String(ep.date || "").slice(0, 10))})</span>
                </span>
              `).join("")}
            </div>
          </div>
        ` : activeRelatedMemories.length > 0 ? `
          <p class="text-xs leading-relaxed" style="color: var(--ink-muted);">
            Bu spesifik soru yolculuğunda yeni bir başlık açıyor; ancak önceki diyaloglarından ilgili düşüncelerin aşağıda bağlantılı olarak görünüyor.
          </p>
        ` : `
          <p class="text-xs leading-relaxed" style="color: var(--ink-muted);">
            Bu konu felsefi yolculuğunda yeni bir başlangıç noktası. Benzer temalarda yeni diyaloglar tamamladıkça düşüncelerinin zaman içindeki bağlantıları burada görünür olacak.
          </p>
        `}

        ${activeRelatedMemories.length > 0 ? `
          <div class="p-3.5 rounded-2xl border text-xs space-y-1" style="background: var(--bg); border-color: var(--border);">
            <div class="font-semibold" style="color: var(--ink-secondary);">Önceki diyaloglarından kayıtlı düşünceler:</div>
            ${activeRelatedMemories.map(m => `<div style="color: var(--ink);">• “${esc(getMemoryDisplayText(m))}”</div>`).join("")}
          </div>
        ` : ""}

        <div class="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t" style="border-color: var(--border);">
          <div class="text-xs" style="color: var(--ink-secondary);">
            <span class="font-semibold" style="color: var(--gold);">Yolculuğuna yeni bir soru ekle:</span> “${esc(nextPrompt)}”
          </div>
          <button type="button" data-s06-launch-question="${esc(nextPrompt)}" class="btn-ghost px-4 py-1.5 rounded-full text-xs font-semibold shrink-0" style="border-color: var(--gold); color: var(--ink);">
            Bu Soruyu Keşfet →
          </button>
        </div>
      </div>
    `;
  }

  function renderJourneyModalBody() {
    const body = document.getElementById("journeyModalBody");
    if (!body) return;
    const snap = repo.getState();
    const view = repo.getJourney();

    if (snap.dialogues.length === 0) {
      const prefs = snap.preferences || {};
      const isOff = prefs.mode === MEMORY_CONSENT_MODES.OFF;
      const archiveCount = (getArchive() || []).length;
      body.innerHTML = `
        <div class="p-6 rounded-2xl border text-center space-y-3" style="background: var(--bg); border-color: var(--border);">
          <p class="font-serif-display text-lg font-semibold" style="color: var(--ink);">Felsefi yolculuğun henüz başlıyor.</p>
          <p class="text-xs leading-relaxed max-w-md mx-auto" style="color: var(--ink-secondary);">
            ${isOff
              ? "Felsefi hafızan şu an <strong>kapalı</strong>. Bu yüzden tamamlanan diyalogların felsefi yolculuğa kaydedilmez; yalnızca tarayıcıdaki <strong>Diyalog Arşivi</strong>’nde özet olarak saklanır."
              : "Bir diyaloğu tamamladığında keşfettiğin konular, tekrar eden kavramlar ve yeni sorular burada yalnızca bu cihazda birikir."}
          </p>
          ${archiveCount > 0 ? `
            <p class="text-[11px] max-w-md mx-auto px-3 py-2 rounded-xl border" style="background: var(--surface); border-color: var(--border); color: var(--ink-muted);">
              Tarayıcı arşivinde <strong>${archiveCount}</strong> tamamlanmış diyalog görünüyor. İstersen <strong>Felsefi Hafızam</strong> üzerinden yerel hafızayı açıp bu kayıtları yolculuğuna aktarabilirsin.
            </p>
          ` : ""}
          <p class="text-[11px] max-w-md mx-auto" style="color: var(--ink-muted);">
            Bulut senkronizasyonu mevcut dağıtımda kapalıdır; tüm kayıtlar yalnızca kendi cihazında tutulur.
          </p>
          <button type="button" data-s06-open="memory" class="btn-ghost px-4 py-2 rounded-full text-xs font-semibold" style="border-color: var(--gold);">Felsefi Hafıza Ayarlarını Aç</button>
        </div>
      `;
      return;
    }

    const timeline = view.timeline || snap.dialogues;
    const recurring = view.recurringConcepts || [];
    const openQs = view.openQuestions || [];
    const activeCount = (snap.memories || []).filter(m => m.status === "active_confirmed" || m.status === "tentative").length;

    body.innerHTML = `
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
        <div class="p-3 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
          <div class="text-xl font-bold font-serif-display" style="color: var(--ink);">${snap.dialogues.length}</div>
          <div class="text-[11px]" style="color: var(--ink-muted);">Tamamlanan Diyalog</div>
        </div>
        <div class="p-3 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
          <div class="text-xl font-bold font-serif-display" style="color: var(--ink);">${activeCount}</div>
          <div class="text-[11px]" style="color: var(--ink-muted);">Aktif Düşünce</div>
        </div>
        <div class="p-3 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
          <div class="text-xl font-bold font-serif-display" style="color: var(--ink);">${(view.exploredTopics || []).length || snap.dialogues.length}</div>
          <div class="text-[11px]" style="color: var(--ink-muted);">Keşfedilen Konu</div>
        </div>
        <div class="p-3 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
          <div class="text-xl font-bold font-serif-display" style="color: var(--ink);">${openQs.length}</div>
          <div class="text-[11px]" style="color: var(--ink-muted);">Açık Soru</div>
        </div>
      </div>

      ${recurring.length > 0 ? `
        <div class="space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--gold);">Tekrar Eden Felsefi Kavramlar</div>
          <div class="flex flex-wrap gap-2">
            ${recurring.map(c => `
              <span class="px-3 py-1 rounded-full text-xs border" style="background: var(--bg); border-color: var(--border); color: var(--ink);">
                ${esc(c.concept || c.label || c)} ${c.count ? `<span class="opacity-65">(${c.count})</span>` : ""}
              </span>
            `).join("")}
          </div>
        </div>
      ` : ""}

      <div class="space-y-2.5">
        <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--gold);">Diyalog Zinciri ve Zaman Akışı</div>
        <div class="space-y-2">
          ${timeline.map(ep => `
            <div class="p-4 rounded-2xl border space-y-1.5" style="background: var(--bg); border-color: var(--border);">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="font-serif-display font-bold text-base" style="color: var(--ink);">${esc(ep.topic)}</div>
                <span class="text-[11px]" style="color: var(--ink-muted);">${esc(String(ep.date || "").slice(0, 10))}</span>
              </div>
              ${ep.parentDialogueId ? `<div class="text-[11px]" style="color: var(--gold);">↳ Önceki diyalogdan devam${ep.originatingQuestionText ? `: “${esc(ep.originatingQuestionText)}”` : ""}</div>` : ""}
              ${ep.summaryTr ? `<p class="text-xs leading-relaxed" style="color: var(--ink-secondary);">${esc(ep.summaryTr)}</p>` : ""}
              ${(ep.keyConcepts && ep.keyConcepts.length) ? `
                <div class="flex flex-wrap gap-1.5 pt-1">
                  ${ep.keyConcepts.map(k => `<span class="px-2 py-0.5 rounded-full text-[10px]" style="background: var(--gold-soft); color: var(--gold);">${esc(k)}</span>`).join("")}
                </div>
              ` : ""}
            </div>
          `).join("")}
        </div>
      </div>

      ${openQs.length > 0 ? `
        <div class="space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--gold);">Yolculuğundan Doğan Yeni Sorular</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            ${openQs.slice(0, 4).map(s => {
              const qText = typeof s === "string" ? s : (s.questionText || s.text || "");
              return `
                <div class="p-3.5 rounded-2xl border flex flex-col justify-between gap-3" style="background: var(--bg); border-color: var(--border);">
                  <div class="text-xs leading-relaxed" style="color: var(--ink);">“${esc(qText)}”</div>
                  <button type="button" data-s06-launch-question="${esc(qText)}" class="btn-ghost px-3 py-1.5 rounded-full text-xs font-semibold self-start" style="border-color: var(--gold);">Keşfet →</button>
                </div>
              `;
            }).join("")}
          </div>
        </div>
      ` : ""}
    `;
  }

  function renderEvolutionModalBody() {
    const body = document.getElementById("evolutionModalBody");
    if (!body) return;
    const snap = repo.getState();
    const evo = repo.getEvolution();
    const longitudinal = repo.getLongitudinalPortrait();

    if (snap.dialogues.length < 2) {
      const prefs = snap.preferences || {};
      const isOff = prefs.mode === MEMORY_CONSENT_MODES.OFF;
      const count = snap.dialogues.length;
      const remaining = 2 - count;
      const archiveCount = (getArchive() || []).length;
      body.innerHTML = `
        <div class="p-6 rounded-2xl border text-center space-y-3" style="background: var(--bg); border-color: var(--border);">
          <p class="font-serif-display text-lg font-semibold" style="color: var(--ink);">Gelişim grafiği için en az 2 tamamlanmış diyalog gerekir.</p>
          <p class="text-xs leading-relaxed max-w-md mx-auto" style="color: var(--ink-secondary);">
            ${count === 0
              ? "Şu an felsefi hafızada kayıtlı tamamlanmış diyalog bulunmuyor (0 / 2). Zaman içindeki değişimi görebilmek için <strong>2 diyalog</strong> tamamlaman gerekir."
              : "Şu an felsefi hafızada <strong>1 tamamlanmış diyalog</strong> kayıtlı (1 / 2). Gelişim ve değişim karşılaştırmasını açmak için <strong>1 diyalog daha</strong> tamamlamalısın."}
          </p>
          ${isOff ? `
            <p class="text-[11px] max-w-md mx-auto px-3 py-2 rounded-xl border" style="background: var(--surface); border-color: var(--gold); color: var(--ink-secondary);">
              <strong>Hafıza durumu: Kapalı.</strong> Felsefi hafıza kapalıyken tamamlanan diyaloglar yalnızca <strong>Diyalog Arşivi</strong>’nde özet olarak saklanır (Arşivde ${archiveCount} kayıt var) ve bu ekrana aktarılmaz.
            </p>
          ` : `
            <p class="text-[11px] max-w-md mx-auto" style="color: var(--ink-muted);">
              Tek bir diyalogdan yola çıkarak yapay bir değişim anlatısı üretilmez; kalan eksik diyalog sayısı: <strong>${remaining}</strong>.
            </p>
          `}
          <button type="button" data-s06-open="memory" class="btn-ghost px-4 py-2 rounded-full text-xs font-semibold" style="border-color: var(--gold);">Hafıza Durumunu Yönet</button>
        </div>
      `;
      return;
    }

    const revised = evo.revisedPositions || [];
    const preserved = evo.stablePositions || [];
    const contextual = evo.contextualDifferentiations || [];

    body.innerHTML = `
      <div class="p-4 rounded-2xl border space-y-2" style="background: color-mix(in srgb, var(--gold-soft) 28%, var(--bg)); border-color: var(--border);">
        <div class="text-[11px] uppercase tracking-wider font-bold" style="color: var(--gold);">Boylamsal Felsefi Portre (${longitudinal.dialogueCount} Diyalog)</div>
        <div class="font-serif-display text-xl font-bold" style="color: var(--ink);">${esc(longitudinal.titleTr || "Zaman İçindeki Felsefi Yolculuğun")}</div>
        <p class="text-xs leading-relaxed" style="color: var(--ink-secondary);">${esc(longitudinal.summaryTr || (longitudinal.hasSufficientCoverage ? "İki veya daha fazla tamamlanmış diyaloğundan derlenen tekrar eden ilkeler ve zaman içindeki revizyonlar aşağıda özetlenmiştir." : (longitudinal.insufficientCoverageMessageTr || "")))}</p>
        <p class="text-[11px] italic" style="color: var(--ink-muted);">${esc(longitudinal.disclaimerTr || "Bu görünüm kalıcı bir kişilik etiketi değil, yalnızca senin diyalog kayıtlarından derlenen dönemsel bir özetidir.")}</p>
      </div>

      ${revised.length > 0 ? `
        <div class="space-y-2">
          <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--gold);">Zamanla Değişen veya Sınırlandırılan Görüşlerin</div>
          ${revised.map(r => `
            <div class="p-3.5 rounded-2xl border space-y-1.5 text-xs" style="background: var(--bg); border-color: var(--border);">
              <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--gold-soft); color: var(--gold);">${esc(r.transitionLabelTr || r.transitionKind || "Revizyon")}</div>
              <div style="color: var(--ink-muted);"><strong>Önce:</strong> “${esc(r.priorText || r.previousText || "")}”</div>
              <div style="color: var(--ink);"><strong>Sonra:</strong> “${esc(r.nextText || r.currentText || "")}”</div>
            </div>
          `).join("")}
        </div>
      ` : ""}

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="p-4 rounded-2xl border space-y-2" style="background: var(--bg); border-color: var(--border);">
          <div class="text-xs font-semibold" style="color: var(--olive);">Korunan Temel Düşünceler (${preserved.length})</div>
          ${preserved.slice(0, 5).map(p => `<div class="text-xs leading-relaxed" style="color: var(--ink-secondary);">• “${esc(getMemoryDisplayText(p) || p.text || "")}”</div>`).join("") || `<div class="text-xs opacity-65">Henüz belirgin tekrar eden sabit konum yok.</div>`}
        </div>
        <div class="p-4 rounded-2xl border space-y-2" style="background: var(--bg); border-color: var(--border);">
          <div class="text-xs font-semibold" style="color: var(--terracotta);">Bağlama Göre Farklılaşan Alanlar (${contextual.length})</div>
          ${contextual.slice(0, 4).map(c => `<div class="text-xs leading-relaxed" style="color: var(--ink-secondary);">• ${esc(c.summaryTr || c.text || "")}</div>`).join("") || `<div class="text-xs opacity-65">Şimdilik kaydedilmiş bağlamsal ayrım yok.</div>`}
        </div>
      </div>
    `;
  }

  function renderMemoryModalBody() {
    const body = document.getElementById("memoryModalBody");
    if (!body) return;
    const snap = repo.getState();
    const prefs = snap.preferences;
    const archive = getArchive() || [];
    const legacyPreview = repo.previewLegacyImport(archive);
    const importableCount = legacyPreview?.importableCount || (legacyPreview?.candidates?.length || 0);

    const modeOptions = [
      { key: MEMORY_CONSENT_MODES.OFF, title: CONSENT_MODE_LABELS_TR.off?.title || "Hafıza Kapalı", desc: "Hiçbir yeni diyalog hafızaya kaydedilmez; çapraz diyalog hatırlama kapalıdır." },
      { key: MEMORY_CONSENT_MODES.LOCAL_ONLY, title: CONSENT_MODE_LABELS_TR.local_only?.title || "Yalnızca Bu Cihazda", desc: "Yalnızca bu tarayıcıda yerel saklanır; sunucuya gönderilmez." },
      {
        key: MEMORY_CONSENT_MODES.ACCOUNT_CLOUD,
        title: CONSENT_MODE_LABELS_TR.account_cloud?.title || "Hesabımda Felsefi Hafıza",
        desc: lastCloudReadiness.ready
          ? "Kimliği doğrulanmış hesabınla cihazlar arası senkronizasyon."
          : "Bulut senkronizasyonu için D1 veritabanı ve hesap doğrulama kurulumu bekleniyor (şu an yerel mod aktiftir)."
      }
    ];

    body.innerHTML = `
      <div class="p-3.5 rounded-2xl border text-xs leading-relaxed space-y-2" style="background: var(--bg); border-color: var(--border); color: var(--ink-secondary);">
        <p>${esc(CONSENT_DISCLAIMER_TR)}</p>
        <div class="p-2.5 rounded-xl border text-[11px] space-y-1" style="background: var(--surface); border-color: var(--border);">
          <div><strong>Arşiv ile Felsefi Hafıza Arasındaki Fark:</strong></div>
          <div>• <strong>Diyalog Arşivi:</strong> Tamamladığın diyalogların kısa özeti bu tarayıcının yerel deposunda (<code>localStorage</code>) saklanır; felsefi hafıza kapalı olsa bile arşivde görünür ve sayfa yenilendiğinde korunur.</div>
          <div>• <strong>Felsefi Hafızam:</strong> Onayınla açılan, yalnızca bu cihazda tutulan ve sonraki diyaloglarda düşüncelerinle bağ kurmaya izin veren seçmeli hafızadır. Mevcut dağıtımda bulut senkronizasyonu kapalıdır.</div>
        </div>
      </div>

      <div class="space-y-2">
        <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--gold);">Hafıza Modu</div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          ${modeOptions.map(opt => {
            const active = prefs.mode === opt.key;
            const disabled = opt.key === MEMORY_CONSENT_MODES.ACCOUNT_CLOUD && !lastCloudReadiness.ready;
            return `
              <button type="button" data-s06-mode="${esc(opt.key)}" ${disabled ? "disabled" : ""}
                class="p-3 rounded-2xl border text-left transition-all ${disabled ? "opacity-55 cursor-not-allowed" : "cursor-pointer"}"
                style="background: ${active ? "var(--gold-soft)" : "var(--bg)"}; border-color: ${active ? "var(--gold)" : "var(--border)"};">
                <div class="text-xs font-bold" style="color: var(--ink);">${esc(opt.title)}</div>
                <div class="text-[11px] mt-1 leading-snug" style="color: var(--ink-muted);">${esc(opt.desc)}</div>
              </button>
            `;
          }).join("")}
        </div>
      </div>

      <div class="p-4 rounded-2xl border space-y-2.5" style="background: var(--bg); border-color: var(--border);">
        <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--gold);">Ayrıntılı İzinler</div>
        ${[
          { key: "saveDialogueSummaries", label: "Tamamlanan diyalog özetlerini sakla (Epizodik Hafıza)" },
          { key: "savePhilosophicalPositions", label: "Onaylanmış felsefi düşünceleri ve kavramları sakla (Semantik Hafıza)" },
          { key: "usePriorMemoryInDialogues", label: "Yeni diyaloglarda önceki düşüncelerimle bağlantı kurulmasına izin ver" },
          { key: "sendPriorContextToLlm", label: "Hibrit modda sınırlı hafıza bağlamının kullanılmasına izin ver" },
          { key: "saveFullTranscripts", label: "Ham diyalog metinlerini sakla (Varsayılan: Kapalı — Gizlilik öncelikli)" }
        ].map(t => `
          <label class="flex items-start gap-2.5 text-xs cursor-pointer select-none">
            <input type="checkbox" data-s06-toggle="${t.key}" ${prefs[t.key] ? "checked" : ""} ${prefs.mode === MEMORY_CONSENT_MODES.OFF ? "disabled" : ""} class="mt-0.5 accent-amber-700" />
            <span style="color: var(--ink-secondary);">${esc(t.label)}</span>
          </label>
        `).join("")}
      </div>

      ${importableCount > 0 ? `
        <div class="p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3" style="background: color-mix(in srgb, var(--olive-soft) 35%, var(--bg)); border-color: var(--border);">
          <div class="text-xs space-y-0.5">
            <div class="font-semibold" style="color: var(--ink);">Eski Diyalog Arşivi Bulundu (${importableCount} kayıt)</div>
            <div style="color: var(--ink-muted);">İstersen önceki tarayıcı arşivindeki tamamlanmış diyalogları felsefi yolculuğuna güvenle aktarabilirsin.</div>
          </div>
          <button type="button" id="s06ImportLegacyBtn" class="btn-ghost px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0" style="border-color: var(--olive); color: var(--olive);">
            Arşivi Aktar
          </button>
        </div>
      ` : ""}

      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--gold);">Kayıtlı Düşüncelerin (${snap.memories.length})</div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" id="s06ExportJsonBtn" class="btn-ghost px-3 py-1 rounded-full text-[11px] font-medium">JSON Dışa Aktar</button>
            <button type="button" id="s06ExportMdBtn" class="btn-ghost px-3 py-1 rounded-full text-[11px] font-medium">Markdown Dışa Aktar</button>
            <button type="button" id="s06DeleteAllBtn" class="btn-ghost px-3 py-1 rounded-full text-[11px] font-semibold" style="color: var(--terracotta); border-color: var(--terracotta);">Tüm Hafızayı Sil</button>
          </div>
        </div>

        ${snap.memories.length === 0 ? `
          <div class="p-4 rounded-2xl border text-xs text-center" style="background: var(--bg); border-color: var(--border); color: var(--ink-muted);">
            Henüz kayıtlı bir felsefi hafıza öğesi yok.
          </div>
        ` : `
          <div class="space-y-2 max-h-64 overflow-y-auto pr-1">
            ${snap.memories.map(m => `
              <div class="p-3 rounded-2xl border space-y-2 text-xs" style="background: var(--bg); border-color: var(--border);">
                <div class="flex items-start justify-between gap-2">
                  <div class="leading-relaxed" style="color: var(--ink);">“${esc(getMemoryDisplayText(m))}”</div>
                  <span class="px-2 py-0.5 rounded-full text-[10px] shrink-0" style="background: var(--gold-soft); color: var(--gold);">${esc(m.status)}</span>
                </div>
                <div class="flex items-center justify-between gap-2 flex-wrap text-[11px]" style="color: var(--ink-muted);">
                  <span>${esc(String(m.createdAt || "").slice(0, 10))} · ${(m.concepts || []).map(esc).join(", ")}</span>
                  <div class="flex items-center gap-1.5">
                    ${m.status !== "active_confirmed" ? `<button type="button" data-s06-mem-action="confirm" data-s06-mem-id="${esc(m.memoryId)}" class="underline">Onayla</button>` : ""}
                    <button type="button" data-s06-mem-action="retract" data-s06-mem-id="${esc(m.memoryId)}" class="underline">Geri Çek</button>
                    <button type="button" data-s06-mem-action="delete" data-s06-mem-id="${esc(m.memoryId)}" class="underline" style="color: var(--terracotta);">Sil</button>
                  </div>
                </div>
              </div>
            `).join("")}
          </div>
        `}
      </div>
    `;
  }

  function renderMemoryLabModalBody() {
    const body = document.getElementById("memoryLabModalBody");
    if (!body || !isDevMode()) return;

    const demo = buildSyntheticMemoryLabDemo();
    const snap = repo.getState();
    const usingPersonal = labUsePersonalData;
    const dialogues = usingPersonal ? snap.dialogues : demo.dialogues;
    const memories = usingPersonal ? snap.memories : demo.memories;
    const graph = usingPersonal ? repo.getGraph() : demo.graph;
    const retrieval = usingPersonal ? lastRetrievalTrace : demo.retrieval;

    body.innerHTML = `
      <div class="flex items-center justify-between gap-2 flex-wrap p-3 rounded-2xl border text-xs" style="background: var(--bg); border-color: var(--border);">
        <div>
          <strong>Veri Kaynağı:</strong> ${usingPersonal ? "Kullanıcının Yerel Hafızası (Açık Seçim)" : "Sentetik Demo Verisi (Varsayılan — Gizlilik Korumalı)"}
        </div>
        <label class="inline-flex items-center gap-2 cursor-pointer select-none">
          <input id="s06LabUsePersonalToggle" type="checkbox" ${usingPersonal ? "checked" : ""} />
          <span>Kişisel yerel hafızamı incele</span>
        </label>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div class="p-3 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
          <div class="font-bold" style="color: var(--gold);">Epizodik & Semantik</div>
          <div>Diyalog: ${dialogues.length} · Hafıza: ${memories.length}</div>
          <div>Rıza Modu: <code>${esc(snap.preferences.mode)}</code></div>
        </div>
        <div class="p-3 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
          <div class="font-bold" style="color: var(--gold);">Bilgi Grafı</div>
          <div>Düğüm: ${graph?.nodes?.length || 0} · Kenar: ${graph?.edges?.length || 0}</div>
          <div>Bulut D1 Hazır: ${lastCloudReadiness.ready ? "Evet" : "Hayır (Beklemede)"}</div>
        </div>
        <div class="p-3 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
          <div class="font-bold" style="color: var(--gold);">Son Çapraz Erişim İzi</div>
          <div>Sonuç: ${retrieval ? (retrieval.abstained ? "Çekimser (Abstained)" : `${(retrieval.retrieved || retrieval.results || []).length} öğe`) : "Henüz yok"}</div>
          <div>Strateji: <code>${esc(retrieval?.strategyType || "yok")}</code></div>
        </div>
      </div>

      <div class="space-y-2">
        <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--gold);">Hafıza Kayıtları & Zaman Durumları</div>
        <div class="space-y-1.5 font-mono text-[11px] max-h-48 overflow-y-auto">
          ${memories.map(m => `
            <div class="p-2.5 rounded-xl border" style="background: var(--bg); border-color: var(--border);">
              <div><strong>${esc(m.memoryId)}</strong> | status=${esc(m.status)} | rev=${m.revision || 1} | ctx=${esc(m.context || "genel")}</div>
              <div style="color: var(--ink-secondary);">${esc(getMemoryDisplayText(m))}</div>
            </div>
          `).join("") || `<div class="opacity-65">Kayıt yok.</div>`}
        </div>
      </div>
    `;
  }

  function openModal(id) {
    if (id === "memoryLabModal" && !isDevMode()) return;
    if (id === "journeyModal") renderJourneyModalBody();
    if (id === "evolutionModal") renderEvolutionModalBody();
    if (id === "memoryModal") renderMemoryModalBody();
    if (id === "memoryLabModal") renderMemoryLabModalBody();
    const el = document.getElementById(id);
    if (el) {
      el.classList.remove("hidden");
      el.classList.add("flex");
    }
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.add("hidden");
      el.classList.remove("flex");
    }
  }

  function closeAllModals() {
    for (const id of ["journeyModal", "evolutionModal", "memoryModal", "memoryLabModal"]) {
      closeModal(id);
    }
  }

  function triggerDownload(filename, content, mime) {
    try {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (_) {
      onShowToast("Dışa aktarma bu ortamda desteklenmiyor.");
    }
  }

  function bindEvents() {
    if (eventsBound || typeof document === "undefined") return;
    eventsBound = true;
    const map = [
      ["openJourneyModalBtn", "journeyModal"],
      ["openEvolutionModalBtn", "evolutionModal"],
      ["openMemoryModalBtn", "memoryModal"],
      ["openMemoryLabBtn", "memoryLabModal"]
    ];
    for (const [btnId, modalId] of map) {
      const btn = document.getElementById(btnId);
      if (btn) btn.addEventListener("click", () => openModal(modalId));
    }

    document.addEventListener("click", (e) => {
      const closeBtn = e.target.closest("[data-s06-close]");
      if (closeBtn) {
        closeModal(closeBtn.getAttribute("data-s06-close"));
        return;
      }
      const openTrigger = e.target.closest("[data-s06-open]");
      if (openTrigger) {
        const target = openTrigger.getAttribute("data-s06-open");
        if (target === "journey") openModal("journeyModal");
        if (target === "evolution") openModal("evolutionModal");
        if (target === "memory") openModal("memoryModal");
        if (target === "lab") openModal("memoryLabModal");
        return;
      }
      const launchBtn = e.target.closest("[data-s06-launch-question]");
      if (launchBtn) {
        const q = launchBtn.getAttribute("data-s06-launch-question");
        closeAllModals();
        if (q) onStartTopicQuestion(q);
        return;
      }
      const modeBtn = e.target.closest("[data-s06-mode]");
      if (modeBtn && !modeBtn.disabled) {
        const mode = modeBtn.getAttribute("data-s06-mode");
        const patch = mode === MEMORY_CONSENT_MODES.OFF
          ? { mode }
          : { mode, saveDialogueSummaries: true, savePhilosophicalPositions: true, usePriorMemoryInDialogues: true, saveFullTranscripts: false };
        repo.setPreferences(patch);
        invalidatePendingContext("memory_mode_changed");
        syncCloudIfAuthenticated(c => c.updateSettings(patch));
        renderMemoryModalBody();
        onShowToast(`Hafıza modu güncellendi: ${CONSENT_MODE_LABELS_TR[mode]?.title || mode}`);
        return;
      }
      const memActionBtn = e.target.closest("[data-s06-mem-action]");
      if (memActionBtn) {
        const action = memActionBtn.getAttribute("data-s06-mem-action");
        const memId = memActionBtn.getAttribute("data-s06-mem-id");
        if (action === "confirm") {
          repo.confirmPosition(memId);
          onShowToast("Düşünce onaylandı.");
        } else if (action === "retract") {
          repo.retractPosition(memId, "Kullanıcı tarafından geri çekildi");
          onShowToast("Düşünce geri çekildi; artık yeni diyaloglarda kullanılmayacak.");
        } else if (action === "delete") {
          repo.deletePosition(memId);
          onShowToast("Hafıza kaydı silindi.");
        }
        renderMemoryModalBody();
        return;
      }
      if (e.target.closest("#s06ImportLegacyBtn")) {
        const res = repo.importLegacyArchive(getArchive() || []);
        renderMemoryModalBody();
        onShowToast(`${res.importedDialogues || 0} eski diyalog felsefi yolculuğuna aktarıldı.`);
        return;
      }
      if (e.target.closest("#s06ExportJsonBtn")) {
        const exp = repo.exportData();
        triggerDownload("socratest-felsefi-hafizam.json", JSON.stringify(exp, null, 2), "application/json;charset=utf-8");
        onShowToast("Felsefi hafızan JSON olarak dışa aktarıldı.");
        return;
      }
      if (e.target.closest("#s06ExportMdBtn")) {
        const exp = repo.exportData();
        triggerDownload("socratest-felsefi-hafizam.md", formatExportAsMarkdown(exp), "text/markdown;charset=utf-8");
        onShowToast("Felsefi hafızan Markdown olarak dışa aktarıldı.");
        return;
      }
      if (e.target.closest("#s06DeleteAllBtn")) {
        repo.deleteAllMemory();
        invalidatePendingContext("all_memory_deleted");
        syncCloudIfAuthenticated(c => c.deleteAll());
        renderMemoryModalBody();
        onShowToast("Tüm felsefi hafıza kayıtların temizlendi.");
        return;
      }
    });

    document.addEventListener("change", (e) => {
      const toggle = e.target.closest("[data-s06-toggle]");
      if (toggle) {
        const key = toggle.getAttribute("data-s06-toggle");
        const val = Boolean(toggle.checked);
        repo.setPreferences({ [key]: val });
        if (!val || key === "sendPriorContextToLlm" || key === "usePriorMemoryInDialogues") {
          invalidatePendingContext("consent_toggle_changed");
        }
        syncCloudIfAuthenticated(c => c.updateSettings({ [key]: val }));
        renderMemoryModalBody();
        return;
      }
      if (e.target && e.target.id === "s06LabUsePersonalToggle") {
        labUsePersonalData = Boolean(e.target.checked);
        renderMemoryLabModalBody();
      }
    });

    refreshCloudReadiness();
  }

  return {
    repo,
    getSnapshot,
    recordCompletedDialogue,
    syncPortraitCorrection,
    planAuthorizedCrossDialogueContext,
    renderResultContinuityBlock,
    openModal,
    closeModal,
    closeAllModals,
    bindEvents,
    refreshCloudReadiness,
    canSendPriorContextToLlm,
    invalidatePendingContext,
    cloudClient,
    getLastRetrievalTrace: () => lastRetrievalTrace,
    getLastCloudReadiness: () => lastCloudReadiness
  };
}
