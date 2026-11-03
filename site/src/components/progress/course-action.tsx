"use client";

import Link from "next/link";
import { useProgress } from "@/lib/progress";

export function CourseAction({ startHref, menu = false }: { startHref: string; menu?: boolean }) {
  const { last, completed } = useProgress();
  const href = last ? `/learn/${last.lesson}/` : startHref;
  const position = last && completed[last.lesson] && !last.stepTitle ? "complete" : last ? `step\u00a0${last.step + 1}` : "";
  const label = last ? `Continue: ${last.title}, ${position}` : "Start the course";

  if (menu) return <Link href={href}>{label}</Link>;

  return (
    <>
      <Link className="button hero-primary" href={href} title={last ? label : undefined}>
        <span>{label}</span>
      </Link>
      <Link className="button quiet hero-start" href={startHref} data-available={last ? "" : undefined}>
        Start the course
      </Link>
    </>
  );
}
