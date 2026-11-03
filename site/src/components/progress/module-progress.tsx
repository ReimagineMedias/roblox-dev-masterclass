"use client";

import { useProgress } from "@/lib/progress";

interface ModuleProgressProps {
  /** One list of lesson refs per curriculum lesson (a split lesson has several). */
  groups: string[][];
  /** Index of the lesson being read, drawn as the current tick. */
  current?: number;
  /** Prints "3 of 8 finished" beside the ticks. */
  caption?: boolean;
  className?: string;
}

/** A tick per lesson of a module: gold when every part is finished, outlined when started. */
export function ModuleProgress({ groups, current, caption = false, className }: ModuleProgressProps) {
  const progress = useProgress();
  const states = groups.map((refs) => {
    if (!refs.length) return "none";
    const done = refs.filter((r) => progress.completed[r]).length;
    if (done === refs.length) return "done";
    return refs.some((r) => progress.completed[r] || (progress.steps[r] ?? 0) > 0) ? "started" : "none";
  });
  const done = states.filter((s) => s === "done").length;
  if (!caption && !done && current === undefined && !states.includes("started")) return <span className={`mod-ticks ${className ?? ""}`} aria-hidden="true" data-empty />;
  return (
    <span className={`mod-progress ${className ?? ""}`}>
      <span className="mod-ticks" aria-hidden="true">
        {states.map((s, i) => (
          <span key={i} className={`mod-tick is-${s}${i === current ? " is-current" : ""}`} />
        ))}
      </span>
      {caption ? (
        <span className="label">
          {done} of {groups.length} finished
        </span>
      ) : done ? (
        <span className="visually-hidden">
          {done} of {groups.length} finished
        </span>
      ) : null}
    </span>
  );
}
