"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { SimComponentProps } from "./names";
import { Check, CodeBlock, Field, Goals, Seg } from "./lab-parts";
import {
  CONTACT_MS,
  DRY,
  EMPTY_PROGRESS,
  JUICED,
  MAX_HITSTOP_MS,
  MAX_SHAKE,
  POPUP_MS,
  SHAKE_SECONDS,
  SWING_MS,
  advance,
  goalDone,
  luau,
  planHit,
  sanitize,
  shakeEnvelope,
  sparkDirs,
  swingFrame,
  type FeedbackPlan,
  type FeelScenario,
  type FeelSettings,
  type Target,
} from "./models/hitfeel";
import { useReducedMotion } from "./ui/playback";
import { useScenario } from "./ui/use-scenario";
import "./pro-sims.css";

/**
 * A bench for one wrench hit: swing at a drone or a crawler and switch each feedback layer.
 * Presets: "juiced" (default, the m16 values), "dry" (every layer off).
 * The setup lives in the hash as #hit-feel-bench=<base64url JSON>.
 */

const ANCHOR = "hit-feel-bench";
const W = 520;
const H = 280;
/** Pixels per stud for the camera shake and the popup rise. */
const PX = 30;
const SHOULDER = { x: 186, y: 160 };
const ARM = 78;
const HIT_AT = { x: 276, y: 196 };

type Mode = "mine" | "dry";

interface Active {
  plan: FeedbackPlan;
  seed: number;
  target: Target;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** A short synthesized thump and metal clang, each at its jittered pitch. */
function playClang(ctx: AudioContext, pitch: { hit: number; clang: number }, delayS: number) {
  const t0 = ctx.currentTime + delayS;
  const out = ctx.createGain();
  out.gain.value = 0.22;
  out.connect(ctx.destination);

  const thump = ctx.createOscillator();
  const tg = ctx.createGain();
  thump.type = "sine";
  thump.frequency.setValueAtTime(140 * pitch.hit, t0);
  thump.frequency.exponentialRampToValueAtTime(55 * pitch.hit, t0 + 0.12);
  tg.gain.setValueAtTime(0.0001, t0);
  tg.gain.exponentialRampToValueAtTime(0.9, t0 + 0.005);
  tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
  thump.connect(tg).connect(out);
  thump.start(t0);
  thump.stop(t0 + 0.2);

  for (const [ratio, level] of [
    [1, 0.35],
    [2.76, 0.22],
    [5.4, 0.14],
    [8.93, 0.08],
  ] as const) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = 520 * pitch.clang * ratio;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(level, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42 / Math.sqrt(ratio));
    o.connect(g).connect(out);
    o.start(t0);
    o.stop(t0 + 0.45);
  }
}

