/**
 * Socratest Sprint 06 — High-Level Philosophical Memory Repository (§5, §10, §13, §21, §26)
 *
 * Orchestrates consent-gated persistence, temporal belief revision, user confirmation/correction/retraction,
 * deletion propagation, legacy archive import with rollback, retrieval, journey, evolution, and export.
 */
import { LocalMemoryAdapter, createEmptyMemoryStore } from "./local-memory-adapter.js";
import { updateMemoryPreferences, revokeMemoryUse, canPersistEpisodic, canPersistSemantic } from "./memory-consent.js";
import { buildEpisodicMemoryFromDialogue, previewLegacyArchiveMigration } from "./episodic-memory.js";
import { extractSemanticMemoriesFromDialogue, confirmSemanticMemory, correctSemanticMemory, retractSemanticMemory } from "./semantic-memory.js";
import { applyTemporalBeliefUpdate } from "./temporal-beliefs.js";
import { buildPersonalPhilosophicalGraph } from "./memory-graph.js";
import { retrieveRelevantMemories } from "./memory-retrieval.js";
import { selectMemoryGroundedStrategy } from "./cross-dialogue-reasoning.js";
import { buildPhilosophicalJourney } from "./philosophical-journey.js";
import { buildPhilosophicalEvolution, buildLongitudinalPortrait } from "./philosophical-evolution.js";
import { buildAuthorizedMemoryExport } from "./memory-export.js";
import { createEpisodicMemoryRecord } from "./memory-model.js";
import { evaluateMemoryEligibility } from "./memory-eligibility.js";

export class PhilosophicalMemoryRepository {
  constructor(options = {}) {
    this.accountScope = options.accountScope || "local_device";
    this.adapter = options.adapter || new LocalMemoryAdapter({
      storage: options.storage,
      storageKey: options.storageKey,
      accountScope: this.accountScope
    });
  }

  getState() {
    return this.adapter.load();
  }

  getPreferences() {
    return this.adapter.load().preferences;
  }

  setPreferences(patch = {}) {
    const store = this.adapter.load();
    const { preferences, consentEvent } = updateMemoryPreferences(store.preferences, patch, this.accountScope);
    store.preferences = preferences;
    store.consentEvents.push(consentEvent);
    this.adapter.save(store);
    return { preferences, consentEvent };
  }

  revokeConsent() {
    const store = this.adapter.load();
    const { preferences, consentEvent } = revokeMemoryUse(store.preferences, this.accountScope);
    store.preferences = preferences;
    store.consentEvents.push(consentEvent);
    this.adapter.save(store);
    return { preferences, consentEvent };
  }

  /**
   * Persists a completed dialogue into authorized episodic & semantic memory with temporal revision tracking.
   */
  recordCompletedDialogue(dialogueInput = {}) {
    const store = this.adapter.load();
    const prefs = store.preferences;

    if (!canPersistEpisodic(prefs) && !canPersistSemantic(prefs)) {
      return {
        saved: false,
        reason: "memory_disabled_or_not_consented",
        dialogue: null,
        acceptedMemories: [],
        rejectedMemories: [],
        revisions: []
      };
    }

    let savedDialogue = null;
    if (canPersistEpisodic(prefs)) {
      const ep = buildEpisodicMemoryFromDialogue(dialogueInput, prefs, this.accountScope);
      if (ep.authorized && ep.record) {
        const existingIdx = store.dialogues.findIndex(d => d.dialogueId === ep.record.dialogueId);
        if (existingIdx >= 0) store.dialogues[existingIdx] = ep.record;
        else store.dialogues.push(ep.record);
        savedDialogue = ep.record;
      }
    }

    const acceptedMemories = [];
    const rejectedMemories = [];
    const newRevisions = [];

    if (canPersistSemantic(prefs)) {
      const sem = extractSemanticMemoriesFromDialogue(dialogueInput, prefs, this.accountScope);
      rejectedMemories.push(...sem.rejected);

      for (const mem of sem.accepted) {
        // Idempotent check by idempotencyKey
        if (mem.idempotencyKey && store.memories.some(m => m.idempotencyKey === mem.idempotencyKey && m.status !== "deleted")) {
          continue;
        }
        const updated = applyTemporalBeliefUpdate(store.memories, mem);
        store.memories = updated.memories;
        store.revisions.push(...updated.revisions);
        newRevisions.push(...updated.revisions);
        acceptedMemories.push(mem);
      }
    }

    this.adapter.save(store);
    return {
      saved: true,
      dialogue: savedDialogue,
      acceptedMemories,
      rejectedMemories,
      revisions: newRevisions
    };
  }

