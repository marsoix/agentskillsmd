#!/usr/bin/env node
/**
 * fetch-skills.mjs
 * ---------------------------------------------------------------------------
 * Build-time pipeline that collects real Agent Skills (SKILL.md files) from
 * GitHub and normalizes them into src/data/skills.json.
 *
 * - Uses GITHUB_TOKEN when present (raises API limits and enables code search).
 * - Discovers repositories through the public repository search API, crawls
 *   their trees and downloads raw SKILL.md files (raw downloads are free).
 * - Caches API responses on disk (scripts/.cache/github) to make reruns cheap.
 * - Stops discovery before exhausting the API budget (API_RESERVE).
 * - Deduplicates by blob SHA, content hash, title+description and slug.
 * - Drops empty, tiny or boilerplate SKILL.md files.
 * - Caps the dataset (MAX_SKILLS=350 by default) and verifies the JSON stays
 *   under 20 MB, leaving margin below Cloudflare Pages' 25 MB file limit.
 * - Never overwrites the dataset with an empty result.
 *
 * Usage:
 *   node scripts/fetch-skills.mjs
 *   node scripts/fetch-skills.mjs --curated     # 25-skill starter set
 *   node scripts/fetch-skills.mjs --no-cache    # ignore the local cache
 *   MAX_SKILLS=500 node scripts/fetch-skills.mjs
 * ---------------------------------------------------------------------------
 */

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUTPUT = path.join(ROOT, "src", "data", "skills.json");
const CACHE_DIR = path.join(ROOT, "scripts", ".cache", "github");

const args = new Set(process.argv.slice(2));
const CURATED_MODE = args.has("--curated");
const NO_CACHE = args.has("--no-cache");
const GITHUB_TOKEN = process.env.GITHUB_TOKEN?.trim();

