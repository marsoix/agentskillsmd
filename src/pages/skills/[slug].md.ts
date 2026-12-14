import type { APIRoute } from "astro";
import { allSkills, type Skill } from "../../lib/skills";

export function getStaticPaths() {
  return allSkills.map((skill) => ({
    params: { slug: skill.slug },
    props: { skill },
  }));
}

export const GET: APIRoute = ({ props }) => {
  const { skill } = props as { skill: Skill };
  return new Response(`${skill.content}\n`, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `inline; filename="${skill.slug}-SKILL.md"`,
    },
  });
};
