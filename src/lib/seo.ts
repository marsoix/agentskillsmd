export const SITE_URL = "https://agentskillsmd.online";
export const SITE_NAME = "AgentSkillsmd.Online";
export const SITE_TITLE = "Agent Skills & SKILL.md Directory";
export const SITE_DESCRIPTION =
  "A curated directory of Agent Skills (SKILL.md / AGENTS.md) for AI coding assistants: OpenCode, Claude Code, Codex and Cursor. Browse, copy and download.";
export const DEFAULT_OG_IMAGE = "/og.png";

export function absoluteUrl(pathname: string): string {
  return new URL(pathname, SITE_URL).href;
}

/**
 * Strict HTTPS canonical URL. Page routes get a trailing slash; file routes
 * (e.g. /skills/foo.md) keep their extension.
 */
export function canonicalUrl(pathname: string): string {
  let path = pathname.split("?")[0].split("#")[0];
  if (!path.startsWith("/")) path = `/${path}`;
  const isFile = /\.[a-z0-9]+$/i.test(path);
  if (path !== "/" && !isFile && !path.endsWith("/")) path += "/";
  return absoluteUrl(path);
}

/** Tokens that look like leaked API keys never belong in a SERP snippet. */
const SECRET_TOKEN = /\b(?:sk|rk|ghp|gho|ghu|ghs|github_pat|xox[bpras]|AKIA|AIza)[-_]?[A-Za-z0-9_-]{8,}\b/g;

/**
 * Build a safe meta description: collapse whitespace, redact secret-looking
 * tokens, and truncate on a word boundary so the result never exceeds
 * `maxLength` characters (the ellipsis counts as one).
 */
export function metaDescription(text: string, maxLength = 155): string {
  const clean = String(text ?? "")
    .replace(SECRET_TOKEN, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= maxLength) return clean;
  const head = clean.slice(0, maxLength - 1);
  const cut = head.lastIndexOf(" ");
  return `${(cut === -1 ? head : head.slice(0, cut)).trimEnd()}…`;
}
