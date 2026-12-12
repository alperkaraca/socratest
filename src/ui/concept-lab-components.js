/**
 * Concept Laboratory Pure Components & Visualization Helpers
 * (Frontend Modularization Phase 4A — Aşama 3).
 * Pure SVG membership curves, accessible tooltips, piecewise parser,
 * static educational copy, and section markup builders.
 * Owns no global state and never mutates SADE session.
 */

const defaultEscapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

export const createDefaultConceptLabState = () => ({
  activeScenario: "özgürlük",
  advancedView: false,
  introOpen: true,
  walkthroughStep: 0,
  operatorFamily: "min_max",
  defuzzificationMethod: "centroid",
  soritesGrains: 30,
  autonomyVal: 8,
  coercionVal: 2,
  mfType: "trapezoidal",
  mfParams: { a: 5, b: 7.5, c: 10, d: 10 },
  mfConfigs: {
    triangular: { a: 3, b: 6, c: 9 },
    trapezoidal: { a: 5, b: 7.5, c: 10, d: 10 },
    gaussian: { mean: 7, sigma: 1.5 },
    singleton: { x0: 7 },
    piecewise_linear: { pointsText: "0:0, 4:0.2, 7:0.8, 10:1" }
  },
  mfError: "",
  mfSuggestion: "",
  glossaryFilter: "",
  openTooltipId: null,
  compareSnapshot: null,
  confirmImportChecked: false,
  dimensionRatings: {
    "düşünsel_özgürlük": 0.85,
    "ekonomik_özgürlük": 0.30,
    "siyasi_özgürlük": 0.55,
    "toplumsal_özgürlük": 0.60,
    "korku_düzeyi": 0.70,
    "doğru_eylem_kararlılığı": 0.80,
    "eşitlik": 0.85,
    "ihtiyaç_karşılama": 0.35,
    "açıklık": 0.65,
    "zarar_önleme_bağlamı": 0.80
  }
});

export const WALKTHROUGH_STEPS_TR = [
  { title: "1. Kavram Seçimi", body: "Üst sekmelerden özgürlük, adalet, cesaret, doğruluk veya Sorites senaryolarından birini seçin." },
  { title: "2. Boyut & Derece", body: "Kavram boyutlarının sürgülerini 0–1 aralığında değiştirerek dereceli üyeliği ve neden-sonuç değişimini gözlemleyin." },
  { title: "3. Üyelik Fonksiyonu (MF)", body: "Üçgen, trapez, Gaussian, singleton veya parçalı doğrusal eğrilerden birini seçip sınır parametrelerini düzenleyin." },
  { title: "4. Operatör Ailesi Karşılaştırması", body: "Min-Max (Zadeh), Product ve Łukasiewicz ailelerinin aynı boyut girdileri için ürettiği farkları yan yana kıyaslayın." },
  { title: "5. Ayrı Mamdani Kural Örneği", body: "Özerklik ve Baskı girdileriyle çalışan Mamdani kuralının aktivasyon (α) ve Centroid çıktısını ayrı gözlemleyin." },
  { title: "6. Anlık Karşılaştırma", body: "Anlık Karşılaştır ile mevcut değerleri kaydedin, ardından bir sürgüyü oynatıp girdi/çıktı farklarını karşılaştırın." },
  { title: "7. Duyarlılık Analizi", body: "Hangi parametrenin +0.10 değiştiğini ve hangisinin sabit tutulduğunu görerek sınırlayıcı ölçütü test edin." },
  { title: "8. Sokratik Karar Etkisi Önizlemesi", body: "Gerçek deterministik SADE strateji motorunun güncel boyut değerlerine göre hangi Sokratik soruyu ve gerekçeyi ürettiğini görün." },
  { title: "9. İzole Sandbox & Açık Onay", body: "Buradaki hiçbir değişiklik aktif diyaloğa otomatik aktarılmaz; aktarım yalnızca önizleme ve açık onay kutusu ile yapılır." }
];

