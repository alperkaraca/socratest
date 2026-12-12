/**
 * SocraTest Frontend Modularization — Phase 2
 * Pure presentation renderer and event binder for the Dialogue Archive / History modal.
 *
 * Receives read-only archive/filter props and emits user actions via callbacks.
 * Never mutates global application state directly.
 */

import { clamp } from "./dom-helpers.js";

const DEFAULT_ESCAPE = (value) => String(value == null ? "" : value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildHistoryModalMarkup({
  savedArchive = [],
  historyRangeDays = 30,
  selectedArchiveId = null,
  nowMs = Date.now(),
  escapeHtml = DEFAULT_ESCAPE
} = {}) {
  const archiveInfoBanner = `
        <div class="p-3 rounded-2xl border text-[11px] leading-relaxed mb-3" style="background: var(--bg); border-color: var(--border); color: var(--ink-secondary);">
          <strong>Diyalog Arşivi nedir?</strong> Tamamladığın oturumların özeti yalnızca bu tarayıcıda (<code>localStorage</code>) saklanır; <em>Felsefi Hafızam</em> kapalı olsa bile burada görünür ve sayfa yenilendiğinde kalır. Sonraki diyaloglarda hatırlama için <strong>Felsefi Hafızam</strong> ayarlarını ayrıca yönetebilirsin.
        </div>
      `;

  const archiveList = Array.isArray(savedArchive) ? savedArchive : [];
  if (!archiveList.length) {
    return {
      isEmpty: true,
      filteredCount: 0,
      avgConsistency: 0,
      html: archiveInfoBanner + `
          <div class="text-center py-6 space-y-2">
            <i data-lucide="scroll-text" class="w-8 h-8 mx-auto opacity-40" style="color: var(--gold);"></i>
            <p class="text-sm font-medium">Henüz tamamlanmış bir diyalog yok (0 / 2)</p>
            <p class="text-xs max-w-sm mx-auto" style="color: var(--ink-muted);">Gelişim grafiğini oluşturmak için en az <strong>2 tamamlanmış diyalog</strong> gerekir. İlk diyaloğunu tamamladığında özeti burada görünür.</p>
          </div>
        `
    };
  }

  const rangeDays = historyRangeDays || 30;
  const cutoff = nowMs - rangeDays * 24 * 60 * 60 * 1000;
  const filtered = archiveList.filter(item => !item.timestamp || item.timestamp >= cutoff);
  const avgConsistency = filtered.length
    ? Math.round(filtered.reduce((s, it) => s + (Number(it.consistency) || 0), 0) / filtered.length)
    : 0;

  // Build mini SVG consistency sparkline (chronological order)
  const chrono = [...filtered].reverse();
  let chartHTML = "";
  if (chrono.length >= 2) {
    const w = 360;
    const h = 84;
    const pad = 14;
    const pts = chrono.map((it, i) => {
      const x = pad + (i / (chrono.length - 1)) * (w - pad * 2);
      const norm = clamp(((Number(it.consistency) || 50) - 35) / 65, 0, 1);
      const y = h - pad - norm * (h - pad * 2);
      return { x: x.toFixed(1), y: y.toFixed(1), val: it.consistency };
    });
    const poly = pts.map(p => `${p.x},${p.y}`).join(" ");
    const dots = pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="var(--terracotta)" stroke="var(--surface)" stroke-width="1.5" />`).join("");
    chartHTML = `
          <svg viewBox="0 0 ${w} ${h}" class="w-full h-20 overflow-visible">
            <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="var(--border)" stroke-width="1" />
            <polyline fill="none" stroke="var(--olive)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${poly}" />
            ${dots}
          </svg>
        `;
  } else {
    chartHTML = `<p class="text-[11px] italic py-2" style="color: var(--ink-muted);">${chrono.length === 1 ? "Şu an 1 tamamlanmış diyalog var (1 / 2). Gelişim eğrisini çizmek için 1 diyalog daha tamamlamalısın." : "Gelişim eğrisini çizmek için en az 2 tamamlanmış diyalog gerekir (0 / 2)."}</p>`;
  }

  const rangePills = [30, 90, 365].map(d => `
        <button type="button" data-history-days="${d}" class="history-range-btn px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors" style="${rangeDays === d ? 'background: var(--terracotta); color: #FCF9F2;' : 'background: var(--surface); color: var(--ink-muted); border: 1px solid var(--border);'}">
          ${d} Gün
        </button>
      `).join("");

  const evolutionPanel = `
        <div class="p-4 rounded-2xl border mb-4" style="background: var(--bg); border-color: var(--border);">
          <div class="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
            <span class="text-[10px] uppercase tracking-[0.16em] font-semibold" style="color: var(--gold);">Entelektüel Gelişim · Son ${rangeDays} Gün</span>
            <div class="flex items-center gap-1.5">${rangePills}</div>
          </div>
          <div class="grid grid-cols-2 gap-3 mb-2">
            <div>
              <div class="text-[10px] uppercase" style="color: var(--ink-muted);">Ortalama Tutarlılık</div>
              <div class="font-serif-display text-2xl font-bold" style="color: var(--olive);">%${avgConsistency}</div>
            </div>
            <div>
              <div class="text-[10px] uppercase" style="color: var(--ink-muted);">Diyalog Sayısı</div>
              <div class="font-serif-display text-2xl font-bold" style="color: var(--ink);">${filtered.length}</div>
            </div>
          </div>
          ${chartHTML}
        </div>
      `;

  const listHTML = filtered.length
    ? filtered.map((item, idx) => {
        const itemKey = String(item.dialogueId || item.id || idx);
        const isExpanded = selectedArchiveId === itemKey;
        const hasEvidence = Array.isArray(item.confirmedPositions) && item.confirmedPositions.length > 0;
        const hasTranscript = Array.isArray(item.transcript) && item.transcript.length > 0;
        return `
            <div class="p-4 rounded-2xl border space-y-2.5" style="background: var(--bg); border-color: ${isExpanded ? 'var(--gold)' : 'var(--border)'};">
              <div class="flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="text-[10px] uppercase tracking-wider font-semibold" style="color: var(--gold);">${escapeHtml(item.greek || "Φ")} · ${escapeHtml(item.domain || "Felsefi Diyalog")}</div>
                  <div class="font-serif-display text-lg font-bold" style="color: var(--ink);">${escapeHtml(item.archetypeName || "Felsefi Portre")}</div>
                  <div class="text-[11px]" style="color: var(--ink-muted);">${escapeHtml(item.date || "")} · ${item.axiomCount || 0} eğilim</div>
                </div>
                <div class="text-right shrink-0 space-y-1">
                  <div class="text-[10px] uppercase" style="color: var(--ink-muted);">Tutarlılık</div>
                  <div class="font-serif-display text-xl font-bold" style="color: var(--olive);">%${item.consistency ?? "—"}</div>
                  <button type="button" data-archive-open="${escapeHtml(itemKey)}" class="archive-open-btn text-[11px] font-semibold underline" style="color: var(--terracotta);">
                    ${isExpanded ? "Kapat" : "Kaydı İncele"}
                  </button>
                </div>
              </div>
              ${isExpanded ? `
                <div class="pt-2.5 border-t space-y-2 text-xs" style="border-color: var(--border);">
                  ${item.portraitSummary ? `<p class="leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(item.portraitSummary)}</p>` : ""}
                  ${hasEvidence ? `
                    <div class="space-y-1.5">
                      <div class="text-[10px] uppercase tracking-wider font-semibold" style="color: var(--gold);">Kayıtlı Görüşler ve Dayanaklar</div>
                      ${item.confirmedPositions.map(cp => `
                        <div class="p-2.5 rounded-xl border" style="background: var(--surface); border-color: var(--border);">
                          <div class="font-medium" style="color: var(--ink);">${escapeHtml(cp.textTr)}</div>
                          ${cp.supportingQuote ? `<div class="text-[11px] mt-1" style="color: var(--ink-muted);"><strong>Dayanak:</strong> “${escapeHtml(cp.supportingQuote)}”</div>` : `<div class="text-[11px] mt-1 italic" style="color: var(--ink-muted);">Bu ifade için dayanak kaydı bulunamadı.</div>`}
                        </div>
                      `).join("")}
                    </div>
                  ` : (hasTranscript ? `
                    <div class="space-y-1.5">
                      <div class="text-[10px] uppercase tracking-wider font-semibold" style="color: var(--gold);">Diyalog Yanıtları</div>
                      ${item.transcript.map(t => `<div class="text-[11px]" style="color: var(--ink-secondary);">• <strong>${escapeHtml(t.stageLabel || "")}:</strong> ${escapeHtml(t.chosenLabel || "")}</div>`).join("")}
                    </div>
                  ` : `
                    <div class="p-2.5 rounded-xl border text-[11px]" style="background: var(--surface); border-color: var(--border); color: var(--ink-muted);">
                      Bu kayıt önceki bir sürümden kalmadır; ayrıntılı yanıt dayanakları bu kayıtta saklanmamıştır.
                    </div>
                  `)}
                </div>
              ` : ""}
            </div>
          `;
      }).join("")
    : `<p class="text-xs text-center py-4" style="color: var(--ink-muted);">Bu zaman aralığında kayıtlı diyalog bulunmuyor.</p>`;

  return {
    isEmpty: false,
    filteredCount: filtered.length,
    avgConsistency,
    html: archiveInfoBanner + evolutionPanel + `<div class="space-y-2.5">${listHTML}</div>`
  };
}

export function renderHistoryModalView(container, props, { onSelectRange, onToggleRecord, onRefreshIcons } = {}) {
  if (!container) return null;
  const rendered = buildHistoryModalMarkup(props);
  container.innerHTML = rendered.html;
  if (!rendered.isEmpty) {
    container.querySelectorAll(".history-range-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const days = parseInt(btn.getAttribute("data-history-days"), 10) || 30;
        if (typeof onSelectRange === "function") onSelectRange(days);
      });
    });
    container.querySelectorAll(".archive-open-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-archive-open");
        if (typeof onToggleRecord === "function") onToggleRecord(key);
      });
    });
  }
  if (typeof onRefreshIcons === "function") onRefreshIcons();
  return rendered;
}