function intEnv(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const MAX_SKILLS = intEnv("MAX_SKILLS", 350);
const MAX_PER_REPO = intEnv("MAX_PER_REPO", 50);
const DISCOVERY_REPOS = intEnv("DISCOVERY_REPOS", 35);
const API_RESERVE = intEnv("API_RESERVE", 8);
const CACHE_TTL_MS = intEnv("CACHE_TTL_HOURS", 6) * 60 * 60 * 1000;
const MIN_BODY_CHARS = intEnv("MIN_BODY_CHARS", 300);
const MAX_CONTENT_BYTES = 120_000;
const MAX_DATASET_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL_FILES = 20_000;
const FIXED_DIST_FILES = 29; // assets + home + 404 + about/submit/privacy/contact/terms + 6 categories + sitemap + icons.svg
const DOWNLOAD_CONCURRENCY = 8;

const SEED_REPOS = ["anthropics/skills", "openai/skills", "heygen-com/hyperframes"];
const EXTRA_REPOS = (process.env.EXTRA_REPOS ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter((value) => /^[\w.-]+\/[\w.-]+$/.test(value));

const DISCOVERY_QUERIES = [
  '"SKILL.md" in:readme',
  "claude skills",
  "agent skills",
  "topic:agent-skills",
  "topic:claude-skills",
  "topic:codex-skills",
];

const CATEGORIES = [
  "Development & Runtimes",
  "Bioinformatics & Data Science",
  "Marketing, SEO & Growth",
  "Security, Docs & Productivity",
  "Agents & Workflows",
  "Video & Media",
];

/** Curated slug -> category assignments; survives every dataset refresh. */
let CATEGORY_OVERRIDES = {};
try {
  CATEGORY_OVERRIDES = JSON.parse(
    await fs.readFile(path.join(ROOT, "src", "data", "category-overrides.json"), "utf8"),
  );
} catch {
  // Optional file: fall back to repository rules + keyword inference.
}

// ---------------------------------------------------------------------------
// utilities
// ---------------------------------------------------------------------------

const log = (...values) => console.log("[fetch-skills]", ...values);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function slugify(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

function cleanText(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(value, max) {
  const text = String(value || "").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > max * 0.6 ? lastSpace : max).trim()}…`;
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

const ACRONYMS = new Map([
  ["api", "API"], ["chatgpt", "ChatGPT"], ["cli", "CLI"], ["css", "CSS"], ["docx", "DOCX"],
  ["gif", "GIF"], ["github", "GitHub"], ["html", "HTML"], ["json", "JSON"], ["mcp", "MCP"],
  ["openai", "OpenAI"], ["pdf", "PDF"], ["pptx", "PPTX"], ["seo", "SEO"], ["sql", "SQL"],
  ["svg", "SVG"], ["ui", "UI"], ["ux", "UX"], ["xlsx", "XLSX"], ["xml", "XML"], ["yaml", "YAML"],
]);

function displayName(raw) {
  const small = new Set(["a", "an", "and", "for", "in", "of", "on", "or", "to"]);
  return String(raw)
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (ACRONYMS.has(lower)) return ACRONYMS.get(lower);
      if (small.has(lower)) return lower;
      if (word.length <= 2) return word.toUpperCase();
      return lower[0].toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

// ---------------------------------------------------------------------------
// disk cache
// ---------------------------------------------------------------------------

function cachePath(key) {
  return path.join(CACHE_DIR, `${slugify(key)}-${createHash("sha1").update(key).digest("hex").slice(0, 8)}.json`);
}

async function cached(key, fetcher) {
  if (!NO_CACHE) {
    try {
      const entry = JSON.parse(await fs.readFile(cachePath(key), "utf8"));
      if (Date.now() - entry.at < CACHE_TTL_MS) return entry.data;
    } catch {
      /* cache miss */
    }
  }
  const data = await fetcher();
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(cachePath(key), JSON.stringify({ at: Date.now(), data }), "utf8");
  } catch {
    /* cache is optional */
  }
  return data;
}

// ---------------------------------------------------------------------------
// GitHub API with rate-limit awareness
// ---------------------------------------------------------------------------

class RateLimitError extends Error {}
class ApiError extends Error {}

const rate = {
  coreRemaining: null,
  coreReset: null,
  searchRemaining: null,
  searchReset: null,
  calls: 0,
};

// Repository metadata already known from a search response or an earlier API
// call. Avoids spending a core request per discovered repository.
const memoryMeta = new Map();

function noteRate(headers, kind) {
  const remaining = headers.get("x-ratelimit-remaining");
  if (remaining === null) return;
  const reset = headers.get("x-ratelimit-reset");
  if (kind === "search") {
    rate.searchRemaining = Number(remaining);
    rate.searchReset = reset ? Number(reset) : null;
  } else {
    rate.coreRemaining = Number(remaining);
    rate.coreReset = reset ? Number(reset) : null;
  }
}

function apiHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "agentskillsmd-directory",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (GITHUB_TOKEN) headers.Authorization = `Bearer ${GITHUB_TOKEN}`;
  return headers;
}

async function githubJson(url, { kind = "core", allowReserve = false, retries = 2 } = {}) {
  if (!allowReserve && kind === "core" && rate.coreRemaining !== null && rate.coreRemaining <= API_RESERVE) {
    throw new RateLimitError(`core reserve reached (${rate.coreRemaining} requests left)`);
  }
  if (!allowReserve && kind === "search" && rate.searchRemaining !== null && rate.searchRemaining <= 1) {
    throw new RateLimitError(`search reserve reached (${rate.searchRemaining} requests left)`);
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: apiHeaders(),
        signal: AbortSignal.timeout(30_000),
      });
      rate.calls++;
      noteRate(response.headers, kind);
      if (response.status === 403 || response.status === 429) {
        throw new RateLimitError(`GitHub returned ${response.status} for ${url}`);
      }
      if (!response.ok) throw new ApiError(`${response.status} ${response.statusText} for ${url}`);
      return await response.json();
    } catch (error) {
      if (error instanceof RateLimitError) throw error;
      if (attempt === retries) throw error;
      await sleep(750 * (attempt + 1));
    }
  }
  throw new ApiError(`request failed: ${url}`);
}

function mapRepoMeta(repo) {
  return {
    fullName: repo.full_name,
    stars: repo.stargazers_count ?? 0,
    updatedAt: repo.pushed_at ?? repo.updated_at ?? new Date().toISOString(),
    defaultBranch: repo.default_branch ?? "main",
    description: repo.description ?? "",
    license: repo.license?.spdx_id ?? null,
    fork: Boolean(repo.fork),
    archived: Boolean(repo.archived),
    size: repo.size ?? 0,
  };
}

function fallbackMeta(fullName) {
  return {
    fullName,
    stars: 0,
    updatedAt: new Date().toISOString(),
    defaultBranch: "main",
    description: "",
    license: null,
    fork: false,
    archived: false,
    size: 0,
  };
}

async function getRepoMeta(fullName, { allowReserve = false } = {}) {
  if (memoryMeta.has(fullName)) return memoryMeta.get(fullName);
  const meta = await cached(`repo:${fullName}`, async () => {
    try {
      const repo = await githubJson(`https://api.github.com/repos/${fullName}`, { allowReserve });
      return mapRepoMeta(repo);
    } catch (error) {
      if (error instanceof RateLimitError) throw error;
      log(`metadata unavailable for ${fullName}: ${error.message}`);
      return fallbackMeta(fullName);
    }
  });
  memoryMeta.set(fullName, meta);
  return meta;
}

