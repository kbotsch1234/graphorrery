// ported from ui/src/ds/theme.ts (ProteinGraph viewer); GraphOrrery's own copy from here on.
// The UI THEME store: which theme is active (dark default, persisted), plus the per-theme BASE-colour overrides the
// Preferences "Appearance" group edits. A theme is defined in tokens.css by six --ui-* base colours; every chrome
// token derives from them, so overriding a base retones the whole UI. React-free (subscribe / getSnapshot), consumed
// via useSyncExternalStore by the toggle and the preferences.

export type Theme = "light" | "dark";
export type ThemeBase = "canvas" | "viewer" | "panel" | "control" | "field" | "text" | "hover";
export type ThemeColors = Partial<Record<ThemeBase, string>>;

export const THEME_BASES: { key: ThemeBase; label: string }[] = [
  { key: "canvas", label: "Borders" },
  { key: "viewer", label: "Viewer backdrop" },
  { key: "panel", label: "Panels" },
  { key: "control", label: "Buttons" },
  { key: "field", label: "Fields" },
  { key: "text", label: "Text" },
  { key: "hover", label: "Hover outline" },
];

const STORAGE_KEY = "graphorrery-theme";
const DEFAULT_THEME: Theme = "dark";
const OVERRIDE_STYLE_ID = "pgv-theme-overrides";

const listeners = new Set<() => void>();
let current: Theme = (localStorage.getItem(STORAGE_KEY) as Theme | null) ?? DEFAULT_THEME;

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "dark") root.setAttribute("data-theme", "dark");
  else root.removeAttribute("data-theme");
}

export function getTheme(): Theme { return current; }

export function setTheme(theme: Theme) {
  current = theme;
  applyTheme(theme);
  localStorage.setItem(STORAGE_KEY, theme);
  listeners.forEach((l) => l());
}

export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// Apply the stored (or default dark) theme once at startup, before the first render (main.tsx).
export function initTheme() { applyTheme(current); }

// Viewers (whose 3D scene background samples the --viewer-bg token) subscribe here so they re-read it when a theme
// COLOUR override changes — the data-theme attribute observers catch a theme TOGGLE, but not an in-theme swatch edit.
const colorListeners = new Set<() => void>();
export function subscribeThemeColors(listener: () => void) {
  colorListeners.add(listener);
  return () => { colorListeners.delete(listener); };
}

// Write the per-theme base overrides as one stylesheet. Selectors are html-qualified so they outrank the tokens.css
// defaults on the root and do NOT reach the default-reading probe elements below.
export function applyThemeColors(colors: Record<Theme, ThemeColors>) {
  let el = document.getElementById(OVERRIDE_STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = OVERRIDE_STYLE_ID;
    document.head.appendChild(el);
  }
  const block = (sel: string, c: ThemeColors) => {
    const decls = Object.entries(c).filter(([, v]) => v).map(([k, v]) => `--ui-${k}: ${v};`).join(" ");
    return decls ? `${sel} { ${decls} }` : "";
  };
  el.textContent = [block('html[data-theme="dark"]', colors.dark), block('html:not([data-theme="dark"])', colors.light)]
    .filter(Boolean).join("\n");
  colorListeners.forEach((l) => l());
}

// The tokens.css DEFAULT value of a theme's base colour, read from a detached-style probe element carrying that
// theme's attribute (the overrides above do not match it), so the pickers can show the default when not overridden.
export function themeDefault(theme: Theme, key: ThemeBase): string {
  const probe = document.createElement("div");
  probe.setAttribute("data-theme", theme);
  probe.style.display = "none";
  document.body.appendChild(probe);
  const v = getComputedStyle(probe).getPropertyValue(`--ui-${key}`).trim();
  probe.remove();
  return v;
}
