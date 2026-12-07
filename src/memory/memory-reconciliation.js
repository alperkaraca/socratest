/**
 * Socratest Sprint 06 — Revision-Aware Cross-Device Reconciliation (§22)
 *
 * Core Invariants:
 * - Never silently overwrite a newer user correction with an older local record.
 * - Never use blind last-write-wins for divergent edits on the same philosophical position:
 *   detect and preserve both conflicting versions for explicit user clarification.
 * - Propagate deletions deterministically.
 */

export function reconcileMemoryRecords(localRecords = [], remoteRecords = []) {
  const merged = new Map();
  const conflicts = [];

  for (const r of remoteRecords || []) {
    if (r?.memoryId) merged.set(r.memoryId, { ...r });
  }

  for (const local of localRecords || []) {
    if (!local?.memoryId) continue;
    const remote = merged.get(local.memoryId);

    if (!remote) {
      merged.set(local.memoryId, { ...local });
      continue;
    }

    // Deletion propagation wins explicitly
    if (local.status === "deleted" || remote.status === "deleted") {
      merged.set(local.memoryId, {
        ...(local.status === "deleted" ? local : remote),
        status: "deleted",
        memoryRevision: Math.max(local.memoryRevision || 1, remote.memoryRevision || 1) + 1
      });
      continue;
    }

    const localRev = local.memoryRevision || 1;
    const remoteRev = remote.memoryRevision || 1;

    // Identical content -> keep higher revision
    if (local.position === remote.position && local.status === remote.status && local.context === remote.context) {
      merged.set(local.memoryId, localRev >= remoteRev ? { ...local } : { ...remote });
      continue;
    }

    // Divergent edits at the same revision OR older local trying to overwrite newer remote correction
    if (localRev === remoteRev) {
      conflicts.push({
        memoryId: local.memoryId,
        conflictType: "concurrent_divergent_edit",
        localVersion: { ...local },
        remoteVersion: { ...remote },
        requiresUserClarification: true,
        messageTr: "Bu düşünce kaydı iki farklı cihazda farklı biçimde düzenlenmiş. Hangi sürümü korumak istediğini seçebilirsin."
      });
      // Preserve remote as primary while attaching conflict metadata; never silently discard local
      merged.set(local.memoryId, {
        ...remote,
        hasUnresolvedSyncConflict: true
      });
    } else if (localRev < remoteRev) {
      // Never allow an older local record to overwrite a newer remote correction (§22)
      merged.set(local.memoryId, { ...remote });
    } else {
      merged.set(local.memoryId, { ...local });
    }
  }

  return {
    merged: [...merged.values()],
    conflicts,
    hasConflicts: conflicts.length > 0
  };
}
