import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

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
      filter: (page) => !page.includes("/404"),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
  build: {
    inlineStylesheets: "auto",
  },
});
