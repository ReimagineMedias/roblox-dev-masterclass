"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { SimComponentProps } from "./names";
import "./terminal-sandbox.css";
import type { DirNode, Node, Segs } from "./terminal/fs";
import { sameSegs } from "./terminal/fs";
import { evaluate, pickGoal, reached, startDir } from "./terminal/goals";
import { navigateHistory, Shell, type CompleteState, type Entry, type Flavour } from "./terminal/shell";

/**
 * Terminal sandbox: a pretend shell over a pretend Beacon Yard folder, in
 * PowerShell or zsh flavour. All the behaviour lives in ./terminal/*.ts.
 * Presets: "home", "beacon-yard", "git-installed"; "<preset>#<goal id>" picks a goal.
 */
interface Block {
  id: number;
  prompt: string;
  input: string;
  out: Entry[];
}

function initialFlavour(): Flavour {
  if (typeof navigator === "undefined") return "powershell";
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "zsh" : "powershell";
}

function measureColumns(el: HTMLElement | null): number {
  if (!el) return 60;
  const probe = document.createElement("span");
  probe.textContent = "0000000000";
  probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre;font:inherit";
  el.appendChild(probe);
  const w = probe.getBoundingClientRect().width / 10;
  el.removeChild(probe);
  return w > 0 ? Math.max(24, Math.floor(el.clientWidth / w) - 2) : 60;
}

