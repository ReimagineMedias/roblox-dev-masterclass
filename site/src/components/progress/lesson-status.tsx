"use client";

import { useProgress } from "@/lib/progress";

/** "Finished" or "In progress" next to a lesson, from local progress. */
export function LessonStatus({ lessonRef }: { lessonRef: string }) {
  const p = useProgress();
  if (p.completed[lessonRef]) return <span className="status-chip is-done">Finished</span>;
  if ((p.steps[lessonRef] ?? 0) > 0) return <span className="status-chip">In progress</span>;
  return null;
}

/** Passed or open, for a challenge in the practice list. */
export function ChallengeStatus({ id }: { id: string }) {
  const p = useProgress();
  const c = p.challenges[id];
  if (c?.passed) return <span className="status-chip is-done">Passed</span>;
  if (c && (c.hints || c.solutionShown)) return <span className="status-chip">Started</span>;
  return <span className="status-chip is-open">Open</span>;
}
