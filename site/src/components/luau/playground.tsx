"use client";

import { useEffect, useId, useState } from "react";
import { preload, run } from "@/lib/luau/api";
import { evaluate, RUN_TIMEOUT_MS, type CellOutcome, type LuauEnv } from "@/lib/luau/check";
import { EXAMPLES, getExample } from "@/lib/luau/examples";
import { decodeShare, encodeShare } from "@/lib/luau/share";
import { LuauEditor } from "./luau-editor";
import { RunOutput } from "./run-output";

const FIRST = EXAMPLES[0]!;

/** The /play page: a full-height Luau editor, examples, and a link that carries the code. */
export function Playground() {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [exampleId, setExampleId] = useState<string>(FIRST.id);
  const [code, setCode] = useState(FIRST.code);
  const [env, setEnv] = useState<LuauEnv>(FIRST.env);
  const [outcome, setOutcome] = useState<CellOutcome | null>(null);
  const [running, setRunning] = useState(false);
  const [shareNote, setShareNote] = useState("");

  // A shared link opens with its code. Hash only: nothing is sent to a server.
  useEffect(() => {
    void preload();
    const load = () => {
      void decodeShare(window.location.hash).then((shared) => {
        if (!shared) return;
        setCode(shared.code);
        setEnv(shared.env);
        setExampleId("");
        setOutcome(null);
      });
    };
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);

  const onRun = async () => {
    if (running) return;
    setRunning(true);
    try {
      const result = await run(code, { prelude: env === "roblox-lite", timeoutMs: RUN_TIMEOUT_MS });
      setOutcome(evaluate(result, { code }));
    } finally {
      setRunning(false);
    }
  };

  const pick = (id: string) => {
    const ex = getExample(id);
    if (!ex) return;
    setExampleId(id);
    setCode(ex.code);
    setEnv(ex.env);
    setOutcome(null);
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
  };

  const reset = () => {
    const ex = getExample(exampleId);
    if (ex) {
      setCode(ex.code);
      setEnv(ex.env);
    }
    setOutcome(null);
  };

  const share = async () => {
    const hash = await encodeShare(code, env);
    history.replaceState(null, "", `${window.location.pathname}${hash}`);
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setShareNote("Link copied. Anyone who opens it sees this code.");
    } catch {
      setShareNote("The link is in the address bar; copy it from there.");
    }
    window.setTimeout(() => setShareNote(""), 4000);
  };

  return (
    <div className="playground">
      <div className="playground-bar">
        <h1 className="playground-title">Luau playground</h1>
        <label className="playground-field" htmlFor={`${uid}-example`}>
          <span className="label">Example</span>
          <select id={`${uid}-example`} value={exampleId} onChange={(e) => pick(e.target.value)}>
            {exampleId ? null : <option value="">Shared code</option>}
            {EXAMPLES.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title}
                {ex.env === "roblox-lite" ? " (roblox-lite)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="playground-check">
          <input type="checkbox" checked={env === "roblox-lite"} onChange={(e) => setEnv(e.target.checked ? "roblox-lite" : "luau")} />
          <span>roblox-lite prelude</span>
        </label>
        <span className="playground-actions">
          <button type="button" className="button small" onClick={() => void onRun()} disabled={running}>
            {running ? "Running" : "Run"}
          </button>
          <button type="button" className="button small quiet" onClick={reset} disabled={running || !exampleId}>
            Reset
          </button>
          <button type="button" className="button small quiet" onClick={() => void share()}>
            Share
          </button>
        </span>
      </div>
      <p className="playground-share note" role="status" aria-live="polite">
        {shareNote}
      </p>
      <div className="playground-panes">
        <section className="playground-pane playground-code run-cell" aria-label="Code">
          <div className="code-bar">
            <span className="label">{env === "roblox-lite" ? "Luau with roblox-lite (not Roblox)" : "Luau"}</span>
            <span className="note run-hint">
              <kbd>Ctrl</kbd> <kbd>Enter</kbd> runs
            </span>
          </div>
          <LuauEditor value={code} onChange={setCode} onRun={() => void onRun()} errorLine={outcome?.error?.line} fit="fill" />
        </section>
        <section className="playground-pane playground-out" aria-label="Output">
          <div className="code-bar">
            <span className="label">Output</span>
          </div>
          <div className="run-output" role="status" aria-live="polite" aria-busy={running}>
            {outcome ? <RunOutput outcome={outcome} /> : <p className="note">Press Run to see what the code prints.</p>}
          </div>
        </section>
      </div>
      <p className="playground-about note">
        Real Luau 0.746 (the language Roblox uses), running in your browser with a {RUN_TIMEOUT_MS / 1000} second limit. The
        roblox-lite prelude imitates a few engine pieces (task, Vector3, CFrame, Instance, attributes, signals) so lesson
        code runs here; it is not Roblox, and there is no physics, UI or networking.
      </p>
    </div>
  );
}
