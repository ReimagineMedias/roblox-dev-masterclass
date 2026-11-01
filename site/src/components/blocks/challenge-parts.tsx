"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { creditChallenge } from "@/lib/challenge-scoring";
import { checkPassCode } from "@/lib/pass-code";
import { updateProgress, useProgress, type ChallengeState } from "@/lib/progress";

function blank(): ChallengeState {
  return { passed: false, hints: 0, solutionShown: false, xp: 0 };
}

function patch(id: string, change: (c: ChallengeState) => void) {
  updateProgress((d) => {
    const c = d.challenges[id] ?? blank();
    change(c);
    d.challenges[id] = c;
  });
}

/** Hints open one at a time; the count is saved so a return visit keeps them open. */
export function ChallengeHints({ hints, challengeId }: { hints: string[]; challengeId: string }) {
  const progress = useProgress();
  const shown = Math.min(progress.challenges[challengeId]?.hints ?? 0, hints.length);
  if (!hints.length) return null;
  return (
    <div className="challenge-hints">
      {shown ? (
        <ol>
          {hints.slice(0, shown).map((h, i) => (
            <li key={i}>
              <span className="label">Hint {i + 1}</span> {h}
            </li>
          ))}
        </ol>
      ) : null}
      {shown < hints.length ? (
        <button type="button" className="button small quiet" onClick={() => patch(challengeId, (c) => void (c.hints = shown + 1))}>
          {shown === 0 ? "Show a hint" : "Show the next hint"} ({shown + 1} of {hints.length})
        </button>
      ) : null}
    </div>
  );
}

/** The solution stays hidden until the learner confirms they want it. */
export function ChallengeSolution({ challengeId, children }: { challengeId: string; children: ReactNode }) {
  const progress = useProgress();
  const open = progress.challenges[challengeId]?.solutionShown ?? false;
  const [confirming, setConfirming] = useState(false);
  if (open) {
    return (
      <div className="challenge-solution is-open">
        <p
          className="challenge-sub"
          tabIndex={-1}
          ref={confirming ? (heading) => { heading?.focus(); } : undefined}
        >
          Solution
        </p>
        {children}
      </div>
    );
  }
  return (
    <div>
      {confirming ? <p role="status">Show the solution?</p> : null}
      <button
        type="button"
        className="text-button challenge-solution-button"
        onClick={() => setConfirming(!confirming)}
      >
        {confirming ? "Keep trying" : "Show the solution"}
      </button>
      {confirming ? (
        <button type="button" className="button small" onClick={() => patch(challengeId, (c) => void (c.solutionShown = true))}>
          Show it
        </button>
      ) : null}
    </div>
  );
}

/**
 * Accepts the code the Course Runner prints on a pass. With `runId`, the
 * challenge also completes by itself when that Run cell of the lesson passes
 * (progress.runs["<lesson>#<runId>"]), so a learner with no Studio can still
 * check their work in the browser.
 */
export function ChallengePass({ challengeId, level, studioTest, selfCheck, runKey }: { challengeId: string; level: 1 | 2 | 3; studioTest: boolean; selfCheck: boolean; runKey?: string }) {
  const progress = useProgress();
  const state = progress.challenges[challengeId];
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const runPassed = Boolean(runKey && progress.runs[runKey]?.passed);

  useEffect(() => {
    if (runPassed && !state?.passed) {
      patch(challengeId, (c) => creditChallenge(c, level, "run"));
    }
  }, [runPassed, state?.passed, challengeId, level]);

  const studioForm = studioTest ? (
    <form
      className="challenge-pass"
      onSubmit={(e) => {
        e.preventDefault();
        if (checkPassCode(challengeId, value)) {
          setError(null);
          patch(challengeId, (c) => creditChallenge(c, level));
        } else {
          setError("That code does not match this challenge. Check the 8 letters and digits after BY-.");
        }
      }}
    >
      <label htmlFor={`${uid}-code`}>Pass code</label>
      <div className="challenge-pass-row">
        <input
          id={`${uid}-code`}
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="BY-XXXX-XXXX"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${uid}-msg`}
        />
        <button type="submit" className="button small" disabled={!value.trim()}>
          Submit
        </button>
      </div>
      <p id={`${uid}-msg`} className={error ? "feedback-hint" : "note"} role="status" aria-live="polite">
        {error ?? "The Course Runner prints this code when the test passes."}
      </p>
    </form>
  ) : null;

  return (
    <>
      <div role="status" aria-live="polite">
        {state?.passed ? (
          <p className="challenge-passed feedback-right">
            <strong>{state.via === "self" ? "Completed (self-reported)" : state.via === "run" ? "Passed by the code cell" : "Passed"}.</strong>{" "}
            +{state.xp} XP{state.at ? `, on ${state.at.slice(0, 10)}` : ""}.
          </p>
        ) : null}
      </div>
      {!state?.passed ? (
        <>
          {selfCheck ? (
            <div className="challenge-selfcheck">
              <p className="note" id={`${uid}-self`}>Meet the criteria above, then record your own result. No test grades this check.</p>
              <button type="button" className="button small" aria-describedby={`${uid}-self`} onClick={() => patch(challengeId, (c) => creditChallenge(c, level, "self"))}>
                I did this
              </button>
            </div>
          ) : null}
          {studioForm && runKey ? (
            <details className="challenge-studio-code">
              <summary>Have a Studio pass code?</summary>
              {studioForm}
            </details>
          ) : studioForm}
        </>
      ) : null}
    </>
  );
}
