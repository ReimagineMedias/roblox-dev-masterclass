"use client";

import { useState, type ReactNode } from "react";
import "./lab.css";

/** A labelled range input with its value on the right. */
export function Field({ id, label, min, max, step, value, onChange, display }: { id: string; label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; display?: string }) {
  return (
    <div className="lab-field">
      <label className="note" htmlFor={id}>
        {label}
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="label">{display ?? value}</span>
    </div>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="lab-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="lab-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The goal's parts with a done mark each. */
export function Goals({ parts, done }: { parts: string[]; done: boolean[] }) {
  return (
    <ul className="lab-goals" aria-label="Goal steps">
      {parts.map((p, i) => (
        <li key={p}>
          <span className={`lab-mark ${done[i] ? "is-ok" : ""}`}>{done[i] ? "Done" : "To do"}</span>
          <span>{p}</span>
        </li>
      ))}
    </ul>
  );
}

/** Luau for the current state, copyable. */
export function CodeBlock({ title, code, children }: { title: string; code: string; children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <div className="lab-code">
      <div className="lab-code-head">
        <h4 className="note" style={{ margin: 0, fontWeight: 600 }}>
          {title}
        </h4>
        <button type="button" className="text-button" onClick={copy}>
          {copied ? "Copied" : "Copy Luau"}
        </button>
      </div>
      {children}
      <pre tabIndex={0} aria-label={title}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