export default function HitFeelBench({ preset, onGoal }: SimComponentProps) {
  const startDry = preset === "dry";
  const { scenario, setScenario, fromLink, copyLink, copied } = useScenario<FeelScenario>(ANCHOR, () => ({ v: 1, target: "Drone", settings: { ...JUICED, shake: { ...JUICED.shake } } }), sanitize);
  const osReduced = useReducedMotion();
  const [mode, setMode] = useState<Mode>(startDry ? "dry" : "mine");
  const [active, setActive] = useState<Active | null>(null);
  const [tMs, setTMs] = useState(0);
  const [swings, setSwings] = useState(0);
  const [progress, setProgress] = useState(EMPTY_PROGRESS);
  const progressRef = useRef(EMPTY_PROGRESS);
  const sent = useRef(false);
  const audio = useRef<AudioContext | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const seedRef = useRef(1);
  const rollRef = useRef<() => number>(Math.random);

  const s = scenario.settings;
  const target = scenario.target;
  const effective: FeelSettings = mode === "dry" ? DRY : s;
  const preview = planHit(effective, target);

  useEffect(() => {
    if (fromLink) rootRef.current?.scrollIntoView({ block: "center" });
  }, [fromLink]);

  // Animate the swing in real time; under the system's reduced motion setting, show one still.
  useEffect(() => {
    if (!active || osReduced) return;
    let raf = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const t = now - started;
      setTMs(t);
      if (!swingFrame(active.plan, t, active.seed).over) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, osReduced]);

  const set = (patch: Partial<FeelSettings>) => setScenario((sc) => ({ ...sc, settings: { ...sc.settings, ...patch } }));
  const setShake = (v: number) => setScenario((sc) => ({ ...sc, settings: { ...sc.settings, shake: { ...sc.settings.shake, [sc.target]: v } } }));

  const swing = () => {
    const plan = planHit(effective, target, [rollRef.current(), rollRef.current()]);
    seedRef.current += 1;
    setActive({ plan, seed: seedRef.current, target });
    setTMs(osReduced ? CONTACT_MS + 20 : 0);
    setSwings((n) => n + 1);
    if (plan.pitch) {
      try {
        audio.current ??= new AudioContext();
        if (audio.current.state === "suspended") void audio.current.resume();
        playClang(audio.current, plan.pitch, osReduced ? 0 : CONTACT_MS / 1000);
      } catch {
        /* no audio in this browser */
      }
    }
    const next = advance(progressRef.current, effective, target, plan);
    progressRef.current = next;
    setProgress(next);
    if (goalDone(next) && !sent.current) {
      sent.current = true;
      onGoal();
    }
  };

  const onStageKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === " " || e.key === "Enter" || e.key === "f" || e.key === "F") {
      e.preventDefault();
      swing();
    }
  };

  const shown = active ?? { plan: preview, seed: 0, target };
  const frame = active ? swingFrame(active.plan, tMs, active.seed) : swingFrame(preview, 0);
  const tip = { x: SHOULDER.x + ARM * Math.cos(rad(frame.angle)), y: SHOULDER.y + ARM * Math.sin(rad(frame.angle)) };
  const camX = frame.shakeX * PX;
  const camY = frame.shakeY * PX;
  const flash = active && frame.contact && tMs - CONTACT_MS < 90;
  const dirs = sparkDirs(shown.plan.sparks, shown.seed + 11);
  const isDrone = shown.target === "Drone";
  const summary = active
    ? `Hit: hit stop ${active.plan.hitStopMs} ms, shake ${active.plan.shakeAmplitude.toFixed(2)}, ${active.plan.damageText ? `popup ${active.plan.damageText}` : "no popup"}, ${active.plan.sparks} sparks, ${active.plan.pitch ? "sound on" : "no sound"}.`
    : "";

  return (
    <div className="lab" ref={rootRef} id={ANCHOR} aria-label="Hit feel bench">
      <div className="lab-row">
        <button type="button" className="button small" onClick={swing}>
          Swing
        </button>
        <Seg
          label="Compare"
          value={mode}
          options={[
            { id: "dry", label: "Dry (m14-ship)" },
            { id: "mine", label: "Juiced (your setup)" },
          ]}
          onChange={setMode}
        />
        <button type="button" className="text-button" onClick={copyLink}>
          {copied ? "Link copied" : "Copy a link to this setup"}
        </button>
      </div>
      <p className="note lab-hint">
        Swing with the button, a click on the bench, or <kbd>Space</kbd> with the bench focused. Flip between Dry and Juiced and swing again. Sound starts on your first swing.
        {osReduced ? " Your system asks for reduced motion, so each swing shows the moment just after contact as a still." : ""}
      </p>
      <div className="lab-layout">
        <div className="lab-col">
          <div className="lab-stage hf-stage">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              tabIndex={0}
              role="application"
              aria-label={`The bench: you and a ${target.toLowerCase()}. ${swings} swing${swings === 1 ? "" : "s"} so far. Press Space to swing.`}
              onPointerDown={swing}
              onKeyDown={onStageKey}
            >
              <g transform={`translate(${camX.toFixed(2)} ${camY.toFixed(2)})`}>
                <line x1={-40} x2={W + 40} y1={238} y2={238} className="svg-grid svg-grid-strong" />
                {Array.from({ length: 12 }, (_, i) => (
                  <line key={i} x1={i * 48} x2={i * 48 - 14} y1={238} y2={256} className="svg-grid" />
                ))}
                {/* the player */}
                <rect x={150} y={150} width={36} height={70} rx={8} fill="var(--beacon)" stroke="var(--ink)" strokeWidth={1.5} />
                <circle cx={168} cy={130} r={16} fill="var(--beacon)" stroke="var(--ink)" strokeWidth={1.5} />
                <rect x={152} y={220} width={12} height={18} fill="var(--ink)" />
                <rect x={172} y={220} width={12} height={18} fill="var(--ink)" />
                {/* the wrench */}
                <line x1={SHOULDER.x} y1={SHOULDER.y} x2={tip.x} y2={tip.y} stroke="var(--ink)" strokeWidth={7} strokeLinecap="round" />
                <circle cx={tip.x} cy={tip.y} r={9} fill="none" stroke="var(--ink)" strokeWidth={5} />
                {/* the target */}
                {isDrone ? (
                  <g>
                    <ellipse cx={HIT_AT.x + 26} cy={HIT_AT.y - 6} rx={30} ry={18} fill={flash ? "var(--page)" : "var(--copper)"} stroke="var(--ink)" strokeWidth={1.5} />
                    <line x1={HIT_AT.x - 10} x2={HIT_AT.x + 62} y1={HIT_AT.y - 32} y2={HIT_AT.y - 32} stroke="var(--ink)" strokeWidth={3} />
                    <line x1={HIT_AT.x + 26} x2={HIT_AT.x + 26} y1={HIT_AT.y - 32} y2={HIT_AT.y - 22} stroke="var(--ink)" strokeWidth={3} />
                    <circle cx={HIT_AT.x + 38} cy={HIT_AT.y - 8} r={5} fill="var(--page)" />
                  </g>
                ) : (
                  <g>
                    <rect x={HIT_AT.x - 2} y={HIT_AT.y - 10} width={66} height={34} rx={14} fill={flash ? "var(--page)" : "var(--copper)"} stroke="var(--ink)" strokeWidth={1.5} />
                    {[0, 1, 2].map((i) => (
                      <line key={i} x1={HIT_AT.x + 10 + i * 20} x2={HIT_AT.x + 4 + i * 20} y1={HIT_AT.y + 24} y2={238} stroke="var(--ink)" strokeWidth={3} />
                    ))}
                    <circle cx={HIT_AT.x + 50} cy={HIT_AT.y + 2} r={5} fill="var(--page)" />
                  </g>
                )}
                {/* sparks */}
                {frame.sparkT !== null
                  ? dirs.map((d, i) => {
                      const r0 = 6 + frame.sparkT! * 40 * d.speed;
                      const r1 = r0 + 10 * (1 - frame.sparkT!);
                      return (
                        <line
                          key={i}
                          x1={HIT_AT.x + d.dx * r0}
                          y1={HIT_AT.y + d.dy * r0}
                          x2={HIT_AT.x + d.dx * r1}
                          y2={HIT_AT.y + d.dy * r1}
                          stroke="var(--pad)"
                          strokeWidth={2.5}
                          strokeLinecap="round"
                          opacity={1 - frame.sparkT! * 0.8}
                        />
                      );
                    })
                  : null}
                {/* damage popup */}
                {frame.popup && shown.plan.damageText ? (
                  <text x={HIT_AT.x + 26} y={HIT_AT.y - 46 - frame.popup.rise * PX} textAnchor="middle" className="hf-popup" opacity={frame.popup.opacity}>
                    {shown.plan.damageText}
                  </text>
                ) : null}
              </g>
              {frame.frozen ? (
                <text x={W - 10} y={22} textAnchor="end" className="svg-text" fontSize={12}>
                  hit stop
                </text>
              ) : null}
            </svg>
          </div>
          <Timeline plan={shown.plan} tMs={active ? tMs : null} />
        </div>
        <div className="lab-col">
          <div className="lab-box">
            <h4>Goal</h4>
            <Goals parts={["Land a juiced hit with hit stop between 40 and 80 ms", "Turn on Reduced motion and land a hit: no shake, no hit stop, still clear"]} done={[progress.juiced, progress.reduced]} />
          </div>
          <div className="lab-box">
            <h4>Feedback layers</h4>
            <Seg label="Target" value={target} options={[{ id: "Drone", label: "Drone" }, { id: "Crawler", label: "Crawler" }]} onChange={(v) => setScenario((sc) => ({ ...sc, target: v }))} />
            <Field id="hf-stop" label="Hit stop" min={0} max={MAX_HITSTOP_MS} step={5} value={s.hitStopMs} onChange={(v) => set({ hitStopMs: v })} display={`${s.hitStopMs} ms`} />
            <Field id="hf-shake" label={`Shake (${target.toLowerCase()})`} min={0} max={MAX_SHAKE} step={0.05} value={s.shake[target]} onChange={setShake} display={s.shake[target].toFixed(2)} />
            <Field id="hf-pitch" label="Pitch spread" min={0} max={0.3} step={0.01} value={s.pitchSpread} onChange={(v) => set({ pitchSpread: v })} display={`±${Math.round(s.pitchSpread * 100)}%`} />
            <div className="hf-checks">
              <Check label="Damage popup" checked={s.popup} onChange={(v) => set({ popup: v })} />
              <Check label="Sparks" checked={s.sparks} onChange={(v) => set({ sparks: v })} />
              <Check label="Layered clang" checked={s.sound} onChange={(v) => set({ sound: v })} />
              <Check label="Reduced motion" checked={s.reducedMotion} onChange={(v) => set({ reducedMotion: v })} />
            </div>
            <div className="lab-row">
              <button type="button" className="button small quiet" onClick={() => setScenario((sc) => ({ ...sc, settings: { ...JUICED, shake: { ...JUICED.shake } } }))}>
                Game values
              </button>
            </div>
            {mode === "dry" ? <p className="note lab-hint">Dry is on: every swing ignores these switches until you pick Juiced again.</p> : null}
          </div>
        </div>
      </div>
      <CodeBlock title="The plan FeelRules returns for the next hit" code={luau(preview, target)} />
      <p className="visually-hidden" role="status" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}

