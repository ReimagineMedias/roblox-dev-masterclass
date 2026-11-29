import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { analyzeLesson, preserveTemplateIndentation, type BlockRef } from "../src/lib/content/analyze";
import { readRepoFile, splitFrontmatter } from "../src/lib/content/lessons";
import { LESSON_ROOT, REPO_ROOT } from "../src/lib/content/paths";
import { run } from "../src/lib/luau/api";
import { composeSource, evaluate, RUN_TIMEOUT_MS } from "../src/lib/luau/check";
import { applySolution, classifyRun, getSolution, outputText, trimCell } from "./run-check";
import { configureNodeLuau } from "./run-check-node";

function stringProp(block: BlockRef, key: string): string | undefined {
  const value = block.props[key];
  return typeof value === "string" ? value : undefined;
}

configureNodeLuau();
const startedAt = performance.now();
let lessons = 0;
let cells = 0;
let solutions = 0;
let startersWithoutSolution = 0;
let problems = 0;

for (const name of readdirSync(LESSON_ROOT, { recursive: true, encoding: "utf8" }).sort()) {
  if (!name.endsWith(".mdx")) continue;
  const file = path.join(LESSON_ROOT, name);
  const lesson = path.relative(LESSON_ROOT, file).split(path.sep).join("/").replace(/\.mdx$/, "");
  const relativeFile = path.relative(REPO_ROOT, file).split(path.sep).join("/");
  lessons++;
  try {
    const { body } = splitFrontmatter(readFileSync(file, "utf8"));
    // Use the same literal template props the MDX compiler sees. The lesson
    // analysis reads the original body to get the fences.
    const original = analyzeLesson(body);
    const normalized = preserveTemplateIndentation(body);
    const blocks = original.blocks;
    if (normalized !== body) {
      const compiled = analyzeLesson(normalized).blocks;
      for (const [index, block] of blocks.entries()) {
        block.props = compiled[index]?.props ?? block.props;
      }
    }

    const challenges = blocks.filter((block) => block.name === "Challenge");
    for (const cell of blocks) {
      if (cell.name !== "Run") continue;
      const id = stringProp(cell, "id");
      const expect = stringProp(cell, "expect");
      const fences = blocks.find((block) => block.name === "Run" && block.props.id === id)?.fences ?? [];
      const tests = trimCell(stringProp(cell, "tests") ?? fences.find((fence) => fence.meta === "tests")?.value ?? "");
      if (expect === undefined && !tests.trim()) continue;
      cells++;
      const label = `${lesson}#${id ?? "(missing id)"}`;
      const linked = challenges.filter((challenge) => challenge.props.runId === id && id !== undefined);
      const exercise = cell.props.exercise === true;
      const authored = linked.flatMap((challenge) => {
        const solution = getSolution(challenge, cell);
        return solution?.trim() ? [{ solution, id: stringProp(challenge, "id") }] : [];
      });
      try {
        const sourceFile = stringProp(cell, "file");
        // A hidden prelude runs in front of every variant, as in the lesson view.
        const preludeFile = stringProp(cell, "prelude");
        const prelude = preludeFile ? readRepoFile(preludeFile, stringProp(cell, "at")) : undefined;
        const starter = trimCell(sourceFile
          ? readRepoFile(sourceFile, stringProp(cell, "at"))
          : (stringProp(cell, "code") ?? fences.find((fence) => fence.meta !== "tests")?.value ?? ""));
        const variants = [
          {
            code: starter,
            kind: exercise ? "exercise starter" : linked.length ? "challenge starter" : "example",
            challenge: undefined,
          },
          ...authored.map(({ solution, id }) => ({ code: applySolution(starter, solution), kind: "solution" as const, challenge: id })),
        ] as const;
        if (linked.length && !authored.length) startersWithoutSolution++;
        for (const { code, kind, challenge } of variants) {
          if (kind === "solution") solutions++;
          const result = await run(composeSource(code, tests, prelude), {
            prelude: cell.props.env === "roblox-lite",
            timeoutMs: RUN_TIMEOUT_MS,
          });
          const outcome = evaluate(result, { code, expect, tests, prelude });
          if (outcome.error?.kind === "runner") throw new Error(outcome.error.message);
          // Judge the hidden-output pattern against the authored solution when
          // we have one. The starter may omit the required student print.
          if (kind === "challenge starter" && authored.length) continue;
          const problem = classifyRun({ expect, tests, outcome, result, kind });
          if (!problem) continue;
          problems++;
          const version = kind === "solution" && challenge ? ` [solution ${challenge}]` : "";
          console.error(`${label}${version}: ${problem}`);
          console.error(`  expected: ${expect === undefined ? "(tests pass)" : JSON.stringify(expect.trim())}`);
          console.error(`  actual:   ${JSON.stringify(outputText(outcome))}${outcome.error ? ` (${outcome.error.kind}: ${outcome.error.message.trim()})` : ""}`);
        }
      } catch (error) {
        problems++;
        console.error(`${label}: could not check cell: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } catch (error) {
    problems++;
    console.error(`${relativeFile}: could not check lesson: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const seconds = ((performance.now() - startedAt) / 1000).toFixed(2);
console.log(`Checked ${cells} graded Run cells in ${lessons} lessons and ${solutions} Challenge solutions in ${seconds}s. ${startersWithoutSolution} linked cells had no lesson solution. ${problems} problems.`);
process.exitCode = problems ? 1 : 0;
