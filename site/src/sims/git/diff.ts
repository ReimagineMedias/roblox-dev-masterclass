/** Line diff, unified diff output and a three-way merge. Framework free. */

export function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export interface Op {
  t: " " | "-" | "+";
  line: string;
}

/** Pairs (index in a, index in b) of a longest common subsequence. */
function lcs(a: string[], b: string[]): [number, number][] {
  const n = a.length;
  const m = b.length;
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const row = table[i] as number[];
      row[j] = a[i] === b[j] ? ((table[i + 1] as number[])[j + 1] as number) + 1 : Math.max((table[i + 1] as number[])[j] as number, row[j + 1] as number);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (((table[i + 1] as number[])[j] as number) >= ((table[i] as number[])[j + 1] as number)) i++;
    else j++;
  }
  return pairs;
}

export function diffLines(a: string[], b: string[]): Op[] {
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  for (const [pi, pj] of lcs(a, b)) {
    while (i < pi) ops.push({ t: "-", line: a[i++] as string });
    while (j < pj) ops.push({ t: "+", line: b[j++] as string });
    ops.push({ t: " ", line: a[i] as string });
    i++;
    j++;
  }
  while (i < a.length) ops.push({ t: "-", line: a[i++] as string });
  while (j < b.length) ops.push({ t: "+", line: b[j++] as string });
  return ops;
}

export function stat(oldText: string, newText: string): { ins: number; del: number } {
  const ops = diffLines(splitLines(oldText), splitLines(newText));
  return { ins: ops.filter((o) => o.t === "+").length, del: ops.filter((o) => o.t === "-").length };
}

const range = (start: number, count: number): string => (count === 1 ? `${start}` : `${start},${count}`);

/** The @@ hunks of a unified diff with three lines of context. */
export function hunks(oldText: string, newText: string): string[] {
  const ops = diffLines(splitLines(oldText), splitLines(newText));
  const rows = ops.map((op, k) => ({ op, k }));
  let a = 0;
  let b = 0;
  const pos = rows.map(({ op }) => {
    const p = { a, b };
    if (op.t !== "+") a++;
    if (op.t !== "-") b++;
    return p;
  });
  const changes = rows.filter((r) => r.op.t !== " ").map((r) => r.k);
  const groups: [number, number][] = [];
  for (const k of changes) {
    const g = groups[groups.length - 1];
    if (g && k - g[1] - 1 <= 6) g[1] = k;
    else groups.push([k, k]);
  }
  const out: string[] = [];
  for (const [first, lastChange] of groups) {
    const start = Math.max(0, first - 3);
    const end = Math.min(ops.length - 1, lastChange + 3);
    const slice = ops.slice(start, end + 1);
    const oldCount = slice.filter((o) => o.t !== "+").length;
    const newCount = slice.filter((o) => o.t !== "-").length;
    const p = pos[start] as { a: number; b: number };
    out.push(`@@ -${range(oldCount === 0 ? p.a : p.a + 1, oldCount)} +${range(newCount === 0 ? p.b : p.b + 1, newCount)} @@`);
    for (const o of slice) out.push(`${o.t}${o.line}`);
  }
  return out;
}

export interface Merge3 {
  lines: string[];
  conflict: boolean;
}

const same = (x: string[], y: string[]): boolean => x.length === y.length && x.every((l, i) => l === y[i]);

/** Three-way line merge. Conflicts get <<<<<<< / ======= / >>>>>>> markers. */
export function merge3(base: string[], ours: string[], theirs: string[], labels: { ours: string; theirs: string }): Merge3 {
  const mo = new Map(lcs(base, ours));
  const mt = new Map(lcs(base, theirs));
  const syncs: [number, number, number][] = [];
  for (let i = 0; i < base.length; i++) {
    const o = mo.get(i);
    const t = mt.get(i);
    if (o !== undefined && t !== undefined) syncs.push([i, o, t]);
  }
  syncs.push([base.length, ours.length, theirs.length]);
  const out: string[] = [];
  let conflict = false;
  let pb = -1;
  let po = -1;
  let pt = -1;
  for (const [i, o, t] of syncs) {
    const cb = base.slice(pb + 1, i);
    const co = ours.slice(po + 1, o);
    const ct = theirs.slice(pt + 1, t);
    if (same(co, cb)) out.push(...ct);
    else if (same(ct, cb) || same(co, ct)) out.push(...co);
    else {
      // Lines both sides share at the edges of the chunk are not part of the conflict.
      let head = 0;
      while (head < co.length && head < ct.length && co[head] === ct[head]) head++;
      let tail = 0;
      while (tail < co.length - head && tail < ct.length - head && co[co.length - 1 - tail] === ct[ct.length - 1 - tail]) tail++;
      out.push(...co.slice(0, head), "<<<<<<< " + labels.ours, ...co.slice(head, co.length - tail), "=======", ...ct.slice(head, ct.length - tail), ">>>>>>> " + labels.theirs, ...co.slice(co.length - tail));
      conflict = true;
    }
    if (i < base.length) out.push(base[i] as string);
    pb = i;
    po = o;
    pt = t;
  }
  return { lines: out, conflict };
}

export const hasMarkers = (text: string): boolean => /^(<<<<<<<|=======|>>>>>>>)( |$)/m.test(text);
