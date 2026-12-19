import { metaDescription } from "./seo";
import { sandcastleEditorialFor, sandcastlePages, type SandcastleEntry } from "./sandcastle";

/**
 * Qualifier phrases, shortest first. The first one that lands the title in
 * 50-60 characters wins; this keeps titles informative without padding.
 */
const QUALIFIERS: Record<string, string[]> = {
  doc: [
    " · Sandcastle docs",
    " · Sandcastle docs guide",
    " · Sandcastle docs for AI agents",
    " · Sandcastle docs · AgentSkillsmd.Online",
    " · Sandcastle docs guide · AgentSkillsmd.Online",
    " · Sandcastle docs for AI agents · AgentSkillsmd.Online",
  ],
  skill: [
    " · Sandcastle skills",
    " · Sandcastle skill guide",
    " · Sandcastle skills for agents",
    " · Sandcastle skills · AgentSkillsmd.Online",
    " · Sandcastle skills guide · AgentSkillsmd.Online",
    " · Sandcastle skills for agents · AgentSkillsmd.Online",
  ],
  "agent-doc": [
    " · Sandcastle source",
    " · Sandcastle source file",
    " · Sandcastle source for agents",
    " · Sandcastle source · AgentSkillsmd.Online",
    " · Sandcastle source file · AgentSkillsmd.Online",
    " · Sandcastle source for agents · AgentSkillsmd.Online",
  ],
  module: [
    " · Sandcastle modules",
    " · Sandcastle module guide",
    " · Sandcastle modules for agents",
    " · Sandcastle modules · AgentSkillsmd.Online",
    " · Sandcastle modules guide · AgentSkillsmd.Online",
    " · Sandcastle modules for agents · AgentSkillsmd.Online",
  ],
  source: [" · Sandcastle source"],
};

const DESCRIPTION_TAILS: Record<string, string[]> = {
  doc: [
    " Part of the Sandcastle user guide on AgentSkillsmd.Online.",
    " Re-hosted from the Sandcastle source with related docs and modules on AgentSkillsmd.Online.",
  ],
  skill: [
    " A Sandcastle SKILL.md, re-hosted with related docs and modules.",
    " Read the full skill with its feature map and related Sandcastle docs on AgentSkillsmd.Online.",
  ],
  "agent-doc": [
    " Sandcastle agent instructions, re-hosted on AgentSkillsmd.Online.",
    " Read the agent file with the Sandcastle docs, skills and modules it points to on AgentSkillsmd.Online.",
  ],
  module: [
    " A curated Sandcastle module page with related docs and exports.",
    " Read the module summary, when to use it, its exports and related Sandcastle docs on AgentSkillsmd.Online.",
  ],
  source: [" A Layer 3 source file, published noindex and excluded from the sitemap."],
};

