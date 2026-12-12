/**
 * Result Portrait, Maieutic Synthesis, Principles & Tensions Presentation Module
 * (Frontend Modularization Phase 3A).
 * Pure markup builders for the philosophical portrait hero, adaptive deepening card,
 * maieutic narrative + user voice claims, principles/tensions grid, and final question.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildPortraitHeroMarkup({
  portrait = {},
  hybridPortrait = null,
  isSynthesizingPortrait = false,
  socratestImg = "",
  followUpPilotReportHtml = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  return `
          <!-- 1. Senin Felsefi Portren (Primary Result Hero) -->
          <div class="marble-card rounded-3xl p-6 sm:p-8 relative overflow-hidden">
            <div class="flex flex-col sm:flex-row items-center sm:items-start gap-5">
              <div class="w-24 h-24 rounded-full overflow-hidden border-2 shrink-0 shadow-md" style="border-color: var(--gold); width: 6rem; height: 6rem; overflow: hidden;">
                <img src="${socratestImg}" alt="Socrates" class="w-full h-full object-cover" style="width: 100%; height: 100%; object-fit: cover;" />
              </div>
              <div class="text-center sm:text-left flex-1 space-y-2.5">
                <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] uppercase tracking-[0.18em] font-semibold" style="background: var(--gold-soft); color: var(--gold);">
                  <span>Senin Felsefi Portren</span>
                  <span>·</span>
                  <span>${escapeHtml(portrait.topic)}</span>
                </div>
                <h1 id="portraitMainTitle" class="font-serif-display text-3xl sm:text-4xl font-bold tracking-tight" style="color: var(--ink);">
                  ${escapeHtml(hybridPortrait?.portraitTitle || portrait.portraitTitle)}
                </h1>
                <div class="inline-flex items-center gap-1.5 text-[11px] font-medium" style="color: var(--ink-muted);">
                  <span id="portraitSourceBadge">${hybridPortrait ? "SADE kanıtları · Gemini özgün sentezi" : (isSynthesizingPortrait ? "SADE kanıtları · Özgün sentez hazırlanıyor..." : "SADE yerel kanıt sentezi")}</span>
                </div>
                ${followUpPilotReportHtml}
                <p id="portraitMainSummary" class="text-sm sm:text-base leading-relaxed" style="color: var(--ink-secondary);">
                  ${escapeHtml(hybridPortrait?.portraitSummary || portrait.portraitSummary)}
                </p>
                ${portrait.uncertaintyWarnings && portrait.uncertaintyWarnings.length ? `
                  <div class="p-3 rounded-2xl border text-xs leading-relaxed text-left" style="background: var(--bg); border-color: var(--border-strong); color: var(--ink-muted);">
                    ${portrait.uncertaintyWarnings.map((w) => `<div>• ${escapeHtml(w.messageTr)}</div>`).join("")}
                  </div>
                ` : ""}
                <p class="text-[11px] italic pt-1" style="color: var(--ink-muted);">${escapeHtml(portrait.disagreementNoticeTr)}</p>
              </div>
            </div>
          </div>
      `;
}

export function buildArenaQuickEntryMarkup() {
  return `
          <div id="arenaQuickEntryCard" class="marble-card rounded-3xl p-4 sm:p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3" style="background: var(--surface); border-color: var(--border-strong);">
            <div class="space-y-1">
              <div class="text-[11px] uppercase tracking-[0.16em] font-semibold" style="color: var(--terracotta);">FİLOZOFLAR ARENASI · 3 TURLUK SINAŞMA</div>
              <h3 class="font-serif-display text-lg font-bold" style="color: var(--ink);">Görüşünü bir filozofla sına.</h3>
              <p class="text-xs leading-relaxed" style="color: var(--ink-secondary);">Dört farklı gelenekten filozofun açılış itirazını oku, birini seç ve üç turda karşı argümanını savun.</p>
            </div>
            <button type="button" id="jumpToArenaBtn" class="btn-primary rounded-full px-4 py-2 text-xs font-semibold shrink-0 self-start sm:self-center">
              Arenaya Git →
            </button>
          </div>
      `;
}

export function buildAdaptiveDeepeningCardMarkup({
  adaptiveDeepeningOffer = null,
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!adaptiveDeepeningOffer?.shouldOffer) return "";
  return `
            <div id="adaptiveDeepeningCard" class="marble-card rounded-3xl p-5 sm:p-6 border space-y-3" style="background: color-mix(in srgb, var(--gold-soft) 24%, var(--surface)); border-color: var(--gold);">
              <div class="flex items-start justify-between gap-4 flex-wrap">
                <div class="space-y-1.5 flex-1 min-w-[220px]">
                  <div class="text-[11px] uppercase tracking-[0.16em] font-semibold" style="color: var(--gold);">SADE · ADAPTİF DERİNLEŞME (+1 TUR)</div>
                  <h3 class="font-serif-display text-lg sm:text-xl font-bold" style="color: var(--ink);">${escapeHtml(adaptiveDeepeningOffer.invitationTitleTr)}</h3>
                  <p class="text-xs sm:text-sm leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(adaptiveDeepeningOffer.invitationBodyTr)}</p>
                </div>
                <button type="button" id="adaptiveDeepeningBtn" class="btn-primary rounded-full px-5 py-2.5 text-xs sm:text-sm font-semibold shrink-0 self-center">
                  ${escapeHtml(adaptiveDeepeningOffer.buttonLabelTr)}
                </button>
              </div>
            </div>
          `;
}

export function buildClaimWithVoiceMarkup({
  claim = {},
  openEvidenceClaimId = null,
  openCorrectionClaimId = null,
  escapeHtml = defaultEscapeHtml
} = {}) {
  const isEvOpen = openEvidenceClaimId === claim.claimId;
  const isCorrOpen = openCorrectionClaimId === claim.claimId;
  const statusLabel = claim.isTentative ? "Geçici yorum" : "Doğrulanmış ifade";
  return `
          <div class="p-4 rounded-2xl border space-y-2.5" style="background: var(--bg); border-color: var(--border);">
            <div class="flex items-start justify-between gap-2 flex-wrap">
              <p class="text-sm leading-relaxed font-medium flex-1" style="color: var(--ink);">${escapeHtml(claim.textTr)}</p>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0" style="background: ${claim.isTentative ? "var(--gold-soft)" : "var(--olive-soft)"}; color: ${claim.isTentative ? "var(--gold)" : "var(--olive)"};">${statusLabel}</span>
            </div>
            <div class="flex flex-wrap items-center gap-3 text-[11px]">
              <button type="button" data-evidence-claim="${escapeHtml(claim.claimId)}" class="toggle-evidence-btn font-semibold hover:underline" style="color: var(--gold);" aria-expanded="${isEvOpen ? "true" : "false"}">
                ${isEvOpen ? "Dayanağı gizle" : "Bu çıkarıma nasıl ulaştık?"}
              </button>
              <button type="button" data-correct-claim="${escapeHtml(claim.claimId)}" class="toggle-correction-btn hover:underline" style="color: var(--ink-muted);" aria-expanded="${isCorrOpen ? "true" : "false"}">
                Bu yorum beni tam yansıtmıyor
              </button>
            </div>
            ${isEvOpen ? `
              <div class="p-3 rounded-xl border text-xs space-y-1.5" style="background: var(--surface); border-color: var(--border);">
                ${claim.supportingQuote ? `
                  ${claim.supportingQuestion ? `<div style="color: var(--ink-muted);"><strong>İlgili soru:</strong> ${escapeHtml(claim.supportingQuestion)}</div>` : ""}
                  <div style="color: var(--ink);"><strong>Senin sözün:</strong> “${escapeHtml(claim.supportingQuote)}”</div>
                  <div class="text-[11px]" style="color: var(--ink-secondary);"><strong>Bağlantı:</strong> Bu ifade, yukarıdaki ${escapeHtml(claim.relevantContext || "diyalog yanıtın")} esas alınarak oluşturuldu · <strong>Durum:</strong> ${statusLabel}</div>
                ` : `
                  <div style="color: var(--ink-muted);">Bu ifade için doğrudan yanıt dayanağı kaydedilmemiş; bu nedenle kesin kullanıcı görüşü olarak değil sistem yorumu olarak değerlendirilmelidir.</div>
                `}
              </div>
            ` : ""}
            ${isCorrOpen ? `
              <div class="p-3.5 rounded-xl border space-y-2.5 text-xs" style="background: var(--surface); border-color: var(--gold);">
                <div class="font-semibold" style="color: var(--ink);">Bu yorumu nasıl güncellemek istersin?</div>
                <textarea data-correction-input="${escapeHtml(claim.claimId)}" rows="2" class="w-full rounded-xl border px-3 py-2 text-xs focus:outline-none" style="background: var(--bg); border-color: var(--border); color: var(--ink);" placeholder="Kendi ifadeni veya açıklamanı yaz...">${escapeHtml(claim.textTr)}</textarea>
                <div class="flex flex-wrap gap-2">
                  <button type="button" data-corr-action="edit_statement" data-corr-target="${escapeHtml(claim.statementId || claim.claimId)}" data-corr-claim="${escapeHtml(claim.claimId)}" data-corr-orig="${escapeHtml(claim.supportingQuote || claim.textTr)}" data-corr-sys="${escapeHtml(claim.textTr)}" class="portrait-corr-submit-btn btn-primary px-3 py-1.5 rounded-full text-[11px] font-semibold">İfadeyi düzelt</button>
                  <button type="button" data-corr-action="add_user_note" data-corr-target="${escapeHtml(claim.statementId || claim.claimId)}" data-corr-claim="${escapeHtml(claim.claimId)}" data-corr-orig="${escapeHtml(claim.supportingQuote || claim.textTr)}" data-corr-sys="${escapeHtml(claim.textTr)}" class="portrait-corr-submit-btn btn-ghost px-3 py-1.5 rounded-full text-[11px] font-semibold">Kendi açıklamamı ekle</button>
                  <button type="button" data-corr-action="remove_interpretation" data-corr-target="${escapeHtml(claim.statementId || claim.claimId)}" data-corr-claim="${escapeHtml(claim.claimId)}" data-corr-orig="${escapeHtml(claim.supportingQuote || claim.textTr)}" data-corr-sys="${escapeHtml(claim.textTr)}" class="portrait-corr-submit-btn btn-ghost px-3 py-1.5 rounded-full text-[11px] font-semibold" style="color: var(--terracotta);">Bu yorumu kaldır</button>
                  <button type="button" data-probe-topic="${escapeHtml(claim.textTr)}" class="portrait-probe-further-btn btn-ghost px-3 py-1.5 rounded-full text-[11px] font-semibold">Biraz daha sorgula</button>
                </div>
              </div>
            ` : ""}
          </div>
        `;
}

export function buildMaieuticSynthesisMarkup({
  portrait = {},
  hybridPortrait = null,
  openEvidenceClaimId = null,
  openCorrectionClaimId = null,
  escapeHtml = defaultEscapeHtml
} = {}) {
  return `
          <!-- 2. Diyalogda Kendin Hakkında Ne Keşfettin? (Maieutic Synthesis + User Voice) -->
          <div class="marble-card rounded-3xl p-6 sm:p-7 space-y-4" id="maieuticSynthesisSection">
            <div>
              <div class="text-[11px] uppercase tracking-[0.18em] font-semibold mb-1" style="color: var(--gold);">Diyalogda Kendin Hakkında Ne Keşfettin?</div>
              <h2 class="font-serif-display text-2xl sm:text-3xl font-bold" style="color: var(--ink);">Düşüncelerinin Diyalog Boyunca Gelişimi</h2>
            </div>
            <p id="maieuticNarrativeText" class="text-sm sm:text-base leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(hybridPortrait?.maieuticSynthesis || portrait.maieuticNarrativeTr)}</p>

            ${portrait.philosophicalStrengths && portrait.philosophicalStrengths.length ? `
              <div class="pt-2 space-y-2">
                <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--olive);">Gözlemlenen Sorgulama Biçimleri</div>
                <ul class="space-y-1.5 text-sm" style="color: var(--ink-secondary);">
                  ${portrait.philosophicalStrengths.map((s) => `<li class="flex items-start gap-2"><span style="color: var(--olive);">◆</span><span>${escapeHtml(s.textTr)}</span></li>`).join("")}
                </ul>
              </div>
            ` : ""}

            ${portrait.confirmedPositions && portrait.confirmedPositions.length ? `
              <div class="pt-3 space-y-3" id="confirmedPositionsVoiceSection">
                <div class="text-xs font-semibold uppercase tracking-wider" style="color: var(--gold);">Düşüncelerinin Dayanakları (Kendi İfadelerin)</div>
                ${portrait.confirmedPositions.slice(0, 5).map((claim) => buildClaimWithVoiceMarkup({
                  claim,
                  openEvidenceClaimId,
                  openCorrectionClaimId,
                  escapeHtml
                })).join("")}
              </div>
            ` : ""}
          </div>
      `;
}

export function buildPrinciplesAndTensionsMarkup({
  portrait = {},
  escapeHtml = defaultEscapeHtml
} = {}) {
  const principles = portrait.reasoningPrinciples || [];
  const tensions = portrait.philosophicalTensions || [];
  const hypotheticals = portrait.hypotheticalInterpretations || [];
  if (!principles.length && !tensions.length && !hypotheticals.length) return "";

  return `
            <div id="principlesAndTensionsGrid" class="grid grid-cols-1 ${(principles.length && (tensions.length || hypotheticals.length)) ? "md:grid-cols-2" : ""} gap-5">
              ${principles.length ? `
                <div class="marble-card rounded-3xl p-5 sm:p-6 space-y-3">
                  <div class="text-[11px] uppercase tracking-[0.16em] font-semibold" style="color: var(--gold);">Düşüncelerini Hangi İlkeler Yönlendiriyor?</div>
                  <div class="space-y-2.5">
                    ${principles.map((p) => `
                      <div class="p-3.5 rounded-2xl border text-xs sm:text-sm leading-relaxed" style="background: var(--bg); border-color: var(--border); color: var(--ink-secondary);">
                        ${escapeHtml(p.textTr)}
                      </div>
                    `).join("")}
                  </div>
                </div>
              ` : ""}

              ${(tensions.length || hypotheticals.length) ? `
                <div class="marble-card rounded-3xl p-5 sm:p-6 space-y-3">
                  <div class="text-[11px] uppercase tracking-[0.16em] font-semibold" style="color: var(--terracotta);">Düşünsel Gerilimlerin ve Açık Meselelerin</div>
                  <div class="space-y-2.5">
                    ${tensions.map((t) => `
                      <div class="p-3.5 rounded-2xl border text-xs sm:text-sm leading-relaxed" style="background: var(--bg); border-color: ${t.isFormalContradiction ? "var(--terracotta)" : "var(--border)"}; color: var(--ink-secondary);">
                        <div class="text-[10px] uppercase tracking-wider font-bold mb-1" style="color: ${t.isFormalContradiction ? "var(--terracotta)" : "var(--gold)"};">${t.isFormalContradiction ? "Doğrulanmış Biçimsel Çelişki" : "Değer Gerilimi / Açık Soru (Hata Değil)"}</div>
                        ${escapeHtml(t.textTr)}
                      </div>
                    `).join("")}
                    ${hypotheticals.map((h) => `
                      <div class="p-3.5 rounded-2xl border border-dashed text-xs leading-relaxed" style="background: var(--bg); border-color: var(--border-strong); color: var(--ink-muted);">
                        <div class="text-[10px] uppercase tracking-wider font-bold mb-1" style="color: var(--ink-muted);">Varsayımsal İfade (Kişisel İnanç Olarak Kaydedilmedi)</div>
                        ${escapeHtml(h.textTr)}
                      </div>
                    `).join("")}
                  </div>
                </div>
              ` : ""}
            </div>
          `;
}

export function buildFinalQuestionMarkup({
  portrait = {},
  hybridPortrait = null,
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!portrait.finalQuestion) return "";
  return `
        <div class="marble-card rounded-3xl p-6 sm:p-8 text-center space-y-4" id="socratesFinalQuestionSection" style="background: color-mix(in srgb, var(--gold-soft) 35%, var(--surface));">
          <div class="text-[11px] uppercase tracking-[0.2em] font-semibold" style="color: var(--gold);">${escapeHtml(portrait.finalQuestion.headingTr)}</div>
          <blockquote id="socratesFinalQuestionText" class="font-serif-display italic text-xl sm:text-2xl leading-relaxed max-w-2xl mx-auto" style="color: var(--ink);">
            “${escapeHtml(hybridPortrait?.closingQuestion || portrait.finalQuestion.questionText)}”
          </blockquote>
          <p class="text-[11px] max-w-xl mx-auto" style="color: var(--ink-muted);">${escapeHtml(portrait.finalQuestion.disclaimerTr)}</p>
          <div class="pt-1">
            <button id="launchFinalQuestionBtn" type="button" class="btn-primary px-6 py-2.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-2">
              <i data-lucide="compass" class="w-4 h-4"></i>
              <span>${escapeHtml(portrait.finalQuestion.actionLabelTr)}</span>
            </button>
          </div>
        </div>
      `;
}
