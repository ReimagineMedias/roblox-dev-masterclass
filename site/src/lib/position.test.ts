import assert from "node:assert/strict";
import { test } from "node:test";
import {
  builtLabel,
  clampStep,
  groupState,
  lessonCount,
  lessonsDone,
  lessonTicks,
  locate,
  moduleBuilt,
  readout,
  refFromPath,
  stepAtScroll,
  stepFraction,
  type SpineModule,
} from "./position";

const spine: SpineModule[] = [
  { id: "m-1", title: "Before you start", label: "Start here", groups: [["m-1/a"], ["m-1/b"], ["m-1/c"]] },
  { id: "m2", title: "Luau", label: "Module 2", groups: [["m2/one"], ["m2/two-1", "m2/two-2"], [], ["m2/four"]] },
];

const saved = (completed: string[], steps: Record<string, number> = {}) => ({
  completed: Object.fromEntries(completed.map((ref) => [ref, "2026-11-20T10:00:00.000Z"])),
  steps,
});

test("a lesson is done only when every page of it is finished", () => {
  assert.equal(groupState(["m2/two-1", "m2/two-2"], saved(["m2/two-1"])), "started");
  assert.equal(groupState(["m2/two-1", "m2/two-2"], saved(["m2/two-1", "m2/two-2"])), "done");
  assert.equal(groupState(["m2/one"], saved([], { "m2/one": 2 })), "started");
  assert.equal(groupState(["m2/one"], saved([], { "m2/one": 0 })), "none");
  assert.equal(groupState([], saved([])), "none");
});

test("a lesson that is not written has no ticks of its own to fill", () => {
  const ticks = lessonTicks(spine[1]!.groups, saved(["m2/one", "m2/four"]));
  assert.deepEqual(ticks, ["done", "none", "none", "done"]);
  assert.equal(builtLabel(ticks), "2 of 4 lessons built");
});

test("a module is built when all its lessons are done, and an empty one never is", () => {
  assert.equal(moduleBuilt(spine[0]!.groups, saved(["m-1/a", "m-1/b", "m-1/c"])), true);
  assert.equal(moduleBuilt(spine[0]!.groups, saved(["m-1/a", "m-1/b"])), false);
  assert.equal(moduleBuilt([], saved([])), false);
});

test("locate finds a page of a split lesson at its lesson's place in the course", () => {
  assert.deepEqual(locate(spine, "m-1/b"), { module: 0, lesson: 1, flat: 1 });
  assert.deepEqual(locate(spine, "m2/two-2"), { module: 1, lesson: 1, flat: 4 });
  assert.deepEqual(locate(spine, "m2/four"), { module: 1, lesson: 3, flat: 6 });
  assert.equal(locate(spine, "m3/none"), undefined);
});

test("the course counts every lesson, written or not, and the finished ones", () => {
  assert.equal(lessonCount(spine), 7);
  assert.equal(lessonsDone(spine, saved(["m-1/a", "m2/four", "m2/two-1"])), 2);
});

test("a saved step is clamped to the steps the lesson has, and finished reads as the last step", () => {
  assert.equal(clampStep(0, 5), 0);
  assert.equal(clampStep(4, 5), 4);
  assert.equal(clampStep(5, 5), 4);
  assert.equal(clampStep(-3, 5), 0);
  assert.equal(clampStep(2.9, 5), 2);
  assert.equal(clampStep(3, 0), 0);
});

test("the fraction counts the step you are on, so the last step is the whole lesson", () => {
  assert.equal(stepFraction(0, 5), 0.2);
  assert.equal(stepFraction(1, 5), 0.4);
  assert.equal(stepFraction(4, 5), 1);
  assert.equal(stepFraction(5, 5), 1);
  assert.equal(stepFraction(0, 0), 0);
});

test("the Manual scroll picks the last section whose top is above the reading line", () => {
  const tops = [0, 400, 900, 1500, 2100];
  assert.equal(stepAtScroll(tops, 0, false), 0);
  assert.equal(stepAtScroll(tops, 399, false), 0);
  assert.equal(stepAtScroll(tops, 400, false), 1);
  assert.equal(stepAtScroll(tops, 1499, false), 2);
  assert.equal(stepAtScroll(tops, 99999, false), 4);
  assert.equal(stepAtScroll([], 100, false), 0);
});

test("the bottom of the Manual page counts as the last section even when it is short", () => {
  assert.equal(stepAtScroll([0, 400, 900, 1500, 2100], 1600, true), 4);
});

test("Lesson and Manual agree: the step saved from the scroll is the step the stepper opens", () => {
  const tops = [0, 400, 900, 1500, 2100];
  const fromScroll = stepAtScroll(tops, 950, false);
  assert.equal(fromScroll, 2);
  assert.equal(clampStep(fromScroll, tops.length), 2);
  assert.equal(stepFraction(fromScroll, tops.length), 0.6);
});

test("the readout is the text equivalent of the ticks", () => {
  const place = locate(spine, "m2/one")!;
  assert.equal(readout(spine, place), "Luau, lesson 1 of 4");
  assert.equal(readout(spine, place, 1, 5), "Luau, lesson 1 of 4, step 2 of 5");
  assert.equal(readout(spine, place, 5, 5), "Luau, lesson 1 of 4, step 5 of 5");
});

test("a lesson and its manual share one ref, and other pages have none", () => {
  assert.equal(refFromPath("/learn/m2-luau/oop/"), "m2-luau/oop");
  assert.equal(refFromPath("/manual/m2-luau/oop/"), "m2-luau/oop");
  assert.equal(refFromPath("/learn/m2-luau/oop"), "m2-luau/oop");
  assert.equal(refFromPath("/learn/m2-luau/"), undefined);
  assert.equal(refFromPath("/learn/m2-luau/oop/extra/"), undefined);
  assert.equal(refFromPath("/map/"), undefined);
  assert.equal(refFromPath("/"), undefined);
});
