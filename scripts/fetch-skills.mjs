#!/usr/bin/env node
/**
 * fetch-skills.mjs
 * ---------------------------------------------------------------------------
 * Build-time pipeline that collects real Agent Skills (SKILL.md files) from
 * GitHub and normalizes them into src/data/skills.json.
 *
 * - Uses GITHUB_TOKEN when present (avoids the 60 req/h public rate limit).
 * - With a token it also runs GitHub code search for `filename:SKILL.md`.
 * - Always crawls the seed repositories below, so it works without a token.
 * - Never overwrites the dataset with an empty result: if the network or the
 *   API fails, the existing curated dataset is kept.
 * - Caps the result at MAX_SKILLS (default 400) to keep the Astro build fast.
 *
 * Usage:
 *   node scripts/fetch-skills.mjs              # full pipeline
 *   node scripts/fetch-skills.mjs --curated    # rebuild the curated starter set
 *   MAX_SKILLS=300 node scripts/fetch-skills.mjs
 * ---------------------------------------------------------------------------
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUTPUT = path.join(ROOT, "src", "data", "skills.json");

const GITHUB_TOKEN = process.env.GITHUB_TOKEN?.trim();
const MAX_SKILLS = Number(process.env.MAX_SKILLS || 400);
const CURATED_MODE = process.argv.includes("--curated");
const CURATED_COUNT = Number(process.env.CURATED_COUNT || 25);
const MAX_CONTENT_BYTES = 120_000;
const MAX_DESCRIPTION = 260;

const SEED_REPOS = [
  "anthropics/skills",
  "openai/skills",
  "heygen-com/hyperframes",
];

const CATEGORIES = [
  "SEO & Web",
  "Coding & Refactor",
  "Automation",
  "Video & Media",
  "Data & APIs",
];

// ---------------------------------------------------------------------------
// small utilities
// ---------------------------------------------------------------------------

const log = (...args) => console.log("[fetch-skills]", ...args);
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

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

// ---------------------------------------------------------------------------
// GitHub API
// ---------------------------------------------------------------------------

const apiHeaders = () => {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "agentskillsmd-directory",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (GITHUB_TOKEN) headers.Authorization = `Bearer ${GITHUB_TOKEN}`;
  return headers;
};

const repoMetaCache = new Map();

async function githubJson(url, { retries = 2 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { headers: apiHeaders() });
      if (res.status === 403 || res.status === 429) {
        const reset = res.headers.get("x-ratelimit-reset");
        const waitMs = reset
          ? Math.min(20_000, Math.max(1000, Number(reset) * 1000 - Date.now()))
          : 5000;
        log(`rate limited on ${url}, waiting ${Math.round(waitMs / 1000)}s…`);
        await sleep(waitMs);
        continue;
      }
      if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
      return await res.json();
    } catch (error) {
      if (attempt === retries) throw error;
      await sleep(1000 * (attempt + 1));
    }
  }
  throw new Error(`request failed: ${url}`);
}

async function fetchRepoMeta(fullName) {
  if (repoMetaCache.has(fullName)) return repoMetaCache.get(fullName);
  try {
    const repo = await githubJson(`https://api.github.com/repos/${fullName}`);
    const meta = {
      fullName: repo.full_name,
      stars: repo.stargazers_count || 0,
      updatedAt: repo.pushed_at || repo.updated_at || new Date().toISOString(),
      defaultBranch: repo.default_branch || "main",
      description: repo.description || "",
      license: repo.license?.spdx_id || null,
    };
    repoMetaCache.set(fullName, meta);
    return meta;
  } catch (error) {
    log(`metadata unavailable for ${fullName}: ${error.message}`);
    return {
      fullName,
      stars: 0,
      updatedAt: new Date().toISOString(),
      defaultBranch: "main",
      description: "",
      license: null,
    };
  }
}

async function fetchTree(fullName, branch) {
  try {
    const data = await githubJson(
      `https://api.github.com/repos/${fullName}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    );
    return (data.tree || []).filter(
      (entry) => entry.type === "blob" && entry.path.endsWith("SKILL.md"),
    );
  } catch (error) {
    log(`tree unavailable for ${fullName}: ${error.message}`);
    return [];
  }
}

async function searchSkillMdFiles() {
  if (!GITHUB_TOKEN) return [];
  const results = [];
  try {
    for (let page = 1; page <= 3; page++) {
      const data = await githubJson(
        `https://api.github.com/search/code?q=${encodeURIComponent("filename:SKILL.md")}&per_page=100&page=${page}`,
      );
      const items = data.items || [];
      for (const item of items) {
        results.push({
          repo: item.repository?.full_name,
          path: item.path,
          sha: item.sha,
          size: item.size || 0,
        });
      }
      if (items.length < 100) break;
    }
  } catch (error) {
    log(`code search skipped: ${error.message}`);
  }
  return results.filter((item) => item.repo);
}

// ---------------------------------------------------------------------------
// SKILL.md parsing
// ---------------------------------------------------------------------------

function splitFrontmatter(raw) {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { frontmatter: "", body: normalized };
  }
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
        data[name] = rest
          .replace(/^["']|["']$/g, "")
          .replace(/\s+/g, " ")
          .trim();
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
  if (
    evidence.includes(".agents") ||
    evidence.includes("opencode") ||
    evidence.includes("agents.md")
  ) {
    agents.push("OpenCode");
  }
  if (agents.length === 0) agents.push("Claude Code", "OpenCode");
  return unique(agents);
}

const CATEGORY_HINTS = {
  "SEO & Web": [
    "seo", "search engine", "web page", "website", "frontend", "front-end", "html", "css",
    "react", "next.js", "astro", "tailwind", "accessibility", "a11y", "landing page",
    "ui", "ux", "design system", "brand", "typography", "canvas", "svg", "structured data",
    "schema.org", "metadata", "og image", "marketing", "copywriting", "figma",
  ],
  "Coding & Refactor": [
    "code", "coding", "refactor", "typescript", "javascript", "python", "rust", "golang",
    "java", "c#", "asp.net", "dotnet", ".net", "unit test", "testing", "debug", "lint", "git",
    "code review", "architecture", "component", "sdk", "library", "framework", "cli",
    "developer", "mcp", "skill creator", "create skills", "plugin", "playwright",
  ],
  Automation: [
    "automation", "automate", "workflow", "agent", "orchestration", "browser", "deploy",
    "deployment", "cloudflare", "serverless", "cron", "schedule", "slack", "email",
    "notion", "jira", "github actions", "ci/cd", "scrape", "scraping", "chatgpt apps",
    "nudge", "discernment", "communication",
  ],
  "Video & Media": [
    "video", "ffmpeg", "caption", "subtitle", "motion", "animation", "gif", "audio",
    "music", "image generation", "media", "render", "hyperframes", "transcription",
    "voice", "podcast", "thumbnail", "camera", "orbit", "scene", "keyframe",
  ],
  "Data & APIs": [
    "rest api", "graphql", "database", "sql", "postgres", "csv", "pdf", "docx", "xlsx",
    "pptx", "spreadsheet", "slides", "powerpoint", "excel", "word document", "document",
    "claude api", "openai api", "analytics", "etl", "openapi", "sdk integration",
  ],
};

function inferCategory({ name, description, content, tags, repo }) {
  if (repo?.startsWith("heygen-com/")) return "Video & Media";
  const fields = [
    { text: name, weight: 8 },
    { text: tags.join(" "), weight: 3 },
    { text: description, weight: 4 },
    { text: content.slice(0, 8_000), weight: 1 },
  ];
  let best = { category: "Coding & Refactor", score: 0 };
  for (const category of CATEGORIES) {
    const hints = CATEGORY_HINTS[category];
    let score = 0;
    for (const { text, weight } of fields) {
      const haystack = text.toLowerCase();
      for (const hint of hints) {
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

function normalizeSkill({ repoMeta, skillPath, raw }) {
  const { frontmatter, body } = splitFrontmatter(raw);
  const meta = parseFrontmatter(frontmatter);
  const dirName = skillPath.split("/").slice(-2, -1)[0] || "skill";
  const name = cleanText(meta.name || dirName).replace(/[-_]+/g, " ");
  const description = truncate(
    cleanText(meta.description || firstParagraph(body)),
    MAX_DESCRIPTION,
  );
  if (!name || !description) return null;
  if (body.trim().length < 200) return null;

  const content = raw.replace(/\r\n/g, "\n").trim();
  if (content.length > MAX_CONTENT_BYTES) return null;

  const tags = deriveTags({ name, description, frontmatter, content });
  const category = inferCategory({ name, description, content, tags, repo: repoMeta.fullName });
  const agents = inferAgents({ repo: repoMeta.fullName, skillPath, content });
  const slugBase = slugify(`${name}-${dirName === slugify(name) ? "" : dirName}`);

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
  };
}

// ---------------------------------------------------------------------------
// collection
// ---------------------------------------------------------------------------

async function collectCandidates() {
  const repos = new Map();
  const add = (repo, entry) => {
    if (!repo) return;
    if (!repos.has(repo)) repos.set(repo, []);
    repos.get(repo).push(entry);
  };

  for (const fullName of SEED_REPOS) {
    log(`crawling ${fullName}…`);
    const meta = await fetchRepoMeta(fullName);
    const tree = await fetchTree(fullName, meta.defaultBranch);
    log(`  ${tree.length} SKILL.md files found`);
    for (const entry of tree) add(fullName, { path: entry.path, sha: entry.sha, size: entry.size });
  }

  const searched = await searchSkillMdFiles();
  if (searched.length) log(`code search returned ${searched.length} SKILL.md files`);
  for (const item of searched) add(item.repo, { path: item.path, sha: item.sha, size: item.size });

  return repos;
}

async function downloadRaw(repo, branch, skillPath) {
  const url = `https://raw.githubusercontent.com/${repo}/${branch}/${skillPath}`;
  const res = await fetch(url, { headers: { "User-Agent": "agentskillsmd-directory" } });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return await res.text();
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

async function buildDataset() {
  const repos = await collectCandidates();
  const metas = new Map();
  const jobs = [];

  for (const [repo, entries] of repos) {
    if (entries.length === 0) continue;
    const meta = await fetchRepoMeta(repo);
    metas.set(repo, meta);

    // Deduplicate identical files (repos often mirror the same skill in
    // .claude/, .agents/ and .cursor/ directories) and skip oversized files.
    const seen = new Set();
    const perRepo = [];
    for (const entry of entries) {
      if (entry.sha && seen.has(entry.sha)) continue;
      if (entry.sha) seen.add(entry.sha);
      if (entry.size && entry.size > MAX_CONTENT_BYTES) continue;
      if (entry.path.includes("node_modules/")) continue;
      perRepo.push(entry);
    }
    const cap = CURATED_MODE ? (repo.startsWith("heygen") ? 12 : 45) : Infinity;
    for (const entry of perRepo.slice(0, cap)) {
      jobs.push({ repo, meta, path: entry.path });
    }
  }

  if (jobs.length === 0) return [];

  log(`downloading ${jobs.length} SKILL.md files…`);
  const parsed = await mapLimit(jobs, 8, async (job) => {
    const raw = await downloadRaw(job.repo, job.meta.defaultBranch, job.path);
    return normalizeSkill({ repoMeta: job.meta, skillPath: job.path, raw });
  });

  const skills = parsed.filter((skill) => skill && !skill.error);

  // unique by source path + name, keeping the first occurrence
  const bySlug = new Map();
  for (const skill of skills) {
    let slug = skill.slug || slugify(skill.name);
    let counter = 2;
    while (bySlug.has(slug)) {
      const existing = bySlug.get(slug);
      if (existing.repo === skill.repo && existing.name === skill.name) break;
      slug = `${skill.slug}-${counter++}`;
    }
    if (!bySlug.has(slug)) bySlug.set(slug, { ...skill, slug });
  }

  const all = [...bySlug.values()].sort(
    (a, b) => b.stars - a.stars || String(b.updatedAt).localeCompare(String(a.updatedAt)),
  );

  if (!CURATED_MODE) return all.slice(0, MAX_SKILLS);

  // Curated mode: pick a balanced starter set across categories and repos.
  const quality = (skill) =>
    Math.min(skill.content.length, 20_000) / 2000 +
    (skill.description.length > 80 ? 3 : 0) +
    (skill.content.includes("##") ? 2 : 0) +
    Math.min(skill.tags.length, 4) * 0.5;

  const groups = new Map(CATEGORIES.map((category) => [category, []]));
  for (const skill of all) groups.get(skill.category)?.push(skill);
  for (const group of groups.values()) group.sort((a, b) => quality(b) - quality(a));

  const picked = [];
  const perRepo = new Map();
  const repoLimit = { "anthropics/skills": 10, "openai/skills": 9, "heygen-com/hyperframes": 6 };
  let round = 0;
  while (picked.length < CURATED_COUNT && round < 12) {
    for (const category of CATEGORIES) {
      const group = groups.get(category) || [];
      const next = group.find(
        (skill) =>
          !picked.includes(skill) &&
          (perRepo.get(skill.repo) || 0) < (repoLimit[skill.repo] || 4),
      );
      if (next) {
        picked.push(next);
        perRepo.set(next.repo, (perRepo.get(next.repo) || 0) + 1);
      }
      if (picked.length >= CURATED_COUNT) break;
    }
    round++;
  }
  // fill the remainder with the best remaining skills
  for (const skill of all) {
    if (picked.length >= CURATED_COUNT) break;
    if (!picked.includes(skill)) picked.push(skill);
  }
  return picked.sort((a, b) => a.category.localeCompare(b.category) || b.stars - a.stars);
}

async function readExisting() {
  try {
    const raw = await fs.readFile(OUTPUT, "utf8");
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function main() {
  log(GITHUB_TOKEN ? "using GITHUB_TOKEN" : "no GITHUB_TOKEN, using public API + seed repos");
  let dataset = [];
  try {
    dataset = await buildDataset();
  } catch (error) {
    log(`pipeline failed: ${error.message}`);
  }

  if (dataset.length === 0) {
    const existing = await readExisting();
    if (existing.length) {
      log(`keeping existing dataset (${existing.length} skills)`);
      return;
    }
    throw new Error("no skills collected and no existing dataset to fall back to");
  }

  await fs.mkdir(path.dirname(OUTPUT), { recursive: true });
  await fs.writeFile(OUTPUT, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
  const categories = new Map();
  for (const skill of dataset) categories.set(skill.category, (categories.get(skill.category) || 0) + 1);
  log(`wrote ${dataset.length} skills to ${path.relative(ROOT, OUTPUT)}`);
  log(
    [...categories.entries()]
      .map(([category, count]) => `${category}: ${count}`)
      .join(" · "),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