/** One hit on a time axis: the swing, contact, the hit stop, the shake envelope and the popup. */
function Timeline({ plan, tMs }: { plan: FeedbackPlan; tMs: number | null }) {
  const TW = 520;
  const TH = 96;
  const span = 900;
  const padL = 70;
  const x = (ms: number) => padL + (ms / span) * (TW - padL - 10);
  const rows = { swing: 18, shake: 52, popup: 80 };
  const env: string[] = [];
  for (let ms = 0; ms <= SHAKE_SECONDS * 1000; ms += 10) {
    const v = shakeEnvelope(plan.shakeAmplitude, ms / 1000, false) / MAX_SHAKE;
    env.push(`${x(CONTACT_MS + ms).toFixed(1)},${(rows.shake + 10 - v * 20).toFixed(1)}`);
  }
  return (
    <div className="lab-stage">
      <svg viewBox={`0 0 ${TW} ${TH}`} role="img" aria-label={`Timeline of one hit: contact at ${CONTACT_MS} ms, hit stop ${plan.hitStopMs} ms, shake ${plan.shakeAmplitude.toFixed(2)} studs dying out over ${SHAKE_SECONDS * 1000} ms, ${plan.damageText ? `popup for ${POPUP_MS} ms` : "no popup"}.`}>
        <text className="svg-text" x={4} y={rows.swing + 4} fontSize={11}>
          swing
        </text>
        <text className="svg-text" x={4} y={rows.shake + 4} fontSize={11}>
          shake
        </text>
        <text className="svg-text" x={4} y={rows.popup + 4} fontSize={11}>
          popup
        </text>
        <rect x={x(0)} y={rows.swing - 5} width={x(CONTACT_MS) - x(0)} height={10} fill="var(--beacon)" opacity={0.55} />
        {plan.hitStopMs > 0 ? <rect x={x(CONTACT_MS)} y={rows.swing - 7} width={x(CONTACT_MS + plan.hitStopMs) - x(CONTACT_MS)} height={14} fill="var(--pad)" /> : null}
        <rect x={x(CONTACT_MS + plan.hitStopMs)} y={rows.swing - 5} width={x(SWING_MS + plan.hitStopMs) - x(CONTACT_MS + plan.hitStopMs)} height={10} fill="var(--beacon)" opacity={0.55} />
        <line x1={x(CONTACT_MS)} x2={x(CONTACT_MS)} y1={6} y2={TH - 6} style={{ stroke: "var(--ink)", strokeWidth: 1.5 }} strokeDasharray="3 3" />
        <line x1={x(0)} x2={x(span)} y1={rows.shake + 10} y2={rows.shake + 10} className="svg-grid" />
        {plan.shakeAmplitude > 0 ? <polyline points={env.join(" ")} className="svg-line" style={{ stroke: "var(--copper)" }} /> : null}
        {plan.damageText ? <rect x={x(CONTACT_MS)} y={rows.popup - 5} width={x(CONTACT_MS + POPUP_MS) - x(CONTACT_MS)} height={10} fill="var(--pad)" opacity={0.45} /> : null}
        {tMs !== null ? <line x1={x(Math.min(span, tMs))} x2={x(Math.min(span, tMs))} y1={4} y2={TH - 4} style={{ stroke: "var(--bad)", strokeWidth: 2 }} /> : null}
        <text className="svg-text" x={x(CONTACT_MS) + 4} y={TH - 4} fontSize={10}>
          contact
        </text>
        {plan.hitStopMs > 0 ? (
          <text className="svg-text" x={x(SWING_MS + plan.hitStopMs) + 6} y={rows.swing + 4} fontSize={10}>
            {plan.hitStopMs} ms hold
          </text>
        ) : null}
        <text className="svg-text" x={TW - 10} y={TH - 4} fontSize={10} textAnchor="end">
          {span} ms
        </text>
      </svg>
    </div>
  );
}
