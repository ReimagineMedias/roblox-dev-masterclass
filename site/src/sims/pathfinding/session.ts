import { blockMap, Cell, COST_NEVER, createSearch, idx, runSearch, STUDS_PER_SQUARE, stepSearch, waypointIndices, xOf, yOf, type Costs, type Grid, type Search } from "./search";

/** Legend: . open  # crate  s sand  ~ water  A crawler  G goal. */
const WIDTH = 20;

interface PresetDef {
  label: string;
  goal: string;
  parts: string[];
  rows: string[];
  radius: number;
  costs: Costs;
}

const EMPTY = "....................";

export const PRESETS: Record<string, PresetDef> = {
  yard: {
    label: "Yard",
    goal: "Drop a crate on the crawler's path while it walks, and watch it re-path around the crate without walking back to the start.",
    parts: ["The crawler is walking", "A crate lands ahead of it: Blocked fires", "It re-paths from where it stands and reaches a new route"],
    rows: [
      EMPTY,
      "........#.....#.....",
      "........#.....#.....",
      "........#.....#.....",
      ".A......#.....#...G.",
      EMPTY,
      "....sss.............",
      "....sss........##...",
      EMPTY,
      EMPTY,
      EMPTY,
      EMPTY,
    ],
    radius: 1,
    costs: { sand: 3, water: 20 },
  },
  gap: {
    label: "Gap",
    goal: "A one-square gap between crates is on the path. Raise the agent radius until the path goes around instead.",
    parts: ["A path runs through the one-square gap", "Radius 2 or more: the path goes around the wall"],
    rows: [
      "........#...........",
      "........#...........",
      "........#...........",
      "........#...........",
      "........#...........",
      ".A................G.",
      "........#...........",
      "........#...........",
      "........#...........",
      EMPTY,
      EMPTY,
      EMPTY,
    ],
    radius: 1,
    costs: { sand: 3, water: 20 },
  },
  river: {
    label: "River",
    goal: "The crawler wades straight through the water. Raise the Water cost until the path takes the bridge.",
    parts: ["A path wades through Water", "The path takes the bridge and touches no Water"],
    rows: [
      ".........~~.........",
      ".........~~.........",
      ".........~~.........",
      ".........~~.........",
      ".........~~.........",
      ".A.......~~.......G.",
      ".........~~.........",
      ".........~~.........",
      ".........~~.........",
      ".........~~.........",
      EMPTY,
      ".........~~.........",
    ],
    radius: 1,
    costs: { sand: 3, water: 1 },
  },
  sealed: {
    label: "Sealed",
    goal: "Block the only way through with a crate so the status becomes NoPath, then open it again to get Success.",
    parts: ["Status is NoPath", "Status is Success again"],
    rows: [
      ".........#..........",
      ".........#..........",
      ".........#..........",
      ".........#..........",
      ".........#..........",
      ".A.......#........G.",
      EMPTY,
      ".........#..........",
      ".........#..........",
      ".........#..........",
      ".........#..........",
      ".........#..........",
    ],
    radius: 1,
    costs: { sand: 3, water: 20 },
  },
};

export const DEFAULT_PRESET = "yard";

export function presetOf(name: string | undefined): { key: string; preset: PresetDef } {
  const key = name && Object.hasOwn(PRESETS, name) ? name : DEFAULT_PRESET;
  return { key, preset: PRESETS[key] as PresetDef };
}

export type Tool = "crate" | "sand" | "water" | "erase" | "agent" | "goal";

export interface Walker {
  cells: number[];
  waypoints: number[];
  /** Index into `cells` of the square the crawler stands on. */
  at: number;
  stuckFor: number;
}

export interface State {
  preset: string;
  grid: Grid;
  costs: Costs;
  radius: number;
  /** WaypointSpacing in squares. */
  spacing: number;
  agent: number;
  home: number;
  goal: number;
  search: Search | null;
  walker: Walker | null;
  /** True once the crawler has started walking this path. */
  started: boolean;
  handleBlocked: boolean;
  /** Seconds without progress before the crawler counts as stuck. */
  stuckLimit: number;
  log: string[];
  repaths: number;
  progress: boolean[];
  done: boolean;
}

