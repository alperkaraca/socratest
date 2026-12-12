/**
 * Corrective Dialogue Annotation Presentation Module
 * (Frontend Modularization Phase 3B.1).
 * Pure markup builder for scoped corrective dialogue annotations and errors.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildCorrectiveDialogueMarkup({
  round = {},
  roundIndex = 0,
  philosopherName = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  const errorHtml = round.correctiveDialogueError ? `
                                        <div class="arena-duel-corrective-error rounded-lg border p-2.5 text-[11px]" role="status" style="border-color: var(--terracotta); color: var(--terracotta);">${escapeHtml(round.correctiveDialogueError)}</div>
                                      ` : "";

  if (!round.correctiveDialogue) return errorHtml;

  const cd = round.correctiveDialogue;
  const sourceLabel = cd.sourceMode === "server_hybrid_validated"
    ? "hibrit · doğrulanmış"
    : (cd.sourceMode === "server_deterministic_fallback" ? "sunucu · yerel yedek" : "yerel · kural tabanlı");

  return `${errorHtml}
                                        <div class="arena-duel-corrective-box rounded-xl border p-3 space-y-2 text-[11px]" data-round-idx="${roundIndex}" style="background: var(--bg); border-color: var(--terracotta);">
                                          <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <span class="font-semibold" style="color: var(--ink);">${escapeHtml(cd.philosopherName || philosopherName)} · ${cd.placement === "epilogue_annotation" ? "Düzeltici Kapanış Notu" : "Düzeltici Diyalog Notu"}</span>
                                            <span class="px-2 py-0.5 rounded-full border text-[10px]" style="border-color: var(--border); color: var(--ink-muted);">${sourceLabel}</span>
                                          </div>
                                          <div class="space-y-1.5 leading-relaxed" style="color: var(--ink-soft);">
                                            <div><span class="font-semibold" style="color: var(--ink);">Düzeltme kapsamı:</span> ${escapeHtml(cd.correctionScopeLabelTr || cd.correctionScope)}</div>
                                            <div><span class="font-semibold" style="color: var(--ink);">Yeniden kurulan görüşün:</span> ${escapeHtml(cd.reframedUserView)}</div>
                                            <div><span class="font-semibold" style="color: var(--ink);">Korunan düşünsel itiraz:</span> ${escapeHtml(cd.preservedPhilosophicalObjection)}</div>
                                            <div><span class="font-semibold" style="color: var(--ink);">Devam sorusu / açıklaması:</span> ${escapeHtml(cd.followUpPrompt)}</div>
                                          </div>
                                          <div class="text-[10px] pt-1 border-t" style="border-color: var(--border); color: var(--ink-muted);">
                                            Yapay zekâ destekli felsefi simülasyon · tarihsel alıntı değildir · orijinal mesaj ve düello puanı değiştirilmedi.
                                          </div>
                                        </div>
  `;
}
