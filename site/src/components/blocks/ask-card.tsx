"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { XP_FIRST_TRY, XP_LATER, type AnyAsk } from "@/lib/ask";
import type { RunResult } from "@/lib/luau/api";
import { updateProgress, useProgress } from "@/lib/progress";
import { Ticks, plainTicks } from "./ticks";

interface AskCardProps {
  lessonRef: string;
  id: string;
  ask: AnyAsk;
  /** Display order (indexes into the authored list), seeded by the ask id. */
  order: number[];
  /** Highlighted code lines for predict and fix. */
  codeHtml: string[];
  skills: string[];
  /** Plain-text answer, shown after the second miss. */
  answer: string;
  /**
   * Spaced review: the card ignores and never writes the lesson's saved answer
   * or XP, hides "Try it again", and reports the result instead.
   */
  review?: { onSettle: (ok: boolean, attempts: number) => void };
}

type Status = "open" | "hint" | "right" | "revealed";

export const ASK_CHECK_EVENT = "beacon:check";
export const ASK_SETTLED_EVENT = "beacon:ask-settled";

const KIND_LABEL: Record<AnyAsk["kind"], string> = {
  mcq: "Choose one",
  multi: "Choose all that apply",
  order: "Put in order",
  predict: "Predict the output",
  number: "Work it out",
  match: "Match the pairs",
  fix: "Find the broken line",
};

