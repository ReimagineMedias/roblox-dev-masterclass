"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useProgress, type Progress } from "@/lib/progress";
import "./practice.css";

/** A challenge as the hub lists it: plain data from the server. */
export interface ChallengeRow {
  id: string;
  level: 1 | 2 | 3;
  levelName: string;
  title: string;
  lessonTitle: string;
  moduleId: string;
  moduleLabel: string;
  moduleTitle: string;
  start: string;
  kind: "browser" | "studio" | "self";
  kindLabel: string;
}

type LevelFilter = 0 | 1 | 2 | 3;
type KindFilter = "all" | "browser" | "studio" | "self";

function statusOf(p: Progress, id: string): "passed" | "started" | "open" {
  const c = p.challenges[id];
  if (c?.passed) return "passed";
  if (c && (c.hints || c.solutionShown)) return "started";
  return "open";
}

export function ChallengeBrowser({ rows, levelNames }: { rows: ChallengeRow[]; levelNames: Record<number, string> }) {
  const progress = useProgress();
  const [level, setLevel] = useState<LevelFilter>(0);
  const [kind, setKind] = useState<KindFilter>("all");
  const [hideDone, setHideDone] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const started = useMemo(() => {
    const modules = new Set([...Object.keys(progress.steps), ...Object.keys(progress.completed)].map((ref) => ref.split("/")[0]));
    for (const row of rows) {
      if (statusOf(progress, row.id) !== "open") modules.add(row.moduleId);
    }
    return modules;
  }, [progress, rows]);

  const visible = useMemo(
    () =>
      rows.filter(
        (r) =>
          (showAll || started.has(r.moduleId)) &&
          (level === 0 || r.level === level) &&
          (kind === "all" || r.kind === kind) &&
          !(hideDone && statusOf(progress, r.id) === "passed"),
      ),
    [rows, level, kind, hideDone, progress, showAll, started],
  );
  const groups = useMemo(() => {
    const out: { id: string; label: string; title: string; rows: ChallengeRow[] }[] = [];
    for (const r of visible) {
      let g = out[out.length - 1];
      if (!g || g.id !== r.moduleId) {
        g = { id: r.moduleId, label: r.moduleLabel, title: r.moduleTitle, rows: [] };
        out.push(g);
      }
      g.rows.push(r);
    }
    return out;
  }, [visible]);
  const counts = new Map<string, { total: number; passed: number }>();
  let passed = 0;
  for (const row of rows) {
    const count = counts.get(row.moduleId) ?? { total: 0, passed: 0 };
    count.total += 1;
    if (statusOf(progress, row.id) === "passed") {
      count.passed += 1;
      passed += 1;
    }
    counts.set(row.moduleId, count);
  }

  const chip = (label: string, on: boolean, onClick: () => void) => (
    <button type="button" className="filter-chip" aria-pressed={on} onClick={onClick}>
      {label}
    </button>
  );

  return (
    <div className="challenge-browser">
      <p className="practice-tally" aria-live="polite">
        <strong>{passed}</strong> of {rows.length} passed on this browser.
        <span className="note"> {visible.length === rows.length ? "" : `Showing ${visible.length}.`}</span>
      </p>
      <div className="practice-scope" role="group" aria-label="Which modules to show">
        {chip("Modules you have started", !showAll, () => setShowAll(false))}
        {chip(`Show all ${rows.length}`, showAll, () => setShowAll(true))}
      </div>
      <div className="filter-bar" role="group" aria-label="Filter challenges">
        <div className="filter-group" role="group" aria-label="Level">
          {chip("All levels", level === 0, () => setLevel(0))}
          {([1, 2, 3] as const).map((n) => (
            <span key={n}>{chip(`Level ${n}, ${levelNames[n]}`, level === n, () => setLevel(n))}</span>
          ))}
        </div>
        <div className="filter-group" role="group" aria-label="Where it is graded">
          {chip("Anywhere", kind === "all", () => setKind("all"))}
          {chip("In your browser", kind === "browser", () => setKind("browser"))}
          {chip("In Studio", kind === "studio", () => setKind("studio"))}
          {chip("Check it yourself", kind === "self", () => setKind("self"))}
        </div>
        <label className="filter-check">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide the ones I passed
        </label>
      </div>
      {visible.length === 0 ? (
        <p className="practice-empty" role="status">
          {!showAll && started.size === 0
            ? "Start a lesson to see challenges from its module here, or choose Show all."
            : "Nothing matches those filters. Change a filter or choose Show all to see more."}
        </p>
      ) : (
        <div className="practice-groups">
          <nav aria-label="Jump to a module" className="practice-jump">
            {groups.map((g) => (
              <a key={g.id} href={`#mod-${g.id}`} onClick={() => {
                const group = document.getElementById(`mod-${g.id}`);
                if (group instanceof HTMLDetailsElement) group.open = true;
              }}>
                {g.label}
              </a>
            ))}
          </nav>
          {groups.map((g) => (
            <details key={g.id} id={`mod-${g.id}`} className="practice-group">
              <summary>
                <span className="label">{g.label}</span> {g.title}
                <span className="note"> ({counts.get(g.id)?.passed} of {counts.get(g.id)?.total} passed)</span>
              </summary>
              <ul className="challenge-list practice-list">
                {g.rows.map((c) => {
                  const status = statusOf(progress, c.id);
                  return (
                    <li key={c.id} className="challenge-row" data-level={c.level}>
                      <div>
                        <p className="label">
                          <span className="level-pips" aria-hidden="true">
                            {[1, 2, 3].map((n) => (
                              <span key={n} className={n <= c.level ? "on" : undefined} />
                            ))}
                          </span>
                          Level {c.level}, {c.levelName} · {c.kindLabel}
                        </p>
                        <h3>
                          <Link href={`/practice/${c.id}/`}>{c.title}</Link>
                        </h3>
                        <p className="note">
                          {c.lessonTitle}. Start from {c.start}
                        </p>
                      </div>
                      <span className={`status-chip${status === "passed" ? " is-done" : status === "open" ? " is-open" : ""}`}>
                        {status === "passed" ? "Passed" : status === "started" ? "Started" : "Open"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