export const LAB_TOOLTIPS_TR = {
  mu: "Üyelik derecesi (μ ∈ [0,1]): Bir örneğin bulanık kavrama ne ölçüde ait olduğunu gösterir; olasılık değildir. Değiştiğinde birleşik derece ve gerilim güncellenir.",
  dims: "Kavram Boyutları: Her sürgü o boyutun karşılanma düzeyini (0–1) temsil eder. Sürgüyü oynattığınızda Neden-Sonuç, 3 Operatör Karşılaştırması, Duyarlılık ve Sokratik Karar Önizlemesi anında güncellenir.",
  tnorm: "Operatör Ailesi (t-norm): İki ölçütü birleştirme varsayımını belirler (Min-Max en düşüğü alır, Product çarpar, Łukasiewicz toplam eşiği uygular). Seçim değişince birleşik derece ve sınırlayıcı davranış değişir.",
  mf_type: "Üyelik Fonksiyonu Türü: Kavram sınırının şeklini (üçgen, trapez, Gaussian, singleton, parçalı doğrusal) belirler. Tür değiştiğinde eğri geometrisi ve üyelik çıktısı güncellenir.",
  mf_params: "MF Parametreleri: Eğrinin başlangıç, tepe veya yayılım sınırlarıdır. Geçerli bir değişiklik eğriyi ve çıktıyı yeniler; geçersiz sınırda düzeltme önerisi gösterilir.",
  mamdani: "Mamdani Kuralı (Ayrı Örnek): Boyut sürgülerinden bağımsız olarak Özerklik (0–10) ve Baskı (0–10) girdileriyle kural aktivasyonu (α) ve Centroid çıktısı üretir.",
  alpha: "Kural aktivasyon derecesi (α): Mamdani kuralının öncül koşullarının birlikte sağlanma derecesidir. Özerklik veya Baskı değiştikçe güncellenir.",
  centroid: "Centroid (Ağırlık Merkezi): Kırpılmış bulanık çıktı eğrisini tek bir sayısal özet değere dönüştürür.",
  sensitivity: "Duyarlılık Analizi: Bir parametreyi +0.10 artırırken diğerini sabit tutar; hangi ölçütün sonucu ne kadar etkilediğini yerel olarak gösterir.",
  snapshot: "Anlık Karşılaştır: Şu anki girdileri ve hesaplanan çıktıları kaydeder; sonraki değişikliklerle aradaki sayısal farkı (Δ) gösterir.",
  provenance: "Kaynak etiketi (Provenance): Deneysel örnek veri (hypothetical_model) ile kullanıcının açıkça onayladığı inancı (user_confirmed) birbirinden ayırır.",
  import: "Aktif Diyaloğa Aktarım: Yalnızca önizlemeyi görüp onay kutusunu işaretlediğinizde seçili kavramı, boyutları, değerleri ve varsa kuralları aktif oturuma aktarır."
};

export const MF_USAGE_TR = {
  triangular: { bounds: "0 ≤ a ≤ b ≤ c ≤ 10", note: "Tek bir tepe noktası (b) etrafında doğrusal geçişli kavramlar için uygundur." },
  trapezoidal: { bounds: "0 ≤ a ≤ b ≤ c ≤ d ≤ 10", note: "Tepe düzlüğü ([b, c]) olan, belirli aralıkta tam üyelik taşıyan kavramlar için uygundur." },
  gaussian: { bounds: "0 ≤ mean ≤ 10, 0.1 ≤ sigma ≤ 5", note: "Keskin köşesiz, yumuşak çan eğrisi geçişi istenen kavramlar için uygundur." },
  singleton: { bounds: "0 ≤ x0 ≤ 10", note: "Yalnızca tek bir kesin noktada (x0) μ = 1 alan referans sınır testi için kullanılır." },
  piecewise_linear: { bounds: "x artan (0..10), μ ∈ [0,1], en az 2 nokta", note: "Asimetrik veya çok kırılımlı özel kavramsal geçiş profilleri için uygundur." }
};

