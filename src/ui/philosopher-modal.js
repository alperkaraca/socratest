/**
 * SocraTest Frontend Modularization — Phase 2
 * Pure presentation builders and local insight formatter for the Philosopher Detail modal.
 *
 * Does not own global `state` or perform network I/O; all user/model text is escaped.
 */

const DEFAULT_ESCAPE = (value) => String(value == null ? "" : value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildLocalPhilosopherInsight({
  philosopher,
  archetype,
  axioms = [],
  axiomLabels = {},
  transcript = []
}) {
  const bio = philosopher.bio;
  const topAxioms = (Array.isArray(axioms) ? axioms : []).slice(0, 2).map(a => axiomLabels[a] || a);
  const steps = Array.isArray(transcript) ? transcript : [];
  const lastStep = steps[steps.length - 1];
  let connection = "";
  if (topAxioms.length >= 2) {
    connection = `Diyalog boyunca özellikle “${topAxioms[0]}” ve “${topAxioms[1]}” ilkelerini savunman, ${philosopher.name} ile aynı düşünsel zeminde buluşmanı sağladı.`;
  } else if (topAxioms.length === 1) {
    connection = `Yanıtlarında “${topAxioms[0]}” düşüncesini merkeze alman, doğrudan ${philosopher.name} çizgisiyle kesişiyor.`;
  } else {
    connection = `5 aşamalık sorgulamada ortaya koyduğun ${(archetype && archetype.name ? archetype.name : "felsefi").toLowerCase()} denge, ${philosopher.name} yaklaşımının temel ruhuyla örtüşüyor.`;
  }
  if (lastStep && lastStep.chosenLabel) {
    const cleanLast = lastStep.chosenLabel.replace(/[“”"]/g, "").slice(0, 95);
    connection += ` Özellikle finalde “${cleanLast}” yönünde durman bu ortaklığı güçlendirdi.`;
  }
  return { bio, connection, source: "local" };
}

export function buildPhilosopherNotFoundMarkup() {
  return `<div class="p-4 rounded-2xl border text-xs" style="background: var(--bg); border-color: var(--border); color: var(--ink-muted);">İstenen filozof kimliği sistemde doğrulanamadı.</div>`;
}

export function buildPhilosopherLoadingMarkup({ imgSrc = "assets/socratest-bust.jpg", escapeHtml = DEFAULT_ESCAPE } = {}) {
  return `
          <div class="py-8 text-center">
            <div class="w-12 h-12 rounded-full overflow-hidden border-2 mx-auto mb-3 thinking-pulse" style="border-color: var(--gold);">
              <img src="${escapeHtml(imgSrc)}" alt="Socrates analiz ediyor" class="w-full h-full object-cover" />
            </div>
            <p class="font-serif-display text-xl font-semibold mb-1" style="color: var(--ink);">Ortak felsefi zemin çözümleniyor...</p>
            <p class="text-xs" style="color: var(--ink-muted);">Yanıtların filozofun temel düşüncesiyle karşılaştırılıyor.</p>
          </div>
        `;
}

export function buildPhilosopherInsightMarkup(insight, { devMode = false, escapeHtml = DEFAULT_ESCAPE } = {}) {
  const badge = devMode
    ? (insight.source === "gemini"
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--olive-soft); color: var(--olive);">Gemini Çıkarımı</span>`
        : `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--gold-soft); color: var(--gold);">Yerleşik Analiz</span>`)
    : "";

  return `
        <div class="p-4 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
          <div class="text-[10px] uppercase tracking-[0.16em] font-semibold mb-1.5" style="color: var(--gold);">Kimdir?</div>
          <p class="text-sm leading-relaxed" style="color: var(--ink);">${escapeHtml(insight.bio)}</p>
        </div>

        <div class="p-4 rounded-2xl border" style="background: color-mix(in srgb, var(--terracotta-soft) 55%, var(--surface)); border-color: var(--border);">
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="text-[10px] uppercase tracking-[0.16em] font-semibold" style="color: var(--terracotta);">Fikirsel Kesişim Noktanız</span>
            ${badge}
          </div>
          <p class="text-sm leading-relaxed" style="color: var(--ink);">${escapeHtml(insight.connection)}</p>
        </div>
      `;
}

export function buildPhilosopherAffinityMarkup({
  affinityMatch,
  philosopher,
  verifiedWorksHtml = "",
  escapeHtml = DEFAULT_ESCAPE
}) {
  return `
            <div class="p-4 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
              <div class="text-[10px] uppercase tracking-[0.16em] font-semibold mb-1.5" style="color: var(--gold);">Filozofun İlgili Görüşü · ${escapeHtml(affinityMatch.tradition || (philosopher && philosopher.era) || "")}</div>
              <p class="text-sm leading-relaxed" style="color: var(--ink);">${escapeHtml(affinityMatch.philosopherViewTr)}</p>
            </div>
            <div class="p-4 rounded-2xl border" style="background: color-mix(in srgb, var(--olive-soft) 55%, var(--surface)); border-color: var(--border);">
              <div class="text-[10px] uppercase tracking-[0.16em] font-semibold mb-1.5" style="color: var(--olive);">Senin İfadenle Kesişimi (${escapeHtml(affinityMatch.affinityBandTr)})</div>
              <p class="text-sm leading-relaxed" style="color: var(--ink);">${escapeHtml(affinityMatch.userConnectionTr)}</p>
            </div>
            <div class="p-4 rounded-2xl border" style="background: color-mix(in srgb, var(--terracotta-soft) 45%, var(--surface)); border-color: var(--border);">
              <div class="text-[10px] uppercase tracking-[0.16em] font-semibold mb-1.5" style="color: var(--terracotta);">Önemli Farklılıklar ve Bilinmeyenler</div>
              <p class="text-sm leading-relaxed" style="color: var(--ink);">${escapeHtml(affinityMatch.differencesAndUnknownsTr)}</p>
            </div>
            <div class="p-3.5 rounded-2xl border text-xs flex flex-col gap-1" style="background: var(--bg); border-color: var(--border); color: var(--ink-secondary);">
              <div><strong>Önerilen Keşif Kavramı:</strong> ${escapeHtml(affinityMatch.recommendedConceptTr)}</div>
              <div class="text-[11px] opacity-80">${escapeHtml(affinityMatch.calibrationDisclaimerTr)}</div>
            </div>
            ${verifiedWorksHtml}
          `;
}
