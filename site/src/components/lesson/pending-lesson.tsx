import Link from "next/link";
import { getModule, moduleLabel } from "@/lib/content/data";
import { getNeighbours, lessonHref, type CourseEntry } from "@/lib/content/lessons";
import { getLessonMilestone } from "@/lib/content/milestones";

const STATUS = {
  new: "A new lesson for this edition",
  expand: "Expanded from the first edition",
  keep: "Carried over from the first edition",
} as const;

/**
 * The page for a curriculum lesson with no MDX file yet: what it will cover,
 * where it sits, and where to go meanwhile. Left out of the sitemap and
 * marked noindex by its route.
 */
export function PendingLesson({ entry }: { entry: CourseEntry }) {
  const mod = getModule(entry.moduleId);
  const { prev, next } = getNeighbours(entry.ref);
  const milestone = getLessonMilestone(entry);
  const index = mod ? mod.lessons.findIndex((l) => l.id === entry.toc.id) : -1;
  const hrefFor = (e: CourseEntry) => lessonHref(e.ref);

  return (
    <article className="lesson lesson-pending" data-lesson={entry.ref} data-pagefind-ignore>
      <header className="lesson-head">
        <ol className="breadcrumb">
          <li>
            <Link href="/map/">Lessons</Link>
          </li>
          <li>
            <Link href={`/learn/${entry.moduleId}/`}>{mod?.title ?? entry.moduleId}</Link>
          </li>
        </ol>
        <p className="pending-kicker">
          <span className="status-chip is-pending">Being written</span>
          <span className="label">
            {moduleLabel(entry.moduleId)}, lesson {index + 1} of {mod?.lessons.length ?? "?"}. About {entry.minutes} minutes.
          </span>
        </p>
        <h1>{entry.title}</h1>
        <p className="lesson-summary">This lesson is being written. Here is what it will cover, so you can see where it fits.</p>
      </header>

      <div className="pending-body">
        <section className="pending-covers" aria-labelledby="covers-title">
          <p className="lesson-objectives-title" id="covers-title">
            What it will cover
          </p>
          <p>{entry.toc.covers}</p>
          <p className="note">{STATUS[entry.toc.status]}.</p>
        </section>

        {milestone ? (
          <section className="pending-milestone" aria-labelledby="pending-milestone-title">
            <p className="label" id="pending-milestone-title">
              Builds toward
            </p>
            <p>
              <Link href={`/milestones/#${milestone.tag}`}>
                <code>{milestone.tag}</code>
              </Link>{" "}
              {milestone.title}: {milestone.summary}
            </p>
          </section>
        ) : null}

        <section className="pending-meanwhile" aria-labelledby="meanwhile-title">
          <h2 id="meanwhile-title">Meanwhile</h2>
          <ul>
            <li>
              <Link href={`/learn/${entry.moduleId}/`}>The {mod?.title ?? "module"} module</Link> lists which of its lessons are
              ready.
            </li>
            <li>
              <Link href="/play/">The Luau playground</Link> runs Luau in your browser, with examples to change and share.
            </li>
            <li>
              <Link href="/contribute/">Help write it.</Link> Lessons are MDX files in the open repository.
            </li>
          </ul>
        </section>
      </div>

      <footer className="lesson-foot">
        <nav className="pager" aria-label="Lessons">
          {prev ? (
            <Link href={hrefFor(prev)} rel="prev">
              <span className="label">{prev.meta ? "Previous" : "Previous (being written)"}</span>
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
          ) : null}
        </nav>
      </footer>
    </article>
  );
}
