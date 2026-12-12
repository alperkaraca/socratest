/**
 * SocraTest Frontend Modularization — Phase 1
 * General DOM, storage, clipboard, reduced-motion, and small pure UI helpers.
 *
 * Stateless (aside from transient toast timeout handle) and single-source-of-truth:
 * does not own or mirror application `state`.
 */

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function prefersReducedMotion(win = typeof window !== "undefined" ? window : null) {
  return Boolean(
    win &&
    typeof win.matchMedia === "function" &&
    win.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function getSessionStorageSafe(win = typeof window !== "undefined" ? window : null) {
  try {
    return win ? win.sessionStorage : null;
  } catch (_) {
    return null;
  }
}

export function getLocalStorageSafe(win = typeof window !== "undefined" ? window : null) {
  try {
    return win ? win.localStorage : null;
  } catch (_) {
    return null;
  }
}

let toastTimer = null;

export function showToast(msg, doc = typeof document !== "undefined" ? document : null) {
  if (!doc) return;
  const el = doc.getElementById("toast");
  const txt = doc.getElementById("toastText");
  if (!el || !txt) return;
  txt.textContent = msg;
  el.classList.remove("opacity-0", "translate-y-2");
  el.classList.add("opacity-100", "translate-y-0");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add("opacity-0", "translate-y-2");
    el.classList.remove("opacity-100", "translate-y-0");
  }, 2600);
}

export function refreshIcons(win = typeof window !== "undefined" ? window : null) {
  if (win && win.lucide && typeof win.lucide.createIcons === "function") {
    win.lucide.createIcons();
  }
}

export function fallbackCopy(text, { doc = typeof document !== "undefined" ? document : null, notify = showToast } = {}) {
  if (!doc || !doc.body) {
    if (typeof notify === "function") notify("Kopyalama desteklenmedi.");
    return false;
  }
  const ta = doc.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  doc.body.appendChild(ta);
  ta.select();
  let copied = false;
  try {
    doc.execCommand("copy");
    copied = true;
    if (typeof notify === "function") notify("Düşünce portren panoya kopyalandı.");
  } catch (_) {
    if (typeof notify === "function") notify("Kopyalama desteklenmedi.");
  }
  doc.body.removeChild(ta);
  return copied;
}

export function buildRadarSvgMarkup(vectors, axes) {
  const cx = 160;
  const cy = 148;
  const r = 92;
  const n = axes.length;
  const rings = [0.33, 0.66, 1.0];

  function polar(index, radius) {
    const angle = (Math.PI * 2 * index) / n - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius
    };
  }

  const ringPolys = rings.map(scale => {
    const pts = axes.map((_, i) => {
      const p = polar(i, r * scale);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(" ");
    return `<polygon points="${pts}" fill="none" stroke="var(--border-strong)" stroke-width="1" stroke-dasharray="${scale < 1 ? '3,3' : 'none'}" opacity="0.7" />`;
  }).join("");

  const spokes = axes.map((_, i) => {
    const p = polar(i, r);
    return `<line x1="${cx}" y1="${cy}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="var(--border)" stroke-width="1" />`;
  }).join("");

  const dataPoints = axes.map((ax, i) => {
    const norm = (((vectors && vectors[ax.key]) || 0) + 100) / 200;
    const mag = 0.22 + norm * 0.78;
    return polar(i, r * mag);
  });
  const polyStr = dataPoints.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const dots = dataPoints.map(p =>
    `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="var(--terracotta)" stroke="var(--surface)" stroke-width="2" />`
  ).join("");

  const labels = axes.map((ax, i) => {
    const p = polar(i, r + 24);
    let anchor = "middle";
    if (p.x < cx - 18) anchor = "end";
    else if (p.x > cx + 18) anchor = "start";
    return `<text x="${p.x.toFixed(1)}" y="${(p.y + 4).toFixed(1)}" text-anchor="${anchor}" fill="var(--ink-secondary)" font-size="11" font-weight="600" font-family="Inter, sans-serif">${ax.short}</text>`;
  }).join("");

  return `
        <svg viewBox="0 0 320 296" class="w-full max-w-[300px] mx-auto h-auto" role="img" aria-label="6 eksenli felsefi düşünce pusulası">
          ${ringPolys}
          ${spokes}
          <polygon points="${polyStr}" fill="var(--terracotta-soft)" stroke="var(--terracotta)" stroke-width="2.2" stroke-linejoin="round" />
          ${dots}
          ${labels}
        </svg>
      `;
}

export function renderPhilosopherBustPreloader() {
  const bustSvgs = [
    {
      accent: false,
      svg: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.4"/><path d="M8.8 10.6c.4 1.6 1.5 2.6 3.2 2.6s2.8-1 3.2-2.6"/><path d="M7.2 19.5c.6-2.8 2.4-4.3 4.8-4.3s4.2 1.5 4.8 4.3"/><path d="M6 20.5h12"/></svg>`
    },
    {
      accent: true,
      svg: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 6.8a3.2 3.2 0 1 1 5.2 2.4c-.3 1.4-1.3 2.5-2.7 2.5-1.5 0-2.6-1.1-2.5-2.7"/><path d="M8.5 5.2c1.2-.9 2.2-1.2 3.5-1.2s2.3.3 3.5 1.2"/><path d="M7.5 19.5c.5-2.6 2.1-4.1 4.5-4.1s4 1.5 4.5 4.1"/><path d="M6.2 20.5h11.6"/></svg>`
    },
    {
      accent: false,
      svg: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.6c-2.1 0-3.5 1.5-3.5 3.6 0 1.4.7 2.6 1.7 3.4l.3 2.1h3l.3-2.1c1-.8 1.7-2 1.7-3.4 0-2.1-1.4-3.6-3.5-3.6Z"/><path d="M7 19.6c.9-2.2 2.6-3.4 5-3.4s4.1 1.2 5 3.4"/><path d="M5.8 20.5h12.4"/></svg>`
    },
    {
      accent: true,
      svg: `<svg viewBox="0 0 24 24" class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="7.6" r="3.1"/><path d="M9.4 10.7c.7 1.2 1.6 1.9 2.6 1.9s1.9-.7 2.6-1.9"/><path d="M8 15.2l4 1.4 4-1.4"/><path d="M7.2 19.5l.8-4.3h8l.8 4.3"/><path d="M6 20.5h12"/></svg>`
    }
  ];
  const items = [...bustSvgs, ...bustSvgs, ...bustSvgs, ...bustSvgs];
  return `
        <div class="philosopher-preloader" aria-label="Yakın filozoflar belirleniyor" role="status">
          <div class="philosopher-marquee-track">
            ${items.map(item => `
              <span class="philosopher-bust-badge ${item.accent ? 'accent' : ''}">${item.svg}</span>
            `).join("")}
          </div>
        </div>
      `;
}

export function renderMatchedPhilosopherChips(archetype, animateChips) {
  return `
        <div class="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
          ${archetype.matchedPhilosophers.map((p, idx) => `
            <button type="button" data-philosopher-id="${p.id}" class="open-philosopher-btn ${animateChips ? 'philosopher-chip-reveal' : ''} inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all hover:-translate-y-0.5" style="${animateChips ? `animation-delay: ${idx * 110}ms; ` : ''}background: var(--terracotta-soft); border-color: color-mix(in srgb, var(--terracotta) 35%, transparent); color: var(--terracotta);" title="${p.name} hakkında bilgi ve seninle ortak noktasını gör">
              <span>${p.name}</span>
              <i data-lucide="info" class="w-3 h-3 shrink-0 opacity-80"></i>
            </button>
          `).join("")}
        </div>
      `;
}
