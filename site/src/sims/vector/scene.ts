import { add, dot, flat, fmt, mag, num, scale, sub, unit, v3, vecText, type V3 } from "./vec";

/** Numbers taken from the Beacon Yard game (Config.luau, DroneService, CombatService). */
export const COIN_RANGE = 12;
export const WRENCH_RANGE = 14;
export const DRONE_TOUCH = 3.4;
export const ORIGIN_MAX = 8;
export const DRONE_STOP = 3;
export const DRONE_SPEED = 12;
export const HOVER_Y = 4;
/** Facing check: the unit direction to the target must dot with the look vector at or above this. */
export const FRONT_DOT = 0.5;
export const BOUND = 50;

export interface Scene {
  /** Player. */
  p: V3;
  /** Coin. */
  c: V3;
  /** Drone. */
  d: V3;
  /** Where a wrench swing claims to start. */
  o: V3;
  /** Degrees. 0 faces -Z (the fresh CFrame direction), 90 faces +X. */
  yaw: number;
}

export type PointKey = "p" | "c" | "d" | "o";
export type Target = "drone" | "coin";

export function lookVector(yaw: number): V3 {
  const r = (yaw * Math.PI) / 180;
  return v3(Math.sin(r), 0, -Math.cos(r));
}

export function yawOf(dx: number, dz: number): number {
  const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return ((((Math.round(deg * 2) / 2) % 360) + 360) % 360);
}

export interface Analysis {
  offset: V3;
  magnitude: number;
  flatMagnitude: number;
  unit: V3;
  look: V3;
  dot: number;
  angle: number;
}

/** The offset from the player to the target and everything the readout shows about it. */
export function analyse(scene: Scene, target: Target): Analysis {
  const offset = sub(target === "drone" ? scene.d : scene.c, scene.p);
  const u = unit(offset);
  const look = lookVector(scene.yaw);
  const d = dot(look, u);
  const angle = Number.isNaN(d) ? NaN : (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
  return { offset, magnitude: mag(offset), flatMagnitude: mag(flat(offset)), unit: u, look, dot: d, angle };
}

export interface Checks {
  coin: { distance: number; ok: boolean };
  wrench: { distance: number; dot: number; inRange: boolean; inFront: boolean; ok: boolean };
  touch: { flat: number; dy: number; ok: boolean };
  origin: { distance: number; ok: boolean };
}

export function checks(scene: Scene): Checks {
  const coinDistance = mag(sub(scene.p, scene.c));
  const toDrone = analyse(scene, "drone");
  const inRange = toDrone.magnitude <= WRENCH_RANGE;
  const inFront = toDrone.dot >= FRONT_DOT;
  const off = sub(scene.d, scene.p);
  const flatDist = mag(flat(off));
  const originDistance = mag(sub(scene.o, scene.p));
  return {
    coin: { distance: coinDistance, ok: coinDistance <= COIN_RANGE },
    wrench: { distance: toDrone.magnitude, dot: toDrone.dot, inRange, inFront, ok: inRange && inFront },
    touch: { flat: flatDist, dy: Math.abs(off.y), ok: flatDist <= DRONE_TOUCH && Math.abs(off.y) < 6 },
    origin: { distance: originDistance, ok: originDistance <= ORIGIN_MAX },
  };
}

/** One step of DroneService.moveDrone: flatten, stop 3 studs short, never overshoot. */
export function stepDrone(scene: Scene, dt = 1 / 60): { scene: Scene; moved: boolean } {
  const target = v3(scene.p.x, 0, scene.p.z);
  const pos = v3(scene.d.x, HOVER_Y, scene.d.z);
  const toTarget = sub(target, v3(pos.x, 0, pos.z));
  const distance = mag(toTarget);
  if (!(distance > DRONE_STOP)) return { scene: { ...scene, d: pos }, moved: false };
  const travel = Math.min(DRONE_SPEED * dt, distance - DRONE_STOP);
  return { scene: { ...scene, d: add(pos, scale(unit(toTarget), travel)) }, moved: true };
}

export function runDrone(scene: Scene, seconds = 1): { scene: Scene; moved: boolean } {
  let cur = scene;
  let moved = false;
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const r = stepDrone(cur);
    cur = r.scene;
    moved = moved || r.moved;
  }
  return { scene: cur, moved };
}

export function droneStopped(scene: Scene): boolean {
  return mag(flat(sub(scene.d, scene.p))) <= DRONE_STOP + 1e-6;
}

export const clampWorld = (n: number, lo = -BOUND, hi = BOUND): number => Math.min(hi, Math.max(lo, Math.round(n * 100) / 100));

/** Move a point. Moving the player carries the swing origin along. */
export function movePoint(scene: Scene, key: PointKey, to: V3): Scene {
  const next = { ...scene, [key]: to };
  if (key === "p") next.o = add(scene.o, sub(to, scene.p));
  return next;
}

