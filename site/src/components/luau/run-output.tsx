import type { CellOutcome } from "@/lib/luau/check";

interface RunOutputProps {
  outcome: CellOutcome | null;
  expect?: string;
  hasTests?: boolean;
  /** XP shown with a pass; omitted on /play. */
  xp?: number;
}

function errorTitle(outcome: CellOutcome): string {
  const e = outcome.error!;
  switch (e.kind) {
    case "compile":
      return e.line ? `Syntax error on line ${e.line}` : "Syntax error";
    case "runtime":
      return e.line ? `Error on line ${e.line}` : "Error";
    case "test":
      return "A test failed";
    case "timeout":
      return "Timed out";
    case "limit":
      return "Too much output";
    case "runner":
      return "The Luau runner could not start";
  }
}

/** What a run printed, its error, and how it did against expect and tests. */
export function RunOutput({ outcome, expect, hasTests, xp }: RunOutputProps) {
  if (!outcome) return null;
  const { output, error } = outcome;
  return (
    <>
      <pre className="run-lines">
        {output.length
          ? output.map((l, i) => (
              <span key={i} className={`run-line is-${l.stream}`}>
                {l.text}
                {"\n"}
              </span>
            ))
          : <span className="run-line is-empty">{error ? "(nothing printed before the error)" : "(no output)"}</span>}
      </pre>
      {error ? (
        <div className={`run-error is-${error.kind}`}>
          <p className="run-error-title">{errorTitle(outcome)}</p>
          <p className="run-error-message">{error.message}</p>
          {error.kind === "runner" ? (
            <p className="note">Copy the code into the Studio command bar instead: View, then Command Bar, paste and press Enter.</p>
          ) : null}
        </div>
      ) : null}
      {outcome.passed === true ? (
        <p className="feedback-right run-pass">
          <strong>Passed.</strong>{" "}
          {[outcome.matched ? "The output matches." : "", outcome.testsPassed ? "Every test passed." : ""].filter(Boolean).join(" ")}
          {xp ? <span className="ask-xp">+{xp} XP</span> : null}
        </p>
      ) : null}
      {outcome.matched === false && !error ? (
        <p className="feedback-hint">
          Not the expected output yet. Expected <code>{expect}</code>.
        </p>
      ) : null}
      {hasTests && outcome.testsPassed === false && error?.kind !== "test" && !error ? (
        <p className="feedback-hint">The tests did not finish.</p>
      ) : null}
      <p className="run-meta label">Ran in {outcome.ms < 1 ? "under 1" : Math.round(outcome.ms)} ms</p>
    </>
  );
}
