/**
 * Geometry for the Diagram block: node boxes, the colour a side maps to, and
 * the route of an edge between two boxes. Plain module, shared by the block
 * and the linter. Edges leave and enter on the facing sides and turn at 45
 * degrees, like the traces on the course map.
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Dir = "right" | "left" | "down" | "up";

export interface Route {
  d: string;
  /** Where the arrowhead's tip goes and which way it points. */
  head: { x: number; y: number; dir: Dir };
  /** Where the edge's label goes: above a straight stretch long enough for it, else beside the diagonal. */
  label: { x: number; y: number; anchor: "middle" | "start" | "end" };
  /** The edge runs top to bottom. */
  vertical: boolean;
}

export const SIDES = ["server", "client", "data", "shared"] as const;
export type Side = (typeof SIDES)[number];

/** Colour roles of the whole course: copper is the server, cyan the client, gold stored data. */
export const SIDE_COLOR: Record<Side, string> = {
  server: "var(--copper)",
  client: "var(--beacon)",
  data: "var(--pad)",
  shared: "var(--ink)",
};

/** The same roles as text: copper is a fill colour, so words use copper-text (contrast-checked). */
export const SIDE_TEXT: Record<Side, string> = {
  server: "var(--copper-text)",
  client: "var(--beacon)",
  data: "var(--pad)",
  shared: "var(--ink)",
};

const n = (value: number) => Math.round(value * 10) / 10;

/**
 * The route from box `a` to box `b`, or null when the boxes overlap on both
 * axes or sit too close for a 45 degree turn (the gap along the edge must be
 * at least the offset across it). `labelWidth` (drawing units) decides where
 * the label goes: on a straight stretch that fits it, else beside the diagonal.
 */
export function route(a: Box, b: Box, labelWidth = 0): Route | null {
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  const right = b.x >= a.x + a.w;
  const left = b.x + b.w <= a.x;
  const below = b.y >= a.y + a.h;
  const above = b.y + b.h <= a.y;

  if (right || left) {
    const dir = right ? 1 : -1;
    const x1 = dir > 0 ? a.x + a.w : a.x;
    const x2 = dir > 0 ? b.x : b.x + b.w;
    const dy = bcy - acy;
    if (Math.abs(x2 - x1) >= Math.abs(dy)) {
      const mid = (x1 + x2) / 2;
      const half = Math.abs(dy) / 2;
      const turnA = mid - dir * half;
      const turnB = mid + dir * half;
      const d = dy === 0 ? `M${n(x1)} ${n(acy)} H${n(x2)}` : `M${n(x1)} ${n(acy)} H${n(turnA)} L${n(turnB)} ${n(bcy)} H${n(x2)}`;
      const first = Math.abs(turnA - x1);
      const last = Math.abs(x2 - turnB);
      const need = labelWidth + 8;
      let label: Route["label"];
      if (first >= need && first >= last) label = { x: n((x1 + turnA) / 2), y: n(acy - 8), anchor: "middle" };
      else if (last >= need) label = { x: n((turnB + x2) / 2), y: n(bcy - 8), anchor: "middle" };
      else if (first >= need) label = { x: n((x1 + turnA) / 2), y: n(acy - 8), anchor: "middle" };
      else label = { x: n(mid - dir * 8), y: n((acy + bcy) / 2 + (dy < 0 ? -6 : 14)), anchor: dir > 0 ? "end" : "start" };
      return { d, head: { x: n(x2), y: n(bcy), dir: dir > 0 ? "right" : "left" }, label, vertical: false };
    }
  }
  if (below || above) {
    const dir = below ? 1 : -1;
    const y1 = dir > 0 ? a.y + a.h : a.y;
    const y2 = dir > 0 ? b.y : b.y + b.h;
    const dx = bcx - acx;
    if (Math.abs(y2 - y1) >= Math.abs(dx)) {
      const mid = (y1 + y2) / 2;
      const half = Math.abs(dx) / 2;
      const turnA = mid - dir * half;
      const turnB = mid + dir * half;
      const d = dx === 0 ? `M${n(acx)} ${n(y1)} V${n(y2)}` : `M${n(acx)} ${n(y1)} V${n(turnA)} L${n(bcx)} ${n(turnB)} V${n(y2)}`;
      const first = Math.abs(turnA - y1);
      const last = Math.abs(y2 - turnB);
      // A vertical edge's label sits beside it, so any stretch of 20 or more will do.
      let label: Route["label"];
      if (dx === 0 || (first >= 20 && first >= last)) label = { x: n(acx + 8), y: n((y1 + turnA) / 2 + 4), anchor: "start" };
      else if (last >= 20) label = { x: n(bcx + 8), y: n((turnB + y2) / 2 + 4), anchor: "start" };
      else label = { x: n((acx + bcx) / 2 + (dx < 0 ? 10 : -10)), y: n(mid + 4), anchor: dx < 0 ? "start" : "end" };
      return { d, head: { x: n(bcx), y: n(y2), dir: dir > 0 ? "down" : "up" }, label, vertical: true };
    }
  }
  return null;
}

/** Points of an arrowhead triangle with its tip at (x, y). */
export function arrowHead({ x, y, dir }: Route["head"], size = 8): string {
  const s = size;
  const half = size / 2;
  switch (dir) {
    case "right":
      return `${x},${y} ${x - s},${y - half} ${x - s},${y + half}`;
    case "left":
      return `${x},${y} ${x + s},${y - half} ${x + s},${y + half}`;
    case "down":
      return `${x},${y} ${x - half},${y - s} ${x + half},${y - s}`;
    case "up":
      return `${x},${y} ${x - half},${y + s} ${x + half},${y + s}`;
  }
}
