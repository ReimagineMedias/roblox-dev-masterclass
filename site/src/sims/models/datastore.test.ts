import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeScenario, decodeScenario } from "../core";
import { PRESETS, missions, sanitize, simulate, verdict, type DsScenario, type Op } from "./datastore";

const preset = (name: string): DsScenario => {
  const p = PRESETS[name];
  assert.ok(p, `preset ${name}`);
  return structuredClone(p.scenario);
};

test("lose-a-coin: B's stale SetAsync overwrites A's coins", () => {
  const t = simulate(preset("lose-a-coin"));
  assert.equal(t.outcome.stored.coins, 100);
  assert.equal(t.outcome.expectedCoins, 120);
  assert.equal(t.outcome.lostCoins, 20);
  assert.equal(t.outcome.overwrites, 1);
  assert.ok(missions(t.outcome).lost);
  assert.ok(!missions(t.outcome).fixed);
  assert.ok(verdict(t.outcome).some((l) => l.tone === "bad" && /last write won/.test(l.text)));
});

test("the same scenario is deterministic", () => {
  assert.deepEqual(simulate(preset("lose-a-coin")), simulate(preset("lose-a-coin")));
});

test("UpdateAsync alone keeps both servers' changes", () => {
  const sc = preset("lose-a-coin");
  sc.ops = sc.ops.map((o) => (o.kind === "set" ? { ...o, kind: "update" } : o));
  sc.ops.push({ lane: 1, slot: 2, kind: "earn" });
  const t = simulate(sc);
  // B loaded 100 before A saved, but its UpdateAsync adds only B's own 20 to the newest value.
  assert.equal(t.outcome.stored.coins, 140);
  assert.equal(t.outcome.lostCoins, 0);
  assert.equal(t.outcome.overwrites, 0);
});

test("the session lock plus UpdateAsync fixes the race, and a refusal shows", () => {
  const sc = preset("fix");
  sc.lock = true;
  sc.ops = sc.ops.map((o) => (o.kind === "set" ? { ...o, kind: "update" } : o));
  const t = simulate(sc);
  assert.equal(t.outcome.lostCoins, 0);
  assert.ok(t.outcome.lockDenials >= 1);
  assert.equal(t.outcome.stored.coins, 120);
  assert.ok(missions(t.outcome).fixed);
});

test("break-the-lock: B takes A's unrenewed lock after 45 s and A's blind write wipes B's coins", () => {
  const t = simulate(preset("break-the-lock"));
  assert.equal(t.outcome.lockTakeovers, 1);
  assert.equal(t.outcome.lostCoins, 20);
  assert.ok(missions(t.outcome).brokeLock);
  assert.ok(t.frames.some((f) => /45 seconds old and unrenewed/.test(f.text)));
});

test("break-the-lock is refused before 45 s", () => {
  const sc = preset("break-the-lock");
  sc.ops = sc.ops.filter((o) => !(o.lane === 1 && o.kind === "update")).map((o) => (o.lane === 1 && o.kind === "get" ? { ...o, slot: 10 } : o));
  const t = simulate(sc);
  assert.equal(t.outcome.lockTakeovers, 0);
  assert.ok(t.outcome.lockDenials >= 1);
});

test("crash-timing: refused early, admitted after the lock expires", () => {
  const t = simulate(preset("crash-timing"));
  assert.equal(t.outcome.denialsAfterCrash, 1);
  assert.equal(t.outcome.takeoversAfterCrash, 1);
  assert.equal(t.outcome.crashLostCoins, 20);
  assert.ok(missions(t.outcome).crashTiming);
  const last = t.frames.at(-1);
  assert.equal(last?.servers[1].loaded, true);
  assert.equal(last?.servers[1].savable, true);
});

test("duplicate: a retried UpdateAsync adds the item twice", () => {
  const t = simulate(preset("duplicate"));
  assert.equal(t.outcome.expectedItems, 1);
  assert.equal(t.outcome.duplicatedItems, 1);
  assert.deepEqual(t.outcome.stored.items, ["Speed Boost", "Speed Boost"]);
  assert.ok(missions(t.outcome).duplicated);
});

test("a crashed server never hears its answers and ignores later operations", () => {
  const ops: Op[] = [
    { lane: 0, slot: 0, kind: "get" },
    { lane: 0, slot: 2, kind: "crash" },
    { lane: 0, slot: 3, kind: "get" },
  ];
  const t = simulate({ v: 1, latencyMs: 1000, lock: false, ops });
  assert.equal(t.frames.at(-1)?.servers[0].alive, false);
  assert.ok(t.frames.some((f) => /is down/.test(f.text)));
});

test("frames are in time order and the horizon covers them", () => {
  const t = simulate(preset("break-the-lock"));
  for (let i = 1; i < t.frames.length; i++) assert.ok((t.frames[i]?.t ?? 0) >= (t.frames[i - 1]?.t ?? 0));
  assert.ok(t.horizonMs >= (t.frames.at(-1)?.t ?? 0));
});

test("sanitize accepts a round-tripped scenario and rejects junk", () => {
  const sc = preset("crash-timing");
  assert.deepEqual(sanitize(decodeScenario(encodeScenario(sc))), sc);
  assert.equal(sanitize(null), null);
  assert.equal(sanitize({ v: 2, ops: [] }), null);
  const bad = sanitize({ v: 1, latencyMs: 99999, lock: "yes", ops: [{ lane: 0, slot: 999, kind: "get" }, { lane: 0, slot: 1, kind: "nuke" }, { lane: 1, slot: 1, kind: "get" }, { lane: 1, slot: 1, kind: "set" }] });
  assert.deepEqual(bad, { v: 1, latencyMs: 3000, lock: false, ops: [{ lane: 1, slot: 1, kind: "get" }] });
});
