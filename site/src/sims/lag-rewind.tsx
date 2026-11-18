"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { SimComponentProps } from "./names";
import { CodeBlock, Field, Goals } from "./lab-parts";
import {
  EMPTY_PROGRESS,
  HIT_RADIUS,
  HISTORY_SECONDS,
  INTERP_DELAY,
  MAX_REWIND,
  PATROL,
  PING_MAX,
  PLAYER,
  WRENCH_RANGE,
  advance,
  clientView,
  droneAt,
  goalDone,
  historyAt,
  judgeSwing,
  luau,
  sanitize,
  type CheckId,
  type RewindScenario,
  type Swing,
  type Vec,
} from "./models/rewind";
import { useReducedMotion } from "./ui/playback";
import { useScenario } from "./ui/use-scenario";
import "./pro-sims.css";

/**
 * Lag compensation, top-down: the drone patrols past the player, the client draws it behind
 * the server, and each swing is judged three ways. Presets: "lan" (0 ms), "typical"
 * (default, 150 ms), "far" (600 ms). The ping lives in the hash as #lag-rewind=<base64url JSON>.
 */

const ANCHOR = "lag-rewind";
const PRESET_PING: Record<string, number> = { lan: 0, typical: 150, far: 600 };
const SCALE = 20;
const W = 26 * SCALE;
const H = 14.5 * SCALE;
const sx = (x: number) => (x + 13) * SCALE;
const sy = (z: number) => (z + 13) * SCALE;
const START_T = 1.2;
const STEP = 0.1;

const CHECKS: Array<{ id: CheckId; title: string; help: string }> = [
  { id: "now", title: "Server now", help: "Test the swing against where the drone is when the swing arrives." },
  { id: "rewound", title: "Rewound", help: "Test it against where the player saw the drone, however long ago." },
  { id: "clamped", title: `Rewound, clamped at ${MAX_REWIND} s`, help: "What CombatService does: rewind, but never more than MAX_REWIND." },
];

const LABEL_W = 70;
const LABEL_GAP = 14;

interface Label {
  key: string;
  text: string;
  x: number;
  y: number;
}

/** Keep labels inside the viewBox, and push one down when it would sit on another label. */
function placeLabels(labels: Label[]): Label[] {
  const placed: Label[] = [];
  for (const l of [...labels].sort((a, b) => a.y - b.y)) {
    const x = Math.min(W - LABEL_W / 2, Math.max(LABEL_W / 2, l.x));
    let y = Math.min(H - 6, Math.max(12, l.y));
    let moved = true;
    while (moved) {
      moved = false;
      for (const p of placed) {
        if (Math.abs(p.x - x) < LABEL_W && Math.abs(p.y - y) < LABEL_GAP) {
          y = p.y + LABEL_GAP;
          moved = true;
        }
      }
    }
    placed.push({ ...l, x, y: Math.min(H - 6, y) });
  }
  return placed;
}

const ms = (s: number) => `${Math.round(s * 1000)} ms`;

