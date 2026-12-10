/**
 * Socratest Sprint 07 (v7.0.0) — Fail-Closed Knowledge Intelligence UI Controller (§32–§38 + Pre-Merge Review §§5,6,7,9)
 *
 * Strictly enforces:
 *  - Fail-closed citation rendering: NEVER iterates unverified retrieval results or falls back to unverified URLs.
 *    Only admissible verified citations are rendered; citation failure invalidates dependent notes and strategies.
 *  - Accurate Primary Work vs Secondary Academic Reference (SEP) labeling everywhere.
 *  - Real Sprint 06.1 memory repository integration via `s06Memory.planAuthorizedCrossDialogueContext` & `getSnapshot()`.
 *  - Actual Knowledge-to-Dialogue strategy integration with SADE precedence (contradiction/correction > knowledge).
 *  - Preserves approved homepage design & Developer-Only Knowledge Lab (`?dev=1`).
 */

import {
  PHILOSOPHERS_CATALOG,
  SOURCE_REGISTRY,
  SOURCE_BY_ID,
  getSourcesByPhilosopher,
  getSourceCoverageSummary,
  PHILOSOPHICAL_KNOWLEDGE_UNITS,
  CORPUS_COVERAGE_GAPS,
  getDefaultKnowledgeIndex,
  retrievePhilosophicalKnowledge,
  runKnowledgeReasoningTurn,
  selectKnowledgeEnhancedSadeStrategy,
  sanitizeOutboundSocratestPayload,
  analyzePhilosophicalAffinitiesV2,
  verifyCitationSupport,
  scanExternalTextSecurity,
  CONCEPT_REGISTRY
} from "../knowledge/index.js";

