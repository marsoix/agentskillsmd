#!/usr/bin/env node
/**
 * Verify internal links and assets in the built site.
 * Run after `npm run build`: node scripts/check-links.mjs
 */
import { promises as fs } from "node:fs";
import path from "node:path";

const DIST = path.resolve("dist");

async function walk(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

async function exists(target) {
  try {
    const stat = await fs.stat(target);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function main() {
  try {
    await fs.access(DIST);
  } catch {
    console.error("dist/ not found. Run `npm run build` first.");
    process.exitCode = 1;
    return;
  }

  const files = await walk(DIST);
  const htmlFiles = files.filter((file) => file.endsWith(".html"));
  const urls = new Map();

  for (const file of htmlFiles) {
    const raw = await fs.readFile(file, "utf8");
    // Code samples can contain attribute-like text (e.g. <Video src="/x.mp4" />);
    // they are not real links, so ignore code blocks.
    const html = raw.replace(/<pre[\s\S]*?<\/pre>/gi, "").replace(/<code[\s\S]*?<\/code>/gi, "");
    for (const match of html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
      const url = match[1];
      if (url.startsWith("//")) continue;
      if (!urls.has(url)) urls.set(url, file);
    }
  }

  const missing = [];
  for (const [url, from] of urls) {
    const clean = url.replace(/\/$/, "");
    const candidates = [
      path.join(DIST, url),
      path.join(DIST, url, "index.html"),
      path.join(DIST, clean),
    ];
    let found = false;
    for (const candidate of candidates) {
      if (await exists(candidate)) {
        found = true;
        break;
      }
    }
    if (!found) missing.push({ url, from: path.relative(DIST, from) });
  }

  console.log(`Checked ${urls.size} internal URLs across ${htmlFiles.length} HTML pages.`);
  if (missing.length) {
    console.error(`Missing ${missing.length} target(s):`);
    for (const item of missing) console.error(`  ${item.url}  (linked from ${item.from})`);
    process.exitCode = 1;
  } else {
    console.log("All internal links and assets resolve.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
