"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { emptyReview, reviewStateSchema } from "./review";
import { MODE_KEY, PROGRESS_KEY } from "./storage-keys";

/**
 * Learner progress lives in one localStorage record. There are no accounts;
 * export and import move it between browsers. Every storage call is wrapped,
 * because private windows and blocked storage throw.
 */

const askStateSchema = z.object({
  ok: z.boolean(),
  attempts: z.number().int().min(0),
  xp: z.number().int().min(0),
});

const challengeStateSchema = z.object({
  passed: z.boolean(),
  hints: z.number().int().min(0),
  solutionShown: z.boolean(),
  xp: z.number().int().min(0),
  at: z.string().optional(),
  /** Absent means a pass code; "self" means the learner reported completion. */
  via: z.enum(["run", "self"]).optional(),
});

const runStateSchema = z.object({
  passed: z.boolean(),
  xp: z.number().int().min(0),
  at: z.string(),
});

/** XP for the first time a Run cell with expect or tests passes. */
export const XP_RUN = 10;

export const progressSchema = z.object({
  version: z.literal(2),
  /** "module/lesson#askId" -> result */
  asks: z.record(z.string(), askStateSchema),
  /** "module/lesson" -> current step index (steps.length means finished) */
  steps: z.record(z.string(), z.number().int().min(0)),
  /** "module/lesson" -> ISO time the lesson was finished */
  completed: z.record(z.string(), z.string()),
  /** "module/lesson#checkpointId" -> ticked items */
  checkpoints: z.record(z.string(), z.array(z.boolean())),
  /** "module/lesson#doKey" -> done */
  dos: z.record(z.string(), z.boolean()),
  /** challenge id -> state */
  challenges: z.record(z.string(), challengeStateSchema),
  /** "module/lesson#runId" -> a Run cell whose expect or tests passed. Added later, so older exports default to none. */
  runs: z.record(z.string(), runStateSchema).default({}),
  /** Spaced review (Leitner boxes and the practice run). Added later, so older exports default to none. */
  review: reviewStateSchema.default(emptyReview),
  last: z
    .object({
      lesson: z.string(),
      step: z.number().int().min(0),
      title: z.string(),
      stepTitle: z.string(),
      at: z.string(),
    })
    .nullable(),
});

export type Progress = z.infer<typeof progressSchema>;
export type AskState = z.infer<typeof askStateSchema>;
export type ChallengeState = z.infer<typeof challengeStateSchema>;
export type RunState = z.infer<typeof runStateSchema>;

export function emptyProgress(): Progress {
  return { version: 2, asks: {}, steps: {}, completed: {}, checkpoints: {}, dos: {}, challenges: {}, runs: {}, review: emptyReview(), last: null };
}

const EMPTY = emptyProgress();
let current: Progress | null = null;
let rawCache: string | null = null;
const listeners = new Set<() => void>();

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function load(): Progress {
  const raw = readStorage(PROGRESS_KEY);
  if (current && raw === rawCache) return current;
  rawCache = raw;
  if (!raw) {
    current = emptyProgress();
    return current;
  }
  try {
    const parsed = progressSchema.safeParse(JSON.parse(raw));
    current = parsed.success ? parsed.data : emptyProgress();
  } catch {
    current = emptyProgress();
  }
  return current;
}

function emit() {
  for (const fn of listeners) fn();
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (event: StorageEvent) => {
    if (event.key === PROGRESS_KEY) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

export function getProgress(): Progress {
  return typeof window === "undefined" ? EMPTY : load();
}

/** Applies `change` to a copy of the record and saves it. */
export function updateProgress(change: (draft: Progress) => void): void {
  const next: Progress = structuredClone(load());
  change(next);
  current = next;
  const raw = JSON.stringify(next);
  if (writeStorage(PROGRESS_KEY, raw)) rawCache = raw;
  emit();
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, getProgress, () => EMPTY);
}

export function totalXp(p: Progress, lessonRef?: string): number {
  let xp = 0;
  for (const [key, ask] of Object.entries(p.asks)) {
    if (!lessonRef || key.startsWith(`${lessonRef}#`)) xp += ask.xp;
  }
  for (const [key, run] of Object.entries(p.runs)) {
    if (!lessonRef || key.startsWith(`${lessonRef}#`)) xp += run.xp;
  }
  if (!lessonRef) for (const c of Object.values(p.challenges)) xp += c.xp;
  return xp;
}

export function exportProgress(): string {
  return JSON.stringify({ ...load(), exportedAt: new Date().toISOString() }, null, 2);
}

/** Replaces the stored record with an exported file. Returns an error message or null. */
export function importProgress(text: string): string | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return "That file is not JSON. Choose a file saved with Export progress.";
  }
  const parsed = progressSchema.safeParse(data);
  if (!parsed.success) return "That file is not a Beacon Yard progress export (version 2).";
  const raw = JSON.stringify(parsed.data);
  if (!writeStorage(PROGRESS_KEY, raw)) return "This browser blocked storage, so the import was not saved.";
  current = parsed.data;
  rawCache = raw;
  emit();
  return null;
}

export function resetProgress(): void {
  load();
  current = emptyProgress();
  const raw = JSON.stringify(current);
  if (writeStorage(PROGRESS_KEY, raw)) rawCache = raw;
  emit();
}

export type ReadingMode = "learn" | "manual";

export function getMode(): ReadingMode {
  return readStorage(MODE_KEY) === "manual" ? "manual" : "learn";
}

export function setMode(mode: ReadingMode): void {
  writeStorage(MODE_KEY, mode);
  emit();
}

export function useMode(): ReadingMode {
  return useSyncExternalStore(subscribe, getMode, () => "learn");
}
