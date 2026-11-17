/** Commit graph helpers: the `git log --graph` text and the node layout for the picture. */

export interface GraphCommit {
  id: string;
  parents: string[];
}

export interface GraphRow {
  /** Text before the commit's own line, e.g. "| * ". */
  prefix: string;
  /** Connector lines drawn after it, e.g. "|\\  ". */
  after: string[];
}

/**
 * Draw `git log --graph` columns for commits listed newest first (every parent
 * appears after its children). Matches git's output for the shapes this
 * sandbox makes: one line, a branch that forks, a merge that joins two lines.
 */
export function asciiGraph(order: GraphCommit[]): GraphRow[] {
  const cols: (string | null)[] = [];
  const rows: GraphRow[] = [];
  const pad = (s: string, cells: number): string => s.padEnd(cells * 2, " ");
  for (const c of order) {
    let col = cols.indexOf(c.id);
    if (col === -1) {
      col = cols.indexOf(null);
      if (col === -1) col = cols.length;
      cols[col] = c.id;
    }
    const before = cols.map((id, i) => (i === col ? "*" : id ? "|" : " "));
    const joiners = cols.map((id, i) => (id === c.id && i !== col ? i : -1)).filter((i) => i > col);
    cols[col] = c.parents[0] ?? null;
    let forked = false;
    for (const parent of c.parents.slice(1)) {
      if (cols.includes(parent)) continue;
      cols.splice(col + 1, 0, parent);
      forked = true;
    }
    // A merge commit's own line is as wide as the lines below it.
    const prefix = pad(before.map((ch) => `${ch} `).join(""), forked ? cols.length : before.length);
    const after: string[] = [];
    if (forked) {
      let line = "";
      for (let i = 0; i < cols.length; i++) line += i === col ? "|\\" : i === col + 1 ? "  " : `${cols[i] ? "|" : " "} `;
      after.push(line);
    }
    for (const j of joiners) {
      let line = "";
      for (let i = 0; i < cols.length; i++) line += `${i === j ? " " : cols[i] ? "|" : " "}${i === j - 1 ? "/" : " "}`;
      cols[j] = null;
      after.push(line);
    }
    // Two columns waiting for the same commit become one.
    for (let j = cols.length - 1; j > 0; j--) {
      const id = cols[j];
      const first = id ? cols.indexOf(id) : -1;
      if (!id || first === j) continue;
      let line = "";
      for (let i = 0; i < cols.length; i++) line += `${i === j ? " " : cols[i] ? "|" : " "}${i === j - 1 ? "/" : " "}`;
      cols[j] = null;
      after.push(line);
    }
    while (cols.length && cols[cols.length - 1] === null) cols.pop();
    rows.push({ prefix, after });
  }
  return rows;
}

export interface LayoutNode {
  id: string;
  layer: number;
  lane: number;
  parents: string[];
}

/**
 * Place commits for the picture: x by distance from the root, y by lane. The
 * first-parent line of `main` (or of the current branch when there is no main)
 * sits on lane 0; every other line gets the next free lane.
 */
export function layoutGraph(commits: { id: string; parents: string[]; seq: number }[], trunkTip: string | undefined): { nodes: LayoutNode[]; lanes: number; layers: number } {
  const byId = new Map(commits.map((c) => [c.id, c]));
  const sorted = [...commits].sort((a, b) => a.seq - b.seq);
  const layer = new Map<string, number>();
  for (const c of sorted) layer.set(c.id, c.parents.length ? Math.max(...c.parents.map((p) => layer.get(p) ?? 0)) + 1 : 0);
  const lane = new Map<string, number>();
  for (let id = trunkTip; id; id = byId.get(id)?.parents[0]) lane.set(id, 0);
  let next = 1;
  const taken = new Map<string, Set<number>>();
  for (const c of sorted) {
    if (lane.has(c.id)) continue;
    const parent = c.parents[0];
    const inherited = parent !== undefined ? lane.get(parent) : undefined;
    const used = parent !== undefined ? (taken.get(parent) ?? new Set<number>()) : new Set<number>();
    if (inherited !== undefined && inherited !== 0 && !used.has(inherited)) {
      lane.set(c.id, inherited);
      used.add(inherited);
      if (parent !== undefined) taken.set(parent, used);
    } else {
      lane.set(c.id, next++);
    }
  }
  const nodes = sorted.map((c) => ({ id: c.id, layer: layer.get(c.id) ?? 0, lane: lane.get(c.id) ?? 0, parents: c.parents }));
  return { nodes, lanes: nodes.reduce((m, n) => Math.max(m, n.lane + 1), 1), layers: nodes.reduce((m, n) => Math.max(m, n.layer + 1), 1) };
}
