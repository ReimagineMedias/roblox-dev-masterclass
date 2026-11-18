"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Reduced motion: playback jumps from event to event instead of sliding the clock. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(m.matches);
    sync();
    m.addEventListener("change", sync);
    return () => m.removeEventListener("change", sync);
  }, []);
  return reduced;
}

/** Index of the last frame at or before t, or -1 before the first event. */
export function frameIndexAt(frames: ReadonlyArray<{ t: number }>, t: number): number {
  let lo = 0;
  let hi = frames.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((frames[mid]?.t ?? Infinity) <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

export interface Playback {
  /** Virtual time in ms. */
  t: number;
  playing: boolean;
  speed: number;
  setSpeed: (n: number) => void;
  atEnd: boolean;
  /** Start again from zero and play. */
  run: () => void;
  toggle: () => void;
  step: (dir: 1 | -1) => void;
  seek: (ms: number) => void;
  reset: () => void;
}

const TICK_MS = 80;

export function usePlayback(frameTimes: number[], horizonMs: number): Playback {
  const reduced = useReducedMotion();
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const times = useRef(frameTimes);
  const tRef = useRef(0);
  // Keep the latest values readable from timers and handlers.
  useEffect(() => {
    times.current = frameTimes;
    tRef.current = t;
  });

  useEffect(() => {
    if (!playing) return;
    let sinceJump = 0;
    const id = window.setInterval(() => {
      const now = tRef.current;
      let next = now;
      if (reduced) {
        sinceJump += TICK_MS;
        if (sinceJump < 700) return;
        sinceJump = 0;
        next = times.current.find((x) => x > now) ?? horizonMs;
      } else {
        next = now + TICK_MS * speed;
      }
      if (next >= horizonMs) {
        setT(horizonMs);
        setPlaying(false);
      } else setT(next);
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [playing, speed, reduced, horizonMs]);

  const seek = useCallback(
    (ms: number) => {
      setPlaying(false);
      setT(Math.min(horizonMs, Math.max(0, ms)));
    },
    [horizonMs],
  );
  const run = useCallback(() => {
    setT(0);
    setPlaying(true);
  }, []);
  const toggle = useCallback(() => {
    if (tRef.current >= horizonMs) setT(0);
    setPlaying((p) => !p);
  }, [horizonMs]);
  const step = useCallback(
    (dir: 1 | -1) => {
      setPlaying(false);
      const now = tRef.current;
      const list = times.current;
      if (dir === 1) setT(list.find((x) => x > now) ?? horizonMs);
      else {
        const before = list.filter((x) => x < now);
        setT(before.length ? (before[before.length - 1] ?? 0) : 0);
      }
    },
    [horizonMs],
  );
  const reset = useCallback(() => {
    setPlaying(false);
    setT(0);
  }, []);

  return { t, playing, speed, setSpeed, atEnd: t >= horizonMs, run, toggle, step, seek, reset };
}

const fmt = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function PlaybackBar({ pb, horizonMs }: { pb: Playback; horizonMs: number }) {
  return (
    <div className="sx-bar" role="group" aria-label="Playback">
      <button type="button" className="button small" onClick={pb.run}>
        Run
      </button>
      <button type="button" className="button small quiet" onClick={pb.toggle} aria-pressed={pb.playing}>
        {pb.playing ? "Pause" : "Play"}
      </button>
      <button type="button" className="button small quiet" onClick={() => pb.step(-1)} disabled={pb.t <= 0}>
        Step back
      </button>
      <button type="button" className="button small quiet" onClick={() => pb.step(1)} disabled={pb.atEnd}>
        Step
      </button>
      <label className="sx-scrub">
        <span className="visually-hidden">Timeline position</span>
        <input
          type="range"
          min={0}
          max={horizonMs}
          step={100}
          value={Math.min(pb.t, horizonMs)}
          onChange={(e) => pb.seek(Number(e.target.value))}
          aria-valuetext={`${fmt(pb.t)} of ${fmt(horizonMs)}`}
        />
      </label>
      <span className="label sx-clock">
        {fmt(pb.t)} / {fmt(horizonMs)}
      </span>
      <label className="sx-speed">
        <span className="note">Speed</span>
        <select value={pb.speed} onChange={(e) => pb.setSpeed(Number(e.target.value))}>
          <option value={1}>1x</option>
          <option value={2}>2x</option>
          <option value={4}>4x</option>
          <option value={8}>8x</option>
        </select>
      </label>
    </div>
  );
}

const MARK: Record<string, string> = { info: "-", good: "OK", bad: "NO", warn: "!!" };

export interface Narrated {
  t: number;
  text: string;
  tone: "info" | "good" | "bad" | "warn";
}

/** The event log (newest first) plus a polite live region that reads out each new event. */
export function Narration({ frames, t, empty }: { frames: Narrated[]; t: number; empty: string }) {
  const idx = frameIndexAt(frames, t);
  const shown = frames.slice(Math.max(0, idx - 9), idx + 1).reverse();
  const latest = idx >= 0 ? frames[idx] : undefined;
  return (
    <>
      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {latest ? `${(latest.t / 1000).toFixed(1)} seconds. ${latest.text}` : ""}
      </p>
      <ol className="sx-log" aria-label="What happened, newest first">
        {shown.length === 0 ? <li className="note">{empty}</li> : null}
        {shown.map((f, i) => (
          <li key={`${f.t}-${idx - i}`} className={`tone-${f.tone}${i === 0 ? " is-latest" : ""}`}>
            <span className="label sx-time">{(f.t / 1000).toFixed(1)} s</span>
            <span className={`sx-mark tone-${f.tone}`} aria-hidden="true">
              {MARK[f.tone]}
            </span>
            <span>{f.text}</span>
          </li>
        ))}
      </ol>
    </>
  );
}
