import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

export function stripFrontmatter(markdown: string): string {
  const normalized = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) return normalized;
  const end = normalized.indexOf("\n---", 4);
  if (end === -1) return normalized;
  const after = normalized.indexOf("\n", end + 4);
  return normalized.slice(after === -1 ? normalized.length : after + 1).trimStart();
}

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: sanitizeHtml.defaults.allowedTags.concat([
    "img",
    "details",
    "summary",
    "del",
    "input",
  ]),
  allowedAttributes: {
    ...sanitizeHtml.defaults.allowedAttributes,
    a: ["href", "name", "target", "rel"],
    img: ["src", "alt", "title", "loading"],
    code: ["class"],
    pre: ["class"],
    span: ["class"],
    h2: ["id"],
    h3: ["id"],
    input: ["type", "checked", "disabled"],
    details: ["open"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  transformTags: {
    a: (tagName, attribs) => {
      const href = attribs.href ?? "";
      // Relative links inside a SKILL.md point at the author's project, not at
      // this site. Render them as plain text instead of broken links.
      const isRelative = href !== "" && !/^(https?:|mailto:|#|\/\/)/i.test(href);
      if (isRelative) return { tagName: "span", attribs: {} };
      const external = /^(https?:|\/\/)/i.test(href);
      return {
        tagName,
        attribs: {
          ...attribs,
          ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
        },
      };
    },
    img: (tagName, attribs) => {
      const src = attribs.src ?? "";
      if (src !== "" && !/^(https?:|\/\/|data:image\/)/i.test(src)) {
        return { tagName: "span", attribs: {}, text: attribs.alt ?? "" };
      }
      return {
        tagName,
        attribs: { ...attribs, loading: "lazy" },
      };
    },
  },
};

/** Slug used for heading anchors and the table of contents. */
export function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z#0-9]+;/g, " ")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/** Render a SKILL.md body to sanitized HTML at build time. */
export function renderSkillMarkdown(markdown: string): string {
  const html = marked.parse(stripFrontmatter(markdown), {
    async: false,
    gfm: true,
    breaks: false,
  }) as string;
  // The page already has an h1 (the skill name); demote any markdown h1 so the
  // document never has two and the heading outline stays sequential.
  const demoted = html.replace(/<h1(\s[^>]*)?>/g, "<h2>").replace(/<\/h1>/g, "</h2>");
  const withIds = demoted.replace(
    /<h([23])>(.*?)<\/h\1>/g,
    (_match, level: string, inner: string) =>
      `<h${level} id="${headingId(inner)}">${inner}</h${level}>`,
  );
  return sanitizeHtml(withIds, SANITIZE_OPTIONS);
}

/** Extract h2/h3 headings from markdown for a small table of contents. */
export function extractHeadings(markdown: string): { id: string; text: string; level: number }[] {
  const body = stripFrontmatter(markdown);
  const headings: { id: string; text: string; level: number }[] = [];
  let inCode = false;
  for (const line of body.split("\n")) {
    if (line.trim().startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const match = line.match(/^(##|###)\s+(.+?)\s*#*\s*$/);
    if (!match) continue;
    const text = match[2].replace(/`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim();
    if (!text) continue;
    headings.push({ id: headingId(text), text, level: match[1].length });
  }
  return headings.slice(0, 12);
}
