import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonPage } from "@/components/lesson/lesson-page";
import { getLesson, getLessonMetas, lessonHref } from "@/lib/content/lessons";
import { pageMetadata } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getLessonMetas().map((l) => ({ module: l.moduleId, lesson: l.slug }));
}

type Params = Promise<{ module: string; lesson: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { module, lesson } = await params;
  const l = getLesson(module, lesson);
  if (!l) return {};
  // Same content as the stepped lesson, so the canonical URL points there.
  return pageMetadata({
    title: `${l.frontmatter.title} (manual)`,
    description: l.frontmatter.summary,
    path: lessonHref(l.ref, "manual"),
    canonical: lessonHref(l.ref),
    image: `/og/${l.moduleId}/${l.slug}.png`,
    type: "article",
  });
}

export default async function ManualLessonRoute({ params }: { params: Params }) {
  const { module, lesson } = await params;
  const l = getLesson(module, lesson);
  if (!l) notFound();
  return <LessonPage lesson={l} mode="manual" />;
}
