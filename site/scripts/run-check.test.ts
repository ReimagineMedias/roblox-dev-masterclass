import assert from "node:assert/strict";
import test from "node:test";
import { analyzeLesson } from "../src/lib/content/analyze";
import { run } from "../src/lib/luau/api";
import { composeSource, evaluate } from "../src/lib/luau/check";
import { configureNodeLuau } from "./run-check-node";
import { applySolution, classifyRun, getSolution, outputText } from "./run-check";

configureNodeLuau();

async function classify(kind: Parameters<typeof classifyRun>[0]["kind"], code: string, expect?: string, tests?: string) {
  const result = await run(composeSource(code, tests), { prelude: false });
  const outcome = evaluate(result, { code, expect, tests });
  return classifyRun({ kind, outcome, result, expect, tests });
}

test("a whole-output mismatch fails an example but is allowed for a linked starter", async () => {
  const code = 'print("header")\nprint("tail")';
  assert.equal(await classify("example", code, "tail"), "starter failed");
  assert.equal(await classify("challenge starter", code, "tail"), undefined);
  assert.equal(await classify("example", code, " header  \r\ntail\n"), undefined);
});

test("a failed authored solution is reported for both tests and expected output", async () => {
  assert.equal(await classify("solution", "local count = 0", undefined, "assert(count == 1)"), "solution failed");
  assert.equal(await classify("solution", "local count = 1", undefined, "assert(count == 1)"), undefined);
  assert.equal(await classify("solution", 'warn("different")', "PASS"), "solution failed");
});

test("an exercise requires a failing starter and a passing solution", async () => {
  const tests = "assert(count == 1)";
  assert.equal(await classify("exercise starter", "local count = 0", undefined, tests), undefined);
  assert.equal(await classify("exercise starter", "local count = 1", undefined, tests), "starter passed");
  assert.equal(await classify("solution", "local count = 0", undefined, tests), "solution failed");
  assert.equal(await classify("solution", "local count = 1", undefined, tests), undefined);
});

test("only the learner's output counts toward expect", async () => {
  assert.equal(await classify("solution", "local n = 1", "PASS", 'assert(n == 1)\nprint("PASS")'),
    "expected output hidden by tests");
  assert.equal(await classify("example", "local n = 0", "PASS", "assert(n == 1)\nwarn('PASS')"),
    "expected output hidden by tests");
  assert.equal(await classify("challenge starter", "local n = 0", "PASS", 'assert(n == 1)\n-- print("PASS")'),
    undefined);
  assert.equal(await classify("example", 'print("PASS")', "PASS", 'print("test log")'), undefined);
  assert.equal(await classify("example", 'print("different")', "PASS", 'print("PASS")'), "starter failed");
  assert.equal(await classify("example", "local n = 1", "", 'assert(n == 1)\nprint("PASS")'), undefined);
});

test("the Node worker uses the prelude, enforces a hard timeout and restarts", async () => {
  const timedOut = await run("while true do end", { prelude: false, timeoutMs: 50 });
  assert.equal(timedOut.timedOut, true);
  const code = "print(Vector3.new(1, 2, 3))";
  const result = await run(code, { prelude: true });
  const outcome = evaluate(result, { code, expect: "1, 2, 3" });
  assert.equal(outcome.passed, true);
  assert.equal(outputText(outcome), "1, 2, 3");
});

test("a hidden prelude runs first and error lines count from the cell's first line", async () => {
  // A prelude whose last line is blank, as a generated file often is, and a global it sets.
  const prelude = "-- hidden\nlocal function boom() error(\"inside the prelude\") end\nGreet = function() return \"hi\" end\nBoom = boom\n\n";
  const ok = 'print(Greet())';
  const okOutcome = evaluate(await run(composeSource(ok, undefined, prelude), { prelude: false }), { code: ok, expect: "hi", prelude });
  assert.equal(okOutcome.passed, true);

  const late = 'print(Greet())\nlocal x = nil + 1';
  const lateOutcome = evaluate(await run(composeSource(late, undefined, prelude), { prelude: false }), { code: late, prelude });
  assert.equal(lateOutcome.error?.line, 2);

  const deep = "Boom()";
  const deepOutcome = evaluate(await run(composeSource(deep, undefined, prelude), { prelude: false }), { code: deep, prelude });
  assert.equal(deepOutcome.error?.kind, "runtime");
  assert.equal(deepOutcome.error?.line, null);

  const tests = 'assert(Greet() == "hello", "greeting")';
  const testOutcome = evaluate(await run(composeSource(ok, tests, prelude), { prelude: false }), { code: ok, tests, prelude });
  assert.equal(testOutcome.error?.kind, "test");
});

test("finds a linked Challenge's solution attribute and its fenced alternative", () => {
  const blocks = analyzeLesson([
    '<Step id="check" title="Check">',
    '',
    '<Run id="sample" code="print(0)" expect="1" />',
    '',
    '<Challenge id="attribute" runId="sample" solution="print(1)" />',
    '',
    '<Challenge id="fence" runId="sample">',
    '',
    '```luau solution',
    'print(2)',
    '```',
    '',
    '</Challenge>',
    '',
    '</Step>',
  ].join("\n")).blocks;
  const [cell, attr, fence] = blocks;
  assert.ok(cell && attr && fence);
  assert.equal(getSolution(attr, cell), "print(1)");
  assert.equal(getSolution(fence, cell), "print(2)");
});

test("applies the solution formats used by the lessons", () => {
  const starter = [
    "local BONUS = 10",
    "local function earnings(pickups)",
    "\tlocal total = pickups * 5",
    "\treturn total",
    "end",
    "print(earnings(3))",
  ].join("\n");
  assert.equal(applySolution(starter, "local total = pickups * 5 + BONUS\nreturn total"),
    starter.replace("pickups * 5", "pickups * 5 + BONUS"));
  assert.equal(applySolution(starter, "local BONUS = 20"), starter.replace("10", "20"));
  assert.equal(applySolution(starter, "print(25)"), "print(25)");

  const guard = ["\tif known[key] ~= nil then", "\t\tout[key] = value", "\tend"].join("\n");
  const solution = 'if known[key] ~= nil and type(value) == "number" then\n\tout[key] = value\nend';
  assert.equal(applySolution(guard, solution), guard.replace("then", 'and type(value) == "number" then'));
});
