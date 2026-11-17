import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeScenario, encodeScenario } from "../core";
import { PRESETS, missionDone, sanitize, simulate, type TpScenario } from "./teleport";

const preset = (name: string): TpScenario => {
  const p = PRESETS[name];
  assert.ok(p, name);
  return structuredClone(p.scenario);
};

test("a clean teleport lands four players in one yard server with data and profiles", () => {
  const t = simulate(preset("start"));
  assert.equal(t.outcome.bestYard?.ready, 4);
  assert.equal(t.outcome.bestYard?.withData, 4);
  assert.equal(t.outcome.failures.length, 0);
  assert.ok(!missionDone("default", t.outcome), "no failure and retry yet");
  const last = t.frames.at(-1);
  assert.equal(last?.yards.length, 1);
  assert.deepEqual(last?.lobbies, [[], []]);
  assert.ok(last?.players.filter((p) => p.phase !== "away").every((p) => p.phase === "ready" && p.coins !== null));
});

test("a flooded teleport is retried into the same server: the default goal", () => {
  const t = simulate(preset("retry"));
  assert.deepEqual(t.outcome.failures, [{ player: "Di", kind: "Flooded" }]);
  assert.equal(t.outcome.retrySucceeded, 1);
  assert.equal(t.frames.at(-1)?.yards.length, 1, "Di joined the existing reserved server, not a new one");
  assert.ok(missionDone("default", t.outcome));
});

test("a full reserved server refuses the fourth player; with room the group fits", () => {
  const full = simulate(preset("full"));
  assert.equal(full.outcome.fullSeen, true);
  assert.equal(full.outcome.bestYard?.ready, 3);
  assert.ok(!missionDone("full", full.outcome));
  const roomy = preset("full");
  roomy.capacity = 4;
  const ok = simulate(roomy);
  assert.equal(ok.outcome.fullSeen, false);
  assert.ok(missionDone("full", ok.outcome), "all four together; the sim adds that a Full refusal was seen in an earlier run");
});

test("a player who leaves mid-teleport does not stop the others", () => {
  const t = simulate(preset("leaver"));
  assert.equal(t.outcome.leftMidFlight, 1);
  assert.equal(t.outcome.bestYard?.ready, 3);
  assert.ok(missionDone("leaver", t.outcome));
});

test("without TeleportData the yard sees nil, with it the data goal is met", () => {
  const bad = simulate(preset("no-data"));
  assert.equal(bad.outcome.noDataArrivals, 4);
  assert.ok(!missionDone("data", bad.outcome));
  const good = preset("no-data");
  good.sendData = true;
  assert.ok(missionDone("data", simulate(good).outcome));
});

test("skipping the lock release makes the yard wait and then give up", () => {
  const sc = preset("start");
  sc.saveFirst = false;
  const t = simulate(sc);
  assert.equal(t.outcome.profileGaveUp, 4);
  assert.equal(t.outcome.bestYard?.ready, 0);
});

test("start with too few queued players does nothing", () => {
  const sc: TpScenario = { v: 1, capacity: 4, saveFirst: true, sendData: true, steps: [{ at: 0, kind: "enter", player: "Ada", server: 0 }, { at: 2, kind: "queue", player: "Ada" }, { at: 4, kind: "start" }] };
  const t = simulate(sc);
  assert.equal(t.outcome.bestYard, null);
  assert.ok(t.frames.some((f) => /1 of 4 players queued/.test(f.text)));
});

test("runs are deterministic and frames are ordered", () => {
  const a = simulate(preset("retry"));
  assert.deepEqual(a, simulate(preset("retry")));
  for (let i = 1; i < a.frames.length; i++) assert.ok((a.frames[i]?.t ?? 0) >= (a.frames[i - 1]?.t ?? 0));
});

test("sanitize round-trips and clamps", () => {
  const sc = preset("retry");
  assert.deepEqual(sanitize(decodeScenario(encodeScenario(sc))), sc);
  assert.equal(sanitize([]), null);
  const odd = sanitize({ v: 1, capacity: 99, steps: [{ at: 500, kind: "queue", player: "Zed" }, { at: 500, kind: "start" }, { at: 3, kind: "queue", player: "Bo" }] });
  assert.deepEqual(odd, { v: 1, capacity: 6, saveFirst: true, sendData: true, steps: [{ at: 60, kind: "start" }, { at: 3, kind: "queue", player: "Bo" }] });
});
