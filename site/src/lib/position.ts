import type { Progress } from "./progress";

/**
 * Where the learner is in the course, as plain functions over the saved
 * progress. One position is shared by Lesson mode and Manual mode: it is
 * `progress.steps[lessonRef]`, written when a step changes in Lesson mode and
 * when the scroll passes a section in Manual mode. The header ticks, the
 * finish panel and the Manual contents all read it through the helpers here.
 */

/** One module of the course: its curriculum lessons, each a list of the refs of its pages (a split lesson has several). */
export interface SpineModule {
  id: string;
  title: string;
  /** "Start here", "Module 3", ... as the rest of the site names it. */
  label: string;
  groups: string[][];
}

export type TickState = "done" | "started" | "none";

type Saved = Pick<Progress, "completed" | "steps">;

/** A lesson is done when every page of it is finished, started when any page was opened past step 1 or finished. */
export function groupState(refs: readonly string[], saved: Saved): TickState {
  if (!refs.length) return "none";
  const finished = refs.filter((ref) => saved.completed[ref]).length;
  if (finished === refs.length) return "done";
  return refs.some((ref) => saved.completed[ref] || (saved.steps[ref] ?? 0) > 0) ? "started" : "none";
}

export function lessonTicks(groups: readonly (readonly string[])[], saved: Saved): TickState[] {
  return groups.map((refs) => groupState(refs, saved));
}

export function moduleBuilt(groups: readonly (readonly string[])[], saved: Saved): boolean {
  return groups.length > 0 && lessonTicks(groups, saved).every((s) => s === "done");
}

export interface Place {
  /** Index of the module in the spine. */
  module: number;
  /** Index of the lesson in its module. */
  lesson: number;
  /** Index of the lesson in the whole course, which is the tick it draws. */
  flat: number;
}

/** Finds a page (any ref of a lesson, including one part of a split lesson) in the course. */
export function locate(spine: readonly SpineModule[], ref: string): Place | undefined {
  let flat = 0;
  for (const [module, m] of spine.entries()) {
    for (const [lesson, refs] of m.groups.entries()) {
      if (refs.includes(ref)) return { module, lesson, flat };
      flat += 1;
    }
  }
  return undefined;
}

/** The lesson ref of a lesson or manual page path ("/learn/m2-luau/oop/" gives "m2-luau/oop"); anything else gives undefined. */
export function refFromPath(pathname: string): string | undefined {
  const match = /^\/(?:learn|manual)\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
  return match ? `${match[1]}/${match[2]}` : undefined;
}

export function lessonCount(spine: readonly SpineModule[]): number {
  return spine.reduce((sum, m) => sum + m.groups.length, 0);
}

export function lessonsDone(spine: readonly SpineModule[], saved: Saved): number {
  return spine.reduce((sum, m) => sum + lessonTicks(m.groups, saved).filter((s) => s === "done").length, 0);
}

/** A saved step as an index into the lesson's steps: `total` means finished, which reads as the last step. */
export function clampStep(step: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(Math.max(Math.trunc(step), 0), total - 1);
}

/** How far through a lesson: the step you are on counts, so the last step is 1. */
export function stepFraction(step: number, total: number): number {
  if (total <= 0) return 0;
  return (clampStep(step, total) + 1) / total;
}

/**
 * Which section of a Manual page the reader is in. `tops` are the sections'
 * distances from the top of the page, `line` is the reading line measured the
 * same way, and `atEnd` is true once the page is scrolled to the bottom (a short
 * last section never reaches the line, but it is where the reader is).
 */
export function stepAtScroll(tops: readonly number[], line: number, atEnd: boolean): number {
  if (!tops.length) return 0;
  if (atEnd) return tops.length - 1;
  let current = 0;
  for (const [i, top] of tops.entries()) if (top <= line) current = i;
  return current;
}

/** "Luau, lesson 3 of 6, step 2 of 5": the text equivalent of the ticks. */
export function readout(spine: readonly SpineModule[], place: Place, step?: number, total?: number): string {
  const m = spine[place.module];
  if (!m) return "";
  const where = `${m.title}, lesson ${place.lesson + 1} of ${m.groups.length}`;
  return total && total > 0 && step !== undefined ? `${where}, step ${clampStep(step, total) + 1} of ${total}` : where;
}

/** "5 of 8 lessons built" for a module's ticks. */
export function builtLabel(ticks: readonly TickState[]): string {
  const done = ticks.filter((s) => s === "done").length;
  return `${done} of ${ticks.length} lessons built`;
}