export function renderAccessibleTooltip(id, label, openTooltipId = null, { escapeHtml = defaultEscapeHtml } = {}) {
  const text = LAB_TOOLTIPS_TR[id] || "";
  const isOpen = openTooltipId === id;
  return `<span class="inline-flex items-center gap-1 relative align-middle">
          <button type="button" data-lab-tooltip="${escapeHtml(id)}" aria-expanded="${isOpen ? "true" : "false"}" aria-label="${escapeHtml(label)} açıklaması" class="px-1.5 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer focus:outline-none focus:ring-2" style="border-color: var(--border); background: var(--gold-soft); color: var(--ink);" title="${escapeHtml(text)}">${escapeHtml(label)} ?</button>
          ${isOpen ? `<span role="note" data-lab-tooltip-note="${escapeHtml(id)}" class="block mt-1 p-2 rounded-lg border text-[11px] font-normal max-w-xs" style="border-color: var(--gold); background: var(--surface); color: var(--ink);">${escapeHtml(text)}</span>` : ""}
        </span>`;
}

export function buildMembershipSvg(samples, markerX = null, domainMin = 0, domainMax = 10) {
  if (!Array.isArray(samples) || samples.length < 2) return "";
  const w = 320;
  const h = 92;
  const pad = 12;
  const pts = samples.map((s) => {
    const xVal = Number.isFinite(Number(s?.x)) ? Number(s.x) : domainMin;
    const muVal = Number.isFinite(Number(s?.mu)) ? Math.max(0, Math.min(1, Number(s.mu))) : 0;
    const px = pad + ((xVal - domainMin) / Math.max(1e-9, domainMax - domainMin)) * (w - 2 * pad);
    const py = h - pad - muVal * (h - 2 * pad);
    return `${px.toFixed(1)},${py.toFixed(1)}`;
  }).join(" ");
  let markerSvg = "";
  if (typeof markerX === "number" && Number.isFinite(markerX)) {
    const mx = pad + Math.max(0, Math.min(1, (markerX - domainMin) / Math.max(1e-9, domainMax - domainMin))) * (w - 2 * pad);
    markerSvg = `<line x1="${mx.toFixed(1)}" y1="${pad}" x2="${mx.toFixed(1)}" y2="${h - pad}" stroke="var(--terracotta)" stroke-width="1.5" stroke-dasharray="3 2" />`;
  }
  return `<svg data-lab-mf-svg="true" viewBox="0 0 ${w} ${h}" class="w-full h-24 rounded-lg border" style="border-color: var(--border); background: color-mix(in srgb, var(--surface) 88%, var(--gold-soft));">
          <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="var(--border)" stroke-width="1"/>
          <polyline fill="none" stroke="var(--olive)" stroke-width="2.2" points="${pts}" />
          ${markerSvg}
        </svg>`;
}

