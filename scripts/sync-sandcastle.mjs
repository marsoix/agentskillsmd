/**
 * Ingest the local Sandcastle source tree into src/data/sandcastle.json.
 *
 * Layer 1: indexable docs, skills and root agent files.
 * Layer 2: key source modules, indexable only with editorial context.
 * Layer 3: everything else (tests, lockfiles, changesets, dotfolders/configs,
 *          binaries). Listed for the source archive, never in the sitemap.
 *
 * Usage:
 *   node scripts/sync-sandcastle.mjs [sourceDir]
 *   SANDCASTLE_SOURCE=/path/to/sandcastle node scripts/sync-sandcastle.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "..");
const SOURCE = path.resolve(
  process.argv[2] ?? process.env.SANDCASTLE_SOURCE ?? "C:/Users/Alx/Desktop/sandcastle-main",
);
const OUT_FILE = path.join(PROJECT, "src/data/sandcastle.json");
const EDITORIAL_FILE = path.join(PROJECT, "src/data/sandcastle-editorial.json");

const SKIP_DIRS = new Set([".git", "node_modules"]);
const MAX_CONTENT = 160_000;
const MAX_SOURCE_CONTENT = 24_000;

/** Layer 2 candidates: the modules a reader should land on first. */
const KEY_MODULES = [
  "src/index.ts",
  "src/run.ts",
  "src/createSandbox.ts",
  "src/createWorktree.ts",
  "src/Orchestrator.ts",
  "src/SandboxProvider.ts",
  "src/AgentProvider.ts",
  "src/BranchStrategy.ts",
  "src/WorktreeManager.ts",
  "src/SessionStore.ts",
  "src/InitService.ts",
  "src/sandboxService.ts",
  "src/templates.ts",
  "src/cli.ts",
  "src/sandboxes/docker.ts",
  "src/sandboxes/bwrap.ts",
  "src/sandboxes/seatbelt.ts",
  "src/sandboxes/cloudflare.ts",
  "cloudflare-bridge/src/index.ts",
  "cloudflare-bridge/src/auth.ts",
  "cloudflare-bridge/src/exec.ts",
  "cloudflare-bridge/src/sandbox.ts",
  "scripts/docs-urls.ts",
  "scripts/entry-points.ts",
];

/** Layer 3 files that are safe, useful and small enough to publish noindex. */
const PAGEABLE_LAYER3 = [
  ".changeset/config.json",
  ".changeset/README.md",
  ".changeset/failed-run-session.md",
  ".changeset/reuse-fetch-timeout.md",
  ".changeset/worktree-in-use-lock.md",
  ".changeset/worktree-records-in-container-sandbox.md",
  "tsconfig.json",
  "tsup.config.ts",
  "vitest.config.ts",
  "vitest.local.config.ts",
  "biome.json",
  ".oxlintrc.json",
  "lint-staged.config.mjs",
  ".dependency-cruiser.mjs",
  ".gitignore",
  ".gitattributes",
  ".mailmap",
  "cloudflare-bridge/package.json",
  "cloudflare-bridge/tsconfig.json",
  "cloudflare-bridge/wrangler.jsonc",
  "cloudflare-bridge/Dockerfile",
];

const LAYER1_ROOT = new Set(["AGENTS.md", "CLAUDE.md", "CHANGELOG.md", "GLOSSARY.md"]);
const TEXT_EXT = new Set([
  ".md", ".mdx", ".txt", ".json", ".jsonc", ".ts", ".tsx", ".mts", ".cts",
  ".js", ".mjs", ".cjs", ".yml", ".yaml", ".toml", ".sh", ".ps1", ".css",
  ".html", ".xml", ".svg", ".dockerfile", ".gitignore", ".gitattributes",
  ".mailmap", ".env", "",
]);
const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".zip", ".gz",
  ".tgz", ".tar", ".woff", ".woff2", ".ttf", ".otf", ".mp4", ".webm", ".mp3",
  ".wasm", ".node", ".db", ".sqlite",
]);