export type Action =
  | { t: "paint"; cell: number; tool: "crate" | "sand" | "water" | "erase" }
  | { t: "place"; which: "agent" | "goal"; cell: number }
  | { t: "compute" }
  | { t: "step-search" }
  | { t: "tick"; dt: number }
  | { t: "home" }
  | { t: "set"; radius?: number; spacing?: number; sand?: number; water?: number; handleBlocked?: boolean; stuckLimit?: number }
  | { t: "reset"; preset: string };

export function initial(presetName: string | undefined): State {
  const { key, preset } = presetOf(presetName);
  const cells: number[] = [];
  let agent = 0;
  let goal = 0;
  preset.rows.forEach((row, y) => {
    for (let x = 0; x < WIDTH; x++) {
      const ch = row[x] ?? ".";
      cells.push(ch === "#" ? Cell.Crate : ch === "s" ? Cell.Sand : ch === "~" ? Cell.Water : Cell.Open);
      if (ch === "A") agent = y * WIDTH + x;
      if (ch === "G") goal = y * WIDTH + x;
    }
  });
  return {
    preset: key,
    grid: { w: WIDTH, h: preset.rows.length, cells },
    costs: { ...preset.costs },
    radius: preset.radius,
    spacing: 4,
    agent,
    home: agent,
    goal,
    search: null,
    walker: null,
    started: false,
    handleBlocked: true,
    stuckLimit: 2,
    log: ["Ready. Compute a path, or step the search to watch it."],
    repaths: 0,
    progress: preset.parts.map(() => false),
    done: false,
  };
}

const say = (s: State, line: string): State => ({ ...s, log: [line, ...s.log].slice(0, 8) });
const name = (g: Grid, i: number) => `(${xOf(g, i)}, ${yOf(g, i)})`;

function walkerFrom(s: State, search: Search): Walker | null {
  if (search.status !== "Success") return null;
  return { cells: search.path, waypoints: waypointIndices(s.grid, search.path, s.spacing), at: 0, stuckFor: 0 };
}

/** Run a full search from the crawler's square, like ComputeAsync. */
function compute(s: State, reason: string): State {
  const blocked = blockMap(s.grid, s.radius, s.costs);
  const search = runSearch(s.grid, s.agent, s.goal, blocked, s.costs);
  const walker = walkerFrom(s, search);
  const line =
    search.status === "Success"
      ? `${reason}: Status Success, ${search.path.length} squares, ${walker?.waypoints.length ?? 0} waypoints, ${search.expansions} squares searched.`
      : `${reason}: Status NoPath after searching ${search.expansions} squares.`;
  return judge(say({ ...s, search, walker, started: false }, line));
}

const touches = (s: State, cells: number[]) => cells.some((c) => s.grid.cells[c] === Cell.Water);

/** Update the goal progress from the current search. */
function judge(s: State): State {
  const search = s.search;
  const p = [...s.progress];
  const set = (i: number, v: boolean) => {
    if (v) p[i] = true;
  };
  if (search && s.preset === "gap") {
    const gapCells = [idx(s.grid, 8, 5)];
    const ok = search.status === "Success";
    set(0, ok && search.path.some((c) => gapCells.includes(c)));
    set(1, p[0] === true && s.radius >= 2 && ok && !search.path.some((c) => gapCells.includes(c)));
  }
  if (search && s.preset === "river") {
    const ok = search.status === "Success";
    set(0, ok && touches(s, search.path));
    set(1, p[0] === true && ok && !touches(s, search.path));
  }
  if (search && s.preset === "sealed") {
    set(0, search.status === "NoPath");
    set(1, p[0] === true && search.status === "Success");
  }
  return { ...s, progress: p, done: p.length > 0 && p.every(Boolean) };
}

