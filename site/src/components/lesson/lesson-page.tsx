import { Fragment } from "react";
import Link from "next/link";
import type { ReadingMode } from "@/components/blocks/context";
import { JsonLd } from "@/components/layout/json-ld";
import { getCitation, getModule, moduleLabel } from "@/lib/content/data";
import { getMilestoneViews, milestoneDownload } from "@/lib/content/milestones";
import { ModuleProgress } from "@/components/progress/module-progress";
import { entriesForToc, getEntry, getModuleEntries, getNeighbours, groupEntries, lessonHref, type CourseEntry, type Lesson } from "@/lib/content/lessons";
import { SITE_NAME, SITE_ORIGIN } from "@/lib/content/paths";
import { renderLesson } from "@/lib/mdx";
import { PROGRESS_KEY } from "@/lib/storage-keys";
import { buildStepFragments, type StepFragments } from "@/lib/content/step-fragments";
import { absolute } from "@/lib/seo";
import { LessonStepper } from "./lesson-stepper";
import { ManualContents } from "./manual-contents";
import { ModeToggle } from "./mode-toggle";
import { ReadingPosition } from "./reading-position";

const KIND_NAME = { concept: "Concept", tool: "Tool", lab: "Lab", project: "Project", manual: "Manual" } as const;

/**
 * Hides inactive steps before first paint, using the link or the saved index.
 * LessonStepper removes this style once it has rendered its own.
 */
function prepaint(lessonRef: string, ids: string[], fragments: StepFragments): string {
  const json = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
  return `(function(){
    var ids=${json(ids)}, fragments=${json(fragments)}, i=0, id="";
    try { id=decodeURIComponent(location.hash.slice(1)); } catch {}
    if (Object.hasOwn(fragments,id)) {
      i=fragments[id];
    } else {
      try {
        var p=JSON.parse(localStorage.getItem(${json(PROGRESS_KEY)})||"null");
        var saved=p?.steps?.[${json(lessonRef)}];
        if (Number.isInteger(saved) && saved>=0) i=saved;
      } catch {}
    }
    var s=document.createElement("style");
    s.id="stepper-prepaint";
    s.textContent=i>=ids.length?".lesson-steps [data-step]{display:none}":'.lesson-steps [data-step]:not([data-step="'+CSS.escape(ids[i])+'"]){display:none}';
    document.head.appendChild(s);
  })();`;
}

