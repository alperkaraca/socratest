/**
 * Socratest Sprint 06 — Server-Side Cloudflare D1 Memory Repository (§7, §9, §33)
 *
 * Security & Integrity Rules:
 * - 100% parameterized prepared statements (NEVER concatenate untrusted input into SQL).
 * - Every query explicitly filters by server-derived `accountId`.
 * - Full dialogue transcripts are NEVER persisted unless `saveFullTranscripts === true`.
 * - Optimistic revision locking on position updates (`AND memory_revision = ?`).
 * - Atomic deletion propagation and deletion job audit trail.
 */
import { createDefaultMemoryPreferences, updateMemoryPreferences } from "../memory/memory-consent.js";
import { buildPhilosophicalJourney } from "../memory/philosophical-journey.js";
import { buildPhilosophicalEvolution, buildLongitudinalPortrait } from "../memory/philosophical-evolution.js";
import { retrieveRelevantMemories } from "../memory/memory-retrieval.js";
import { buildAuthorizedMemoryExport } from "../memory/memory-export.js";
import { evaluateMemoryEligibility } from "../memory/memory-eligibility.js";
import { validateMemoryRecord } from "../memory/memory-validation.js";
import { applyTemporalBeliefUpdate } from "../memory/temporal-beliefs.js";
import { generateMemoryId } from "../memory/memory-model.js";

function mapDbRowToMemory(row) {
  if (!row) return null;
  return {
    memoryId: row.memory_id,
    accountScope: row.account_id,
    originatingDialogueId: row.originating_dialogue_id,
    originalUserWording: row.original_user_wording,
    normalizedInterpretation: row.normalized_interpretation,
    concept: row.concept,
    concepts: JSON.parse(row.concepts_json || "[]"),
    position: row.position_text,
    context: row.context_scope,
    epistemicCategory: row.epistemic_category,
    attribution: row.attribution,
    confirmationStatus: row.confirmation_status,
    revisionStatus: row.revision_status,
    status: row.status,
    reasoningRevision: row.reasoning_revision,
    memoryRevision: row.memory_revision,
    consentEventId: row.consent_event_id,
    supersedesMemoryId: row.supersedes_memory_id,
    supersededByMemoryId: row.superseded_by_memory_id,
    validFrom: row.valid_from,
    recordedAt: row.recorded_at,
    lastReaffirmedAt: row.last_reaffirmed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    supportingStatementIds: []
  };
}

function mapDbRowToDialogue(row) {
  if (!row) return null;
  return {
    dialogueId: row.dialogue_id,
    accountScope: row.account_id,
    date: row.date,
    topic: row.topic,
    summaryTr: row.summary_tr,
    relevantUserStatements: JSON.parse(row.relevant_statements_json || "[]"),
    unresolvedQuestions: JSON.parse(row.unresolved_questions_json || "[]"),
    concepts: JSON.parse(row.concepts_json || "[]"),
    parentDialogueId: row.parent_dialogue_id,
    originatingQuestionId: row.originating_question_id,
    originatingQuestionText: row.originating_question_text,
    fullTranscriptIncluded: Boolean(row.full_transcript_included),
    consentEventId: row.consent_event_id,
    reasoningRevision: row.reasoning_revision,
    status: row.status,
    sourceOrigin: row.source_origin
  };
}

export class D1MemoryRepository {
  constructor(db) {
    if (!db || typeof db.prepare !== "function") {
      throw new Error("Valid D1-compatible database binding is required");
    }
    this.db = db;
  }

  async getSettings(accountId) {
    const row = await this.db.prepare(
      `SELECT * FROM memory_preferences WHERE account_id = ? LIMIT 1`
    ).bind(accountId).first();

    if (!row) {
      return createDefaultMemoryPreferences({ mode: "off" });
    }
    return createDefaultMemoryPreferences({
      mode: row.mode,
      saveDialogueSummaries: Boolean(row.save_dialogue_summaries),
      savePhilosophicalPositions: Boolean(row.save_philosophical_positions),
      saveFullTranscripts: Boolean(row.save_full_transcripts),
      usePriorMemoryInDialogues: Boolean(row.use_prior_memory_in_dialogues),
      sendPriorContextToLlm: Boolean(row.send_prior_context_to_llm),
      syncAcrossDevices: Boolean(row.sync_across_devices),
      latestConsentEventId: row.latest_consent_event_id,
      updatedAt: row.updated_at
    });
  }

