/**
 * Socratest Sprint 06 — Real SQLite/D1 Database Integration Tests (§33)
 *
 * Executes actual SQLite 3 DDL migrations, foreign keys, UNIQUE constraints,
 * parameterized queries, optimistic revision locking, account isolation,
 * deletion propagation, export, legacy import, and transaction failure rollback.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
if (!globalThis.crypto) globalThis.crypto = webcrypto;
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalSqliteD1 } from "./helpers/sqlite-d1-harness.mjs";
import { createAccountAndSession } from "../src/server/auth.js";
import { D1MemoryRepository } from "../src/server/d1-memory-repository.js";
import { PhilosophicalMemoryRepository, createInMemoryStorage } from "../src/memory/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_PATH = path.resolve(__dirname, "../migrations/0001_socratest_philosophical_memory.sql");

test("S06-DB-01: Schema migration is idempotent and enforces foreign keys & account persistence", async () => {
  const db = createLocalSqliteD1("s06-mig");
  try {
    db.applyMigrationFile(MIGRATION_PATH);
    // Applying twice must succeed cleanly (idempotent)
    db.applyMigrationFile(MIGRATION_PATH);

    const acc = await createAccountAndSession(db, { provider: "oidc", providerSubject: "sub_001", displayName: "Test User" });
    assert.ok(acc.accountId);
    assert.ok(acc.rawToken.length >= 64);

    // Foreign key violation must throw when inserting preferences for non-existent account
    await assert.rejects(
      () => db.prepare(`INSERT INTO memory_preferences (account_id, mode, updated_at) VALUES (?, 'off', ?)`).bind("non_existent_acc", new Date().toISOString()).run(),
      /FOREIGN KEY/i
    );
  } finally {
    db.cleanup();
  }
});

test("S06-DB-02: Dialogue persistence, default no-transcript policy, position persistence & idempotent duplicate writes", async () => {
  const db = createLocalSqliteD1("s06-persist");
  try {
    db.applyMigrationFile(MIGRATION_PATH);
    const acc = await createAccountAndSession(db, { provider: "oidc", providerSubject: "sub_002" });
    const repo = new D1MemoryRepository(db);

    // Default mode is off -> saving dialogue must be rejected
    const blocked = await repo.saveDialogue(acc.accountId, { dialogueId: "dlg_1", topic: "Dürüstlük" });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.status, 403);

    // Enable summaries + positions (keep saveFullTranscripts=false)
    await repo.updateSettings(acc.accountId, {
      mode: "account_cloud",
      saveDialogueSummaries: true,
      savePhilosophicalPositions: true,
      saveFullTranscripts: false,
      usePriorMemoryInDialogues: true
    });

    const saved = await repo.saveDialogue(acc.accountId, {
      dialogueId: "dlg_1",
      topic: "Dürüstlük",
      summaryTr: "Dürüstlük üzerine sorgulama.",
      transcript: [{ stageLabel: "Aşama I", question: "Neden?", userText: "Gizli tam döküm" }]
    }, "idem_dlg_1");
    assert.equal(saved.ok, true);
    assert.equal(saved.dialogue.fullTranscriptIncluded, false);

    // Verify 0 rows in dialogue_turns because saveFullTranscripts=false
    const turns = await db.prepare(`SELECT COUNT(*) AS cnt FROM dialogue_turns WHERE dialogue_id = ?`).bind("dlg_1").first();
    assert.equal(turns.cnt, 0);

    // Duplicate write with same idempotency key returns existing record cleanly
    const dup = await repo.saveDialogue(acc.accountId, { dialogueId: "dlg_1", topic: "Dürüstlük" }, "idem_dlg_1");
    assert.equal(dup.ok, true);
    assert.equal(dup.idempotentHit, true);

    // Position persistence + idempotency
    const pos = await repo.createPosition(acc.accountId, {
      originatingDialogueId: "dlg_1",
      supportingStatementIds: ["s1"],
      originalUserWording: "Dürüstlük toplumsal güveni korur.",
      explicitConfirmation: true
    }, "idem_pos_1");
    assert.equal(pos.ok, true);
    assert.equal(pos.position.status, "confirmed");

    const posDup = await repo.createPosition(acc.accountId, {
      originatingDialogueId: "dlg_1",
      supportingStatementIds: ["s1"],
      originalUserWording: "Dürüstlük toplumsal güveni korur.",
      explicitConfirmation: true
    }, "idem_pos_1");
    assert.equal(posDup.idempotentHit, true);
  } finally {
    db.cleanup();
  }
});

test("S06-DB-03: Temporal memory revision, optimistic concurrent edit locking, account query isolation, deletion & export", async () => {
  const db = createLocalSqliteD1("s06-rev");
  try {
    db.applyMigrationFile(MIGRATION_PATH);
    const accA = await createAccountAndSession(db, { provider: "oidc", providerSubject: "sub_A" });
    const accB = await createAccountAndSession(db, { provider: "oidc", providerSubject: "sub_B" });
    const repo = new D1MemoryRepository(db);

    await repo.updateSettings(accA.accountId, { mode: "account_cloud", saveDialogueSummaries: true, savePhilosophicalPositions: true, usePriorMemoryInDialogues: true });
    await repo.updateSettings(accB.accountId, { mode: "account_cloud", saveDialogueSummaries: true, savePhilosophicalPositions: true, usePriorMemoryInDialogues: true });

    const p1 = await repo.createPosition(accA.accountId, {
      originatingDialogueId: "dlg_a1",
      supportingStatementIds: ["sa1"],
      originalUserWording: "Özgürlük her zaman güvenlikten üstündür.",
      explicitConfirmation: true
    });
    assert.equal(p1.ok, true);

    // Optimistic lock: stale revision must return 409
    const stale = await repo.updatePosition(accA.accountId, p1.position.memoryId, {
      position: "Güncel",
      expectedRevision: 99
    });
    assert.equal(stale.ok, false);
    assert.equal(stale.status, 409);

    // Account B cannot read, update, or delete Account A's position
    const bList = await repo.listPositions(accB.accountId);
    assert.equal(bList.length, 0);
    const bUpdate = await repo.updatePosition(accB.accountId, p1.position.memoryId, { position: "Ele geçirildi" });
    assert.equal(bUpdate.status, 404);
    const bDel = await repo.deletePosition(accB.accountId, p1.position.memoryId);
    assert.equal(bDel.status, 404);

    // Explicit belief revision supersedes p1 in D1
    const p2 = await repo.createPosition(accA.accountId, {
      originatingDialogueId: "dlg_a2",
      supportingStatementIds: ["sa2"],
      originalUserWording: "Fikrimi değiştirdim, kriz anlarında güvenlik özgürlükten önce gelebilir.",
      explicitConfirmation: true
    });
    assert.equal(p2.ok, true);
    assert.ok(p2.revisions.some(r => r.transitionKind === "explicit_belief_revision" && r.supersedesPrior === true));

    // Export contains Account A's data only
    const expA = await repo.exportAll(accA.accountId);
    assert.equal(expA.accountScope, accA.accountId);
    assert.ok(expA.memories.length >= 2);

    // Deletion clears position and records deletion_jobs audit
    const delRes = await repo.deleteAllMemory(accA.accountId);
    assert.equal(delRes.deletedAll, true);
    assert.equal((await repo.listPositions(accA.accountId, { includeInactive: true })).length, 0);
    const jobs = await db.prepare(`SELECT COUNT(*) AS cnt FROM deletion_jobs WHERE account_id = ?`).bind(accA.accountId).first();
    assert.equal(jobs.cnt, 1);
  } finally {
    db.cleanup();
  }
});

test("S06-DB-04: Transaction batch failure rolls back cleanly & legacy archive partial migration rolls back", async () => {
  const db = createLocalSqliteD1("s06-tx");
  try {
    db.applyMigrationFile(MIGRATION_PATH);
    const acc = await createAccountAndSession(db, { provider: "oidc", providerSubject: "sub_tx" });
    const now = new Date().toISOString();

    // Failing second statement in batch must roll back first statement
    await assert.rejects(
      () => db.batch([
        db.prepare(`INSERT INTO consent_events (consent_event_id, account_id, action, mode, snapshot_json, recorded_at) VALUES (?, ?, 'test', 'off', '{}', ?)`).bind("cns_tx_1", acc.accountId, now),
        db.prepare(`INSERT INTO memory_preferences (account_id, mode, updated_at) VALUES (?, 'INVALID_MODE', ?)`).bind(acc.accountId, now)
      ]),
      /CHECK constraint failed/i
    );
    const row = await db.prepare(`SELECT COUNT(*) AS cnt FROM consent_events WHERE consent_event_id = 'cns_tx_1'`).first();
    assert.equal(row.cnt, 0);

    // Legacy local archive migration rollback on partial failure + duplicate idempotency
    const localRepo = new PhilosophicalMemoryRepository({ storage: createInMemoryStorage(), accountScope: "local_device" });
    const legacy = [
      { id: "leg_1", domain: "Dürüstlük", date: now, portrait: { portraitSummary: "Özet 1", confirmedPositions: [{ textTr: "Dürüstlük önemlidir.", supportingStatementIds: ["l1"] }] } },
      { id: "leg_2", domain: "Adalet", date: now, portrait: { portraitSummary: "Özet 2", confirmedPositions: [{ textTr: "Adalet eşitliktir.", supportingStatementIds: ["l2"] }] } }
    ];
    const failed = localRepo.importLegacyArchive(legacy, { simulateFailureAtIndex: 1 });
    assert.equal(failed.ok, false);
    assert.equal(failed.rolledBack, true);
    assert.equal(localRepo.getState().dialogues.length, 0);

    const ok1 = localRepo.importLegacyArchive(legacy);
    assert.equal(ok1.ok, true);
    assert.equal(ok1.importedDialogues, 2);
    // Imported legacy positions stay tentative (never manufactured as confirmed)
    assert.ok(localRepo.getState().memories.every(m => m.status === "tentative"));

    const ok2 = localRepo.importLegacyArchive(legacy);
    assert.equal(ok2.importedDialogues, 0);
    assert.equal(ok2.skippedDuplicates, 2);
  } finally {
    db.cleanup();
  }
});