async function getSkillTree(fullName, branch, { allowReserve = false } = {}) {
  return cached(`tree:${fullName}:${branch}`, async () => {
    try {
      const data = await githubJson(
        `https://api.github.com/repos/${fullName}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
        { allowReserve },
      );
      return (data.tree ?? [])
        .filter((entry) => entry.type === "blob" && entry.path.endsWith("SKILL.md"))
        .map((entry) => ({ path: entry.path, sha: entry.sha, size: entry.size ?? 0 }));
    } catch (error) {
      if (error instanceof RateLimitError) throw error;
      log(`tree unavailable for ${fullName}: ${error.message}`);
      return [];
    }
  });
}

async function searchRepos(query) {
  return cached(`search:${query}`, async () => {
    const data = await githubJson(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100`,
      { kind: "search" },
    );
    return (data.items ?? []).map(mapRepoMeta);
  });
}

async function searchSkillMdFiles() {
  if (!GITHUB_TOKEN) return [];
  const results = [];
  try {
    for (let page = 1; page <= 3; page++) {
      const data = await githubJson(
        `https://api.github.com/search/code?q=${encodeURIComponent("filename:SKILL.md")}&per_page=100&page=${page}`,
        { kind: "search" },
      );
      const items = data.items ?? [];
      for (const item of items) {
        if (item.repository?.full_name) {
          results.push({
            repo: item.repository.full_name,
            path: item.path,
            sha: item.sha,
            size: item.size ?? 0,
          });
        }
      }
      if (items.length < 100) break;
    }
  } catch (error) {
    log(`code search skipped: ${error.message}`);
  }
  return results;
}

// ---------------------------------------------------------------------------
// discovery
// ---------------------------------------------------------------------------

function repoScore(repo) {
  const text = `${repo.fullName} ${repo.description}`.toLowerCase();
  let score = Math.log10(repo.stars + 1) * 2;
  for (const keyword of ["skill", "agent", "claude", "codex", "opencode", "cursor", "prompt"]) {
    if (text.includes(keyword)) score += 1;
  }
  if (text.includes("awesome")) score -= 1.5;
  if (repo.fork) score -= 3;
  if (repo.archived) score -= 1;
  return score;
}

async function discoverRepos() {
  const found = new Map();
  for (const query of DISCOVERY_QUERIES) {
    try {
      const repos = await searchRepos(query);
      for (const repo of repos) if (!found.has(repo.fullName)) found.set(repo.fullName, repo);
    } catch (error) {
      log(`search skipped for "${query}": ${error.message}`);
      if (error instanceof RateLimitError) break;
    }
  }
  return [...found.values()].sort((a, b) => repoScore(b) - repoScore(a));
}

async function repoMentionsSkills(meta) {
  try {
    const response = await fetch(
      `https://raw.githubusercontent.com/${meta.fullName}/${meta.defaultBranch}/README.md`,
      { headers: { "User-Agent": "agentskillsmd-directory" }, signal: AbortSignal.timeout(15_000) },
    );
    if (!response.ok) return true;
    const readme = (await response.text()).slice(0, 40_000);
    return /skill\.md|skills?[/\s]|agent skill/i.test(readme);
  } catch {
    return true;
  }
}

async function collectCandidates() {
  const repos = new Map();
  const add = (repo, entry) => {
    if (!repos.has(repo)) repos.set(repo, []);
    repos.get(repo).push(entry);
  };

  for (const fullName of [...SEED_REPOS, ...EXTRA_REPOS]) {
    log(`crawling seed ${fullName}…`);
    try {
      const meta = await getRepoMeta(fullName, { allowReserve: true });
      const tree = await getSkillTree(fullName, meta.defaultBranch, { allowReserve: true });
      log(`  ${tree.length} SKILL.md files found`);
      for (const entry of tree) add(fullName, entry);
    } catch (error) {
      log(`  seed skipped: ${error.message}`);
    }
  }

  const searched = await searchSkillMdFiles();
  if (searched.length) log(`code search returned ${searched.length} SKILL.md files`);
  for (const item of searched) add(item.repo, { path: item.path, sha: item.sha, size: item.size });

  let crawled = 0;
  if (!CURATED_MODE) {
    const discovered = await discoverRepos();
    log(`repository search found ${discovered.length} repos`);
    for (const meta of discovered) {
      if (crawled >= DISCOVERY_REPOS) break;
      if (repos.has(meta.fullName)) continue;
      if (rate.coreRemaining !== null && rate.coreRemaining <= API_RESERVE) {
        log(`stopping discovery: API reserve reached (${rate.coreRemaining} left)`);
        break;
      }
      if (!(await repoMentionsSkills(meta))) continue;
      memoryMeta.set(meta.fullName, meta);
      try {
        const tree = await getSkillTree(meta.fullName, meta.defaultBranch);
        crawled++;
        if (tree.length) {
          log(`  ${meta.fullName}: ${tree.length} SKILL.md files`);
          for (const entry of tree) add(meta.fullName, entry);
        }
      } catch (error) {
        if (error instanceof RateLimitError) {
          log(`stopping discovery: ${error.message}`);
          break;
        }
      }
    }
  }

  return { repos, crawled };
}

// ---------------------------------------------------------------------------
// SKILL.md parsing
// ---------------------------------------------------------------------------

function splitFrontmatter(raw) {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) return { frontmatter: "", body: normalized };
  const end = normalized.indexOf("\n---", 4);
  if (end === -1) return { frontmatter: "", body: normalized };
  const after = normalized.indexOf("\n", end + 4);
  return {
    frontmatter: normalized.slice(4, end),
    body: normalized.slice(after === -1 ? normalized.length : after + 1),
  };
}