  async updateSettings(accountId, patch = {}) {
    const current = await this.getSettings(accountId);
    const { preferences, consentEvent } = updateMemoryPreferences(current, patch, accountId);

    await this.db.batch([
      this.db.prepare(
        `INSERT INTO consent_events (consent_event_id, account_id, action, mode, snapshot_json, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(
        consentEvent.consentEventId,
        accountId,
        consentEvent.action,
        consentEvent.mode,
        JSON.stringify(consentEvent.snapshot),
        consentEvent.recordedAt
      ),
      this.db.prepare(
        `INSERT INTO memory_preferences (
          account_id, mode, save_dialogue_summaries, save_philosophical_positions,
          save_full_transcripts, use_prior_memory_in_dialogues, send_prior_context_to_llm,
          sync_across_devices, latest_consent_event_id, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id) DO UPDATE SET
          mode = excluded.mode,
          save_dialogue_summaries = excluded.save_dialogue_summaries,
          save_philosophical_positions = excluded.save_philosophical_positions,
          save_full_transcripts = excluded.save_full_transcripts,
          use_prior_memory_in_dialogues = excluded.use_prior_memory_in_dialogues,
          send_prior_context_to_llm = excluded.send_prior_context_to_llm,
          sync_across_devices = excluded.sync_across_devices,
          latest_consent_event_id = excluded.latest_consent_event_id,
          updated_at = excluded.updated_at`
      ).bind(
        accountId,
        preferences.mode,
        preferences.saveDialogueSummaries ? 1 : 0,
        preferences.savePhilosophicalPositions ? 1 : 0,
        preferences.saveFullTranscripts ? 1 : 0,
        preferences.usePriorMemoryInDialogues ? 1 : 0,
        preferences.sendPriorContextToLlm ? 1 : 0,
        preferences.syncAcrossDevices ? 1 : 0,
        consentEvent.consentEventId,
        preferences.updatedAt
      )
    ]);

    return { preferences, consentEvent };
  }

  async listDialogues(accountId, { limit = 50, offset = 0 } = {}) {
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const res = await this.db.prepare(
      `SELECT * FROM dialogues WHERE account_id = ? AND status = 'active'
       ORDER BY date DESC LIMIT ? OFFSET ?`
    ).bind(accountId, safeLimit, safeOffset).all();
    return (res.results || []).map(mapDbRowToDialogue);
  }

  async saveDialogue(accountId, input = {}, idempotencyKey = null) {
    const prefs = await this.getSettings(accountId);
    if (prefs.mode === "off" || !prefs.saveDialogueSummaries) {
      return { ok: false, status: 403, error: "consent_required_for_dialogue_storage" };
    }

    const dialogueId = String(input.dialogueId || generateMemoryId("dlg"));
    const idem = idempotencyKey || input.idempotencyKey || `ep_${dialogueId}`;

    // Idempotent check
    const existing = await this.db.prepare(
      `SELECT * FROM dialogues WHERE account_id = ? AND (idempotency_key = ? OR dialogue_id = ?) LIMIT 1`
    ).bind(accountId, idem, dialogueId).first();
    if (existing) {
      return { ok: true, idempotentHit: true, dialogue: mapDbRowToDialogue(existing) };
    }

    const now = new Date().toISOString();
    const includeTranscript = Boolean(prefs.saveFullTranscripts && Array.isArray(input.transcript) && input.transcript.length > 0);
    const statements = [
      this.db.prepare(
        `INSERT INTO dialogues (
          dialogue_id, account_id, date, topic, summary_tr,
          relevant_statements_json, unresolved_questions_json, concepts_json,
          parent_dialogue_id, originating_question_id, originating_question_text,
          full_transcript_included, consent_event_id, reasoning_revision,
          status, source_origin, idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
      ).bind(
        dialogueId,
        accountId,
        input.date || now,
        String(input.topic || "Felsefi Sorgulama").slice(0, 200),
        String(input.summaryTr || "").slice(0, 2000),
        JSON.stringify(Array.isArray(input.relevantUserStatements) ? input.relevantUserStatements : []),
        JSON.stringify(Array.isArray(input.unresolvedQuestions) ? input.unresolvedQuestions : []),
        JSON.stringify(Array.isArray(input.concepts) ? input.concepts : []),
        input.parentDialogueId || null,
        input.originatingQuestionId || null,
        input.originatingQuestionText || null,
        includeTranscript ? 1 : 0,
        prefs.latestConsentEventId || null,
        Number(input.reasoningRevision) || 1,
        input.sourceOrigin || "socratest_v6",
        idem,
        now,
        now
      )
    ];

    if (includeTranscript) {
      input.transcript.slice(0, 40).forEach((t, idx) => {
        statements.push(
          this.db.prepare(
            `INSERT INTO dialogue_turns (turn_id, dialogue_id, account_id, turn_index, stage_label, question_text, user_text, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            `${dialogueId}_t_${idx + 1}`,
            dialogueId,
            accountId,
            idx + 1,
            String(t.stageLabel || ""),
            String(t.question || ""),
            String(t.rawText || t.userText || t.chosenLabel || ""),
            now
          )
        );
      });
    }

    await this.db.batch(statements);
    const saved = await this.db.prepare(
      `SELECT * FROM dialogues WHERE account_id = ? AND dialogue_id = ? LIMIT 1`
    ).bind(accountId, dialogueId).first();
    return { ok: true, idempotentHit: false, dialogue: mapDbRowToDialogue(saved) };
  }

  async listPositions(accountId, { limit = 100, offset = 0, includeInactive = false } = {}) {
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 100));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const sql = includeInactive
      ? `SELECT * FROM memory_records WHERE account_id = ? AND status != 'deleted' ORDER BY created_at DESC LIMIT ? OFFSET ?`
      : `SELECT * FROM memory_records WHERE account_id = ? AND status IN ('confirmed', 'tentative') ORDER BY created_at DESC LIMIT ? OFFSET ?`;
    const res = await this.db.prepare(sql).bind(accountId, safeLimit, safeOffset).all();
    return (res.results || []).map(mapDbRowToMemory);
  }

  async createPosition(accountId, candidate = {}, idempotencyKey = null) {
    const prefs = await this.getSettings(accountId);
    const evalRes = evaluateMemoryEligibility(candidate, {
      preferences: prefs,
      accountScope: accountId,
      dialogueId: candidate.originatingDialogueId || "dlg_manual"
    });
    if (!evalRes.eligible || !evalRes.record) {
      return { ok: false, status: 422, error: "memory_not_eligible", reasons: evalRes.reasons };
    }
    const val = validateMemoryRecord(evalRes.record);
    if (!val.valid) {
      return { ok: false, status: 422, error: "memory_validation_failed", reasons: val.errors };
    }

    const rec = evalRes.record;
    const idem = idempotencyKey || rec.idempotencyKey || `${rec.originatingDialogueId}:${rec.memoryId}`;
    const existing = await this.db.prepare(
      `SELECT * FROM memory_records WHERE account_id = ? AND idempotency_key = ? LIMIT 1`
    ).bind(accountId, idem).first();
    if (existing) {
      return { ok: true, idempotentHit: true, position: mapDbRowToMemory(existing), revisions: [] };
    }

    // Check temporal belief update against existing active positions for this account
    const currentPositions = await this.listPositions(accountId, { limit: 200, includeInactive: false });
    const tempUpdate = applyTemporalBeliefUpdate(currentPositions, rec);

    const stmts = [
      this.db.prepare(
        `INSERT INTO memory_records (
          memory_id, account_id, originating_dialogue_id, original_user_wording,
          normalized_interpretation, concept, concepts_json, position_text, context_scope,
          epistemic_category, attribution, confirmation_status, revision_status, status,
          reasoning_revision, memory_revision, consent_event_id, supersedes_memory_id,
          superseded_by_memory_id, valid_from, recorded_at, last_reaffirmed_at,
          idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        rec.memoryId,
        accountId,
        rec.originatingDialogueId,
        rec.originalUserWording,
        rec.normalizedInterpretation,
        rec.concept,
        JSON.stringify(rec.concepts),
        rec.position,
        rec.context,
        rec.epistemicCategory,
        rec.attribution,
        rec.confirmationStatus,
        rec.revisionStatus,
        rec.status,
        rec.reasoningRevision,
        rec.memoryRevision,
        rec.consentEventId,
        rec.supersedesMemoryId,
        rec.supersededByMemoryId,
        rec.validFrom,
        rec.recordedAt,
        rec.lastReaffirmedAt,
        idem,
        rec.createdAt,
        rec.updatedAt
      )
    ];

    for (const stmtId of rec.supportingStatementIds || []) {
      stmts.push(
        this.db.prepare(
          `INSERT INTO memory_evidence (evidence_id, memory_id, account_id, statement_id, proposition_id, quote_text, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          generateMemoryId("ev"),
          rec.memoryId,
          accountId,
          stmtId,
          rec.supportingPropositionIds?.[0] || null,
          rec.originalUserWording,
          rec.createdAt
        )
      );
    }

    for (const rev of tempUpdate.revisions) {
      stmts.push(
        this.db.prepare(
          `INSERT INTO memory_revisions (revision_id, account_id, prior_memory_id, next_memory_id, transition_kind, supersedes_prior, explanation_tr, recorded_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          rev.revisionId,
          accountId,
          rev.priorMemoryId,
          rev.nextMemoryId,
          rev.transitionKind,
          rev.supersedesPrior ? 1 : 0,
          rev.explanationTr,
          rev.recordedAt
        )
      );
      if (rev.supersedesPrior) {
        const nextStatus = rev.transitionKind === "retraction" ? "retracted" : "superseded";
        stmts.push(
          this.db.prepare(
            `UPDATE memory_records SET status = ?, revision_status = ?, superseded_by_memory_id = ?, memory_revision = memory_revision + 1, updated_at = ?
             WHERE memory_id = ? AND account_id = ?`
          ).bind(nextStatus, nextStatus, rec.memoryId, rev.recordedAt, rev.priorMemoryId, accountId)
        );
      }
    }

    await this.db.batch(stmts);
    return { ok: true, idempotentHit: false, position: rec, revisions: tempUpdate.revisions };
  }

  async updatePosition(accountId, memoryId, patch = {}) {
    const existing = await this.db.prepare(
      `SELECT * FROM memory_records WHERE memory_id = ? AND account_id = ? LIMIT 1`
    ).bind(memoryId, accountId).first();
    if (!existing || existing.status === "deleted") {
      return { ok: false, status: 404, error: "position_not_found" };
    }

    // Optimistic revision check (§9, §22, §34)
    if (patch.expectedRevision !== undefined && Number(patch.expectedRevision) !== existing.memory_revision) {
      return {
        ok: false,
        status: 409,
        error: "stale_memory_revision",
        currentRevision: existing.memory_revision
      };
    }

    const nextPosition = patch.position ? String(patch.position).trim() : existing.position_text;
    const nextContext = patch.context ? String(patch.context).trim() : existing.context_scope;
    const nextStatus = patch.status && ["tentative", "confirmed", "retracted", "rejected"].includes(patch.status)
      ? patch.status
      : existing.status;
    const nextRev = existing.memory_revision + 1;
    const now = new Date().toISOString();

    const res = await this.db.prepare(
      `UPDATE memory_records
       SET position_text = ?, normalized_interpretation = ?, context_scope = ?, status = ?, memory_revision = ?, updated_at = ?
       WHERE memory_id = ? AND account_id = ? AND memory_revision = ?`
    ).bind(nextPosition, nextPosition, nextContext, nextStatus, nextRev, now, memoryId, accountId, existing.memory_revision).run();

    if (res?.meta?.changes === 0) {
      return { ok: false, status: 409, error: "concurrent_modification_conflict" };
    }

    const updated = await this.db.prepare(
      `SELECT * FROM memory_records WHERE memory_id = ? AND account_id = ? LIMIT 1`
    ).bind(memoryId, accountId).first();
    return { ok: true, position: mapDbRowToMemory(updated) };
  }

  async deletePosition(accountId, memoryId) {
    const existing = await this.db.prepare(
      `SELECT memory_id FROM memory_records WHERE memory_id = ? AND account_id = ? LIMIT 1`
    ).bind(memoryId, accountId).first();
    if (!existing) {
      return { ok: false, status: 404, error: "position_not_found" };
    }
    const now = new Date().toISOString();
    await this.db.batch([
      this.db.prepare(`DELETE FROM memory_evidence WHERE memory_id = ? AND account_id = ?`).bind(memoryId, accountId),
      this.db.prepare(`DELETE FROM memory_revisions WHERE account_id = ? AND (prior_memory_id = ? OR next_memory_id = ?)`).bind(accountId, memoryId, memoryId),
      this.db.prepare(`DELETE FROM memory_records WHERE memory_id = ? AND account_id = ?`).bind(memoryId, accountId),
      this.db.prepare(`INSERT INTO deletion_jobs (job_id, account_id, scope, target_id, status, requested_at, completed_at) VALUES (?, ?, 'single_position', ?, 'completed', ?, ?)`)
        .bind(generateMemoryId("del"), accountId, memoryId, now, now)
    ]);
    return { ok: true, deleted: true, memoryId };
  }

  async deleteAllMemory(accountId) {
    const now = new Date().toISOString();
    await this.db.batch([
      this.db.prepare(`DELETE FROM memory_evidence WHERE account_id = ?`).bind(accountId),
      this.db.prepare(`DELETE FROM memory_revisions WHERE account_id = ?`).bind(accountId),
      this.db.prepare(`DELETE FROM memory_relationships WHERE account_id = ?`).bind(accountId),
      this.db.prepare(`DELETE FROM memory_records WHERE account_id = ?`).bind(accountId),
      this.db.prepare(`DELETE FROM portrait_records WHERE account_id = ?`).bind(accountId),
      this.db.prepare(`DELETE FROM dialogue_turns WHERE account_id = ?`).bind(accountId),
      this.db.prepare(`DELETE FROM dialogues WHERE account_id = ?`).bind(accountId),
      this.db.prepare(`INSERT INTO deletion_jobs (job_id, account_id, scope, target_id, status, requested_at, completed_at) VALUES (?, ?, 'all_account_memory', NULL, 'completed', ?, ?)`)
        .bind(generateMemoryId("del"), accountId, now, now)
    ]);
    return { ok: true, deletedAll: true };
  }

  async getRevisions(accountId) {
    const res = await this.db.prepare(
      `SELECT * FROM memory_revisions WHERE account_id = ? ORDER BY recorded_at ASC`
    ).bind(accountId).all();
    return (res.results || []).map(r => ({
      revisionId: r.revision_id,
      priorMemoryId: r.prior_memory_id,
      nextMemoryId: r.next_memory_id,
      transitionKind: r.transition_kind,
      supersedesPrior: Boolean(r.supersedes_prior),
      explanationTr: r.explanation_tr,
      recordedAt: r.recorded_at
    }));
  }

  async getJourney(accountId) {
    const dialogues = await this.listDialogues(accountId, { limit: 100 });
    const memories = await this.listPositions(accountId, { limit: 200, includeInactive: true });
    return buildPhilosophicalJourney({ dialogues, memories });
  }

  async getEvolution(accountId) {
    const dialogues = await this.listDialogues(accountId, { limit: 100 });
    const memories = await this.listPositions(accountId, { limit: 200, includeInactive: true });
    const revisions = await this.getRevisions(accountId);
    return {
      evolution: buildPhilosophicalEvolution({ dialogues, memories, revisions }),
      longitudinalPortrait: buildLongitudinalPortrait({ dialogues, memories, revisions })
    };
  }

  async retrieve(accountId, query = {}) {
    const prefs = await this.getSettings(accountId);
    const memories = await this.listPositions(accountId, { limit: 200, includeInactive: true });
    return retrieveRelevantMemories({
      memories,
      currentText: query.currentText || "",
      currentTopic: query.currentTopic || "",
      currentContext: query.currentContext || "genel",
      currentDialogueId: query.currentDialogueId || null,
      originatingQuestionText: query.originatingQuestionText || "",
      accountScope: accountId,
      preferences: prefs,
      sessionAllowMemory: query.sessionAllowMemory,
      maxResults: query.maxResults || 3
    });
  }

  async exportAll(accountId) {
    const prefs = await this.getSettings(accountId);
    const dialogues = await this.listDialogues(accountId, { limit: 200 });
    const memories = await this.listPositions(accountId, { limit: 200, includeInactive: true });
    const revisions = await this.getRevisions(accountId);
    const evRes = await this.db.prepare(
      `SELECT * FROM consent_events WHERE account_id = ? ORDER BY recorded_at ASC`
    ).bind(accountId).all();
    const consentEvents = (evRes.results || []).map(r => ({
      consentEventId: r.consent_event_id,
      accountScope: r.account_id,
      action: r.action,
      mode: r.mode,
      snapshot: JSON.parse(r.snapshot_json || "{}"),
      recordedAt: r.recorded_at
    }));
    return buildAuthorizedMemoryExport({
      accountScope: accountId,
      preferences: prefs,
      dialogues,
      memories,
      revisions,
      consentEvents
    });
  }
}
