"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { diffLines, splitLines } from "./git/diff";
import { evaluate, pickGoal, reached } from "./git/goals";
import { FILE, createSandbox, setValue } from "./git/presets";
import { short, type Entry } from "./git/sandbox";
import { GraphView } from "./git-graph-view";
import "./git-graph.css";
import type { SimComponentProps } from "./names";

/**
 * Git graph sandbox: a pretend repository with an editor, the three places a
 * file lives (working folder, staging area, commits), the live commit graph
 * and a terminal. All the behaviour lives in ./git/*.ts.
 * Presets: "empty", "three-commits", "two-branches", "fresh"; "<preset>#<goal id>" picks a goal.
 */
interface Block {
  id: number;
  prompt: string;
  input: string;
  out: Entry[];
}

/** Line numbers (0-based) of `text` that differ from `other`. */
function changedLines(text: string | undefined, other: string | undefined): Set<number> {
  const a = splitLines(text ?? "");
  if (text === undefined) return new Set();
  if (other === undefined) return new Set(a.map((_, i) => i));
  const changed = new Set<number>();
  let i = 0;
  for (const op of diffLines(splitLines(other), a)) {
    if (op.t === "+") changed.add(i++);
    else if (op.t === " ") i++;
  }
  return changed;
}

function FileCard({ title, hint, text, other, meta, mark }: { title: string; hint: string; text: string | undefined; other: string | undefined; meta: string; mark: boolean }) {
  const lines = splitLines(text ?? "");
  const changed = mark ? changedLines(text, other) : new Set<number>();
  return (
    <section className="gg-card" aria-label={title}>
      <h4>{title}</h4>
      <p className="note gg-card-hint">{hint}</p>
      <p className="label gg-card-meta">{meta}</p>
      {text === undefined ? (
        <p className="note gg-card-none">Nothing here yet.</p>
      ) : (
        <pre className="gg-code" tabIndex={0} aria-label={`${title}: file contents`}>
          {lines.map((l, i) => (
            <span key={i} className={changed.has(i) ? "is-changed" : undefined}>
              {l === "" ? " " : l}
              {"\n"}
            </span>
          ))}
        </pre>
      )}
    </section>
  );
}

