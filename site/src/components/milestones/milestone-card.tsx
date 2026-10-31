import Link from "next/link";
import { moduleLabel } from "@/lib/content/data";
import { lessonHref } from "@/lib/content/lessons";
import { milestoneCompare, milestoneDownload, milestoneTree, moduleTitle, type MilestoneView } from "@/lib/content/milestones";

interface MilestoneCardProps {
  milestone: MilestoneView;
  /** List the lessons that build it (the /milestones page). */
  lessons?: boolean;
  /** Heading level inside the card. */
  as?: "h2" | "h3";
}

/** One game milestone: what it adds, its size, and where to get it. */
export function MilestoneCard({ milestone: m, lessons = false, as: H = "h3" }: MilestoneCardProps) {
  const tagged = m.status === "tagged";
  return (
    <article className={`milestone-card is-${m.status}`} id={m.tag}>
      <header className="milestone-head">
        <p className="milestone-tag">
          <code>{m.tag}</code>
          <span className={`status-chip${tagged ? " is-tagged" : " is-pending"}`}>{tagged ? "Tagged" : "Planned"}</span>
        </p>
        <H className="milestone-title">{m.title}</H>
      </header>
      <p className="milestone-summary">{m.summary}</p>
      {tagged && m.files !== undefined ? (
        <p className="label milestone-size">
          {m.files} files changed, <span className="diff-add">+{m.added}</span> <span className="diff-del">-{m.removed}</span>
          {m.previous ? ` since ${m.previous}` : ""}
        </p>
      ) : null}
      {m.endsIn ? (
        <p className="note milestone-ends">
          Reached at the end of{" "}
          <Link href={`/learn/${m.endsIn}/`}>
            {moduleLabel(m.endsIn)}, {moduleTitle(m.endsIn)}
          </Link>
          .
        </p>
      ) : null}
      {lessons && m.entries.length ? (
        <details className="milestone-lessons">
          <summary>
            Built in {new Set(m.entries.map((e) => e.toc.id)).size} lesson{new Set(m.entries.map((e) => e.toc.id)).size === 1 ? "" : "s"}
          </summary>
          <ol>
            {m.entries.map((e) => (
              <li key={e.ref}>
                <Link href={lessonHref(e.ref)}>{e.title}</Link>
                {e.meta ? null : <span className="label"> being written</span>}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      <p className="milestone-actions">
        {tagged ? (
          <>
            <a className="button small" href={milestoneDownload(m.tag)}>
              Download .zip
            </a>
            <a className="text-button" href={milestoneTree(m.tag)}>
              Browse the code
            </a>
            <a className="text-button" href={milestoneCompare(m.previous, m.tag)}>
              {m.previous ? "See the diff" : "See the commits"}
            </a>
          </>
        ) : (
          <span className="note">Not tagged yet. It is part of the plan for the game&rsquo;s growth.</span>
        )}
      </p>
    </article>
  );
}
