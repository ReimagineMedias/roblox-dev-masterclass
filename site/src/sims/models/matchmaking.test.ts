import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeScenario, encodeScenario } from "../core";
import { PRESETS, WAIT_LIMIT_S, sanitize, simulate, tuned, type MqScenario } from "./matchmaking";

const preset = (name: string): MqScenario => {
  const p = PRESETS[name];
  assert.ok(p, name);
  return structuredClone(p.scenario);
};

test("four players across two lobbies form one match and everyone is teleported", () => {
  const t = simulate(preset("start"));
  assert.equal(t.outcome.matches, 1);
  assert.equal(t.outcome.teleported, 4);
  assert.equal(t.outcome.duplicates, 0);
  assert.equal(t.outcome.stranded, 0);
  assert.ok(t.outcome.maxWaitS <= WAIT_LIMIT_S);
  assert.ok(t.frames.some((f) => /ReadAsync\(4\)/.test(f.text)));
});

test("a matcher that crashes before RemoveAsync lets the tickets come back and forms a duplicate match", () => {
  const t = simulate(preset("crash"));
  assert.equal(t.outcome.crashed, true);
  assert.equal(t.outcome.reappearedAfterCrash, 4);
  assert.equal(t.outcome.matches, 2);
  assert.equal(t.outcome.duplicates, 4);
  assert.ok(!tuned(t.outcome));
  const second = t.frames.at(-1)?.matches[1];
  assert.equal(second?.ghosts.length, 4, "the second match is made of stale tickets");
});

test("dedupe stops the second match after a crash", () => {
  const sc = preset("crash");
  sc.dedupe = true;
  const t = simulate(sc);
  assert.equal(t.outcome.matches, 1);
  assert.equal(t.outcome.duplicates, 0);
  assert.equal(t.outcome.dedupedTickets, 4);
  assert.ok(tuned(t.outcome));
});

test("with every message lost, the polling backup teleports the players", () => {
  const t = simulate(preset("lossy"));
  assert.equal(t.outcome.droppedMessages, 3);
  assert.equal(t.outcome.rescuedByPoll, 4);
  assert.equal(t.outcome.stranded, 0);
  assert.ok(t.outcome.maxWaitS > 3, "polling is slower than the message would have been");
  const noPoll = preset("lossy");
  noPoll.poll = false;
  const stuck = simulate(noPoll);
  assert.equal(stuck.outcome.stranded, 4);
  assert.equal(stuck.outcome.rescuedByPoll, 0);
});

test("tickets that expire before the group is complete strand the players until the TTL is raised", () => {
  const t = simulate(preset("expiry"));
  assert.equal(t.outcome.matches, 0);
  assert.ok(t.outcome.expiredTickets >= 3);
  assert.equal(t.outcome.stranded, 4);
  const fixed = preset("expiry");
  fixed.ttl = 30;
  assert.equal(simulate(fixed).outcome.teleported, 4);
});

test("a player who leaves keeps a stale ticket in the queue", () => {
  const sc = preset("start");
  sc.ops.push({ at: 2, kind: "leave", n: 1 });
  sc.ops.push({ at: 3, kind: "join", lobby: 0 });
  const t = simulate(sc);
  assert.equal(t.outcome.leavers, 1);
  const m = t.frames.at(-1)?.matches[0];
  assert.deepEqual(m?.ghosts, [1], "P1's stale ticket was matched");
  assert.equal(t.outcome.teleported, 3);
});

test("tune: the preset fails, and the three knobs fix it", () => {
  const start = simulate(preset("tune"));
  assert.ok(!tuned(start.outcome));
  const sc = preset("tune");
  sc.ttl = 30;
  sc.poll = true;
  sc.dedupe = true;
  const t = simulate(sc);
  assert.equal(t.outcome.teleported, 8);
  assert.equal(t.outcome.duplicates, 0);
  assert.ok(t.outcome.maxWaitS <= WAIT_LIMIT_S, `max wait ${t.outcome.maxWaitS}`);
  assert.ok(tuned(t.outcome));
});

test("a bigger group size needs more players", () => {
  const sc = preset("start");
  sc.groupSize = 5;
  const t = simulate(sc);
  assert.equal(t.outcome.matches, 0);
  assert.equal(t.outcome.stranded, 4);
});

test("runs are deterministic, frames ordered", () => {
  const a = simulate(preset("tune"));
  assert.deepEqual(a, simulate(preset("tune")));
  for (let i = 1; i < a.frames.length; i++) assert.ok((a.frames[i]?.t ?? 0) >= (a.frames[i - 1]?.t ?? 0));
});

test("sanitize round-trips and clamps", () => {
  const sc = preset("tune");
  assert.deepEqual(sanitize(decodeScenario(encodeScenario(sc))), sc);
  assert.equal(sanitize(5), null);
  const odd = sanitize({ v: 1, groupSize: 99, ttl: -4, loss: 500, ops: [{ at: 1, kind: "join", lobby: 9 }, { at: 1, kind: "dance" }] });
  assert.deepEqual(odd, { v: 1, groupSize: 6, ttl: 3, loss: 100, poll: true, dedupe: false, crashFirst: false, ops: [{ at: 1, kind: "join", lobby: 2 }] });
});
