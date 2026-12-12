import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as browserEngine from "../src/adapters/browser-engine.js";
import {
  clamp,
  prefersReducedMotion,
  getSessionStorageSafe,
  getLocalStorageSafe,
  showToast,
  refreshIcons,
  fallbackCopy,
  buildRadarSvgMarkup,
  renderPhilosopherBustPreloader,
  renderMatchedPhilosopherChips
} from "../src/ui/dom-helpers.js";
import {
  THEME_STORAGE_KEY,
  readSavedDarkTheme,
  syncThemeIcon,
  applyDarkThemeToDom,
  bindStickyHeaderScroll,
  bindMobileNavMenu
} from "../src/ui/theme-nav.js";
import {
  collectUnsavedDraftText,
  bindNavGuardModalButtons
} from "../src/ui/session-safety-ui.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("Phase 1.1: styles/socratest.css is extracted, linked from index.html, and preserves theme/sticky rules", () => {
  const html = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(REPO_ROOT, "styles/socratest.css"), "utf8");
  assert.ok(html.includes('<link rel="stylesheet" href="./styles/socratest.css" />'), "index.html must link styles/socratest.css");
  assert.equal(html.includes("<style>"), false, "inline <style> block should be extracted from index.html");
  assert.ok(css.includes(":root {") && css.includes("html.dark {"), "theme variables preserved");
  assert.ok(css.includes("overflow-x: clip;") && css.includes("header.site-header.is-scrolled"), "sticky header rules preserved");
  assert.ok(css.includes(".socratest-checkbox:checked"), "dark-mode checkbox rule preserved");
});

test("Phase 1.2: src/ui/dom-helpers.js provides deterministic DOM, storage, SVG radar, and UI helpers", () => {
  assert.equal(clamp(150, -100, 100), 100);
  assert.equal(clamp(-150, -100, 100), -100);
  assert.equal(clamp(42, -100, 100), 42);

  assert.equal(prefersReducedMotion({ matchMedia: () => ({ matches: true }) }), true);
  assert.equal(prefersReducedMotion({ matchMedia: () => ({ matches: false }) }), false);
  assert.equal(prefersReducedMotion(null), false);

  const mockStorage = { getItem: () => "ok" };
  assert.equal(getSessionStorageSafe({ sessionStorage: mockStorage }), mockStorage);
  assert.equal(getLocalStorageSafe({ localStorage: mockStorage }), mockStorage);
  assert.equal(getLocalStorageSafe({ get localStorage() { throw new Error("denied"); } }), null);

  let iconsCalled = 0;
  refreshIcons({ lucide: { createIcons: () => { iconsCalled += 1; } } });
  assert.equal(iconsCalled, 1);

  const toastClasses = new Set(["opacity-0", "translate-y-2"]);
  const toastEl = {
    classList: {
      add: (...cls) => cls.forEach(c => toastClasses.add(c)),
      remove: (...cls) => cls.forEach(c => toastClasses.delete(c))
    }
  };
  const toastTxt = { textContent: "" };
  showToast("Test bildirimi", { getElementById: (id) => (id === "toast" ? toastEl : id === "toastText" ? toastTxt : null) });
  assert.equal(toastTxt.textContent, "Test bildirimi");
  assert.equal(toastClasses.has("opacity-100"), true);

  let notified = "";
  const copied = fallbackCopy("test", { doc: null, notify: (m) => { notified = m; } });
  assert.equal(copied, false);
  assert.match(notified, /desteklenmedi/);

  const axes = [
    { key: "epistemology", short: "Bilgi" },
    { key: "ethics", short: "Etik" },
    { key: "agency", short: "İrade" },
    { key: "ontology", short: "Varlık" },
    { key: "society", short: "Toplum" },
    { key: "meaning", short: "Anlam" }
  ];
  const svg = buildRadarSvgMarkup({ epistemology: 50, ethics: -25 }, axes);
  assert.ok(svg.includes("<svg") && svg.includes("Bilgi") && svg.includes("Anlam"));

  const preloader = renderPhilosopherBustPreloader();
  assert.ok(preloader.includes("philosopher-preloader") && preloader.includes("philosopher-marquee-track"));

  const chips = renderMatchedPhilosopherChips({
    matchedPhilosophers: [{ id: "kant", name: "Immanuel Kant" }]
  }, true);
  assert.ok(chips.includes('data-philosopher-id="kant"') && chips.includes("philosopher-chip-reveal"));
});

