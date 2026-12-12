/**
 * Reflective Evidence Review Presentation Module
 * (Frontend Modularization Phase 3B.1).
 * Pure markup builder for SADE Reflective Review output and errors.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildReflectiveReviewMarkup({
  round = {},
  roundIndex = 0,
  verdictLabelsTr = {},
  uncertaintyLabelsTr = {},
  isCorrectiveEligible = false,
  escapeHtml = defaultEscapeHtml
} = {}) {
  const errorHtml = round.reflectiveReviewError ? `
                                      <div class="arena-duel-reflective-error rounded-lg border p-2.5 text-[11px]" role="status" style="border-color: var(--terracotta); color: var(--terracotta);">
                                        ${escapeHtml(round.reflectiveReviewError)}
                                      </div>
                                    ` : "";

  if (!round.reflectiveReview) return errorHtml;

  const rev = round.reflectiveReview;
  const modeLabel = rev.analysisMode === "server_semantic_validated"
    ? "sunucu · semantik doğrulamalı"
    : (rev.analysisMode === "server_deterministic_fallback"
        ? "sunucu · kural tabanlı yedek"
        : (rev.analysisMode === "server_deterministic" ? "sunucu · kural tabanlı" : "yerel · kural tabanlı"));

  return `${errorHtml}
                                      <div class="arena-duel-reflective-review-box rounded-xl border p-3 space-y-2 text-[11px]" data-round-idx="${roundIndex}" style="background: var(--surface); border-color: var(--border-strong);">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                          <span class="font-semibold" style="color: var(--ink);">SADE Kanıt İncelemesi · ${escapeHtml(verdictLabelsTr[rev.verdict] || rev.verdict)}</span>
                                          <span class="px-2 py-0.5 rounded-full border text-[10px]" style="border-color: var(--border); color: var(--ink-muted);">${escapeHtml(uncertaintyLabelsTr[rev.uncertainty] || rev.uncertainty)}</span>
                                        </div>
                                        <p class="leading-relaxed" style="color: var(--ink-soft);">${escapeHtml(rev.rationale)}</p>
                                        ${(rev.evidence && rev.evidence.length) ? `
                                          <div class="space-y-1 pt-1 border-t" style="border-color: var(--border);">
                                            <div class="text-[10px] font-medium" style="color: var(--ink-muted);">Konuşmadan doğrulanan dayanaklar:</div>
                                            ${rev.evidence.map((ev) => `
                                              <div class="text-[11px] leading-snug" style="color: var(--ink-soft);">
                                                <span class="font-medium" style="color: var(--ink);">${ev.speaker === "user" ? "Senin ifaden" : "Filozof yanıtı"}:</span> “${escapeHtml(ev.quote)}”
                                              </div>
                                            `).join("")}
                                          </div>
                                        ` : ""}
                                        ${(rev.counterConsiderations && rev.counterConsiderations.length) ? `
                                          <div class="text-[10px] leading-relaxed" style="color: var(--ink-muted);">
                                            <span class="font-medium">Karşı değerlendirme notu:</span> ${escapeHtml(rev.counterConsiderations[0])}
                                          </div>
                                        ` : ""}
                                        <div class="flex items-center justify-between gap-2 flex-wrap text-[10px] pt-1 border-t" style="border-color: var(--border); color: var(--ink-muted);">
                                          <span>Ön değerlendirme — mutlak hüküm değildir (${modeLabel} · ${escapeHtml((rev.reviewedAt || "").slice(0, 19).replace("T", " "))})</span>
                                          <span>${escapeHtml(rev.uncertaintyNote || "")}</span>
                                        </div>
                                        ${isCorrectiveEligible ? `
                                          <div class="pt-1.5 border-t flex items-center justify-between gap-2 flex-wrap" style="border-color: var(--border);">
                                            <span class="text-[10px]" style="color: var(--ink-muted);">${round.round >= 3 ? "İsteğe bağlı düzeltici kapanış notu (4. puanlanan tur sayılmaz)." : "İsteğe bağlı düzeltici not (orijinal mesaj ve puan değişmez)."}</span>
                                            <button type="button" class="arena-duel-corrective-btn px-3 py-1 rounded-full border text-[11px] font-medium" data-round-idx="${roundIndex}" ${round.correctiveDialogueLoading ? "disabled" : ""} style="border-color: var(--terracotta); color: var(--terracotta);">${round.correctiveDialogueLoading ? "Hazırlanıyor…" : (round.correctiveDialogue ? "Düzeltici Yanıtı Yenile" : "Filozofun düzeltici yanıtını gör")}</button>
                                          </div>
                                        ` : ""}
                                      </div>
  `;
}
