import assert from "node:assert/strict";
import { test } from "node:test";
import { MessageBus, PlaceDirectory, Scheduler, KeyValueStore, decodeScenario, encodeScenario, hexId, mulberry32, scenarioFromHash } from "./index";

test("the rng is seeded and repeatable", () => {
  const a = mulberry32(7);
  const b = mulberry32(7);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  assert.notEqual(mulberry32(8)(), mulberry32(7)());
  assert.match(hexId(mulberry32(3)), /^[0-9a-f]{4}$/);
});

test("scheduler order is exact", () => {
  const s = new Scheduler();
  const seen: string[] = [];
  s.at(10, "a", () => seen.push("a"));
  s.at(10, "b", () => seen.push("b"));
  s.at(5, "first", () => s.after(5, "nested", () => seen.push("nested")));
  s.runUntil(50);
  // "nested" is scheduled at t=5 for t=10, after a and b were queued for t=10.
  assert.deepEqual(seen, ["a", "b", "nested"]);
});

test("the store applies after one trip and answers after two", () => {
  const s = new Scheduler();
  const store = new KeyValueStore<{ n: number }>(s, { latencyMs: 100 }, (v) => ({ ...v }));
  store.seed("k", { n: 1 });
  let answered = -1;
  store.get("k", (r) => {
    if (r.ok) answered = s.now;
  });
  store.set("k", { n: 2 }, () => undefined);
  s.runUntil(1000);
  assert.equal(answered, 200);
  assert.deepEqual(store.peek("k"), { n: 2 });
  assert.equal(store.version("k"), 2);
});

test("update sees the newest value, and nil writes nothing", () => {
  const s = new Scheduler();
  const store = new KeyValueStore<{ n: number }>(s, { latencyMs: 10 }, (v) => ({ ...v }));
  store.seed("k", { n: 1 });
  store.set("k", { n: 5 }, () => undefined);
  const seenByCallback: Array<number | undefined> = [];
  store.update("k", (old) => {
    seenByCallback.push(old?.n);
    return { n: (old?.n ?? 0) + 1 };
  }, () => undefined);
  let wrote: boolean | undefined;
  s.after(100, "later", () =>
    store.update("k", () => undefined, (r) => {
      if (r.ok) wrote = r.wrote;
    }),
  );
  s.runUntil(1000);
  assert.deepEqual(seenByCallback, [5]);
  assert.deepEqual(store.peek("k"), { n: 6 });
  assert.equal(wrote, false);
});

test("outages fail requests and budgets delay them to the next minute", () => {
  const s = new Scheduler();
  const store = new KeyValueStore<number>(s, { latencyMs: 10, readsPerMinute: 2, queueLimit: 1 }, (v) => v);
  store.seed("k", 1);
  store.addOutage(500, 700);
  const errors: string[] = [];
  s.at(490, "in outage", () => store.get("k", (r) => !r.ok && errors.push(r.error)));
  const times: number[] = [];
  s.at(1000, "burst", () => {
    for (let i = 0; i < 4; i++) store.get("k", (r) => (r.ok ? times.push(s.now) : errors.push(r.error)));
  });
  s.runUntil(130000);
  assert.equal(errors[0], "503 the store is unreachable");
  assert.equal(errors.filter((e) => e.startsWith("304")).length, 1);
  // Two reads fit, one waits for the next window (60 s), the rest overflow the one-slot queue.
  assert.equal(times.length, 3);
  assert.ok(times.some((t) => t >= 60000));
  assert.equal(store.stats.throttled, 1);
});

test("the bus loses and delays messages by seed, repeatably", () => {
  const run = () => {
    const s = new Scheduler();
    const bus = new MessageBus<string>(s, mulberry32(42), { latencyMs: 100, jitterMs: 50, lossRate: 0.5 });
    const got: string[] = [];
    for (const id of ["L1", "L2", "L3", "L4"]) bus.subscribe("t", id, (p) => got.push(`${id}@${s.now}:${p}`));
    const d = bus.publish("t", "m", "hi");
    s.runUntil(1000);
    return { got, d, stats: bus.stats };
  };
  const one = run();
  assert.deepEqual(one, run());
  assert.equal(one.stats.dropped + one.stats.delivered, 4);
  const all = new MessageBus<string>(new Scheduler(), mulberry32(1), { latencyMs: 0, jitterMs: 0, lossRate: 1 });
  all.subscribe("t", "x", () => assert.fail("must be dropped"));
  assert.equal(all.publish("t", "m", "p")[0]?.dropped, true);
});

test("a new ReservedServerId creates a server and later teleports join it", () => {
  const s = new Scheduler();
  const dir = new PlaceDirectory(s, 100, 2);
  dir.addPlace({ id: "lobby", name: "Lobby" });
  dir.addPlace({ id: "yard", name: "Yard" });
  const lobby = dir.start("lobby", 10, "L1");
  for (const p of ["a", "b", "c"]) dir.enter(lobby.id, p);
  const results: string[] = [];
  const send = (player: string, extra: { inject?: "Flooded" } = {}) =>
    dir.teleport({ player, from: "L1", placeId: "yard", reservedServerId: "abcd", data: { m: 1 }, ...extra }, (r) =>
      results.push(r.ok ? `${r.player}:ok:${r.server.id}` : `${r.player}:${r.failure}`),
    );
  send("a");
  send("b");
  send("c");
  s.runUntil(1000);
  assert.deepEqual(results, ["a:ok:yard-1", "b:ok:yard-1", "c:Full"]);
  assert.deepEqual(dir.findReserved("yard", "abcd")?.players, ["a", "b"]);
  assert.deepEqual(lobby.players, ["c"]);
  send("c", { inject: "Flooded" });
  s.runUntil(2000);
  assert.equal(results.at(-1), "c:Flooded");
});

test("a player who leaves mid-teleport cancels it", () => {
  const s = new Scheduler();
  const dir = new PlaceDirectory(s, 100, 4);
  dir.start("lobby", 4, "L1");
  dir.enter("L1", "a");
  let result = "";
  dir.teleport({ player: "a", from: "L1", placeId: "yard", reservedServerId: "x" }, (r) => (result = r.ok ? "ok" : r.failure));
  s.at(50, "drop", () => dir.cancel("a"));
  s.runUntil(500);
  assert.equal(result, "PlayerLeft");
  assert.equal(dir.findReserved("yard", "x"), undefined);
});

test("scenarios round-trip through the hash", () => {
  const scenario = { v: 1, name: "café", ops: [{ at: 3, kind: "get" }] };
  const text = encodeScenario(scenario);
  assert.match(text, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeScenario(text), scenario);
  assert.equal(decodeScenario("%%%not base64"), undefined);
  assert.equal(scenarioFromHash(`#sim-x=${text}`, "sim-x"), text);
  assert.equal(scenarioFromHash("#sim-x", "sim-x"), undefined);
});
