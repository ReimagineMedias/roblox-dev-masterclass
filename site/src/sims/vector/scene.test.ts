import assert from "node:assert/strict";
import { test } from "node:test";
import { advance, analyse, atCoinRange, checks, droneStopped, EMPTY_PROGRESS, lookVector, luau, movePoint, PRESETS, presetOf, runDrone, stepDrone, yawOf } from "./scene";
import { fmt, unit, v3 } from "./vec";

const chase = () => structuredClone(PRESETS.chase!.scene);

test("magnitude and unit of a 3-4-5 offset", () => {
  const s = { ...chase(), p: v3(0, 0, 0), c: v3(3, 0, 4) };
  const a = analyse(s, "coin");
  assert.equal(a.magnitude, 5);
  assert.equal(fmt(a.unit.x, 3), "0.600");
  assert.equal(fmt(a.unit.z, 3), "0.800");
});

test("a zero vector has no direction: Unit is NaN", () => {
  const u = unit(v3(0, 0, 0));
  assert.ok(Number.isNaN(u.x));
  assert.equal(fmt(u.x), "NaN");
});

test("look vector: yaw 0 is -Z, 90 is +X; yawOf inverts it", () => {
  assert.equal(fmt(lookVector(0).z), "-1.00");
  assert.equal(fmt(lookVector(90).x), "1.00");
  assert.equal(yawOf(1, 0), 90);
  assert.equal(yawOf(0, -1), 0);
  assert.equal(yawOf(0, 1), 180);
  assert.equal(yawOf(-1, 0), 270);
});

test("dot product: ahead 1, aside 0, behind -1", () => {
  const base = { ...chase(), p: v3(0, 0, 0), yaw: 0 };
  assert.equal(fmt(analyse({ ...base, d: v3(0, 0, -10) }, "drone").dot), "1.00");
  assert.equal(fmt(analyse({ ...base, d: v3(10, 0, 0) }, "drone").dot), "0.00");
  assert.equal(fmt(analyse({ ...base, d: v3(0, 0, 10) }, "drone").dot), "-1.00");
});

test("coin range is 12 studs inclusive", () => {
  const s = { ...chase(), p: v3(0, 0, 0), c: v3(12, 0, 0) };
  assert.equal(checks(s).coin.ok, true);
  assert.equal(checks({ ...s, c: v3(12.01, 0, 0) }).coin.ok, false);
});

test("9 and 9 studs apart is 12.7 away: out of range", () => {
  const s = { ...chase(), p: v3(0, 0, 0), c: v3(9, 0, 9) };
  assert.equal(fmt(checks(s).coin.distance, 1), "12.7");
  assert.equal(checks(s).coin.ok, false);
});

test("wrench needs range 14 and dot >= 0.5", () => {
  const s = PRESETS.wrench!.scene;
  assert.equal(checks(s).wrench.ok, true);
  assert.equal(checks({ ...s, yaw: 180 }).wrench.inFront, false);
  assert.equal(checks({ ...s, d: v3(0, 4, -20) }).wrench.inRange, false);
});

test("drone touch is flat and 3.4 studs; origin check is 8 studs", () => {
  const s = { ...chase(), p: v3(0, 0, 0), d: v3(3.4, 4, 0) };
  assert.equal(checks(s).touch.ok, true);
  assert.equal(checks({ ...s, d: v3(3.41, 4, 0) }).touch.ok, false);
  assert.equal(checks({ ...s, o: v3(8, 0, 0) }).origin.ok, true);
  assert.equal(checks({ ...s, o: v3(8.1, 0, 0) }).origin.ok, false);
});

test("a drone step moves 12/60 studs toward the player at hover height", () => {
  const s = { ...chase(), p: v3(0, 0, 0), d: v3(0, 0, 20) };
  const r = stepDrone(s);
  assert.equal(r.moved, true);
  assert.equal(fmt(r.scene.d.z, 3), "19.800");
  assert.equal(r.scene.d.y, 4);
});

test("the drone stops 3 studs short and then stepping does nothing", () => {
  const s = { ...chase(), p: v3(0, 0, 0), d: v3(0, 4, 18) };
  const r = runDrone(s, 5);
  assert.equal(fmt(r.scene.d.z, 4), "3.0000");
  assert.equal(droneStopped(r.scene), true);
  const again = stepDrone(r.scene);
  assert.equal(again.moved, false);
  assert.equal(again.scene.d.z, r.scene.d.z);
});

test("moving the player carries the swing origin", () => {
  const s = chase();
  const m = movePoint(s, "p", v3(s.p.x + 5, 0, s.p.z));
  assert.equal(m.o.x, s.o.x + 5);
  assert.equal(movePoint(s, "c", v3(1, 0, 1)).o.x, s.o.x);
});

test("chase goal needs 12.00 on a diagonal, then the drone stopping", () => {
  const s0 = chase();
  assert.equal(atCoinRange({ ...s0, c: v3(0, 0, 0), p: v3(12, 0, 0) }), false, "12.00 on an axis is not a diagonal");
  const diag = { ...s0, c: v3(0, 0, 0), p: v3(7.2, 0, 9.6) };
  assert.equal(atCoinRange(diag), true);
  assert.equal(atCoinRange({ ...diag, p: v3(7.2, 0, 9.5) }), false);
  let r = advance("chase", EMPTY_PROGRESS, diag, false);
  assert.equal(r.progress.first, true);
  assert.equal(r.done, false);
  const run = runDrone(diag, 10);
  r = advance("chase", r.progress, run.scene, true);
  assert.equal(r.done, true);
});

test("stopping before the diagonal does not finish the chase goal", () => {
  const near = runDrone({ ...chase(), p: v3(0, 0, 0), d: v3(0, 4, 18) }, 10);
  const r = advance("chase", EMPTY_PROGRESS, near.scene, true);
  assert.equal(r.done, false);
  assert.equal(r.progress.second, false);
});

test("wrench goal: in front, then in range but behind", () => {
  const s = PRESETS.wrench!.scene;
  let r = advance("wrench", EMPTY_PROGRESS, s, false);
  assert.equal(r.progress.first, true);
  assert.equal(r.done, false);
  r = advance("wrench", r.progress, { ...s, yaw: 180 }, false);
  assert.equal(r.done, true);
});

test("unknown preset falls back to chase", () => {
  assert.equal(presetOf("nope").key, "chase");
  assert.equal(presetOf("wrench").key, "wrench");
});

test("luau output carries the live values", () => {
  const src = luau(chase(), "coin");
  assert.match(src, /local player = Vector3\.new\(-30, 0, 0\)/);
  assert.match(src, /-- \(52\.00, 0\.00, 0\.00\)/);
  assert.match(src, /Magnitude <= 12/);
});
