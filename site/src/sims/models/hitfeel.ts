/**
 * hit-feel-bench: a port of FeelRules (m16-design-pass) plus the timeline of one swing, so the
 * bench can draw any moment of it. Feedback layers: hit stop, camera shake, damage popup,
 * sparks and a layered clang with pitch jitter. Reduced motion zeroes the shake and the hit
 * stop and keeps the popup, a share of the sparks and the sound, as CombatClient does.
 */

import { mulberry32 } from "../core";

/** FeelRules.DEFAULT_HITSTOP_SECONDS, in ms. */
export const DEFAULT_HITSTOP_MS = 60;
/** The bench lets the slider go past FeelRules.MAX_HITSTOP_SECONDS (100 ms) to feel too much. */
export const MAX_HITSTOP_MS = 120;
/** FeelRules.planHitFeedback: shake amplitude by target, in studs. */
export const SHAKE: Record<Target, number> = { Drone: 0.45, Crawler: 0.3 };
export const MAX_SHAKE = 1;
/** FeelRules.SHAKE_DECAY and CameraClient's SHAKE_SECONDS. */
export const SHAKE_DECAY = 18;
export const SHAKE_SECONDS = 0.35;
/** Config.SFX_PITCH_SPREAD and the base pitches of the hit and clang layers. */
export const PITCH_SPREAD = 0.08;
export const HIT_PITCH = 0.8;
export const CLANG_PITCH = 1;
/** Config.WRENCH_DAMAGE and CombatClient's NUMBER_SECONDS. */
export const DAMAGE = 34;
export const POPUP_MS = 700;
/** Config.VFX_HIT_SPARKS and VFX_REDUCED_SHARE. */
export const HIT_SPARKS = 18;
export const REDUCED_SHARE = 0.3;

/** The swing animation: wind-up to follow-through, with the Impact marker in the middle. */
export const SWING_MS = 300;
export const CONTACT_MS = 140;
export const SWING_FROM = -120;
export const SWING_TO = 50;

export type Target = "Drone" | "Crawler";

export interface FeelSettings {
  hitStopMs: number;
  /** Shake amplitude per target, in studs. */
  shake: Record<Target, number>;
  popup: boolean;
  sparks: boolean;
  sound: boolean;
  pitchSpread: number;
  reducedMotion: boolean;
}

export const JUICED: FeelSettings = {
  hitStopMs: DEFAULT_HITSTOP_MS,
  shake: { ...SHAKE },
  popup: true,
  sparks: true,
  sound: true,
  pitchSpread: PITCH_SPREAD,
  reducedMotion: false,
};

/** m14-ship: the hit lands with no feedback at all. */
export const DRY: FeelSettings = {
  hitStopMs: 0,
  shake: { Drone: 0, Crawler: 0 },
  popup: false,
  sparks: false,
  sound: false,
  pitchSpread: 0,
  reducedMotion: false,
};

export interface FeedbackPlan {
  hitStopMs: number;
  shakeAmplitude: number;
  damageText: string | null;
  sparks: number;
  /** PlaybackSpeed of the two sound layers, or null when the sound layer is off. */
  pitch: { hit: number; clang: number } | null;
}

/** FeelRules.jitterPitch. */
export function jitterPitch(base: number, spread: number, unitRoll: number): number {
  const u = Math.min(1, Math.max(0, unitRoll));
  return base * (1 + (u * 2 - 1) * spread);
}

/** FeelRules.shakeEnvelope (elapsed in seconds). */
export function shakeEnvelope(amplitude: number, elapsed: number, reducedMotion: boolean): number {
  if (reducedMotion || amplitude <= 0 || elapsed < 0) return 0;
  return amplitude * Math.exp(-SHAKE_DECAY * elapsed);
}

/**
 * FeelRules.planHitFeedback for a confirmed hit, with the bench's layer switches. `rolls` are
 * two numbers in [0, 1) for the pitch jitter of each layer.
 */
export function planHit(s: FeelSettings, target: Target, rolls: [number, number] = [0.5, 0.5]): FeedbackPlan {
  const rm = s.reducedMotion;
  return {
    hitStopMs: rm ? 0 : Math.min(MAX_HITSTOP_MS, Math.max(0, s.hitStopMs)),
    shakeAmplitude: rm ? 0 : Math.max(0, s.shake[target]),
    damageText: s.popup ? `-${DAMAGE}` : null,
    sparks: s.sparks ? (rm ? Math.max(1, Math.floor(HIT_SPARKS * REDUCED_SHARE)) : HIT_SPARKS) : 0,
    pitch: s.sound ? { hit: jitterPitch(HIT_PITCH, s.pitchSpread, rolls[0]), clang: jitterPitch(CLANG_PITCH, s.pitchSpread, rolls[1]) } : null,
  };
}

export interface SwingFrame {
  /** Wrench angle in degrees. */
  angle: number;
  /** True while hit stop holds the animation. */
  frozen: boolean;
  contact: boolean;
  /** Camera offset in studs. */
  shakeX: number;
  shakeY: number;
  /** Popup rise in studs and opacity, or null when there is none to show. */
  popup: { rise: number; opacity: number } | null;
  /** Spark progress 0..1 since contact, or null. */
  sparkT: number | null;
  /** True once the whole swing, hit stop, shake and popup are over. */
  over: boolean;
}

const ease = (x: number) => 1 - (1 - x) ** 3;

/** The animation clock: real time, held still for the hit stop after contact. */
export function animTime(tMs: number, hitStopMs: number): number {
  if (tMs < CONTACT_MS) return tMs;
  if (tMs < CONTACT_MS + hitStopMs) return CONTACT_MS;
  return tMs - hitStopMs;
}

