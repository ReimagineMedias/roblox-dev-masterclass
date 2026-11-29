import assert from "node:assert/strict";
import test from "node:test";
import { validateMessage, validateSubject } from "./check-commit-msg.mjs";

test("accepts valid conventional commit subjects", () => {
  for (const subject of [
    "feat: add the lesson map",
    "fix(content): repair a broken link",
    "refactor!: simplify the content pipeline",
    "ci(site): pin every action",
    "Merge branch 'feature'",
    'Revert "feat: add the lesson map"',
  ]) {
    assert.equal(validateSubject(subject), null, subject);
  }
});

test("rejects invalid conventional commit subjects", () => {
  for (const subject of [
    "Add the lesson map",
    "feature: add the lesson map",
    "fix: Add the lesson map",
    "fix: add the lesson map.",
    "x".repeat(101),
  ]) {
    assert.notEqual(validateSubject(subject), null, subject);
  }
});

test("checks only the first message line", () => {
  assert.equal(validateMessage("feat: add the lesson map\n\nMore detail."), null);
  assert.notEqual(validateMessage("Add the lesson map\n\nfeat: valid body"), null);
});