function parseFrontmatter(frontmatter) {
  const data = {};
  const lines = frontmatter.split("\n");
  let key = null;
  let block = [];
  const flush = () => {
    if (!key) return;
    const value = block.join(" ").replace(/\s+/g, " ").trim();
    if (value) data[key] = value;
    key = null;
    block = [];
  };
  for (const line of lines) {
    const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (match) {
      flush();
      const [, name, rest] = match;
      if (rest === "" || rest === "|" || rest === ">" || rest === ">-" || rest === "|-") {
        key = name;
        block = [];
      } else {
        data[name] = rest.replace(/^["']|["']$/g, "").replace(/\s+/g, " ").trim();
      }
      continue;
    }
    if (key && /^\s+/.test(line)) block.push(line.trim());
  }
  flush();
  return data;
}

function firstParagraph(body) {
  const lines = body.split("\n");
  let inCode = false;
  const paragraph = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    if (!trimmed) {
      if (paragraph.length) break;
      continue;
    }
    if (trimmed.startsWith("#") || trimmed.startsWith("!") || trimmed.startsWith("<")) {
      if (paragraph.length) break;
      continue;
    }
    if (/^[-*|]\s/.test(trimmed) || trimmed.startsWith("|")) {
      if (paragraph.length) break;
      continue;
    }
    paragraph.push(trimmed);
  }
  return paragraph.join(" ");
}

function inferAgents({ repo, skillPath, content }) {
  const evidence = `${repo} ${skillPath} ${content.slice(0, 6000)}`.toLowerCase();
  const agents = [];
  if (repo.startsWith("anthropics/") || evidence.includes(".claude") || evidence.includes("claude code")) {
    agents.push("Claude Code");
  }
  if (repo.startsWith("openai/") || evidence.includes(".codex") || evidence.includes("codex")) {
    agents.push("Codex");
  }
  if (evidence.includes(".cursor") || evidence.includes("cursor")) agents.push("Cursor");
  if (evidence.includes(".agents") || evidence.includes("opencode") || evidence.includes("agents.md")) {
    agents.push("OpenCode");
  }
  if (agents.length === 0) agents.push("Claude Code", "OpenCode");
  return unique(agents);
}

const CATEGORY_HINTS = {
  "Development & Runtimes": [
    "code", "coding", "refactor", "typescript", "javascript", "python", "rust", "golang",
    "java", ".net", "unit test", "testing", "e2e", "debug", "lint", "git", "worktree",
    "code review", "architecture", "component", "sdk", "library", "framework", "cli",
    "developer", "api", "endpoint", "backend", "frontend", "react", "next.js", "astro",
    "tailwind", "mcp", "playwright", "database", "sql", "postgres", "bun", "runtime",
    "accessibility", "a11y", "wcag", "rag", "llm", "prompt", "performance",
  ],
  "Bioinformatics & Data Science": [
    "bioinformatics", "genomic", "genome", "genetics", "sequence", "fasta", "protein",
    "single-cell", "rna-seq", "rna", "dna", "variant", "molecular", "cell", "clinical",
    "biopython", "anndata", "scanpy", "dask", "pandas", "numpy", "statistics", "dataset",
    "scientific", "research", "simulation", "quantum", "astronomy", "chemistry",
  ],
  "Marketing, SEO & Growth": [
    "marketing", "seo", "link building", "backlink", "ads", "advertising", "google ads",
    "meta ads", "campaign", "copywriting", "copy", "content", "blog", "newsletter",
    "email", "funnel", "conversion", "cro", "landing page", "brand", "growth", "churn",
    "pricing", "onboarding", "leads", "prospecting", "sales", "competitive", "competitor",
    "revops", "community", "social media", "influencer", "pr", "press", "aso", "attribution",
  ],
  "Security, Docs & Productivity": [
    "security", "secure", "vulnerability", "threat", "authentication", "authorization",
    "secret", "credentials", "pci", "owasp", "encryption", "privacy", "docs",
    "documentation", "readme", "reference", "pdf", "docx", "xlsx", "pptx", "spreadsheet",
    "word document", "powerpoint", "presentation", "communication", "comms", "career",
  ],
  "Agents & Workflows": [
    "agent", "subagent", "orchestration", "workflow", "plan", "planning", "spec",
    "ticket", "handoff", "hand-off", "memory", "session", "compaction", "evaluation",
    "eval", "harness", "judge", "multi-agent", "orchestrator", "delegate", "claude-mem",
    "superpowers", "verification", "retrospective", "triage",
  ],
  "Video & Media": [
    "video", "ffmpeg", "caption", "subtitle", "motion", "animation", "gif", "audio",
    "music", "image generation", "media", "render", "hyperframes", "transcription",
    "voice", "podcast", "thumbnail", "camera", "orbit", "scene", "keyframe", "visual",
  ],
};

/** Repos whose skills are single-topic enough to pin a whole category. */
const CATEGORY_REPOS = [
  { prefix: "k-dense-ai/", category: "Bioinformatics & Data Science" },
  { prefix: "heygen-com/", category: "Video & Media" },
  { prefix: "coreyhaines31/marketingskills", category: "Marketing, SEO & Growth" },
  { prefix: "thedotmack/", category: "Agents & Workflows" },
  { prefix: "mukul975/", category: "Security, Docs & Productivity" },
];

function inferCategory({ name, description, content, tags, repo }) {
  const pinned = CATEGORY_REPOS.find((rule) => repo?.startsWith(rule.prefix));
  if (pinned) return pinned.category;
  const fields = [
    { text: name, weight: 8 },
    { text: tags.join(" "), weight: 3 },
    { text: description, weight: 4 },
    { text: content.slice(0, 8_000), weight: 1 },
  ];
  let best = { category: "Development & Runtimes", score: 0 };
  for (const category of CATEGORIES) {
    let score = 0;
    for (const { text, weight } of fields) {
      const haystack = text.toLowerCase();
      for (const hint of CATEGORY_HINTS[category]) {
        const matches = haystack.split(hint).length - 1;
        if (matches > 0) score += Math.min(matches, 3) * weight;
      }
    }
    if (score > best.score) best = { category, score };
  }
  return best.category;
}

function deriveTags({ name, description, frontmatter, content }) {
  const source = `${name} ${description} ${frontmatter} ${content.slice(0, 4000)}`.toLowerCase();
  const vocabulary = [
    "agents", "api", "astro", "automation", "browser", "claude", "cli", "cloudflare",
    "codex", "css", "cursor", "data", "deploy", "design", "docs", "ffmpeg", "frontend",
    "git", "html", "image", "javascript", "json", "markdown", "mcp", "nextjs", "node",
    "openai", "opencode", "pdf", "playwright", "python", "react", "refactor", "seo",
    "sql", "svg", "tailwind", "testing", "typescript", "video", "workflow",
  ];
  const found = vocabulary.filter((word) => source.includes(word));
  const nameTokens = name.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 2);
  return unique([...nameTokens.slice(0, 2), ...found]).slice(0, 5);
}