/** One moment of a swing that hits, `tMs` after the press. `seed` makes the shake repeatable. */
export function swingFrame(plan: FeedbackPlan, tMs: number, seed = 1): SwingFrame {
  const a = Math.min(SWING_MS, Math.max(0, animTime(tMs, plan.hitStopMs)));
  const angle = SWING_FROM + (SWING_TO - SWING_FROM) * ease(a / SWING_MS);
  const since = tMs - CONTACT_MS;
  const contact = since >= 0;
  const env = contact && since / 1000 < SHAKE_SECONDS ? shakeEnvelope(plan.shakeAmplitude, since / 1000, false) : 0;
  // A fresh random offset every 1/60 s, like RenderStepped, from a seeded source.
  const rng = mulberry32(seed * 7919 + Math.floor(Math.max(0, since) / (1000 / 60)));
  const shakeX = env > 0.001 ? (rng() * 2 - 1) * env : 0;
  const shakeY = env > 0.001 ? (rng() * 2 - 1) * env : 0;
  const popup = plan.damageText && contact && since < POPUP_MS ? { rise: (since / POPUP_MS) * 2, opacity: 1 - (since / POPUP_MS) ** 2 } : null;
  const sparkT = plan.sparks > 0 && contact && since < 450 ? since / 450 : null;
  const end = Math.max(SWING_MS + plan.hitStopMs, CONTACT_MS + (plan.damageText ? POPUP_MS : 0), CONTACT_MS + SHAKE_SECONDS * 1000, CONTACT_MS + 450);
  return { angle, frozen: contact && since < plan.hitStopMs, contact, shakeX, shakeY, popup, sparkT, over: tMs >= end };
}

/** Each spark's direction and speed, the same for the same seed. */
export function sparkDirs(count: number, seed = 1): Array<{ dx: number; dy: number; speed: number }> {
  const rng = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const ang = rng() * Math.PI * 2;
    return { dx: Math.cos(ang), dy: Math.sin(ang), speed: 0.6 + rng() * 0.4 };
  });
}

/** Every layer on, with a hit stop the game would call snappy. */
export function isJuiced(s: FeelSettings, target: Target): boolean {
  return s.popup && s.sparks && s.sound && s.shake[target] > 0 && s.hitStopMs > 0;
}

export interface FeelProgress {
  /** A juiced hit with hit stop between 40 and 80 ms, Reduced motion off. */
  juiced: boolean;
  /** A hit with Reduced motion on: no shake, no hit stop, and still a popup and sound. */
  reduced: boolean;
}

export const EMPTY_PROGRESS: FeelProgress = { juiced: false, reduced: false };

export function advance(p: FeelProgress, s: FeelSettings, target: Target, plan: FeedbackPlan): FeelProgress {
  const inWindow = s.hitStopMs >= 40 && s.hitStopMs <= 80;
  return {
    juiced: p.juiced || (!s.reducedMotion && isJuiced(s, target) && inWindow && plan.hitStopMs === s.hitStopMs && plan.shakeAmplitude > 0),
    reduced: p.reduced || (s.reducedMotion && isJuiced(s, target) && inWindow && plan.hitStopMs === 0 && plan.shakeAmplitude === 0 && plan.damageText !== null && plan.pitch !== null),
  };
}

export const goalDone = (p: FeelProgress) => p.juiced && p.reduced;

export interface FeelScenario {
  v: 1;
  target: Target;
  settings: FeelSettings;
}

const num = (raw: unknown, min: number, max: number, fallback: number) => (typeof raw === "number" && Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback);
const bool = (raw: unknown, fallback: boolean) => (typeof raw === "boolean" ? raw : fallback);

export function sanitize(raw: unknown): FeelScenario | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { v?: unknown; target?: unknown; settings?: unknown };
  if (r.v !== 1 || !r.settings || typeof r.settings !== "object") return null;
  const s = r.settings as Record<string, unknown>;
  const shake = (s.shake && typeof s.shake === "object" ? s.shake : {}) as Record<string, unknown>;
  return {
    v: 1,
    target: r.target === "Crawler" ? "Crawler" : "Drone",
    settings: {
      hitStopMs: Math.round(num(s.hitStopMs, 0, MAX_HITSTOP_MS, DEFAULT_HITSTOP_MS)),
      shake: { Drone: num(shake.Drone, 0, MAX_SHAKE, SHAKE.Drone), Crawler: num(shake.Crawler, 0, MAX_SHAKE, SHAKE.Crawler) },
      popup: bool(s.popup, true),
      sparks: bool(s.sparks, true),
      sound: bool(s.sound, true),
      pitchSpread: num(s.pitchSpread, 0, 0.3, PITCH_SPREAD),
      reducedMotion: bool(s.reducedMotion, false),
    },
  };
}

/** The plan as the Luau table FeelRules.planHitFeedback returns. */
export function luau(plan: FeedbackPlan, target: Target): string {
  return [
    `-- FeelRules.planHitFeedback for a ${DAMAGE}-damage hit on a ${target}`,
    "{",
    `\tplayConfirm = true,`,
    `\thitStopSeconds = ${(plan.hitStopMs / 1000).toFixed(3)},`,
    `\tshakeAmplitude = ${plan.shakeAmplitude.toFixed(2)},`,
    `\tdamageText = ${plan.damageText ? `"${plan.damageText}"` : "nil"},`,
    `\tplayLayeredClang = ${plan.pitch !== null},`,
    "}",
  ].join("\n");
}
