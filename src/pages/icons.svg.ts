import type { APIRoute } from "astro";
import { ICONS } from "../lib/icons";

export const GET: APIRoute = () => {
  const symbols = Object.entries(ICONS)
    .map(([name, content]) => `<symbol id="icon-${name}" viewBox="0 0 24 24">${content}</symbol>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg">${symbols}</svg>`;
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
};