function cleanBase(title: string): string {
  return title
    .replace(/^Run Sandcastle (?:with|on)\s+/i, "")
    .replace(/\s*[·|]\s*.*$/, "")
    .replace(/&/g, "and")
    .replace(/[<>"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateBase(base: string, room: number): string {
  if (base.length <= room) return base;
  const cut = base.slice(0, Math.max(1, room - 1));
  const word = cut.lastIndexOf(" ");
  const kept = (word > 8 ? cut.slice(0, word) : cut).trimEnd();
  return `${kept}…`;
}

/**
 * Unique, 50-60 character title for an indexable Sandcastle page. The site
 * name is embedded by the qualifier when it fits, so callers pass fullTitle.
 */
export function sandcastleSeoTitle(entry: SandcastleEntry, used: Set<string> = new Set()): string {
  const qualifiers = QUALIFIERS[entry.kind] ?? QUALIFIERS.doc;
  let base = cleanBase(entry.title);

  const build = (value: string): string | null => {
    for (const qualifier of qualifiers) {
      const title = value + qualifier;
      if (title.length >= 50 && title.length <= 60) return title;
    }
    return null;
  };

  let title = build(base);
  if (!title && base.length > 40) {
    // Too long for every qualifier: trim the base to the shortest one's room.
    title = `${truncateBase(base, 60 - qualifiers[0].length)}${qualifiers[0]}`;
  }
  if (!title) {
    // Too short even for the longest qualifier (rare): repeat the kind label.
    title = `${base} reference${qualifiers[qualifiers.length - 1]}`;
    if (title.length > 60) title = `${truncateBase(base, 60 - qualifiers[0].length)}${qualifiers[0]}`;
  }

  if (used.has(title)) {
    const parent = entry.path.split("/").slice(-2, -1)[0] ?? "page";
    base = `${cleanBase(parent)} ${base}`;
    title = build(base) ?? `${truncateBase(base, 60 - qualifiers[0].length)}${qualifiers[0]}`;
  }
  let counter = 2;
  while (used.has(title)) {
    title = `${truncateBase(entry.title, 60 - qualifiers[0].length - 3)} ${counter}${qualifiers[0]}`;
    counter++;
  }
  used.add(title);
  return title;
}

/** Plain text from markdown, used to extend a short description with real page copy. */
function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^---\n[\s\S]*?\n---/, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#>*_`|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Truncate between 140 and 155 chars, preferring a word boundary. */
function fit(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 155) return clean;
  const slice = clean.slice(0, 155);
  const space = slice.lastIndexOf(" ");
  if (space >= 140) return `${slice.slice(0, space).trimEnd()}…`;
  return `${clean.slice(0, 154).trimEnd()}…`;
}

/** Keep one description per page inside 140-155 chars without entity bloat. */
export function sandcastleSeoDescription(entry: SandcastleEntry): string {
  const editorial = sandcastleEditorialFor(entry);
  const core = (
    entry.description ??
    (entry.kind === "module" && editorial?.whenToUse
      ? `${editorial.summary} ${editorial.whenToUse}`
      : editorial?.summary) ??
    `${entry.title} (${entry.path}) from the Sandcastle source tree.`
  )
    .replace(/\s+/g, " ")
    .replace(/[“”"]/g, "'")
    .replace(/&/g, "and")
    .trim();

  if (core.length >= 140) return fit(core);

  // Extend with the next sentences of the real page before reaching for a tail.
  let text = core;
  if (entry.content) {
    for (const sentence of plainText(entry.content).split(/(?<=[.!?])\s+/)) {
      if (text.length >= 140) break;
      if (sentence.length < 15 || text.includes(sentence)) continue;
      text += ` ${sentence}`;
    }
  }

  const tails = DESCRIPTION_TAILS[entry.kind] ?? DESCRIPTION_TAILS.doc;
  if (text.length < 140) {
    for (const tail of tails) {
      if (text.length + tail.length <= 155) {
        text += tail;
        break;
      }
    }
  }
  if (text.length < 140) text += ` Filed under ${entry.path.split("/").slice(0, -1).join("/") || "the source root"}.`;
  if (text.length < 140) text += " Re-hosted with the rest of the Sandcastle source on AgentSkillsmd.Online.";
  return fit(text);
}

/** Hand-written SEO for the three indexable section indexes. */
export const SANDCASTLE_INDEX_SEO = {
  hub: {
    title: "Sandcastle Agent Skills & Docs Hub · AgentSkillsmd.Online",
    description:
      "Sandcastle agent skills, docs and modules: sandboxed coding agents, git worktrees, branch strategies and provider guides, re-hosted from the MIT source.",
  },
  docs: {
    title: "Sandcastle Docs Index: All Guides · AgentSkillsmd.Online",
    description:
      "Every Sandcastle guide, reference page, contributor doc and research note in one index: quick start, sandboxes, agents, run(), worktrees and provider guides.",
  },
  modules: {
    title: "Sandcastle Key Modules & Guides · AgentSkillsmd.Online",
    description:
      "Curated Sandcastle source modules with original summaries: the run() loop, sandbox providers, worktrees, sessions, the CLI and the Cloudflare bridge.",
  },
} as const;

// Resolve titles and descriptions once so uniqueness holds across all pages.
const indexableEntries = sandcastlePages.filter((entry) => entry.indexable);
const usedTitles = new Set<string>();
const usedDescriptions = new Set<string>();
const titleByPath = new Map<string, string>();
const descriptionByPath = new Map<string, string>();

for (const entry of indexableEntries) {
  titleByPath.set(entry.path, sandcastleSeoTitle(entry, usedTitles));

  let description = sandcastleSeoDescription(entry);
  if (usedDescriptions.has(description)) {
    description = metaDescription(`${entry.title}: ${description}`, 155);
  }
  let counter = 2;
  while (usedDescriptions.has(description)) {
    description = metaDescription(`${description} (${counter++})`, 155);
  }
  usedDescriptions.add(description);
  descriptionByPath.set(entry.path, description);
}

export function sandcastleTitleFor(entry: SandcastleEntry): string {
  return titleByPath.get(entry.path) ?? entry.title;
}

export function sandcastleDescriptionFor(entry: SandcastleEntry): string {
  return descriptionByPath.get(entry.path) ?? entry.description ?? "";
}
