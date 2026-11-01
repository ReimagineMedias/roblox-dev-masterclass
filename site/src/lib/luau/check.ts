import type { RunResult } from "./api";
import type { OutputLine } from "./protocol";

/**
 * Turns a learner cell plus its `expect` and `tests` into one Luau chunk, and
 * a RunResult back into what the Run block shows. Plain module: no React, no
 * browser APIs, so the Run block and /play share it.
 *
 * Tests run after the learner's code in the same chunk, so they can see the
 * cell's top-level locals and functions. They sit between two marker prints;
 * output between the markers belongs to the tests, and an error raised there
 * is a failed test (assert messages carry no line number, so position in the
 * output is what tells them apart).
 */

/** "luau": the language only. "roblox-lite": the prelude with task, Vector3, CFrame, Instance, Signal. */
export type LuauEnv = "luau" | "roblox-lite";

export const RUN_TIMEOUT_MS = 3000;

const START = "\u0001beacon:tests:start";
const END = "\u0001beacon:tests:end";

/**
 * A hidden prelude (Run's `prelude` prop) as it goes in front of the cell:
 * LF line ends and exactly one newline after it. It runs in the same chunk,
 * because the runner freezes _G between chunks, so a prelude's globals and
 * locals only reach the cell this way.
 */
function preludeHead(prelude?: string): string {
  return prelude ? `${prelude.replace(/\r\n/g, "\n").replace(/\n+$/, "")}\n` : "";
}

/** How many lines the prelude adds above the cell's first line. */
export function preludeOffset(prelude?: string): number {
  return preludeHead(prelude).split("\n").length - 1;
}

export function composeSource(code: string, tests?: string, prelude?: string): string {
  const body = tests?.trim() ? `${code}\nprint("\\1beacon:tests:start")\ndo\n${tests}\nend\nprint("\\1beacon:tests:end")\n` : code;
  return preludeHead(prelude) + body;
}

export interface CellError {
  /** What went wrong, in plain words, without the "main:N:" prefix. */
  message: string;
  /** 1-based line in the learner's code, when the error is there. */
  line: number | null;
  kind: "compile" | "runtime" | "test" | "timeout" | "limit" | "runner";
}

export interface CellOutcome {
  /** The learner's own print and warn lines (test output removed). */
  output: OutputLine[];
  error?: CellError;
  ms: number;
  /** The output matched `expect`; null when the cell has no expect. */
  matched: boolean | null;
  /** All tests ran without an error; null when the cell has no tests. */
  testsPassed: boolean | null;
  /** The cell met every check it has; null when it has no expect and no tests. */
  passed: boolean | null;
}

const norm = (text: string) =>
  text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .join("\n")
    .trim();

export function evaluate(result: RunResult, opts: { code: string; expect?: string; tests?: string; prelude?: string }): CellOutcome {
  const hasTests = Boolean(opts.tests?.trim());
  const codeLines = opts.code.split("\n").length;
  // Error lines count from the top of the chunk; the learner's line 1 comes after the prelude.
  const offset = preludeOffset(opts.prelude);
  const output: OutputLine[] = [];
  let phase: "code" | "tests" | "after" = "code";
  let testsEnded = false;
  let errorPhase: "code" | "tests" | null = null;
  for (const line of result.output) {
    if (line.stream === "print" && line.text === START) {
      phase = "tests";
      continue;
    }
    if (line.stream === "print" && line.text === END) {
      phase = "after";
      testsEnded = true;
      continue;
    }
    if (line.stream === "error") {
      if (errorPhase === null) errorPhase = phase === "tests" ? "tests" : "code";
      continue;
    }
    if (phase !== "tests") output.push(line);
  }

  let error: CellError | undefined;
  if (result.timedOut) {
    error = {
      kind: "timeout",
      line: null,
      message: `Stopped after ${RUN_TIMEOUT_MS / 1000} seconds because the script was still running. Look for a loop that never ends, such as a while loop whose condition never becomes false.`,
    };
  } else if (result.truncated) {
    error = { kind: "limit", line: null, message: "Stopped after 1,000 lines of output. A loop is probably printing more than you meant it to." };
  } else if (result.error) {
    const raw = result.error;
    const line = raw.line === null ? null : raw.line - offset;
    // An error inside the prelude (line <= 0) has no line in the learner's code.
    const inCode = line !== null && line >= 1 && line <= codeLines;
    if (errorPhase === "tests" && hasTests) {
      error = { kind: "test", line: null, message: raw.message || "assertion failed!" };
    } else if (/^Luau runner|^The Luau runner/.test(raw.message)) {
      error = { kind: "runner", line: null, message: raw.message };
    } else {
      // A compile error is reported before anything runs, in the parser's wording.
      const compile = result.output[0]?.stream === "error" && /^(Expected|Incomplete|Unexpected|Malformed|Unfinished)/.test(raw.message);
      error = { kind: compile ? "compile" : "runtime", line: inCode ? line : null, message: raw.message };
    }
  }

  const text = norm(output.filter((l) => l.stream !== "error").map((l) => l.text).join("\n"));
  const matched = opts.expect === undefined ? null : !error && text === norm(opts.expect);
  const testsPassed = hasTests ? !error && testsEnded : null;
  const checks = [matched, testsPassed].filter((x) => x !== null);
  const passed = checks.length ? checks.every(Boolean) : null;
  return { output, error, ms: result.ms, matched, testsPassed, passed };
}
