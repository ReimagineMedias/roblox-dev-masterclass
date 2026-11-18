/** Vector3 maths the way Luau does it, in plain numbers. Framework free. */
export interface V3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x: number, y: number, z: number): V3 => ({ x, y, z });
export const sub = (a: V3, b: V3): V3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const add = (a: V3, b: V3): V3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const scale = (a: V3, k: number): V3 => v3(a.x * k, a.y * k, a.z * k);
export const mag = (a: V3): number => Math.hypot(a.x, a.y, a.z);
export const flat = (a: V3): V3 => v3(a.x, 0, a.z);
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** Like `.Unit`: a zero vector has no direction and divides by zero, giving NaN. */
export function unit(a: V3): V3 {
  const m = mag(a);
  return v3(a.x / m, a.y / m, a.z / m);
}

/** Fixed decimals without "-0.00". NaN prints as "NaN". */
export function fmt(n: number, decimals = 2): string {
  if (Number.isNaN(n)) return "NaN";
  const s = n.toFixed(decimals);
  return Number(s) === 0 ? (0).toFixed(decimals) : s;
}

/** Shortest readable number for source code: at most 2 decimals, no trailing zeros. */
export function num(n: number): string {
  if (Number.isNaN(n)) return "0/0";
  return String(Number(fmt(n, 2)));
}

export const vecText = (a: V3, decimals = 2): string => `(${fmt(a.x, decimals)}, ${fmt(a.y, decimals)}, ${fmt(a.z, decimals)})`;
