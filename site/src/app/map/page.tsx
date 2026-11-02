import type { Metadata } from "next";
import Link from "next/link";
import { LessonStatus } from "@/components/progress/lesson-status";
import { ModuleProgress } from "@/components/progress/module-progress";
import { ModuleCover } from "@/components/yard/module-cover";
import { YardPlan } from "@/components/yard/yard-plan";
import { getModules, moduleLabel, moduleNumber } from "@/lib/content/data";
import { getModuleEntries, groupEntries, hoursLabel, moduleMinutes } from "@/lib/content/lessons";
import { getModuleMilestones } from "@/lib/content/milestones";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Lessons",
  description:
    "Every module and lesson of the Beacon Yard course, in order, with how long each takes and what it builds.",
  path: "/map/",
});

export default function MapPage() {
  const modules = getModules().map((m) => ({ ...m, entries: getModuleEntries(m.id), groups: groupEntries(getModuleEntries(m.id)), time: moduleMinutes(m.id), ends: getModuleMilestones(m.id).ends }));
  const plan = modules.map((m) => ({ id: m.id, title: m.title, cover: m.cover, n: moduleNumber(m.id), lessons: m.entries.filter((e) => e.meta).map((e) => e.ref) }));
  const beacon = modules.find((m) => m.cover === "beacon");
  return (
    <div className="page map-page">
      <header className="page-head">
        <h1>All lessons</h1>
        <p className="intro">
          Each square is a module of the course. The lines show the order: every module builds on the one before it. A square fills in as you
          finish its lessons{beacon ? `, and the copper beam rises from the beacon you build in ${moduleLabel(beacon.id).toLowerCase()}` : ""}.
        </p>
      </header>
      <div className="map-plan">
        <YardPlan modules={plan} variant="map" />
        <ul className="map-legend note" aria-label="How to read the plan">
          <li><span className="legend-swatch is-empty" aria-hidden="true" />Not started</li>
          <li><span className="legend-swatch is-started" aria-hidden="true" />Started</li>
          <li><span className="legend-swatch is-built" aria-hidden="true" />All lessons finished</li>
          <li><span className="legend-trace" aria-hidden="true" />Builds on the previous module</li>
        </ul>
      </div>
      <ol className="map-list">
        {modules.map((m) => (
          <li key={m.id} id={m.id}>
            <ModuleCover name={m.cover} n={moduleNumber(m.id)} tag={m.ends.at(-1)?.tag} className="map-cover" />
            <p className="label">{moduleLabel(m.id)}</p>
            <h2>
              <Link href={`/learn/${m.id}/`}>{m.title}</Link>
            </h2>
            <p className="label map-hours">
              {m.groups.length} lessons, {hoursLabel(m.time.minutes)}
            </p>
            <ModuleProgress groups={m.groups.map((g) => g.entries.filter((e) => e.meta).map((e) => e.ref))} caption />
            <p className="note">{m.summary}</p>
            <ul>
              {m.groups.map((g) =>
                g.split ? (
                  <li key={g.toc.id} className={g.written ? undefined : "is-pending"}>
                    {g.title} <span className="label">{g.entries.length} parts</span>
                    <ol className="map-parts">
                      {g.entries.map((e) => (
                        <li key={e.ref}>
                          <Link href={`/learn/${e.ref}/`}>{e.title}</Link> <LessonStatus lessonRef={e.ref} />
                        </li>
                      ))}
                    </ol>
                  </li>
                ) : (
                  <li key={g.toc.id} className={g.written ? undefined : "is-pending"}>
                    <Link href={`/learn/${g.entries[0]!.ref}/`}>{g.entries[0]!.title}</Link>{" "}
                    {g.written ? <LessonStatus lessonRef={g.entries[0]!.ref} /> : <span className="label">being written</span>}
                  </li>
                ),
              )}
            </ul>
            {m.ends.length ? (
              <p className="label map-milestone">
                Ends at{" "}
                {m.ends.map((x, i) => (
                  <span key={x.tag}>
                    {i ? ", " : ""}
                    <Link href={`/milestones/#${x.tag}`}>{x.tag}</Link>
                  </span>
                ))}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
