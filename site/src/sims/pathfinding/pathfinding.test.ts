import assert from "node:assert/strict";
import { test } from "node:test";
import { initial, luau, pathStatus, presetOf, reduce, type State } from "./session";
import { blockMap, Cell, COST_NEVER, createSearch, idx, runSearch, stepSearch, waypointIndices, type Grid } from "./search";

const COSTS = { sand: 3, water: 20 };

const gridOf = (rows: string[]): Grid => ({
  w: rows[0]!.length,
  h: rows.length,
  cells: rows.join("").split("").map((c) => (c === "#" ? Cell.Crate : c === "s" ? Cell.Sand : c === "~" ? Cell.Water : Cell.Open)),
});

test("A* finds the straight line on an open grid", () => {
  const g = gridOf(["......", "......", "......"]);
  const s = runSearch(g, idx(g, 0, 1), idx(g, 5, 1), blockMap(g, 1, COSTS), COSTS);
  assert.equal(s.status, "Success");
  assert.equal(s.path.length, 6);
  assert.equal(s.g[s.goal], 5);
});

test("the open and closed sets are visible while stepping, and a step does not mutate", () => {
  const g = gridOf([".....", ".....", "....."]);
  const b = blockMap(g, 1, COSTS);
  const s0 = createSearch(g, 0, 14, b);
  assert.deepEqual(s0.open, [0]);
  const s1 = stepSearch(g, s0, b, COSTS);
  assert.deepEqual(s0.open, [0]);
  assert.deepEqual(s1.closed, [0]);
  assert.equal(s1.open.length, 3);
  assert.equal(s1.expansions, 1);
});

test("walls force a detour and a sealed wall gives NoPath", () => {
  const g = gridOf([".#...", ".#...", ".#...", "....."]);
  const s = runSearch(g, 0, 4, blockMap(g, 1, COSTS), COSTS);
  assert.equal(s.status, "Success");
  assert.ok(s.path.includes(idx(g, 1, 3)));
  const sealed = gridOf([".#...", ".#...", ".#...", ".#..."]);
  assert.equal(runSearch(sealed, 0, 4, blockMap(sealed, 1, COSTS), COSTS).status, "NoPath");
});

test("no cutting corners between two diagonal crates", () => {
  const g = gridOf([".#", "#."]);
  assert.equal(runSearch(g, 0, 3, blockMap(g, 1, COSTS), COSTS).status, "NoPath");
});

test("agent radius closes a one-square gap", () => {
  const g = gridOf(["...#...", "...#...", ".......", "...#...", "...#..."]);
  const r1 = runSearch(g, idx(g, 0, 2), idx(g, 6, 2), blockMap(g, 1, COSTS), COSTS);
  assert.equal(r1.status, "Success");
  assert.ok(r1.path.includes(idx(g, 3, 2)));
  const r2 = runSearch(g, idx(g, 0, 2), idx(g, 6, 2), blockMap(g, 2, COSTS), COSTS);
  assert.equal(r2.status, "NoPath");
});

test("material cost steers the path; the never value is impassable", () => {
  const g = gridOf(["......", ".ssss.", "......"]);
  const cheap = runSearch(g, idx(g, 0, 1), idx(g, 5, 1), blockMap(g, 1, { sand: 1, water: 20 }), { sand: 1, water: 20 });
  assert.ok(cheap.path.some((c) => g.cells[c] === Cell.Sand));
  const dear = runSearch(g, idx(g, 0, 1), idx(g, 5, 1), blockMap(g, 1, { sand: 10, water: 20 }), { sand: 10, water: 20 });
  assert.ok(!dear.path.some((c) => g.cells[c] === Cell.Sand));
  const never = { sand: COST_NEVER, water: 20 };
  assert.ok(!runSearch(g, idx(g, 0, 1), idx(g, 5, 1), blockMap(g, 1, never), never).path.some((c) => g.cells[c] === Cell.Sand));
});

test("waypoints: start, corners, spacing and the goal", () => {
  const g = gridOf(["..........", "..........", ".........."]);
  const straight = Array.from({ length: 10 }, (_, i) => i);
  assert.deepEqual(waypointIndices(g, straight, 4), [0, 4, 8, 9]);
  const bent = [0, 1, 2, 12, 22];
  assert.deepEqual(waypointIndices(g, bent, 8), [0, 2, 4]);
});

const drive = (s: State, n: number): State => {
  for (let i = 0; i < n; i++) s = reduce(s, { t: "tick", dt: 0.25 });
  return s;
};

test("yard: a crate ahead fires Blocked and the crawler re-paths from where it stands", () => {
  let s = reduce(initial("yard"), { t: "compute" });
  assert.equal(pathStatus(s), "Success");
  s = drive(s, 4);
  const stood = s.agent;
  assert.notEqual(stood, s.home);
  const ahead = s.walker!.cells[s.walker!.at + 3]!;
  s = reduce(s, { t: "paint", cell: ahead, tool: "crate" });
  assert.equal(s.repaths, 1);
  assert.ok(s.log.some((l) => l.startsWith("Blocked(")));
  assert.equal(s.walker!.cells[0], stood, "new path starts where the crawler stands");
  assert.ok(!s.walker!.cells.includes(ahead));
  assert.equal(s.progress.every(Boolean), true);
  assert.equal(s.done, true);
});