const BOILERPLATE_DESCRIPTION = /^(a|an|the)?\s*(skill|template|todo|tbd|description|short description|example skill)\s*[.!]?$/i;

function normalizeSkill({ repoMeta, skillPath, raw }) {
  const { frontmatter, body } = splitFrontmatter(raw);
  const meta = parseFrontmatter(frontmatter);
  const dirName = skillPath.split("/").slice(-2, -1)[0] || "skill";
  const name = cleanText(meta.name || dirName).replace(/[-_]+/g, " ");
  const description = truncate(cleanText(meta.description || firstParagraph(body)), 260);
  if (!name) return null;
  if (body.trim().length < MIN_BODY_CHARS) return null;
  if (description.length < 24 || BOILERPLATE_DESCRIPTION.test(description)) return null;
  if (description.split(/\s+/).length < 4) return null;

  const content = raw.replace(/\r\n/g, "\n").trim();
  if (content.length > MAX_CONTENT_BYTES) return null;

  const tags = deriveTags({ name, description, frontmatter, content });
  const slugBase = slugify(`${name}-${dirName === slugify(name) ? "" : dirName}`);
  const category = CATEGORY_OVERRIDES[slugBase] ?? inferCategory({ name, description, content, tags, repo: repoMeta.fullName });
  const agents = inferAgents({ repo: repoMeta.fullName, skillPath, content });
  const normalizedBody = body.trim().replace(/\n{3,}/g, "\n\n");
  const hash = createHash("sha256").update(normalizedBody).digest("hex");
  const titleKey = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  return {
    slug: slugBase,
    name: displayName(name),
    description,
    repo: repoMeta.fullName,
    repoUrl: `https://github.com/${repoMeta.fullName}`,
    author: repoMeta.fullName.split("/")[0],
    path: skillPath,
    sourceUrl: `https://github.com/${repoMeta.fullName}/blob/${repoMeta.defaultBranch}/${skillPath}`,
    stars: repoMeta.stars,
    updatedAt: repoMeta.updatedAt,
    agents,
    category,
    tags,
    license: repoMeta.license,
    content,
    hash,
    titleKey,
  };
}

