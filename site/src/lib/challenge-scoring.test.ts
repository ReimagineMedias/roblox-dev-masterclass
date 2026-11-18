import assert from "node:assert/strict";
import { test } from "node:test";
import { canSelfCheck, creditChallenge } from "./challenge-scoring";
import { emptyProgress, progressSchema, totalXp, type ChallengeState } from "./progress";

test("self-check is available only for levels 1 and 2 without a Studio test or graded Run", () => {
  assert.equal(canSelfCheck(1), true);
  assert.equal(canSelfCheck(2), true);
  assert.equal(canSelfCheck(3), false);
  assert.equal(canSelfCheck(2, "rotor-spin"), false);
  assert.equal(canSelfCheck(1, undefined, "yard-run"), false);
});

test("self-reported completion survives a progress reload and earns level XP only once", () => {
  for (const [level, xp] of [[1, 25], [2, 50]] as const) {
    const progress = emptyProgress();
    const state: ChallengeState = { passed: false, xp: 0, hints: 1, solutionShown: true };
    progress.challenges.yard = state;
    creditChallenge(state, level, "self");
    creditChallenge(state, 3, "run");
    const reloaded = progressSchema.parse(JSON.parse(JSON.stringify(progress)));
    assert.deepEqual(reloaded.challenges.yard, {
      passed: true, xp, hints: 1, solutionShown: true, at: state.at, via: "self",
    });
    assert.ok(state.at);
    assert.equal(totalXp(reloaded), xp);
  }
});

test("pass codes and Runs retain their original completion markers", () => {
  const progress = emptyProgress();
  progress.challenges.code = { passed: false, xp: 0, hints: 0, solutionShown: false };
  progress.challenges.run = { ...progress.challenges.code };
  creditChallenge(progress.challenges.code, 3);
  creditChallenge(progress.challenges.run, 2, "run");
  const reloaded = progressSchema.parse(JSON.parse(JSON.stringify(progress)));
  assert.ok(reloaded.challenges.code?.passed);
  assert.ok(reloaded.challenges.run?.passed);
  assert.equal(reloaded.challenges.code.via, undefined);
  assert.equal(reloaded.challenges.run.via, "run");
  assert.equal(totalXp(reloaded), 125);
});
