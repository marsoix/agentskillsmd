import rawSkills from "../data/skills.json";
import { CATEGORIES, getCategoryByName } from "./categories";

export interface Skill {
  slug: string;
  name: string;
  description: string;
  repo: string;
  repoUrl: string;
  author: string;
  path: string;
  sourceUrl: string;
  stars: number;
  updatedAt: string;
  agents: string[];
  category: string;
  tags: string[];
  license: string | null;
  content: string;
}

export const AGENTS = ["OpenCode", "Claude Code", "Codex", "Cursor"] as const;
export type Agent = (typeof AGENTS)[number];

export const allSkills = (rawSkills as Skill[])
  .slice()
  .sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name));

export function getSkill(slug: string): Skill | undefined {
  return allSkills.find((skill) => skill.slug === slug);
}

export function getSkillsByCategory(categoryName: string): Skill[] {
  return allSkills.filter((skill) => skill.category === categoryName);
}

export function getSkillsByAgent(agent: string): Skill[] {
  return allSkills.filter((skill) => skill.agents.includes(agent));
}

export function relatedSkills(skill: Skill, limit = 4): Skill[] {
  const sameCategory = allSkills.filter(
    (candidate) => candidate.slug !== skill.slug && candidate.category === skill.category,
  );
  const sameAgent = allSkills.filter(
    (candidate) =>
      candidate.slug !== skill.slug &&
      candidate.category !== skill.category &&
      candidate.agents.some((agent) => skill.agents.includes(agent)),
  );
  return [...sameCategory, ...sameAgent].slice(0, limit);
}

export function categorySlug(categoryName: string): string {
  return getCategoryByName(categoryName)?.slug ?? "all";
}

export function categoryCount(categoryName: string): number {
  return allSkills.filter((skill) => skill.category === categoryName).length;
}

export function formatStars(stars: number): string {
  if (!stars) return "0";
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  })
    .format(stars)
    .replace(/K$/, "k");
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(date);
}

export function agentShort(agent: string): string {
  switch (agent) {
    case "OpenCode":
      return "OC";
    case "Claude Code":
      return "CC";
    case "Codex":
      return "CX";
    case "Cursor":
      return "CU";
    default:
      return agent.slice(0, 2).toUpperCase();
  }
}

export function repoCount(): number {
  return new Set(allSkills.map((skill) => skill.repo)).size;
}

export function categoriesInUse() {
  return CATEGORIES.filter((category) => categoryCount(category.name) > 0);
}

export function lastUpdated(): string {
  const dates = allSkills
    .map((skill) => new Date(skill.updatedAt).getTime())
    .filter((value) => Number.isFinite(value));
  if (!dates.length) return "recently";
  return formatDate(new Date(Math.max(...dates)).toISOString());
}

/** Metadata safe to serialize into the browser (never the full SKILL.md). */
export function toClientSkill(skill: Skill) {
  return {
    slug: skill.slug,
    name: skill.name,
    description: skill.description,
    repo: skill.repo,
    tags: skill.tags,
    agents: skill.agents,
    category: skill.category,
    categorySlug: categorySlug(skill.category),
    stars: skill.stars,
  };
}