function escHtml(str = "") {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(url = "") {
  const s = String(url || "").trim();
  return /^https:\/\//i.test(s) ? s : "";
}

/**
 * Extract strictly authorized personal memory items from the live Sprint 06.1 memory controller.
 * Final Merge Gate §2:
 *  - STRICTLY respects Sprint 06.1 retrieval planner abstention (NO arbitrary `.slice(0, 3)` fallback).
 *  - Preserves exact ownership, attribution, confirmation, revision, and consent metadata.
 *  - NEVER promotes `tentative` or unconfirmed memories to `confirmed`.
 */
export function resolveAuthorizedSprint06Memory(memoryController, { currentText = "", currentTopic = "", currentDialogueId = "", isFullLocalMode = false } = {}) {
  if (!memoryController || typeof memoryController.getSnapshot !== "function") {
    return {
      privacyPreferences: { usePriorMemoryInDialogues: false, sendPriorContextToLlm: false },
      authorizedItems: [],
      abstained: true,
      abstentionReason: "missing_memory_controller"
    };
  }

  try {
    const snap = memoryController.getSnapshot();
    const prefs = snap?.preferences || snap?.privacyPreferences || {};
    const modeOff = String(prefs.mode || "off").toLowerCase() === "off";
    const allowDialogue = !modeOff && prefs.usePriorMemoryInDialogues === true;
    const allowLlm = !isFullLocalMode &&
      typeof memoryController.canSendPriorContextToLlm === "function" &&
      memoryController.canSendPriorContextToLlm(isFullLocalMode);

    if (!allowDialogue) {
      return {
        privacyPreferences: { usePriorMemoryInDialogues: false, sendPriorContextToLlm: false },
        authorizedItems: [],
        abstained: true,
        abstentionReason: "dialogue_memory_consent_disabled"
      };
    }

    const allRecords = Array.isArray(snap?.memories)
      ? snap.memories
      : (Array.isArray(snap?.positions) ? snap.positions : []);

    // Strictly rely on Sprint 06.1's actual cross-dialogue planner; if it abstains or returns nothing, return [].
    if (typeof memoryController.planAuthorizedCrossDialogueContext !== "function") {
      return {
        privacyPreferences: { usePriorMemoryInDialogues: true, sendPriorContextToLlm: allowLlm },
        authorizedItems: [],
        abstained: true,
        abstentionReason: "missing_cross_dialogue_planner"
      };
    }

    const ctx = memoryController.planAuthorizedCrossDialogueContext({
      currentText,
      currentTopic,
      currentDialogueId,
      isFullLocalMode
    });

    if (!ctx || ctx.authorized !== true || ctx.trace?.abstained === true) {
      return {
        privacyPreferences: { usePriorMemoryInDialogues: true, sendPriorContextToLlm: allowLlm },
        authorizedItems: [],
        abstained: true,
        abstentionReason: ctx?.trace?.reason || "planner_abstained"
      };
    }

    let plannedItems = [];
    if (Array.isArray(ctx.retrievedItems) && ctx.retrievedItems.length > 0) {
      plannedItems = ctx.retrievedItems;
    } else if (Array.isArray(ctx.trace?.retrieved) && ctx.trace.retrieved.length > 0) {
      const idSet = new Set(ctx.trace.retrieved);
      plannedItems = allRecords.filter(r => r && idSet.has(r.memoryId || r.positionId || r.id));
    }

    if (plannedItems.length === 0) {
      return {
        privacyPreferences: { usePriorMemoryInDialogues: true, sendPriorContextToLlm: allowLlm },
        authorizedItems: [],
        abstained: true,
        abstentionReason: "planner_returned_empty"
      };
    }

    // Preserve exact confirmation/status/attribution/ownership/revision/consent metadata — NEVER promote tentative!
    const normalized = plannedItems
      .filter(item => item && typeof item === "object")
      .map(item => {
        const rawStatus = String(item.status || "").toLowerCase();
        const rawConf = String(item.confirmationStatus || "").toLowerCase();
        const isTentative =
          rawStatus === "tentative" ||
          rawConf === "tentative_user_statement" ||
          rawConf === "llm_tentative_unconfirmed" ||
          item.llmGeneratedOnly === true;
        const isExplicitlyConfirmed = !isTentative && (
          item.confirmed === true ||
          rawStatus === "confirmed" ||
          rawStatus === "active_confirmed" ||
          rawConf === "confirmed" ||
          rawConf === "user_confirmed" ||
          rawConf === "user_corrected_and_confirmed"
        );
        return {
          memoryId: item.memoryId || item.positionId || item.id,
          summaryTr: String(item.originalUserWording || item.position || item.normalizedInterpretation || item.effectiveText || item.textTr || item.text || item.summaryTr || "").trim(),
          confirmed: isExplicitlyConfirmed,
          confirmationStatus: item.confirmationStatus || (isExplicitlyConfirmed ? "user_confirmed" : "tentative_user_statement"),
          status: item.status || (isExplicitlyConfirmed ? "confirmed" : "tentative"),
          retracted: Boolean(item.retracted) || rawStatus === "retracted",
          deleted: Boolean(item.deleted) || rawStatus === "deleted",
          supersededBy: item.supersededBy || item.supersededByMemoryId || null,
          supersededByMemoryId: item.supersededByMemoryId || item.supersededBy || null,
          attribution: item.attribution || "self",
          ownerUserId: item.ownerUserId || null,
          accountScope: item.accountScope || "local_device",
          consentEventId: item.consentEventId || null,
          epistemicCategory: item.epistemicCategory || null,
          llmGeneratedOnly: Boolean(item.llmGeneratedOnly),
          revision: item.memoryRevision ?? item.revision ?? item.sourceRevision ?? 1,
          currentRevision: item.currentRevision ?? item.memoryRevision ?? item.revision ?? 1
        };
      })
      .filter(it => it.summaryTr.length > 0 && it.confirmed === true && !it.retracted && !it.deleted && !it.supersededBy);

    return {
      privacyPreferences: {
        usePriorMemoryInDialogues: true,
        sendPriorContextToLlm: allowLlm
      },
      authorizedItems: normalized,
      abstained: normalized.length === 0,
      abstentionReason: normalized.length === 0 ? "no_eligible_confirmed_items" : null
    };
  } catch (_) {
    return {
      privacyPreferences: { usePriorMemoryInDialogues: false, sendPriorContextToLlm: false },
      authorizedItems: [],
      abstained: true,
      abstentionReason: "memory_resolution_error"
    };
  }
}

function collectHistoricalMemoryTexts(memoryController) {
  if (!memoryController || typeof memoryController.getSnapshot !== "function") return [];
  try {
    const snap = memoryController.getSnapshot();
    const records = Array.isArray(snap?.memories)
      ? snap.memories
      : (Array.isArray(snap?.positions) ? snap.positions : []);
    const texts = [];
    for (const r of records) {
      if (!r || typeof r !== "object") continue;
      for (const field of [r.originalUserWording, r.position, r.normalizedInterpretation, r.effectiveText, r.summaryTr, r.text]) {
        if (typeof field === "string" && field.trim().length >= 8) {
          texts.push(field.trim());
        }
      }
    }
    return texts;
  } catch (_) {
    return [];
  }
}

export function createSprint07KnowledgeController(options = {}) {
  const checkDevMode = () => (typeof options.isDevMode === "function" ? Boolean(options.isDevMode()) : Boolean(options.isDevMode));
  const index = getDefaultKnowledgeIndex();
  const ontology = index.ontology;
  let lastKnowledgePlan = null;

  /**
   * Plan actual Knowledge-Enhanced SADE Strategy for the next dialogue turn (Pre-Merge Review §§6,7).
   * Integrates Sprint 06.1 memory repository + Sprint 07 verified knowledge + explicit precedence.
   */
  function planKnowledgeStrategyForTurn({
    statementText = "",
    baseStrategy = null,
    hasActiveContradiction = false,
    hasUserCorrection = false,
    memoryController = null,
    currentTopic = "",
    currentDialogueId = "",
    isFullLocalMode = false,
    previouslyAskedQuestions = [],
    recentScopeQuestions = []
  } = {}) {
    if (!statementText || !String(statementText).trim()) {
      lastKnowledgePlan = null;
      return null;
    }

    const memResolved = resolveAuthorizedSprint06Memory(memoryController, {
      currentText: statementText,
      currentTopic,
      currentDialogueId,
      isFullLocalMode
    });

    const plan = selectKnowledgeEnhancedSadeStrategy({
      baseStrategy,
      userStatement: statementText,
      hasActiveContradiction,
      hasUserCorrection,
      privacyPreferences: memResolved.privacyPreferences,
      personalMemoryItems: memResolved.authorizedItems,
      previouslyAskedQuestions,
      recentScopeQuestions,
      index
    });

    lastKnowledgePlan = plan;
    return plan;
  }

  /**
   * Build bounded external-only knowledgeContext payload for `/api/socratest` hybrid requests (§6, §14).
   * Returns null in full_local mode or when no admissible verified citations exist.
   */
  function buildHybridKnowledgePayload({ statementText = "", isFullLocalMode = false, existingTurn = null } = {}) {
    if (isFullLocalMode) return null;
    const turn = existingTurn || (statementText ? runKnowledgeReasoningTurn(statementText, { index, topK: 3 }) : null);
    if (!turn || turn.abstained || !turn.citations || turn.citations.length === 0) return null;
    return turn.boundedLlmKnowledgeContext || null;
  }

  /**
   * Fail-closed "Felsefi Bilgi Notları" ("Bu düşüncenin felsefedeki yeri") for the dialogue screen (§5).
   * ONLY renders admissible citations that passed `verifyCitationSupport`.
   * NEVER falls back to unverified retrieval items or raw source URLs.
   */
  function renderDialogueKnowledgeNotesHTML(statementText = "", precomputedTurn = null) {
    if (!precomputedTurn && (!statementText || !String(statementText).trim())) return "";
    const turn = precomputedTurn || runKnowledgeReasoningTurn(statementText, { index, topK: 3 });

    // Fail-closed gate: if abstained OR zero verified citations -> render NOTHING!
    const verifiedCitations = Array.isArray(turn?.citations)
      ? turn.citations.filter(c => c && c.verified === true)
      : [];
    if (turn.abstained || verifiedCitations.length === 0) return "";

    const notesHtml = verifiedCitations.slice(0, 3).map(cit => {
      const url = safeUrl(cit.canonicalUrl);
      const conceptChips = (cit.concepts || []).slice(0, 3).map(cid => {
        const c = ontology.getConcept(cid);
        const lbl = c?.labelTr || cid;
        return `<button type="button" class="s07-concept-chip px-2 py-0.5 rounded-full text-[11px] border transition-colors" data-s07-concept="${escHtml(cid)}" style="border-color: var(--gold-dim); color: var(--gold); background: rgba(201,168,76,0.06);">${escHtml(lbl)}</button>`;
      }).join(" ");

      const sourceBadge = cit.sourceType === "primary_philosophical_work"
        ? "Birincil Eser"
        : "İkincil Referans (SEP)";

      return `
        <div class="s07-verified-note p-3 rounded-xl border space-y-1.5" data-unit-id="${escHtml(cit.unitId)}" data-source-type="${escHtml(cit.sourceType)}" style="border-color: var(--border); background: rgba(255,255,255,0.02);">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="text-xs font-semibold" style="color: var(--gold);">${escHtml(cit.philosopherNameTr)} · ${escHtml(cit.philosophicalSchool)}</span>
            <span class="text-[10px] opacity-75">${escHtml(cit.workTitleTr)} · <em>${escHtml(sourceBadge)}</em></span>
          </div>
          <p class="text-xs leading-relaxed opacity-90">${escHtml(cit.statement)}</p>
          <div class="flex items-center justify-between gap-2 flex-wrap pt-1">
            <div class="flex flex-wrap gap-1">${conceptChips}</div>
            ${url ? `<a href="${escHtml(url)}" target="_blank" rel="noopener noreferrer" class="s07-source-link text-[11px] underline opacity-80 hover:opacity-100" style="color: var(--gold);">Kaynağı incele ↗</a>` : ""}
          </div>
        </div>
      `;
    }).join("");

    const conflictHtml = turn.conflictAnalysis?.hasConflicts && turn.conflictAnalysis.conflicts.length > 0
      ? `<div class="p-2.5 rounded-lg border text-[11px] leading-relaxed" style="border-color: rgba(201,168,76,0.35); background: rgba(201,168,76,0.06);">
          <strong style="color: var(--gold);">Felsefi Gerilim Notu:</strong> ${escHtml(turn.conflictAnalysis.conflicts[0].explanationTr)}
        </div>`
      : "";

    const disambigHtml = turn.retrieval?.profile?.disambiguationNotes?.[0]
      ? `<div class="text-[11px] opacity-80 italic">Kavram ayrımı: ${escHtml(turn.retrieval.profile.disambiguationNotes[0].noteTr)}</div>`
      : "";

    return `
      <details id="s07KnowledgeNotes" class="mt-3 rounded-xl border transition-all" style="border-color: var(--border); background: rgba(201,168,76,0.03);">
        <summary class="cursor-pointer select-none px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2" style="color: var(--gold);">
          <span>Bu düşüncenin felsefedeki yeri · Felsefi Bilgi Notları (${verifiedCitations.length})</span>
          <span class="text-[10px] opacity-70">Doğrulanmış kaynak özeti ▾</span>
        </summary>
        <div class="px-4 pb-4 pt-1 space-y-2.5">
          ${disambigHtml}
          ${notesHtml}
          ${conflictHtml}
          <div class="flex items-center justify-between gap-2 flex-wrap pt-1 border-t" style="border-color: var(--border);">
            <span class="text-[10px] opacity-65">Notlar dış felsefi kaynaklara dayalı özgün Türkçe özetlerdir; senin kişisel inancın olarak kaydedilmez.</span>
            <button type="button" class="s07-open-concepts text-[11px] underline" style="color: var(--gold);">Felsefi Kavram Keşfi</button>
          </div>
        </div>
      </details>
    `;
  }

  /**
   * Source-grounded Affinity V2 & Concept Discovery block for the Result / Philosophical Portrait screen (§5, §9).
   * Preserves structured user statement objects and separates primaryWorks vs secondaryReferences cleanly.
   */
  function renderResultKnowledgeEnrichmentHTML(userStatements = []) {
    const affV2 = analyzePhilosophicalAffinitiesV2(userStatements, { ontology, maxCards: 3 });
    if (!affV2.comparisons.length && !affV2.detectedConcepts.length) return "";

    const badgeMap = {
      aligned: { label: "Uyumlu Konum", bg: "rgba(52,211,153,0.12)", color: "#34d399" },
      contrasting: { label: "Karşıt Konum", bg: "rgba(248,113,113,0.12)", color: "#f87171" },
      partial_tension: { label: "Kısmi Gerilim", bg: "rgba(251,191,36,0.12)", color: "#fbbf24" },
      topic_mention_only: { label: "Kavram Teması", bg: "rgba(148,163,184,0.12)", color: "#94a3b8" }
    };

    const cardsHtml = affV2.comparisons.filter(c => c.anchorVerified === true).map(c => {
      const b = badgeMap[c.stanceRelation] || badgeMap.topic_mention_only;
      const primaryHtml = (c.primaryWorks || []).map(w => {
        const u = safeUrl(w.canonicalUrl);
        return u
          ? `<a href="${escHtml(u)}" target="_blank" rel="noopener noreferrer" class="underline hover:opacity-100 opacity-85" style="color: var(--gold);">${escHtml(w.titleTr)} (${escHtml(w.publicationDate)}) ↗</a>`
          : `<span>${escHtml(w.titleTr)}</span>`;
      }).join(" · ");

      const secondaryHtml = (c.secondaryReferences || []).map(w => {
        const u = safeUrl(w.canonicalUrl);
        return u
          ? `<a href="${escHtml(u)}" target="_blank" rel="noopener noreferrer" class="underline hover:opacity-100 opacity-85" style="color: var(--gold);">${escHtml(w.titleTr)} ↗</a>`
          : `<span>${escHtml(w.titleTr)}</span>`;
      }).join(" · ");

      return `
        <div class="s07-affinity-card p-4 rounded-xl border space-y-2" data-stance="${escHtml(c.stanceRelation)}" data-philosopher="${escHtml(c.philosopherId)}" style="border-color: var(--border); background: rgba(255,255,255,0.02);">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <div class="font-serif-display text-base font-semibold">${escHtml(c.philosopherNameTr)}</div>
              <div class="text-[11px] opacity-70">${escHtml(c.eraTr)} · ${escHtml(c.traditionTr)}</div>
            </div>
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-medium" style="background:${b.bg}; color:${b.color};">${escHtml(b.label)}</span>
          </div>
          <div class="text-xs font-medium" style="color: var(--gold);">${escHtml(c.affinityBandTr)}</div>
          <p class="text-xs leading-relaxed opacity-90">${escHtml(c.comparisonSummaryTr)}</p>
          ${primaryHtml ? `<div class="text-[11px] pt-1 opacity-80">Birincil Eser (Kamu Malı): ${primaryHtml}</div>` : ""}
          ${secondaryHtml ? `<div class="text-[11px] pt-0.5 opacity-75">İkincil Akademik Referans (SEP): ${secondaryHtml}</div>` : ""}
        </div>
      `;
    }).join("");

    const conceptButtons = affV2.detectedConcepts.slice(0, 6).map(c =>
      `<button type="button" class="s07-concept-chip px-2.5 py-1 rounded-full text-xs border transition-colors" data-s07-concept="${escHtml(c.conceptId)}" style="border-color: var(--gold-dim); color: var(--gold); background: rgba(201,168,76,0.06);">${escHtml(c.labelTr)}</button>`
    ).join(" ");

    return `
      <section id="s07ResultKnowledgeSection" class="mt-6 p-5 rounded-2xl border space-y-4" style="border-color: var(--border); background: var(--surface);">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div class="text-[10px] uppercase tracking-[0.16em] font-semibold" style="color: var(--gold);">Kaynak Destekli Felsefi Karşılaştırma</div>
            <h3 class="font-serif-display text-lg font-semibold mt-0.5">Felsefe Geleneğinde Konumun</h3>
          </div>
          <button type="button" class="s07-open-concepts px-3 py-1.5 rounded-lg border text-xs" style="border-color: var(--gold-dim); color: var(--gold);">Felsefi Kavram Keşfi</button>
        </div>
        <p class="text-xs opacity-75">${escHtml(affV2.epistemicDisclosureTr)}</p>
        <p id="s07ComparisonMethodNote" class="text-[11px] leading-relaxed opacity-80">Fark notu: Bu bölüm yanıtlarındaki kavram ve tezleri doğrudan tarihsel kaynak metinleriyle eşleştirir; aşağıdaki <strong>Düşünsel Yakınlıkların</strong> bölümü ise 6 eksenli genel profiline baktığı için iki listede farklı filozoflar öne çıkabilir.</p>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">${cardsHtml}</div>
        ${conceptButtons ? `<div class="pt-2 border-t flex items-center gap-2 flex-wrap" style="border-color: var(--border);"><span class="text-xs opacity-70">İlgili Kavramlar:</span> ${conceptButtons}</div>` : ""}
      </section>
    `;
  }

  /**
   * Verified works & secondary references HTML for `#philosopherModal` (§5).
   */
  function getPhilosopherVerifiedWorksHTML(philosopherId) {
    const phil = PHILOSOPHERS_CATALOG.find(p => p.philosopherId === philosopherId);
    if (!phil) return "";
    const sources = getSourcesByPhilosopher(philosopherId);
    const units = PHILOSOPHICAL_KNOWLEDGE_UNITS.filter(u => {
      if (u.philosopherId !== philosopherId) return false;
      const src = SOURCE_BY_ID[u.sourceId];
      if (!src) return false;
      return verifyCitationSupport({
        claimText: u.statement,
        sourceId: src.sourceId,
        passageId: u.passageId,
        unitId: u.unitId,
        claimedAuthor: u.attributedAuthor,
        claimedUrl: src.canonicalUrl,
        requireExactStructuredMatch: true
      }).verified;
    }).slice(0, 3);
    if (!sources.length && !units.length) return "";

    const worksHtml = sources.map(s => {
      const u = safeUrl(s.canonicalUrl);
      const label = s.sourceType === "primary_philosophical_work"
        ? "Birincil eser (kamu malı sürüm)"
        : "İkincil akademik ansiklopedi referansı (SEP)";
      return `<li class="text-xs leading-relaxed">
        <strong>${escHtml(s.titleTr)}</strong> (${escHtml(s.publicationDate)}) — ${escHtml(label)}
        ${u ? ` · <a href="${escHtml(u)}" target="_blank" rel="noopener noreferrer" class="underline" style="color: var(--gold);">Kaynak ↗</a>` : ""}
      </li>`;
    }).join("");

    const claimsHtml = units.map(u =>
      `<li class="text-xs leading-relaxed opacity-90">${escHtml(u.statement)} <span class="opacity-65">(${escHtml(u.chapter || u.pageOrLocation || "")})</span></li>`
    ).join("");

    return `
      <div class="mt-4 pt-4 border-t space-y-3" style="border-color: var(--border);">
        <div class="text-[11px] uppercase tracking-[0.14em] font-semibold" style="color: var(--gold);">Doğrulanmış Eserler & Kaynaklı Konumlar</div>
        ${phil.socratesDistinctionNote ? `<p class="text-xs italic opacity-85">${escHtml(phil.socratesDistinctionNote)}</p>` : ""}
        <ul class="list-disc pl-5 space-y-1">${worksHtml}</ul>
        ${claimsHtml ? `<div class="text-[11px] font-semibold opacity-80 pt-1">Seçili Kaynaklı Özetler:</div><ul class="list-disc pl-5 space-y-1">${claimsHtml}</ul>` : ""}
      </div>
    `;
  }

  /**
   * Ensure and open the "Felsefi Kavram Keşfi" modal (§33, fail-closed citations).
   */
  function openConceptDiscoveryModal(initialConceptId = "freedom") {
    if (typeof document === "undefined") return;
    let modal = document.getElementById("s07ConceptModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "s07ConceptModal";
      modal.className = "fixed inset-0 z-50 hidden flex items-center justify-center p-4";
      modal.style.background = "rgba(8, 10, 15, 0.78)";
      modal.innerHTML = `
        <div class="w-full max-w-3xl max-h-[85vh] rounded-2xl border flex flex-col overflow-hidden" style="background: var(--surface, #141820); border-color: var(--border, rgba(255,255,255,0.12)); color: var(--text, #f5f2eb);">
          <div class="px-5 py-4 border-b flex items-center justify-between gap-3" style="border-color: var(--border, rgba(255,255,255,0.12));">
            <div>
              <div class="text-[10px] uppercase tracking-[0.16em] font-semibold" style="color: var(--gold, #c9a84c);">Socratest · Felsefi Kavram Keşfi</div>
              <h2 class="font-serif-display text-xl font-bold">Kavramlar, Ayrımlar ve Doğrulanmış Kaynaklar</h2>
            </div>
            <button type="button" id="s07ConceptModalClose" class="px-3 py-1.5 rounded-lg border text-xs" style="border-color: var(--border);">Kapat ✕</button>
          </div>
          <div class="p-5 overflow-y-auto space-y-4">
            <div class="flex gap-2 flex-wrap">
              <input id="s07ConceptSearch" type="text" placeholder="Kavram ara (ör. özgürlük, ödev, adalet, belirlenimcilik)..." class="flex-1 min-w-[200px] px-3 py-2 rounded-lg border text-xs bg-transparent" style="border-color: var(--border);" />
            </div>
            <div id="s07ConceptChipsList" class="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto"></div>
            <div id="s07ConceptDetailBody" class="p-4 rounded-xl border space-y-3" style="border-color: var(--border); background: rgba(255,255,255,0.02);"></div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      modal.querySelector("#s07ConceptModalClose").addEventListener("click", () => modal.classList.add("hidden"));
      modal.addEventListener("click", e => { if (e.target === modal) modal.classList.add("hidden"); });
      modal.querySelector("#s07ConceptSearch").addEventListener("input", e => renderConceptList(e.target.value));
    }

    const validInitial = ontology.getConcept(initialConceptId) ? initialConceptId : (CONCEPT_REGISTRY[0]?.conceptId || "knowledge");

    function renderConceptList(filter = "") {
      const q = String(filter || "").toLocaleLowerCase("tr-TR").trim();
      const chipsEl = modal.querySelector("#s07ConceptChipsList");
      const matches = CONCEPT_REGISTRY.filter(c =>
        !q ||
        c.labelTr.toLocaleLowerCase("tr-TR").includes(q) ||
        c.labelEn.toLocaleLowerCase("en-US").includes(q) ||
        (c.synonymsTr || []).some(s => s.toLocaleLowerCase("tr-TR").includes(q))
      );
      chipsEl.innerHTML = matches.map(c =>
        `<button type="button" data-select-concept="${escHtml(c.conceptId)}" class="px-2.5 py-1 rounded-full text-[11px] border transition-colors" style="border-color: var(--gold-dim, rgba(201,168,76,0.4)); color: var(--gold, #c9a84c);">${escHtml(c.labelTr)}</button>`
      ).join("");
      chipsEl.querySelectorAll("[data-select-concept]").forEach(btn => {
        btn.addEventListener("click", () => renderConceptDetail(btn.getAttribute("data-select-concept")));
      });
    }

    function renderConceptDetail(cid) {
      const hood = ontology.getConceptNeighborhood(cid);
      const body = modal.querySelector("#s07ConceptDetailBody");
      if (!hood || !hood.concept) {
        body.innerHTML = `<p class="text-xs opacity-75">Kavram bulunamadı.</p>`;
        return;
      }
      const c = hood.concept;
      const relatedUnits = PHILOSOPHICAL_KNOWLEDGE_UNITS.filter(u => {
        if (!(u.concepts || []).includes(cid)) return false;
        const src = SOURCE_BY_ID[u.sourceId];
        if (!src) return false;
        return verifyCitationSupport({
          claimText: u.statement,
          sourceId: src.sourceId,
          passageId: u.passageId,
          unitId: u.unitId,
          claimedAuthor: u.attributedAuthor,
          claimedUrl: src.canonicalUrl,
          requireExactStructuredMatch: true
        }).verified;
      }).slice(0, 4);

      const distinctionsHtml = (hood.distinctions || []).map(d =>
        `<button type="button" data-jump-concept="${escHtml((d.peerId || d.id))}" class="px-2 py-0.5 rounded border text-[11px]" style="border-color: var(--gold-dim); color: var(--gold);">${escHtml((d.labelTr || d.label) || (d.peerId || d.id))}</button>`
      ).join(" ");
      const unitsHtml = relatedUnits.map(u => {
        const src = SOURCE_BY_ID[u.sourceId];
        const url = safeUrl(src?.canonicalUrl);
        const tag = src?.sourceType === "primary_philosophical_work" ? "Birincil Eser" : "SEP Referansı";
        return `<li class="text-xs leading-relaxed"><strong>${escHtml(u.attributedAuthor)}</strong> (${escHtml(src?.titleTr || u.sourceId)} · <em>${escHtml(tag)}</em>): ${escHtml(u.statement)} ${url ? `<a href="${escHtml(url)}" target="_blank" rel="noopener noreferrer" class="underline" style="color: var(--gold);">↗</a>` : ""}</li>`;
      }).join("");

      body.innerHTML = `
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <h3 class="font-serif-display text-lg font-bold" style="color: var(--gold);">${escHtml(c.labelTr)} <span class="text-xs font-normal opacity-65">(${escHtml(c.labelEn)})</span></h3>
          <span class="text-[11px] opacity-70">${escHtml(hood.familyLabelTr || c.family)}</span>
        </div>
        <p class="text-xs leading-relaxed">${escHtml(c.definitionTr)}</p>
        ${c.ambiguityNotesTr ? `<div class="p-2.5 rounded-lg border text-xs" style="border-color: rgba(201,168,76,0.35); background: rgba(201,168,76,0.06);"><strong>Kavramsal Ayrım:</strong> ${escHtml(c.ambiguityNotesTr)}</div>` : ""}
        ${distinctionsHtml ? `<div class="text-xs flex items-center gap-1.5 flex-wrap"><span class="opacity-75">Ayrıldığı Kavramlar:</span> ${distinctionsHtml}</div>` : ""}
        ${c.openQuestionTr ? `<div class="text-xs italic opacity-85">Açık Felsefi Soru: “${escHtml(c.openQuestionTr)}”</div>` : ""}
        ${unitsHtml ? `<div class="pt-2 border-t space-y-1" style="border-color: var(--border);"><div class="text-[11px] font-semibold opacity-80">Doğrulanmış Kaynaklardan Seçili Konumlar:</div><ul class="list-disc pl-5 space-y-1">${unitsHtml}</ul></div>` : ""}
      `;
      body.querySelectorAll("[data-jump-concept]").forEach(btn => {
        btn.addEventListener("click", () => renderConceptDetail(btn.getAttribute("data-jump-concept")));
      });
    }

    renderConceptList("");
    renderConceptDetail(validInitial);
    modal.classList.remove("hidden");
  }

  /**
   * Build interactive SVG + accessible text list for the Developer-Only Ontology Graph (§37–§38).
   */
  function renderOntologyGraphHTML(centerConceptId = "free_will") {
    const cid = ontology.getConcept(centerConceptId) ? centerConceptId : "free_will";
    const center = ontology.getConcept(cid);
    const directRels = ontology.getDirectRelations(cid) || [];
    const neighbors = directRels.slice(0, 10);

    const cx = 240, cy = 150, radius = 105;
    const svgEdges = [];
    const svgNodes = [];
    const textItems = [];

    neighbors.forEach((rel, i) => {
      const otherId = rel.sourceId === cid ? rel.targetId : rel.sourceId;
      const otherNode = ontology.nodes instanceof Map ? ontology.nodes.get(otherId) : null;
      const otherLabel = otherNode?.labelTr || otherNode?.name || otherNode?.titleTr || otherId;
      const angle = (2 * Math.PI * i) / Math.max(1, neighbors.length) - Math.PI / 2;
      const nx = Math.round(cx + radius * Math.cos(angle));
      const ny = Math.round(cy + radius * Math.sin(angle));
      const edgeColor = rel.relationType === "distinguishes_from" || rel.relationType === "opposes" || rel.relationType === "challenges"
        ? "#f87171"
        : "#c9a84c";

      svgEdges.push(`<line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="${edgeColor}" stroke-opacity="0.55" stroke-width="1.5" />`);
      svgNodes.push(`
        <g class="s07-graph-node" data-graph-concept="${escHtml(otherId)}" style="cursor:pointer;">
          <circle cx="${nx}" cy="${ny}" r="22" fill="#1b2230" stroke="${edgeColor}" stroke-width="1.5" />
          <text x="${nx}" y="${ny + 3}" text-anchor="middle" fill="#f5f2eb" font-size="9">${escHtml(String(otherLabel).slice(0, 12))}</text>
        </g>
      `);
      textItems.push(`<li class="text-xs"><strong>${escHtml(rel.sourceId)}</strong> — <code>${escHtml(rel.relationType)}</code> → <strong>${escHtml(rel.targetId)}</strong> <span class="opacity-65">(${escHtml(rel.provenance?.origin || "curated")})</span></li>`);
    });

    return `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="rounded-xl border p-3" style="border-color: var(--border); background: #0e121a;">
          <svg id="s07OntologySvg" viewBox="0 0 480 300" class="w-full h-64" role="img" aria-label="Felsefi ontoloji komşuluk grafı">
            ${svgEdges.join("")}
            <circle cx="${cx}" cy="${cy}" r="30" fill="#c9a84c" fill-opacity="0.2" stroke="#c9a84c" stroke-width="2" />
            <text x="${cx}" y="${cy + 3}" text-anchor="middle" fill="#f5f2eb" font-size="10" font-weight="bold">${escHtml(center?.labelTr || cid)}</text>
            ${svgNodes.join("")}
          </svg>
        </div>
        <div class="rounded-xl border p-3 overflow-y-auto max-h-72 space-y-2" style="border-color: var(--border);">
          <div class="text-xs font-semibold" style="color: var(--gold);">Erişilebilir İlişki Listesi (${directRels.length} doğrudan ilişki)</div>
          <p class="text-[11px] opacity-70">Not: <code>related_to</code> ve <code>associated_with</code> ilişkileri geçişli değildir ve mantıksal gerektirime yol açmaz.</p>
          <ul id="s07OntologyTextList" class="list-disc pl-5 space-y-1">${textItems.join("")}</ul>
        </div>
      </div>
    `;
  }

  /**
   * Developer-Only "Felsefi Bilgi Laboratuvarı" modal (§37–§38).
   */
  function openDevKnowledgeLabModal() {
    if (!checkDevMode() || typeof document === "undefined") return;
    let modal = document.getElementById("s07DevKnowledgeLabModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "s07DevKnowledgeLabModal";
      modal.className = "fixed inset-0 z-50 hidden flex items-center justify-center p-4";
      modal.style.background = "rgba(6, 8, 13, 0.84)";
      const manifest = index.toManifest();
      const cov = getSourceCoverageSummary();
      const conceptOptions = CONCEPT_REGISTRY.map(c =>
        `<option value="${escHtml(c.conceptId)}">${escHtml(c.labelTr)} (${escHtml(c.conceptId)})</option>`
      ).join("");

      modal.innerHTML = `
        <div class="w-full max-w-4xl max-h-[88vh] rounded-2xl border flex flex-col overflow-hidden" style="background: var(--surface, #141820); border-color: var(--gold-dim, rgba(201,168,76,0.4)); color: var(--text, #f5f2eb);">
          <div class="px-5 py-4 border-b flex items-center justify-between gap-3" style="border-color: var(--border);">
            <div>
              <div class="text-[10px] uppercase tracking-[0.18em] font-semibold" style="color: var(--gold);">Geliştirici Modu (?dev=1) · SADE v7.0.0</div>
              <h2 class="font-serif-display text-xl font-bold">Felsefi Bilgi Laboratuvarı & Ontoloji Grafı</h2>
            </div>
            <button type="button" id="s07DevLabClose" class="px-3 py-1.5 rounded-lg border text-xs" style="border-color: var(--border);">Kapat ✕</button>
          </div>
          <div class="p-5 overflow-y-auto space-y-5">
            <div class="grid grid-cols-2 md:grid-cols-5 gap-2 text-center text-xs">
              <div class="p-2.5 rounded-lg border" style="border-color: var(--border);"><div class="opacity-65">Filozof</div><div class="font-bold text-base" style="color:var(--gold);">${manifest.stats.indexedPhilosophers}</div></div>
              <div class="p-2.5 rounded-lg border" style="border-color: var(--border);"><div class="opacity-65">Birincil / İkincil</div><div class="font-bold text-base" style="color:var(--gold);">${cov.verifiedPrimarySources} / ${cov.secondaryAcademicSources}</div></div>
              <div class="p-2.5 rounded-lg border" style="border-color: var(--border);"><div class="opacity-65">Kavram</div><div class="font-bold text-base" style="color:var(--gold);">${manifest.stats.indexedConcepts}</div></div>
              <div class="p-2.5 rounded-lg border" style="border-color: var(--border);"><div class="opacity-65">Bilgi Birimi</div><div class="font-bold text-base" style="color:var(--gold);">${manifest.stats.totalUnits}</div></div>
              <div class="p-2.5 rounded-lg border" style="border-color: var(--border);"><div class="opacity-65">İndeks Hash</div><div class="font-mono text-[11px]" style="color:var(--gold);">${escHtml(manifest.indexHash)}</div></div>
            </div>

            <div class="p-4 rounded-xl border space-y-3" style="border-color: var(--border);">
              <div class="text-xs font-semibold" style="color: var(--gold);">1. Hibrit Bilgi Geri Getirme & Çekimserlik Hata Ayıklayıcı</div>
              <div class="flex gap-2 flex-wrap">
                <input id="s07DevQueryInput" type="text" value="Ahlaki ödev ile faydacılık arasındaki temel fark nedir?" class="flex-1 min-w-[220px] px-3 py-2 rounded-lg border text-xs bg-transparent" style="border-color: var(--border);" />
                <select id="s07DevModeSelect" class="px-2.5 py-2 rounded-lg border text-xs bg-transparent" style="border-color: var(--border);">
                  <option value="hybrid">Hibrit (BM25 + Ontoloji + Graf)</option>
                  <option value="lexical_only">Yalnızca Sözcüksel BM25</option>
                  <option value="ontology_only">Yalnızca Ontoloji</option>
                </select>
                <button type="button" id="s07DevRunQueryBtn" class="px-3.5 py-2 rounded-lg text-xs font-semibold" style="background: var(--gold); color: #111;">Sorgula</button>
              </div>
              <pre id="s07DevQueryOutput" class="text-[11px] font-mono p-3 rounded-lg overflow-x-auto max-h-48" style="background: #0b0e14; border: 1px solid var(--border);"></pre>
            </div>

            <div class="p-4 rounded-xl border space-y-3" style="border-color: var(--border);">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="text-xs font-semibold" style="color: var(--gold);">2. Etkileşimli Ontoloji Grafı & Erişilebilir Liste</div>
                <select id="s07DevConceptSelect" class="px-2.5 py-1.5 rounded-lg border text-xs bg-transparent" style="border-color: var(--border);">${conceptOptions}</select>
              </div>
              <div id="s07DevOntologyGraphMount"></div>
            </div>

            <div class="p-4 rounded-xl border space-y-2 text-xs" style="border-color: var(--border);">
              <div class="font-semibold" style="color: var(--gold);">3. Kapsam Boşlukları & Mimari Şeffaflık</div>
              <p class="opacity-85">${escHtml(manifest.architecture.disclosureTr)}</p>
              <ul class="list-disc pl-5 space-y-1 opacity-80">
                ${(CORPUS_COVERAGE_GAPS || []).map(g => `<li>${escHtml(typeof g === "string" ? g : (g.descriptionTr || g.areaTr || JSON.stringify(g)))}</li>`).join("")}
              </ul>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      modal.querySelector("#s07DevLabClose").addEventListener("click", () => modal.classList.add("hidden"));
      modal.addEventListener("click", e => { if (e.target === modal) modal.classList.add("hidden"); });

      const runQuery = () => {
        const q = modal.querySelector("#s07DevQueryInput").value;
        const m = modal.querySelector("#s07DevModeSelect").value;
        const sec = scanExternalTextSecurity(q);
        const turn = runKnowledgeReasoningTurn(q, { index, mode: m, topK: 4 });
        modal.querySelector("#s07DevQueryOutput").textContent = JSON.stringify({
          securitySafe: sec.safe,
          abstained: turn.abstained,
          strategyId: turn.strategySelection.strategy.id,
          socraticQuestionTr: turn.socraticQuestionTr,
          conflicts: turn.conflictAnalysis.conflictCount,
          admissibleCitations: turn.citations.length,
          rejectedCitations: turn.rejectedCitations.length,
          traceHash: turn.strategyTrace.traceHash,
          results: turn.citations.map(c => ({
            unitId: c.unitId,
            philosopher: c.philosopherNameTr,
            sourceType: c.sourceType,
            source: c.workTitleTr
          }))
        }, null, 2);
      };

      const mountGraph = (cid) => {
        const mount = modal.querySelector("#s07DevOntologyGraphMount");
        mount.innerHTML = renderOntologyGraphHTML(cid);
        mount.querySelectorAll("[data-graph-concept]").forEach(el => {
          el.addEventListener("click", () => {
            const nextId = el.getAttribute("data-graph-concept");
            if (ontology.getConcept(nextId)) {
              modal.querySelector("#s07DevConceptSelect").value = nextId;
              mountGraph(nextId);
            }
          });
        });
      };

      modal.querySelector("#s07DevRunQueryBtn").addEventListener("click", runQuery);
      modal.querySelector("#s07DevConceptSelect").addEventListener("change", e => mountGraph(e.target.value));
      modal.querySelector("#s07DevConceptSelect").value = "free_will";
      runQuery();
      mountGraph("free_will");
    }
    modal.classList.remove("hidden");
  }

  /**
   * Bind delegated click handlers on document for concept chips & Concept Discovery buttons.
   */
  function bindGlobalHandlers() {
    if (typeof document === "undefined" || document.__s07Bound) return;
    document.__s07Bound = true;
    document.addEventListener("click", e => {
      const chip = e.target.closest?.("[data-s07-concept]");
      if (chip) {
        e.preventDefault();
        openConceptDiscoveryModal(chip.getAttribute("data-s07-concept"));
        return;
      }
      const openBtn = e.target.closest?.(".s07-open-concepts");
      if (openBtn) {
        e.preventDefault();
        openConceptDiscoveryModal("free_will");
        return;
      }
      const devBtn = e.target.closest?.("#s07OpenDevKnowledgeLabBtn");
      if (devBtn && checkDevMode()) {
        e.preventDefault();
        openDevKnowledgeLabModal();
      }
    });
  }

  return {
    get isDevMode() { return checkDevMode(); },
    get lastKnowledgePlan() { return lastKnowledgePlan; },
    index,
    ontology,
    planKnowledgeStrategyForTurn,
    buildHybridKnowledgePayload,
    sanitizeOutboundPayload: (payload, { allowHistoricalMemoryToLlm = false, memoryController = null, activeConfirmedMemoryIds = null, memoryRevisionChanged = false } = {}) =>
      sanitizeOutboundSocratestPayload(payload, {
        allowHistoricalMemoryToLlm: allowHistoricalMemoryToLlm === true,
        historicalMemoryTexts: collectHistoricalMemoryTexts(memoryController),
        activeConfirmedMemoryIds,
        memoryRevisionChanged: memoryRevisionChanged === true
      }),
    renderDialogueKnowledgeNotesHTML,
    renderResultKnowledgeEnrichmentHTML,
    getPhilosopherVerifiedWorksHTML,
    openConceptDiscoveryModal,
    openDevKnowledgeLabModal,
    bindGlobalHandlers,
    retrieve: (q, opts) => retrievePhilosophicalKnowledge(q, { index, ...opts }),
    reason: (q, opts) => runKnowledgeReasoningTurn(q, { index, ...opts }),
    affinitiesV2: (stmts, opts) => analyzePhilosophicalAffinitiesV2(stmts, { ontology, ...opts }),
    verifyCitation: (args) => verifyCitationSupport(args),
    getSourceCoverageSummary
  };
}
