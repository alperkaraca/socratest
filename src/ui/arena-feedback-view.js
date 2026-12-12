/**
 * Arena Round Feedback Controls Presentation Module
 * (Frontend Modularization Phase 3B.1).
 * Pure markup builder for round feedback buttons, optional explanation editor,
 * reflective review, and corrective dialogue annotation slots.
 */

import { buildReflectiveReviewMarkup } from "./reflective-review-view.js";
import { buildCorrectiveDialogueMarkup } from "./corrective-dialogue-view.js";

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildArenaRoundFeedbackMarkup({
  round = {},
  roundIndex = 0,
  philosopherName = "",
  maxReasonLength = 500,
  canReachBackend = false,
  arenaDuelTextConsent = false,
  verdictLabelsTr = {},
  uncertaintyLabelsTr = {},
  isCorrectiveEligible = false,
  escapeHtml = defaultEscapeHtml
} = {}) {
  const showExplainBox = round.userFeedback === "unhelpful" || round.userFeedback === "misrepresented";
  const reasonValue = round.feedbackDraftReason || round.feedbackReason || "";
  const consentHint = !canReachBackend
    ? "Tamamen yerel mod etkin; açıklama yalnızca bu cihazda saklanır."
    : (arenaDuelTextConsent
        ? "Ortak eğitim katkısı açık; Kaydet dediğinde inceleme adayı olarak gönderilir."
        : "Ortak eğitim katkısı kapalı; açıklama yalnızca bu cihazda saklanır, sunucuya gönderilmez.");

  const reflectiveHtml = showExplainBox
    ? buildReflectiveReviewMarkup({
        round,
        roundIndex,
        verdictLabelsTr,
        uncertaintyLabelsTr,
        isCorrectiveEligible,
        escapeHtml
      })
    : "";

  const correctiveHtml = showExplainBox && round.reflectiveReview
    ? buildCorrectiveDialogueMarkup({
        round,
        roundIndex,
        philosopherName,
        escapeHtml
      })
    : "";

  return `
                              <div class="mt-2.5 pt-2 border-t text-[11px] space-y-2" style="border-color: var(--border);">
                                <div class="flex items-center gap-2 flex-wrap">
                                  <span style="color: var(--ink-muted);">Bu tur:</span>
                                  <button type="button" class="arena-duel-fb-btn px-2.5 py-1 rounded-full border transition-colors" data-round-idx="${roundIndex}" data-fb="helpful" aria-pressed="${round.userFeedback === "helpful" ? "true" : "false"}" style="border-color: ${round.userFeedback === "helpful" ? "var(--sage)" : "var(--border)"}; color: ${round.userFeedback === "helpful" ? "var(--sage)" : "var(--ink-muted)"};">Yararlı</button>
                                  <button type="button" class="arena-duel-fb-btn px-2.5 py-1 rounded-full border transition-colors" data-round-idx="${roundIndex}" data-fb="unhelpful" aria-pressed="${round.userFeedback === "unhelpful" ? "true" : "false"}" style="border-color: ${round.userFeedback === "unhelpful" ? "var(--terracotta)" : "var(--border)"}; color: ${round.userFeedback === "unhelpful" ? "var(--terracotta)" : "var(--ink-muted)"};">Yararlı değil</button>
                                  <button type="button" class="arena-duel-fb-btn px-2.5 py-1 rounded-full border transition-colors" data-round-idx="${roundIndex}" data-fb="misrepresented" aria-pressed="${round.userFeedback === "misrepresented" ? "true" : "false"}" style="border-color: ${round.userFeedback === "misrepresented" ? "var(--gold)" : "var(--border)"}; color: ${round.userFeedback === "misrepresented" ? "var(--gold)" : "var(--ink-muted)"};">Görüşümü yanlış yansıttı</button>
                                </div>
                                ${showExplainBox ? `
                                  <div class="arena-duel-fb-explain-box rounded-xl border p-3 space-y-2" data-round-idx="${roundIndex}" style="background: var(--bg); border-color: var(--border);">
                                    <div class="flex items-center justify-between gap-2 flex-wrap">
                                      <label for="arenaDuelFbReason_${roundIndex}" class="font-medium text-xs" style="color: var(--ink);">İstersen nedenini açıkla <span class="font-normal" style="color: var(--ink-muted);">(isteğe bağlı)</span></label>
                                      <span id="arenaDuelFbCounter_${roundIndex}" class="text-[10px]" style="color: var(--ink-muted);">${reasonValue.length} / ${maxReasonLength}</span>
                                    </div>
                                    <textarea
                                      id="arenaDuelFbReason_${roundIndex}"
                                      class="arena-duel-fb-reason-input w-full rounded-xl border p-2.5 text-xs sm:text-sm leading-relaxed resize-y"
                                      data-round-idx="${roundIndex}"
                                      rows="2"
                                      maxlength="${maxReasonLength}"
                                      aria-label="İstersen nedenini açıkla"
                                      placeholder="Filozofun cevabında hangi noktayı eksik veya yanlış buldun? Görüşünün nasıl anlaşılmasını istediğini açıklayabilirsin."
                                      style="background: var(--surface); border-color: var(--border); color: var(--ink); min-height: 60px; max-height: 220px;"
                                    >${escapeHtml(reasonValue)}</textarea>
                                    <div class="flex items-center justify-between gap-2 flex-wrap">
                                      <span class="text-[10px]" style="color: var(--ink-muted);">${consentHint}</span>
                                      <div class="flex items-center gap-2">
                                        ${(round.feedbackReason || round.feedbackDraftReason) ? `<button type="button" class="arena-duel-fb-delete-btn px-2.5 py-1 rounded-full border text-[11px]" data-round-idx="${roundIndex}" style="border-color: var(--border); color: var(--ink-muted);">Açıklamayı Sil</button>` : ""}
                                        <button type="button" class="arena-duel-fb-review-btn px-2.5 py-1 rounded-full border text-[11px]" data-round-idx="${roundIndex}" ${round.reflectiveReviewLoading ? "disabled" : ""} style="border-color: var(--border-strong); color: var(--ink);">${round.reflectiveReviewLoading ? "İnceleniyor…" : (round.reflectiveReview ? "SADE İncelemesini Yenile" : "SADE İncelemesini Gör")}</button>
                                        <button type="button" class="arena-duel-fb-save-btn px-3 py-1 rounded-full border text-[11px] font-medium" data-round-idx="${roundIndex}" style="border-color: var(--terracotta); color: var(--terracotta);">${round.feedbackReason ? "Güncelle" : "Açıklamayı Kaydet"}</button>
                                      </div>
                                    </div>
                                    ${reflectiveHtml}
                                    ${correctiveHtml}
                                  </div>
                                ` : ""}
                                ${round.feedbackStatus ? `<div id="arenaDuelFbStatus_${roundIndex}" role="status" aria-live="polite" class="text-[10px]" style="color: ${round.feedbackStatus.includes("başarısız") ? "var(--terracotta)" : "var(--ink-muted)"};">${escapeHtml(round.feedbackStatus)}</div>` : ""}
                              </div>
  `;
}
