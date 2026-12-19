import { getSandcastleEntry } from "./sandcastle";

interface SandcastleLinkRef {
  /** Source path inside sandcastle-main. */
  path: string;
  label?: string;
}

export interface SandcastleRelatedBlock {
  note: string;
  links: SandcastleLinkRef[];
}

/**
 * Skills that overlap with Sandcastle's problem space. The top-10 Search
 * Console pages are intentionally absent: their layout must not change.
 */
export const SANDCASTLE_RELATED: Record<string, SandcastleRelatedBlock> = {
  "using-git-worktrees": {
    note: "Sandcastle creates, locks and cleans git worktrees under .sandcastle/worktrees for every non-head run.",
    links: [
      { path: "docs/guide/where-commits-land.md", label: "Where commits land" },
      { path: "src/WorktreeManager.ts", label: "WorktreeManager module" },
    ],
  },
  "subagent-driven-development": {
    note: "Sandcastle runs coding agents in isolated sandboxes and orchestrates their iterations, sessions and commits.",
    links: [
      { path: "docs/guide/why-sandcastle.md", label: "Why Sandcastle" },
      { path: "src/Orchestrator.ts", label: "Orchestrator module" },
    ],
  },
  "dispatching-parallel-agents": {
    note: "Sandcastle's reusable sandbox API keeps several agent runs on one sandbox instead of starting a new one per prompt.",
    links: [
      { path: "docs/guide/create-sandbox.md", label: "createSandbox()" },
      { path: "src/createSandbox.ts", label: "createSandbox module" },
    ],
  },
  "verification-before-completion": {
    note: "The Sandcastle verify skill runs a real agent in a real sandbox and treats a run as the only verdict.",
    links: [
      { path: ".agents/skills/verify/SKILL.md", label: "Verify skill" },
      { path: "docs/guide/run-logs.md", label: "Watching a run" },
    ],
  },
  "writing-skills": {
    note: "Sandcastle ships its own SKILL.md files for pre-release checks and end-to-end verification.",
    links: [
      { path: ".agents/skills/verify/SKILL.md", label: "Verify skill" },
      { path: "docs/guide/agent-providers.md", label: "Agent providers" },
    ],
  },
  "setup-matt-pocock-skills": {
    note: "Sandcastle comes from the same Matt Pocock skill ecosystem and uses a .agents/skills folder for its own skills.",
    links: [
      { path: "docs/guide/quick-start.md", label: "Quick start" },
      { path: "docs/guide/config-directory.md", label: "Config directory" },
    ],
  },
  "triage": {
    note: "Sandcastle's contributor docs describe its issue tracker and triage labels for the repository.",
    links: [
      { path: "docs/agents/triage.md", label: "Triage labels" },
      { path: "docs/agents/issue-tracker.md", label: "Issue tracker" },
    ],
  },
  "security-review": {
    note: "The Cloudflare bridge authenticates every route but /health with a constant-time bearer-token check.",
    links: [
      { path: "cloudflare-bridge/src/auth.ts", label: "Bridge auth module" },
      { path: "docs/guide/guide-cloudflare.md", label: "Run on Cloudflare" },
    ],
  },
};

export interface SandcastleRelatedResolved {
  note: string;
  links: { href: string; label: string }[];
}

export function sandcastleRelatedFor(slug: string): SandcastleRelatedResolved | null {
  const block = SANDCASTLE_RELATED[slug];
  if (!block) return null;
  const links = block.links
    .map((ref) => {
      const entry = getSandcastleEntry(ref.path);
      return entry?.url ? { href: entry.url, label: ref.label ?? entry.title } : null;
    })
    .filter((link): link is { href: string; label: string } => Boolean(link));
  if (!links.length) return null;
  return { note: block.note, links };
}
