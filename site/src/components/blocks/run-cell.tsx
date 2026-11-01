"use client";

import { useState } from "react";
import { LuauEditor } from "@/components/luau/luau-editor";
import { RunOutput } from "@/components/luau/run-output";
import { preload, run } from "@/lib/luau/api";
import { composeSource, evaluate, RUN_TIMEOUT_MS, type CellOutcome, type LuauEnv } from "@/lib/luau/check";
import { updateProgress, useProgress, XP_RUN } from "@/lib/progress";

interface RunCellProps {
  lessonRef: string;
  id: string;
  initial: string;
  expect?: string;
  tests?: string;
  env: LuauEnv;
  /** Hidden Luau run in front of the cell (Run's `prelude` prop, already read). */
  prelude?: string;
}

let warmed = false;
/** Starts the worker and the wasm download once, on the first sign the learner will run something. */
function warm() {
  if (warmed) return;
  warmed = true;
  void preload();
}

/**
 * A runnable Luau cell. Code runs in the browser (real Luau 0.746 in a Web
 * Worker, src/lib/luau/). With `expect` or `tests`, a passing run is saved
 * to progress and earns XP once.
 */
export function RunCell({ lessonRef, id, initial, expect, tests, env, prelude }: RunCellProps) {
  const [code, setCode] = useState(initial);
  const [outcome, setOutcome] = useState<CellOutcome | null>(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [earned, setEarned] = useState(false);
  const progress = useProgress();
  const key = `${lessonRef}#${id}`;
  const stored = progress.runs[key];
  const checked = expect !== undefined || Boolean(tests?.trim());

  const onRun = async () => {
    if (running) return;
    setRunning(true);
    try {
      const result = await run(composeSource(code, tests, prelude), { prelude: env === "roblox-lite", timeoutMs: RUN_TIMEOUT_MS });
      const next = evaluate(result, { code, expect, tests, prelude });
      setOutcome(next);
      if (next.passed && !stored) {
        setEarned(true);
        updateProgress((d) => {
          d.runs[key] ??= { passed: true, xp: XP_RUN, at: new Date().toISOString() };
        });
      }
    } finally {
      setRunning(false);
    }
  };

  const reset = () => {
    setCode(initial);
    setOutcome(null);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked; the learner can still select the text.
    }
  };

  return (
    <div className={`run-cell${stored ? " is-passed" : ""}`} data-run={id}>
      <div className="code-bar">
        <span className="label">{env === "roblox-lite" ? "Luau with roblox-lite (not Roblox)" : "Luau"}</span>
        <span className="run-actions">
          {stored ? <span className="ask-xp">Passed, +{stored.xp} XP</span> : null}
          <button type="button" className="text-button" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </button>
        </span>
      </div>
      <LuauEditor value={code} onChange={setCode} onRun={() => void onRun()} onFocus={warm} errorLine={outcome?.error?.line} />
      <div className="run-bar">
        <button type="button" className="button small" onClick={() => void onRun()} onPointerEnter={warm} disabled={running}>
          {running ? "Running" : "Run"}
        </button>
        <button type="button" className="button small quiet" onClick={reset} disabled={running || (code === initial && !outcome)}>
          Reset
        </button>
        <span className="note run-hint">
          <span className="run-shortcut"><kbd>Ctrl</kbd> <kbd>Enter</kbd> runs the cell.</span>
          {checked ? <span>{expect !== undefined && tests ? " Checked against the expected output and tests" : expect !== undefined ? " Checked against the expected output" : " Checked by tests"}</span> : null}
        </span>
      </div>
      <div className="run-output" role="status" aria-live="polite" aria-busy={running}>
        <RunOutput outcome={outcome} expect={expect} hasTests={Boolean(tests?.trim())} xp={earned && outcome?.passed ? XP_RUN : undefined} />
      </div>
    </div>
  );
}
