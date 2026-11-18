"use client";

import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { decodeScenario, encodeScenario, scenarioFromHash } from "../core/codec";

/**
 * Scenario state that starts from the URL hash (`#<key>=<scenario>`) when it holds a valid one,
 * and can write itself back so the address bar is a shareable link.
 */
export function useScenario<S>(key: string, fallback: () => S, sanitize: (raw: unknown) => S | null) {
  const [fromLink] = useState(() => {
    if (typeof window === "undefined") return null;
    const text = scenarioFromHash(window.location.hash, key);
    return text ? sanitize(decodeScenario(text)) : null;
  });
  const [scenario, setScenario] = useState<S>(() => fromLink ?? fallback());
  const [copied, setCopied] = useState(false);

  const copyLink = useCallback(async () => {
    const url = `${window.location.origin}${window.location.pathname}#${key}=${encodeScenario(scenario)}`;
    window.history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the address bar now holds the link */
    }
  }, [key, scenario]);

  return { scenario, setScenario: setScenario as Dispatch<SetStateAction<S>>, fromLink: fromLink !== null, copyLink, copied };
}