export default function GitGraph({ preset, goal, onGoal }: SimComponentProps) {
  const pick = useMemo(() => pickGoal(preset, goal), [preset, goal]);
  const [sandbox, setSandbox] = useState(() => createSandbox(pick.preset));
  const [version, setVersion] = useState(0);
  const [file, setFile] = useState(FILE);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [options, setOptions] = useState<string[]>([]);
  const histIndex = useRef(0);
  const draft = useRef("");
  const nextId = useRef(1);
  const screenRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const goalSent = useRef(false);
  const inputId = useId();
  const refresh = () => setVersion((n) => n + 1);

  const steps = evaluate(pick.id, sandbox);
  const done = reached(steps);
  useEffect(() => {
    if (!done || goalSent.current) return;
    goalSent.current = true;
    try {
      window.localStorage.setItem(`beacon-yard:sim:git-graph:${pick.id}`, "1");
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
  }, [blocks]);

  const repo = sandbox.repo;
  const files = Object.keys(repo.work).sort();
  const shown = files.includes(file) ? file : (files[0] ?? FILE);
  const text = repo.work[shown];
  const indexText = repo.index[shown];
  const headText = sandbox.headTree()[shown];
  const branch = sandbox.branchName;
  const prompt = `practice (${branch ?? short(sandbox.headId ?? "HEAD")}) %`;
  const stagedSame = text === indexText;
  const indexSame = indexText === headText;

  const submit = (line: string) => {
    const res = sandbox.run(line);
    if (res.clear) setBlocks([]);
    else if (line.trim()) setBlocks((b) => [...b, { id: nextId.current++, prompt, input: line, out: res.out }]);
    if (line.trim()) setLines((l) => [...l, line]);
    histIndex.current = lines.length + (line.trim() ? 1 : 0);
    draft.current = "";
    setNotes(res.notes);
    setOptions([]);
    setInput("");
    refresh();
  };

  const walk = (dir: -1 | 1) => {
    if (histIndex.current === lines.length) draft.current = input;
    const next = Math.min(lines.length, Math.max(0, histIndex.current + dir));
    histIndex.current = next;
    setInput(next === lines.length ? draft.current : (lines[next] as string));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      walk(-1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      walk(1);
    } else if (e.key === "Tab" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && input) {
      const r = sandbox.complete(input);
      if (r.input !== input || r.options.length) {
        e.preventDefault();
        setInput(r.input);
        setOptions(r.options);
      }
    } else if (e.ctrlKey && (e.key === "c" || e.key === "C") && e.currentTarget.selectionStart === e.currentTarget.selectionEnd) {
      e.preventDefault();
      setBlocks((b) => [...b, { id: nextId.current++, prompt, input: `${input}^C`, out: [] }]);
      setInput("");
    } else if (e.ctrlKey && (e.key === "l" || e.key === "L")) {
      e.preventDefault();
      setBlocks([]);
    }
  };

  const reset = () => {
    setSandbox(createSandbox(pick.preset));
    setBlocks([]);
    setNotes([]);
    setInput("");
    setLines([]);
    setOptions([]);
    setFile(FILE);
    histIndex.current = 0;
    inputRef.current?.focus();
  };

  const edit = (value: string) => {
    sandbox.setWork(shown, value);
    refresh();
  };

  const stepper = (key: string, delta: number) => {
    const current = repo.work[FILE];
    if (current === undefined) return;
    const m = new RegExp(`^\\t${key} = (-?\\d+(?:\\.\\d+)?)`, "m").exec(current);
    if (!m) return;
    sandbox.setWork(FILE, setValue(current, key, Math.round((Number(m[1]) + delta) * 100) / 100));
    refresh();
  };

  const values = [...(repo.work[FILE] ?? "").matchAll(/^\t([A-Z_]+) = (-?\d+(?:\.\d+)?),?$/gm)].map((m) => ({ key: m[1] as string, value: m[2] as string }));
  const conflict = repo.merge?.conflicts.length ? repo.merge : null;
  const metaWork = text === undefined ? "No such file" : stagedSame ? "Same as the staging area" : `${changedLines(text, indexText).size} line(s) differ from the staging area`;
  const metaIndex = indexText === undefined ? "Not staged" : indexSame ? "Same as the last commit" : headText === undefined ? "New: not in a commit yet" : `${changedLines(indexText, headText).size} line(s) differ from the last commit`;
  const metaHead = headText === undefined ? "Not in any commit yet" : `Saved in ${short(sandbox.headId ?? "")}`;

  return (
    <div className="sim-git">
      <div className="gg-bar">
        <p className="note" role="status">
          {branch ? (
            <>
              On branch <strong>{branch}</strong>
            </>
          ) : (
            <>Detached HEAD at {short(sandbox.headId ?? "")}</>
          )}
          {repo.init ? "" : ". Not a repository yet: run git init."}
          {conflict ? ". Merge conflict: fix the file, git add it, then git commit." : ""}
        </p>
        <button type="button" className="text-button" onClick={reset}>
          Reset the practice repository
        </button>
      </div>
      <div className="gg-layout">
        <section className="gg-editor" aria-label="Editor">
          <h4>Editor</h4>
          <div className="gg-tabs" role="tablist" aria-label="Files in the working folder">
            {files.map((f) => (
              <button key={f} type="button" role="tab" aria-selected={f === shown} className="gg-tab" onClick={() => setFile(f)}>
                {f}
              </button>
            ))}
          </div>
          <textarea
            className="gg-textarea"
            aria-label={`Edit ${shown}`}
            value={text ?? ""}
            onChange={(e) => edit(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            rows={13}
            disabled={text === undefined}
          />
          {shown === FILE && values.length ? (
            <details className="gg-quick">
              <summary>Quick edit: change a number with + and -</summary>
              <ul>
                {values.map((v) => (
                  <li key={v.key}>
                    <span className="label">{v.key}</span>
                    <span className="gg-quick-ctl">
                      <button type="button" className="gg-step" aria-label={`Decrease ${v.key}`} onClick={() => stepper(v.key, -1)}>
                        {"−"}
                      </button>
                      <output aria-label={`${v.key} value`}>{v.value}</output>
                      <button type="button" className="gg-step" aria-label={`Increase ${v.key}`} onClick={() => stepper(v.key, 1)}>
                        +
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
        <div className="gg-areas" role="group" aria-label={`Where ${shown} lives`}>
          <FileCard title="Working folder" hint="Your file as you edit it." text={text} other={indexText} meta={metaWork} mark />
          <FileCard title="Staging area" hint="What the next commit will hold (git add)." text={indexText} other={headText} meta={metaIndex} mark />
          <FileCard title="Commits" hint="The saved history (git commit)." text={headText} other={undefined} meta={metaHead} mark={false} />
        </div>
        <section className="gg-term" aria-label="Terminal">
          <div className="gg-screen" ref={screenRef} onClick={() => window.getSelection()?.toString() || inputRef.current?.focus()}>
            <div role="log" aria-label="Terminal output">
              {blocks.length === 0 ? <p className="gg-hint">Type git commands here. Try git status. Tab completes, the Up arrow repeats.</p> : null}
              {blocks.map((b) => (
                <div key={b.id} className="gg-block">
                  <div className="gg-line">
                    <span className="gg-prompt">{b.prompt}</span> <span>{b.input}</span>
                  </div>
                  {b.out.map((o, i) => (
                    <pre key={i} className={`gg-out${o.kind === "err" ? " is-err" : ""}`}>
                      {o.text === "" ? " " : o.text}
                    </pre>
                  ))}
                </div>
              ))}
            </div>
            <form
              className="gg-line gg-input"
              onSubmit={(e) => {
                e.preventDefault();
                submit(input);
              }}
            >
              <label htmlFor={inputId} className="gg-prompt">
                <span className="visually-hidden">Command line. Prompt: </span>
                {prompt}
              </label>
              <input
                id={inputId}
                ref={inputRef}
                className="gg-field"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  histIndex.current = lines.length;
                }}
                onKeyDown={onKeyDown}
                aria-label="Command"
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
              />
            </form>
          </div>
          <p className="note gg-options" aria-live="polite">
            {options.length ? `Matches: ${options.join("  ")}` : ""}
          </p>
          <p className="note gg-notes" role="status" aria-live="polite">
            {notes.length ? (
              <>
                <span className="gg-notes-key">Sandbox note</span> {notes.join(" ")}
              </>
            ) : null}
          </p>
        </section>
        <section className="gg-graphbox" aria-label="Commit graph">
          <h4>Commit graph</h4>
          <GraphView sandbox={sandbox} version={version} />
          <h4 className="gg-goal-title">Goal progress</h4>
          <ul className="gg-goal" aria-label="Goal steps">
            {steps.map((s) => (
              <li key={s.label} className={s.done ? "is-done" : ""}>
                <span aria-hidden="true">{s.done ? "✓" : "○"}</span> {s.label}
                <span className="visually-hidden">{s.done ? " (done)" : " (not yet)"}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
