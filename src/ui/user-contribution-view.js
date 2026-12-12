/**
 * User Contribution Opt-In & Input Presentation Module
 * (Frontend Modularization Phase 3B.1).
 * Pure markup builder; owns no state, stores no tokens, makes no network calls.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildUserContributionControlsMarkup({
  canReachBackend = false,
  userContributionOptIn = false,
  userContributionDraft = "",
  userContributionStatusMsg = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  const checked = Boolean(userContributionOptIn && canReachBackend);
  return `
                        <label class="flex items-center gap-2 cursor-pointer pt-1 border-t ${!canReachBackend ? "opacity-50" : ""}" style="border-color: var(--border);">
                          <input id="userContributionOptInToggle" type="checkbox" ${checked ? "checked" : ""} ${!canReachBackend ? "disabled" : ""} />
                          <span>Gönüllü Düşünsel Katkı: Yalnızca aşağıya yazdığım katkı metninin SADE'yi geliştirmek üzere incelenmesine izin veriyorum (isteğe bağlı, varsayılan kapalı)</span>
                        </label>
                        ${checked ? `
                          <div class="pt-1.5 space-y-1.5">
                            <p class="text-[10px] leading-relaxed" style="color: var(--ink-muted);">Yalnızca bu kutuya yazdığınız metin ve konu başlığı saklanır; serbest diyalog dökümünüz otomatik taşınmaz. Otomatik kişisel veri filtresi sınırlıdır ve tam anonimlik garanti etmez — lütfen ad, kurum, yer veya dolaylı kişisel ayrıntı yazmayın. Kaydedilen metinler otomatik olarak doğrulanmış bilgi veya model eğitim verisi sayılmaz; istediğiniz zaman geri çekebilirsiniz.</p>
                            <textarea id="userContributionInput" rows="2" maxlength="1000" placeholder="Kişisel ayrıntı eklemeden bir karşı-örnek, kavramsal ayrım veya Sokratik soru önerisi yazabilirsiniz..." class="w-full rounded-lg border p-2 text-xs" style="background: var(--bg-card); border-color: var(--border); color: var(--ink);">${escapeHtml(userContributionDraft || "")}</textarea>
                            <div class="flex items-center gap-2 flex-wrap">
                              <button id="submitUserContributionBtn" type="button" class="btn-ghost px-2.5 py-1 rounded-full text-[11px] border" style="border-color: var(--border-strong);">Gönüllü Düşünsel Katkı Gönder</button>
                              <button id="revokeUserContributionsBtn" type="button" class="underline text-[10px]" style="color: var(--terracotta);">Paylaşılan katkılarımı sil ve geri çek</button>
                            </div>
                          </div>
                        ` : ""}
                        ${userContributionStatusMsg ? `<div class="text-[10px]" style="color: var(--ink-muted);">${escapeHtml(userContributionStatusMsg)}</div>` : ""}
  `;
}
