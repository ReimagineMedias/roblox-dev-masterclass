/** Grid, clearance and an A* search with a visible open and closed set. Framework free. */

export const Cell = { Open: 0, Crate: 1, Sand: 2, Water: 3 } as const;
export type CellKind = (typeof Cell)[keyof typeof Cell];

/** One square is 4 studs; the default agent (radius 2 studs) is one square wide. */
export const STUDS_PER_SQUARE = 4;
/** The cost slider's top value stands for math.huge: the agent never walks there. */
export const COST_NEVER = 31;

export interface Costs {
  sand: number;
  water: number;
}

export interface Grid {
  w: number;
  h: number;
  cells: number[];
}

export const idx = (g: Pick<Grid, "w">, x: number, y: number): number => y * g.w + x;
export const xOf = (g: Pick<Grid, "w">, i: number): number => i % g.w;
export const yOf = (g: Pick<Grid, "w">, i: number): number => Math.floor(i / g.w);

/** Cost of entering a square. Infinity means impassable (a crate or a never-walk material). */
export function costOf(kind: number, costs: Costs): number {
  if (kind === Cell.Crate) return Infinity;
  const raw = kind === Cell.Sand ? costs.sand : kind === Cell.Water ? costs.water : 1;
  return raw >= COST_NEVER ? Infinity : Math.max(1, raw);
}

export type Walkable = 0 | 1 | 2 | 3;
/** 0 walkable, 1 crate, 2 too close to a crate for this agent radius, 3 a material set to never. */
export const Block = { Free: 0, Crate: 1, Clearance: 2, Material: 3 } as const;

/**
 * Which squares the agent's centre may use. Radius is in squares: 1 is the default one-square
 * agent and needs no extra room; each extra square keeps the centre one square further from a crate.
 */
export function blockMap(grid: Grid, radius: number, costs: Costs): Walkable[] {
  const extra = Math.max(0, radius - 1);
  const crates: number[] = [];
  grid.cells.forEach((k, i) => {
    if (k === Cell.Crate) crates.push(i);
  });
  return grid.cells.map((k, i) => {
    if (k === Cell.Crate) return Block.Crate;
    if (costOf(k, costs) === Infinity) return Block.Material;
    if (extra > 0) {
      const x = xOf(grid, i);
      const y = yOf(grid, i);
      for (const c of crates) {
        const dx = xOf(grid, c) - x;
        const dy = yOf(grid, c) - y;
        if (dx * dx + dy * dy <= extra * extra) return Block.Clearance;
      }
    }
    return Block.Free;
  });
}

export type SearchStatus = "running" | "Success" | "NoPath";

export interface Search {
  start: number;
  goal: number;
  status: SearchStatus;
  open: number[];
  closed: number[];
  /** Cost paid to reach each visited square, Infinity if not reached. */
  g: number[];
  parent: number[];
  current: number;
  expansions: number;
  /** Square indices from start to goal once Success. */
  path: number[];
}

const SQRT2 = Math.SQRT2;
const octile = (grid: Grid, a: number, b: number): number => {
  const dx = Math.abs(xOf(grid, a) - xOf(grid, b));
  const dy = Math.abs(yOf(grid, a) - yOf(grid, b));
  return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
};

export function createSearch(grid: Grid, start: number, goal: number, blocked: Walkable[]): Search {
  const n = grid.cells.length;
  const g = new Array<number>(n).fill(Infinity);
  g[start] = 0;
  const unreachable = blocked[goal] !== Block.Free;
  return {
    start,
    goal,
    status: unreachable ? "NoPath" : "running",
    open: unreachable ? [] : [start],
    closed: [],
    g,
    parent: new Array<number>(n).fill(-1),
    current: -1,
    expansions: 0,
    path: [],
  };
}

const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** Expand one square. Returns a new Search; the argument is not changed. */
export function stepSearch(grid: Grid, s: Search, blocked: Walkable[], costs: Costs): Search {
  if (s.status !== "running") return s;
  if (s.open.length === 0) return { ...s, status: "NoPath", current: -1 };
  let best = 0;
  let bestF = Infinity;
  let bestH = Infinity;
  s.open.forEach((c, k) => {
    const h = octile(grid, c, s.goal);
    const f = (s.g[c] as number) + h;
    if (f < bestF - 1e-9 || (Math.abs(f - bestF) <= 1e-9 && (h < bestH - 1e-9 || (Math.abs(h - bestH) <= 1e-9 && c < (s.open[best] as number))))) {
      best = k;
      bestF = f;
      bestH = h;
    }
  });
  const cur = s.open[best] as number;
  const open = s.open.filter((_, k) => k !== best);
  const closed = [...s.closed, cur];
  const g = [...s.g];
  const parent = [...s.parent];
  if (cur === s.goal) {
    const path: number[] = [];
    for (let c = cur; c !== -1; c = parent[c] as number) path.push(c);
    path.reverse();
    return { ...s, open, closed, g, parent, current: cur, expansions: s.expansions + 1, status: "Success", path };
  }
  const cx = xOf(grid, cur);
  const cy = yOf(grid, cur);
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < grid.w && y < grid.h && blocked[idx(grid, x, y)] === Block.Free;
  for (const [dx, dy] of DIRS) {
    const nx = cx + dx;
    const ny = cy + dy;
    if (!free(nx, ny)) continue;
    // No cutting corners: a diagonal needs both squares beside it.
    if (dx !== 0 && dy !== 0 && !(free(cx + dx, cy) && free(cx, cy + dy))) continue;
    const ni = idx(grid, nx, ny);
    if (closed.includes(ni)) continue;
    const step = (dx !== 0 && dy !== 0 ? SQRT2 : 1) * costOf(grid.cells[ni] as number, costs);
    const cand = (g[cur] as number) + step;
    if (cand < (g[ni] as number) - 1e-9) {
      g[ni] = cand;
      parent[ni] = cur;
      if (!open.includes(ni)) open.push(ni);
    }
  }
  return { ...s, open, closed, g, parent, current: cur, expansions: s.expansions + 1 };
}

export function runSearch(grid: Grid, start: number, goal: number, blocked: Walkable[], costs: Costs): Search {
  let s = createSearch(grid, start, goal, blocked);
  while (s.status === "running") s = stepSearch(grid, s, blocked, costs);
  return s;
}

/** Total cost of a path as the search counts it. */
export const pathCost = (s: Search): number => (s.status === "Success" ? (s.g[s.goal] as number) : Infinity);

/**
 * Waypoints as indices into the path: the start, every corner, one every `spacing` squares on a
 * straight run (WaypointSpacing), and the goal.
 */
export function waypointIndices(grid: Grid, path: number[], spacing: number): number[] {
  if (path.length === 0) return [];
  const out = [0];
  let sinceLast = 0;
  for (let i = 1; i < path.length; i++) {
    sinceLast++;
    const last = i === path.length - 1;
    const prevDir = [xOf(grid, path[i] as number) - xOf(grid, path[i - 1] as number), yOf(grid, path[i] as number) - yOf(grid, path[i - 1] as number)];
    let corner = false;
    if (!last) {
      const nextDir = [xOf(grid, path[i + 1] as number) - xOf(grid, path[i] as number), yOf(grid, path[i + 1] as number) - yOf(grid, path[i] as number)];
      corner = nextDir[0] !== prevDir[0] || nextDir[1] !== prevDir[1];
    }
    if (last || corner || sinceLast >= Math.max(1, spacing)) {
      out.push(i);
      sinceLast = 0;
    }
  }
  return out;
}