test("yard: a crate off the path does nothing; one behind the crawler does not re-path", () => {
  let s = drive(reduce(initial("yard"), { t: "compute" }), 5);
  const behind = s.walker!.cells[1]!;
  s = reduce(s, { t: "paint", cell: behind, tool: "crate" });
  assert.equal(s.repaths, 0);
  assert.ok(s.log[0]!.includes("already past"));
  s = reduce(s, { t: "paint", cell: idx(s.grid, 19, 11), tool: "crate" });
  assert.equal(s.repaths, 0);
  assert.equal(s.done, false);
});

test("without a Blocked handler the stuck timer re-paths after the limit", () => {
  let s = reduce(initial("yard"), { t: "compute" });
  s = reduce(s, { t: "set", handleBlocked: false });
  s = drive(s, 3);
  const nextCell = s.walker!.cells[s.walker!.at + 1]!;
  s = reduce(s, { t: "paint", cell: nextCell, tool: "crate" });
  assert.equal(s.repaths, 0);
  s = drive(s, 7);
  assert.equal(s.repaths, 0);
  assert.ok(s.walker!.stuckFor > 1.5);
  s = drive(s, 1);
  assert.equal(s.repaths, 1);
  assert.ok(s.log.some((l) => l.startsWith("Stuck for")));
  assert.equal(s.walker!.stuckFor, 0);
});

test("a crate placed before the crawler starts just recomputes the path", () => {
  let s = reduce(initial("yard"), { t: "compute" });
  const mid = s.walker!.cells[5]!;
  s = reduce(s, { t: "paint", cell: mid, tool: "crate" });
  assert.equal(s.repaths, 0);
  assert.ok(!s.walker!.cells.includes(mid));
  assert.equal(s.done, false, "the yard goal needs a mid-walk re-path");
});

test("gap goal: path through the gap, then radius 2 goes around", () => {
  let s = reduce(initial("gap"), { t: "compute" });
  assert.equal(s.progress[0], true);
  assert.equal(s.progress[1], false);
  s = reduce(s, { t: "set", radius: 2 });
  assert.equal(pathStatus(s), "Success");
  assert.equal(s.done, true);
});

test("river goal: wade first, then a high Water cost takes the bridge", () => {
  let s = reduce(initial("river"), { t: "compute" });
  assert.equal(s.progress[0], true);
  assert.equal(s.done, false);
  s = reduce(s, { t: "set", water: 20 });
  assert.equal(s.done, true);
});

test("sealed goal: NoPath, then open it again", () => {
  let s = reduce(initial("sealed"), { t: "compute" });
  const gapCell = idx(s.grid, 9, 6);
  s = reduce(s, { t: "paint", cell: gapCell, tool: "crate" });
  assert.equal(pathStatus(s), "NoPath");
  assert.equal(s.progress[0], true);
  s = reduce(s, { t: "paint", cell: gapCell, tool: "erase" });
  assert.equal(pathStatus(s), "Success");
  assert.equal(s.done, true);
});

test("moving the goal onto a crate is refused; the agent and goal squares are not paintable", () => {
  let s = reduce(initial("yard"), { t: "compute" });
  const crate = s.grid.cells.indexOf(Cell.Crate);
  const moved = reduce(s, { t: "place", which: "goal", cell: crate });
  assert.equal(moved.goal, s.goal);
  assert.equal(reduce(s, { t: "paint", cell: s.agent, tool: "crate" }), s);
  s = reduce(s, { t: "place", which: "goal", cell: idx(s.grid, 17, 9) });
  assert.equal(s.goal, idx(s.grid, 17, 9));
  assert.equal(pathStatus(s), "Success");
});

test("stepping the search reaches the same answer as running it", () => {
  let s = initial("yard");
  for (let i = 0; i < 2000 && pathStatus(s) === null; i++) s = reduce(s, { t: "step-search" });
  assert.equal(pathStatus(s), "Success");
  const full = reduce(initial("yard"), { t: "compute" });
  assert.deepEqual(s.search!.path, full.search!.path);
});

test("luau shows agent parameters, costs and the Blocked handler", () => {
  const s = reduce(initial("yard"), { t: "compute" });
  const src = luau(s);
  assert.match(src, /AgentRadius = 2,/);
  assert.match(src, /Costs = \{ Sand = 3, Water = 20 \}/);
  assert.match(src, /path\.Blocked:Connect/);
  assert.match(src, /Enum\.PathStatus\.Success/);
  const off = luau(reduce(s, { t: "set", handleBlocked: false, water: COST_NEVER }));
  assert.ok(!off.includes("Blocked:Connect"));
  assert.match(off, /Water = math\.huge/);
});

test("unknown preset falls back to yard", () => {
  assert.equal(presetOf("x").key, "yard");
});
