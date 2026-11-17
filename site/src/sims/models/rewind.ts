/**
 * lag-rewind: one drone patrols past the player. The server sends its position 10 times a
 * second and keeps a 1 s history; the client draws the drone 0.1 s behind the newest packet it
 * has. A swing is judged three ways: against where the drone is on the server now, against
 * where the player saw it (rewound), and rewound but clamped to MAX_REWIND, which is what
 * CombatService does at m15-scale. Times are in seconds, positions in studs (top-down x, z).
 */

/** RewindBuffer.HISTORY_SECONDS */
export const HISTORY_SECONDS = 1;
/** RewindBuffer.MAX_REWIND */
export const MAX_REWIND = 0.5;
/** Config.DRONE_INTERP_DELAY */
export const INTERP_DELAY = 0.1;
/** Config.DRONE_STREAM_HZ */
export const STREAM_HZ = 10;
/** DroneService.HIT_RADIUS */
export const HIT_RADIUS = 2;
/** Config.WRENCH_RANGE */
export const WRENCH_RANGE = 14;
/** enemies.json Drone speed, studs a second. */
export const DRONE_SPEED = 12;
export const PING_MAX = 800;

export interface Vec {
  x: number;
  z: number;
}

/** The player stands here; the drone patrols a line in front of them. */
export const PLAYER: Vec = { x: 0, z: 0 };
export const PATROL = { from: { x: -10, z: -9 }, to: { x: 10, z: -9 } };
const PATROL_LENGTH = Math.hypot(PATROL.to.x - PATROL.from.x, PATROL.to.z - PATROL.from.z);
const LAP = (2 * PATROL_LENGTH) / DRONE_SPEED;

/** Where the drone really is at server time t: back and forth along the patrol line. */
export function droneAt(t: number): Vec {
  const phase = (((t % LAP) + LAP) % LAP) / LAP;
  const f = phase < 0.5 ? phase * 2 : 2 - phase * 2;
  return { x: PATROL.from.x + (PATROL.to.x - PATROL.from.x) * f, z: PATROL.from.z + (PATROL.to.z - PATROL.from.z) * f };
}

export interface Sample {
  t: number;
  position: Vec;
}

const sendInterval = 1 / STREAM_HZ;
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** Send times at or before t (the server sends on multiples of 0.1 s). */
export function lastSendAtOrBefore(t: number): number {
  return round(Math.floor(round(t / sendInterval)) * sendInterval);
}

/**
 * The server's history at time `now`: RewindBuffer.push on each send, dropping samples older
 * than the newest minus HISTORY_SECONDS.
 */
export function historyAt(now: number): Sample[] {
  const newest = lastSendAtOrBefore(now);
  const out: Sample[] = [];
  for (let i = Math.round(HISTORY_SECONDS * STREAM_HZ); i >= 0; i--) {
    const t = round(newest - i * sendInterval);
    if (t < newest - HISTORY_SECONDS - 1e-9) continue;
    out.push({ t, position: droneAt(t) });
  }
  return out;
}

/** RewindBuffer.at: blend the two samples around t, clamped to the oldest and newest. */
export function positionAt(history: Sample[], t: number): Vec | null {
  const first = history[0];
  const last = history[history.length - 1];
  if (!first || !last) return null;
  if (t <= first.t) return first.position;
  if (t >= last.t) return last.position;
  for (let i = 0; i < history.length - 1; i++) {
    const a = history[i]!;
    const b = history[i + 1]!;
    if (t >= a.t && t <= b.t) {
      const alpha = (t - a.t) / (b.t - a.t);
      return { x: a.position.x + (b.position.x - a.position.x) * alpha, z: a.position.z + (b.position.z - a.position.z) * alpha };
    }
  }
  return last.position;
}

/** RewindBuffer.rewindTime: never later than now, never earlier than now - MAX_REWIND. */
export function rewindTime(now: number, claimed: number, maxRewind = MAX_REWIND): number {
  if (!Number.isFinite(claimed)) return now;
  return Math.min(now, Math.max(now - maxRewind, claimed));
}

/** RewindBuffer.rayHitsSphere, flattened to the ground plane. */
export function rayHitsSphere(origin: Vec, offset: Vec, center: Vec, radius: number): boolean {
  const len2 = offset.x * offset.x + offset.z * offset.z;
  if (len2 === 0) return Math.hypot(center.x - origin.x, center.z - origin.z) <= radius;
  const s = Math.min(1, Math.max(0, ((center.x - origin.x) * offset.x + (center.z - origin.z) * offset.z) / len2));
  const cx = origin.x + offset.x * s;
  const cz = origin.z + offset.z * s;
  return Math.hypot(center.x - cx, center.z - cz) <= radius;
}

/**
 * What the client draws at server time `clickAt` with this ping: the newest packet it has was
 * sent one-way-trip ago, and it draws INTERP_DELAY behind that. Returns the server time the
 * picture shows (what seq + alpha tell the server) and the drone's position then.
 */
