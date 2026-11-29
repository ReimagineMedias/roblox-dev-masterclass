import type { RunResult } from "../src/lib/luau/api";
import type { CellOutcome } from "../src/lib/luau/check";
import type { BlockRef } from "../src/lib/content/analyze";

type Problem = "starter failed" | "starter passed" | "solution failed" | "expected output hidden by tests";

interface Classification {
  expect?: string;
  tests?: string;
  outcome: CellOutcome;
  result: RunResult;
  kind: "example" | "challenge starter" | "exercise starter" | "solution";
}

export function classifyRun({ expect, tests, outcome, result, kind }: Classification): Problem | undefined {
  if (kind === "exercise starter" && outcome.passed === true) return "starter passed";
  if (outcome.passed !== false) return;

  // With completed tests, the worker emits two markers plus any test output.
  // The grader has already removed all of those lines from the learner's view.
  const testsPrinted = outcome.testsPassed === true &&
    result.stdout.length > outcome.output.length + 2;
  if (expect?.trim() && !outputText(outcome) && testsPrinted) {
    return "expected output hidden by tests";
  }

  // A failing assertion can stop a simple test-only status print from running.
  // Recognize that authoring pattern without executing modified tests.
  if (expect?.trim() && !outputText(outcome) && outcome.error?.kind === "test" &&
      isLiteralTestPrint(tests?.trimEnd().split("\n").at(-1) ?? "", expect.trim())) {
    return "expected output hidden by tests";
  }

  if (kind === "example") return "starter failed";
  if (kind === "solution") return "solution failed";
  if (kind === "exercise starter") return;
}

function isLiteralTestPrint(line: string, expect: string): boolean {
  const call = /^\s*(?:print|warn)\s*\(\s*(["'])([^"'\\]*)\1\s*\)\s*$/.exec(line);
  return call?.[2]?.trim() === expect;
}

export function outputText(outcome: CellOutcome): string {
  return outcome.output.map(({ text }) => text.trimEnd()).join("\n").trim();
}

export function trimCell(source: string): string {
  return source.replace(/\r\n/g, "\n").replace(/^\n+|\s+$/g, "");
}

export function getSolution(challenge: BlockRef, cell: BlockRef): string | undefined {
  const { solution, solutionLang } = challenge.props;
  if (typeof solution === "string" && solution.trim() && (solutionLang === undefined || isLuau(solutionLang))) {
    return solution;
  }
  return challenge.fences.find((fence) => isLuau(fence.lang) && fence.meta?.trim() === "solution")?.value ??
    challenge.fences.find((fence) => isLuau(fence.lang) && !fence.meta)?.value ??
    cell.fences.slice(1).find((fence) => isLuau(fence.lang) && fence.meta?.trim() === "solution")?.value;
}

function isLuau(lang: unknown): boolean {
  return lang === "luau" || lang === "lua";
}

function statementKey(line: string): string {
  const assignment = /^(local\s+\w+)\s*=/.exec(line);
  if (assignment?.[1]) return assignment[1];

  // A solution can extend the starter's first condition with more guards.
  const condition = /^if\s+(.+?)(?:\s+and\s+|\s+then$)/.exec(line);
  return condition?.[1] ? `if ${condition[1]}` : line;
}

export function applySolution(starter: string, solution: string): string {
  const original = starter.split("\n");
  const replacement = trimCell(solution).split("\n");
  const first = replacement[0]?.trim() ?? "";
  const last = replacement.at(-1)?.trim() ?? "";
  const solutionIndent = replacement[0]?.match(/^\s*/)?.[0] ?? "";

  // Some lessons reveal only the changed assignment, function body or guard.
  // Replace a uniquely anchored span. Other solutions replace the whole cell.
  const starts = original.flatMap((line, index) => {
    const indent = line.match(/^\s*/)?.[0] ?? "";
    if (statementKey(line.trim()) !== statementKey(first)) return [];
    if (!indent && !(replacement.length === 1 && /^local\s+\w+\s*=/.test(first))) return [];
    return [{ index, indent }];
  });
  const start = starts.length === 1 ? starts[0] : undefined;
  if (!start || !first) return trimCell(solution);

  const end = replacement.length === 1
    ? start.index
    : original.findIndex((line, index) =>
        index > start.index && line === start.indent + last);
  if (end === -1) return trimCell(solution);

  return [
    ...original.slice(0, start.index),
    ...replacement.map((line) => line ? start.indent + line.slice(solutionIndent.length) : line),
    ...original.slice(end + 1),
  ].join("\n");
}