  confirmPosition(memoryId) {
    const store = this.adapter.load();
    const idx = store.memories.findIndex(m => m.memoryId === memoryId && m.accountScope === this.accountScope);
    if (idx < 0) return { ok: false, reason: "not_found" };
    const res = confirmSemanticMemory(store.memories[idx]);
    if (!res.ok) return res;
    store.memories[idx] = res.record;
    this.adapter.save(store);
    return res;
  }

  correctPosition(memoryId, correctedText, newContext = null) {
    const store = this.adapter.load();
    const idx = store.memories.findIndex(m => m.memoryId === memoryId && m.accountScope === this.accountScope);
    if (idx < 0) return { ok: false, reason: "not_found" };
    const res = correctSemanticMemory(store.memories[idx], correctedText, newContext);
    if (!res.ok) return res;
    store.memories[idx] = res.record;
    this.adapter.save(store);
    return res;
  }

  retractPosition(memoryId, reason = "user_retracted") {
    const store = this.adapter.load();
    const idx = store.memories.findIndex(m => m.memoryId === memoryId && m.accountScope === this.accountScope);
    if (idx < 0) return { ok: false, reason: "not_found" };
    const res = retractSemanticMemory(store.memories[idx], reason);
    if (!res.ok) return res;
    store.memories[idx] = res.record;
    this.adapter.save(store);
    return res;
  }

  /**
   * §26 Deletion propagation: removes the memory and any dependent revision references.
   */
  deletePosition(memoryId) {
    const store = this.adapter.load();
    const before = store.memories.length;
    store.memories = store.memories.filter(m => !(m.memoryId === memoryId && m.accountScope === this.accountScope));
    store.revisions = store.revisions.filter(r => r.priorMemoryId !== memoryId && r.nextMemoryId !== memoryId);
    this.adapter.save(store);
    return { deleted: store.memories.length < before, memoryId };
  }

  deleteDialogue(dialogueId) {
    const store = this.adapter.load();
    const removedMemIds = new Set(
      store.memories.filter(m => m.originatingDialogueId === dialogueId && m.accountScope === this.accountScope).map(m => m.memoryId)
    );
    store.dialogues = store.dialogues.filter(d => !(d.dialogueId === dialogueId && d.accountScope === this.accountScope));
    store.memories = store.memories.filter(m => !removedMemIds.has(m.memoryId));
    store.revisions = store.revisions.filter(r => !removedMemIds.has(r.priorMemoryId) && !removedMemIds.has(r.nextMemoryId));
    this.adapter.save(store);
    return { deleted: true, dialogueId, removedMemoryCount: removedMemIds.size };
  }

  deleteAllMemory() {
    const store = this.adapter.load();
    const empty = createEmptyMemoryStore(this.accountScope);
    empty.preferences = store.preferences;
    this.adapter.save(empty);
    return { deletedAll: true };
  }

  /**
   * §21 Backward-Compatible Legacy Archive Import with idempotency and rollback on partial failure.
   */
  previewLegacyImport(legacyEntries = []) {
    const store = this.adapter.load();
    const existingIds = new Set(store.dialogues.map(d => d.dialogueId));
    return previewLegacyArchiveMigration(legacyEntries, existingIds);
  }