export interface Preset {
  label: string;
  scene: Scene;
  goal: string;
  /** Names of the goal's parts, in order. */
  parts: string[];
}

const withOrigin = (p: V3): V3 => add(p, v3(1, 0, 0));

export const PRESETS: Record<string, Preset> = {
  chase: {
    label: "Chase",
    scene: { p: v3(-30, 0, 0), c: v3(22, 0, 0), d: v3(0, HOVER_Y, 18), o: withOrigin(v3(-30, 0, 0)), yaw: 90 },
    goal: "Put the player exactly 12.00 studs from the coin on a diagonal, then step the drone until it stops 3 studs short.",
    parts: ["Exactly 12.00 studs from the coin, on a diagonal", "Drone stopped 3 studs short"],
  },
  coin: {
    label: "Coin",
    scene: { p: v3(0, 0, 0), c: v3(22, 0, 0), d: v3(0, HOVER_Y, -30), o: withOrigin(v3(0, 0, 0)), yaw: 90 },
    goal: "Put the player exactly 12.00 studs from the coin on a diagonal.",
    parts: ["Exactly 12.00 studs from the coin, on a diagonal"],
  },
  wrench: {
    label: "Wrench",
    scene: { p: v3(0, 0, 0), c: v3(40, 0, 30), d: v3(0, HOVER_Y, -10), o: withOrigin(v3(0, 0, 0)), yaw: 0 },
    goal: "Get the drone into the wrench check (within 14 studs and dot at least 0.5), then turn so it is still in range but fails the facing check.",
    parts: ["Drone in range and in front", "Drone in range but not in front"],
  },
};

export const DEFAULT_PRESET = "chase";

export function presetOf(name: string | undefined): { key: string; preset: Preset } {
  const key = name && Object.hasOwn(PRESETS, name) ? name : DEFAULT_PRESET;
  return { key, preset: PRESETS[key] as Preset };
}

export interface Progress {
  first: boolean;
  second: boolean;
}

export const EMPTY_PROGRESS: Progress = { first: false, second: false };

export function atCoinRange(scene: Scene): boolean {
  const off = sub(scene.p, scene.c);
  return Math.abs(mag(off) - COIN_RANGE) < 0.005 && off.x !== 0 && off.z !== 0;
}

/** Latch the goal parts after any change. `stepped` is true when the drone just moved or tried to. */
export function advance(preset: string, progress: Progress, scene: Scene, stepped: boolean): { progress: Progress; done: boolean } {
  let { first, second } = progress;
  if (preset === "wrench") {
    const w = checks(scene).wrench;
    if (w.ok) first = true;
    if (first && w.inRange && !w.inFront) second = true;
    return { progress: { first, second }, done: first && second };
  }
  if (atCoinRange(scene)) first = true;
  if (preset === "coin") return { progress: { first, second }, done: first };
  if (first && stepped && droneStopped(scene)) second = true;
  return { progress: { first, second }, done: first && second };
}

/** Luau for the current state, with the values the sim shows as trailing comments. */
export function luau(scene: Scene, target: Target): string {
  const a = analyse(scene, target);
  const k = checks(scene);
  const vec = (v: V3) => `Vector3.new(${num(v.x)}, ${num(v.y)}, ${num(v.z)})`;
  const tName = target === "drone" ? "drone" : "coin";
  return [
    `local player = ${vec(scene.p)}`,
    `local coin = ${vec(scene.c)}`,
    `local drone = ${vec(scene.d)}`,
    `local origin = ${vec(scene.o)}`,
    `local look = CFrame.lookAt(player, player + ${vec(a.look)}).LookVector`,
    ``,
    `local offset = ${tName} - player`,
    `print(offset)                    -- ${vecText(a.offset)}`,
    `print(offset.Magnitude)          -- ${fmt(a.magnitude)}`,
    `print(offset.Unit)               -- ${vecText(a.unit, 3)}`,
    `print(look:Dot(offset.Unit))     -- ${fmt(a.dot)}`,
    ``,
    `-- the game's checks`,
    `(player - coin).Magnitude <= ${COIN_RANGE}`,
    `  -- ${k.coin.ok} (${fmt(k.coin.distance)} studs)`,
    `(drone - player).Magnitude <= ${WRENCH_RANGE} and look:Dot((drone - player).Unit) >= ${FRONT_DOT}`,
    `  -- ${k.wrench.ok} (${fmt(k.wrench.distance)} studs, dot ${fmt(k.wrench.dot)})`,
    `Vector3.new(drone.X - player.X, 0, drone.Z - player.Z).Magnitude <= ${DRONE_TOUCH}`,
    `  -- ${k.touch.ok} (${fmt(k.touch.flat)} studs flat)`,
    `(origin - player).Magnitude <= ${ORIGIN_MAX}`,
    `  -- ${k.origin.ok} (${fmt(k.origin.distance)} studs)`,
  ].join("\n");
}
