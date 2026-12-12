/**
 * SocraTest Frontend Modularization — Phase 1
 * Theme and Navbar (sticky scroll shadow + accessible mobile menu) helpers.
 *
 * Does not own application `state`; callers remain the single source of truth
 * for `state.darkMode` and navigation handlers.
 */

export const THEME_STORAGE_KEY = "socratest_theme";

export function readSavedDarkTheme(storage) {
  try {
    return Boolean(storage && storage.getItem(THEME_STORAGE_KEY) === "dark");
  } catch (_) {
    return false;
  }
}

export function syncThemeIcon(darkMode, { doc = typeof document !== "undefined" ? document : null, onRefreshIcons } = {}) {
  if (!doc) return;
  const iconEl = doc.getElementById("themeIcon");
  if (!iconEl) return;
  iconEl.setAttribute("data-lucide", darkMode ? "sun" : "moon");
  if (typeof onRefreshIcons === "function") onRefreshIcons();
}

export function applyDarkThemeToDom(
  darkMode,
  {
    doc = typeof document !== "undefined" ? document : null,
    storage = null,
    persist = false,
    onRefreshIcons
  } = {}
) {
  const isDark = Boolean(darkMode);
  if (doc && doc.documentElement && doc.documentElement.classList) {
    doc.documentElement.classList.toggle("dark", isDark);
  }
  if (persist && storage) {
    try {
      storage.setItem(THEME_STORAGE_KEY, isDark ? "dark" : "light");
    } catch (_) {}
  }
  syncThemeIcon(isDark, { doc, onRefreshIcons });
  return isDark;
}

export function bindStickyHeaderScroll({
  headerId = "siteHeader",
  threshold = 8,
  win = typeof window !== "undefined" ? window : null,
  doc = typeof document !== "undefined" ? document : null
} = {}) {
  if (!win || typeof win.addEventListener !== "function" || !doc) {
    return { sync: () => {} };
  }
  const siteHeaderEl = doc.getElementById(headerId);
  const sync = () => {
    if (siteHeaderEl && siteHeaderEl.classList) {
      siteHeaderEl.classList.toggle("is-scrolled", (win.scrollY || 0) > threshold);
    }
  };
  win.addEventListener("scroll", sync, { passive: true });
  sync();
  return { sync };
}

export function bindMobileNavMenu({
  toggleBtnId = "mobileMenuToggleBtn",
  menuId = "mobileNavMenu",
  doc = typeof document !== "undefined" ? document : null,
  onAction
} = {}) {
  if (!doc) return { close: () => {} };
  const mobileMenuBtn = doc.getElementById(toggleBtnId);
  const mobileNavMenu = doc.getElementById(menuId);
  const close = () => {
    if (mobileNavMenu && mobileNavMenu.classList) mobileNavMenu.classList.add("hidden");
    if (mobileMenuBtn && typeof mobileMenuBtn.setAttribute === "function") {
      mobileMenuBtn.setAttribute("aria-expanded", "false");
    }
  };
  if (mobileMenuBtn && mobileNavMenu) {
    mobileMenuBtn.addEventListener("click", () => {
      const isOpen = !mobileNavMenu.classList.contains("hidden");
      mobileNavMenu.classList.toggle("hidden", isOpen);
      mobileMenuBtn.setAttribute("aria-expanded", isOpen ? "false" : "true");
    });
    mobileNavMenu.querySelectorAll("[data-mobile-nav]").forEach(btn => {
      btn.addEventListener("click", () => {
        const act = btn.getAttribute("data-mobile-nav");
        close();
        if (typeof onAction === "function") onAction(act);
      });
    });
  }
  return { close };
}