  importLegacyArchive(legacyEntries = [], options = {}) {
    const store = this.adapter.load();
    const snapshot = JSON.stringify(store);
    const selectedIds = Array.isArray(options.selectedDialogueIds) ? new Set(options.selectedDialogueIds) : null;
    const importPositions = options.importPositions !== false;

    let importedDialogues = 0;
    let importedPositions = 0;
    let skippedDuplicates = 0;

    try {
      for (let i = 0; i < (legacyEntries || []).length; i++) {
        const entry = legacyEntries[i];
        if (options.simulateFailureAtIndex === i) {
          throw new Error("simulated_partial_migration_failure");
        }
        if (!entry || typeof entry !== "object") continue;

        const dialogueId = String(entry.dialogueId || entry.id || `legacy_${i + 1}`);
        if (selectedIds && !selectedIds.has(dialogueId)) continue;

        const idemKey = `legacy_import:${dialogueId}`;
        if (store.importedIdempotencyKeys.includes(idemKey) || store.dialogues.some(d => d.dialogueId === dialogueId)) {
          skippedDuplicates++;
          continue;
        }

        const epRecord = createEpisodicMemoryRecord({
          dialogueId,
          accountScope: this.accountScope,
          date: entry.date || entry.createdAt || new Date().toISOString(),
          topic: entry.domain || entry.topic || "Geçmiş Felsefi Diyalog",
          summaryTr: entry.portrait?.portraitSummary || entry.summary || "",
          unresolvedQuestions: (entry.portrait?.unresolvedIssues || []).map(u => u.textTr).filter(Boolean),
          parentDialogueId: entry.parentDialogueId || null,
          originatingQuestionText: entry.originatingQuestionText || null,
          fullTranscriptIncluded: false,
          sourceOrigin: "legacy_local_archive_import",
          idempotencyKey: idemKey
        });
        store.dialogues.push(epRecord);
        store.importedIdempotencyKeys.push(idemKey);
        importedDialogues++;

        if (importPositions && entry.portrait && Array.isArray(entry.portrait.confirmedPositions)) {
          for (const pos of entry.portrait.confirmedPositions) {
            // §21: Never manufacture missing historical confirmation status; keep imported legacy items tentative!
            const evalRes = evaluateMemoryEligibility({
              originatingDialogueId: dialogueId,
              supportingStatementIds: pos.supportingStatementIds || pos.evidenceIds || [`legacy_${dialogueId}`],
              originalUserWording: pos.supportingQuote || pos.textTr,
              normalizedInterpretation: pos.textTr,
              position: pos.textTr,
              context: pos.relevantContext || "genel",
              attribution: pos.attribution || "self",
              explicitConfirmation: false,
              confirmationStatus: "tentative_legacy_import",
              createdAt: entry.date || entry.createdAt
            }, {
              accountScope: this.accountScope,
              dialogueId
            });
            if (evalRes.eligible && evalRes.record) {
              evalRes.record.status = "tentative";
              evalRes.record.confirmationStatus = "tentative_legacy_import";
              store.memories.push(evalRes.record);
              importedPositions++;
            }
          }
        }
      }

      this.adapter.save(store);
      return {
        ok: true,
        rolledBack: false,
        importedDialogues,
        importedPositions,
        skippedDuplicates
      };
    } catch (err) {
      // Atomic rollback on partial failure (§21)
      this.adapter.save(JSON.parse(snapshot));
      return {
        ok: false,
        rolledBack: true,
        error: err.message,
        importedDialogues: 0,
        importedPositions: 0,
        skippedDuplicates: 0
      };
    }
  }

  retrieve({ currentText = "", currentTopic = "", currentContext = "genel", currentDialogueId = null, originatingQuestionText = "", sessionAllowMemory = null, maxResults = 3 } = {}) {
    const store = this.adapter.load();
    return retrieveRelevantMemories({
      memories: store.memories,
      currentText,
      currentTopic,
      currentContext,
      currentDialogueId,
      originatingQuestionText,
      accountScope: this.accountScope,
      preferences: store.preferences,
      sessionAllowMemory,
      maxResults
    });
  }

  planMemoryStrategy(params = {}) {
    const store = this.adapter.load();
    return selectMemoryGroundedStrategy({
      ...params,
      memories: store.memories,
      accountScope: this.accountScope,
      preferences: store.preferences
    });
  }

  getJourney() {
    const store = this.adapter.load();
    return buildPhilosophicalJourney({ dialogues: store.dialogues, memories: store.memories });
  }

  getEvolution() {
    const store = this.adapter.load();
    return buildPhilosophicalEvolution({ dialogues: store.dialogues, memories: store.memories, revisions: store.revisions });
  }

  getLongitudinalPortrait() {
    const store = this.adapter.load();
    return buildLongitudinalPortrait({ dialogues: store.dialogues, memories: store.memories, revisions: store.revisions });
  }

  getGraph() {
    const store = this.adapter.load();
    return buildPersonalPhilosophicalGraph({ dialogues: store.dialogues, memories: store.memories, revisions: store.revisions });
  }

  exportData() {
    const store = this.adapter.load();
    return buildAuthorizedMemoryExport({
      accountScope: this.accountScope,
      preferences: store.preferences,
      dialogues: store.dialogues,
      memories: store.memories,
      revisions: store.revisions,
      consentEvents: store.consentEvents
    });
  }
}
