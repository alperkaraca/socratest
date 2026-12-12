/**
 * Session Recovery & Navigation Guard Pure Presentation Module
 * (Frontend Modularization Phase 4C — Aşama 4).
 *
 * Stateless view helpers for the Welcome screen session-recovery banner
 * and Navigation Guard modal text population. Escapes all user-derived
 * text and never owns application state.
 */

export function buildSessionRecoveryBannerMarkup({
  summaryText = "",
  escapeHtml = (s) => String(s ?? "")
} = {}) {
  return (
    '<div id="sessionRecoveryBanner" class="marble-card rounded-2xl p-4 sm:p-5 text-left max-w-xl mx-auto mb-6 border animate-stage" style="border-color: var(--gold);">' +
      '<div class="flex items-start gap-3">' +
        '<div class="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style="background: var(--gold-soft); color: var(--gold);">' +
          '<i data-lucide="rotate-ccw" class="w-4 h-4"></i>' +
        '</div>' +
        '<div class="min-w-0 flex-1">' +
          '<p class="text-sm font-semibold leading-snug" style="color: var(--ink);">Yarım kalan düşünsel yolculuğun bulundu. Devam etmek ister misin?</p>' +
          '<p class="text-xs mt-1 leading-relaxed" style="color: var(--ink-secondary);">' + escapeHtml(summaryText) + '</p>' +
          '<div class="flex flex-wrap items-center gap-2 mt-3">' +
            '<button id="resumeCheckpointBtn" type="button" class="btn-primary px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5">' +
              '<i data-lucide="play" class="w-3.5 h-3.5"></i>' +
              '<span>Kaldığın yerden devam et</span>' +
            '</button>' +
            '<button id="discardCheckpointBtn" type="button" class="btn-ghost px-3.5 py-2 rounded-full text-xs font-medium" style="color: var(--terracotta);">' +
              '<span>Kaydı sil</span>' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

export function populateNavGuardModalContent({
  doc = typeof document !== "undefined" ? document : null,
  guard = {}
} = {}) {
  if (!doc) return;
  const descEl = doc.getElementById("navGuardDesc");
  const detailEl = doc.getElementById("navGuardDetail");
  if (descEl) {
    descEl.textContent = guard.reasonTr || "Devam eden düşünsel akışın bulunuyor.";
  }
  if (detailEl) {
    detailEl.textContent = guard.detailTr || "Ayrılmadan önce mevcut oturumu yalnızca bu cihaza kaydedebilir ya da kaydetmeden çıkabilirsin.";
  }
}
