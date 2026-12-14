export const SITE_URL = "https://agentskillsmd.online";
export const SITE_NAME = "AgentSkillsmd.Online";
export const SITE_TITLE = "Agent Skills & SKILL.md Directory";
export const SITE_DESCRIPTION =
  "A compact directory of real Agent Skills: copy SKILL.md files for OpenCode, Claude Code, Codex and Cursor. Browse by category, save favorites and view the full markdown.";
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
