"use client";

import { useId } from "react";
import { updateProgress, useProgress } from "@/lib/progress";

/** "Done" tick for one BuildAlong step, saved with the learner's progress. */
export function DoCheck({ storeKey }: { storeKey: string }) {
  const progress = useProgress();
  const done = Boolean(progress.dos[storeKey]);
  return (
    <label className={`do-check${done ? " is-done" : ""}`}>
      <input
        type="checkbox"
        checked={done}
        onChange={(e) => {
          const value = e.target.checked;
          updateProgress((d) => {
            if (value) d.dos[storeKey] = true;
            else delete d.dos[storeKey];
          });
        }}
      />
      <span>Done</span>
    </label>
  );
}

/** A self-check list whose ticks are saved per lesson. */
export function CheckpointList({ storeKey, items }: { storeKey: string; items: string[] }) {
  const progress = useProgress();
  const ticks = progress.checkpoints[storeKey] ?? [];
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const count = items.filter((_, i) => ticks[i]).length;
  return (
    <>
      <ul className="checkpoint-items">
        {items.map((item, i) => (
          <li key={item}>
            <label htmlFor={`${uid}-${i}`} className={ticks[i] ? "is-done" : undefined}>
              <input
                id={`${uid}-${i}`}
                type="checkbox"
                checked={Boolean(ticks[i])}
                onChange={(e) => {
                  const value = e.target.checked;
                  updateProgress((d) => {
                    const list = items.map((_, j) => Boolean((d.checkpoints[storeKey] ?? [])[j]));
                    list[i] = value;
                    d.checkpoints[storeKey] = list;
                  });
                }}
              />
              <span>{item}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="checkpoint-count label" aria-live="polite">
        {count === items.length ? "All checked. You are ready to move on." : `${count} of ${items.length} checked`}
      </p>
    </>
  );
}
