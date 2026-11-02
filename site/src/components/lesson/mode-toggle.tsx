"use client";

import Link from "next/link";
import { useEffect } from "react";
import { setMode, updateProgress, useMode, useProgress, type ReadingMode } from "@/lib/progress";

/**
 * Lesson (stepped) or Manual (numbered, everything open). The choice is
 * remembered and used by every lesson link that goes through LessonLink.
 */
function saveLessonStep(lessonRef: string, index: number, title: string, stepTitle: string) {
  updateProgress((draft) => {
    draft.steps[lessonRef] = index;
    draft.last = { lesson: lessonRef, step: index, title, stepTitle, at: new Date().toISOString() };
  });
}

interface SectionLink {
  id: string;
  title: string;
}

export function ModeToggle({ lessonRef, lessonTitle, current, sections }: {
  lessonRef: string;
  lessonTitle: string;
  current: ReadingMode;
  sections: SectionLink[];
}) {
  const { steps } = useProgress();
  const step = sections[Math.min(steps[lessonRef] ?? 0, sections.length - 1)];
  const manualHref = `/manual/${lessonRef}/${current === "learn" && step ? `#${step.id}` : ""}`;
  const resume = () => {
    if (current === "manual") {
      const href = document.querySelector(".manual-toc [aria-current=location]")?.getAttribute("href");
      const index = sections.findIndex(({ id }) => `#${id}` === href);
      const section = sections[index];
      if (section) saveLessonStep(lessonRef, index, lessonTitle, section.title);
    }
    setMode("learn");
  };
  useEffect(() => {
    setMode(current);
  }, [current]);
  return (
    <div className="mode-toggle" role="group" aria-label="Reading mode">
      <Link href={`/learn/${lessonRef}/`} aria-current={current === "learn" ? "page" : undefined} onNavigate={resume}>
        Lesson
      </Link>
      <Link href={manualHref} aria-current={current === "manual" ? "page" : undefined} onNavigate={() => setMode("manual")}>
        Manual
      </Link>
    </div>
  );
}

/** Switch from a manual section without scrolling back to the mode toggle. */
export function ManualStepLink({ lessonRef, lessonTitle, index, section }: {
  lessonRef: string;
  lessonTitle: string;
  index: number;
  section: SectionLink;
}) {
  return (
    <Link href={`/learn/${lessonRef}/#${section.id}`} onNavigate={() => {
      saveLessonStep(lessonRef, index, lessonTitle, section.title);
      setMode("learn");
    }}>
      Open this step in lesson mode
    </Link>
  );
}

/** A link to a lesson in the learner's remembered mode. Renders /learn/ until hydrated. */
export function LessonLink({ lessonRef, className, children }: { lessonRef: string; className?: string; children: React.ReactNode }) {
  const mode = useMode();
  return (
    <Link className={className} href={`/${mode}/${lessonRef}/`}>
      {children}
    </Link>
  );
}
