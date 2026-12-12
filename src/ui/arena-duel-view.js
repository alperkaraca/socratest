/**
 * Philosopher Arena & Duel Panel Presentation + Event Binding Module
 * (Frontend Modularization Phase 3B.1).
 * Pure markup builders + callback-based DOM event binder; owns no state or tokens.
 */

import { buildUserContributionControlsMarkup } from "./user-contribution-view.js";
import { buildArenaRoundFeedbackMarkup } from "./arena-feedback-view.js";

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildArenaCritiqueCardsMarkup({
  arenaCritiques = [],
  arenaDuelHistory = {},
  activeArenaDuel = null,
  getArenaDuelKey = (c, idx) => String(c?.id || c?.name || `arena_${idx}`),
  escapeHtml = defaultEscapeHtml
} = {}) {
  return `
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    ${(arenaCritiques || []).map((c, idx) => {
                      const dKey = getArenaDuelKey(c, idx);
                      const savedDuel = arenaDuelHistory && arenaDuelHistory[dKey];
                      const isActive = activeArenaDuel && getArenaDuelKey(activeArenaDuel.philosopher, idx) === dKey;
                      const btnLabel = savedDuel && savedDuel.status === "finished"
                        ? `${savedDuel.verdict?.badgeTr || "Düello tamamlandı"} · İncele`
                        : (isActive ? "Düello açık" : "Bu yoruma cevap ver →");
                      return `
                      <div class="p-4 rounded-2xl border flex flex-col justify-between gap-3" style="background: var(--surface); border-color: ${isActive ? "var(--terracotta)" : "var(--border)"};">
                        <div>
                          <div class="flex items-center justify-between gap-2 mb-1">
                            <span class="font-serif-display text-lg font-bold" style="color: var(--ink);">${escapeHtml(c.name)}</span>
                            <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full" style="background: var(--gold-soft); color: var(--gold);">${escapeHtml(c.stance)}</span>
                          </div>
                          <div class="text-[10px] uppercase tracking-wider mb-2" style="color: var(--ink-muted);">${escapeHtml(c.tradition)}</div>
                          <p class="text-xs leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(c.response)}</p>
                        </div>
                        <div class="pt-2 border-t flex items-center justify-between gap-2" style="border-color: var(--border);">
                          <button type="button" class="arena-duel-btn text-xs font-semibold transition-opacity hover:opacity-80 text-left" data-arena-idx="${idx}" style="color: ${savedDuel?.verdict?.outcome === "mat" ? "var(--sage)" : "var(--terracotta)"};">
                            ${escapeHtml(btnLabel)}
                          </button>
                          ${savedDuel && savedDuel.rounds.length ? `<span class="text-[10px]" style="color: var(--ink-muted);">${savedDuel.rounds.length}/${savedDuel.maxRounds} tur</span>` : ""}
                        </div>
                      </div>
                      `;
                    }).join("")}
                  </div>
  `;
}

export function buildArenaDuelConsentPanelMarkup({
  canReachBackend = false,
  arenaDuelKeepHistory = true,
  arenaDuelTextConsent = false,
  arenaDuelSubmittedCount = 0,
  userContributionHtml = ""
} = {}) {
  return `
                      <div class="p-3 rounded-xl border text-[11px] space-y-1.5" style="background: var(--bg); border-color: var(--border); color: var(--ink-secondary);">
                        <label class="flex items-center gap-2 cursor-pointer">
                          <input id="arenaDuelKeepHistoryToggle" type="checkbox" ${arenaDuelKeepHistory ? "checked" : ""} />
                          <span>Kişisel düello geçmişini bu cihazda sakla (yalnızca yerel oturum)</span>
                        </label>
                        <label class="flex items-center gap-2 cursor-pointer ${!canReachBackend ? "opacity-50" : ""}">
                          <input id="arenaDuelTextConsentToggle" type="checkbox" ${arenaDuelTextConsent && canReachBackend ? "checked" : ""} ${!canReachBackend ? "disabled" : ""} />
                          <span>Düello metinlerimin ortak model geliştirme havuzunda incelenmesine izin ver (isteğe bağlı, varsayılan kapalı)</span>
                        </label>
                        ${!canReachBackend ? `<div class="text-[10px]" style="color: var(--ink-muted);">Tamamen yerel mod etkin; hiçbir düello veya öğrenme metni dışarı aktarılmaz.</div>` : ""}
                        ${arenaDuelSubmittedCount > 0 ? `<button id="withdrawArenaDuelDataBtn" type="button" class="underline text-[10px]" style="color: var(--terracotta);">Bu düellodan paylaşılan metin kayıtlarını sil</button>` : ""}
                        ${userContributionHtml}
                      </div>
  `;
}

