/**
 * SocraTest Frontend Modularization — Phase 2
 * Pure presentation renderer and callback binder for the Akıl Günlüğü / Reasoning Drawer.
 *
 * Receives read-only reasoning/SADE/developer props and delegates user actions
 * through explicit callbacks without mutating global application state directly.
 */

const DEFAULT_ESCAPE = (value) => String(value == null ? "" : value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildReasoningDrawerMarkup({
  consistency = 0,
  dominantAxisLabel = "",
  axes = [],
  vectors = {},
  axioms = [],
  axiomSources = {},
  axiomLabels = {},
  confirmedPropositions = [],
  derivedInferences = [],
  sadeGraph = { edges: [] },
  multiLogicReasoning = null,
  tensionsDetected = [],
  taxonomyMeta = {},
  devMode = false,
  activeSource = "local",
  engineMode = "hybrid",
  seenThemes = [],
  rateLimitInfo = null,
  argumentation = null,
  strategy = null,
  strategyLabelsTr = {},
  rankingScoreDisclaimerTr = "",
  currentNode = null,
  activeStrategyTurn = null,
  sadeMaturity = { modelVersion: "v1", stageLabelTr: "", localInteractions: 0, globalSignals: 0, trainedSignals: 0 },
  activeBucketLabel = "",
  topTopicLabel = null,
  lastLongRangeTension = null,
  feedback = { model: { rated: 0, helpful: 0, unhelpful: 0 }, standard: { rated: 0, helpful: 0, unhelpful: 0 } },
  qualityReview = { status: "collecting", minimumRatingsPerPath: 20, differenceInPercentagePoints: 0 },
  followUpPilotReportHtml = "",
  followUpShadowPanelHtml = "",
  escapeHtml = DEFAULT_ESCAPE,
  getRelationLabelTr = (rel) => String(rel || ""),
  explainProofTr = () => "",
  formatAst = () => ""
} = {}) {
  const axisRows = axes.map(ax => {
    const val = (vectors && vectors[ax.key]) || 0;
    const pct = Math.round(((val + 100) / 200) * 100);
    return `
          <div>
            <div class="flex justify-between text-[11px] mb-1">
              <span style="color: var(--ink-muted);">${escapeHtml(ax.neg)}</span>
              <span class="font-semibold" style="color: var(--ink);">${escapeHtml(ax.label)} (${val > 0 ? "+" + val : val})</span>
              <span style="color: var(--ink-muted);">${escapeHtml(ax.pos)}</span>
            </div>
            <div class="h-1.5 rounded-full relative" style="background: var(--bg-accent);">
              <div class="absolute top-0 bottom-0 left-1/2 w-px" style="background: var(--border-strong);"></div>
              <div class="h-2.5 w-2.5 rounded-full absolute -top-0.5" style="left: calc(${pct}% - 5px); background: var(--terracotta);"></div>
            </div>
          </div>
        `;
  }).join("");

  const groundedDrawerAxioms = (Array.isArray(axioms) ? axioms : []).filter(a => axiomSources && axiomSources[a] && axiomSources[a].quote);
  const axiomsList = groundedDrawerAxioms.length
    ? groundedDrawerAxioms.map(a => {
        const src = axiomSources[a];
        return `
              <li class="px-3 py-2 rounded-xl border text-xs space-y-1" style="background: var(--bg); border-color: var(--border);">
                <div class="flex items-start justify-between gap-2">
                  <span style="color: var(--ink);">${escapeHtml(axiomLabels[a] || a)}</span>
                  <span class="px-1.5 py-0.5 rounded-full text-[9px] font-semibold shrink-0" style="background: var(--gold-soft); color: var(--gold);">Sistem yorumu</span>
                </div>
                <details class="text-[11px]" style="color: var(--ink-muted);">
                  <summary class="cursor-pointer select-none font-medium" style="color: var(--gold);">Bu çıkarıma nasıl ulaştık?</summary>
                  <div class="mt-1.5 p-2 rounded-lg border space-y-1" style="background: var(--surface); border-color: var(--border);">
                    <div><strong>Adım:</strong> ${escapeHtml(src.stageLabel || "Diyalog yanıtı")}</div>
                    ${src.question ? `<div><strong>Soru:</strong> ${escapeHtml(src.question)}</div>` : ""}
                    <div><strong>Dayanak yanıt:</strong> “${escapeHtml(src.quote)}”</div>
                  </div>
                </details>
              </li>
            `;
      }).join("")
    : `<li class="text-xs italic" style="color: var(--ink-muted);">Henüz dayanaklı bir ilke eğilimi çıkarılmadı. Seçimlerin veya onayladığın ifadeler burada dayanaklarıyla listelenir.</li>`;

  const cpList = Array.isArray(confirmedPropositions) ? confirmedPropositions : [];
  const infList = Array.isArray(derivedInferences) ? derivedInferences : [];
  const graphEdges = (sadeGraph && Array.isArray(sadeGraph.edges)) ? sadeGraph.edges : [];

  const sadeGraphSummaryHTML = (cpList.length || infList.length) ? `
        <div class="p-3.5 rounded-2xl border space-y-2 text-xs" style="background: var(--bg); border-color: var(--border);">
          <div class="flex items-center justify-between">
            <span class="text-[11px] uppercase tracking-wider font-semibold" style="color: var(--olive);">SADE Biçimsel Grafı</span>
            <span class="text-[10px]" style="color: var(--ink-muted);">${cpList.length} onaylı · ${infList.length} çıkarım · ${graphEdges.length} kenar</span>
          </div>
          ${cpList.map(cp => `
            <div class="px-2.5 py-1.5 rounded-xl border text-[11px]" style="background: var(--surface); border-color: var(--border);">
              <div class="font-medium" style="color: var(--ink);">“${escapeHtml(cp.quote)}”</div>
              <div class="text-[10px] mt-0.5" style="color: var(--ink-muted);">${escapeHtml(cp.id)} · rev.${cp.revision || 1} · kapsam: ${escapeHtml(cp.scope)} · ${escapeHtml(cp.kind)}</div>
            </div>
          `).join("")}
          ${infList.map(inf => `
            <div class="px-2.5 py-1.5 rounded-xl border text-[11px]" style="background: var(--olive-soft); border-color: var(--olive);">
              <div class="font-semibold" style="color: var(--olive);">↳ ${escapeHtml(inf.statement)} (${escapeHtml(inf.ruleId)})</div>
              <div class="text-[10px]" style="color: var(--ink-secondary);">Öncüller: ${escapeHtml((inf.proof || []).join(", "))}</div>
            </div>
          `).join("")}
          ${graphEdges.length ? `
            <div class="flex flex-wrap gap-1 pt-1">
              ${graphEdges.map(e => `<span class="px-2 py-0.5 rounded-full text-[10px] border" style="background: var(--surface); border-color: var(--border); color: var(--ink-secondary);">${escapeHtml(e.source)} —${escapeHtml(getRelationLabelTr(e.relation))}→ ${escapeHtml(e.target)}</span>`).join("")}
            </div>
          ` : ""}
          ${(() => {
            const ml = multiLogicReasoning;
            if (!ml) return "";
            const hasFindings = (ml.derived && ml.derived.length) || (ml.defeated && ml.defeated.length) ||
              (ml.deonticFindings && ml.deonticFindings.length) || (ml.conflictingDefaults && ml.conflictingDefaults.length);
            if (!hasFindings) return "";
            return `
              <div class="pt-2 mt-2 border-t space-y-2" style="border-color: var(--border);">
                ${(ml.derived || []).length ? `
                  ${ml.status === "resource_limit" ? `
                    <div class="px-2.5 py-1.5 rounded-xl border text-[11px]" style="background: var(--gold-soft); border-color: var(--gold); color: var(--ink);">
                      Akıl yürütme bütçe/kaynak sınırına ulaştı (<code>resource_limit</code>); gösterilen sonuçlar kısmi olabilir.
                    </div>
                  ` : ""}
                  ${!ml.allProofsVerified ? `
                    <div class="px-2.5 py-1.5 rounded-xl border text-[11px]" style="background: var(--crimson-soft, var(--gold-soft)); border-color: var(--terracotta); color: var(--ink);">
                      Kanıt tekrarından geçemeyen çıkarımlar kesin sonuç listesinden güvenli biçimde hariç tutuldu.
                    </div>
                  ` : ""}
                  <div class="space-y-1">
                    <div class="text-[10px] uppercase tracking-wider font-semibold" style="color: var(--olive);">Düşüncelerinden Türetilen Sonuçlar</div>
                    ${ml.derived.slice(0, 4).map(d => {
                      const pr = (ml.proofs || []).find(p => p.conclusionId === d.id);
                      return `<div class="px-2.5 py-1.5 rounded-xl border text-[11px]" style="background: var(--surface); border-color: var(--border);">
                        <div class="font-medium" style="color: var(--ink);">${escapeHtml(d.statement)}</div>
                        ${pr ? `<div class="text-[10px] mt-0.5" style="color: var(--ink-secondary);">Bu sonuca nasıl ulaştık? ${escapeHtml(explainProofTr(pr))}</div>` : ""}
                      </div>`;
                    }).join("")}
                  </div>
                ` : ""}
                ${((ml.defeated || []).length || (ml.deonticFindings || []).length || (ml.conflictingDefaults || []).length) ? `
                  <div class="space-y-1">
                    <div class="text-[10px] uppercase tracking-wider font-semibold" style="color: var(--gold);">Olası İstisnalar ve Çatışan İlkeler</div>
                    ${(ml.defeated || []).map(def => `<div class="text-[10px]" style="color: var(--ink-secondary);">• İstisna nedeniyle geri çekildi: ${escapeHtml(def.conclusionFormula)}</div>`).join("")}
                    ${(ml.deonticFindings || []).map(df => `<div class="text-[10px]" style="color: var(--ink-secondary);">• ${escapeHtml(df.explanationTr || df.relation)}</div>`).join("")}
                    ${(ml.conflictingDefaults || []).map(cd => `<div class="text-[10px]" style="color: var(--ink-secondary);">• ${escapeHtml(cd.explanationTr)}</div>`).join("")}
                  </div>
                ` : ""}
                <details class="pt-1">
                  <summary class="cursor-pointer text-[10px] font-medium select-none" style="color: var(--ink-muted);">Gelişmiş Mantık Görünümü (AST ve Kanıt Doğrulama)</summary>
                  <div class="mt-1.5 p-2 rounded-xl border font-mono text-[10px] space-y-1" style="background: var(--surface); border-color: var(--border); color: var(--ink-secondary);">
                    <div>Durum: ${escapeHtml(ml.status)} · Kanıt Tekrarı: ${ml.allProofsVerified ? "Doğrulandı" : "Eksik"} · Modüller: ${escapeHtml((ml.modulesUsed || []).join(", "))}</div>
                    ${(ml.confirmedRecords || []).slice(0, 6).map(r => `<div>${escapeHtml(r.id)}: ${escapeHtml(formatAst(r.ast))} [${escapeHtml(r.scope)}]</div>`).join("")}
                  </div>
                </details>
              </div>
            `;
          })()}
        </div>
      ` : "";

  const tensions = Array.isArray(tensionsDetected) ? tensionsDetected : [];
  const defaultMeta = taxonomyMeta.value_tension || { bg: "var(--gold-soft)", color: "var(--gold)", short: "Gerilim" };
  const tensionsList = tensions.length
    ? tensions.map(t => {
        const meta = taxonomyMeta[t.taxonomy] || defaultMeta;
        return `
              <div class="p-3 rounded-xl border text-xs" style="background: ${meta.bg}; border-color: ${meta.color}; color: var(--ink);">
                <div class="flex items-center justify-between gap-2 mb-1">
                  <span class="font-semibold" style="color: ${meta.color};">${escapeHtml(t.title)}</span>
                  <span class="text-[10px] font-semibold uppercase" style="color: ${meta.color};">${escapeHtml(meta.short)}</span>
                </div>
                <div>• ${escapeHtml(axiomLabels[t.a] || t.a)}</div>
                <div>• ${escapeHtml(axiomLabels[t.b] || t.b)}</div>
              </div>
            `;
      }).join("")
    : `<div class="p-3 rounded-xl border text-xs" style="background: var(--olive-soft); border-color: var(--olive); color: var(--ink);">Aktif mantıksal çelişki veya değer gerilimi tespit edilmedi.</div>`;

  const devPanelHTML = devMode ? `
        <div class="p-3.5 rounded-2xl border space-y-2.5" style="background: var(--bg); border-color: var(--gold);">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] uppercase tracking-wider font-semibold" style="color: var(--gold);">Geliştirici Paneli</span>
            <button type="button" id="exitDevModeBtn" class="text-[11px] underline hover:opacity-80" style="color: var(--ink-muted);">Kapat</button>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-[11px]" style="color: var(--ink-muted);">Üretim Motoru</span>
            <span class="text-[11px] font-semibold" style="color: ${activeSource === "gemini" ? "var(--olive)" : "var(--gold)"};">
              ${activeSource === "gemini" ? "Aktif: /api/socratest (Gemini)" : "Aktif: Yerleşik Motor"}
            </span>
          </div>
          <div class="grid grid-cols-2 gap-1.5">
            <button type="button" id="modeHybridBtn" class="px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors" style="${engineMode === "hybrid" ? "background: var(--terracotta); color: #FCF9F2; border-color: var(--terracotta);" : "background: var(--surface); color: var(--ink-secondary); border-color: var(--border);"}">
              Hibrit AI (Otomatik)
            </button>
            <button type="button" id="modeLocalBtn" class="px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors" style="${engineMode === "local" ? "background: var(--terracotta); color: #FCF9F2; border-color: var(--terracotta);" : "background: var(--surface); color: var(--ink-secondary); border-color: var(--border);"}">
              Yerleşik Motor
            </button>
          </div>
          <div class="flex items-center justify-between text-[11px]" style="color: var(--ink-muted);">
            <span>Tekrarsız tema belleği: <strong style="color: var(--ink);">${seenThemes.length}</strong></span>
            ${seenThemes.length ? `<button type="button" id="resetThemesBtn" class="underline hover:opacity-80" style="color: var(--terracotta);">Sıfırla</button>` : ""}
          </div>
          ${rateLimitInfo ? `
            <div class="flex items-center justify-between text-[11px] pt-1 border-t" style="border-color: var(--border); color: var(--ink-muted);">
              <span>API Hız Sınırı (Kalan):</span>
              <strong style="color: ${rateLimitInfo.remaining > 5 ? "var(--olive)" : "var(--terracotta)"};">${rateLimitInfo.remaining} / ${rateLimitInfo.limit}</strong>
            </div>
          ` : ""}
          <div class="pt-2 border-t space-y-2" style="border-color: var(--border);">
            <button type="button" id="devOpenConceptLabBtn" class="w-full px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors" style="background: var(--gold-soft); border-color: var(--olive); color: var(--ink);">
              <span>Kavram Laboratuvarını Aç (Rehberli Sandbox)</span>
            </button>
            ${(() => {
              const arg = argumentation;
              const strat = strategy;
              const sel = strat?.selected || null;
              const stratLabel = sel ? (sel.strategyLabelTr || strategyLabelsTr[sel.strategyType] || sel.strategyType) : "Henüz strateji seçilmedi";
              return `<details class="text-[11px]" open>
                <summary class="cursor-pointer font-semibold select-none" style="color: var(--olive);">Argüman &amp; Strateji Tanı Paneli (v4.0)</summary>
                <div class="mt-2 space-y-1.5 p-2 rounded-lg border" style="background: var(--surface); border-color: var(--border); color: var(--ink-secondary);">
                  <div><strong>Argüman:</strong> Bileşen: ${arg?.components?.length || 0} · Toulmin: ${arg?.toulmin?.length || 0} · İlişki: ${arg?.relations?.length || 0} · Şema: ${arg?.schemes?.length || 0} · Safsata Riski: ${arg?.fallacies?.findings?.length || 0} · Karşı-Örnek: ${(arg?.counterexamples?.hypothetical?.length || 0) + (arg?.counterexamples?.formal?.countermodels?.length || 0)}</div>
                  ${arg?.grounded ? `<div><strong>Grounded Semantics:</strong> IN=${(arg.grounded.groundedExtension || []).length}, OUT=${(arg.grounded.outNodes || []).length}, UNDEC=${(arg.grounded.undecidedNodes || []).length}</div>` : ""}
                  ${(() => {
                    const adaptive = currentNode?.adaptiveFollowUp;
                    if (adaptive) {
                      const label = adaptive.modelVersion ? "Model seçimi" : adaptive.kind === "reason_pattern" ? "Örüntü stratejisi" : "Yanıta dayalı takip";
                      return `<div data-dev-active-strategy="true"><strong>Ekrandaki Strateji:</strong> ${label}</div>
                        <div data-dev-active-question="true"><strong>Ekrandaki Soru:</strong> ${escapeHtml(adaptive.question)}</div>
                        <div><strong>Gerekçe:</strong> ${escapeHtml(adaptive.explanation)}</div>`;
                    }
                    const liveMeta = currentNode?.sadeStrategyMeta || activeStrategyTurn || null;
                    const shownSel = liveMeta || sel;
                    const shownLabel = liveMeta ? (strategyLabelsTr[liveMeta.strategyType] || liveMeta.strategyLabelTr || liveMeta.strategyType) : stratLabel;
                    const shownQuestion = liveMeta ? liveMeta.questionText : (sel ? sel.questionText : "");
                    const shownQId = liveMeta ? liveMeta.questionId : (sel ? sel.questionId : "—");
                    const shownRat = liveMeta ? liveMeta.rationale : (sel ? sel.rationale : "");
                    const shownVerified = liveMeta ? liveMeta.traceVerified : Boolean(strat?.traceVerified);
                    return `
                      <div data-dev-active-strategy="true"><strong>Ekrandaki Strateji:</strong> ${escapeHtml(shownLabel)} ${shownSel?.rankingScore != null ? `(skor: ${shownSel.rankingScore})` : ""} · <code>${escapeHtml(shownQId)}</code></div>
                      ${shownQuestion ? `<div data-dev-active-question="true"><strong>Ekrandaki Soru:</strong> ${escapeHtml(shownQuestion)}</div>` : ""}
                      ${shownRat ? `<div><strong>Gerekçe:</strong> ${escapeHtml(shownRat)}</div>` : ""}
                      <div><strong>Engellenen Aday:</strong> ${(strat?.rejectedCandidates || strat?.blocked || []).length} · <strong>İz Doğrulama:</strong> ${shownVerified ? "Doğrulandı" : "Bekliyor"}${liveMeta?.geminiQuestionOverridden ? " · <em>(SADE sorusu korundu)</em>" : ""}</div>
                    `;
                  })()}
                  <div class="text-[10px] opacity-75">${escapeHtml(rankingScoreDisclaimerTr)}</div>
                </div>
              </details>`;
            })()}
          </div>
        </div>
      ` : ((currentNode?.adaptiveFollowUp || currentNode?.sadeStrategyMeta || strategy?.selected) ? `
        <div class="p-3 rounded-2xl border text-xs space-y-1" style="background: var(--gold-soft); border-color: var(--gold); color: var(--ink);">
          <div class="text-[10px] uppercase tracking-wider font-semibold" style="color: var(--gold);">Sokratik Odak</div>
          <div>${escapeHtml(currentNode?.adaptiveFollowUp?.explanation || currentNode?.sadeStrategyMeta?.plainUserExplanationTr || strategy?.selected?.plainUserExplanationTr || "Düşüncenizi netleştirmek için en açıklayıcı soruya odaklanılıyor.")}</div>
        </div>
      ` : "");

  const feedbackStatus = qualityReview.status === "manual_review"
    ? "İnsan incelemesine hazır. Yararlılık farkı (model − 08.4): "
      + new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(qualityReview.differenceInPercentagePoints)
      + " yüzde puan."
    : `Karşılaştırma için her soru yolunda en az ${qualityReview.minimumRatingsPerPath} oy gerekiyor.`;
  const feedbackExport = encodeURIComponent(JSON.stringify(qualityReview, null, 2));
  const feedbackRows = [
    ["Modelin seçtiği soru", feedback.model],
    ["08.4 örüntü sorusu", feedback.standard]
  ].map(([label, row]) => `
        <li>
          <span class="font-semibold">${label}</span> ·
          ${row.rated ? `${row.helpful}/${row.rated} yararlı · ${row.unhelpful} yararlı değil` : "Henüz değerlendirme yok"}
        </li>
      `).join("");

  return `
        <div id="sadeBrainMaturityCard" class="p-3.5 rounded-2xl border text-xs space-y-2" style="background: color-mix(in srgb, var(--gold-soft) 22%, var(--bg)); border-color: var(--border-strong);">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="font-semibold uppercase tracking-wider text-[10px]" style="color: var(--gold);">SADE'nin Gelişim Alanı</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--surface); color: var(--ink);">${escapeHtml(sadeMaturity.modelVersion)}</span>
          </div>
          <div class="flex items-center justify-between gap-2 text-xs">
            <span style="color: var(--ink-secondary);">Olgunluk Düzeyi:</span>
            <strong style="color: var(--ink);">${escapeHtml(sadeMaturity.stageLabelTr)}</strong>
          </div>
          <div id="sadeBrainTopicContext" class="flex items-center justify-between gap-2 text-[11px]">
            <span style="color: var(--ink-secondary);">Konu Bağlamı:</span>
            <strong style="color: var(--ink);">${escapeHtml(activeBucketLabel)}${topTopicLabel ? ` · Havuz lideri: ${escapeHtml(topTopicLabel)}` : ""}</strong>
          </div>
          <div class="grid grid-cols-2 gap-2 pt-0.5 text-[11px]">
            <div class="p-2 rounded-xl border" style="background: var(--surface); border-color: var(--border);">
              <div style="color: var(--ink-muted);">Bu Cihazdaki Deneyim</div>
              <div class="font-semibold text-sm" style="color: var(--ink);">${sadeMaturity.localInteractions} hamle</div>
            </div>
            <div class="p-2 rounded-xl border" style="background: var(--surface); border-color: var(--border);">
              <div style="color: var(--ink-muted);">Kalıcı Havuz (D1)</div>
              <div class="font-semibold text-sm" style="color: var(--ink);">${sadeMaturity.globalSignals} sinyal</div>
            </div>
          </div>
          ${devMode ? (() => {
            const pendingTrain = Math.max(0, (sadeMaturity.globalSignals || 0) - (sadeMaturity.trainedSignals || 0));
            const badgeText = pendingTrain >= 25
              ? `Yeni eğitim için ${pendingTrain} yeni sinyal birikti — eğitime hazır (npm run brain:train)`
              : (pendingTrain >= 5
                ? `Yeni eğitim için ${pendingTrain} yeni sinyal birikti (eğitime hazır; önerilen: 25+)`
                : `Eğitim alt sınırı için ${5 - pendingTrain} sinyal daha gerekiyor (${pendingTrain}/5 yeni sinyal)`);
            const badgeTone = pendingTrain >= 5
              ? "background: color-mix(in srgb, var(--olive) 18%, var(--surface)); color: var(--ink); border-color: var(--olive);"
              : "background: var(--surface); color: var(--ink-secondary); border-color: var(--border);";
            return `<div id="sadeBrainTrainBadge" data-dev-only="true" class="p-2 rounded-xl border text-[11px] font-medium" style="${badgeTone}">${escapeHtml(badgeText)}</div>`;
          })() : ""}
          <p class="text-[11px]" style="color: var(--ink-muted);">Yalnızca metinsiz hamle ve ton örüntüleri saklanır; yazdığın cümleler bu havuza asla girmez.</p>
        </div>
        ${lastLongRangeTension ? `
        <div id="longRangeTensionCard" class="p-3.5 rounded-2xl border text-xs space-y-1.5" style="background: color-mix(in srgb, var(--terracotta-soft) 18%, var(--bg)); border-color: color-mix(in srgb, var(--terracotta) 45%, var(--border));">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="font-semibold uppercase tracking-wider text-[10px]" style="color: var(--terracotta);">Uzun Menzilli Gerilim</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--surface); color: var(--ink);">${lastLongRangeTension.earlierStage}. tur ↔ ${lastLongRangeTension.currentStage}. tur</span>
          </div>
          <div class="font-semibold text-xs" style="color: var(--ink);">${escapeHtml(lastLongRangeTension.axisOrBasis || "Sınır Gerilimi")}</div>
          <p class="text-[11px] leading-relaxed" style="color: var(--ink-secondary);">${escapeHtml(lastLongRangeTension.summaryTr || "")}</p>
        </div>
        ` : ""}
        ${devMode ? `
        <details id="followUpQualitySummary" data-dev-only="true" class="p-3.5 rounded-2xl border text-xs space-y-2" style="background: var(--bg); border-color: var(--border);">
          <summary class="cursor-pointer font-semibold">Takip sorusu geri bildirimi (Geliştirici A/B)</summary>
          <ul class="space-y-1">${feedbackRows}</ul>
          <p>Yalnızca bu sekmedeki gönüllü değerlendirmeler sayılır.</p>
          <p class="font-medium" id="followUpQualityStatus">${escapeHtml(feedbackStatus)}</p>
          <p>Farklı diyaloglara verilen gönüllü oylar modelin etkisini tek başına ölçmez.</p>
          ${feedback.model.rated || feedback.standard.rated ? `
            <a href="data:application/json;charset=utf-8,${feedbackExport}" download="socratest-soru-kalitesi.json"
              class="btn-ghost inline-block rounded-full px-3 py-2">Toplamları indir</a>
          ` : ""}
        </details>
        ` : ""}
        ${followUpPilotReportHtml}
        ${followUpShadowPanelHtml}
        ${devPanelHTML}
        ${sadeGraphSummaryHTML}

        <div class="p-3.5 rounded-2xl border flex items-center justify-between" style="background: var(--bg); border-color: var(--border);">
          <div>
            <div class="text-[11px] uppercase tracking-wider" style="color: var(--ink-muted);">Anlık Tutarlılık</div>
            <div class="font-serif-display text-2xl font-bold" style="color: var(--olive);">%${consistency}</div>
          </div>
          <div class="text-right">
            <div class="text-[11px] uppercase tracking-wider" style="color: var(--ink-muted);">Baskın Eksen</div>
            <div class="text-xs font-semibold" style="color: var(--ink);">${escapeHtml(dominantAxisLabel)}</div>
          </div>
        </div>

        <div>
          <h3 class="text-xs uppercase tracking-[0.15em] font-semibold mb-2.5" style="color: var(--ink-muted);">6 Boyutlu Felsefi Vektör</h3>
          <div class="space-y-3">${axisRows}</div>
        </div>

        <div>
          <h3 class="text-xs uppercase tracking-[0.15em] font-semibold mb-2.5" style="color: var(--ink-muted);">Çelişki / Elenchus Dedektörü</h3>
          <div class="space-y-2">${tensionsList}</div>
        </div>

        <div>
          <h3 class="text-xs uppercase tracking-[0.15em] font-semibold mb-2.5" style="color: var(--ink-muted);">İlke Eğilimleri · Sistem Yorumu (${groundedDrawerAxioms.length})</h3>
          <ul class="space-y-1.5">${axiomsList}</ul>
        </div>
      `;
}

