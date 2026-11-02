"use client";

import Link from "next/link";
import { useProgress } from "@/lib/progress";
import type { HomeVersion } from "@/lib/content/home";

/**
 * The game's versions in the order the course reaches them, each with the
 * course hours by then. A version turns gold once you have finished every lesson
 * that builds it.
 */
export function VersionTrack({ versions }: { versions: (HomeVersion & { hours: string })[] }) {
  const progress = useProgress();
  return (
    <ol className="versions">
      {versions.map((v) => {
        const built = v.refs.length > 0 && v.refs.every((r) => progress.completed[r]);
        return (
          <li key={v.tag} className="version" data-built={built ? "" : undefined} data-planned={v.status === "planned" ? "" : undefined}>
            <span className="version-dot" aria-hidden="true" />
            <span className="version-hours label">
              {v.status === "planned" ? "Planned" : v.minutesIn ? `${v.hours} h in` : "Start"}
              {built ? ", built" : ""}
            </span>
            <Link className="version-title" href={`/milestones/#${v.tag}`}>
              {v.title}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