export function parsePiecewisePoints(text) {
  const rawParts = String(text || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (rawParts.length < 2) {
    return { ok: false, error: "En az 2 nokta gerekir.", suggestion: "Örnek format: 0:0, 4:0.2, 7:0.8, 10:1" };
  }
  const pts = [];
  for (const part of rawParts) {
    const pair = part.split(":").map((s) => Number(s.trim()));
    if (pair.length !== 2 || !Number.isFinite(pair[0]) || !Number.isFinite(pair[1])) {
      return { ok: false, error: `Geçersiz nokta biçimi: "${part}".`, suggestion: "Her noktayı x:μ biçiminde yazın (örn. 0:0, 5:0.5, 10:1)." };
    }
    if (pair[0] < 0 || pair[0] > 10 || pair[1] < 0 || pair[1] > 1) {
      return { ok: false, error: `Sınır dışı nokta (${pair[0]}:${pair[1]}).`, suggestion: "x değerleri 0–10 arasında, μ değerleri 0–1 arasında olmalıdır." };
    }
    if (pts.length > 0 && pair[0] < pts[pts.length - 1].x) {
      return { ok: false, error: "x değerleri artan sırada olmalıdır.", suggestion: "Noktaları küçükten büyüğe sıralayın (örn. 0:0, 4:0.2, 7:0.8, 10:1)." };
    }
    pts.push({ x: pair[0], mu: pair[1] });
  }
  return { ok: true, points: pts };
}

export function buildConceptLabTabsMarkup({ templates = {}, activeScenario = "özgürlük", escapeHtml = defaultEscapeHtml } = {}) {
  const scenarios = Object.keys(templates);
  return scenarios.map((key) => {
    const t = templates[key];
    const active = activeScenario === key;
    return `<button type="button" data-lab-scenario="${escapeHtml(key)}" class="px-3 py-1 rounded-full text-xs font-medium border transition ${active ? "font-semibold" : "opacity-75"}" style="border-color: ${active ? "var(--olive)" : "var(--border)"}; background: ${active ? "var(--gold-soft)" : "transparent"};">${escapeHtml(t?.concept?.label || key)}</button>`;
  }).join("");
}

export function buildConceptLabMfInputsMarkup({ mfType = "trapezoidal", mfCfg = {}, escapeHtml = defaultEscapeHtml } = {}) {
  if (mfType === "triangular") {
    return `<div class="grid grid-cols-3 gap-2">
              <label>a: <input id="labMfTriA" type="number" min="0" max="10" step="0.5" value="${mfCfg.a}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
              <label>b: <input id="labMfTriB" type="number" min="0" max="10" step="0.5" value="${mfCfg.b}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
              <label>c: <input id="labMfTriC" type="number" min="0" max="10" step="0.5" value="${mfCfg.c}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
            </div>`;
  }
  if (mfType === "gaussian") {
    return `<div class="grid grid-cols-2 gap-2">
              <label>mean (merkez): <input id="labMfGaussMean" type="number" min="0" max="10" step="0.5" value="${mfCfg.mean}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
              <label>sigma (yayılım): <input id="labMfGaussSigma" type="number" min="0.1" max="5" step="0.1" value="${mfCfg.sigma}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
            </div>`;
  }
  if (mfType === "singleton") {
    return `<div class="grid grid-cols-1 gap-2">
              <label>x0 (tekil nokta): <input id="labMfSingX0" type="number" min="0" max="10" step="0.5" value="${mfCfg.x0}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
            </div>`;
  }
  if (mfType === "piecewise_linear") {
    return `<div>
              <label>Noktalar (x:μ, virgülle ayırın): <input id="labMfPiecewise" type="text" value="${escapeHtml(mfCfg.pointsText || "0:0, 4:0.2, 7:0.8, 10:1")}" class="w-full px-2 py-1 rounded border font-mono text-xs" style="background: var(--surface); border-color: var(--border);" /></label>
            </div>`;
  }
  return `<div class="grid grid-cols-4 gap-2">
              <label>a: <input id="labMfA" type="number" min="0" max="10" step="0.5" value="${mfCfg.a}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
              <label>b: <input id="labMfB" type="number" min="0" max="10" step="0.5" value="${mfCfg.b}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
              <label>c: <input id="labMfC" type="number" min="0" max="10" step="0.5" value="${mfCfg.c}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
              <label>d: <input id="labMfD" type="number" min="0" max="10" step="0.5" value="${mfCfg.d}" class="w-full px-1.5 py-0.5 rounded border" style="background: var(--surface); border-color: var(--border);" /></label>
            </div>`;
}

export function buildConceptLabGlossaryMarkup({
  glossary = [],
  glossaryFilter = "",
  escapeHtml = defaultEscapeHtml
} = {}) {
  const q = (glossaryFilter || "").toLocaleLowerCase("tr-TR").trim();
  const filteredGlossary = (glossary || []).filter((item) =>
    !q || (item.term || "").toLocaleLowerCase("tr-TR").includes(q) || (item.descTr || "").toLocaleLowerCase("tr-TR").includes(q)
  );
  return `<details data-lab-glossary="true" class="p-3 rounded-xl border text-xs" style="border-color: var(--border);">
          <summary class="cursor-pointer font-semibold select-none">Teknik Sözlük (${(glossary || []).length} Terim)</summary>
          <div class="mt-2 space-y-2">
            <input id="labGlossarySearch" type="text" value="${escapeHtml(glossaryFilter)}" placeholder="Terim ara..." class="w-full px-2.5 py-1 rounded border text-xs" style="background: var(--surface); border-color: var(--border);" />
            <div class="grid sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
              ${filteredGlossary.map((g) => `<div class="p-2 rounded border" style="border-color: var(--border);">
                <div class="font-semibold">${escapeHtml(g.term)}</div>
                <div class="text-[11px] opacity-80 mt-0.5">${escapeHtml(g.descTr)}</div>
                ${g.exampleTr ? `<div class="text-[10px] italic opacity-70 mt-0.5">Örnek: ${escapeHtml(g.exampleTr)}</div>` : ""}
              </div>`).join("")}
            </div>
          </div>
        </details>`;
}