export function bindReasoningDrawerActions(doc, {
  onExitDevMode,
  onOpenConceptLab,
  onSetEngineMode,
  onResetThemes
} = {}) {
  if (!doc || typeof doc.getElementById !== "function") return;
  const exitDevBtn = doc.getElementById("exitDevModeBtn");
  const hybridBtn = doc.getElementById("modeHybridBtn");
  const localBtn = doc.getElementById("modeLocalBtn");
  const resetThemesBtn = doc.getElementById("resetThemesBtn");
  const devOpenLabBtn = doc.getElementById("devOpenConceptLabBtn");

  if (exitDevBtn && typeof onExitDevMode === "function") {
    exitDevBtn.addEventListener("click", onExitDevMode);
  }
  if (devOpenLabBtn && typeof onOpenConceptLab === "function") {
    devOpenLabBtn.addEventListener("click", onOpenConceptLab);
  }
  if (hybridBtn && typeof onSetEngineMode === "function") {
    hybridBtn.addEventListener("click", () => onSetEngineMode("hybrid"));
  }
  if (localBtn && typeof onSetEngineMode === "function") {
    localBtn.addEventListener("click", () => onSetEngineMode("local"));
  }
  if (resetThemesBtn && typeof onResetThemes === "function") {
    resetThemesBtn.addEventListener("click", onResetThemes);
  }
}
