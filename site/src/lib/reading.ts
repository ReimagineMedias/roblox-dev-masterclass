"use client";

import { useSyncExternalStore } from "react";

/**
 * Which lesson page is open and how many steps it has, published by the page
 * itself so the header ticks can say "step 2 of 5". The step you are on is not
 * here: it is `progress.steps[ref]`, the one position Lesson and Manual share.
 */
export interface Reading {
  ref: string;
  total: number;
}

let current: Reading | null = null;
const listeners = new Set<() => void>();

export function setReading(next: Reading | null): void {
  if (current?.ref === next?.ref && current?.total === next?.total) return;
  current = next;
  for (const fn of listeners) fn();
}

/** Clears the entry only if it is still the one that page published. */
export function clearReading(ref: string): void {
  if (current?.ref === ref) setReading(null);
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useReading(): Reading | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
