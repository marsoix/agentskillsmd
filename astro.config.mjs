import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";

// Route allowlist written by scripts/sync-sandcastle.mjs. Layer 3 source
// pages (and any thin Layer 2 page) never enter the sitemap.
const sandcastleRoutes = JSON.parse(
  readFileSync(new URL("./src/data/sandcastle-routes.json", import.meta.url), "utf8"),
);
const sandcastleIndexable = new Set(sandcastleRoutes.indexable);

// https://astro.build/config
export default defineConfig({
  site: "https://agentskillsmd.online",
  // 301s for the retired category hubs so indexed URLs keep resolving.
  redirects: {
    "/category/seo-web": "/category/marketing-seo-growth/",
    "/category/coding-refactor": "/category/development-runtimes/",
    "/category/automation": "/category/agents-workflows/",
    "/category/data-apis": "/category/security-docs-productivity/",
  },
  integrations: [
    sitemap({
      filter: (page) => {
        if (page.includes("/404")) return false;
        const pathname = new URL(page).pathname;
        if (pathname.startsWith("/sandcastle/")) return sandcastleIndexable.has(pathname);
        return true;
      },
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
  build: {
    inlineStylesheets: "auto",
  },
});
