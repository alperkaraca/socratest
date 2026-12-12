/**
 * Welcome View Presentation Module (Frontend Modularization Phase 3A).
 * Pure markup builder for the landing screen; receives all state slices
 * and pre-rendered sub-blocks as explicit parameters without owning state.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildWelcomeViewMarkup({
  openingDilemmas = [],
  dialogueModes = [],
  socratestImg = "",
  activeModeConfig = { label: "", sub: "" },
  privacyMode = "hybrid",
  manualBoxOpen = false,
  welcomeOptionsOpen = false,
  dialogueMode = "standard",
  followUpPilotRequested = false,
  followUpLearningRequested = false,
  devMode = false,
  sessionRecoveryBannerHtml = "",
  guidedPreferenceMemoryHtml = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  const domainPills = (openingDilemmas || []).map((d) => `
        <button type="button" data-domain-id="${escapeHtml(d.id)}" class="domain-start-btn btn-ghost px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium flex items-center gap-1.5">
          <i data-lucide="${escapeHtml(d.icon)}" class="w-3.5 h-3.5" style="color: var(--gold);"></i>
          <span>${escapeHtml(d.domain)}</span>
        </button>
      `).join("");

  const modeLabel = escapeHtml(activeModeConfig?.label || "");
  const modeSub = escapeHtml(activeModeConfig?.sub || "");

  return `
        <section class="welcome-hero animate-stage text-center pt-4 sm:pt-8">
          <div class="welcome-portrait relative w-32 h-32 sm:w-36 sm:h-36 mx-auto mb-7">
            <svg class="orbital-ring absolute -inset-2.5 w-[calc(100%+20px)] h-[calc(100%+20px)]" viewBox="0 0 160 160" fill="none">
              <circle cx="80" cy="80" r="76" stroke="var(--gold)" stroke-width="1" stroke-dasharray="4 7" opacity="0.65" />
              <circle cx="80" cy="4" r="3" fill="var(--terracotta)" />
            </svg>
            <div class="w-full h-full rounded-full overflow-hidden border-2 shadow-lg relative z-10" style="border-color: var(--gold); background: var(--surface);">
              <img src="${socratestImg}" alt="Socrates mermer büstü" class="w-full h-full object-cover" />
            </div>
          </div>

          <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] uppercase tracking-[0.2em] font-semibold mb-4" style="background: var(--gold-soft); color: var(--gold);">
            <span>ΓΝΩΘΙ ΣΕΑΥΤΟΝ · Kendini Bil</span>
          </div>

          <h1 class="font-serif-display text-4xl sm:text-6xl font-bold tracking-tight leading-[1.08] mb-4" style="color: var(--ink);">
            Sorularla Düşünce Doğuran<br class="hidden sm:inline" /> Akılcı Diyalog
          </h1>

          <p class="welcome-intro max-w-xl mx-auto text-sm sm:text-base leading-relaxed mb-8" style="color: var(--ink-secondary);">
            Gündelik bir soruyla başla. Ne düşündüğünü yaz, Socrates de yanıtından yola çıkarak bir sonraki soruyu sorsun.
          </p>

          ${sessionRecoveryBannerHtml}
          <div class="flex flex-col sm:flex-row items-center justify-center gap-3 mb-3">
            <button id="startGuidedBtn" type="button" class="btn-primary px-7 py-3.5 rounded-full text-sm sm:text-base font-semibold flex items-center gap-2.5 w-full sm:w-auto justify-center" aria-describedby="guidedStartHelp">
              <span>Diyaloğa Başla</span>
              <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </button>
            <button id="toggleManualBoxBtn" type="button" class="btn-ghost px-6 py-3.5 rounded-full text-sm sm:text-base font-semibold flex items-center gap-2 w-full sm:w-auto justify-center" style="border-color: var(--gold); color: var(--ink);">
              <i data-lucide="feather" class="w-4 h-4" style="color: var(--gold);"></i>
              <span>Kendi Konunu Yaz</span>
            </button>
          </div>
          <p id="guidedStartHelp" class="text-xs mb-5" style="color: var(--ink-secondary);">${privacyMode !== "full_local" ? "3 soru · Hibrit mod: soru ve portre için yapay zekâ servisine iletilir (gizlilikten yerel moda geçebilirsin)." : "3 soru · Yerel mod: yanıtların yalnızca bu tarayıcıda işlenir."}</p>
          ${guidedPreferenceMemoryHtml}

          <!-- Manuel Diyalog Konusu / Soru Kutusu -->
          <div id="manualTopicPanel" class="${manualBoxOpen ? "" : "hidden"} marble-card rounded-2xl p-5 sm:p-6 text-left max-w-2xl mx-auto mb-8 animate-stage">
            <div class="flex items-center justify-between gap-2 mb-2.5">
              <span class="text-xs uppercase tracking-[0.16em] font-semibold flex items-center gap-1.5" style="color: var(--terracotta);">
                <i data-lucide="feather" class="w-3.5 h-3.5"></i>
                <span>Socrates'e Kendi Konunu veya Sorunu Ver</span>
              </span>
              <span id="manualTopicCharCount" class="text-[11px]" style="color: var(--ink-muted);">0 / 260</span>
            </div>
            <p class="text-xs mb-3 leading-relaxed" style="color: var(--ink-muted);">
              Bir felsefi soru sorabilir ya da tartışmak istediğin herhangi bir konuyu yazabilirsin. Socrates seçili <strong>${modeLabel} (${modeSub})</strong> akışını bu eksende şekillendirecek.
            </p>
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3 px-2.5 py-1.5 rounded-xl border text-[11px]" style="background: var(--bg); border-color: var(--border); color: var(--ink-muted);">
              <label for="welcomePrivacyModeSelect" class="font-medium flex items-center gap-1.5" style="color: var(--ink-secondary);">
                <i data-lucide="shield-check" class="w-3.5 h-3.5" style="color: var(--olive);"></i>
                <span>Çalışma Modu:</span>
              </label>
              <select id="welcomePrivacyModeSelect" class="rounded-lg border px-2 py-1 text-[11px] focus:outline-none" style="background: var(--surface); border-color: var(--border); color: var(--ink);">
                <option value="hybrid" ${privacyMode === "hybrid" ? "selected" : ""}>Hibrit (Konu ve yanıtlar soru üretimi için sunucuya gider)</option>
                <option value="semantic_local" ${privacyMode === "semantic_local" ? "selected" : ""}>Semantik Yalnızca Yerel (Önerme analizi yerel; diyalog sorusu hibrit)</option>
                <option value="full_local" ${privacyMode === "full_local" ? "selected" : ""}>Tamamen Yerel (Konu ve yanıtlar sunucuya gönderilmez)</option>
              </select>
            </div>
            <p id="welcomeModeScopeNote" class="text-[11px] mb-3 leading-relaxed" style="color: var(--ink-muted);">
              ${privacyMode === "full_local"
                ? "Tamamen Yerel mod etkin: Yazdığın konu ve yanıtlar yalnızca tarayıcında işlenir, sunucuya gönderilmez."
                : (privacyMode === "semantic_local"
                    ? "Semantik Yalnızca Yerel mod etkin: Serbest yanıt önerme ayrıştırması tarayıcıda yapılır; diyalog sorusu üretimi için konu/yanıt hibrit servise gönderilebilir."
                    : "Hibrit mod etkin: Seçtiğin konu ve yanıtlar soru üretimi için /api/socratest servisine gönderilir.")}
            </p>
            <div class="flex flex-col sm:flex-row gap-2.5">
              <textarea id="manualTopicInput" rows="2" maxlength="260" placeholder="Örn: Yapay zekâ bilinç kazanırsa hakları olmalı mı? veya 'Yalnızlık ve başarı'..." class="flex-1 rounded-xl border px-3.5 py-2.5 text-sm resize-none focus:outline-none" style="background: var(--bg); border-color: var(--border); color: var(--ink);"></textarea>
              <button id="startManualBtn" type="button" class="btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0 sm:self-end">
                <span>Başlat</span>
                <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>

          <details id="welcomeMoreOptions" class="max-w-2xl mx-auto mb-5" ${welcomeOptionsOpen ? "open" : ""}>
            <summary class="cursor-pointer text-sm font-semibold rounded-xl px-3 py-2" style="color: var(--ink-secondary);">Diğer diyalog seçenekleri</summary>
            <div class="mt-3">
              <!-- Diyalog Modu Seçici -->
              <div class="welcome-modes inline-flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-2xl sm:rounded-full border mb-6" style="background: var(--surface); border-color: var(--border);">
                ${(dialogueModes || []).map((m) => `
                  <button type="button" data-mode-id="${escapeHtml(m.id)}" class="dialogue-mode-btn px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all" style="${dialogueMode === m.id ? "background: var(--terracotta); color: #FCF9F2;" : "color: var(--ink-secondary);"}">
                    <i data-lucide="${escapeHtml(m.icon)}" class="w-3.5 h-3.5"></i>
                    <span>${escapeHtml(m.label)}</span>
                    <span class="opacity-85 text-[10px]">· ${escapeHtml(m.sub)}</span>
                  </button>
                `).join("")}
              </div>

              <div class="flex justify-center mb-4">
                <button id="startRandomBtn" type="button" class="btn-ghost px-7 py-3.5 rounded-full text-sm sm:text-base font-semibold flex items-center gap-2.5 w-full sm:w-auto justify-center">
                  <i data-lucide="sparkles" class="w-4 h-4"></i>
                  <span>Rastgele Diyaloğa Başla</span>
                  <i data-lucide="arrow-right" class="w-4 h-4"></i>
                </button>
              </div>

              <div class="max-w-xl mx-auto mb-5 text-left">
                <label class="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold" style="color: var(--ink-secondary);">
                  <input id="followUpPilotOptIn" type="checkbox" aria-describedby="followUpPilotConsent" ${followUpPilotRequested ? "checked" : ""} />
                  Bu diyalogda soru karşılaştırmasına katıl
                </label>
                <p id="followUpPilotConsent" class="text-xs mt-1" style="color: var(--ink-muted);">
                  Uygun bir takip sorusu rastgele seçilir. Katılım ve oy vermek isteğe bağlıdır. Pilot toplamları bu sekmede kalır.
                </p>
                <div id="followUpLearningConsentBlock" class="mt-2" ${followUpPilotRequested ? "" : "hidden"}>
                  <label class="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold" style="color: var(--ink-secondary);">
                    <input id="followUpLearningOptIn" type="checkbox" aria-describedby="followUpLearningConsent"
                      ${followUpLearningRequested ? "checked" : ""} />
                    Bu pilotta öğrenme kaydı oluştur
                  </label>
                  <p id="followUpLearningConsent" class="text-xs mt-1" style="color: var(--ink-muted);">
                    Gerekçe türü, sayısal özellikler, gösterilen soru türü ve oyun bu sekmede tutulur. Yanıt metnin öğrenme kaydına eklenmez.
                  </p>
                </div>
              </div>

              <div class="marble-card rounded-2xl p-5 sm:p-6 text-left max-w-2xl mx-auto">
                <div class="flex items-center justify-between gap-2 mb-3.5 flex-wrap">
                  <span class="text-xs uppercase tracking-[0.16em] font-semibold" style="color: var(--ink-muted);">Veya Belirli Bir Konuyla Başla</span>
                  <span id="welcomeModeStageBadge" class="text-xs font-medium" style="color: var(--ink-muted);">${modeSub}lı ${modeLabel}</span>
                </div>
                <div class="flex flex-wrap gap-2">
                  ${domainPills}
                </div>
              </div>
            </div>
          </details>

          ${devMode ? `
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-8 max-w-2xl mx-auto text-left">
              <div class="p-4 rounded-xl border" style="background: var(--surface); border-color: var(--gold);">
                <i data-lucide="git-branch" class="w-4 h-4 mb-2" style="color: var(--terracotta);"></i>
                <div class="font-semibold text-sm mb-1">Hibrit Üretim</div>
                <p class="text-xs leading-relaxed" style="color: var(--ink-muted);">Cloudflare Workers üzerinde Gemini API ile tekrarsız sorular, çevrimdışında yerleşik yedek motor.</p>
              </div>
              <div class="p-4 rounded-xl border" style="background: var(--surface); border-color: var(--gold);">
                <i data-lucide="scale" class="w-4 h-4 mb-2" style="color: var(--gold);"></i>
                <div class="font-semibold text-sm mb-1">Elenchus Motoru</div>
                <p class="text-xs leading-relaxed" style="color: var(--ink-muted);">Önceki ilkelerinle çeliştiğinde algoritma mantıksal çelişki ile değer gerilimini ayrıştırır.</p>
              </div>
              <div class="p-4 rounded-xl border" style="background: var(--surface); border-color: var(--gold);">
                <i data-lucide="compass" class="w-4 h-4 mb-2" style="color: var(--olive);"></i>
                <div class="font-semibold text-sm mb-1">Düşünce Portresi</div>
                <p class="text-xs leading-relaxed" style="color: var(--ink-muted);">6 felsefi eksende çok boyutlu vektör analizi, veri güveni ve argüman haritası çıkarılır.</p>
              </div>
            </div>
            <div class="mt-4 flex justify-center">
              <button id="s07OpenDevKnowledgeLabBtn" type="button" class="px-4 py-2 rounded-xl border text-xs font-semibold transition-colors" style="border-color: var(--gold); color: var(--gold); background: rgba(201,168,76,0.08);">
                Felsefi Bilgi Laboratuvarı & Ontoloji Grafı (?dev=1)
              </button>
            </div>
          ` : ""}
        </section>
      `;
}
