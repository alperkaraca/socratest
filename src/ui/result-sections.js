/**
 * Result Affinities, Exploration, Journey, Detailed Analysis & Actions Module
 * (Frontend Modularization Phase 3A).
 * Pure markup builders for independent result-screen presentation blocks.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildPhilosophicalAffinitiesMarkup({
  portrait = {},
  socratestImg = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  const affinities = portrait.philosophicalAffinities || [];
  if (!affinities.length) {
    return `
          <div class="marble-card rounded-3xl p-5 sm:p-6" id="philosophicalAffinitiesSection">
            <div class="text-[11px] uppercase tracking-[0.18em] font-semibold mb-1" style="color: var(--gold);">Düşünsel Yakınlıkların</div>
            <p class="text-sm leading-relaxed" style="color: var(--ink-secondary);">Bu oturumda güvenilir bir filozof yakınlığı kuracak kadar doğrulanmış kişisel görüş birikmedi. Zorlama bir eşleştirme yapmak yerine bu bölümü bilinçli olarak sade bıraktık.</p>
          </div>
        `;
  }

  return `
          <div class="marble-card rounded-3xl p-6 sm:p-7 space-y-4" id="philosophicalAffinitiesSection">
            <div>
              <div class="text-[11px] uppercase tracking-[0.18em] font-semibold mb-1" style="color: var(--gold);">Düşünsel Yakınlıkların</div>
              <h2 class="font-serif-display text-2xl sm:text-3xl font-bold" style="color: var(--ink);">Hangi Filozoflarla Ortak Bir Zemin Paylaşıyorsun?</h2>
              <p class="text-xs mt-1 leading-relaxed" style="color: var(--ink-muted);">Bu yakınlıklar bir kimlik etiketi veya kesin olasılık ölçümü değil; yalnızca bu diyalogda ifade ettiğin kavramlara dayalı düşünsel benzeşimlerdir.</p>
              <p id="affinityComparisonMethodNote" class="text-[11px] mt-1 leading-relaxed" style="color: var(--ink-muted);">Fark notu: Bu kartlar 6 eksenli genel düşünsel profiline dayanır; yukarıdaki <strong>Kaynak Destekli Felsefi Karşılaştırma</strong> ise doğrudan metin ve kavram eşleşmesi yaptığı için farklı filozoflar gösterebilir.</p>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-${Math.min(3, affinities.length)} gap-4">
              ${affinities.map((aff) => {
                const initials = String(aff.philosopherName || "").split(/\s+/).map((w) => w[0] || "").slice(0, 2).join("").toUpperCase();
                return `
                  <article class="p-5 rounded-2xl border flex flex-col justify-between gap-3.5" style="background: var(--bg); border-color: var(--border);">
                    <div class="space-y-2.5">
                      <div class="flex items-center gap-3">
                        <div class="w-12 h-12 rounded-full overflow-hidden border-2 shrink-0 flex items-center justify-center relative" style="border-color: var(--gold); background: var(--gold-soft);">
                          <img src="${socratestImg}" alt="${escapeHtml(aff.philosopherName)} portre simgesi" class="w-full h-full object-cover opacity-25 absolute inset-0" />
                          <span class="font-serif-display font-bold text-sm relative z-10" style="color: var(--ink);">${escapeHtml(initials)}</span>
                        </div>
                        <div>
                          <h3 class="font-serif-display text-lg font-bold leading-tight" style="color: var(--ink);">${escapeHtml(aff.philosopherName)}</h3>
                          <div class="text-[11px]" style="color: var(--ink-muted);">${escapeHtml(aff.tradition || aff.era)}</div>
                        </div>
                      </div>
                      <div class="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--olive-soft); color: var(--olive);">${escapeHtml(aff.affinityBandTr)}</div>
                      <p class="text-xs sm:text-sm leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(aff.briefSimilarityTr)}</p>
                      ${aff.briefDifferenceTr ? `<p class="text-[11px] leading-relaxed italic" style="color: var(--ink-muted);">${escapeHtml(aff.briefDifferenceTr)}</p>` : ""}
                    </div>
                    <button type="button" data-philosopher-id="${escapeHtml(aff.philosopherId)}" class="open-philosopher-btn text-left text-xs font-semibold inline-flex items-center gap-1.5 pt-2 border-t hover:underline" style="border-color: var(--border); color: var(--terracotta);">
                      <span>Benzerliklerimizi ve farklılıklarımızı keşfet</span>
                      <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                    </button>
                  </article>
                `;
              }).join("")}
            </div>
          </div>
        `;
}

export function buildExplorationQuestionsMarkup({
  portrait = {},
  contextTransferOptIn = false,
  escapeHtml = defaultEscapeHtml
} = {}) {
  const questions = portrait.explorationQuestions || [];
  if (!questions.length) return "";
  return `
        <div class="marble-card rounded-3xl p-6 sm:p-7 space-y-4" id="explorationEngineSection">
          <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div class="text-[11px] uppercase tracking-[0.18em] font-semibold mb-1" style="color: var(--gold);">Keşfedilmeyi Bekleyen Düşüncelerin</div>
              <h2 class="font-serif-display text-2xl sm:text-3xl font-bold" style="color: var(--ink);">Bu Diyalogdan Doğan Yeni Sorular</h2>
            </div>
            <label class="inline-flex items-center gap-2 text-xs cursor-pointer select-none px-3 py-1.5 rounded-full border" style="background: var(--bg); border-color: var(--border); color: var(--ink-secondary);">
              <input id="contextTransferOptInCheckbox" type="checkbox" ${contextTransferOptIn ? "checked" : ""} class="socratest-checkbox" />
              <span>Önceki diyalogdaki ilgili düşüncelerimi de kullan.</span>
            </label>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-${Math.min(3, questions.length)} gap-4">
            ${questions.map((q, idx) => `
              <div class="p-5 rounded-2xl border flex flex-col justify-between gap-4" style="background: var(--bg); border-color: var(--border);">
                <div class="space-y-1.5">
                  <div class="text-[10px] uppercase tracking-[0.16em] font-bold" style="color: var(--gold);">${escapeHtml(q.titleTr || q.originatingConcept)}</div>
                  <p class="font-serif-display text-lg font-semibold leading-snug" style="color: var(--ink);">“${escapeHtml(q.questionText)}”</p>
                  <p class="text-xs leading-relaxed" style="color: var(--ink-muted);">${escapeHtml(q.rationaleTr)}</p>
                </div>
                <button type="button" data-explore-idx="${idx}" class="explore-question-launch-btn btn-ghost px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 self-start" style="border-color: var(--gold); color: var(--ink);">
                  <span>${escapeHtml(q.actionLabelTr || "Bu konuyu keşfet")}</span>
                  <i data-lucide="arrow-right" class="w-3.5 h-3.5" style="color: var(--gold);"></i>
                </button>
              </div>
            `).join("")}
          </div>
        </div>
      `;
}

export function buildJourneyLineageMarkup({
  journey = null,
  topic = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!journey?.hasJourneyConnections) return "";
  return `
        <div class="marble-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center gap-2 text-xs" id="philosophicalJourneySection">
          <span class="font-semibold uppercase tracking-wider text-[10px]" style="color: var(--gold);">Bu diyalogdan doğan keşifler:</span>
          ${(journey.ancestors || []).map((a) => `<span class="px-2.5 py-1 rounded-full border" style="background: var(--bg); border-color: var(--border); color: var(--ink-secondary);">${escapeHtml(a.topic)}</span><span style="color: var(--gold);">→</span>`).join("")}
          <span class="px-2.5 py-1 rounded-full font-semibold" style="background: var(--olive-soft); color: var(--olive);">${escapeHtml(topic)}</span>
          ${(journey.children || []).map((c) => `<span style="color: var(--gold);">→</span><span class="px-2.5 py-1 rounded-full border" style="background: var(--bg); border-color: var(--border); color: var(--ink);">${escapeHtml(c.topic)}</span>`).join("")}
        </div>
      `;
}

export function buildDevPortraitInspectorMarkup({
  devMode = false,
  portrait = {},
  portraitValidation = { valid: true, errors: [] },
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!devMode) return "";
  return `
        <div class="marble-card rounded-3xl p-5 sm:p-6 border-2" id="devPortraitEvidenceInspector" style="border-color: var(--gold);">
          <div class="flex items-center justify-between gap-2 flex-wrap mb-3">
            <div>
              <div class="text-[10px] uppercase tracking-[0.18em] font-bold" style="color: var(--gold);">Geliştirici Modu · Portre Kanıt Denetçisi</div>
              <div class="text-xs" style="color: var(--ink-muted);">Provenance: ${escapeHtml(portrait.generationProvenance?.mode)} · Rev: ${escapeHtml(portrait.reasoningRevision)} · Doğrulama: ${portraitValidation.valid ? "GEÇTİ" : "HATA: " + escapeHtml((portraitValidation.errors || []).join(", "))}</div>
            </div>
          </div>
          <div class="space-y-2 text-[11px] font-mono">
            ${(portrait.confirmedPositions || []).map((p) => `
              <div class="p-2.5 rounded-xl border" style="background: var(--bg); border-color: var(--border);">
                <div><strong>${escapeHtml(p.claimId)}</strong> | cat=${escapeHtml(p.epistemicCategory)} | attr=${escapeHtml(p.attribution)} | rev=${escapeHtml(p.sourceRevision)} | ev=[${escapeHtml((p.supportingStatementIds || []).join(", "))}]</div>
                <div style="color: var(--ink-secondary);">${escapeHtml(p.textTr)}</div>
              </div>
            `).join("") || '<div style="color: var(--ink-muted);">Doğrulanmış kişisel konum kaydı yok.</div>'}
          </div>
        </div>
      `;
}

export function buildHonestSpectrumBarsMarkup({
  axes = [],
  vectors = {},
  axisCoverage = null,
  getAxisProfile = () => ({ val: 0, label: "", isCompatibilist: false }),
  escapeHtml = defaultEscapeHtml
} = {}) {
  const axisCoverageMap = new Map(((axisCoverage && axisCoverage.axes) || []).map((a) => [a.key, a]));
  return (axes || []).map((ax) => {
    const cov = axisCoverageMap.get(ax.key);
    const isExplored = cov ? cov.status === "explored" : (Math.abs(vectors[ax.key] || 0) >= 12);
    if (!isExplored) {
      return `
            <div>
              <div class="flex items-center justify-between gap-2 text-xs mb-1">
                <span style="color: var(--ink-muted);">${escapeHtml(ax.neg)}</span>
                <span class="text-[11px] italic" style="color: var(--ink-muted);">Bu eksen henüz yeterince sorgulanmadı.</span>
                <span style="color: var(--ink-muted);">${escapeHtml(ax.pos)}</span>
              </div>
              <div class="h-2 rounded-full relative overflow-hidden border border-dashed" style="background: var(--bg); border-color: var(--border-strong);"></div>
            </div>
          `;
    }
    const prof = getAxisProfile(ax);
    const pct = Math.round(((prof.val + 100) / 200) * 100);
    return `
          <div>
            <div class="flex items-center justify-between gap-2 text-xs mb-1">
              <span style="color: var(--ink-muted);">${escapeHtml(ax.neg)}</span>
              <span class="font-semibold text-center ${prof.isCompatibilist ? "px-2 py-0.5 rounded-full text-[11px]" : ""}" style="${prof.isCompatibilist ? "background: var(--olive-soft); color: var(--olive);" : "color: var(--ink);"}">${escapeHtml(prof.label)}</span>
              <span style="color: var(--ink-muted);">${escapeHtml(ax.pos)}</span>
            </div>
            <div class="h-2 rounded-full relative overflow-hidden" style="background: var(--bg-accent);">
              <div class="absolute top-0 bottom-0 left-1/2 w-px" style="background: var(--border-strong);"></div>
              ${prof.isCompatibilist ? `<div class="absolute top-0 bottom-0 left-1/4 right-1/4 opacity-35 rounded-full" style="background: var(--olive);"></div>` : ""}
              <div class="absolute top-0 bottom-0 w-3 h-3 -mt-0.5 rounded-full shadow transition-all" style="left: calc(${pct}% - 6px); background: ${prof.isCompatibilist ? "var(--olive)" : "var(--terracotta)"};"></div>
            </div>
          </div>
        `;
  }).join("");
}

export function buildAxiomPillsMarkup({
  axioms = [],
  axiomSources = {},
  axiomLabels = {},
  escapeHtml = defaultEscapeHtml
} = {}) {
  const groundedAxioms = (axioms || []).filter((ax) => axiomSources[ax] && axiomSources[ax].quote);
  return groundedAxioms.slice(0, 6).map((ax) => {
    const src = axiomSources[ax];
    return `
        <details class="px-3 py-2 rounded-xl border text-xs leading-snug" style="background: var(--bg); border-color: var(--border); color: var(--ink-secondary);">
          <summary class="cursor-pointer flex items-center justify-between gap-2 list-none">
            <span class="flex items-start gap-2"><span style="color: var(--gold);">◆</span><span>${escapeHtml(axiomLabels[ax] || ax)}</span></span>
            <span class="px-2 py-0.5 rounded-full text-[10px] shrink-0" style="background: var(--gold-soft); color: var(--gold);">Sistem yorumu · Dayanak</span>
          </summary>
          <div class="mt-2 pt-2 border-t text-[11px] space-y-1" style="border-color: var(--border); color: var(--ink-muted);">
            <div><strong>Kaynak adım:</strong> ${escapeHtml(src.stageLabel || "Diyalog yanıtı")}</div>
            <div><strong>İlgili yanıtın:</strong> “${escapeHtml(src.quote)}”</div>
          </div>
        </details>
      `;
  }).join("");
}

export function buildElenchusNoteMarkup({
  consReport = { formalContradictionCount: 0, axiomTensionCount: 0, contextualNuanceCount: 0 },
  tensionsDetected = [],
  taxonomyMeta = {},
  escapeHtml = defaultEscapeHtml
} = {}) {
  const defaultMeta = taxonomyMeta.value_tension || { bg: "var(--gold-soft)", color: "var(--gold)", short: "Değer Gerilimi" };
  const tensionSummaryBadges = (tensionsDetected || []).map((t) => {
    const meta = taxonomyMeta[t.taxonomy] || defaultMeta;
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold mr-1.5 mt-1.5" style="background: ${meta.bg}; color: ${meta.color};">${escapeHtml(meta.short)}: ${escapeHtml(t.title)}</span>`;
  }).join("");
  const elenchusParts = [];
  if ((consReport.formalContradictionCount || 0) > 0) {
    elenchusParts.push(`<strong>${consReport.formalContradictionCount} doğrulanmış SADE çelişkisi</strong>`);
  }
  if ((consReport.axiomTensionCount || 0) > 0) {
    elenchusParts.push(`<strong>${consReport.axiomTensionCount} sezgisel aksiyom gerilimi</strong>`);
  }
  if ((consReport.contextualNuanceCount || 0) > 0) {
    elenchusParts.push(`<strong>${consReport.contextualNuanceCount} bağlam farkı / kapsam nüansı</strong> (çelişki sayılmaz)`);
  }
  return elenchusParts.length > 0
    ? `Diyalogda ${elenchusParts.join(", ")} ayrıştırıldı. <span class="opacity-75">(Tutarlılık yüzdesi sezgisel göstergedir.)</span>${tensionSummaryBadges ? `<div class="mt-1">${tensionSummaryBadges}</div>` : ""}`
    : `Diyalog boyunca onaylı önermeler ve temel aksiyomlar arasında açık bir çelişki oluşmadı. <span class="opacity-75">(Tutarlılık yüzdesi sezgisel göstergedir.)</span>`;
}

export function buildDetailedAnalysisMarkup({
  detailedAnalysisExpanded = false,
  radarSvg = "",
  honestSpectrumBarsHtml = "",
  portrait = {},
  consistency = 100,
  resultRevealDone = false,
  axiomsCount = 0,
  consReport = { formalContradictionCount: 0 },
  axiomPillsHtml = "",
  elenchusNoteHtml = "",
  argumentMapHtml = "",
  corpusWorks = [],
  transcriptHtml = "",
  transcriptCount = 0,
  safeUrl = (u) => u,
  escapeHtml = defaultEscapeHtml
} = {}) {
  return `
          <!-- 7. Ayrıntılı Düşünce Analizi (Collapsed by Default, §20) -->
          <div class="marble-card rounded-3xl overflow-hidden" id="detailedAnalysisContainer">
            <button id="toggleDetailedAnalysisBtn" type="button" aria-expanded="${detailedAnalysisExpanded ? "true" : "false"}" class="w-full px-6 py-5 flex items-center justify-between gap-4 text-left transition-colors hover:opacity-90">
              <div>
                <h2 class="font-serif-display text-xl sm:text-2xl font-bold" style="color: var(--ink);">Ayrıntılı Düşünce Analizi</h2>
                <p class="text-xs mt-0.5" style="color: var(--ink-muted);">Felsefi eksenler, düşünce haritası ve akıl yürütme ayrıntıları.</p>
              </div>
              <span class="px-3 py-1 rounded-full text-xs font-semibold border shrink-0" style="background: var(--bg); border-color: var(--border-strong); color: var(--ink-secondary);">
                ${detailedAnalysisExpanded ? "Gizle" : "İncele"}
              </span>
            </button>

            <div id="detailedAnalysisBody" class="${detailedAnalysisExpanded ? "" : "hidden"} px-5 sm:px-6 pb-6 pt-2 space-y-5 border-t" style="border-color: var(--border);">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3">
                <div class="p-5 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
                  <div class="flex items-center justify-between mb-2">
                    <h3 class="font-serif-display text-xl font-bold">6 Eksenli Düşünce Pusulası</h3>
                    <i data-lucide="compass" class="w-4 h-4" style="color: var(--gold);"></i>
                  </div>
                  ${radarSvg}
                  <div class="space-y-3 mt-3">
                    ${honestSpectrumBarsHtml}
                  </div>
                  ${portrait.axisCoverage && portrait.axisCoverage.unexploredNoticeTr ? `<p class="text-[11px] mt-3 italic" style="color: var(--ink-muted);">${escapeHtml(portrait.axisCoverage.unexploredNoticeTr)}</p>` : ""}
                </div>

                <div class="p-5 rounded-2xl border flex flex-col justify-between gap-4" style="background: var(--bg); border-color: var(--border);">
                  <div>
                    <div class="flex items-center justify-between mb-3">
                      <h3 class="font-serif-display text-xl font-bold">Eksen Eğilimleri (Sistem Yorumu) &amp; Sezgisel Tutarlılık</h3>
                      <i data-lucide="sparkles" class="w-4 h-4" style="color: var(--terracotta);"></i>
                    </div>
                    <div class="grid grid-cols-2 gap-3 mb-4 p-3 rounded-2xl border" style="background: var(--surface); border-color: var(--border);">
                      <div>
                        <div class="text-[10px] uppercase tracking-wider" style="color: var(--ink-muted);">Sezgisel Tutarlılık</div>
                        <div id="consistencyCounterValue" data-target="${consistency}" class="stat-counter-value font-serif-display text-2xl font-bold" style="color: var(--olive);">%${resultRevealDone ? consistency : 0}</div>
                        <div class="text-[10px]" style="color: var(--ink-muted);">Kapsam: ${portrait.axisCoverage ? portrait.axisCoverage.exploredCount : 0}/6 eksen</div>
                      </div>
                      <div>
                        <div class="text-[10px] uppercase tracking-wider" style="color: var(--ink-muted);">Kayıtlı Aksiyom</div>
                        <div id="axiomCounterValue" data-target="${axiomsCount}" class="stat-counter-value font-serif-display text-2xl font-bold" style="color: var(--ink);">${resultRevealDone ? axiomsCount : 0}</div>
                        <div class="text-[10px]" style="color: var(--ink-muted);">Doğrulanmış çelişki: ${consReport.formalContradictionCount || 0}</div>
                      </div>
                    </div>
                    <div class="space-y-2 mb-4">
                      ${axiomPillsHtml || '<p class="text-xs" style="color: var(--ink-muted);">Aksiyom kaydı bulunamadı.</p>'}
                    </div>
                    <div class="p-3.5 rounded-2xl border text-xs leading-relaxed" style="background: var(--gold-soft); border-color: var(--border); color: var(--ink);">
                      <div class="font-semibold uppercase tracking-wider text-[10px] mb-1" style="color: var(--gold);">Elenchus Değerlendirmesi</div>
                      ${elenchusNoteHtml}
                    </div>
                  </div>
                </div>
              </div>

              ${argumentMapHtml}

              <!-- Birincil Felsefi Kaynaklar -->
              <div class="p-5 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
                <h3 class="font-serif-display text-xl font-bold flex items-center gap-2 mb-3">
                  <i data-lucide="library" class="w-4 h-4" style="color: var(--gold);"></i>
                  <span>Duruşunla Örtüşen Birincil Eserler</span>
                </h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  ${(corpusWorks || []).map((w) => `
                    <div class="p-3.5 rounded-2xl border flex flex-col justify-between gap-2.5" style="background: var(--surface); border-color: var(--border);">
                      <div>
                        <div class="text-[10px] uppercase tracking-wider font-semibold mb-1" style="color: var(--gold);">${escapeHtml(w.author)} · ${escapeHtml(w.era)}</div>
                        <div class="font-serif-display text-base font-bold leading-snug mb-1.5" style="color: var(--ink);">${escapeHtml(w.work)}</div>
                        <p class="text-[11px] leading-relaxed" style="color: var(--ink-muted);">${escapeHtml(w.note)}</p>
                      </div>
                      ${w.url ? `<a href="${safeUrl(w.url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-[11px] font-semibold hover:underline pt-1" style="color: var(--terracotta);"><span>${escapeHtml(w.sourceLabel || "Kaynağı Oku")}</span></a>` : ""}
                    </div>
                  `).join("")}
                </div>
              </div>

              <details class="p-4 rounded-2xl border group" style="background: var(--bg); border-color: var(--border);">
                <summary class="cursor-pointer list-none flex items-center justify-between font-serif-display text-lg font-bold select-none">
                  <span class="flex items-center gap-2">
                    <i data-lucide="book-open" class="w-4 h-4" style="color: var(--gold);"></i>
                    <span>Diyalog Dökümü (${transcriptCount} Aşama)</span>
                  </span>
                  <i data-lucide="chevron-down" class="w-4 h-4 transition-transform group-open:rotate-180" style="color: var(--ink-muted);"></i>
                </summary>
                <div class="mt-4 space-y-3">
                  ${transcriptHtml}
                </div>
              </details>
            </div>
          </div>
      `;
}

export function buildResultActionsMarkup() {
  return `
          <!-- 8. Arşiv ve Gezinme Eylemleri -->
          <div class="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button id="newRandomBtn" type="button" class="btn-primary px-6 py-3 rounded-full text-sm font-semibold flex items-center gap-2">
              <i data-lucide="shuffle" class="w-4 h-4"></i>
              <span>Yeni Rastgele Diyalog</span>
            </button>
            <button id="resultManualToggleBtn" type="button" class="btn-ghost px-5 py-3 rounded-full text-sm font-semibold flex items-center gap-2" style="border-color: var(--gold); color: var(--ink);">
              <i data-lucide="feather" class="w-4 h-4" style="color: var(--gold);"></i>
              <span>Kendi Konunu / Sorunu Sor</span>
            </button>
            <button id="copyResultBtn" type="button" class="btn-ghost px-5 py-3 rounded-full text-sm font-medium flex items-center gap-2">
              <i data-lucide="copy" class="w-4 h-4"></i>
              <span>Portreyi Kopyala</span>
            </button>
            <button id="backHomeBtn" type="button" class="btn-ghost px-5 py-3 rounded-full text-sm font-medium flex items-center gap-2">
              <i data-lucide="home" class="w-4 h-4"></i>
              <span>Ana Sayfa</span>
            </button>
          </div>

          <div id="resultManualPanel" class="hidden marble-card rounded-2xl p-5 sm:p-6 text-left animate-stage">
            <div class="flex items-center justify-between gap-2 mb-2.5">
              <span class="text-xs uppercase tracking-[0.16em] font-semibold flex items-center gap-1.5" style="color: var(--terracotta);">
                <i data-lucide="feather" class="w-3.5 h-3.5"></i>
                <span>Socrates'e Yeni Konu veya Soru Ver</span>
              </span>
              <span id="resultManualCharCount" class="text-[11px]" style="color: var(--ink-muted);">0 / 260</span>
            </div>
            <div class="flex flex-col sm:flex-row gap-2.5">
              <textarea id="resultManualInput" rows="2" maxlength="260" placeholder="Örn: Yapay zekâ bilinç kazanırsa hakları olmalı mı? veya 'Yalnızlık ve başarı'..." class="flex-1 rounded-xl border px-3.5 py-2.5 text-sm resize-none focus:outline-none" style="background: var(--bg); border-color: var(--border); color: var(--ink);"></textarea>
              <button id="resultManualStartBtn" type="button" class="btn-primary px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0 sm:self-end">
                <span>Başlat</span>
                <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </div>
      `;
}
