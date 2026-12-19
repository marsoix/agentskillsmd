import { getSandcastleEntry, type SandcastleEntry } from "./sandcastle";

interface SandcastlePageNote {
  heading: string;
  paragraphs: string[];
  links: string[];
}

/**
 * Hand-written context for Layer 1 pages that are too thin to stand alone.
 * Only pages with real, specific utility get a note; nothing generic.
 */
const PAGE_NOTES: Record<string, SandcastlePageNote> = {
  "AGENTS.md": {
    heading: "What this file is",
    paragraphs: [
      "AGENTS.md here is a one-line pointer: it tells coding agents to follow CLAUDE.md. The contributor instructions themselves live in CLAUDE.md and cover typechecking, the test suite, changesets, releases and the rules for the user docs.",
    ],
    links: ["CLAUDE.md", "docs/agents/releasing.md", ".agents/skills/verify/SKILL.md", "docs/guide/quick-start.md"],
  },
  ".agents/skills/pre-release/SKILL.md": {
    heading: "What this skill checks",
    paragraphs: [
      "Before a release, this skill walks every file in the .changeset directory: each changeset must describe a user-facing change, related changes must be grouped, and the wording must stay user-facing instead of spilling implementation details. It ends by committing the result.",
      "Pair it with the verify skill, which proves a change end to end in a real sandbox, and with the contributor release notes.",
    ],
    links: ["docs/agents/releasing.md", ".agents/skills/verify/SKILL.md", "CHANGELOG.md"],
  },
};

export interface SandcastlePageNoteResolved {
  heading: string;
  paragraphs: string[];
  links: { href: string; label: string }[];
}

export function sandcastleNoteFor(entry: SandcastleEntry): SandcastlePageNoteResolved | null {
  const note = PAGE_NOTES[entry.path];
  if (!note) return null;
  const links = note.links
    .map((path) => {
      const target = getSandcastleEntry(path);
      return target?.url ? { href: target.url, label: target.title } : null;
    })
    .filter((link): link is { href: string; label: string } => Boolean(link));
  return { heading: note.heading, paragraphs: note.paragraphs, links };
}
