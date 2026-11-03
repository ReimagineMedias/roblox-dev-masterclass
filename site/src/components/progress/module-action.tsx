"use client";

import Link from "next/link";
import { useProgress } from "@/lib/progress";

interface ModuleLesson {
  ref: string;
  title: string;
}

export function ModuleAction({ lessons }: { lessons: ModuleLesson[] }) {
  const { last, steps, completed } = useProgress();
  const first = lessons[0];
  if (!first) return null;

  const started = lessons.some(({ ref }) => steps[ref] !== undefined || completed[ref]);
  const lastInModule = lessons.find(({ ref }) => ref === last?.lesson && !completed[ref]);
  const startedLesson = lessons.findLast(({ ref }) => steps[ref] !== undefined && !completed[ref]);
  const next = lastInModule ?? startedLesson ?? lessons.find(({ ref }) => !completed[ref]);
  const target = next ?? first;
  const label = !started ? "Start lesson 1" : next ? "Continue" : "Revisit lesson 1";

  return <Link className="button" href={`/learn/${target.ref}/`}>{label}: {target.title}</Link>;
}
