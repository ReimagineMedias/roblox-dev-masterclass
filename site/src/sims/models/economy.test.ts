import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeScenario, encodeScenario } from "../core";
import { ARCHETYPES, GAME_KNOBS, PRESETS, REBUILDS, allInBands, dailySource, inBands, purchases, sanitize, simulate, simulateAll, stepCost, trackCosts } from "./economy";

const archetype = (id: string) => {
  const a = ARCHETYPES.find((x) => x.id === id);
  assert.ok(a, id);
  return a;
};

test("stepCost matches ProgressionCurves for each mode", () => {
  assert.equal(stepCost(1, 200, 2, "exp"), 200);
  assert.equal(stepCost(2, 200, 2, "exp"), 400);
  assert.equal(stepCost(3, 60, 1.8, "exp"), 194);
  assert.equal(stepCost(3, 10, 5, "linear"), 20);
  assert.equal(stepCost(2, 10, 2, "poly"), 40);
});

test("one pass through the upgrade tracks is sorted, cheapest first", () => {
  const pass = trackCosts();
  // upgrades.json at m16: the 2-tier wrench (200, 400) and the 3-tier drone shield (60, 108, 194).
  assert.deepEqual(pass, [60, 108, 194, 200, 400]);
  assert.equal(REBUILDS, 80);
  // Speed first, then 81 passes (the first purchase plus 80 rebuilds).
  assert.equal(purchases().length, 1 + 81 * 5);
  assert.equal(purchases(100, 0).length, 6);
});

test("dailySource scales only pad pickups with the event multiplier", () => {
  const casual = archetype("Casual");
  assert.equal(dailySource(casual, GAME_KNOBS), 3 * (4 * 5 + 10 + 0.5 * 8));
  const doubled = dailySource(casual, { ...GAME_KNOBS, eventMultiplier: 2 });
  assert.equal(doubled - dailySource(casual, GAME_KNOBS), 3 * 4 * 5);
  assert.equal(dailySource(casual, { ...GAME_KNOBS, questPerDay: 30 }) - dailySource(casual, GAME_KNOBS), 30);
});

test("the m16 economy keeps every player type inside its bands", () => {
  const results = simulateAll(GAME_KNOBS);
  assert.ok(allInBands(results), results.map((r) => `${r.id}:${r.reason}`).join(" "));
  for (const r of results) {
    assert.equal(r.days.length, 30);
    assert.ok(r.totalSpent <= r.totalEarned);
    assert.equal(r.days.at(-1)?.balance, r.balance);
  }
});

test("upkeep is paid before upgrades and the balance never goes negative", () => {
  const r = simulate(archetype("Regular"), { ...GAME_KNOBS, shieldPrice: 150, repairPrice: 100 });
  assert.ok(r.days.every((d) => d.balance >= 0));
  // Regular earns 384 a day; upkeep is 8 * 20 + 150 = 310, so at most 74 a day is left for upgrades.
  assert.equal(r.days[0]?.upkeep, 310);
});

test("without the rebuild loop coins pile up for every player type", () => {
  const results = simulateAll(PRESETS["no-rebuild"]!.knobs);
  assert.ok(!allInBands(results));
  const reasons = Object.fromEntries(results.map((r) => [r.id, r.reason]));
  assert.deepEqual(reasons, { Casual: "balance-high", Regular: "inflation", Grinder: "inflation" });
  for (const r of results) assert.equal(r.upgradesBought, 6);
});

test("the price hike starves the Regular through upkeep", () => {
  const results = simulateAll(PRESETS.stingy!.knobs);
  const reasons = Object.fromEntries(results.map((r) => [r.id, r.reason]));
  assert.deepEqual(reasons, { Casual: "ok", Regular: "starved", Grinder: "ok" });
  const regular = results.find((r) => r.id === "Regular");
  assert.ok(regular && regular.upkeepShare > 0.5 && regular.sinkRatio <= 1);
});

test("inBands checks inflation, balance-high, starved, then balance-low", () => {
  const a = { ...archetype("Regular"), minBalance: 10 };
  assert.equal(inBands(a, { balance: 9999, sinkRatio: 0.1, upkeepShare: 0.9 }).reason, "inflation");
  assert.equal(inBands(a, { balance: 9999, sinkRatio: 0.9, upkeepShare: 0.9 }).reason, "balance-high");
  assert.equal(inBands(a, { balance: 0, sinkRatio: 0.9, upkeepShare: 0.9 }).reason, "starved");
  assert.equal(inBands(a, { balance: 0, sinkRatio: 0.9, upkeepShare: 0.2 }).reason, "balance-low");
  // No maximum Sink Ratio: spending everything on chosen goals is healthy.
  assert.equal(inBands(a, { balance: 100, sinkRatio: 1, upkeepShare: 0.2 }).reason, "ok");
});

test("a never-ending triple-coin event overflows the Grinder only", () => {
  const results = simulateAll(PRESETS.event!.knobs);
  const grinder = results.find((r) => r.id === "Grinder");
  assert.equal(grinder?.reason, "balance-high");
  assert.ok(results.filter((r) => r.id !== "Grinder").every((r) => r.ok));
});

test("restoring the rebuilds fixes the default preset", () => {
  const k = { ...PRESETS["no-rebuild"]!.knobs, rebuilds: 31 };
  assert.ok(allInBands(simulateAll(k)));
  // The Grinder is the last to come inside: 30 rebuilds still leave it over 4000 coins.
  const short = simulateAll({ ...k, rebuilds: 30 });
  assert.deepEqual(short.filter((r) => !r.ok).map((r) => r.id), ["Grinder"]);
});

test("rebuilds up to 80 fit the knob", () => {
  const k = { ...PRESETS["no-rebuild"]!.knobs, rebuilds: 80 };
  assert.ok(allInBands(simulateAll(k)));
});

test("sanitize clamps knobs and fills gaps from the game values", () => {
  const s = sanitize({ v: 1, knobs: { coinValue: 999, shieldPrice: "x", rebuilds: -4 } });
  assert.ok(s);
  assert.equal(s.knobs.coinValue, 20);
  assert.equal(s.knobs.shieldPrice, GAME_KNOBS.shieldPrice);
  assert.equal(s.knobs.rebuilds, 0);
  assert.equal(sanitize({ v: 2, knobs: {} }), null);
  assert.equal(sanitize("nope"), null);
  const round = sanitize(decodeScenario(encodeScenario({ v: 1, knobs: PRESETS.stingy!.knobs })));
  assert.deepEqual(round?.knobs, PRESETS.stingy!.knobs);
});