/** A re-path from mid-walk: this is what the yard goal wants to see. */
function repath(s: State, reason: string): State {
  const before = s.agent;
  const next = compute({ ...s, started: true }, reason);
  const ok = next.search?.status === "Success";
  let out: State = { ...next, started: true, repaths: s.repaths + 1 };
  if (s.preset === "yard") {
    const p = [...out.progress];
    if (before !== s.home && ok && p[1] === true) p[2] = true;
    out = { ...out, progress: p, done: p.every(Boolean) };
  }
  return out;
}

export function pathStatus(s: State): "Success" | "NoPath" | null {
  return s.search && s.search.status !== "running" ? s.search.status : null;
}

export function reduce(s: State, a: Action): State {
  switch (a.t) {
    case "reset":
      return initial(a.preset);
    case "compute":
      return compute(s, "ComputeAsync");
    case "home": {
      const next = { ...s, agent: s.home, walker: null, search: null, started: false };
      return say(next, "Crawler back at its start.");
    }
    case "place": {
      if (a.cell === (a.which === "agent" ? s.goal : s.agent)) return s;
      if (s.grid.cells[a.cell] === Cell.Crate) return say(s, "That square is a crate.");
      const next = a.which === "agent" ? { ...s, agent: a.cell, home: a.cell } : { ...s, goal: a.cell };
      const had = s.search !== null;
      const moved = { ...next, walker: null, search: null, started: false };
      return had ? compute(moved, "ComputeAsync") : say(moved, `${a.which === "agent" ? "Crawler" : "Goal"} moved to ${name(s.grid, a.cell)}.`);
    }
    case "paint": {
      if (a.cell === s.agent || a.cell === s.goal) return s;
      const kind = a.tool === "crate" ? Cell.Crate : a.tool === "sand" ? Cell.Sand : a.tool === "water" ? Cell.Water : Cell.Open;
      if (s.grid.cells[a.cell] === kind) return s;
      const cells = [...s.grid.cells];
      cells[a.cell] = kind;
      let next: State = { ...s, grid: { ...s.grid, cells } };
      if (kind !== Cell.Crate) {
        // Terrain or erased squares change costs; a path that has not started is simply computed again.
        return next.search && !next.started ? compute(next, "ComputeAsync") : next;
      }
      const w = next.walker;
      const k = w ? w.cells.indexOf(a.cell) : -1;
      if (!w || k < 0) {
        next = say(next, `Crate at ${name(s.grid, a.cell)}: not on the path.`);
        return next.search && !next.started ? compute(next, "ComputeAsync") : next;
      }
      if (!next.started) return compute(next, "ComputeAsync");
      const blockedWp = w.waypoints.findIndex((c) => c >= k);
      const nextWp = w.waypoints.findIndex((c) => c > w.at);
      if (k <= w.at) return say(next, `Blocked(${blockedWp + 1}) fired, but the crawler is already past it. No re-path.`);
      next = say(next, `Blocked(${blockedWp + 1}) fired: waypoint ${blockedWp + 1} is ahead of waypoint ${nextWp + 1}.`);
      const p = [...next.progress];
      if (s.preset === "yard") p[1] = true;
      next = { ...next, progress: p };
      return next.handleBlocked ? repath(next, "Re-path") : say(next, "No Blocked handler: the crawler keeps walking into the crate.");
    }
    case "step-search": {
      const blocked = blockMap(s.grid, s.radius, s.costs);
      const cur = s.search && s.search.status === "running" ? s.search : createSearch(s.grid, s.agent, s.goal, blocked);
      const fresh = cur.expansions === 0 && cur.status === "running";
      const stepped = stepSearch(s.grid, cur, blocked, s.costs);
      let next: State = { ...s, search: stepped, started: false };
      if (stepped.status !== "running") {
        next = { ...next, walker: walkerFrom(next, stepped) };
        next = judge(say(next, stepped.status === "Success" ? `Search finished: Success, ${stepped.path.length} squares.` : "Search finished: NoPath."));
      } else if (fresh) {
        next = say({ ...next, walker: null }, "Search started: the open set holds the crawler's square.");
      }
      return next;
    }
    case "tick": {
      const w = s.walker;
      if (!w || w.at >= w.cells.length - 1) return s;
      const nextCell = w.cells[w.at + 1] as number;
      let next: State = { ...s, started: true };
      if (s.grid.cells[nextCell] === Cell.Crate) {
        const stuckFor = w.stuckFor + a.dt;
        next = { ...next, walker: { ...w, stuckFor } };
        if (stuckFor >= s.stuckLimit) return repath(say(next, `Stuck for ${stuckFor.toFixed(1)} s: re-path.`), "Re-path");
        return next;
      }
      const at = w.at + 1;
      next = { ...next, agent: nextCell, walker: { ...w, at, stuckFor: 0 } };
      if (s.preset === "yard" && nextCell !== s.home) next = { ...next, progress: next.progress.map((v, i) => (i === 0 ? true : v)) };
      if (at === w.cells.length - 1) return say(next, `Reached the goal at ${name(s.grid, nextCell)}.`);
      return next;
    }
    case "set": {
      let next = { ...s };
      if (a.radius !== undefined) next.radius = a.radius;
      if (a.spacing !== undefined) next.spacing = a.spacing;
      if (a.sand !== undefined) next.costs = { ...next.costs, sand: a.sand };
      if (a.water !== undefined) next.costs = { ...next.costs, water: a.water };
      if (a.handleBlocked !== undefined) next.handleBlocked = a.handleBlocked;
      if (a.stuckLimit !== undefined) next.stuckLimit = a.stuckLimit;
      const changesPath = a.radius !== undefined || a.spacing !== undefined || a.sand !== undefined || a.water !== undefined;
      if (changesPath && next.search && next.search.status !== "running" && !next.started) next = compute(next, "ComputeAsync");
      return next;
    }
  }
}