test("Phase 1.3: src/ui/theme-nav.js synchronizes dark/light theme, sticky header, and mobile menu cleanly", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  };
  assert.equal(readSavedDarkTheme(storage), false);

  const rootClasses = new Set();
  const iconAttrs = new Map();
  const doc = {
    documentElement: {
      classList: {
        toggle: (cls, force) => (force ? rootClasses.add(cls) : rootClasses.delete(cls))
      }
    },
    getElementById: (id) => {
      if (id === "themeIcon") return { setAttribute: (k, v) => iconAttrs.set(k, v) };
      if (id === "siteHeader") return headerEl;
      return null;
    }
  };
  const headerClasses = new Set();
  const headerEl = {
    classList: {
      toggle: (cls, force) => (force ? headerClasses.add(cls) : headerClasses.delete(cls))
    }
  };

  let iconRefreshes = 0;
  applyDarkThemeToDom(true, { doc, storage, persist: true, onRefreshIcons: () => { iconRefreshes += 1; } });
  assert.equal(rootClasses.has("dark"), true);
  assert.equal(store.get(THEME_STORAGE_KEY), "dark");
  assert.equal(readSavedDarkTheme(storage), true);
  assert.equal(iconAttrs.get("data-lucide"), "sun");
  assert.equal(iconRefreshes, 1);

  syncThemeIcon(false, { doc, onRefreshIcons: () => { iconRefreshes += 1; } });
  assert.equal(iconAttrs.get("data-lucide"), "moon");
  assert.equal(iconRefreshes, 2);

  let scrollHandler = null;
  const win = {
    scrollY: 0,
    addEventListener: (ev, fn) => { if (ev === "scroll") scrollHandler = fn; }
  };
  bindStickyHeaderScroll({ win, doc });
  assert.equal(headerClasses.has("is-scrolled"), false);
  win.scrollY = 24;
  scrollHandler();
  assert.equal(headerClasses.has("is-scrolled"), true);

  // Mobile nav menu toggle & action dispatch
  const menuClasses = new Set(["hidden"]);
  let ariaExpanded = "false";
  let toggleClick = null;
  let itemClick = null;
  let dispatchedAction = null;
  const mobileDoc = {
    getElementById: (id) => {
      if (id === "mobileMenuToggleBtn") {
        return {
          setAttribute: (k, v) => { if (k === "aria-expanded") ariaExpanded = v; },
          addEventListener: (ev, fn) => { if (ev === "click") toggleClick = fn; }
        };
      }
      if (id === "mobileNavMenu") {
        return {
          classList: {
            contains: (c) => menuClasses.has(c),
            add: (c) => menuClasses.add(c),
            toggle: (c, force) => (force ? menuClasses.add(c) : menuClasses.delete(c))
          },
          querySelectorAll: () => [{
            getAttribute: () => "archive",
            addEventListener: (ev, fn) => { if (ev === "click") itemClick = fn; }
          }]
        };
      }
      return null;
    }
  };
  bindMobileNavMenu({ doc: mobileDoc, onAction: (act) => { dispatchedAction = act; } });
  toggleClick();
  assert.equal(menuClasses.has("hidden"), false);
  assert.equal(ariaExpanded, "true");
  itemClick();
  assert.equal(menuClasses.has("hidden"), true);
  assert.equal(ariaExpanded, "false");
  assert.equal(dispatchedAction, "archive");
});

test("Phase 1.4: src/ui/session-safety-ui.js and browser-engine.js facade re-exports stay coherent", () => {
  const doc = {
    getElementById: (id) => (id === "customAnswerInput" ? { value: "  Taslak düşünce  " } : null),
    querySelector: () => null
  };
  assert.equal(collectUnsavedDraftText(doc, { manualBoxOpen: false }), "Taslak düşünce");

  const listeners = {};
  const modalDoc = {
    getElementById: (id) => ({ addEventListener: (ev, fn) => { listeners[id] = fn; } })
  };
  const calls = [];
  bindNavGuardModalButtons(modalDoc, {
    getPendingAction: () => (res) => calls.push(res.mode),
    closeModal: (opts) => calls.push(`close:${opts.restoreFocus}`)
  });
  listeners.navGuardSaveLeaveBtn();
  assert.deepEqual(calls, ["close:false", "save_and_leave"]);

  for (const name of [
    "clamp",
    "prefersReducedMotion",
    "getSessionStorageSafe",
    "getLocalStorageSafe",
    "showToast",
    "refreshIcons",
    "fallbackCopy",
    "buildRadarSvgMarkup",
    "renderPhilosopherBustPreloader",
    "renderMatchedPhilosopherChips",
    "readSavedDarkTheme",
    "syncThemeIcon",
    "applyDarkThemeToDom",
    "bindStickyHeaderScroll",
    "bindMobileNavMenu",
    "collectUnsavedDraftText",
    "bindNavGuardModalButtons"
  ]) {
    assert.ok(name in browserEngine, `browser-engine.js must re-export ${name}`);
  }
});
