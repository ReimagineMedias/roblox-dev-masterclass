import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonPage } from "@/components/lesson/lesson-page";
import { PendingLesson } from "@/components/lesson/pending-lesson";
import { getCourse, getEntry, getLesson, lessonHref } from "@/lib/content/lessons";
import { pageMetadata } from "@/lib/seo";

export const dynamicParams = false;

/** Every curriculum lesson gets a page; unwritten ones show what they will cover. */
export function generateStaticParams() {
  return getCourse().map((e) => ({ module: e.moduleId, lesson: e.slug }));
}

type Params = Promise<{ module: string; lesson: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { module, lesson } = await params;
  const l = getLesson(module, lesson);
  if (!l) {
    const entry = getEntry(`${module}/${lesson}`);
    if (!entry) return {};
    return {
      ...pageMetadata({
        title: `${entry.title} (being written)`,
        description: `Being written: ${entry.toc.covers}`,
        path: lessonHref(entry.ref),
        image: `/og/${module}.png`,
      }),
      robots: { index: false, follow: true },
    };
  }
  return pageMetadata({
    title: l.frontmatter.title,
    description: l.frontmatter.summary,
    path: lessonHref(l.ref),
    image: `/og/${l.moduleId}/${l.slug}.png`,
    type: "article",
  });
}

export default async function LearnLessonRoute({ params }: { params: Params }) {
  const { module, lesson } = await params;
  const l = getLesson(module, lesson);
  if (l) return <LessonPage lesson={l} mode="learn" />;
  const entry = getEntry(`${module}/${lesson}`);
  if (!entry) notFound();
  return <PendingLesson entry={entry} />;
}