const toPosix = (value) => value.split(path.sep).join("/");

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      files.push(...walk(path.join(dir, entry.name)));
    } else if (entry.isFile()) {
      files.push(toPosix(path.relative(SOURCE, path.join(dir, entry.name))));
    }
  }
  return files;
}

function extension(rel) {
  const base = path.posix.basename(rel);
  if (base.startsWith(".") && !base.includes(".", 1)) return base; // .gitignore
  return path.posix.extname(rel).toLowerCase();
}

function isBinary(rel, buffer) {
  const ext = extension(rel);
  if (BINARY_EXT.has(ext)) return true;
  if (!TEXT_EXT.has(ext)) return false;
  const sample = buffer.subarray(0, 8000);
  return sample.includes(0);
}

/** Strip outbound domains the Sandcastle section must never surface. */
function scrubDomains(text) {
  return text
    .replace(/https?:\/\/(?:www\.)?github\.com\//gi, "")
    .replace(/https?:\/\/(?:www\.)?archive\.org\//gi, "")
    .replace(/https?:\/\/(?:[a-z0-9-]+\.)*pages\.dev\//gi, "")
    .replace(/\bgithub\.com\//gi, "")
    .replace(/\barchive\.org\//gi, "");
}

/**
 * Brand trim for titles and descriptions. Exact product names survive in a
 * shorter, still-accurate form; standalone platform references stay.
 */
function cleanBrand(text) {
  return text
    .replace(/\bGitHub Copilot CLI\b/g, "Copilot CLI")
    .replace(/\bGitHub Copilot\b/g, "Copilot")
    .replace(/\bGitHub Issues\b/g, "Issues")
    .replace(/\bGitHub issues\b/g, "issues")
    .replace(/\bGitHub issue\b/g, "issue")
    .replace(/\bGitHub Actions\b/g, "CI")
    .replace(/\bGitHub label\b/g, "issue label")
    .replace(/\bGitHub comment\b/g, "issue comment")
    .replace(/\bGitHub repo\b/g, "repository");
}

function firstHeading(markdown) {
  for (const line of markdown.split("\n")) {
    const match = line.match(/^#\s+(.+?)\s*#*\s*$/);
    if (match) return cleanInline(match[1]);
  }
  return null;
}

function cleanInline(text) {
  return text
    .replace(/`/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_]{1,2}([^*_]+)[*_]{1,2}/g, "$1")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function firstParagraph(markdown) {
  const body = markdown.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const blocks = body.split(/\n\s*\n/);
  for (const block of blocks) {
    const text = block.trim();
    if (!text || text.startsWith("#") || text.startsWith("|") || text.startsWith("```")) continue;
    if (/^([>-]|\*|\d+\.)\s/.test(text)) continue;
    const cleaned = cleanInline(text.replace(/\n/g, " "));
    if (cleaned.length >= 40) return cleaned;
  }
  return null;
}

/** The leading TSDoc block, or the first few lines, never a full code dump. */
function moduleExcerpt(source) {
  const lines = source.split("\n");
  if (lines[0]?.trim().startsWith("/**")) {
    const block = [];
    for (const line of lines) {
      block.push(line);
      if (block.length > 1 && line.trim().endsWith("*/")) break;
      if (block.length >= 60) break;
    }
    // @see lines point at the upstream docs site; the local pages replace it.
    return block.filter((line) => !line.includes("@see")).join("\n");
  }
  return lines.slice(0, 16).join("\n");
}

function exportsOf(source) {
  const names = new Set();
  const re = /^export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z0-9_$]+)/gm;
  for (const match of source.matchAll(re)) names.add(match[1]);
  return [...names].slice(0, 24);
}

function titleFromPath(rel) {
  const base = path.posix.basename(rel).replace(/\.[^.]+$/, "");
  return base
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/** package.json → package, .gitignore → .gitignore, src/run.ts → src/run */
function sourceStem(rel) {
  const dir = path.posix.dirname(rel);
  const base = path.posix.basename(rel);
  const stem =
    base.startsWith(".") && !base.slice(1).includes(".")
      ? base
      : base.replace(/\.[^.]+$/, "");
  return dir === "." ? stem : `${dir}/${stem}`;
}

/** Frontmatter `name:` for SKILL.md files, kept readable: pre-release → Pre-release. */
function frontmatterName(markdown) {
  const match = markdown.match(/^---\r?\n[\s\S]*?\nname:\s*["']?([^"'\r\n]+)["']?/);
  if (!match) return null;
  return match[1]
    .trim()
    .replace(/(^|[\s-])(\w)/g, (_all, sep, char) => `${sep}${char.toUpperCase()}`);
}

let editorial = {};
if (fs.existsSync(EDITORIAL_FILE)) {
  editorial = JSON.parse(fs.readFileSync(EDITORIAL_FILE, "utf8"));
}

if (!fs.existsSync(SOURCE)) {
  console.error(`Sandcastle source not found: ${SOURCE}`);
  process.exit(1);
}

const files = walk(SOURCE).sort();
const entries = [];
const usedUrls = new Set();

function uniqueUrl(base) {
  let url = base;
  let index = 2;
  while (usedUrls.has(url)) url = `${base.replace(/\/$/, "")}-${index++}/`;
  usedUrls.add(url);
  return url;
}

const stats = { layer1: 0, layer2: 0, layer2Noindex: 0, layer3Pages: 0, layer3Listed: 0, binary: 0, skipped: 0 };

for (const rel of files) {
  const abs = path.join(SOURCE, rel);
  const buffer = fs.readFileSync(abs);
  const ext = extension(rel);
  const binary = isBinary(rel, buffer);
  if (binary) stats.binary++;

  // Never ingest environment files or private key material.
  if (/(^|\/)\.env(\.|$)/.test(rel) && !rel.endsWith(".env.example")) {
    stats.skipped++;
    continue;
  }

  let layer = 3;
  let kind = "source";
  if (LAYER1_ROOT.has(rel)) {
    layer = 1;
    kind = "agent-doc";
  } else if (rel.startsWith(".agents/skills/") && ext === ".md") {
    layer = 1;
    kind = "skill";
  } else if (rel.startsWith("docs/") && ext === ".md") {
    layer = 1;
    kind = "doc";
  } else if (KEY_MODULES.includes(rel)) {
    layer = 2;
    kind = "module";
  }

  const isPageableLayer3 = layer === 3 && PAGEABLE_LAYER3.includes(rel);
  const ed = editorial[rel];
  const relatedCount =
    (ed?.relatedDocs?.length ?? 0) + (ed?.relatedSkills?.length ?? 0) + (ed?.relatedModules?.length ?? 0);
  // Thin-content guard: a Layer 2 page is indexable only with a summary AND internal links.
  const hasEditorial = layer === 2 && Boolean(ed?.summary) && relatedCount > 0;
  const indexable = layer === 1 || hasEditorial;
  const page = layer !== 3 || isPageableLayer3;
  if (layer === 1) stats.layer1++;
  if (layer === 2) {
    stats.layer2++;
    if (!indexable) stats.layer2Noindex++;
  }
  if (layer === 3) {
    stats.layer3Listed++;
    if (page) stats.layer3Pages++;
  }

  let url = null;
  if (page) {
    if (kind === "doc") {
      const stem = rel.replace(/^docs\//, "").replace(/\.md$/, "");
      const clean = stem.replace(/(^|\/)(README|index)$/i, "$1").replace(/\/$/, "");
      url = uniqueUrl(`/sandcastle/docs/${clean ? `${clean}/` : ""}`);
    } else if (kind === "skill") {
      const stem = rel
        .replace(/^\.agents\/skills\//, "")
        .replace(/\.md$/, "")
        .replace(/\/(SKILL|README)$/i, "");
      url = uniqueUrl(`/sandcastle/skills/${stem}/`);
    } else if (kind === "agent-doc") {
      const names = { "AGENTS.md": "agents-md", "CLAUDE.md": "claude-md", "CHANGELOG.md": "changelog", "GLOSSARY.md": "glossary" };
      url = uniqueUrl(`/sandcastle/${names[rel] ?? rel.replace(/\.md$/, "").toLowerCase()}/`);
    } else if (kind === "module") {
      url = uniqueUrl(`/sandcastle/modules/${rel.replace(/\.[^.]+$/, "")}/`);
    } else {
      url = uniqueUrl(`/sandcastle/source/${sourceStem(rel)}/`);
    }
  }

  let content;
  let excerpt;
  let exports;
  let binaryNote;
  if (binary) {
    binaryNote = "Binary asset. Not rendered.";
  } else if (kind === "module") {
    const source = buffer.toString("utf8");
    excerpt = scrubDomains(moduleExcerpt(source));
    exports = exportsOf(source);
  } else if (layer === 1) {
    content = scrubDomains(buffer.toString("utf8")).slice(0, MAX_CONTENT);
  } else if (isPageableLayer3) {
    content = scrubDomains(buffer.toString("utf8")).slice(0, MAX_SOURCE_CONTENT);
  } else if (rel.endsWith("package-lock.json")) {
    binaryNote = "Lockfile. Listed for provenance only.";
  }

  const text = content ?? excerpt ?? "";
  const heading = kind === "doc" || kind === "skill" || kind === "agent-doc" ? firstHeading(text) : null;
  const skillDir =
    kind === "skill" && /(SKILL|README)\.md$/i.test(rel) ? titleFromPath(path.posix.dirname(rel)) : null;
  const skillName = kind === "skill" && /\/SKILL\.md$/i.test(rel) ? frontmatterName(text) : null;
  const title = cleanBrand(skillName ?? heading ?? skillDir ?? titleFromPath(rel));
  const paragraph = kind === "doc" || kind === "skill" || kind === "agent-doc" ? firstParagraph(text) : null;
  const description = paragraph ? cleanBrand(paragraph) : null;

  entries.push({
    path: rel,
    layer,
    kind,
    url,
    title,
    description,
    content,
    excerpt,
    exports,
    binary: binary || undefined,
    binaryNote,
    bytes: buffer.length,
    lines: binary ? undefined : buffer.toString("utf8").split("\n").length,
    indexable,
    page,
  });
}

const manifest = {
  source: "sandcastle-main",
  generatedAt: new Date().toISOString(),
  license: "MIT",
  attribution: "Sandcastle is MIT licensed. © Matt Pocock and contributors.",
  docsToc: fs.existsSync(path.join(SOURCE, "docs/guide/toc.json"))
    ? JSON.parse(fs.readFileSync(path.join(SOURCE, "docs/guide/toc.json"), "utf8"))
    : null,
  stats,
  entries,
};
fs.writeFileSync(OUT_FILE, JSON.stringify(manifest), "utf8");

// Compact route allowlist for astro.config.mjs (sitemap filtering).
const routes = {
  indexable: [
    "/sandcastle/",
    "/sandcastle/docs/",
    "/sandcastle/modules/",
    ...entries.filter((entry) => entry.url && entry.indexable).map((entry) => entry.url),
  ],
  noindex: [
    "/sandcastle/source/",
    ...entries.filter((entry) => entry.url && !entry.indexable).map((entry) => entry.url),
  ],
};
fs.writeFileSync(path.join(PROJECT, "src/data/sandcastle-routes.json"), `${JSON.stringify(routes, null, 2)}\n`, "utf8");

const size = fs.statSync(OUT_FILE).size;
console.log(`Sandcastle source: ${SOURCE}`);
console.log(`Files walked: ${files.length}`);
console.log(`Layer 1 pages: ${stats.layer1}`);
console.log(`Layer 2 pages: ${stats.layer2} (${stats.layer2Noindex} noindex by thin-content guard)`);
console.log(`Layer 3: ${stats.layer3Listed} listed, ${stats.layer3Pages} published noindex`);
console.log(`Binaries: ${stats.binary} · skipped env files: ${stats.skipped}`);
console.log(`Manifest: ${toPosix(path.relative(PROJECT, OUT_FILE))} (${(size / 1024).toFixed(1)} KB)`);
