export interface Category {
  slug: string;
  name: string;
  tagline: string;
  /** Short description reused as the meta description (keep under ~155 chars). */
  description: string;
  /** 2-3 editorial paragraphs rendered on the category hub page. */
  intro: string[];
  /** Main hubs are highlighted first on the home page and navigation. */
  featured: boolean;
  badgeClass: string;
  dotClass: string;
}

export const CATEGORIES: Category[] = [
  {
    slug: "development-runtimes",
    name: "Development & Runtimes",
    tagline: "Languages, runtimes, APIs, testing and git",
    description:
      "Agent Skills for software development: TypeScript and Bun runtimes, backend APIs, MCP servers, testing, code review, git workflows and debugging.",
    intro: [
      "Agent Skills in this hub turn an AI coding assistant into a disciplined engineer. They cover the day-to-day craft of software development: language and runtime guidance for TypeScript and Bun, API and backend design, testing habits such as test-driven development and E2E suites, code review, git hygiene and debugging workflows that reproduce the failure before touching code.",
      "Because every entry is a plain SKILL.md file, the same instructions travel across tools. Skills such as bun-runtime, ecc-conventions or code-review load on demand: the agent reads the description in the frontmatter, decides it applies to your task, and follows the body as working rules instead of improvising. That is what makes a skill more durable than a chat prompt you paste once and lose.",
      "Start with the entries that match your stack, copy the markdown into your agent's skills folder, and keep the rest bookmarked for review day. If you maintain a team repository, convention skills like coding-standards are a low-effort way to get every contributor — human or agent — building against the same baseline.",
    ],
    featured: true,
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/70 dark:bg-sky-950/40 dark:text-sky-300",
    dotClass: "bg-sky-500",
  },
  {
    slug: "bioinformatics-data-science",
    name: "Bioinformatics & Data Science",
    tagline: "Genomics, scientific Python and data analysis",
    description:
      "Agent Skills for bioinformatics and data science: Biopython, AlphaGenome, AnnData, genomic coordinates, Dask, CELLxGENE and reproducible research.",
    intro: [
      "Scientific work has its own failure modes: wrong genome builds, coordinate systems off by one, statistical shortcuts that do not survive review. The skills in this hub encode the careful parts of the pipeline — sequence handling with Biopython, variant interpretation with AlphaGenome, single-cell matrices with AnnData, interval arithmetic with genomic-coordinates — as reusable instructions your assistant can follow step by step.",
      "The collection leans on established Python tooling instead of reinventing it: Dask for out-of-memory dataframes, DataLad for versioned datasets, reproducible RNA-seq preparation, and CZ CELLxGENE Census queries for atlas-scale single-cell data. Each skill file documents its inputs, conventions and caveats, which is exactly the context a generalist coding agent is usually missing.",
      "If your research group is adopting AI assistants, pinning these skills in the repository is a cheap reproducibility win: the analysis steps your team actually uses become explicit, versionable markdown instead of tribal knowledge that lives in one person's head.",
    ],
    featured: true,
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
  },
  {
    slug: "marketing-seo-growth",
    name: "Marketing, SEO & Growth",
    tagline: "SEO, ads, content and revenue growth",
    description:
      "Agent Skills for marketing and SEO: link building, paid ads, competitive analysis, programmatic SEO, RevOps, community and lifecycle campaigns.",
    intro: [
      "Growth work is mostly judgment under uncertainty: which channel to bet on, what to test, when a number is lying to you. The skills in this hub give an AI assistant a working memory for that judgment — from technical SEO (seo-audit, programmatic-seo, schema markup) to link building, competitive platform analysis, paid ads across Google and Meta, and lifecycle campaigns that run on a cadence.",
      "These files read less like generic advice and more like senior-operator playbooks. competitive-platform-analysis forces a scoping pass before any benchmark; revops aligns marketing with the sales hand-off; community-marketing and content-strategy turn one-off posts into compounding programs. Ask the agent for a decision and you get the trade-offs, not just a draft.",
      "Copy the skills that match your funnel stage into your assistant's skills folder and reference them by name in your requests. Because they are plain markdown, you can edit the playbooks to encode your own pricing, audience and brand rules — then every campaign the agent drafts starts from your defaults instead of generic templates.",
    ],
    featured: true,
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  {
    slug: "security-docs-productivity",
    name: "Security, Docs & Productivity",
    tagline: "Secure code, documentation and team communication",
    description:
      "Agent Skills for security reviews, API security, secrets management, document files (PDF, DOCX, XLSX), docs authoring and internal communications.",
    intro: [
      "This hub collects the skills that keep work trustworthy: security reviews that check authentication, input handling and secrets before code ships (security-review, api-security-best-practices), documentation standards like perfect-docs, and the small daily artifacts — internal comms, PDFs, spreadsheets, Word and PowerPoint files — that agents handle far better with explicit rules.",
      "The security entries are built as checklists and patterns rather than vague advice, so an agent can walk a diff, flag risky changes and explain the reasoning behind each finding. The documentation skills encode the structure of a good doc set — quick starts, guides, reference — so the assistant writes for readers instead of dumping everything into one endless page.",
      "If you review pull requests or maintain docs for a team, these are good first skills to install: they change the default behavior of your assistant exactly where mistakes are expensive and consistency matters most.",
    ],
    featured: true,
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300",
    dotClass: "bg-rose-500",
  },
  {
    slug: "agents-workflows",
    name: "Agents & Workflows",
    tagline: "Planning, orchestration and agent memory",
    description:
      "Agent Skills for planning, hand-offs, subagents, evaluation, persistent memory and multi-agent orchestration with Claude Code, OpenCode and Codex.",
    intro: [
      "Some skills are not about code or content — they are about how an AI assistant works. This hub covers planning and hand-offs (wayfinder, writing-plans), subagent orchestration, session memory with claude-mem, evaluation harnesses for judging agent output, and the verification habits that stop an agent from claiming success before the tests pass.",
      "These files are the closest thing to configuration for your agent's behavior. Install them once and requests like “make a plan” or “verify before you commit” stop being chat instructions and become repeatable workflows with defined steps, checkpoints and artifacts you can audit later.",
    ],
    featured: false,
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/70 dark:bg-violet-950/40 dark:text-violet-300",
    dotClass: "bg-violet-500",
  },
  {
    slug: "video-media",
    name: "Video & Media",
    tagline: "Video, motion, images and creative artifacts",
    description:
      "Agent Skills for video and media: HyperFrames motion, video editing, captions, image generation, presentations and visual design for launch content.",
    intro: [
      "Media production is where agents shine at busywork: cutting a changelog into a launch video, generating captions that match the motion, sampling a proven style for a new episode. This hub indexes the HyperFrames ecosystem end to end — scene doctrine, seams, camera moves, title techniques — alongside general video editing, image generation and presentation builds.",
      "The skills describe render-correct rules rather than vibes: when captions drop versus ride a rail, how scene-to-scene seams stay clean, which template fits a launch versus an explainer. Point your assistant at the file for the technique you need and it applies the constraints instead of rediscovering them mid-render.",
    ],
    featured: false,
    badgeClass:
      "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700 dark:border-fuchsia-900/70 dark:bg-fuchsia-950/40 dark:text-fuchsia-300",
    dotClass: "bg-fuchsia-500",
  },
];

export function getCategoryByName(name: string): Category | undefined {
  return CATEGORIES.find((category) => category.name === name);
}

export function getCategoryBySlug(slug: string): Category | undefined {
  return CATEGORIES.find((category) => category.slug === slug);
}

export const FEATURED_CATEGORIES = CATEGORIES.filter((category) => category.featured);
