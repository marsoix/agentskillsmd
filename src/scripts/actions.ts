import { isFavorite, toggleFavorite, updateFavoriteCount } from "./storage";

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copySkill(button: HTMLButtonElement): Promise<void> {
  const slug = button.dataset.copy;
  if (!slug || button.dataset.busy === "true") return;
  const label = button.querySelector<HTMLElement>("[data-copy-label]");
  const original = label?.textContent ?? "Copy SKILL.md";
  button.dataset.busy = "true";
  const status = document.querySelector<HTMLElement>("[data-copy-status]");
  try {
    const response = await fetch(`/skills/${slug}.md`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const markdown = await response.text();
    const ok = await copyText(markdown);
    if (!ok) throw new Error("clipboard unavailable");
    button.dataset.copied = "true";
    if (label) label.textContent = "Copied";
    if (status) status.textContent = `Copied SKILL.md for ${slug} to the clipboard.`;
  } catch {
    if (label) label.textContent = "Copy failed";
    if (status) status.textContent = "Could not copy the file. Open the skill page and copy it manually.";
  } finally {
    window.setTimeout(() => {
      delete button.dataset.copied;
      delete button.dataset.busy;
      if (label) label.textContent = original;
    }, 1800);
  }
}

export function initSkillActions(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-save]").forEach((button) => {
    const slug = button.dataset.save;
    if (slug) button.setAttribute("aria-pressed", String(isFavorite(slug)));
  });

  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const save = target.closest<HTMLButtonElement>("[data-save]");
    if (save?.dataset.save) {
      const saved = toggleFavorite(save.dataset.save);
      save.setAttribute("aria-pressed", String(saved));
      updateFavoriteCount();
      document.dispatchEvent(new CustomEvent("askillsmd:filters"));
      return;
    }

    const copy = target.closest<HTMLButtonElement>("[data-copy]");
    if (copy) void copySkill(copy);
  });

  window.addEventListener("askillsmd:favorites", updateFavoriteCount);
  updateFavoriteCount();
}