export function buildArenaDuelPanelMarkup({
  duel = null,
  canReachBackend = false,
  arenaDuelKeepHistory = true,
  arenaDuelTextConsent = false,
  arenaDuelSubmittedCount = 0,
  userContributionOptIn = false,
  userContributionDraft = "",
  userContributionStatusMsg = "",
  arenaDuelDraft = "",
  isLoadingArenaDuel = false,
  maxReasonLength = 500,
  verdictLabelsTr = {},
  uncertaintyLabelsTr = {},
  isCorrectiveDialogueEligible = () => false,
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!duel) return "";
  const modeLabel = canReachBackend ? "Hibrit · Gemini + SADE Hakem" : "Tam Yerel · SADE Hakem";
  const currentTurn = Math.min(duel.rounds.length + 1, duel.maxRounds);

  const userContributionHtml = buildUserContributionControlsMarkup({
    canReachBackend,
    userContributionOptIn,
    userContributionDraft,
    userContributionStatusMsg,
    escapeHtml
  });

  const consentPanelHtml = buildArenaDuelConsentPanelMarkup({
    canReachBackend,
    arenaDuelKeepHistory,
    arenaDuelTextConsent,
    arenaDuelSubmittedCount,
    userContributionHtml
  });

  return `
                    <div id="arenaDuelPanel" class="mt-4 p-4 sm:p-6 rounded-2xl border space-y-4" style="background: var(--surface); border-color: var(--terracotta);">
                      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b" style="border-color: var(--border);">
                        <div>
                          <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full" style="background: var(--terracotta-soft); color: var(--terracotta);">Filozoflar Düellosu</span>
                            <span class="text-[11px]" style="color: var(--ink-muted);">${escapeHtml(modeLabel)}</span>
                            <span class="text-[11px] font-semibold" style="color: var(--gold);">Tur ${duel.status === "finished" ? duel.rounds.length : currentTurn} / ${duel.maxRounds}</span>
                          </div>
                          <h4 class="font-serif-display text-xl font-bold mt-1" style="color: var(--ink);">${escapeHtml(duel.philosopher.name)} ile Karşılaşma</h4>
                          <p class="text-[11px] mt-1" style="color: var(--ink-muted);">Bu yanıtlar tarihsel alıntı değildir; ilgili felsefi geleneğin yapay zekâ veya yerel SADE temsiliyle üretilmiş bir sınamadır.</p>
                        </div>
                        <button id="closeArenaDuelBtn" type="button" class="btn-ghost px-3 py-1.5 rounded-full text-xs self-start sm:self-center">Düelloyu Kapat</button>
                      </div>

                      ${consentPanelHtml}

                      <div class="space-y-4 max-w-3xl">
                        <div class="p-4 rounded-xl border" style="background: var(--bg); border-color: var(--border);">
                          <div class="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style="color: var(--gold);">${escapeHtml(duel.philosopher.name)} · Açılış İtirazı</div>
                          <p class="text-sm leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(duel.openingCritique)}</p>
                        </div>

                        ${(duel.rounds || []).map((r, rIdx) => `
                          <div class="space-y-2.5 pt-2 border-t" style="border-color: var(--border);">
                            <div class="p-4 rounded-xl border ml-3 sm:ml-8" style="background: var(--bg-soft, var(--bg)); border-color: var(--border-strong);">
                              <div class="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                                <span class="text-[11px] font-semibold uppercase tracking-wider" style="color: var(--terracotta);">Senin Karşı Argümanın · Tur ${r.round}</span>
                                <span class="text-[10px]" style="color: ${r.relevanceLabel === "ilgisiz" ? "var(--terracotta)" : "var(--sage)"};">${escapeHtml(r.relevanceLabel === "ilgisiz" ? "İlgisiz / bağlantısız" : (r.moveLabels && r.moveLabels.length ? r.moveLabels.slice(0, 2).join(" · ") : (r.relevanceLabel === "ilgili" ? "Konuyla ilgili" : "Yetersiz dayanak")))}</span>
                              </div>
                              <p class="text-sm leading-relaxed" style="color: var(--ink);">${escapeHtml(r.userArgument)}</p>
                            </div>
                            <div class="p-4 rounded-xl border mr-3 sm:mr-8" style="background: var(--bg); border-color: ${r.philosopherConceded ? "var(--sage)" : "var(--border)"};">
                              <div class="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                                <span class="text-[11px] font-semibold uppercase tracking-wider" style="color: var(--gold);">${escapeHtml(duel.philosopher.name)} · ${r.source === "local" ? "Yerel SADE Yedek Yanıtı" : "Hibrit Temsil"}</span>
                                ${r.philosopherConceded ? `<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full" style="background: var(--sage-soft); color: var(--sage);">Dar İddiada Kısmi Kabul</span>` : ""}
                              </div>
                              <p class="text-sm leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(r.philosopherReply)}</p>
                              ${r.sadeNote ? `<p class="text-xs mt-2.5 pt-2 border-t" style="border-color: var(--border); color: var(--ink-muted);">${escapeHtml(r.sadeNote)}</p>` : ""}
                              ${buildArenaRoundFeedbackMarkup({
                                round: r,
                                roundIndex: rIdx,
                                philosopherName: duel.philosopher.name,
                                maxReasonLength,
                                canReachBackend,
                                arenaDuelTextConsent,
                                verdictLabelsTr,
                                uncertaintyLabelsTr,
                                isCorrectiveEligible: Boolean(isCorrectiveDialogueEligible(r.reflectiveReview)),
                                escapeHtml
                              })}
                            </div>
                          </div>
                        `).join("")}
                      </div>

                      ${duel.status === "active" ? `
                        <div class="space-y-2 pt-2 border-t" style="border-color: var(--border);">
                          <textarea id="arenaDuelInput" rows="3" maxlength="600" class="w-full p-3.5 rounded-xl border text-sm leading-relaxed focus:outline-none" style="background: var(--bg); border-color: var(--border-strong); color: var(--ink);" placeholder="${escapeHtml(duel.philosopher.name)}'in bu yorumuna karşı argümanını yaz... (Örn: Somut bir karşı-örnek ver, kavramsal sınır çiz veya 'Ben bunu söylemedim' diye düzelt.)" ${isLoadingArenaDuel ? "disabled" : ""}>${escapeHtml(arenaDuelDraft || "")}</textarea>
                          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <span class="text-[11px]" style="color: var(--ink-muted);">En fazla 600 karakter · Somut örnek, kavramsal sınır veya görüş düzeltmesi tartışmayı ilerletir.</span>
                            <button id="sendArenaDuelBtn" type="button" class="btn-primary px-4 py-2 rounded-full text-xs font-semibold shrink-0 self-end sm:self-center" ${isLoadingArenaDuel ? "disabled" : ""}>
                              ${isLoadingArenaDuel ? `${escapeHtml(duel.philosopher.name)} yanıtlıyor...` : "Karşı Argümanı Gönder"}
                            </button>
                          </div>
                        </div>
                      ` : (duel.verdict ? `
                        <div class="p-4 rounded-xl border space-y-2.5" style="background: var(--bg); border-color: ${duel.verdict.outcome === "kismi_uzlasi" ? "var(--sage)" : "var(--gold)"};">
                          <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="text-xs font-bold px-2.5 py-1 rounded-full" style="background: ${duel.verdict.outcome === "kismi_uzlasi" ? "var(--sage-soft)" : "var(--gold-soft)"}; color: ${duel.verdict.outcome === "kismi_uzlasi" ? "var(--sage)" : "var(--gold)"};">
                              SADE Değerlendirmesi: ${escapeHtml(duel.verdict.badgeTr)}
                            </span>
                            <span class="text-[11px]" style="color: var(--ink-muted);">${escapeHtml(duel.verdict.metricLabelTr || "Diyalektik Etkinlik")}: ${duel.verdict.dialecticalActivityScore}/100</span>
                          </div>
                          <p class="text-sm leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(duel.verdict.summaryTr)}</p>
                          ${duel.verdict.standingClaimTr ? `<p class="text-xs leading-relaxed" style="color: var(--ink-muted);"><strong>Ayakta kalan karşı iddia:</strong> ${escapeHtml(duel.verdict.standingClaimTr)}</p>` : ""}
                          ${duel.verdict.evidenceQuotes && duel.verdict.evidenceQuotes.length ? `
                            <div class="text-xs space-y-1 pt-1" style="color: var(--ink-muted);">
                              <div class="font-semibold">Konuşmadan dayanak:</div>
                              ${duel.verdict.evidenceQuotes.map((q) => `<div class="italic">“${escapeHtml(q)}”</div>`).join("")}
                            </div>
                          ` : ""}
                          ${duel.verdict.movesUsed && duel.verdict.movesUsed.length ? `
                            <div class="flex flex-wrap gap-1.5 pt-1">
                              ${duel.verdict.movesUsed.map((m) => `<span class="text-[10px] px-2 py-0.5 rounded-full border" style="border-color: var(--border-strong); color: var(--ink-muted);">${escapeHtml(m)}</span>`).join("")}
                            </div>
                          ` : ""}
                          <div class="pt-2">
                            <button id="pickAnotherDuelBtn" type="button" class="btn-ghost px-3.5 py-1.5 rounded-full text-xs font-medium">Başka Bir Filozofla Düello Yap</button>
                          </div>
                        </div>
                      ` : "")}
                    </div>
  `;
}