// ---------------------------------------------------------------------------
// downloads
// ---------------------------------------------------------------------------

async function downloadRaw(repo, branch, skillPath) {
  const url = `https://raw.githubusercontent.com/${repo}/${branch}/${skillPath}`;
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "agentskillsmd-directory" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`${response.status} for ${url}`);
      return await response.text();
    } catch (error) {
      lastError = error;
      await sleep(500 * (attempt + 1));
    }
  }
  throw lastError;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      try {
        results[index] = await worker(items[index], index);
      } catch (error) {
        results[index] = { error };
      }
    }
  });
  await Promise.all(runners);
  return results;
}

// ---------------------------------------------------------------------------
// dataset
// ---------------------------------------------------------------------------

function qualityScore(skill) {
  return (
    Math.min(skill.content.length, 20_000) / 2000 +
    (skill.description.length > 80 ? 3 : 0) +
    (skill.content.includes("##") ? 2 : 0) +
    Math.min(skill.tags.length, 4) * 0.5
  );
}

async function buildDataset() {
  const { repos, crawled } = await collectCandidates();
  const jobs = [];
  const seenShas = new Set();

  for (const [repo, entries] of repos) {
    if (entries.length === 0) continue;
    const meta = await getRepoMeta(repo, { allowReserve: true });
    const perRepo = [];
    for (const entry of entries) {
      if (entry.sha && seenShas.has(entry.sha)) continue;
      if (entry.sha) seenShas.add(entry.sha);
      if (entry.size && entry.size > MAX_CONTENT_BYTES) continue;
      if (entry.path.includes("node_modules/")) continue;
      perRepo.push(entry);
    }
    for (const entry of perRepo.slice(0, MAX_PER_REPO)) {
      jobs.push({ repo, meta, path: entry.path });
    }
  }

  if (jobs.length === 0) return { skills: [], crawled };

  log(`downloading ${jobs.length} SKILL.md files…`);
  const parsed = await mapLimit(jobs, DOWNLOAD_CONCURRENCY, async (job) => {
    const raw = await downloadRaw(job.repo, job.meta.defaultBranch, job.path);
    return normalizeSkill({ repoMeta: job.meta, skillPath: job.path, raw });
  });

  const valid = parsed.filter((skill) => skill && !skill.error);
  log(`  ${valid.length} valid files after parsing (${parsed.length - valid.length} discarded)`);

  // best candidates first so deduplication keeps the strongest copy
  valid.sort((a, b) => b.stars - a.stars || qualityScore(b) - qualityScore(a));

  const byHash = new Set();
  const byTitle = new Set();
  const bySlug = new Map();
  let duplicateCount = 0;

  for (const skill of valid) {
    if (byHash.has(skill.hash) || byTitle.has(skill.titleKey)) {
      duplicateCount++;
      continue;
    }
    byHash.add(skill.hash);
    byTitle.add(skill.titleKey);

    let slug = skill.slug || slugify(skill.name);
    const base = slug;
    let counter = 2;
    while (bySlug.has(slug)) slug = `${base}-${counter++}`;

    const { hash: _hash, titleKey: _titleKey, ...clean } = skill;
    bySlug.set(slug, { ...clean, slug });
  }

  log(`  ${duplicateCount} duplicates removed`);
  const all = [...bySlug.values()].sort(
    (a, b) => b.stars - a.stars || String(b.updatedAt).localeCompare(String(a.updatedAt)),
  );

  if (!CURATED_MODE) return { skills: all.slice(0, MAX_SKILLS), crawled };

  // Curated starter set: balanced across categories and repositories.
  const groups = new Map(CATEGORIES.map((category) => [category, []]));
  for (const skill of all) groups.get(skill.category)?.push(skill);
  for (const group of groups.values()) group.sort((a, b) => qualityScore(b) - qualityScore(a));

  const picked = [];
  const perRepo = new Map();
  const repoLimit = { "anthropics/skills": 10, "openai/skills": 9, "heygen-com/hyperframes": 6 };
  const target = Math.min(25, all.length);
  let round = 0;
  while (picked.length < target && round < 12) {
    for (const category of CATEGORIES) {
      const group = groups.get(category) ?? [];
      const next = group.find(
        (skill) =>
          !picked.includes(skill) &&
          (perRepo.get(skill.repo) ?? 0) < (repoLimit[skill.repo] ?? 4),
      );
      if (next) {
        picked.push(next);
        perRepo.set(next.repo, (perRepo.get(next.repo) ?? 0) + 1);
      }
      if (picked.length >= target) break;
    }
    round++;
  }
  for (const skill of all) {
    if (picked.length >= target) break;
    if (!picked.includes(skill)) picked.push(skill);
  }
  return {
    skills: picked.sort((a, b) => a.category.localeCompare(b.category) || b.stars - a.stars),
    crawled,
  };
}

