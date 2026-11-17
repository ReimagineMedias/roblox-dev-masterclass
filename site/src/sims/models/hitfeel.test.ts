import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeScenario, encodeScenario } from "../core";
import {
  CONTACT_MS,
  DRY,
  EMPTY_PROGRESS,
  HIT_SPARKS,
  JUICED,
  SHAKE,
  advance,
  animTime,
  goalDone,
  jitterPitch,
  planHit,
  sanitize,
  shakeEnvelope,
  swingFrame,
  type FeelSettings,
} from "./hitfeel";

test("the juiced plan uses the game's values", () => {
  const drone = planHit(JUICED, "Drone");
  assert.equal(drone.hitStopMs, 60);
  assert.equal(drone.shakeAmplitude, 0.45);
  assert.equal(drone.damageText, "-34");
  assert.equal(drone.sparks, HIT_SPARKS);
  assert.equal(planHit(JUICED, "Crawler").shakeAmplitude, SHAKE.Crawler);
});

test("reduced motion drops shake and hit stop but keeps the popup, sound and a share of sparks", () => {
  const plan = planHit({ ...JUICED, reducedMotion: true }, "Drone");
  assert.equal(plan.hitStopMs, 0);
  assert.equal(plan.shakeAmplitude, 0);
  assert.equal(plan.damageText, "-34");
  assert.ok(plan.pitch);
  assert.equal(plan.sparks, 5);
});

test("the dry plan has no feedback layers", () => {
  const plan = planHit(DRY, "Drone");
  assert.deepEqual(plan, { hitStopMs: 0, shakeAmplitude: 0, damageText: null, sparks: 0, pitch: null });
});

test("shakeEnvelope decays like FeelRules and is zero under reduced motion", () => {
  assert.equal(shakeEnvelope(0.45, 0, false), 0.45);
  assert.ok(Math.abs(shakeEnvelope(0.45, 0.1, false) - 0.45 * Math.exp(-1.8)) < 1e-12);
  assert.equal(shakeEnvelope(0.45, 0.1, true), 0);
  assert.equal(shakeEnvelope(0.45, -1, false), 0);
});

test("jitterPitch spreads around the base pitch and clamps the roll", () => {
  assert.equal(jitterPitch(0.8, 0.08, 0.5), 0.8);
  assert.ok(Math.abs(jitterPitch(1, 0.08, 1) - 1.08) < 1e-12);
  assert.ok(Math.abs(jitterPitch(1, 0.08, -3) - 0.92) < 1e-12);
});

test("hit stop holds the animation at the contact frame", () => {
  const plan = planHit(JUICED, "Drone");
  assert.equal(animTime(CONTACT_MS + 30, 60), CONTACT_MS);
  const atContact = swingFrame(plan, CONTACT_MS);
  const held = swingFrame(plan, CONTACT_MS + 59);
  const after = swingFrame(plan, CONTACT_MS + 61);
  assert.equal(held.angle, atContact.angle);
  assert.ok(held.frozen);
  assert.ok(!after.frozen);
  assert.ok(after.angle > held.angle);
});

test("a swing with shake moves the camera after contact and is repeatable", () => {
  const plan = planHit(JUICED, "Drone");
  assert.equal(swingFrame(plan, CONTACT_MS - 1).shakeX, 0);
  const a = swingFrame(plan, CONTACT_MS + 10, 3);
  const b = swingFrame(plan, CONTACT_MS + 10, 3);
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a.shakeX) > 0 || Math.abs(a.shakeY) > 0);
  assert.equal(swingFrame(planHit({ ...JUICED, reducedMotion: true }, "Drone"), CONTACT_MS + 10).shakeX, 0);
  assert.ok(swingFrame(plan, 5000).over);
});

test("the goal needs a juiced hit in the 40-80 ms window and a reduced-motion hit", () => {
  const hit = (s: FeelSettings, p = EMPTY_PROGRESS) => advance(p, s, "Drone", planHit(s, "Drone"));
  assert.ok(!hit({ ...JUICED, hitStopMs: 100 }).juiced, "100 ms is outside the window");
  assert.ok(!hit({ ...JUICED, popup: false }).juiced, "every layer must be on");
  assert.ok(!hit(DRY).juiced);
  const one = hit(JUICED);
  assert.ok(one.juiced && !one.reduced);
  const two = hit({ ...JUICED, reducedMotion: true }, one);
  assert.ok(two.reduced);
  assert.ok(goalDone(two));
  assert.ok(!hit({ ...JUICED, reducedMotion: true, sound: false }).reduced, "the hit must still be clear");
});

test("sanitize keeps settings in range and fills gaps", () => {
  const s = sanitize({ v: 1, target: "Crawler", settings: { hitStopMs: 500, shake: { Drone: -1 }, popup: "yes" } });
  assert.ok(s);
  assert.equal(s.target, "Crawler");
  assert.equal(s.settings.hitStopMs, 120);
  assert.equal(s.settings.shake.Drone, 0);
  assert.equal(s.settings.shake.Crawler, 0.3);
  assert.equal(s.settings.popup, true);
  assert.equal(sanitize({ v: 3 }), null);
  const round = sanitize(decodeScenario(encodeScenario({ v: 1, target: "Drone", settings: JUICED })));
  assert.deepEqual(round?.settings, JUICED);
});