export function buildPhilosopherArenaSectionMarkup({
  arenaCritiques = null,
  isLoadingArena = false,
  arenaDuelHistory = {},
  activeArenaDuel = null,
  getArenaDuelKey = (c, idx) => String(c?.id || c?.name || `arena_${idx}`),
  canReachBackend = false,
  arenaDuelKeepHistory = true,
  arenaDuelTextConsent = false,
  arenaDuelSubmittedCount = 0,
  userContributionOptIn = false,
  userContributionDraft = "",
  userContributionStatusMsg = "",
  arenaDuelDraft = "",
  isLoadingArenaDuel = false,
  maxReasonLength = 500,
  verdictLabelsTr = {},
  uncertaintyLabelsTr = {},
  isCorrectiveDialogueEligible = () => false,
  escapeHtml = defaultEscapeHtml
} = {}) {
  return `
              <!-- Filozoflar Arenası -->
              <div id="philosopherArenaSection" class="marble-card rounded-3xl p-6 sm:p-7 scroll-mt-24">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div>
                    <h3 class="font-serif-display text-xl font-bold flex items-center gap-2">
                      <i data-lucide="swords" class="w-4 h-4" style="color: var(--terracotta);"></i>
                      <span>Filozoflar Arenası</span>
                    </h3>
                    <p class="text-xs mt-0.5" style="color: var(--ink-muted);">Tezini farklı felsefi ekollerin süzgecinden geçir.</p>
                  </div>
                  ${!arenaCritiques && !isLoadingArena ? `
                    <button id="launchArenaBtn" type="button" class="btn-primary px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 self-start sm:self-center">
                      <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                      <span>Arenayı Başlat</span>
                    </button>
                  ` : (arenaCritiques && !isLoadingArena ? `
                    <button id="rotateArenaBtn" type="button" class="btn-ghost px-3.5 py-2 rounded-full text-xs font-medium flex items-center gap-1.5 shrink-0 self-start sm:self-center">
                      <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                      <span>Farklı Filozoflar Çağır</span>
                    </button>
                  ` : "")}
                </div>
                ${isLoadingArena ? `
                  <div class="py-6 text-center text-xs" style="color: var(--ink-muted);">Dört filozof tezini kendi sisteminden değerlendiriyor...</div>
                ` : arenaCritiques ? `
                  ${buildArenaCritiqueCardsMarkup({ arenaCritiques, arenaDuelHistory, activeArenaDuel, getArenaDuelKey, escapeHtml })}
                  ${buildArenaDuelPanelMarkup({
                    duel: activeArenaDuel,
                    canReachBackend,
                    arenaDuelKeepHistory,
                    arenaDuelTextConsent,
                    arenaDuelSubmittedCount,
                    userContributionOptIn,
                    userContributionDraft,
                    userContributionStatusMsg,
                    arenaDuelDraft,
                    isLoadingArenaDuel,
                    maxReasonLength,
                    verdictLabelsTr,
                    uncertaintyLabelsTr,
                    isCorrectiveDialogueEligible,
                    escapeHtml
                  })}
                ` : `
                  <div class="p-4 rounded-2xl border border-dashed text-xs text-center" style="border-color: var(--border-strong); color: var(--ink-muted);">
                    “Arenayı Başlat” dediğinde dört farklı felsefi ekol senin diyalog sonucuna kendi perspektifinden yorum üretir.
                  </div>
                `}
              </div>
  `;
}

