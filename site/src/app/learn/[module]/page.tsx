import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/layout/json-ld";
import { MilestoneCard } from "@/components/milestones/milestone-card";
import { LessonLink } from "@/components/lesson/mode-toggle";
import { LessonStatus } from "@/components/progress/lesson-status";
import { ModuleAction } from "@/components/progress/module-action";
import { ModuleProgress } from "@/components/progress/module-progress";
import { ModuleCover } from "@/components/yard/module-cover";
import { getModule, getModules, moduleLabel, moduleNumber } from "@/lib/content/data";
import { getLesson, getModuleEntries, groupEntries, hoursLabel, moduleMinutes, type CourseEntry } from "@/lib/content/lessons";
import { getModuleMilestones } from "@/lib/content/milestones";
import { SITE_NAME, SITE_ORIGIN } from "@/lib/content/paths";
import { absolute, pageMetadata } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getModules().map((m) => ({ module: m.id }));
}

type Params = Promise<{ module: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { module } = await params;
  const m = getModule(module);
  if (!m) return {};
  return pageMetadata({
    title: `${m.title}: Roblox development module`,
    description: m.summary,
    path: `/learn/${m.id}/`,
    image: `/og/${m.id}.png`,
  });
}

const KIND = { concept: "Concept", tool: "Tool", lab: "Lab", project: "Project", manual: "Manual" } as const;

/** One row of the lesson list: a lesson, or one part of a split lesson. */
function LessonRow({ entry: e, label }: { entry: CourseEntry; label: string }) {
  const row = (
    <>
      <span className="lesson-row-n label">{label}</span>
      <span className="lesson-row-main">
        <span className="lesson-row-title">{e.title}</span>
        <span className="note">{e.meta ? e.meta.frontmatter.summary : e.toc.covers}</span>
      </span>
      <span className="lesson-row-meta label">
        {e.meta ? `${KIND[e.meta.frontmatter.kind]}, ${e.minutes} min` : `${e.minutes} min`}
        {e.meta ? <LessonStatus lessonRef={e.ref} /> : <span className="status-chip is-pending">Being written</span>}
      </span>
    </>
  );
  return e.meta ? (
    <LessonLink lessonRef={e.ref} className="lesson-row">
      {row}
    </LessonLink>
  ) : (
    <Link href={`/learn/${e.ref}/`} className="lesson-row">
      {row}
    </Link>
  );
}

export default async function ModulePage({ params }: { params: Params }) {
  const { module } = await params;
  const m = getModule(module);
  if (!m) notFound();
  const modules = getModules();
  const index = modules.findIndex((x) => x.id === m.id);
  const entries = getModuleEntries(m.id);
  const groups = groupEntries(entries);
  const written = entries.filter((e) => e.meta);
  const writtenGroups = groups.filter((g) => g.written);
  const { minutes, estimated } = moduleMinutes(m.id);
  const activity = written.flatMap((e) => getLesson(e.moduleId, e.slug)?.analysis.blocks ?? []);
  const runs = activity.filter((block) => block.name === "Run").length;
  const questions = activity.filter((block) => block.name === "Ask").length;
  const { ends, continues } = getModuleMilestones(m.id);
  const prev = modules[index - 1];
  const next = modules[index + 1];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: `${m.title} (${SITE_NAME})`,
    description: m.summary,
    url: absolute(`/learn/${m.id}/`),
    inLanguage: "en",
    isAccessibleForFree: true,
    provider: { "@type": "Organization", name: SITE_NAME, url: SITE_ORIGIN },
    hasCourseInstance: { "@type": "CourseInstance", courseMode: "Online", courseWorkload: `PT${minutes}M` },
    hasPart: written.map((e) => ({ "@type": "LearningResource", name: e.title, url: absolute(`/learn/${e.ref}/`) })),
  };

  return (
    <div className="page module-page">
      <JsonLd data={jsonLd} />
      <header className="module-hero">
        <div>
          <ol className="breadcrumb">
            <li>
              <Link href="/map/">Lessons</Link>
            </li>
          </ol>
          <p className="label">{moduleLabel(m.id)}</p>
          <h1>{m.title}</h1>
          <p className="intro">{m.summary}</p>
          <ModuleAction lessons={written.map(({ ref, title }) => ({ ref, title }))} />
          <dl className="module-facts">
            <div>
              <dt>Lessons</dt>
              <dd>{groups.length}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{hoursLabel(minutes).replace("about ", "")}</dd>
            </div>
            <div>
              <dt>Practice</dt>
              <dd>{runs} code {runs === 1 ? "cell" : "cells"}, {questions} {questions === 1 ? "question" : "questions"}</dd>
            </div>
            {ends.length ? (
              <div>
                <dt>You finish with</dt>
                {ends.map((milestone) => (
                  <dd key={milestone.tag}>{milestone.title} <code className="note">{milestone.tag}</code></dd>
                ))}
              </div>
            ) : null}
          </dl>
          {writtenGroups.length < groups.length ? (
            <p className="note module-hours">
              {writtenGroups.length} of {groups.length} lessons are ready.
              {estimated ? " Times for upcoming lessons are estimates." : ""}
            </p>
          ) : null}
          <ModuleProgress groups={groups.map((g) => g.entries.filter((e) => e.meta).map((e) => e.ref))} caption />
        </div>
        <ModuleCover name={m.cover} n={moduleNumber(m.id)} tag={ends.at(-1)?.tag} className="module-cover" />
      </header>

      <section aria-labelledby="lessons-title" className="module-lessons">
        <h2 id="lessons-title">Lessons</h2>
        <ol className="lesson-list">
          {groups.map((g, i) => (
            <li key={g.toc.id} className={g.written ? undefined : "is-pending"}>
              {g.split ? (
                <div className="lesson-group">
                  <p className="lesson-group-head">
                    <span className="lesson-row-n label">{i + 1}</span>
                    <span className="lesson-row-title">{g.title}</span>
                    <span className="lesson-row-meta label">
                      {g.entries.length} parts, {g.minutes} min
                    </span>
                  </p>
                  <ol className="lesson-parts">
                    {g.entries.map((e) => (
                      <li key={e.ref}>
                        <LessonRow entry={e} label={`Part ${e.part}`} />
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <LessonRow entry={g.entries[0]!} label={String(i + 1)} />
              )}
            </li>
          ))}
        </ol>
      </section>

      {ends.length || continues.length ? (
        <section className="module-milestones" aria-labelledby="milestone-title">
          <h2 id="milestone-title">{ends.length ? "The game at the end of this module" : "Game versions in progress"}</h2>
          {ends.length ? (
            <div className="milestone-cards">
              {ends.map((x) => (
                <MilestoneCard key={x.tag} milestone={x} />
              ))}
            </div>
          ) : null}
          {continues.length ? (
            <p className="note module-continues">
              Also works on{" "}
              {continues.map((x, i) => (
                <span key={x.tag}>
                  {i ? ", " : ""}
                  <Link href={`/milestones/#${x.tag}`}>
                    <code>{x.tag}</code>
                  </Link>
                </span>
              ))}
              , which {continues.length > 1 ? "finish" : "finishes"} in a later module.
            </p>
          ) : null}
        </section>
      ) : null}

      <nav className="pager" aria-label="Modules">
        {prev ? (
          <Link href={`/learn/${prev.id}/`} rel="prev">
            <span className="label">Previous module</span>
            <span>{prev.title}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`/learn/${next.id}/`} rel="next" className="pager-next">
            <span className="label">Next module</span>
            <span>{next.title}</span>
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
