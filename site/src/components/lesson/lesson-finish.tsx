"use client";

import { useEffect, useRef, useState } from "react";
import { PlotFigure } from "@/components/yard/yard-plan";
import { builtLabel, lessonTicks, moduleBuilt } from "@/lib/position";
import { useProgress } from "@/lib/progress";

export interface FinishModule {
  /** How the site names the module: "Start here", "Module 3". */
  label: string;
  title: string;
  cover: string;
  /** Refs of each curriculum lesson of the module, in order. */
  groups: string[][];
  /** Index of the lesson that just ended. */
  position: number;
  /** This page is the last one of its module. */
  last: boolean;
}

export interface FinishMilestone {
  tag: string;
  title: string;
  href: string;
}

type Phase = "still" | "armed" | "playing";

const reducesMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The module's plot, as the finish panel's picture: one tick per lesson, the
 * one that just ended fills, and on the last lesson of a module (or one that
 * builds a game milestone) the plot is outlined and the beam leaves. The
 * markup is always the end state; the motion is a class that only a learner
 * who just finished the lesson, and has not asked for reduced motion, gets.
 */
export function FinishFigure({ module, milestone, animate }: { module: FinishModule; milestone: boolean; animate: boolean }) {
  const progress = useProgress();
  const ticks = lessonTicks(module.groups, progress);
  const built = moduleBuilt(module.groups, progress);
  const celebrate = (module.last && built) || milestone;
  const done = ticks.filter((s) => s === "done").length;
  const figure = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<Phase>(() => (animate && !reducesMotion() ? "armed" : "still"));

  // Start once the picture is on screen, so the motion is not spent while the page is still scrolling to it.
  useEffect(() => {
    if (phase !== "armed") return;
    const el = figure.current;
    const start = () => setPhase("playing");
    const fallback = window.setTimeout(start, 1600);
    if (!el || typeof IntersectionObserver === "undefined") {
      start();
      return () => window.clearTimeout(fallback);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) start();
      },
      { threshold: 0.45 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.clearTimeout(fallback);
    };
  }, [phase]);

  const caption = built ? `${module.label}, ${module.title}: all ${ticks.length} lessons built` : `${module.label}, ${module.title}: ${done} of ${ticks.length} lessons`;

  return (
    <figure className={`finish-fig${phase === "armed" ? " is-armed" : phase === "playing" ? " is-playing" : ""}`} ref={figure}>
      <PlotFigure cover={module.cover} state={built ? "built" : "started"} celebrate={celebrate} />
      <div className="finish-ticks" role="img" aria-label={builtLabel(ticks)}>
        {ticks.map((state, i) => (
          <span key={i} className={`finish-tick is-${state}${i === module.position && state === "done" ? " is-new" : ""}`}>
            {i === module.position && state === "done" ? <span className="fx-tick" /> : null}
          </span>
        ))}
      </div>
      <figcaption className="label">{caption}</figcaption>
    </figure>
  );
}