async function readExisting() {
  try {
    const data = JSON.parse(await fs.readFile(OUTPUT, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function main() {
  log(
    `${GITHUB_TOKEN ? "using GITHUB_TOKEN" : "no GITHUB_TOKEN, public API"} · MAX_SKILLS=${MAX_SKILLS} · DISCOVERY_REPOS=${DISCOVERY_REPOS}`,
  );
  let result = { skills: [], crawled: 0 };
  try {
    result = await buildDataset();
  } catch (error) {
    log(`pipeline stopped: ${error.message}`);
  }

  if (result.skills.length === 0) {
    const existing = await readExisting();
    if (existing.length) {
      log(`keeping existing dataset (${existing.length} skills)`);
      return;
    }
    throw new Error("no skills collected and no existing dataset to fall back to");
  }

  let selected = result.skills;
  let serialized = `${JSON.stringify(selected, null, 2)}\n`;
  let bytes = Buffer.byteLength(serialized);

  // Keep a wide margin under the 20 MB check and Cloudflare's 25 MB limit.
  while (bytes > MAX_DATASET_BYTES && selected.length > 1) {
    selected = selected.slice(0, -1);
    serialized = `${JSON.stringify(selected, null, 2)}\n`;
    bytes = Buffer.byteLength(serialized);
  }
  if (bytes > MAX_DATASET_BYTES) {
    throw new Error(`dataset is ${formatBytes(bytes)}, over the 20 MB safety limit`);
  }

  const estimatedFiles = selected.length * 2 + FIXED_DIST_FILES;
  if (estimatedFiles >= MAX_TOTAL_FILES) {
    throw new Error(`estimated ${estimatedFiles} output files, over the ${MAX_TOTAL_FILES} safety limit`);
  }

  await fs.mkdir(path.dirname(OUTPUT), { recursive: true });
  await fs.writeFile(OUTPUT, serialized, "utf8");

  const categories = new Map();
  const repos = new Set();
  for (const skill of selected) {
    categories.set(skill.category, (categories.get(skill.category) ?? 0) + 1);
    repos.add(skill.repo);
  }
  const largest = selected.reduce((max, skill) => Math.max(max, Buffer.byteLength(skill.content)), 0);

  log("");
  log(`skills:        ${selected.length}`);
  log(`repositories:  ${repos.size}`);
  log(`categories:    ${[...categories.entries()].map(([name, count]) => `${name}: ${count}`).join(" · ")}`);
  log(`dataset:       ${formatBytes(bytes)} (src/data/skills.json) · limit ${formatBytes(MAX_DATASET_BYTES)}`);
  log(`largest file:  ${formatBytes(largest)} (SKILL.md) · Cloudflare limit 25 MB`);
  log(`est. output:   ~${estimatedFiles} files · limit ${MAX_TOTAL_FILES}`);
  log(
    `GitHub API:    ${rate.calls} calls this run · core remaining ${rate.coreRemaining ?? "?"} · search remaining ${rate.searchRemaining ?? "?"}`,
  );
  if (result.crawled) log(`discovery:     ${result.crawled} extra repositories crawled`);
  log("OK: dataset written and within safety limits.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
