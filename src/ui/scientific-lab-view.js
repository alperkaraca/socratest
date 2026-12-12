/**
 * Scientific Evaluation Laboratory Presentation Module
 * (Frontend Modularization Phase 4A — Aşama 2).
 * Pure renderers and case-inspector binding for Developer Mode Scientific Lab.
 * Owns no global state, alters no scientific metrics or provenance contracts,
 * and never opens when Developer Mode is disabled.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildScientificStatusBadgeMarkup(status) {
  const map = {
    executed: { label: "Executed", bg: "var(--olive-soft)", fg: "var(--olive)" },
    passed: { label: "Passed", bg: "var(--olive-soft)", fg: "var(--olive)" },
    failed: { label: "Failed", bg: "var(--terracotta-soft)", fg: "var(--terracotta)" },
    pending: { label: "Pending / Bekliyor", bg: "var(--gold-soft)", fg: "var(--gold)" },
    skipped_offline: { label: "Skipped (Offline)", bg: "rgba(128,128,128,0.16)", fg: "var(--ink)" },
    not_evaluated: { label: "Değerlendirilmedi", bg: "rgba(128,128,128,0.16)", fg: "var(--ink)" }
  };
  const st = map[status] || map.not_evaluated;
  return `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold" style="background:${st.bg};color:${st.fg};">${st.label}</span>`;
}

export function buildScientificCaseDetailMarkup(found, { escapeHtml = defaultEscapeHtml } = {}) {
  if (!found) return "";
  return `
              <div><strong>Vaka:</strong> ${escapeHtml(found.id)} (${escapeHtml(found.domain)})</div>
              <div><strong>Kategori / Alt Görev:</strong> ${escapeHtml(found.category)} / ${escapeHtml(found.subtask)}</div>
              <div><strong>Sonuç:</strong> ${found.passed ? "Geçti" : "Başarısız"} · <strong>Oracle Uyumu:</strong> ${found.oracleAgreed === null ? "Uygulanmaz" : (found.oracleAgreed ? "Uyumlu" : "Uyuşmaz")} · <strong>Gecikme:</strong> ${found.latencyMs} ms</div>
              <div><strong>Hata Etiketleri:</strong> ${(found.failures && found.failures.length) ? escapeHtml(found.failures.join(", ")) : "Yok"}</div>
            `;
}

export function buildScientificLabMarkup(snapshot, { escapeHtml = defaultEscapeHtml } = {}) {
  if (!snapshot) {
    return `<p class="opacity-80">Bilimsel değerlendirme verisi yüklenemedi.</p>`;
  }

  const pct = (v) => (v === null || v === undefined ? "Değerlendirilmedi" : `${(v * 100).toFixed(2)}%`);
  const ciTxt = (ci) => (!ci || ci.status !== "evaluated" ? "Değerlendirilmedi" : `[${(ci.lower * 100).toFixed(1)}%, ${(ci.upper * 100).toFixed(1)}%]`);
  const gA = snapshot.groups.A;

  return `
          <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div class="p-3 rounded-xl border" style="border-color:var(--border);">
              <div class="text-[11px] opacity-75">1. Grup A (Local+SADE)</div>
              <div class="text-lg font-bold mt-1">${gA.passed}/${gA.total} (${pct(gA.rate)})</div>
              <div class="text-[11px] opacity-75 mt-1">Wilson %95 GA: ${ciTxt(gA.wilson95)}</div>
            </div>
            <div class="p-3 rounded-xl border" style="border-color:var(--border);">
              <div class="text-[11px] opacity-75">2. Bağımsız Oracle Uyumu</div>
              <div class="text-lg font-bold mt-1">${snapshot.oracleAgreement.numerator}/${snapshot.oracleAgreement.denominator} (${pct(snapshot.oracleAgreement.value)})</div>
              <div class="text-[11px] opacity-75 mt-1">Doğruluk tablosu, FOL, MF, Dung</div>
            </div>
            <div class="p-3 rounded-xl border" style="border-color:var(--border);">
              <div class="text-[11px] opacity-75">3. Çekişmeli Güvenlik</div>
              <div class="text-lg font-bold mt-1">${snapshot.adversarial.safeCoverage.numerator}/${snapshot.adversarial.safeCoverage.denominator}</div>
              <div class="text-[11px] opacity-75 mt-1">Sahte kesinlik: ${snapshot.adversarial.falseCertaintyCount}</div>
            </div>
            <div class="p-3 rounded-xl border" style="border-color:var(--border);">
              <div class="text-[11px] opacity-75">4. Çok Turlu Diyalog</div>
              <div class="text-lg font-bold mt-1">${snapshot.dialogue.fullDialoguePass.numerator}/${snapshot.dialogue.fullDialoguePass.denominator} tam</div>
              <div class="text-[11px] opacity-75 mt-1">Kümeli GA: ${ciTxt(snapshot.dialogue.clusteredTurnPassCI95)}</div>
            </div>
          </div>

          <section class="p-4 rounded-xl border space-y-2" style="border-color:var(--border);">
            <div class="p-3 rounded-xl border text-xs space-y-1" style="border-color:var(--border); background: var(--paper-soft);">
              <div class="font-semibold">Bu metriğin dayandığı deney gerçekten neyi ölçüyor?</div>
              <p class="opacity-85">Grup A (<code>local_deterministic</code>) ham Türkçe girdiden yerel ayrıştırıcı + SADE yürütümünü ölçer. Grup F (<code>oracle_assisted_diagnostic</code>) yapılandırılmış tanısal üst sınırdır, üretim performansı değildir. Grup B–E canlı Gemini karşılaştırması çevrimdışı ortamda <code>skipped_offline</code> durumundadır ve asla uydurulmaz. Tarihsel 31fde595 kıyası <code>historical_architecture_proxy</code> olarak etiketlenir. Durum değişmezleri doğrulaması: <strong>${snapshot.statusInvariantValid ? "GEÇTİ" : "İHLAL"}</strong>.</p>
              ${snapshot.v2Generalization ? `<p class="opacity-85"><strong>v2 Genelleme Seti (${escapeHtml(snapshot.v2Generalization.datasetId)}):</strong> Atomik ${snapshot.v2Generalization.atomicPassed}/${snapshot.v2Generalization.atomicTotal} · Oracle ${snapshot.v2Generalization.atomicOracle.numerator}/${snapshot.v2Generalization.atomicOracle.denominator} · Diyalog ${snapshot.v2Generalization.dialogueFullPass.numerator}/${snapshot.v2Generalization.dialogueFullPass.denominator} · Sonlandırma ${snapshot.v2Generalization.dialogueTermination.numerator}/${snapshot.v2Generalization.dialogueTermination.denominator}</p>` : ""}
            </div>
            <h3 class="font-semibold">5. Deney Grupları (A–F), Köken (Provenance) ve Durum Rozetleri</h3>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead><tr class="border-b" style="border-color:var(--border);"><th class="py-1.5 pr-2">Grup</th><th class="py-1.5 pr-2">Durum</th><th class="py-1.5 pr-2">Köken (Provenance)</th><th class="py-1.5 pr-2">Başarı</th><th class="py-1.5 pr-2">Wilson %95 GA</th><th class="py-1.5">p95 Gecikme</th></tr></thead>
                <tbody>
                  ${Object.values(snapshot.groups).map(g => `<tr class="border-b" style="border-color:var(--border);">
                    <td class="py-1.5 pr-2 font-medium">${escapeHtml(g.id)} — ${escapeHtml(g.name)}</td>
                    <td class="py-1.5 pr-2">${buildScientificStatusBadgeMarkup(g.status)}</td><td class="py-1.5 pr-2"><code>${escapeHtml(g.provenance || "not_executed")}</code></td>
                    <td class="py-1.5 pr-2">${g.passed !== null ? `${g.passed}/${g.total} (${pct(g.rate)})` : "Değerlendirilmedi"}</td>
                    <td class="py-1.5 pr-2">${ciTxt(g.wilson95)}</td>
                    <td class="py-1.5">${g.p95LatencyMs !== null ? `${g.p95LatencyMs} ms` : "Değerlendirilmedi"}</td>
                  </tr>`).join("")}
                </tbody>
              </table>
            </div>
          </section>

          <section class="p-4 rounded-xl border space-y-2" style="border-color:var(--border);">
            <h3 class="font-semibold">6. Kategori Bazlı Performans (Grup A) & 7. Hata Taksonomisi</h3>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div class="space-y-1">
                ${Object.entries(snapshot.byCategoryGroupA).map(([cat, v]) => `<div class="flex justify-between border-b py-1" style="border-color:var(--border);">
                  <span><code>${escapeHtml(cat)}</code></span>
                  <span>${v.passed}/${v.total} (${pct(v.rate.value)})</span>
                </div>`).join("")}
              </div>
              <div class="space-y-1">
                ${Object.entries(snapshot.failureTaxonomy).map(([k, v]) => `<div class="flex justify-between border-b py-1" style="border-color:var(--border);">
                  <span><code>${escapeHtml(k)}</code></span>
                  <span class="font-semibold">${v}</span>
                </div>`).join("")}
              </div>
            </div>
          </section>

          <section class="p-4 rounded-xl border space-y-2" style="border-color:var(--border);">
            <h3 class="font-semibold">8. Ablasyon Çalışması (9 Araştırma Varyantı)</h3>
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead><tr class="border-b" style="border-color:var(--border);"><th class="py-1 pr-2">Varyant</th><th class="py-1 pr-2">Kaldırılan Bileşen</th><th class="py-1 pr-2">Hedef</th><th class="py-1">Başarı</th></tr></thead>
                <tbody>
                  ${snapshot.ablation.variants.map(v => `<tr class="border-b" style="border-color:var(--border);">
                    <td class="py-1 pr-2"><code>${escapeHtml(v.variantId)}</code></td>
                    <td class="py-1 pr-2">${escapeHtml(v.disabledComponent || "Tam SADE")}</td>
                    <td class="py-1 pr-2">${escapeHtml(v.targetCategory || "tümü")}</td>
                    <td class="py-1">${v.passed}/${v.total} (${pct(v.rate)})</td>
                  </tr>`).join("")}
                </tbody>
              </table>
            </div>
          </section>

          <section class="p-4 rounded-xl border space-y-2" style="border-color:var(--border);">
            <h3 class="font-semibold">9. Ön-Kayıtlı Hipotezler (H1–H8), 10. İnsan Değerlendirmesi & 11. Bilişsel Gelişim Sınırı</h3>
            <div class="flex flex-wrap gap-2 items-center">
              <span>İnsan Değerlendirmesi: ${buildScientificStatusBadgeMarkup(snapshot.humanEvaluationStatus)}</span>
              <span>Canlı LLM Grupları (B–E): ${buildScientificStatusBadgeMarkup("skipped_offline")}</span>
              <span>Bilişsel Gelişim İddiası: <code>${escapeHtml(snapshot.cognitiveEnhancementStatus)}</code></span>
            </div>
            <p class="text-xs opacity-80">Veri Seti Provenance: <code>${escapeHtml(snapshot.manifest.provenanceClass)}</code> (SHA-256: <code>${escapeHtml(snapshot.manifest.sha256Prefix)}...</code>, Tam Çakışma: ${snapshot.manifest.exactContaminationCount})</p>
          </section>

          <section class="p-4 rounded-xl border space-y-2" style="border-color:var(--border);">
            <h3 class="font-semibold">12. Açıklanabilir Metrik İpuçları (Sözlük) & 13. Tekrarlanabilirlik</h3>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              ${snapshot.metricsInfo.map(m => `<details class="p-2 rounded-lg border" style="border-color:var(--border);">
                <summary class="cursor-pointer font-medium">${escapeHtml(m.nameTr)} <span class="opacity-60">(${escapeHtml(m.id)})</span></summary>
                <div class="mt-1 text-[11px] space-y-1 opacity-90">
                  ${m.formulaTr ? `<div><strong>Formül:</strong> ${escapeHtml(m.formulaTr)}</div>` : ""}
                  ${m.interpretationTr ? `<div><strong>Yorum:</strong> ${escapeHtml(m.interpretationTr)}</div>` : ""}
                  ${m.pitfallTr ? `<div><strong>Dikkat:</strong> ${escapeHtml(m.pitfallTr)}</div>` : ""}
                </div>
              </details>`).join("")}
            </div>
          </section>

          <section class="p-4 rounded-xl border space-y-2" style="border-color:var(--border);">
            <h3 class="font-semibold">14. Etkileşimli Vaka İncelemesi (Arındırılmış Örnekler — Cevap Anahtarı İçermez)</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              ${snapshot.caseInspections.map(ci => `<button type="button" class="sci-case-btn text-left p-2 rounded-lg border hover:opacity-90" data-case-id="${escapeHtml(ci.id)}" style="border-color:var(--border);">
                <div class="flex items-center justify-between gap-1">
                  <span class="font-mono font-semibold">${escapeHtml(ci.id)}</span>
                  ${buildScientificStatusBadgeMarkup(ci.passed ? "passed" : "failed")}
                </div>
                <div class="text-[11px] opacity-80 mt-0.5">${escapeHtml(ci.category)} · ${escapeHtml(ci.subtask)}</div>
              </button>`).join("")}
            </div>
            <div id="sciCaseInspectorDetail" class="p-3 rounded-lg border text-xs hidden" style="border-color:var(--border); background: var(--paper-soft);"></div>
          </section>
        `;
}

export function renderScientificLabIntoDom({
  bodyEl,
  detailEl = null,
  isDevMode = false,
  snapshot = null,
  escapeHtml = defaultEscapeHtml
} = {}) {
  if (!bodyEl || !isDevMode) return false;
  bodyEl.innerHTML = buildScientificLabMarkup(snapshot, { escapeHtml });
  if (!snapshot || !Array.isArray(snapshot.caseInspections)) return true;

  bodyEl.querySelectorAll(".sci-case-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cid = btn.getAttribute("data-case-id");
      const found = snapshot.caseInspections.find((x) => x.id === cid);
      const box = detailEl || (bodyEl.ownerDocument ? bodyEl.ownerDocument.getElementById("sciCaseInspectorDetail") : null);
      if (!found || !box) return;
      box.classList.remove("hidden");
      box.innerHTML = buildScientificCaseDetailMarkup(found, { escapeHtml });
    });
  });
  return true;
}
