/**
 * Socratest Sprint 06 — Authorized Philosophical Memory Export (§26)
 */

export function buildAuthorizedMemoryExport({
  accountScope = "local_device",
  preferences = null,
  dialogues = [],
  memories = [],
  revisions = [],
  consentEvents = []
} = {}) {
  const safeDialogues = (dialogues || []).filter(d => d && d.status !== "deleted" && (!d.accountScope || d.accountScope === accountScope));
  const safeMemories = (memories || []).filter(m => m && m.status !== "deleted" && (!m.accountScope || m.accountScope === accountScope));

  return {
    exportSchemaVersion: "1.0.0",
    exportedAt: new Date().toISOString(),
    accountScope,
    retentionDisclosureTr: "Bu dışa aktarım yalnızca aktif ve yetkili kayıtlarını içerir. Silinmiş kayıtlar dahil edilmez. Bulut senkronizasyonu etkinleştirildiğinde sağlayıcı yedekleme döngüleri nedeniyle tam fiziksel temizlik kısa bir gecikme gösterebilir.",
    preferences: preferences || null,
    summary: {
      dialogueCount: safeDialogues.length,
      memoryCount: safeMemories.length,
      revisionCount: (revisions || []).length,
      consentEventCount: (consentEvents || []).length
    },
    dialogues: safeDialogues,
    memories: safeMemories,
    revisions: revisions || [],
    consentEvents: (consentEvents || []).filter(e => !e.accountScope || e.accountScope === accountScope)
  };
}