export function bindArenaSectionEvents(doc, callbacks = {}) {
  if (!doc) return;
  const arenaBtn = doc.getElementById("launchArenaBtn");
  if (arenaBtn) arenaBtn.addEventListener("click", () => callbacks.onLaunchArena?.());
  const rotateArenaBtn = doc.getElementById("rotateArenaBtn");
  if (rotateArenaBtn) rotateArenaBtn.addEventListener("click", () => callbacks.onRotateArena?.());

  if (typeof doc.querySelectorAll === "function") {
    doc.querySelectorAll(".arena-duel-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-arena-idx"));
        if (!Number.isNaN(idx)) callbacks.onOpenDuel?.(idx);
      });
    });
  }

  const closeArenaDuelBtn = doc.getElementById("closeArenaDuelBtn");
  if (closeArenaDuelBtn) closeArenaDuelBtn.addEventListener("click", () => callbacks.onCloseDuel?.());
  const pickAnotherDuelBtn = doc.getElementById("pickAnotherDuelBtn");
  if (pickAnotherDuelBtn) pickAnotherDuelBtn.addEventListener("click", () => callbacks.onCloseDuel?.());

  const arenaDuelInput = doc.getElementById("arenaDuelInput");
  if (arenaDuelInput) {
    arenaDuelInput.addEventListener("input", (e) => callbacks.onDuelInput?.(e.target.value));
    arenaDuelInput.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        callbacks.onSendDuel?.();
      }
    });
  }
  const sendArenaDuelBtn = doc.getElementById("sendArenaDuelBtn");
  if (sendArenaDuelBtn) sendArenaDuelBtn.addEventListener("click", () => callbacks.onSendDuel?.());

  const jumpToArenaBtn = doc.getElementById("jumpToArenaBtn");
  if (jumpToArenaBtn) jumpToArenaBtn.addEventListener("click", () => callbacks.onJumpToArena?.());

  const keepHistToggle = doc.getElementById("arenaDuelKeepHistoryToggle");
  if (keepHistToggle) keepHistToggle.addEventListener("change", (e) => callbacks.onToggleKeepHistory?.(Boolean(e.target.checked)));

  const textConsentToggle = doc.getElementById("arenaDuelTextConsentToggle");
  if (textConsentToggle) textConsentToggle.addEventListener("change", (e) => callbacks.onToggleTextConsent?.(Boolean(e.target.checked)));

  const withdrawBtn = doc.getElementById("withdrawArenaDuelDataBtn");
  if (withdrawBtn) withdrawBtn.addEventListener("click", () => callbacks.onWithdrawDuelData?.());

  const ucOptInToggle = doc.getElementById("userContributionOptInToggle");
  if (ucOptInToggle) ucOptInToggle.addEventListener("change", (e) => callbacks.onToggleUserContribution?.(Boolean(e.target.checked)));

  const ucInput = doc.getElementById("userContributionInput");
  if (ucInput) ucInput.addEventListener("input", (e) => callbacks.onUserContributionInput?.(e.target.value));

  const ucSubmitBtn = doc.getElementById("submitUserContributionBtn");
  if (ucSubmitBtn) ucSubmitBtn.addEventListener("click", () => callbacks.onSubmitUserContribution?.());

  const ucRevokeBtn = doc.getElementById("revokeUserContributionsBtn");
  if (ucRevokeBtn) ucRevokeBtn.addEventListener("click", () => callbacks.onRevokeUserContributions?.());

  if (typeof doc.querySelectorAll === "function") {
    doc.querySelectorAll(".arena-duel-fb-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rIdx = Number(btn.getAttribute("data-round-idx"));
        const fb = btn.getAttribute("data-fb");
        if (!Number.isNaN(rIdx) && fb) callbacks.onFeedbackClick?.(rIdx, fb);
      });
    });
    doc.querySelectorAll(".arena-duel-fb-reason-input").forEach((area) => {
      area.addEventListener("input", (e) => {
        const rIdx = Number(area.getAttribute("data-round-idx"));
        if (!Number.isNaN(rIdx)) callbacks.onFeedbackReasonInput?.(rIdx, e.target.value);
        try {
          area.style.height = "auto";
          area.style.height = `${Math.min(220, Math.max(60, area.scrollHeight))}px`;
        } catch (_) {}
      });
    });
    doc.querySelectorAll(".arena-duel-fb-save-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rIdx = Number(btn.getAttribute("data-round-idx"));
        if (!Number.isNaN(rIdx)) callbacks.onFeedbackReasonSave?.(rIdx);
      });
    });
    doc.querySelectorAll(".arena-duel-fb-delete-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rIdx = Number(btn.getAttribute("data-round-idx"));
        if (!Number.isNaN(rIdx)) callbacks.onFeedbackReasonDelete?.(rIdx);
      });
    });
    doc.querySelectorAll(".arena-duel-fb-review-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rIdx = Number(btn.getAttribute("data-round-idx"));
        if (!Number.isNaN(rIdx)) callbacks.onRequestReflectiveReview?.(rIdx);
      });
    });
    doc.querySelectorAll(".arena-duel-corrective-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rIdx = Number(btn.getAttribute("data-round-idx"));
        if (!Number.isNaN(rIdx)) callbacks.onRequestCorrectiveDialogue?.(rIdx);
      });
    });
  }
}
