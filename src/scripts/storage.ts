export const STORAGE_KEYS = {
  favorites: "askillsmd:favorites",
  theme: "askillsmd:theme",
  filters: "askillsmd:filters",
} as const;

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be disabled or full; the UI still works in memory */
  }
}

export function getFavorites(): string[] {
  const value = readJSON<unknown>(STORAGE_KEYS.favorites, []);
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function isFavorite(slug: string): boolean {
  return getFavorites().includes(slug);
}

export function toggleFavorite(slug: string): boolean {
  const favorites = getFavorites();
  const index = favorites.indexOf(slug);
  if (index >= 0) favorites.splice(index, 1);
  else favorites.push(slug);
  writeJSON(STORAGE_KEYS.favorites, favorites);
  window.dispatchEvent(new CustomEvent("askillsmd:favorites"));
  return index < 0;
}

export function updateFavoriteCount(): void {
  const count = getFavorites().length;
  document.querySelectorAll<HTMLElement>("[data-favorites-count]").forEach((element) => {
    element.textContent = String(count);
  });
}

export function initThemeToggle(): void {
  const root = document.documentElement;
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]");
  const sync = () => {
    const dark = root.dataset.theme === "dark";
    buttons.forEach((button) => button.setAttribute("aria-pressed", String(dark)));
  };
  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      try {
        localStorage.setItem(STORAGE_KEYS.theme, next);
      } catch {
        /* ignore */
      }
      sync();
    });
  });
  sync();
}