export async function LessonPage({ lesson, mode }: { lesson: Lesson; mode: ReadingMode }) {
  const fm = lesson.frontmatter;
  const mod = getModule(lesson.moduleId);
  const content = await renderLesson(lesson, mode);
  const { prev, next } = getNeighbours(lesson.ref);
  const steps = lesson.analysis.steps;
  const fragments = buildStepFragments(lesson.analysis);
  const moduleGroups = groupEntries(getModuleEntries(lesson.moduleId));
  const position = moduleGroups.findIndex((g) => g.entries.some((e) => e.ref === lesson.ref));
  const base = mode === "manual" ? "manual" : "learn";
  // The finish panel draws this module's plot. Its last page, or the last lesson of a tagged game milestone, earns the ring and beam.
  const lastRef = getModuleEntries(lesson.moduleId).filter((e) => !e.extra).at(-1)?.ref;
  const milestone = getMilestoneViews().find((m) => m.status === "tagged" && m.entries.at(-1)?.ref === lesson.ref);
  const blocks = lesson.analysis.blocks;
  const ids = (name: string) => blocks.filter((b) => b.name === name).map((b) => String(b.props.id));
  const cites = lesson.analysis.cites.map((id) => getCitation(id)).filter((c) => c !== undefined);
  const sources = (
    <ol>
      {cites.map((c) => (
        <li key={c.id} id={`cite-${c.id}`}>
          <a href={c.url}>{c.title}</a>. {c.publisher}, checked {c.accessed}.
        </li>
      ))}
    </ol>
  );
  const prereqs = fm.prereqs.map((ref) => getEntry(ref) ?? entriesForToc(ref)[0]).filter((l) => l !== undefined);
  /** Unwritten lessons have no manual; link their stepped page. */
  const hrefFor = (e: CourseEntry) => lessonHref(e.ref, e.meta ? base : "learn");

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: fm.title,
    description: fm.summary,
    url: absolute(lessonHref(lesson.ref)),
    learningResourceType: KIND_NAME[fm.kind],
    timeRequired: `PT${fm.minutes}M`,
    teaches: fm.objectives,
    inLanguage: "en",
    isAccessibleForFree: true,
    license: "https://creativecommons.org/licenses/by/4.0/",
    educationalLevel: "Beginner",
    isPartOf: {
      "@type": "Course",
      name: mod ? `${mod.title} (${SITE_NAME})` : SITE_NAME,
      url: absolute(`/learn/${lesson.moduleId}/`),
    },
    provider: { "@type": "Organization", name: SITE_NAME, url: SITE_ORIGIN },
  };

  return (
    <article
      className={`lesson lesson-${mode}`}
      data-lesson={lesson.ref}
      {...(mode === "manual" ? { "data-pagefind-ignore": "" } : { "data-pagefind-meta": `module:${mod?.title ?? lesson.moduleId}` })}
    >
      <JsonLd data={jsonLd} />
      <ReadingPosition lessonRef={lesson.ref} total={steps.length} />
      <header className="lesson-head">
        <div className="lesson-crumbs">
          <ol className="breadcrumb">
            <li>
              <Link href="/map/">Lessons</Link>
            </li>
            <li>
              <Link href={`/learn/${lesson.moduleId}/`}>{mod?.title ?? lesson.moduleId}</Link>
            </li>
          </ol>
          <p className="lesson-position label">
            <span>
              Lesson {position + 1} of {moduleGroups.length}
            </span>
            <ModuleProgress groups={moduleGroups.map((g) => g.entries.filter((e) => e.meta).map((e) => e.ref))} current={position} />
          </p>
        </div>
        <h1>{fm.title}</h1>
        <p className="lesson-summary">{fm.summary}</p>
        <div className="lesson-meta">
          <p className="label">
            {KIND_NAME[fm.kind]} lesson, about {fm.minutes} minutes, {steps.length} steps
          </p>
          <ModeToggle lessonRef={lesson.ref} current={mode} lessonTitle={fm.title} sections={steps.map(({ id, title }) => ({ id, title }))} />
        </div>
        <div className="lesson-objectives">
          <p className="lesson-objectives-title">By the end you can</p>
          <ul>
            {fm.objectives.map((o) => (
              <li key={o}>{softBreaks(o)}</li>
            ))}
          </ul>
          {prereqs.length ? (
            <p className="note">
              Before this:{" "}
              {prereqs.map((p, i) => (
                <span key={p.ref}>
                  {i ? ", " : ""}
                  <Link href={hrefFor(p)}>{p.title}</Link>
                </span>
              ))}
            </p>
          ) : null}
        </div>
      </header>

      {mode === "manual" ? (
        <div className="manual-layout">
          <ManualContents sections={steps.map(({ id, number, title }) => ({ id, number, title }))} lessonRef={lesson.ref} lessonTitle={fm.title} />
          <div className="manual-body">{content}</div>
        </div>
      ) : (
        <>
          <script dangerouslySetInnerHTML={{ __html: prepaint(lesson.ref, steps.map((s) => s.id), fragments) }} />
          <LessonStepper
            key={lesson.ref}
            lessonRef={lesson.ref}
            title={fm.title}
            fragments={fragments}
            steps={steps.map((s) => ({ id: s.id, title: s.title, asks: blocks.filter((b) => b.name === "Ask" && b.stepId === s.id).map((b) => String(b.props.id)) }))}
            askIds={ids("Ask")}
            challengeIds={ids("Challenge")}
            checkpointIds={ids("Checkpoint")}
            next={next ? { href: lessonHref(next.ref), title: next.title } : undefined}
            finish={{
              objectives: fm.objectives,
              module: {
                label: moduleLabel(lesson.moduleId),
                title: mod?.title ?? lesson.moduleId,
                cover: mod?.cover ?? "baseplate",
                groups: moduleGroups.map((g) => g.entries.filter((e) => e.meta).map((e) => e.ref)),
                position,
                last: lastRef === lesson.ref,
              },
              milestone: milestone ? { tag: milestone.tag, title: milestone.title, href: milestoneDownload(milestone.tag) } : undefined,
            }}
            manualHref={lessonHref(lesson.ref, "manual")}
          >
            {content}
          </LessonStepper>
        </>
      )}

      {mode === "manual" || cites.length ? <footer className="lesson-foot">
        {cites.length ? (
          mode === "manual" ? (
            <section className="sources" aria-labelledby="sources-title">
              <h2 id="sources-title">Sources</h2>
              {sources}
            </section>
          ) : (
            <details className="sources">
              <summary>Sources</summary>
              {sources}
            </details>
          )
        ) : null}
        {mode === "manual" ? (
          <nav className="pager" aria-label="Lessons">
            {prev ? (
              <Link href={hrefFor(prev)} rel="prev">
                <span className="label">Previous</span>
                <span>{prev.title}</span>
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link href={hrefFor(next)} rel="next" className="pager-next">
                <span className="label">{next.meta ? "Next" : "Next (being written)"}</span>
                <span>{next.title}</span>
              </Link>
            ) : (
              <Link href={`/learn/${lesson.moduleId}/`} className="pager-next">
                <span className="label">Module</span>
                <span>Back to {mod?.title ?? "the module"}</span>
              </Link>
            )}
          </nav>
        ) : null}
      </footer> : null}
    </article>
  );
}

/** Long API names in the narrow objectives card break between words (RequestStream|Around|Async), never mid-word. */
function softBreaks(text: string) {
  return text.split(/(\s+)/).map((word, i) =>
    word.length > 16 && /[a-z][A-Z]/.test(word) ? (
      <Fragment key={i}>
        {word.split(/(?<=[a-z])(?=[A-Z])/).map((part, j) => (
          <Fragment key={j}>
            {j ? <wbr /> : null}
            {part}
          </Fragment>
        ))}
      </Fragment>
    ) : (
      word
    ),
  );
}
