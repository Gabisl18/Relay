// Light or dark. The choice stays on this device. "auto" follows the device's own setting.
export type Theme = "light" | "dark" | "auto";
const KEY = "relay-theme";

/** Runs before the page shows, so a dark page never flashes white. It has to work on its own, as text in the page. */
export const THEME_SCRIPT = `(() => {
  let choice = null;
  try { choice = localStorage.getItem("${KEY}"); } catch {}
  const dark = choice === "dark" || (choice !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})()`;

export function savedTheme(): Theme {
  try {
    const choice = localStorage.getItem(KEY);
    return choice === "light" || choice === "dark" ? choice : "auto";
  } catch {
    return "auto";
  }
}

export function show(theme: Theme) {
  const dark = theme === "dark" || (theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function saveTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* Then it counts until the page closes. */ }
  show(theme);
}
