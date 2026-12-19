import manifestRaw from "../data/sandcastle.json";
import editorialRaw from "../data/sandcastle-editorial.json";

export type SandcastleLayer = 1 | 2 | 3;
export type SandcastleKind = "doc" | "skill" | "agent-doc" | "module" | "source";

export interface SandcastleEntry {
  path: string;
  layer: SandcastleLayer;
  kind: SandcastleKind;
  url: string | null;
  title: string;
  description: string | null;
  content?: string;
  excerpt?: string;
  exports?: string[];
  binary?: boolean;
  binaryNote?: string;
  bytes: number;
  lines?: number;
  indexable: boolean;
  page: boolean;
}

export interface SandcastleToc {
  start: string;
  groups: { title: string; pages: string[] }[];
  offMenu: string[];
}

export interface SandcastleManifest {
  source: string;
  generatedAt: string;
  license: string;
  attribution: string;
  docsToc: SandcastleToc | null;
  stats: {
    layer1: number;
    layer2: number;
    layer2Noindex: number;
    layer3Pages: number;
    layer3Listed: number;
    binary: number;
    skipped: number;
  };
  entries: SandcastleEntry[];
}

export interface SandcastleEditorial {
  summary: string;
  whenToUse?: string;
  relatedDocs?: string[];
  relatedSkills?: string[];
  relatedModules?: string[];
}

export const sandcastleManifest = manifestRaw as SandcastleManifest;
export const sandcastleEntries = sandcastleManifest.entries;
export const sandcastlePages = sandcastleEntries.filter(
  (entry): entry is SandcastleEntry & { url: string } => entry.page && Boolean(entry.url),
);
export const sandcastleEditorial = editorialRaw as Record<string, SandcastleEditorial>;

const byPath = new Map(sandcastleEntries.map((entry) => [entry.path, entry]));
const byUrl = new Map(
  sandcastleEntries.filter((entry) => entry.url).map((entry) => [entry.url as string, entry]),
);

export function getSandcastleEntry(path: string): SandcastleEntry | undefined {
  return byPath.get(path);
}

export function getSandcastleEntryByUrl(url: string): SandcastleEntry | undefined {
  return byUrl.get(url);
}

export function sandcastleEditorialFor(entry: SandcastleEntry): SandcastleEditorial | undefined {
  return sandcastleEditorial[entry.path];
}

/**
 * Thin-content guard, mirrored from scripts/sync-sandcastle.mjs: Layer 2 is
 * indexable only with a summary and at least one internal link. Layer 3 never.
 */
export function sandcastleIsIndexable(entry: SandcastleEntry): boolean {
  if (entry.layer === 1) return true;
  if (entry.layer !== 2) return false;
  const editorial = sandcastleEditorialFor(entry);
  const related =
    (editorial?.relatedDocs?.length ?? 0) +
    (editorial?.relatedSkills?.length ?? 0) +
    (editorial?.relatedModules?.length ?? 0);
  return Boolean(editorial?.summary) && related > 0;
}

export interface SandcastleRelatedLink {
  href: string;
  title: string;
  kind: SandcastleKind;
  path: string;
}

export function sandcastleRelatedLinks(entry: SandcastleEntry): SandcastleRelatedLink[] {
  const editorial = sandcastleEditorialFor(entry);
  if (!editorial) return [];
  const paths = [
    ...(editorial.relatedDocs ?? []),
    ...(editorial.relatedModules ?? []),
    ...(editorial.relatedSkills ?? []),
  ];
  return [...new Set(paths)]
    .map((path) => byPath.get(path))
    .filter((target): target is SandcastleEntry & { url: string } => Boolean(target?.url))
    .map((target) => ({ href: target.url, title: target.title, kind: target.kind, path: target.path }));
}

export interface SandcastleDocGroup {
  title: string;
  entries: SandcastleEntry[];
}

/** Learn / Guides / Reference, in the order the source toc.json defines. */
export const sandcastleDocGroups: SandcastleDocGroup[] = (() => {
  const toc = sandcastleManifest.docsToc;
  if (!toc) return [];
  return toc.groups.map((group) => ({
    title: group.title,
    entries: group.pages
      .map((slug) => byPath.get(`docs/guide/${slug}.md`))
      .filter((entry): entry is SandcastleEntry => Boolean(entry)),
  }));
})();

export const sandcastleQuickStart = byPath.get("docs/guide/quick-start.md");

export const sandcastleDocs = sandcastleEntries.filter(
  (entry) => entry.kind === "doc" && entry.page && entry.url,
);
export const sandcastleSkills = sandcastleEntries.filter(
  (entry) => entry.kind === "skill" && entry.page && entry.url,
);
export const sandcastleAgentDocs = sandcastleEntries.filter(
  (entry) => entry.kind === "agent-doc" && entry.page && entry.url,
);
export const sandcastleModules = sandcastleEntries.filter(
  (entry) => entry.kind === "module" && entry.page && entry.url,
);
export const sandcastleSourcePages = sandcastleEntries.filter(
  (entry) => entry.kind === "source" && entry.page && entry.url,
);
export const sandcastleLayer3 = sandcastleEntries.filter((entry) => entry.layer === 3);

/** docs/guide, docs/agents, docs/adr, docs/research */
export function sandcastleDocSection(entry: SandcastleEntry): string {
  const [, section] = entry.path.split("/");
  return section ?? "docs";
}

export function sandcastleSectionLabel(section: string): string {
  switch (section) {
    case "guide":
      return "User guide";
    case "agents":
      return "Contributor docs";
    case "adr":
      return "Architecture decisions";
    case "research":
      return "Research notes";
    default:
      return section;
  }
}

export function sandcastlePageCount(): number {
  return sandcastlePages.length;
}
