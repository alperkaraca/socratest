/**
 * Result Argument Map & Auditable Relations Presentation Module
 * (Frontend Modularization Phase 3A).
 * Pure markup builders for the argument map, selected node panel,
 * SADE symbolic inferences, auditable relations inspector, and transcript list.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildAuditableRelations({
  formalFindings = [],
  tensionsDetected = [],
  taxonomyMeta = {},
  axiomLabels = {}
} = {}) {
  const defaultMeta = taxonomyMeta.value_tension || { short: "Değer Gerilimi" };
  return [
    ...(formalFindings || []).map((f) => ({
      id: f.id,
      kind: "formal",
      badge: f.typeLabel,
      isContradiction: f.type === "contradicts",
      title: f.type === "contradicts"
        ? "Onaylanan İki Önerme Arasında Çelişki"
        : (f.type === "context_difference" ? "Bağlam Farkı (Çelişki Değil)" : "Kapsam Belirsizliği"),
      sourceA: f.propA,
      sourceB: f.propB,
      rationale: f.rationale,
      editable: true
    })),
    ...(tensionsDetected || []).map((t) => {
      const meta = taxonomyMeta[t.taxonomy] || defaultMeta;
      return {
        id: `tension_${t.id}`,
        kind: "axiom",
        badge: meta.short,
        isContradiction: t.taxonomy === "logical_contradiction",
        title: t.title,
        sourceA: {
          stageLabel: (t.sourceA && t.sourceA.stageLabel) || "Aksiyom A",
          quote: (t.sourceA && t.sourceA.quote) || (axiomLabels[t.a] || t.a),
          scope: (t.sourceA && t.sourceA.confirmedScopes && t.sourceA.confirmedScopes.length) ? t.sourceA.confirmedScopes.join(", ") : "genel",
          axiomLabel: axiomLabels[t.a] || t.a
        },
        sourceB: {
          stageLabel: (t.sourceB && t.sourceB.stageLabel) || "Aksiyom B",
          quote: (t.sourceB && t.sourceB.quote) || (axiomLabels[t.b] || t.b),
          scope: (t.sourceB && t.sourceB.confirmedScopes && t.sourceB.confirmedScopes.length) ? t.sourceB.confirmedScopes.join(", ") : "genel",
          axiomLabel: axiomLabels[t.b] || t.b
        },
        rationale: t.taxonomy === "logical_contradiction"
          ? `Bu iki yanıttan çıkarılan ilkeler (“${axiomLabels[t.a] || t.a}” ve “${axiomLabels[t.b] || t.b}”) aynı kapsamda birlikte doğru olamaz.`
          : `Bu iki yanıt farklı değer öncelikleri arasında felsefi bir gerilim oluşturuyor; kesin bir mantıksal çelişki değil, bilinçli bir denge alanıdır.`,
        editable: false
      };
    })
  ];
}

export function buildRelationsInspectorMarkup({
  auditableRelations = [],
  openRelationId = null,
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!auditableRelations.length) return "";
  return `
        <div class="mt-4 pt-4 border-t space-y-2.5" style="border-color: var(--border);">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="text-[11px] uppercase tracking-[0.14em] font-bold" style="color: var(--ink-secondary);">Tespit Edilen İlişkiler ve Çelişki Gerekçeleri</span>
            <span class="text-[10px]" style="color: var(--ink-muted);">İki kaynak cümleyi yan yana görmek için tıkla</span>
          </div>
          ${auditableRelations.map((rel) => {
            const isOpen = openRelationId === rel.id;
            return `
              <div class="rounded-2xl border overflow-hidden" style="background: var(--bg); border-color: ${rel.isContradiction ? "color-mix(in srgb, var(--terracotta) 40%, var(--border))" : "var(--border)"};">
                <div class="px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: ${rel.isContradiction ? "var(--terracotta-soft)" : "var(--gold-soft)"}; color: ${rel.isContradiction ? "var(--terracotta)" : "var(--gold)"};">${escapeHtml(rel.badge)}</span>
                    <span class="text-xs font-semibold" style="color: var(--ink);">${escapeHtml(rel.title)}</span>
                  </div>
                  <button type="button" data-relation-id="${escapeHtml(rel.id)}" class="toggle-relation-btn text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-colors" style="background: var(--surface); border-color: var(--border-strong); color: var(--terracotta);">
                    ${isOpen ? "Kapat" : (rel.isContradiction ? "Neden çelişki? · İncele" : "Bu ilişkiyi incele")}
                  </button>
                </div>
                ${isOpen ? `
                  <div class="px-3.5 pb-3.5 pt-2 border-t space-y-3 text-xs" style="border-color: var(--border);">
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div class="p-3 rounded-xl border" style="background: var(--surface); border-color: var(--border);">
                        <div class="text-[10px] uppercase tracking-wider font-bold mb-1" style="color: var(--gold);">Kaynak 1 · ${escapeHtml(rel.sourceA.stageLabel)}</div>
                        <p class="italic leading-relaxed mb-1.5" style="color: var(--ink);">“${escapeHtml(rel.sourceA.quote)}”</p>
                        <div class="flex flex-wrap gap-1.5 text-[10px]">
                          <span class="px-2 py-0.5 rounded-full" style="background: var(--gold-soft); color: var(--gold);">Kapsam: ${escapeHtml(rel.sourceA.scope)}</span>
                          ${rel.sourceA.axiomLabel ? `<span class="px-2 py-0.5 rounded-full border" style="border-color: var(--border); color: var(--ink-muted);">İlke: ${escapeHtml(rel.sourceA.axiomLabel)}</span>` : ""}
                        </div>
                        ${rel.editable ? `
                          <div class="mt-2 pt-2 border-t flex items-center gap-1.5" style="border-color: var(--border);">
                            <input type="text" data-edit-prop-id="${escapeHtml(rel.sourceA.id)}" value="${escapeHtml(rel.sourceA.scope)}" class="revise-scope-input flex-1 rounded-lg border px-2 py-1 text-[11px]" style="background: var(--bg); border-color: var(--border); color: var(--ink);" />
                            <button type="button" data-save-prop-id="${escapeHtml(rel.sourceA.id)}" class="save-scope-btn px-2 py-1 rounded-lg text-[10px] font-semibold" style="background: var(--terracotta); color: #FCF9F2;">Güncelle</button>
                          </div>
                        ` : ""}
                      </div>
                      <div class="p-3 rounded-xl border" style="background: var(--surface); border-color: var(--border);">
                        <div class="text-[10px] uppercase tracking-wider font-bold mb-1" style="color: var(--gold);">Kaynak 2 · ${escapeHtml(rel.sourceB.stageLabel)}</div>
                        <p class="italic leading-relaxed mb-1.5" style="color: var(--ink);">“${escapeHtml(rel.sourceB.quote)}”</p>
                        <div class="flex flex-wrap gap-1.5 text-[10px]">
                          <span class="px-2 py-0.5 rounded-full" style="background: var(--gold-soft); color: var(--gold);">Kapsam: ${escapeHtml(rel.sourceB.scope)}</span>
                          ${rel.sourceB.axiomLabel ? `<span class="px-2 py-0.5 rounded-full border" style="border-color: var(--border); color: var(--ink-muted);">İlke: ${escapeHtml(rel.sourceB.axiomLabel)}</span>` : ""}
                        </div>
                        ${rel.editable ? `
                          <div class="mt-2 pt-2 border-t flex items-center gap-1.5" style="border-color: var(--border);">
                            <input type="text" data-edit-prop-id="${escapeHtml(rel.sourceB.id)}" value="${escapeHtml(rel.sourceB.scope)}" class="revise-scope-input flex-1 rounded-lg border px-2 py-1 text-[11px]" style="background: var(--bg); border-color: var(--border); color: var(--ink);" />
                            <button type="button" data-save-prop-id="${escapeHtml(rel.sourceB.id)}" class="save-scope-btn px-2 py-1 rounded-lg text-[10px] font-semibold" style="background: var(--terracotta); color: #FCF9F2;">Güncelle</button>
                          </div>
                        ` : ""}
                      </div>
                    </div>
                    <p class="leading-relaxed" style="color: var(--ink-secondary);"><strong>Gerekçe:</strong> ${escapeHtml(rel.rationale)}</p>
                  </div>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      `;
}

export function buildArgumentMapMarkup({
  transcript = [],
  safeMapIdx = 0,
  selectedStep = null,
  axes = [],
  consReport = { logicalCount: 0, nuanceCount: 0 },
  fallaciesDetected = [],
  derivedInferences = [],
  sadeGraph = { nodes: [] },
  auditableRelations = [],
  openRelationId = null,
  modalityLabelsTr = {},
  ruleLabelsTr = {},
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!transcript.length) return "";

  const selectedEffectsHTML = selectedStep && selectedStep.effects
    ? (axes || []).map((ax) => {
        const d = selectedStep.effects[ax.key] || 0;
        if (!d) return "";
        const pole = d > 0 ? ax.pos : ax.neg;
        return `<span class="px-2 py-0.5 rounded-full text-[11px] font-medium border" style="background: var(--surface); border-color: var(--border); color: var(--ink);">${d > 0 ? "+" : ""}${d} ${escapeHtml(pole)}</span>`;
      }).filter(Boolean).join("")
    : "";

  const totalLogicalContradictions = consReport.logicalCount || 0;
  const mapHeaderBadges = [];
  if (totalLogicalContradictions > 0) {
    mapHeaderBadges.push(`<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold" style="background: var(--terracotta-soft); color: var(--terracotta);">${totalLogicalContradictions} Mantıksal Çelişki</span>`);
  }
  if ((consReport.nuanceCount || 0) > 0) {
    mapHeaderBadges.push(`<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold" style="background: var(--gold-soft); color: var(--gold);">${consReport.nuanceCount} Değer/Bağlam Gerilimi</span>`);
  }
  if (fallaciesDetected.length > 0) {
    mapHeaderBadges.push(`<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold" style="background: var(--gold-soft); color: var(--gold);">${fallaciesDetected.length} Safsata Notu</span>`);
  } else {
    mapHeaderBadges.push(`<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold" style="background: var(--olive-soft); color: var(--olive);">${totalLogicalContradictions === 0 ? "Tutarlı Akıl Yürütme · Safsata Yok" : "Safsata Yok"}</span>`);
  }

  const relationsInspectorHTML = buildRelationsInspectorMarkup({
    auditableRelations,
    openRelationId,
    escapeHtml
  });

  return `
        <div class="marble-card rounded-3xl p-5 sm:p-6">
          <div class="flex items-center justify-between gap-2 mb-4 flex-wrap">
            <div>
              <h2 class="font-serif-display text-xl sm:text-2xl font-bold flex items-center gap-2">
                <i data-lucide="git-branch" class="w-4 h-4" style="color: var(--terracotta);"></i>
                <span>Argüman Haritası</span>
              </h2>
              <p class="text-xs mt-0.5" style="color: var(--ink-muted);">Tezinden senteze giden akıl yürütme zinciri — vektör etkisini ve onaylı önermeleri görmek için bir düğüme tıkla.</p>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              ${mapHeaderBadges.join("")}
            </div>
          </div>

          <div class="space-y-2.5">
            ${transcript.map((item, idx) => {
              const isSelected = idx === safeMapIdx;
              const propBadge = Array.isArray(item.confirmedPropositions) && item.confirmedPropositions.length
                ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--olive-soft); color: var(--olive);">${item.confirmedPropositions.length} Onaylı Önerme</span>`
                : "";
              return `
                <div class="relative">
                  <button type="button" data-map-idx="${idx}" class="arg-map-node w-full text-left p-3.5 rounded-2xl border transition-all" style="background: ${isSelected ? "color-mix(in srgb, var(--gold-soft) 60%, var(--surface))" : "var(--bg)"}; border-color: ${isSelected ? "var(--terracotta)" : "var(--border)"};">
                    <div class="flex items-center justify-between gap-2 mb-1 flex-wrap">
                      <span class="text-[10px] uppercase tracking-[0.16em] font-bold" style="color: ${isSelected ? "var(--terracotta)" : "var(--gold)"};">${escapeHtml(item.stageLabel)}</span>
                      <div class="flex items-center gap-1.5 flex-wrap">
                        ${propBadge}
                        ${item.fallacy ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--gold-soft); color: var(--gold);">⚠ ${escapeHtml(item.fallacy.name)}</span>` : ""}
                        ${!propBadge ? (item.inferredAxioms || []).slice(0, 1).map((ax) => `<span class="px-2 py-0.5 rounded-full text-[10px]" style="background: var(--surface); color: var(--ink-muted); border: 1px solid var(--border);">${escapeHtml(ax.length > 38 ? ax.slice(0, 35) + "..." : ax)}</span>`).join("") : ""}
                      </div>
                    </div>
                    <div class="text-xs sm:text-sm font-medium leading-snug" style="color: var(--ink);">${escapeHtml(item.chosenLabel)}</div>
                  </button>
                  ${idx < transcript.length - 1 ? `<div class="h-3 w-px mx-auto" style="background: var(--gold);"></div>` : ""}
                </div>
              `;
            }).join("")}
          </div>

          ${selectedStep ? `
            <div class="mt-4 p-3.5 rounded-2xl border text-xs" style="background: var(--bg); border-color: var(--border);">
              <div class="font-semibold uppercase tracking-wider text-[10px] mb-1.5" style="color: var(--gold);">Seçili Düğüm Analizi · ${escapeHtml(selectedStep.stageLabel)}</div>
              <p class="mb-2" style="color: var(--ink-secondary);"><strong>Soru:</strong> ${escapeHtml(selectedStep.question)}</p>
              ${Array.isArray(selectedStep.confirmedPropositions) && selectedStep.confirmedPropositions.length ? `
                <div class="mb-2.5 space-y-1.5">
                  <div class="text-[10px] uppercase tracking-wider font-semibold" style="color: var(--olive);">Onayladığın Önermeler</div>
                  ${selectedStep.confirmedPropositions.map((cp) => `
                    <div class="px-2.5 py-1.5 rounded-xl border flex items-center justify-between gap-2 flex-wrap" style="background: var(--surface); border-color: var(--border);">
                      <span class="italic" style="color: var(--ink);">“${escapeHtml(cp.quote)}”</span>
                      <span class="text-[10px] px-2 py-0.5 rounded-full" style="background: var(--gold-soft); color: var(--gold);">Kapsam: ${escapeHtml(cp.scope)} · ${escapeHtml(modalityLabelsTr[cp.modality] || cp.modality)}</span>
                    </div>
                  `).join("")}
                </div>
              ` : ""}
              ${selectedEffectsHTML ? `<div class="flex flex-wrap gap-1.5 mb-2">${selectedEffectsHTML}</div>` : ""}
              ${selectedStep.inferredAxioms && selectedStep.inferredAxioms.length ? `<p class="text-[11px]" style="color: var(--ink-muted);"><strong>Eksen / Aksiyom Eşleşmesi:</strong> ${escapeHtml(selectedStep.inferredAxioms.join(" · "))}</p>` : ""}
              ${selectedStep.fallacy ? `<p class="mt-1.5" style="color: var(--terracotta);"><strong>Mantık Notu (${escapeHtml(selectedStep.fallacy.name)}):</strong> ${escapeHtml(selectedStep.fallacy.explanation)}</p>` : ""}
            </div>
          ` : ""}

          ${derivedInferences.length ? `
            <div class="mt-4 pt-4 border-t space-y-2" style="border-color: var(--border);">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="text-[11px] uppercase tracking-[0.14em] font-bold" style="color: var(--olive);">SADE Sembolik Çıkarımları ve Öncül İzleri</span>
                <span class="text-[10px]" style="color: var(--ink-muted);">Yalnızca onaylı önermelerden deterministik çıkarım</span>
              </div>
              ${derivedInferences.map((inf) => {
                const byId = new Map(((sadeGraph && sadeGraph.nodes) || []).map((n) => [n.id, n]));
                const premiseLabels = (inf.proof || []).map((pid) => {
                  const pn = byId.get(pid);
                  return pn ? `${escapeHtml(pid)}: “${escapeHtml(pn.quote || pn.statement)}”` : escapeHtml(pid);
                });
                return `
                  <div class="p-3 rounded-2xl border text-xs space-y-1.5" style="background: color-mix(in srgb, var(--olive-soft) 50%, var(--surface)); border-color: color-mix(in srgb, var(--olive) 35%, var(--border));">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <span class="font-semibold" style="color: var(--olive);">Türetilen (${escapeHtml(inf.id)}): ${escapeHtml(inf.statement)}</span>
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold" style="background: var(--surface); color: var(--olive); border: 1px solid var(--border);">${escapeHtml(ruleLabelsTr[inf.ruleId] || inf.ruleId)}</span>
                    </div>
                    <div class="text-[11px]" style="color: var(--ink-secondary);"><strong>Öncül İzi:</strong> ${premiseLabels.join(" + ")}</div>
                    <div class="text-[10px]" style="color: var(--ink-muted);">Kapsam: ${escapeHtml(inf.scope)} · Kip: ${escapeHtml(modalityLabelsTr[inf.modality] || inf.modality)} · Statü: Türetilmiş (derived)</div>
                  </div>
                `;
              }).join("")}
            </div>
          ` : ""}

          ${relationsInspectorHTML}
        </div>
      `;
}

export function buildTranscriptListMarkup({
  transcript = [],
  escapeHtml = defaultEscapeHtml
} = {}) {
  return (transcript || []).map((item) => `
        <div class="p-4 rounded-2xl border" style="background: var(--bg); border-color: var(--border);">
          <div class="text-[10px] uppercase tracking-[0.16em] font-semibold mb-1" style="color: var(--gold);">${escapeHtml(item.stageLabel)}</div>
          <div class="font-serif-display text-lg font-semibold leading-snug mb-2" style="color: var(--ink);">${escapeHtml(item.question)}</div>
          <div class="text-xs sm:text-sm font-medium mb-1" style="color: var(--terracotta);">→ ${escapeHtml(item.chosenLabel)}</div>
          ${item.inferredAxioms && item.inferredAxioms.length ? `<div class="text-[11px]" style="color: var(--ink-muted);">Çıkarım: ${escapeHtml(item.inferredAxioms.join(" · "))}</div>` : ""}
        </div>
      `).join("");
}
