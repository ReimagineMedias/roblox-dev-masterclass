import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  courseSchema,
  milestonesSchema,
  type AnalogyEntry,
  type Citation,
  type CourseModule,
  type GlossaryTerm,
  type Milestone,
  type QuizReviewItem,
  type Tool,
} from "../schema";
import { getSiteData } from "./fragments";
import { DATA_ROOT } from "./paths";

function readJson<T extends z.ZodType>(file: string, schema: T): z.infer<T> {
  const full = path.join(DATA_ROOT, file);
  const raw: unknown = JSON.parse(fs.readFileSync(full, "utf8"));
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new Error(`content/data/${file} is invalid:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

const cache = new Map<string, unknown>();
function cached<T>(key: string, load: () => T): T {
  if (!cache.has(key)) cache.set(key, load());
  return cache.get(key) as T;
}

/** The curriculum, in course order. Every module lists its lessons, written or not. */
export function getModules(): CourseModule[] {
  return cached("course", () => readJson("course.json", courseSchema).modules);
}

export function getModule(id: string): CourseModule | undefined {
  return getModules().find((m) => m.id === id);
}

/** The number in a module id: "m-1-before-you-start" is -1, "m4-gameplay" is 4. */
export function moduleNumber(id: string): number {
  const match = /^m(-?\d+)-/.exec(id);
  return match ? Number(match[1]) : 0;
}

/** "Module 4", or "Start here" for the before-you-start module. */
export function moduleLabel(id: string): string {
  const n = moduleNumber(id);
  return n < 0 ? "Start here" : `Module ${n}`;
}

/** The game's milestone tags, built and planned, in tag order. */
export function getMilestones(): Milestone[] {
  return cached("milestones", () => readJson("milestones.json", milestonesSchema).milestones);
}

export function getMilestone(tag: string): Milestone | undefined {
  return getMilestones().find((m) => m.tag === tag);
}

export function getGlossary(): GlossaryTerm[] {
  return cached("glossary", () => [...getSiteData().glossary].sort((a, b) => a.term.localeCompare(b.term)));
}

export function getTerm(id: string): GlossaryTerm | undefined {
  return getGlossary().find((t) => t.id === id);
}

export function getAnalogies(): AnalogyEntry[] {
  return getSiteData().analogies;
}

export function getAnalogy(id: string): AnalogyEntry | undefined {
  return getAnalogies().find((a) => a.id === id);
}

export function getTools(): Tool[] {
  return getSiteData().tools;
}

export function getTool(id: string): Tool | undefined {
  return getTools().find((t) => t.id === id);
}

export function getCitations(): Citation[] {
  return getSiteData().citations;
}

export function getCitation(id: string): Citation | undefined {
  return getCitations().find((c) => c.id === id);
}

/** Review questions from lesson fragments (quizReview). */
export function getQuizReview(): QuizReviewItem[] {
  return getSiteData().quizReview;
}