function TreeList({ node, path, cwd }: { node: DirNode; path: Segs; cwd: Segs }) {
  const names = Object.keys(node.children).sort((a, b) => {
    const da = (node.children[a] as Node).kind === "dir";
    const db = (node.children[b] as Node).kind === "dir";
    return Number(db) - Number(da) || a.localeCompare(b, "en", { sensitivity: "base" });
  });
  return (
    <ul>
      {names.map((name) => {
        const child = node.children[name] as Node;
        const here = [...path, name];
        const current = child.kind === "dir" && sameSegs(here, cwd);
        const hidden = name.startsWith(".");
        return (
          <li key={name} className={`${child.kind === "dir" ? "is-dir" : "is-file"}${hidden ? " is-hidden" : ""}${current ? " is-here" : ""}`} aria-current={current ? "location" : undefined}>
            <span className="term-tree-name" title={hidden ? "Hidden: the name starts with a dot" : undefined}>
              {name}
              {child.kind === "dir" ? "/" : ""}
              {current ? <span className="term-here"> you are here</span> : null}
            </span>
            {child.kind === "dir" ? <TreeList node={child} path={here} cwd={cwd} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

export default function TerminalSandbox({ preset, goal, onGoal }: SimComponentProps) {
  const pick = useMemo(() => pickGoal(preset, goal), [preset, goal]);
  const [flavour, setFlavour] = useState<Flavour>(initialFlavour);
  const [shell, setShell] = useState(() => new Shell({ flavour, preset: pick.preset, cwd: startDir(pick.id) }));
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [, bump] = useState(0);
  const histIndex = useRef(0);
  const draft = useRef("");
  const cycle = useRef<CompleteState | null>(null);
  const nextId = useRef(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const goalSent = useRef(false);
  const inputId = useId();

  const steps = evaluate(pick.id, shell);
  const done = reached(steps);
  useEffect(() => {
    if (!done || goalSent.current) return;
    goalSent.current = true;
    try {
      window.localStorage.setItem(`beacon-yard:sim:terminal-sandbox:${pick.id}`, "1");
    } catch {
      /* storage blocked */
    }
    onGoal();
  }, [done, onGoal, pick.id]);

  useEffect(() => {
    const el = screenRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      el.scrollLeft = 0;
    }
  }, [blocks, input]);

  const refresh = () => bump((n) => n + 1);
  const focus = () => inputRef.current?.focus();

  const append = useCallback((prompt: string, line: string, out: Entry[]) => {
    setBlocks((b) => [...b, { id: nextId.current++, prompt, input: line, out }]);
  }, []);

  const submit = (line: string) => {
    const prompt = shell.prompt();
    shell.setColumns(measureColumns(screenRef.current));
    const res = shell.run(line);
    histIndex.current = shell.history.length;
    draft.current = "";
    cycle.current = null;
    if (res.clear) setBlocks([]);
    else append(prompt, line, res.out);
    setNotes(res.notes);
    setInput("");
    refresh();
  };

  const clearScreen = () => {
    setBlocks([]);
    focus();
  };

  const stop = () => {
    const res = shell.interrupt();
    if (res.out.length) append("", "", res.out);
    setNotes([]);
    setInput("");
    refresh();
    focus();
  };

  const walk = (dir: -1 | 1) => {
    const h = shell.history;
    if (histIndex.current === h.length) draft.current = input;
    const next = navigateHistory(h, histIndex.current, dir);
    histIndex.current = next;
    setInput(next === h.length ? draft.current : (h[next] as string));
    cycle.current = null;
  };

  const tab = (): boolean => {
    if (!input) return false;
    const r = shell.complete(input, cycle.current);
    cycle.current = r.state;
    if (r.listing.length) {
      shell.setColumns(measureColumns(screenRef.current));
      append(shell.prompt(), input, [{ kind: "out", text: r.listing.join("  ") }]);
      return true;
    }
    if (r.input === input && !r.state) return false;
    setInput(r.input);
    return true;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      walk(-1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      walk(1);
    } else if (e.key === "Tab" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
      if (tab()) e.preventDefault();
    } else if (e.ctrlKey && (e.key === "c" || e.key === "C")) {
      const el = e.currentTarget;
      if (el.selectionStart !== el.selectionEnd) return;
      e.preventDefault();
      if (shell.running || shell.pending) stop();
      else {
        append(shell.prompt(), `${input}^C`, []);
        setInput("");
      }
    } else if (e.ctrlKey && (e.key === "l" || e.key === "L")) {
      e.preventDefault();
      setBlocks([]);
    }
  };

  const reset = (f: Flavour = flavour) => {
    const fresh = new Shell({ flavour: f, preset: pick.preset, cwd: startDir(pick.id) });
    setShell(fresh);
    setBlocks([]);
    setNotes([]);
    setInput("");
    histIndex.current = 0;
    cycle.current = null;
    focus();
  };

  const chooseFlavour = (f: Flavour) => {
    if (f === flavour) return;
    setFlavour(f);
    shell.setFlavour(f);
    setNotes([f === "zsh" ? "Switched to zsh (macOS). The folders and files are the same; the commands and messages follow zsh." : "Switched to PowerShell (Windows). The folders and files are the same; the commands and messages follow PowerShell."]);
    cycle.current = null;
    refresh();
  };

  const prompt = shell.prompt();

  return (
    <div className="sim-term">
      <div className="term-bar">
        <div className="term-flavour" role="group" aria-label="Shell">
          {(["powershell", "zsh"] as const).map((f) => (
            <button key={f} type="button" className="term-flavour-btn" aria-pressed={flavour === f} onClick={() => chooseFlavour(f)}>
              {f === "powershell" ? "PowerShell (Windows)" : "zsh (macOS)"}
            </button>
          ))}
        </div>
        <button type="button" className="text-button" onClick={() => reset()}>
          Reset the practice computer
        </button>
      </div>
      <div className="term-grid">
        <div className="term-main">
          <div className="term-screen" ref={screenRef} onClick={() => window.getSelection()?.toString() || focus()}>
            <div role="log" aria-label="Terminal output" className="term-log">
              {blocks.length === 0 ? <p className="term-hint">Type a command and press Enter. Tab completes names; the Up arrow brings back earlier commands.</p> : null}
              {blocks.map((b) => (
                <div key={b.id} className="term-block">
                  {b.prompt || b.input ? (
                    <div className="term-line">
                      <span className="term-prompt">{b.prompt}</span> <span className="term-cmd">{b.input}</span>
                    </div>
                  ) : null}
                  {b.out.map((o, i) => (
                    <pre key={i} className={`term-out${o.kind === "err" ? " is-err" : ""}`}>
                      {o.text === "" ? " " : o.text}
                    </pre>
                  ))}
                </div>
              ))}
            </div>
            {shell.running ? (
              <div className="term-line term-running">
                <span className="term-hint">rojo is running. Press Ctrl+C to stop it.</span>
              </div>
            ) : null}
            <form
              className="term-line term-input"
              onSubmit={(e) => {
                e.preventDefault();
                if (shell.running) return;
                submit(input);
              }}
            >
              {shell.running ? null : (
                <label htmlFor={inputId} className="term-prompt">
                  <span className="visually-hidden">Command line. Prompt: </span>
                  {prompt}
                </label>
              )}
              <input
                id={inputId}
                ref={inputRef}
                className="term-field"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  histIndex.current = shell.history.length;
                  cycle.current = null;
                }}
                onKeyDown={onKeyDown}
                aria-label={shell.running ? "Terminal, press Control C to stop the running program" : "Command"}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
              />
            </form>
          </div>
          <div className="term-keys" role="group" aria-label="Keys for touch screens">
            <button type="button" className="term-key" onClick={() => { tab(); focus(); }}>
              Tab
            </button>
            <button type="button" className="term-key" aria-label="Up: previous command" onClick={() => { walk(-1); focus(); }}>
              Up
            </button>
            <button type="button" className="term-key" aria-label="Down: next command" onClick={() => { walk(1); focus(); }}>
              Down
            </button>
            <button type="button" className="term-key" onClick={stop} disabled={!shell.running && !shell.pending}>
              Ctrl+C
            </button>
            <button type="button" className="term-key" onClick={clearScreen}>
              Clear screen
            </button>
          </div>
          <p className="term-notes note" role="status" aria-live="polite">
            {notes.length ? (
              <>
                <span className="term-notes-key">Sandbox note</span> {notes.join(" ")}
              </>
            ) : null}
          </p>
        </div>
        <aside className="term-side" aria-label="Where you are">
          <p className="term-side-title">Current folder</p>
          <p className="term-path" aria-live="polite">
            {shell.fmt(shell.cwd)}
          </p>
          <p className="term-side-title">The practice computer</p>
          <div className="term-tree" role="group" aria-label="Folder tree">
            <ul className="term-tree-root">
              <li className="is-dir">
                <span className="term-tree-name">{shell.ps ? "C:\\" : "/"}</span>
                <TreeList node={shell.root} path={[]} cwd={shell.cwd} />
              </li>
            </ul>
          </div>
          <p className="term-side-title">Goal progress</p>
          <ul className="term-goal" aria-label="Goal steps">
            {steps.map((s) => (
              <li key={s.label} className={s.done ? "is-done" : ""}>
                <span aria-hidden="true">{s.done ? "\u2713" : "\u25CB"}</span> {s.label}
                <span className="visually-hidden">{s.done ? " (done)" : " (not yet)"}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
