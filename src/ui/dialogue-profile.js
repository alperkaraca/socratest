/**
 * Dialogue Reasoning Profile & Follow-Up Feedback Presentation Module
 * (Frontend Modularization Phase 3A).
 * Pure markup builders with explicit parameters and XSS-safe escaping.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildFollowUpFeedbackMarkup({
  node = null,
  hasFeedbackPath = false,
  canReachBackend = false
} = {}) {
  if (!node || (!hasFeedbackPath && !node.sadeTurnMeta)) return "";

  const rating = node.followUpRating;
  const syncStatus = node.followUpSyncStatus || (rating ? (canReachBackend ? "synced" : "local_only") : "idle");
  const idleText = canReachBackend
    ? "Metinsiz geri bildirimin SADE'nin sonraki soruları daha iyi seçmesine yardımcı olur."
    : "Geri bildirimin yalnızca bu cihazda kalır.";
  let statusText = idleText;
  if (syncStatus === "pending") {
    statusText = "Cihazda kaydedildi · SADE havuzuna iletiliyor...";
  } else if (syncStatus === "failed") {
    statusText = "Cihazda kaydedildi · Sunucuya iletilemedi.";
  } else if (syncStatus === "updated") {
    statusText = rating
      ? "Cihazda ve SADE havuzunda güncellendi (metinsiz)."
      : "Oy geri alındı ve SADE havuzunda güncellendi.";
  } else if (syncStatus === "synced") {
    statusText = rating
      ? "Cihazda ve SADE havuzunda kaydedildi (metinsiz)."
      : idleText;
  } else if (rating) {
    statusText = "Geri bildirimin yalnızca bu cihaza kaydedildi.";
  }

  return `
        <div class="mt-4 pt-3 border-t text-xs" style="border-color: var(--border); color: var(--ink-secondary);">
          <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Bu takip sorusu yararlı mıydı?">
            <span>Bu soru yararlı mıydı?</span>
            <button type="button" class="btn-ghost rounded-full px-3 py-2" data-follow-up-rating="helpful" aria-pressed="${rating === "helpful"}">Yararlı</button>
            <button type="button" class="btn-ghost rounded-full px-3 py-2" data-follow-up-rating="unhelpful" aria-pressed="${rating === "unhelpful"}">Yararlı değil</button>
          </div>
          <p class="mt-1" id="followUpFeedbackStatus" aria-live="polite">${statusText}</p>
        </div>
      `;
}

export function buildDialogueReasoningProfileMarkup({
  profile = [],
  hasRecurringReasons = () => false,
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!Array.isArray(profile) || !profile.length) return "";

  return `
        <details id="dialogueReasoningProfile" class="marble-card rounded-2xl p-4 sm:p-5 text-sm min-w-0" style="color: var(--ink-secondary);">
          <summary class="cursor-pointer font-semibold" style="color: var(--ink);">Bu diyalogdaki gerekçelerin</summary>
          <div class="mt-3 space-y-3">
            <p class="text-xs">Bu özet yalnızca bu diyalogdaki açık yazılı gerekçelerine dayanır.</p>
            ${profile.map((group) => `
              <div>
                <h3 class="font-semibold" style="color: var(--ink);">${escapeHtml(group.label)} · ${group.evidence.length} yanıt</h3>
                ${!group.mixed && hasRecurringReasons(group.evidence) ? '<p class="mt-1 text-xs">Bu gerekçe türünü farklı adımlarda tekrar kullandın.</p>' : ""}
                <ul class="mt-1 space-y-1">
                  ${group.evidence.map((item) => `
                    <li class="text-xs break-words">
                      <span class="font-semibold">${escapeHtml(item.stage)}. adım</span> · <q>${escapeHtml(item.quote)}</q>
                    </li>
                  `).join("")}
                </ul>
              </div>
            `).join("")}
          </div>
        </details>
      `;
}
