import assert from "node:assert/strict";
import test from "node:test";
import { parseAsk } from "./ask";

const base = {
  prompt: "Which option is correct?",
  hint: "Look at the options again.",
  explain: "The first option is correct.",
  options: ["First", "Second"],
  answer: 0,
};

test("mcq accepts one non-empty reason per option", () => {
  const ask = parseAsk("example", "mcq", {
    ...base,
    why: ["This is correct.", "This is not correct."],
  });

  assert.equal(ask.kind, "mcq");
  if (ask.kind !== "mcq") assert.fail("Expected an mcq ask.");
  assert.deepEqual(ask.data.why, ["This is correct.", "This is not correct."]);
});

test("mcq rejects a reason list that does not match its options", () => {
  assert.throws(
    () => parseAsk("example", "mcq", { ...base, why: ["Only one reason."] }),
    /Give one reason per option/,
  );
});

test("multi still rejects option-specific reasons", () => {
  assert.throws(
    () =>
      parseAsk("example", "multi", {
        ...base,
        answer: [0],
        why: ["This is correct.", "This is not correct."],
      }),
    /Unrecognized key: "why"/,
  );
});