export function AskCard({ lessonRef, id, ask, order, codeHtml, skills, answer, review }: AskCardProps) {
  const key = `${lessonRef}#${id}`;
  const progress = useProgress();
  const stored = review ? undefined : progress.asks[key];
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const root = useRef<HTMLDivElement>(null);

  const [status, setStatus] = useState<Status>("open");
  const [attempts, setAttempts] = useState(0);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [arrangement, setArrangement] = useState<number[]>(order);
  const [num, setNum] = useState("");
  const [matches, setMatches] = useState<Record<number, number>>({});

  const restored = Boolean(stored) && !touched && status === "open";
  const effective: Status = restored ? (stored!.ok ? "right" : "revealed") : status;
  const settled = effective === "right" || effective === "revealed";

  const number = Number(num.replace(",", "."));
  const answerKey = (() => {
    switch (ask.kind) {
      case "mcq":
      case "predict":
      case "fix":
        return choice === null ? null : String(choice);
      case "multi":
        return picked.length ? [...picked].sort().join(",") : null;
      case "order":
        return arrangement.some((item, i) => item !== order[i]) ? arrangement.join(",") : null;
      case "number":
        return num.trim() && Number.isFinite(number) ? String(number) : null;
      case "match":
        return Object.keys(matches).length === ask.data.pairs.length ? JSON.stringify(matches) : null;
    }
  })();
  const hasAnswer = answerKey !== null && answerKey !== lastChecked;

  const isCorrect = (): boolean => {
    switch (ask.kind) {
      case "mcq":
      case "predict":
      case "fix":
        return choice === ask.data.answer;
      case "multi": {
        const want = [...ask.data.answer].sort();
        const got = [...picked].sort();
        return want.length === got.length && want.every((v, i) => v === got[i]);
      }
      case "order":
        return arrangement.every((v, i) => v === i);
      case "number":
        return Math.abs(number - ask.data.answer) <= ask.data.tolerance;
      case "match":
        return ask.data.pairs.every((_, i) => matches[i] === i);
    }
  };

  const record = (ok: boolean, tries: number) => {
    if (review) return 0;
    const xp = ok && tries === 1 ? XP_FIRST_TRY : XP_LATER;
    updateProgress((d) => {
      if (!d.asks[key]) d.asks[key] = { ok, attempts: tries, xp };
    });
    return xp;
  };

  const [earned, setEarned] = useState<number | null>(null);

  const check = () => {
    if (settled || !hasAnswer) return;
    setLastChecked(answerKey);
    const tries = attempts + 1;
    setAttempts(tries);
    if (isCorrect()) {
      setStatus("right");
      setEarned(stored ? 0 : record(true, tries));
      review?.onSettle(true, tries);
    } else if (tries === 1) {
      setStatus("hint");
    } else {
      setStatus("revealed");
      setEarned(stored ? 0 : record(false, tries));
      review?.onSettle(false, tries);
    }
  };

  const checkRef = useRef(check);
  useEffect(() => {
    checkRef.current = check;
  });

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onCheck = () => checkRef.current();
    el.addEventListener(ASK_CHECK_EVENT, onCheck);
    return () => el.removeEventListener(ASK_CHECK_EVENT, onCheck);
  }, []);

  useEffect(() => {
    if (settled) root.current?.dispatchEvent(new CustomEvent(ASK_SETTLED_EVENT, { bubbles: true }));
  }, [settled]);

  const retry = () => {
    setTouched(true);
    setStatus("open");
    setAttempts(0);
    setLastChecked(null);
    setEarned(null);
    setChoice(null);
    setPicked([]);
    setArrangement(order);
    setNum("");
    setMatches({});
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (settled || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const t = e.target;
    if (!(t instanceof HTMLElement) || t.isContentEditable || t.matches('input[type="text"], select, textarea')) return;
    if (e.key === "Enter" && hasAnswer && !t.closest("button, a")) {
      e.preventDefault();
      check();
      return;
    }
    if (!/^[1-9]$/.test(e.key) || e.repeat) return;
    const n = Number(e.key) - 1;
    const option = root.current?.querySelectorAll<HTMLInputElement>(".ask-options input")[n];
    if (!option) return;
    if (ask.kind === "mcq" || ask.kind === "predict") {
      const original = order[n];
      if (original !== undefined) {
        e.preventDefault();
        setChoice(original);
      }
    } else if (ask.kind === "fix" && n < ask.data.lines.length) {
      e.preventDefault();
      setChoice(n);
    } else if (ask.kind === "multi") {
      const original = order[n];
      if (original !== undefined) {
        e.preventDefault();
        setPicked((p) => (p.includes(original) ? p.filter((x) => x !== original) : [...p, original]));
      }
    }
    option.focus();
  };

  const shortcutOptions = Math.min(9, ask.kind === "fix" ? ask.data.lines.length : order.length);
  const showShortcuts = !review && !settled && ["mcq", "predict", "multi", "fix"].includes(ask.kind);
  const promptId = `${uid}-prompt`;
  const answerFor = (i: number): string => {
    if (effective === "hint") {
      if (ask.kind === "multi" && lastChecked?.split(",").includes(String(i)) && !ask.data.answer.includes(i)) return " is-wrong";
      if ((ask.kind === "mcq" || ask.kind === "predict" || ask.kind === "fix") && lastChecked === String(i)) return " is-wrong";
    }
    if (!settled) return "";
    if (ask.kind === "multi") return ask.data.answer.includes(i) ? " is-answer" : picked.includes(i) ? " is-wrong" : "";
    if (ask.kind === "mcq" || ask.kind === "predict" || ask.kind === "fix") {
      return i === ask.data.answer ? " is-answer" : i === choice ? " is-wrong" : "";
    }
    return "";
  };

  let body: React.ReactNode = null;
  if (ask.kind === "mcq" || ask.kind === "predict" || ask.kind === "multi") {
    const multi = ask.kind === "multi";
    body = (
      <>
        {ask.kind === "predict" && codeHtml.length ? <AskCode lines={codeHtml} /> : null}
        <fieldset className="ask-options" disabled={settled}>
          <legend className="visually-hidden">{plainTicks(ask.data.prompt)}</legend>
          {order.map((original, shown) => {
            const label = ask.data.options[original]!;
            const checked = multi ? picked.includes(original) : choice === original;
            return (
              <label key={original} className={`ask-option${checked ? " is-picked" : ""}${answerFor(original)}`}>
                <input
                  type={multi ? "checkbox" : "radio"}
                  name={`${uid}-opt`}
                  checked={checked}
                  onChange={() => {
                    if (multi) setPicked((p) => (p.includes(original) ? p.filter((x) => x !== original) : [...p, original]));
                    else setChoice(original);
                  }}
                />
                <kbd aria-hidden="true">{shown + 1}</kbd>
                <span>{label}</span>
              </label>
            );
          })}
        </fieldset>
      </>
    );
  } else if (ask.kind === "fix") {
    body = (
      <fieldset className="ask-options ask-lines" disabled={settled}>
        <legend className="visually-hidden">{plainTicks(ask.data.prompt)}</legend>
        {ask.data.lines.map((line, i) => (
          <label key={i} className={`ask-line${choice === i ? " is-picked" : ""}${answerFor(i)}`}>
            <input type="radio" name={`${uid}-line`} checked={choice === i} onChange={() => setChoice(i)} aria-label={`Line ${i + 1}: ${line}`} />
            <span className="code-ln" aria-hidden="true">
              {i + 1}
            </span>
            <code dangerouslySetInnerHTML={{ __html: codeHtml[i] || " " }} />
          </label>
        ))}
      </fieldset>
    );
  } else if (ask.kind === "order") {
    const move = (from: number, to: number) => {
      setArrangement((a) => {
        if (to < 0 || to >= a.length) return a;
        const next = [...a];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item!);
        return next;
      });
    };
    const items = ask.data.items;
    body = settled ? (
      <ol className="ask-order" role="list" aria-label="Correct order">
        {items.map((label, pos) => (
          <li key={pos} className="is-answer">
            <span className="ask-order-n">{pos + 1}</span>
            <span className="ask-order-text">{label}</span>
            {!restored && arrangement[pos] === pos ? <span className="note ask-order-mark">Right spot</span> : null}
          </li>
        ))}
      </ol>
    ) : (
      <ol className="ask-order" role="list">
        {arrangement.map((original, pos) => {
          const label = items[original]!;
          return (
            <li key={original}>
              <span className="ask-order-n" aria-hidden="true">
                {pos + 1}
              </span>
              <span className="ask-order-text">{label}</span>
              <span className="ask-order-moves">
                <button type="button" className="icon-button small" disabled={pos === 0} onClick={() => move(pos, pos - 1)} aria-label={`Move "${label}" up`}>
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M6 14l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="1.75" />
                  </svg>
                </button>
                <button type="button" className="icon-button small" disabled={pos === arrangement.length - 1} onClick={() => move(pos, pos + 1)} aria-label={`Move "${label}" down`}>
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M6 10l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.75" />
                  </svg>
                </button>
              </span>
            </li>
          );
        })}
      </ol>
    );
  } else if (ask.kind === "number") {
    body = (
      <div className="ask-number">
        <label htmlFor={`${uid}-num`} className="visually-hidden">
          Your answer
        </label>
        <input
          id={`${uid}-num`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={num}
          disabled={settled}
          onChange={(e) => setNum(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              check();
            }
          }}
          aria-describedby={promptId}
        />
        {ask.data.unit ? <span className="ask-unit">{ask.data.unit}</span> : null}
      </div>
    );
  } else if (ask.kind === "match") {
    body = (
      <div className="ask-match" role="group" aria-labelledby={promptId}>
        {ask.data.pairs.map(([left, right], i) => {
          const chosen = matches[i];
          if (settled) {
            return (
              <div key={left} className="ask-match-row is-answer">
                <span>{left}</span>
                <div>
                  <span className="ask-match-answer">{right}</span>
                  {!restored && chosen !== undefined && chosen !== i ? (
                    <p className="note">You chose {ask.data.pairs[chosen]?.[1]}.</p>
                  ) : null}
                </div>
              </div>
            );
          }
          return (
            <div key={left} className="ask-match-row">
              <label htmlFor={`${uid}-m${i}`}>{left}</label>
              <select
                id={`${uid}-m${i}`}
                value={chosen === undefined ? "" : String(chosen)}
                onChange={(e) => setMatches((m) => ({ ...m, [i]: Number(e.target.value) }))}
              >
                <option value="" disabled>
                  Choose a match
                </option>
                {order.map((r) => (
                  <option key={r} value={r}>
                    {ask.data.pairs[r]![1]}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
    );
  }

  const xpShown = earned ?? stored?.xp ?? 0;
  const selectedOption =
    (ask.kind === "mcq" || ask.kind === "predict") && lastChecked !== null
      ? ask.data.options[Number(lastChecked)]
      : undefined;
  const reason =
    (ask.kind === "mcq" || ask.kind === "predict") && lastChecked !== null
      ? ask.data.why?.[Number(lastChecked)]
      : undefined;
  const runnableCode = ask.kind === "predict" && ["luau", "lua"].includes(ask.data.lang.toLowerCase()) ? ask.data.code : undefined;
  return (
    <div
      ref={root}
      className={`block ask ask-kind-${ask.kind} is-${effective}`}
      id={`ask-${id}`}
      data-ask={id}
      data-settled={settled ? "" : undefined}
      data-skills={skills.join(" ") || undefined}
      onKeyDown={onKeyDown}
    >
      <div className="ask-head">
        <span className="ask-kind">{KIND_LABEL[ask.kind]}</span>
        {settled && !review ? <span className="ask-xp">+{xpShown} XP</span> : null}
      </div>
      <p className="ask-prompt" id={promptId}>
        <Ticks text={ask.data.prompt} />
      </p>
      {body}
      <div className="ask-foot">
        {settled ? (
          review ? null : (
            <button type="button" className="text-button" onClick={retry}>
              Try it again
            </button>
          )
        ) : (
          <button type="button" className="button small" onClick={check} disabled={!hasAnswer}>
            Check
          </button>
        )}
      </div>
      {showShortcuts ? (
        <p className="note ask-shortcuts">
          Press <kbd>1</kbd> to <kbd>{shortcutOptions}</kbd> to choose, <kbd>Enter</kbd> to check.
        </p>
      ) : null}
      <div className="ask-feedback" role="status" aria-live="polite">
        {effective === "hint" ? (
          <p className="feedback-hint">
            <strong>Not quite.</strong> {reason ?? <Ticks text={ask.data.hint} />}
          </p>
        ) : effective === "right" ? (
          <p className="feedback-right">
            <strong>{(restored ? stored!.attempts : attempts) > 1 ? "Correct, on the second try." : "Correct."}</strong> {reason ?? <Ticks text={ask.data.explain} />}
          </p>
        ) : effective === "revealed" ? (
          <p className="feedback-revealed">
            {ask.kind === "order" || ask.kind === "match" ? null : <><strong>The answer: {answer}.</strong>{" "}</>}
            <Ticks text={ask.data.explain} />
            {reason && selectedOption !== undefined ? <> You picked {selectedOption}: {reason}</> : null}
          </p>
        ) : null}
      </div>
      {settled && runnableCode?.trim() ? <PredictionRun code={runnableCode} prediction={selectedOption} /> : null}
    </div>
  );
}

function PredictionRun({ code, prediction }: { code: string; prediction?: string }) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const runCode = async () => {
    if (running) return;
    setRunning(true);
    setLoadFailed(false);
    setResult(null);
    try {
      const { run } = await import("@/lib/luau/api");
      setResult(await run(code));
    } catch {
      setLoadFailed(true);
    } finally {
      setRunning(false);
    }
  };

  const output = result?.output.map(({ text }) => text).join("\n");
  return (
    <div className="ask-run">
      <div>
        <button type="button" className="button small quiet" aria-disabled={running} onClick={() => void runCode()}>
          {running ? "Running" : "Run it"}
        </button>
      </div>
      <div role="status" aria-live="polite">
        {running ? <span className="visually-hidden">Running Luau.</span> : null}
        {loadFailed ? <p className="note">Could not start the Luau runner. Try Run it again.</p> : null}
        {result ? (
          <>
            <div className="ask-run-output">
              <div className="ask-run-bar">
                <span className="label">Output</span>
                <span className="label">Ran in {Math.round(result.ms)} ms</span>
              </div>
              <pre>{output || (result.ok ? "Nothing printed." : result.error?.message || "The run failed.")}</pre>
            </div>
            {prediction !== undefined ? (
              <p className="note ask-run-prediction">
                {result.ok && output === prediction ? "Matches your answer." : <>You picked <code>{prediction}</code>.</>}
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

export function AskCode({ lines }: { lines: string[] }) {
  return (
    <div className="code code-code ask-code">
      <pre tabIndex={0}>
        <code>
          {lines.map((html, i) => (
            <span className="code-line" key={i}>
              <span className="code-ln" aria-hidden="true">
                {i + 1}
              </span>
              <span dangerouslySetInnerHTML={{ __html: html || " " }} />
              {"\n"}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}