export default function LagRewind({ preset, onGoal }: SimComponentProps) {
  const startPing = PRESET_PING[preset ?? ""] ?? PRESET_PING.typical!;
  const { scenario, setScenario, fromLink, copyLink, copied } = useScenario<RewindScenario>(ANCHOR, () => ({ v: 1, pingMs: startPing }), sanitize);
  const reduced = useReducedMotion();
  const [t, setT] = useState(START_T);
  const [playing, setPlaying] = useState(true);
  const [swing, setSwing] = useState<Swing | null>(null);
  const [log, setLog] = useState<Swing[]>([]);
  const [progress, setProgress] = useState(EMPTY_PROGRESS);
  const progressRef = useRef(EMPTY_PROGRESS);
  const sent = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const ping = scenario.pingMs;

  useEffect(() => {
    if (fromLink) rootRef.current?.scrollIntoView({ block: "center" });
  }, [fromLink]);

  // Reduced motion: the drone waits for Step or Play instead of moving on its own.
  const [stoppedForReduced, setStoppedForReduced] = useState(false);
  if (reduced && !stoppedForReduced) {
    setStoppedForReduced(true);
    setPlaying(false);
  }

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setT((x) => x + dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const doSwing = (aim?: Vec) => {
    const s = judgeSwing(t, ping, aim);
    setSwing(s);
    setLog((l) => [s, ...l].slice(0, 5));
    setPlaying(false);
    const next = advance(progressRef.current, s);
    progressRef.current = next;
    setProgress(next);
    if (goalDone(next) && !sent.current) {
      sent.current = true;
      onGoal();
    }
  };

  const onStageDown = (e: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    doSwing({ x: p.x / SCALE - 13, z: p.y / SCALE - 13 });
  };

  const onStageKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === " " || e.key === "Enter" || e.key === "f" || e.key === "F") {
      e.preventDefault();
      doSwing();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepClock();
    } else if (e.key === "p" || e.key === "P") {
      e.preventDefault();
      resume();
    }
  };

  const stepClock = () => {
    setPlaying(false);
    setSwing(null);
    setT((x) => x + STEP);
  };
  const resume = () => {
    setSwing(null);
    setPlaying((p) => !p);
  };

  // While a swing is shown, everything is drawn as it was when the swing reached the server.
  const now = swing ? swing.arriveAt : t;
  const server = droneAt(now);
  const view = useMemo(() => (swing ? { seenAt: swing.seenAt, position: swing.seen } : clientView(t, ping)), [swing, t, ping]);
  const history = swing ? swing.history : historyAt(now);
  const summary = swing
    ? `Swing at ${ping} ms of ping. Server now: ${swing.checks.now.hit ? "hit" : "miss"}. Rewound: ${swing.checks.rewound.hit ? "hit" : "miss"}. Clamped: ${swing.checks.clamped.hit ? "hit" : "miss"}.`
    : "";

  const labels = placeLabels([
    { key: "server", text: "server", x: sx(server.x), y: sy(server.z) - 18 },
    { key: "screen", text: "your screen", x: sx(view.position.x), y: sy(view.position.z) + 28 },
    ...(swing
      ? CHECKS.map((c) => {
          const j = swing.checks[c.id];
          return { key: c.id, text: c.id, x: sx(j.position.x), y: sy(j.position.z) + (c.id === "now" ? -46 : c.id === "rewound" ? 58 : 76) };
        })
      : []),
  ]);

  return (
    <div className="lab" ref={rootRef} id={ANCHOR} aria-label="Lag and rewind">
      <div className="lab-row">
        <button type="button" className="button small" onClick={() => doSwing()}>
          Swing
        </button>
        <button type="button" className="button small quiet" aria-pressed={playing} onClick={resume}>
          {playing ? "Pause" : swing ? "Resume" : "Play"}
        </button>
        <button type="button" className="button small quiet" onClick={stepClock}>
          Step 0.1 s
        </button>
        <button type="button" className="text-button" onClick={copyLink}>
          {copied ? "Link copied" : "Copy a link to this ping"}
        </button>
      </div>
      <p className="note lab-hint">
        Press Swing (or focus the yard and press <kbd>Space</kbd>) to swing at the drone where your screen shows it, or click the yard to swing at that spot. <kbd>P</kbd> plays or pauses and <kbd>→</kbd> steps 0.1 s.
      </p>
      <div className="lab-layout">
        <div className="lab-col">
          <div className="lab-stage">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              tabIndex={0}
              role="application"
              aria-label={`The yard from above. Ping ${ping} ms. The server's drone is at x ${server.x.toFixed(1)}; your screen shows it at x ${view.position.x.toFixed(1)}.`}
              onPointerDown={onStageDown}
              onKeyDown={onStageKey}
              className="rw-stage"
            >
              <line x1={sx(PATROL.from.x)} y1={sy(PATROL.from.z)} x2={sx(PATROL.to.x)} y2={sy(PATROL.to.z)} className="svg-line svg-dash" style={{ stroke: "var(--line-strong)" }} />
              <circle cx={sx(PLAYER.x)} cy={sy(PLAYER.z)} r={WRENCH_RANGE * SCALE} fill="none" className="svg-grid svg-dash" />
              {history.map((h, i) => (
                <circle key={h.t} cx={sx(h.position.x)} cy={sy(h.position.z)} r={3.5} fill="var(--copper)" opacity={0.25 + (0.6 * i) / Math.max(1, history.length - 1)} />
              ))}
              {swing ? (
                <>
                  <line
                    x1={sx(PLAYER.x)}
                    y1={sy(PLAYER.z)}
                    x2={sx(PLAYER.x + swing.dir.x * WRENCH_RANGE)}
                    y2={sy(PLAYER.z + swing.dir.z * WRENCH_RANGE)}
                    className="svg-line"
                    style={{ stroke: "var(--beacon)", strokeWidth: 3 }}
                  />
                  {CHECKS.map((c) => {
                    const j = swing.checks[c.id];
                    return (
                      <g key={c.id}>
                        <circle cx={sx(j.position.x)} cy={sy(j.position.z)} r={HIT_RADIUS * SCALE} fill="none" className={`svg-line rw-ring is-${c.id}`} style={{ stroke: j.hit ? "var(--ok)" : "var(--bad)" }} />
                      </g>
                    );
                  })}
                </>
              ) : null}
              <circle cx={sx(view.position.x)} cy={sy(view.position.z)} r={11} fill="color-mix(in srgb, var(--beacon) 22%, transparent)" stroke="var(--beacon)" strokeWidth={2} strokeDasharray="4 3" />
              <circle cx={sx(server.x)} cy={sy(server.z)} r={11} fill="var(--copper)" stroke="var(--ink)" strokeWidth={1.5} />
              <circle cx={sx(PLAYER.x)} cy={sy(PLAYER.z)} r={9} fill="var(--beacon)" stroke="var(--ink)" strokeWidth={1.5} />
              <text className="svg-text" x={sx(PLAYER.x) + 14} y={sy(PLAYER.z) + 4} fontSize={13}>
                you
              </text>
              {labels.map((l) => (
                <text key={l.key} className="svg-text" x={l.x} y={l.y} fontSize={12} textAnchor="middle">
                  {l.text}
                </text>
              ))}
            </svg>
            <ul className="rw-legend" aria-label="Legend">
              <li>
                <span className="rw-sw" style={{ background: "var(--copper)" }} />
                Drone on the server
              </li>
              <li>
                <span className="rw-sw is-ghost" />
                Drone on your screen ({ms(ping / 2000 + INTERP_DELAY)} behind)
              </li>
              <li>
                <span className="rw-sw is-dot" />
                History samples (last {HISTORY_SECONDS} s)
              </li>
            </ul>
          </div>
          <HistoryStrip swing={swing} now={now} />
        </div>
        <div className="lab-col">
          <div className="lab-box">
            <h4>Goal</h4>
            <Goals parts={["At 150 ms or more, land a hit only the rewound checks accept", "At 600 ms or more, swing and watch the clamp reject it"]} done={[progress.rewoundOnly, progress.clampRejects]} />
          </div>
          <div className="lab-box">
            <h4>Network</h4>
            <Field id="rw-ping" label="Ping (round trip)" min={0} max={PING_MAX} step={10} value={ping} onChange={(v) => setScenario({ v: 1, pingMs: v })} display={`${ping} ms`} />
            <dl className="lab-dl" style={{ marginTop: "0.4rem" }}>
              <dt>Packets</dt>
              <dd>arrive {ms(ping / 2000)} after they are sent</dd>
              <dt>Drawn</dt>
              <dd>{ms(INTERP_DELAY)} behind the newest packet</dd>
              <dt>Claim age</dt>
              <dd style={{ color: ping / 1000 + INTERP_DELAY > MAX_REWIND ? "var(--bad)" : undefined }}>
                {ms(ping / 1000 + INTERP_DELAY)} when the swing lands (MAX_REWIND {ms(MAX_REWIND)})
              </dd>
            </dl>
          </div>
          <div className="lab-box">
            <h4>Swings</h4>
            {log.length ? (
              <ol className="lab-log" aria-label="Swings, newest first">
                {log.map((s, i) => (
                  <li key={`${s.clickAt}-${i}`}>
                    {s.pingMs} ms: now {s.checks.now.hit ? "hit" : "miss"}, rewound {s.checks.rewound.hit ? "hit" : "miss"}, clamped {s.checks.clamped.hit ? "hit" : "miss"}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="note lab-hint">No swings yet.</p>
            )}
          </div>
        </div>
      </div>
      <div className="rw-checks">
        {CHECKS.map((c) => {
          const j = swing?.checks[c.id];
          return (
            <section key={c.id} className={`lab-box rw-check${j ? (j.hit ? " is-hit" : " is-miss") : ""}`} aria-label={c.title}>
              <h4>{c.title}</h4>
              <p className={`rw-verdict${j ? (j.hit ? " is-ok" : " is-bad") : ""}`}>{j ? (j.hit ? "Hit" : "Miss") : "No swing yet"}</p>
              <p className="note lab-hint">{c.help}</p>
              {j && swing ? (
                <p className="label">
                  tested {ms(swing.arriveAt - j.at)} back, {j.miss.toFixed(1)} studs off (radius {HIT_RADIUS})
                </p>
              ) : null}
            </section>
          );
        })}
      </div>
      <CodeBlock title="CombatService's check for this swing" code={luau(swing)} />
      <p className="visually-hidden" role="status" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}

/** The last second on the server: each history sample, what the player saw, and the clamp. */
function HistoryStrip({ swing, now }: { swing: Swing | null; now: number }) {
  const SW = 520;
  const SH = 64;
  const padX = 16;
  const from = now - HISTORY_SECONDS;
  const x = (t: number) => padX + ((t - from) / HISTORY_SECONDS) * (SW - 2 * padX);
  const samples = historyAt(now);
  const clampAt = now - MAX_REWIND;
  const seenX = swing ? Math.max(padX - 6, x(swing.seenAt)) : null;
  return (
    <div className="lab-stage">
      <svg viewBox={`0 0 ${SW} ${SH}`} role="img" aria-label={swing ? `History buffer. The swing claims ${ms(swing.age)} ago; the clamp allows ${ms(MAX_REWIND)}.` : `History buffer: the last ${HISTORY_SECONDS} s of drone positions, one every 0.1 s.`}>
        <rect x={x(clampAt)} y={14} width={x(now) - x(clampAt)} height={22} fill="color-mix(in srgb, var(--ok) 16%, transparent)" />
        <line x1={padX} x2={SW - padX} y1={25} y2={25} className="svg-grid svg-grid-strong" />
        {samples.map((s) => (
          <line key={s.t} x1={x(s.t)} x2={x(s.t)} y1={17} y2={33} style={{ stroke: "var(--copper)", strokeWidth: 2 }} />
        ))}
        <line x1={x(clampAt)} x2={x(clampAt)} y1={10} y2={40} style={{ stroke: "var(--ok)", strokeWidth: 2 }} strokeDasharray="4 3" />
        <text className="svg-text" x={x(clampAt)} y={54} fontSize={11} textAnchor="middle">
          now - {MAX_REWIND} s
        </text>
        <text className="svg-text" x={x(now)} y={54} fontSize={11} textAnchor="end">
          now
        </text>
        <text className="svg-text" x={padX} y={54} fontSize={11}>
          now - {HISTORY_SECONDS} s
        </text>
        {seenX !== null && swing ? (
          <g>
            <path d={`M ${seenX} 6 l -5 -6 h 10 z`} transform="translate(0 6)" fill="var(--beacon)" />
            <line x1={seenX} x2={seenX} y1={12} y2={38} style={{ stroke: "var(--beacon)", strokeWidth: 2.5 }} />
            <text className="svg-text" x={Math.min(SW - 70, Math.max(70, seenX))} y={10} fontSize={11} textAnchor="middle">
              you saw it {ms(swing.age)} ago
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
}
