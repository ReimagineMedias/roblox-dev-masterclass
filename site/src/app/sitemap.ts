import type { MetadataRoute } from "next";
import { getGlossary, getModules, getTools } from "@/lib/content/data";
import { getChallenges } from "@/lib/content/challenges";
import { getLessonMetas } from "@/lib/content/lessons";
import { absolute } from "@/lib/seo";

export const dynamic = "force-static";

/**
 * Manual pages are left out: their canonical URL is the stepped lesson.
 * Lessons that are still being written are left out too (their pages are noindex).
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["/", "/map/", "/yard/", "/milestones/", "/play/", "/glossary/", "/analogies/", "/tools/", "/practice/", "/practice/review/", "/labs/studio/", "/setup/", "/about/", "/about/trademarks/", "/contribute/"];
  return [
    ...pages.map((p) => ({ url: absolute(p), changeFrequency: "weekly" as const, priority: p === "/" ? 1 : 0.6 })),
    ...getModules().map((m) => ({ url: absolute(`/learn/${m.id}/`), changeFrequency: "weekly" as const, priority: 0.8 })),
    ...getLessonMetas().map((l) => ({ url: absolute(`/learn/${l.ref}/`), changeFrequency: "monthly" as const, priority: 0.9 })),
    ...getChallenges().map((c) => ({ url: absolute(`/practice/${c.id}/`), changeFrequency: "monthly" as const, priority: 0.5 })),
    ...getGlossary().map((t) => ({ url: absolute(`/glossary/${t.id}/`), changeFrequency: "monthly" as const, priority: 0.5 })),
    ...getTools().map((t) => ({ url: absolute(`/tools/${t.id}/`), changeFrequency: "monthly" as const, priority: 0.5 })),
  ];
}
