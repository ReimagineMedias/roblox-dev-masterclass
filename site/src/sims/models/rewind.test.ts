import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeScenario, encodeScenario } from "../core";
import {
  EMPTY_PROGRESS,
  HISTORY_SECONDS,
  INTERP_DELAY,
  MAX_REWIND,
  advance,
  droneAt,
  goalDone,
  historyAt,
  judgeSwing,
  positionAt,
  rayHitsSphere,
  rewindTime,
  sanitize,
} from "./rewind";

test("rewindTime clamps to [now - MAX_REWIND, now] and ignores a bad claim", () => {
  assert.equal(rewindTime(10, 9.8), 9.8);
  assert.equal(rewindTime(10, 9), 10 - MAX_REWIND);
  assert.equal(rewindTime(10, 11), 10);
  assert.equal(rewindTime(10, Number.NaN), 10);
  assert.equal(rewindTime(10, Infinity), 10);
});

test("the history holds one second of 10 Hz samples, oldest first", () => {
  const h = historyAt(3.04);
  assert.equal(h.length, 11);
  assert.equal(h[0]?.t, 2);
  assert.equal(h.at(-1)?.t, 3);
  assert.ok((h.at(-1)?.t ?? 0) - (h[0]?.t ?? 0) <= HISTORY_SECONDS + 1e-9);
});

test("RewindBuffer.at blends between samples and clamps at both ends", () => {
  const h = historyAt(3);
  const mid = positionAt(h, 2.55);
  const a = droneAt(2.5);
  const b = droneAt(2.6);
  assert.ok(mid);
  assert.ok(Math.abs(mid.x - (a.x + b.x) / 2) < 1e-9);
  assert.deepEqual(positionAt(h, 0), h[0]?.position);
  assert.deepEqual(positionAt(h, 99), h.at(-1)?.position);
  assert.equal(positionAt([], 1), null);
});

test("rayHitsSphere only counts the swing itself, not behind the player or past its reach", () => {
  const o = { x: 0, z: 0 };
  const swing = { x: 0, z: -14 };
  assert.ok(rayHitsSphere(o, swing, { x: 1.5, z: -7 }, 2));
  assert.ok(!rayHitsSphere(o, swing, { x: 0, z: 5 }, 2));
  assert.ok(!rayHitsSphere(o, swing, { x: 0, z: -17 }, 2));
  assert.ok(rayHitsSphere(o, swing, { x: 0, z: -15.5 }, 2));
});

test("the claim goes back by the ping plus the interpolation delay", () => {
  const s = judgeSwing(2, 200);
  assert.ok(Math.abs(s.age - (0.2 + INTERP_DELAY)) < 1e-9);
  assert.ok(Math.abs(s.arriveAt - 2.1) < 1e-9);
});

test("with no ping every check accepts a swing at what the player saw", () => {
  const s = judgeSwing(1, 0);
  assert.ok(s.checks.now.hit && s.checks.rewound.hit && s.checks.clamped.hit);
});

test("at 150 ms the server-now check misses and both rewound checks hit", () => {
  const s = judgeSwing(1, 150);
  assert.ok(!s.checks.now.hit);
  assert.ok(s.checks.rewound.hit);
  assert.ok(s.checks.clamped.hit);
  assert.ok(advance(EMPTY_PROGRESS, s).rewoundOnly);
});

test("at 600 ms the clamp stops the rewind at 0.5 s and the swing misses", () => {
  const s = judgeSwing(1, 600);
  assert.ok(Math.abs(s.checks.clamped.at - (s.arriveAt - MAX_REWIND)) < 1e-9);
  assert.ok(s.checks.rewound.hit);
  assert.ok(!s.checks.clamped.hit);
  const p = advance(advance(EMPTY_PROGRESS, judgeSwing(1, 150)), s);
  assert.ok(goalDone(p));
});

test("a swing aimed away from the drone misses every check", () => {
  const s = judgeSwing(1, 150, { x: 0, z: 10 });
  assert.ok(!s.checks.now.hit && !s.checks.rewound.hit && !s.checks.clamped.hit);
  assert.deepEqual(advance(EMPTY_PROGRESS, s), EMPTY_PROGRESS);
});

test("sanitize keeps the ping in range and rejects other shapes", () => {
  assert.deepEqual(sanitize({ v: 1, pingMs: 9999 }), { v: 1, pingMs: 800 });
  assert.deepEqual(sanitize({ v: 1, pingMs: 153 }), { v: 1, pingMs: 150 });
  assert.equal(sanitize({ v: 1, pingMs: "x" }), null);
  assert.deepEqual(sanitize(decodeScenario(encodeScenario({ v: 1, pingMs: 250 }))), { v: 1, pingMs: 250 });
});
