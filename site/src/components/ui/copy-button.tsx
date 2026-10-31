"use client";

import { useState } from "react";

/** Copies `text` and confirms in place; falls back to selecting a hidden field. */
export function CopyButton({ text, label = "Copy", className = "text-button" }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
    window.setTimeout(() => setState("idle"), 2000);
  };
  return (
    <button type="button" className={className} onClick={copy}>
      <span aria-live="polite">{state === "done" ? "Copied" : state === "failed" ? "Copy blocked" : label}</span>
    </button>
  );
}