export function clientView(clickAt: number, pingMs: number): { seenAt: number; position: Vec } {
  const oneWay = pingMs / 2000;
  const seenAt = round(clickAt - oneWay - INTERP_DELAY);
  // The client blends the two packets around seenAt, the same straight-line blend as the history.
  const a = lastSendAtOrBefore(seenAt);
  const b = round(a + sendInterval);
  const alpha = (seenAt - a) / sendInterval;
  const pa = droneAt(a);
  const pb = droneAt(b);
  return { seenAt, position: { x: pa.x + (pb.x - pa.x) * alpha, z: pa.z + (pb.z - pa.z) * alpha } };
}

export type CheckId = "now" | "rewound" | "clamped";

export interface Judgement {
  id: CheckId;
  /** The server time the swing is tested against. */
  at: number;
  position: Vec;
  hit: boolean;
  /** Distance from the drone's centre to the swing, studs. */
  miss: number;
}

export interface Swing {
  pingMs: number;
  /** Server time when the player pressed swing. */
  clickAt: number;
  /** Server time the swing reaches the server. */
  arriveAt: number;
  seenAt: number;
  seen: Vec;
  /** Unit direction of the swing on the ground plane. */
  dir: Vec;
  /** How far back the claim goes from arrival, seconds. */
  age: number;
  history: Sample[];
  checks: Record<CheckId, Judgement>;
}

function distanceToSwing(origin: Vec, offset: Vec, center: Vec): number {
  const len2 = offset.x * offset.x + offset.z * offset.z;
  const s = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((center.x - origin.x) * offset.x + (center.z - origin.z) * offset.z) / len2));
  return Math.hypot(center.x - (origin.x + offset.x * s), center.z - (origin.z + offset.z * s));
}

/**
 * One swing at `clickAt` with this ping. `aim` is the point the player swung at; by default the
 * drone where their screen showed it (a perfect swing on their screen).
 */
export function judgeSwing(clickAt: number, pingMs: number, aim?: Vec): Swing {
  const view = clientView(clickAt, pingMs);
  const target = aim ?? view.position;
  const dx = target.x - PLAYER.x;
  const dz = target.z - PLAYER.z;
  const len = Math.hypot(dx, dz) || 1;
  const dir = { x: dx / len, z: dz / len };
  const offset = { x: dir.x * WRENCH_RANGE, z: dir.z * WRENCH_RANGE };
  const arriveAt = round(clickAt + pingMs / 2000);
  const history = historyAt(arriveAt);
  const judge = (id: CheckId, at: number): Judgement => {
    const position = id === "now" ? droneAt(at) : (positionAt(history, at) ?? droneAt(at));
    return { id, at, position, hit: rayHitsSphere(PLAYER, offset, position, HIT_RADIUS), miss: distanceToSwing(PLAYER, offset, position) };
  };
  return {
    pingMs,
    clickAt,
    arriveAt,
    seenAt: view.seenAt,
    seen: view.position,
    dir,
    age: round(arriveAt - view.seenAt),
    history,
    checks: {
      now: judge("now", arriveAt),
      // Without a clamp, as far back as the history reaches.
      rewound: judge("rewound", view.seenAt),
      clamped: judge("clamped", rewindTime(arriveAt, view.seenAt)),
    },
  };
}

export interface RewindProgress {
  /** A swing at 150 ms or more that only the rewound checks accept. */
  rewoundOnly: boolean;
  /** A swing at 600 ms or more that the clamp rejects although the rewound check would hit. */
  clampRejects: boolean;
}

export const EMPTY_PROGRESS: RewindProgress = { rewoundOnly: false, clampRejects: false };

export function advance(p: RewindProgress, s: Swing): RewindProgress {
  const { now, rewound, clamped } = s.checks;
  return {
    rewoundOnly: p.rewoundOnly || (s.pingMs >= 150 && !now.hit && rewound.hit && clamped.hit),
    clampRejects: p.clampRejects || (s.pingMs >= 600 && rewound.hit && !clamped.hit),
  };
}

export const goalDone = (p: RewindProgress) => p.rewoundOnly && p.clampRejects;

export interface RewindScenario {
  v: 1;
  pingMs: number;
}

export function sanitize(raw: unknown): RewindScenario | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { v?: unknown; pingMs?: unknown };
  if (r.v !== 1 || typeof r.pingMs !== "number" || !Number.isFinite(r.pingMs)) return null;
  return { v: 1, pingMs: Math.min(PING_MAX, Math.max(0, Math.round(r.pingMs / 10) * 10)) };
}

/** Luau for the swing just judged, in CombatService's terms. */
export function luau(s: Swing | null): string {
  if (!s) return "-- Swing to see the server's checks for that swing.";
  const f = (n: number) => n.toFixed(3);
  return [
    `local now = ${f(s.arriveAt)} -- the swing reaches the server`,
    `local claimed = ${f(s.seenAt)} -- DroneService.sentTime(seenSeq, alpha)`,
    `local at = RewindBuffer.rewindTime(now, claimed) -- ${f(s.checks.clamped.at)}${s.age > MAX_REWIND ? ` (clamped: ${s.age.toFixed(2)} s is past MAX_REWIND)` : ""}`,
    "local position = RewindBuffer.at(history, at)",
    `-- hit: ${s.checks.clamped.hit} (the swing passes ${s.checks.clamped.miss.toFixed(2)} studs from the drone; HIT_RADIUS is ${HIT_RADIUS})`,
  ].join("\n");
}
