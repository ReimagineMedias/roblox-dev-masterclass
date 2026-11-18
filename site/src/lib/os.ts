"use client";

import { useSyncExternalStore } from "react";
import { isOs, type Os } from "./os-names";
import { OS_KEY } from "./storage-keys";

/**
 * The reader's operating system for Platforms blocks: the saved choice, else
 * the one the browser reports. The pre-paint script in theme-script.ts makes
 * the same decision and writes it to <html data-os>, so the first paint
 * already shows the right pane.
 */
const listeners = new Set<() => void>();

export function detectOs(): Os {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  const text = `${(nav as (Navigator & { userAgentData?: { platform?: string } }) | undefined)?.userAgentData?.platform ?? ""} ${nav?.platform ?? ""} ${nav?.userAgent ?? ""}`;
  if (/Mac|iPhone|iPad/i.test(text)) return "macos";
  if (/Linux|X11|CrOS/i.test(text) && !/Android/i.test(text)) return "linux";
  return "windows";
}

function read(): Os {
  try {
    const stored = window.localStorage.getItem(OS_KEY);
    if (isOs(stored)) return stored;
  } catch {
    // Storage blocked: fall through to detection.
  }
  return detectOs();
}

export function setOs(os: Os): void {
  try {
    window.localStorage.setItem(OS_KEY, os);
  } catch {
    // The choice still applies to this page view.
  }
  document.documentElement.setAttribute("data-os", os);
  current = os;
  for (const fn of listeners) fn();
}

let current: Os | null = null;

function snapshot(): Os {
  current ??= read();
  return current;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (event: StorageEvent) => {
    if (event.key === OS_KEY) {
      current = null;
      fn();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** The reader's OS; null while rendering on the server and during hydration. */
export function useOs(): Os | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}
