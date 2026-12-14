export interface Category {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  badgeClass: string;
  dotClass: string;
}

export const CATEGORIES: Category[] = [
  {
    slug: "seo-web",
    name: "SEO & Web",
    tagline: "Sites, design systems and search",
    description:
      "Skills for building and polishing websites: SEO audits, structured data, design systems, UI work, Figma handoff and visual design.",
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/70 dark:bg-sky-950/40 dark:text-sky-300",
    dotClass: "bg-sky-500",
  },
  {
    slug: "coding-refactor",
    name: "Coding & Refactor",
    tagline: "Code, review and architecture",
    description:
      "Skills for writing, reviewing and refactoring code: language guides, testing, debugging, framework patterns, MCP servers and developer tooling.",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/70 dark:bg-violet-950/40 dark:text-violet-300",
    dotClass: "bg-violet-500",
  },
  {
    slug: "automation",
    name: "Automation",
    tagline: "Agents, deploys and workflows",
    description:
      "Skills that automate work: deployments, browser automation, scheduled jobs, cloud infrastructure, communication workflows and agent orchestration.",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  {
    slug: "video-media",
    name: "Video & Media",
    tagline: "Video, motion, audio and images",
    description:
      "Skills for producing media: video rendering, motion design, captions, animated GIFs, audio, image generation and creative direction.",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300",
    dotClass: "bg-rose-500",
  },
  {
    slug: "data-apis",
    name: "Data & APIs",
    tagline: "Documents, data and integrations",
    description:
      "Skills for working with data and APIs: PDF, Word, Excel and PowerPoint files, spreadsheets, databases, analytics and API integrations.",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
  },
];

export function getCategoryByName(name: string): Category | undefined {
  return CATEGORIES.find((category) => category.name === name);
}

export function getCategoryBySlug(slug: string): Category | undefined {
  return CATEGORIES.find((category) => category.slug === slug);
}
