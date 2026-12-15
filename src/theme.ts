// Light, dark, or the device's own, which is the default. The choice is the person's,
// kept on this computer, and set on the page before it first paints.

export type Theme = "system" | "light" | "dark";

const KEY = "para.theme";

export function theme(): Theme {
  const saved = localStorage.getItem(KEY);
  return saved === "light" || saved === "dark" ? saved : "system";
}

export function applyTheme(choice: Theme = theme()): void {
  const root = document.documentElement;
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
}

export function setTheme(choice: Theme): void {
  if (choice === "system") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, choice);
  applyTheme(choice);
}