const f = (n: number) => (n >= COST_NEVER ? "math.huge" : String(n));

/** The PathfindingService calls that match the current settings. */
export function luau(s: State): string {
  const pos = (i: number) => `Vector3.new(${xOf(s.grid, i) * STUDS_PER_SQUARE + STUDS_PER_SQUARE / 2}, 3, ${yOf(s.grid, i) * STUDS_PER_SQUARE + STUDS_PER_SQUARE / 2})`;
  const st = pathStatus(s);
  const w = s.walker;
  const out = [
    `local PathfindingService = game:GetService("PathfindingService")`,
    ``,
    `local path = PathfindingService:CreatePath({`,
    `	AgentRadius = ${s.radius * 2}, -- studs (${s.radius} square${s.radius > 1 ? "s" : ""})`,
    `	AgentHeight = 5,`,
    `	AgentCanJump = false,`,
    `	WaypointSpacing = ${s.spacing * STUDS_PER_SQUARE},`,
    `	Costs = { Sand = ${f(s.costs.sand)}, Water = ${f(s.costs.water)} },`,
    `})`,
    ``,
    `local ok, err = pcall(function()`,
    `	path:ComputeAsync(${pos(s.agent)}, ${pos(s.goal)})`,
    `end)`,
    st === null
      ? `-- not computed yet`
      : `-- path.Status == Enum.PathStatus.${st}${w ? `, ${w.waypoints.length} waypoints` : ""}`,
    `if not ok or path.Status ~= Enum.PathStatus.Success then`,
    `	return -- NoPath: do not walk`,
    `end`,
    ``,
    `local waypoints = path:GetWaypoints()`,
  ];
  if (s.handleBlocked) {
    out.push(
      ``,
      `local nextIndex = 2`,
      `path.Blocked:Connect(function(blockedIndex)`,
      `	if blockedIndex >= nextIndex then -- a block behind the crawler does not matter`,
      `		path:ComputeAsync(root.Position, goal) -- re-path from where it stands`,
      `	end`,
      `end)`,
    );
  } else {
    out.push(``, `-- no Blocked handler: only the stuck timer notices a crate`);
  }
  out.push(``, `-- stuck detection: no progress for ${s.stuckLimit} s`, `local lastMove = os.clock()`, `-- on each MoveToFinished, set lastMove = os.clock(); if os.clock() - lastMove > ${s.stuckLimit} then re-path end`);
  return out.join("\n");
}
