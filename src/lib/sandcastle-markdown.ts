import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { headingId, stripFrontmatter } from "./markdown";
import { getSandcastleEntry } from "./sandcastle";

/** Domains the Sandcastle section must never link out to. */
const BANNED_HOSTS = [
  /(^|\.)github\.com$/i,
  /(^|\.)githubusercontent\.com$/i,
  /(^|\.)pages\.dev$/i,
  /(^|\.)archive\.org$/i,
];

function normalizePath(value: string): string {
  const parts: string[] = [];
  for (const part of value.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

/**
 * Resolve a link found in a Sandcastle file:
 * - relative links to ingested files become their /sandcastle/ route;
 * - banned hosts and unmapped external docs become plain text (null);
 * - other external links stay as they are.
 */
export function resolveSandcastleLink(href: string, fromPath: string): string | null {
  const raw = href.trim();
  if (!raw) return null;
  if (raw.startsWith("#")) return raw;

  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return raw;
    if (BANNED_HOSTS.some((pattern) => pattern.test(url.hostname))) return null;
    // aihero.dev/sandcastle/<slug> is the upstream docs site: map it locally.
    if (/(^|\.)aihero\.dev$/i.test(url.hostname) && url.pathname.startsWith("/sandcastle")) {
      const slug = url.pathname.replace(/^\/sandcastle\/?/, "").split("/")[0];
      if (!slug) return "/sandcastle/docs/";
      const target = getSandcastleEntry(`docs/guide/${slug}.md`);
      return target?.url ? `${target.url}${url.hash}` : null;
    }
    return raw;
  }

  if (raw.startsWith("/")) {
    return raw.startsWith("/sandcastle/") ? raw : null;
  }

  const hashIndex = raw.indexOf("#");
  const target = hashIndex === -1 ? raw : raw.slice(0, hashIndex);
  const hash = hashIndex === -1 ? "" : raw.slice(hashIndex);
  if (!target) return hash || null;

  const baseDir = fromPath.includes("/") ? fromPath.slice(0, fromPath.lastIndexOf("/")) : "";
  const resolved = normalizePath(`${baseDir}/${target}`);
  const entry = getSandcastleEntry(resolved);
  if (entry?.url) return `${entry.url}${hash}`;
  return null;
}

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: sanitizeHtml.defaults.allowedTags.concat([
    "details",
    "summary",
    "del",
    "input",
  ]),
  allowedAttributes: {
    ...sanitizeHtml.defaults.allowedAttributes,
    a: ["href", "name", "target", "rel"],
    code: ["class"],
    pre: ["class"],
    span: ["class"],
    h2: ["id"],
    h3: ["id"],
    h4: ["id"],
    h5: ["id"],
    h6: ["id"],
    input: ["type", "checked", "disabled"],
    details: ["open"],
  },
  allowedSchemes: ["http", "https", "mailto"],
};

/**
 * Brand cleanup for prose only. Code blocks and inline code keep exact
 * identifiers such as GITHUB_TOKEN or `gh` commands.
 */
const PROSE_REPLACEMENTS: [RegExp, string][] = [
  [/\bGitHub Copilot CLI\b/g, "Copilot CLI"],
  [/\bGitHub Copilot\b/g, "Copilot"],
  [/\bGitHub Enterprise Server\b/g, "Enterprise Server"],
  [/\bGitHub Issues\b/g, "Issues"],
  [/\bGitHub issues\b/g, "issues"],
  [/\bGitHub issue\b/g, "issue"],
  [/\bGitHub Actions\b/g, "CI"],
  [/\bGitHub comment\b/g, "issue comment"],
  [/\bGitHub label\b/g, "issue label"],
  [/\bGitHub repo\b/g, "repository"],
  [/\bgithub\.com\b/gi, "the default host"],
  [/\bpages\.dev\b/gi, "the deployment host"],
  [/\barchive\.org\b/gi, "the web archive"],
];

function cleanProse(text: string, tagName: string): string {
  if (tagName === "code" || tagName === "pre") return text;
  let next = text;
  for (const [pattern, replacement] of PROSE_REPLACEMENTS) next = next.replace(pattern, replacement);
  return next;
}

/**
 * Render a Sandcastle markdown file for /sandcastle/: links are rewritten to
 * local routes, outbound repo links are dropped, and the h1 is demoted because
 * the page already has one.
 */
export function renderSandcastleMarkdown(markdown: string, fromPath: string): string {
  const html = marked.parse(stripFrontmatter(markdown), {
    async: false,
    gfm: true,
    breaks: false,
  }) as string;

  const demoted = html.replace(/<h1(\s[^>]*)?>/g, "<h2>").replace(/<\/h1>/g, "</h2>");

  // Never skip a heading level: the page h1 is level 1, each heading may drop
  // at most one level below the previous one.
  let previous = 1;
  const normalized = demoted.replace(
    /<h([1-6])([^>]*)>([\s\S]*?)<\/h\1>/g,
    (_match, rawLevel: string, attrs: string, inner: string) => {
      const level = Math.min(Number(rawLevel), previous + 1);
      previous = level;
      return `<h${level}${attrs}>${inner}</h${level}>`;
    },
  );

  const withIds = normalized.replace(
    /<h([2-6])>(.*?)<\/h\1>/g,
    (_match, level: string, inner: string) =>
      `<h${level} id="${headingId(inner)}">${inner}</h${level}>`,
  );

  return sanitizeHtml(withIds, {
    ...SANITIZE_OPTIONS,
    textFilter: cleanProse,
    transformTags: {
      a: (_tagName, attribs) => {
        const next = resolveSandcastleLink(attribs.href ?? "", fromPath);
        if (!next) return { tagName: "span", attribs: {} };
        const external = /^https?:/i.test(next);
        return {
          tagName: "a",
          attribs: {
            href: next,
            ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
          },
        };
      },
      img: () => ({ tagName: "span", attribs: {} }),
    },
  });
}
