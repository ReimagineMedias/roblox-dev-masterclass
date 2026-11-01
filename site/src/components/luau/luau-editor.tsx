"use client";

import { useEffect, useId, useRef } from "react";

interface LuauEditorProps {
  value: string;
  onChange: (code: string) => void;
  /** Ctrl+Enter or Cmd+Enter. */
  onRun: () => void;
  /** First focus: a good moment to start loading the runner. */
  onFocus?: () => void;
  /** Line to mark in the gutter (the error's line). */
  errorLine?: number | null;
  /** Grow with the code (lesson cells) or fill the parent (the playground). */
  fit?: "grow" | "fill";
  label?: string;
}

/** A plain textarea with a line-number gutter. No syntax colouring, so typing stays instant on any device. */
export function LuauEditor({ value, onChange, onRun, onFocus, errorLine, fit = "grow", label = "Luau code" }: LuauEditorProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const area = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const lines = value.split("\n").length;

  useEffect(() => {
    const el = area.current;
    if (!el || fit !== "grow") return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, fit]);

  return (
    <div className={`run-editor${fit === "fill" ? " is-fill" : ""}`}>
      <div className="code-ln-col" aria-hidden="true" ref={gutter}>
        {Array.from({ length: lines }, (_, i) => (
          <span key={i} className={errorLine === i + 1 ? "is-error-line" : undefined}>
            {i + 1}
          </span>
        ))}
      </div>
      <label htmlFor={`${uid}-code`} className="visually-hidden">
        {label}
      </label>
      <textarea
        id={`${uid}-code`}
        ref={area}
        value={value}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        aria-invalid={errorLine ? true : undefined}
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => {
          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onRun();
          }
        }}
        rows={Math.max(3, lines)}
      />
    </div>
  );
}
