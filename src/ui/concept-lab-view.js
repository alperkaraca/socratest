/**
 * Concept Laboratory Presentation View Module
 * (Frontend Modularization Phase 4A — Aşama 3).
 * Builds the full Concept Lab body HTML from explicit computed parameters
 * and binds DOM listeners to explicit callbacks without owning state or
 * mutating the SADE session directly.
 */

import {
  WALKTHROUGH_STEPS_TR,
  MF_USAGE_TR,
  renderAccessibleTooltip,
  buildMembershipSvg,
  buildConceptLabMfInputsMarkup,
  buildConceptLabGlossaryMarkup
} from "./concept-lab-components.js";

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export function buildConceptLabBodyMarkup({
  labState,
  undoCount = 0,
  tpl,
  dims = [],
  dimA,
  dimB,
  currValA = 0.5,
  currValB = 0.5,
  dimOpComparison,
  dimCauseEffect,
  dimSensitivity,
  dimDecisionPreview,
  trueMamdaniModel,
  trueSensitivity,
  activeInference = null,
  soritesComparison = null,
  soritesCurve = null,
  mfCurve = null,
  mfMarkerX = 0,
  mfEvalSample = { x: 0, mu: 0 },
  workspaceOperatorFamily = "min_max",
  glossary = [],
  operatorFamilies = {},
  membershipFunctionDocs = {},
  rankingScoreDisclaimerTr = "",
  fuzzyReplayCaveatTr = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  const tip = (id, label) => renderAccessibleTooltip(id, label, labState.openTooltipId, { escapeHtml });
  const stepObj = WALKTHROUGH_STEPS_TR[labState.walkthroughStep] || WALKTHROUGH_STEPS_TR[0];

  // §6.1 Introduction Panel + §6.10 Top Controls
  let mainHtml = `
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button type="button" id="conceptLabIntroToggleBtn" class="px-2.5 py-1 rounded-lg border font-medium" style="border-color: var(--olive); background: var(--gold-soft);">
            ${labState.introOpen ? "Tanıtım Panelini Gizle" : "Tanıtım Panelini Göster"}
          </button>
          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" id="labUndoBtn" class="px-2.5 py-1 rounded-lg border" style="border-color: var(--border);" ${undoCount ? "" : "disabled"}>Geri Al (${undoCount})</button>
            <button type="button" id="labSnapshotBtn" class="px-2.5 py-1 rounded-lg border" style="border-color: var(--border);">Anlık Karşılaştır</button>${tip("snapshot", "Karşılaştır")}
            <button type="button" id="labResetBtn" class="px-2.5 py-1 rounded-lg border" style="border-color: var(--border);">Varsayılana Sıfırla</button>
            <button type="button" id="labClearBtn" class="px-2.5 py-1 rounded-lg border" style="border-color: var(--border);">Temizle</button>
          </div>
        </div>

        ${labState.introOpen ? `
          <section data-lab-intro-panel="true" class="p-3.5 rounded-xl border space-y-2 text-xs" style="border-color: var(--olive); background: var(--gold-soft);">
            <div class="grid sm:grid-cols-2 gap-2.5">
              <div><strong>Kavram Laboratuvarı Nedir?</strong><p class="opacity-85 mt-0.5">Felsefi kavramların dereceli ve bağlamsal sınırlarını incelemek için geliştirici moduna özel, deterministik ve izole bir deney alanıdır.</p></div>
              <div><strong>Neyi Modeller? (Bir Değeri Değiştirmek Neyi Değiştirir?)</strong><p class="opacity-85 mt-0.5">Örneğin <strong>Düşünsel Özgürlük = 0.85</strong> iken <strong>Ekonomik Özgürlük 0.30 → 0.60</strong> yapıldığında, Minimum modelinde birleşik sonuç <strong>0.30 → 0.60 (+0.30)</strong> yükselir; iki boyut arasındaki gerilim 0.55'ten 0.25'e düşer ve Sokratik soru odağı <em>dereceli gerilim</em> yerine <em>yeterlilik eşiği</em> sorgulamasına geçer.</p></div>
              <div><strong>Ne Değildir?</strong><p class="opacity-85 mt-0.5">Olasılık hesabı, ahlaki puanlama, kişilik/zekâ testi veya otomatik inanç çıkarımı değildir; açık onay verilene kadar aktif diyaloğu değiştirmez.</p></div>
              <div><strong>Nasıl Kullanılır?</strong><p class="opacity-85 mt-0.5">Kavram seçin, boyut sürgülerini veya MF parametrelerini değiştirin; operatör farkını, duyarlılık analizini, anlık karşılaştırmayı ve Sokratik karar etkisini izleyin.</p></div>
            </div>
          </section>
        ` : ""}

        <section data-lab-walkthrough="true" class="p-3 rounded-xl border space-y-2 text-xs" style="border-color: var(--border);">
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold" style="color: var(--olive);">Rehberli Tur (${labState.walkthroughStep + 1} / ${WALKTHROUGH_STEPS_TR.length}): ${escapeHtml(stepObj.title)}</span>
            <div class="flex gap-1">
              <button type="button" id="labStepPrevBtn" class="px-2 py-0.5 rounded border" style="border-color: var(--border);" ${labState.walkthroughStep === 0 ? "disabled" : ""}>Önceki</button>
              <button type="button" id="labStepNextBtn" class="px-2 py-0.5 rounded border" style="border-color: var(--border);" ${labState.walkthroughStep >= WALKTHROUGH_STEPS_TR.length - 1 ? "disabled" : ""}>Sonraki</button>
            </div>
          </div>
          <p class="opacity-85">${escapeHtml(stepObj.body)}</p>
        </section>

        <div class="p-3.5 rounded-xl border" style="border-color: var(--border);">
          <div class="text-sm font-semibold">${escapeHtml(tpl.titleTr)}</div>
          <p class="text-xs opacity-80 mt-1">${escapeHtml(tpl.descriptionTr)}</p>
          <p class="text-[11px] mt-1.5 italic opacity-75">Örnek ifade: "${escapeHtml(tpl.promptExampleTr)}"</p>
        </div>`;

  if (labState.activeScenario === "sorites" && soritesComparison && soritesCurve) {
    mainHtml += `<div class="p-3.5 rounded-xl border space-y-3" style="border-color: var(--border);">
            <div class="flex items-center justify-between text-xs">
              <label for="soritesRange" class="font-medium">Kum tanesi sayısı: <strong>${labState.soritesGrains}</strong> ${tip("mu", "μ")}</label>
              <span class="opacity-70">0 – 250 aralığı</span>
            </div>
            <input id="soritesRange" type="range" min="0" max="250" step="1" value="${labState.soritesGrains}" class="w-full" />
            <div class="grid sm:grid-cols-3 gap-2 text-xs">
              ${soritesComparison.comparisons.map((c) => `<div class="p-2.5 rounded-lg border" style="border-color: var(--border);">
                <div class="font-medium">${escapeHtml(c.label)}</div>
                <div class="text-base font-bold mt-1" style="color: var(--olive);">μ = ${c.membershipDegree !== null ? c.membershipDegree : "—"}</div>
                <div class="text-[11px] opacity-70">${escapeHtml(c.mfType)}</div>
              </div>`).join("")}
            </div>
            ${buildMembershipSvg(soritesCurve.samples, labState.soritesGrains, 0, 1000)}
            <p class="text-[11px] opacity-80">${escapeHtml(soritesComparison.epistemicNoteTr)}</p>
          </div>`;
  } else {
    // 1. Dimension Sliders
    mainHtml += `<div data-lab-dimensions="true" class="p-3.5 rounded-xl border space-y-3" style="border-color: var(--border);">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span class="font-semibold">Kavram Boyutları (İzole Deney — Aktif İnanç Değildir) ${tip("dims", "Boyutlar")} ${tip("provenance", "Provenance")}</span>
              <div class="flex items-center gap-1.5">
                <label for="labOpFamilySelect" class="text-[11px] font-medium">Operatör:</label>
                <select id="labOpFamilySelect" class="text-xs px-2 py-1 rounded border" style="background: var(--surface); border-color: var(--border);">
                  <option value="min_max" ${labState.operatorFamily === "min_max" ? "selected" : ""}>Min-Max (Zadeh)</option>
                  <option value="product" ${labState.operatorFamily === "product" ? "selected" : ""}>Product</option>
                  <option value="lukasiewicz" ${labState.operatorFamily === "lukasiewicz" ? "selected" : ""}>Łukasiewicz</option>
                </select>
                ${tip("tnorm", "t-norm")}
              </div>
            </div>
            <div class="space-y-2.5">
              ${dims.map((d) => {
                const v = labState.dimensionRatings[d.dimensionId] ?? 0.5;
                return `<div class="text-xs">
                  <div class="flex justify-between">
                    <span><strong>${escapeHtml(d.label)}</strong> — ${escapeHtml(d.description)}</span>
                    <span class="font-mono" data-lab-dim-val="${escapeHtml(d.dimensionId)}">μ = ${Number(v).toFixed(2)}</span>
                  </div>
                  <input type="range" data-lab-dim="${escapeHtml(d.dimensionId)}" min="0" max="1" step="0.05" value="${v}" class="w-full" />
                </div>`;
              }).join("")}
            </div>
          </div>`;

    // 2. Dynamic Cause-Effect + 3-Operator Comparison + Sensitivity + Socratic Decision Preview
    const diffSign = dimCauseEffect.numericalDifference >= 0 ? "+" : "";
    mainHtml += `
          <div class="p-3.5 rounded-xl border space-y-3" style="border-color: var(--border);">
            <div data-lab-cause-effect="true" class="p-2.5 rounded-lg border text-xs space-y-1" style="border-color: var(--olive); background: var(--gold-soft);">
              <div class="font-semibold">Dinamik Neden-Sonuç Açıklaması (${escapeHtml(dimA.label)} &amp; ${escapeHtml(dimB.label)})</div>
              <div data-lab-cause-summary="true">Önceki → Güncel (${escapeHtml(labState.operatorFamily)}): <strong>${dimCauseEffect.previousResult.toFixed(2)} → ${dimCauseEffect.currentResult.toFixed(2)}</strong> (fark: <strong>${diffSign}${dimCauseEffect.numericalDifference.toFixed(2)}</strong>) · Sınırlayıcı ölçüt: <strong>${escapeHtml(dimCauseEffect.limitingCriterion)}</strong></div>
              <p class="mt-0.5">${escapeHtml(dimCauseEffect.mathematicalExplanationTr)}</p>
              <p class="mt-0.5 opacity-85">${escapeHtml(dimCauseEffect.philosophicalInterpretationTr)}</p>
            </div>

            <div data-lab-operator-compare="true" class="p-2.5 rounded-lg border space-y-1.5 text-xs" style="border-color: var(--border);">
              <div class="font-semibold">3 Operatör Ailesi Karşılaştırması (${escapeHtml(dimA.label)}=${currValA.toFixed(2)}, ${escapeHtml(dimB.label)}=${currValB.toFixed(2)}) ${tip("tnorm", "t-norm")}</div>
              <div class="grid sm:grid-cols-3 gap-2">
                ${(dimOpComparison.comparisons || []).map((row) => `<div data-lab-op-card="${escapeHtml(row.familyId)}" class="p-2 rounded border" style="border-color: ${row.familyId === labState.operatorFamily ? "var(--olive)" : "var(--border)"};">
                  <div class="font-semibold">${escapeHtml(row.nameTr || row.familyId)}</div>
                  <div class="font-mono text-[10px]">${escapeHtml(row.formula)}</div>
                  <div>Birleşik derece = <strong>${Number(row.result).toFixed(2)}</strong></div>
                  <div class="text-[10px] opacity-80">${escapeHtml(row.explanationTr)}</div>
                </div>`).join("")}
              </div>
            </div>

            <div data-lab-sensitivity="true" class="p-2.5 rounded-lg border space-y-1.5 text-xs" style="border-color: var(--border);">
              <div class="font-semibold">Duyarlılık Analizi (Tek Parametre +0.10) ${tip("sensitivity", "Duyarlılık")}</div>
              <div>Taban sonuç: <strong>${Number(dimSensitivity.baseline?.result ?? 0).toFixed(2)}</strong> · Sınırlayıcı ölçüt: <strong>${escapeHtml(dimSensitivity.limitingCriterion || "—")}</strong></div>
              <div class="grid sm:grid-cols-2 gap-1.5">
                ${(dimSensitivity.variations || []).map((v) => `<div data-lab-sens-row="true" class="p-1.5 rounded border" style="border-color: var(--border);">
                  <div><strong>Değiştirilen:</strong> ${escapeHtml(v.parameter)} (${Number(v.before).toFixed(2)} → ${Number(v.after).toFixed(2)})</div>
                  <div class="text-[11px] opacity-85"><strong>Sabit tutulan:</strong> ${escapeHtml(v.heldConstant)}</div>
                  <div>Sonuç: <strong>${Number(v.beforeResult).toFixed(2)} → ${Number(v.afterResult).toFixed(2)}</strong> (duyarlılık: ${v.localSensitivity})</div>
                </div>`).join("")}
              </div>
              <p class="text-[11px] opacity-80">${escapeHtml(dimSensitivity.caveatTr || "")}</p>
            </div>

            <div data-lab-decision-preview="true" class="p-2.5 rounded-lg border space-y-1 text-xs" style="border-color: var(--gold); background: var(--gold-soft);">
              <div class="flex items-center justify-between gap-2">
                <span class="font-semibold">Sokratik Karar Etkisi Önizlemesi (Gerçek Strateji Motoru)</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded border" style="border-color: var(--olive);">İzole Sandbox</span>
              </div>
              <div><strong>Seçilen Strateji:</strong> ${escapeHtml(dimDecisionPreview.selectedStrategyLabelTr || dimDecisionPreview.selectedStrategy || "—")}</div>
              <div><strong>Gerilim Durumu:</strong> ${escapeHtml(dimDecisionPreview.tensionLabelTr || "—")}</div>
              <div><strong>Önizleme Sorusu:</strong> ${escapeHtml(dimDecisionPreview.candidateQuestionTr || "—")}</div>
              <div data-lab-decision-rationale="true"><strong>Seçim Dayanağı:</strong> ${escapeHtml(dimDecisionPreview.rationaleTr || "—")}</div>
              <div class="text-[10px] opacity-80">${escapeHtml(rankingScoreDisclaimerTr)}</div>
            </div>
          </div>`;

    // 3. All 5 Editable Membership Functions Editor
    const mfType = labState.mfType || "trapezoidal";
    const mfCfg = (labState.mfConfigs && labState.mfConfigs[mfType]) || {};
    const mfMeta = MF_USAGE_TR[mfType] || MF_USAGE_TR.trapezoidal;
    const mfInputsHtml = buildConceptLabMfInputsMarkup({ mfType, mfCfg, escapeHtml });

    mainHtml += `<div data-lab-mf-editor="true" class="p-3 rounded-xl border space-y-2 text-xs" style="border-color: var(--border);">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-semibold">Üyelik Fonksiyonu Eğitimi &amp; Düzenleyici ${tip("mf_type", "MF Türü")} ${tip("mf_params", "Parametreler")}</span>
              <select id="labMfTypeSelect" class="text-xs px-2 py-1 rounded border" style="background: var(--surface); border-color: var(--border);">
                <option value="triangular" ${mfType === "triangular" ? "selected" : ""}>Üçgen (Triangular)</option>
                <option value="trapezoidal" ${mfType === "trapezoidal" ? "selected" : ""}>Trapez (Trapezoidal)</option>
                <option value="gaussian" ${mfType === "gaussian" ? "selected" : ""}>Gaussian (Çan Eğrisi)</option>
                <option value="singleton" ${mfType === "singleton" ? "selected" : ""}>Singleton (Tekil Nokta)</option>
                <option value="piecewise_linear" ${mfType === "piecewise_linear" ? "selected" : ""}>Parçalı Doğrusal (Piecewise Linear)</option>
              </select>
            </div>
            <div class="text-[11px] opacity-85"><strong>Geçerli sınırlar:</strong> ${escapeHtml(mfMeta.bounds)} · ${escapeHtml(mfMeta.note)}</div>
            ${mfCurve ? buildMembershipSvg(mfCurve.samples, mfMarkerX, 0, 10) : ""}
            <div class="text-[11px]">Test noktası x = <strong>${mfMarkerX}</strong> → <strong>μ(x) = ${Number(mfEvalSample?.mu || 0).toFixed(3)}</strong></div>
            ${mfInputsHtml}
            ${labState.mfError ? `<div data-lab-mf-error="true" class="p-2 rounded-lg border text-[11px]" style="border-color: var(--terracotta); background: var(--terracotta-soft); color: var(--terracotta);"><strong>Geçersiz giriş:</strong> ${escapeHtml(labState.mfError)} <span><strong>Öneri:</strong> ${escapeHtml(labState.mfSuggestion)}</span></div>` : ""}
          </div>`;

    // 4. Separate Mamdani Example Card
    if (labState.activeScenario === "özgürlük" && activeInference) {
      mainHtml += `<div data-lab-mamdani-card="true" class="p-3.5 rounded-xl border space-y-2.5 text-xs" style="border-color: var(--border);">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-semibold">Ayrı Mamdani Kural Örneği (Kendi Girdileri: Özerklik &amp; Baskı) ${tip("mamdani", "Mamdani")} ${tip("alpha", "α")}</span>
              </div>
              <p class="text-[11px] opacity-80">Bu kural yukarıdaki Düşünsel/Ekonomik boyutlarından bağımsız olarak <strong>Özerklik</strong> ve <strong>Baskı</strong> girdileriyle çalışır: <em>Özerklik YÜKSEK VE Baskı DÜŞÜK ⇒ Özgürlük YÜKSEK</em>.</p>
              <div class="grid sm:grid-cols-2 gap-3">
                <div>
                  <label>Özerklik (0–10): <strong>${labState.autonomyVal}</strong></label>
                  <input id="labAutonomyRange" type="range" min="0" max="10" step="0.5" value="${labState.autonomyVal}" class="w-full" />
                </div>
                <div>
                  <label>Baskı (0–10): <strong>${labState.coercionVal}</strong></label>
                  <input id="labCoercionRange" type="range" min="0" max="10" step="0.5" value="${labState.coercionVal}" class="w-full" />
                </div>
              </div>
              <div class="flex flex-wrap gap-3 items-center">
                <span>Kural aktivasyonu (α): <strong>${activeInference.ruleActivationDegrees?.fr_ozgurluk_ornek_1 ?? "—"}</strong></span>
                <span>Durulaştırılmış çıktı ${tip("centroid", "Centroid")}: <strong>${activeInference.outputValue !== null ? activeInference.outputValue : "Etkin kural yok"}</strong></span>
                <span>İz doğrulama: <strong>${activeInference.traceVerified ? "Doğrulandı" : "Bekliyor"}</strong></span>
              </div>
            </div>`;
    }
  }

  // Snapshot comparison block
  if (labState.compareSnapshot) {
    const snap = labState.compareSnapshot;
    const currMin = dimOpComparison.comparisons.find((c) => c.familyId === "min_max")?.result ?? 0;
    const currProd = dimOpComparison.comparisons.find((c) => c.familyId === "product")?.result ?? 0;
    const currLuk = dimOpComparison.comparisons.find((c) => c.familyId === "lukasiewicz")?.result ?? 0;
    const dMin = Number((currMin - (snap.minResult ?? 0)).toFixed(2));
    const dProd = Number((currProd - (snap.prodResult ?? 0)).toFixed(2));
    const dLuk = Number((currLuk - (snap.lukResult ?? 0)).toFixed(2));
    mainHtml += `<div data-lab-snapshot-compare="true" class="p-3 rounded-xl border text-xs space-y-1.5" style="border-color: var(--olive); background: var(--gold-soft);">
            <div class="font-semibold">Kayıtlı Anlık Durum Karşılaştırması (${escapeHtml(snap.scenarioLabel || snap.scenario)})</div>
            <div><strong>Kayıtlı Girdiler:</strong> ${escapeHtml(snap.dimLabelA)}=${Number(snap.dimValA).toFixed(2)}, ${escapeHtml(snap.dimLabelB)}=${Number(snap.dimValB).toFixed(2)} · Operatör=${escapeHtml(snap.operatorFamily)}</div>
            <div><strong>Güncel Girdiler:</strong> ${escapeHtml(dimA.label)}=${currValA.toFixed(2)}, ${escapeHtml(dimB.label)}=${currValB.toFixed(2)} · Operatör=${escapeHtml(labState.operatorFamily)}</div>
            <div><strong>Hesaplanan Çıktılar &amp; Fark (Δ):</strong> Min: <strong>${Number(snap.minResult).toFixed(2)} → ${currMin.toFixed(2)} (${dMin >= 0 ? "+" : ""}${dMin.toFixed(2)})</strong> · Product: <strong>${Number(snap.prodResult).toFixed(2)} → ${currProd.toFixed(2)} (${dProd >= 0 ? "+" : ""}${dProd.toFixed(2)})</strong> · Łukasiewicz: <strong>${Number(snap.lukResult).toFixed(2)} → ${currLuk.toFixed(2)} (${dLuk >= 0 ? "+" : ""}${dLuk.toFixed(2)})</strong></div>
            ${snap.mamdaniOutput !== null && snap.mamdaniOutput !== undefined ? `<div><strong>Mamdani Çıktısı:</strong> Kayıtlı=${snap.mamdaniOutput} → Güncel=${activeInference?.outputValue ?? "—"}</div>` : ""}
          </div>`;
  }

  // §14 True 5-Layer Mamdani Inference & Sensitivity Card
  const mLayers = trueMamdaniModel.layers;
  const mLblA = tpl.concept.conceptId === "adalet" ? "Fırsat Eşitliği" : "Özerklik";
  const mLblB = tpl.concept.conceptId === "adalet" ? "Yapısal Engel" : "Baskı";
  mainHtml += `<div data-lab-mamdani-layers="true" class="p-3 rounded-xl border space-y-1.5 text-xs" style="border-color: var(--olive); background: var(--bg);">
          <div class="font-semibold">Gerçek 5 Katmanlı Mamdani Çıkarımı &amp; Model Duyarlılığı</div>
          <div class="text-[11px]"><strong>A. Ham Gözlem:</strong> ${escapeHtml(mLblA)}=${mLayers.A_rawObservations[mLblA].raw}/10 (norm: ${mLayers.A_rawObservations[mLblA].normalized}) · ${escapeHtml(mLblB)}=${mLayers.A_rawObservations[mLblB].raw}/10 (norm: ${mLayers.A_rawObservations[mLblB].normalized})</div>
          <div class="text-[11px]"><strong>B. Bulanıklaştırılmış Üyelik (μ):</strong> μ_yüksek(${escapeHtml(mLblA)})=${mLayers.B_fuzzifiedMemberships[mLblA].yuksek} · μ_düşük(${escapeHtml(mLblB)})=${mLayers.B_fuzzifiedMemberships[mLblB].dusuk}</div>
          <div class="text-[11px]"><strong>C. Kural Aktivasyonları:</strong> ${mLayers.C_ruleActivations.map((r) => `${escapeHtml(r.ruleId)}=${r.activation}`).join(" · ") || "Etkin kural yok"}</div>
          <div class="text-[11px]"><strong>D. Birleşik Çıktı:</strong> ${escapeHtml(mLayers.D_aggregatedOutput.noteTr)}</div>
          <div class="text-[11px]"><strong>E. Durulaştırma (Centroid):</strong> ${mLayers.E_defuzzifiedResult.value !== null ? mLayers.E_defuzzifiedResult.value : "Çıktı oluşmadı (sıfır değil)"}</div>
          <div class="text-[11px] pt-1 border-t" style="border-color: var(--border);"><strong>Gerçek Model Duyarlılığı (+1.0 adım):</strong> ${trueSensitivity.variations.map((v) => `${escapeHtml(v.parameter)} (sabit: ${escapeHtml(v.heldConstant)}): Δμ=${v.deltaMembershipHigh >= 0 ? "+" : ""}${v.deltaMembershipHigh}, Δα=${v.deltaMaxRuleActivation >= 0 ? "+" : ""}${v.deltaMaxRuleActivation}, ΔCentroid=${v.deltaCentroid !== null ? (v.deltaCentroid >= 0 ? "+" : "") + v.deltaCentroid : "—"}`).join(" | ")}</div>
          <div class="text-[10px] opacity-80"><strong>Karar Etkisi Zinciri:</strong> ${escapeHtml(dimDecisionPreview.impactChain?.summaryTr || "")}</div>
        </div>`;

  // §6.10 & §13 Explicit Confirmation Import Preview + Scope Selector + Atomic Full-Model Transfer + Rollback
  const previewRules = Array.isArray(tpl.exampleRules) ? tpl.exampleRules : [];
  const opWillChange = labState.importScope !== "observations_only" && workspaceOperatorFamily !== labState.operatorFamily;
  mainHtml += `<div data-lab-explicit-import="true" class="p-3 rounded-xl border space-y-2 text-xs" style="border-color: var(--border);">
          <div class="font-semibold">Aktif Diyaloğa Aktarım (Atomik &amp; Yalnızca Açık Onay İle) ${tip("import", "Aktarım")}</div>
          <div class="flex flex-wrap gap-2 text-[11px]">
            <label class="flex items-center gap-1 cursor-pointer">
              <input type="radio" name="labImportScope" value="observations_only" ${labState.importScope === "observations_only" ? "checked" : ""} />
              <span>1. Yalnızca kavram değerlendirmelerini aktar</span>
            </label>
            <label class="flex items-center gap-1 cursor-pointer">
              <input type="radio" name="labImportScope" value="full_model" ${labState.importScope !== "observations_only" ? "checked" : ""} />
              <span>2. Tam model yapılandırmasını aktar (MF, kurallar, operatör, durulaştırma)</span>
            </label>
          </div>
          <div data-lab-import-preview="true" class="p-2.5 rounded-lg border space-y-1 text-[11px]" style="border-color: var(--border); background: var(--bg);">
            <div><strong>Aktarılacak Kavram:</strong> ${escapeHtml(tpl.concept.label)} (<code>${escapeHtml(tpl.concept.conceptId)}</code>)</div>
            <div><strong>Boyutlar &amp; Değerler:</strong> ${dims.length ? dims.map((d) => `${escapeHtml(d.label)}=${Number(labState.dimensionRatings[d.dimensionId] ?? 0.5).toFixed(2)}`).join(" · ") : "Sorites ölçeği (" + labState.soritesGrains + " tane)"}</div>
            <div><strong>Aktarım Kapsamı:</strong> ${labState.importScope === "observations_only" ? "Yalnızca gözlemler" : `Tam Model (${escapeHtml(labState.mfType)}, ${escapeHtml(labState.operatorFamily)}, ${escapeHtml(labState.defuzzificationMethod)})`}</div>
            <div><strong>Aktarılacak Kurallar:</strong> ${previewRules.length ? previewRules.map((r) => escapeHtml(r.labelTr || r.ruleId)).join(", ") : "Kural yok (yalnızca boyut gözlemleri)"}</div>
            ${opWillChange ? `<div class="font-semibold" style="color: var(--accent);">Uyarı: Tam model aktarımı çalışma alanının operatör ailesini '${escapeHtml(workspaceOperatorFamily)}' → '${escapeHtml(labState.operatorFamily)}' olarak güncelleyecektir.</div>` : ""}
          </div>
          <label class="flex items-center gap-2 cursor-pointer">
            <input id="conceptLabConfirmImportCheck" type="checkbox" ${labState.confirmImportChecked ? "checked" : ""} />
            <span>Yukarıdaki önizlemede listelenen kavram modelini aktif diyaloğa aktarmayı onaylıyorum.</span>
          </label>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="conceptLabImportBtn" class="px-3 py-1.5 rounded-lg border font-medium" style="border-color: var(--olive); background: var(--gold-soft);" ${labState.confirmImportChecked ? "" : "disabled"}>Aktif Diyaloğa Aktar</button>
            ${labState.lastImportCanRollback ? `<button type="button" id="conceptLabRollbackImportBtn" class="px-3 py-1.5 rounded-lg border font-medium" style="border-color: var(--border);">Son Aktarımı Geri Al (Rollback)</button>` : ""}
          </div>
        </div>`;

  // §6.9 Technical Glossary
  mainHtml += buildConceptLabGlossaryMarkup({
    glossary,
    glossaryFilter: labState.glossaryFilter,
    escapeHtml
  });

  if (labState.advancedView) {
    const fam = operatorFamilies[labState.operatorFamily];
    const mfDoc = membershipFunctionDocs[labState.mfType] || membershipFunctionDocs.trapezoidal;
    mainHtml += `<div class="p-3.5 rounded-xl border space-y-2 text-xs font-mono" style="border-color: var(--border);">
            <div class="font-sans font-semibold text-xs">Gelişmiş Bulanık Mantık Görünümü</div>
            <div>Operatör Ailesi: ${escapeHtml(fam?.nameTr || labState.operatorFamily)} | AND: ${escapeHtml(fam?.andFormula || "")} | OR: ${escapeHtml(fam?.orFormula || "")} | NOT: ${escapeHtml(fam?.notFormula || "")}</div>
            <div>Üyelik Fonksiyonu: ${escapeHtml(mfDoc?.formula || "")}</div>
            <div class="font-sans text-[11px] opacity-80">${escapeHtml(fuzzyReplayCaveatTr)}</div>
            ${activeInference?.trace ? `<pre class="text-[11px] overflow-x-auto max-h-40 p-2 rounded border" style="border-color: var(--border);">${escapeHtml(JSON.stringify(activeInference.trace, null, 2))}</pre>` : ""}
          </div>`;
  }

  return mainHtml;
}

export function bindConceptLabEvents({
  doc,
  tabsEl,
  bodyEl,
  handlers = {}
} = {}) {
  if (!doc || !bodyEl) return;

  if (tabsEl) {
    tabsEl.querySelectorAll("button[data-lab-scenario]").forEach((btn) => {
      btn.addEventListener("click", () => handlers.onSelectScenario?.(btn.dataset.labScenario));
    });
  }

  const byId = (id) => doc.getElementById(id);

  byId("conceptLabIntroToggleBtn")?.addEventListener("click", () => handlers.onToggleIntro?.());
  byId("labUndoBtn")?.addEventListener("click", () => handlers.onUndo?.());
  byId("labSnapshotBtn")?.addEventListener("click", () => handlers.onSnapshot?.());
  byId("labResetBtn")?.addEventListener("click", () => handlers.onReset?.());
  byId("labClearBtn")?.addEventListener("click", () => handlers.onClear?.());
  byId("labStepPrevBtn")?.addEventListener("click", () => handlers.onStepPrev?.());
  byId("labStepNextBtn")?.addEventListener("click", () => handlers.onStepNext?.());

  bodyEl.querySelectorAll("button[data-lab-tooltip]").forEach((btn) => {
    btn.addEventListener("click", () => handlers.onToggleTooltip?.(btn.dataset.labTooltip));
  });

  byId("soritesRange")?.addEventListener("input", (e) => handlers.onSoritesChange?.(Number(e.target.value)));
  byId("labOpFamilySelect")?.addEventListener("change", (e) => handlers.onOperatorFamilyChange?.(e.target.value));
  byId("labAutonomyRange")?.addEventListener("input", (e) => handlers.onAutonomyChange?.(Number(e.target.value)));
  byId("labCoercionRange")?.addEventListener("input", (e) => handlers.onCoercionChange?.(Number(e.target.value)));
  byId("labMfTypeSelect")?.addEventListener("change", (e) => handlers.onMfTypeChange?.(e.target.value));

  ["A", "B", "C", "D"].forEach((letter) => {
    byId(`labMf${letter}`)?.addEventListener("change", (e) => {
      handlers.onTrapezoidalParamChange?.(letter.toLowerCase(), Number(e.target.value));
    });
  });

  ["A", "B", "C"].forEach((letter) => {
    byId(`labMfTri${letter}`)?.addEventListener("change", (e) => {
      handlers.onTriangularParamChange?.(letter.toLowerCase(), Number(e.target.value));
    });
  });

  byId("labMfGaussMean")?.addEventListener("change", (e) => handlers.onGaussianMeanChange?.(Number(e.target.value)));
  byId("labMfGaussSigma")?.addEventListener("change", (e) => handlers.onGaussianSigmaChange?.(Number(e.target.value)));
  byId("labMfSingX0")?.addEventListener("change", (e) => handlers.onSingletonX0Change?.(Number(e.target.value)));
  byId("labMfPiecewise")?.addEventListener("change", (e) => handlers.onPiecewiseChange?.(e.target.value));

  bodyEl.querySelectorAll("input[data-lab-dim]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      handlers.onDimensionChange?.(e.target.dataset.labDim, Number(e.target.value));
    });
  });

  byId("labGlossarySearch")?.addEventListener("input", (e) => handlers.onGlossaryFilterChange?.(e.target.value));
  byId("conceptLabConfirmImportCheck")?.addEventListener("change", (e) => handlers.onConfirmImportChange?.(Boolean(e.target.checked)));

  bodyEl.querySelectorAll('input[name="labImportScope"]').forEach((radio) => {
    radio.addEventListener("change", (e) => handlers.onImportScopeChange?.(e.target.value));
  });

  byId("conceptLabImportBtn")?.addEventListener("click", () => handlers.onImportModel?.());
  byId("conceptLabRollbackImportBtn")?.addEventListener("click", () => handlers.onRollbackImport?.());
}
