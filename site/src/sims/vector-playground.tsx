"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { SimComponentProps } from "./names";
import { CodeBlock, Goals, Seg } from "./lab-parts";
import {
  advance,
  analyse,
  BOUND,
  checks,
  clampWorld,
  COIN_RANGE,
  DRONE_STOP,
  DRONE_TOUCH,
  EMPTY_PROGRESS,
  FRONT_DOT,
  HOVER_Y,
  lookVector,
  luau,
  movePoint,
  ORIGIN_MAX,
  PRESETS,
  presetOf,
  runDrone,
  stepDrone,
  WRENCH_RANGE,
  yawOf,
  type PointKey,
  type Scene,
  type Target,
} from "./vector/scene";
import { fmt, vecText, v3 } from "./vector/vec";

/**
 * Vector playground: the Beacon Yard as a top-down plan plus a side strip.
 * Presets: "chase" (default), "coin", "wrench".
 */
type Selected = PointKey | "face";

const NAMES: Record<Selected, string> = { p: "Player P", c: "Coin C", d: "Drone D", o: "Swing origin O", face: "Facing handle" };

function NumBox({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const shown = editing ? text : String(Number(value.toFixed(2)));
  return (
    <label>
      {label}
      <input
        className="lab-num"
        inputMode="decimal"
        value={shown}
        aria-label={label}
        onFocus={() => {
          setText(shown);
          setEditing(true);
        }}
        onBlur={() => setEditing(false)}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number.parseFloat(e.target.value);
          if (Number.isFinite(n)) onCommit(n);
        }}
      />
    </label>
  );
}

const ARROW_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown"];

interface HandleProps {
  id: Selected;
  x: number;
  y: number;
  label: string;
  cls: string;
  shape: "circle" | "square" | "diamond" | "ring";
  selected: boolean;
  r: number;
  fs: number;
  aria: string;
  onSelect: (id: Selected) => void;
  onMove: (id: Selected, e: PointerEvent<SVGGElement>) => void;
  onKey: (id: Selected, e: KeyboardEvent<SVGGElement>) => void;
}

function Handle({ id, x, y, label, cls, shape, selected, r, fs, aria, onSelect, onMove, onKey }: HandleProps) {
  return (
    <g
      className={`svg-handle ${cls}`}
      transform={`translate(${x} ${y})`}
      tabIndex={0}
      role="button"
      aria-label={aria}
      aria-roledescription="draggable point"
      onFocus={() => onSelect(id)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onSelect(id);
        onMove(id, e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) onMove(id, e);
      }}
      onKeyDown={(e) => onKey(id, e)}
    >
      <circle className="svg-hit" r={r * 2.2} />
      {shape === "circle" && <circle r={r} fill="var(--c)" />}
      {shape === "square" && <rect x={-r} y={-r} width={r * 2} height={r * 2} fill="var(--c)" />}
      {shape === "diamond" && <rect x={-r} y={-r} width={r * 2} height={r * 2} fill="var(--c)" transform="rotate(45)" />}
      {shape === "ring" && <circle r={r} fill="var(--wash)" stroke="var(--c)" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
      <circle className="svg-ring" r={r * 1.7} style={selected ? { stroke: "var(--ink)" } : undefined} />
      <text className="svg-text" x={r * 1.5} y={-r * 1.1} fontSize={fs} style={{ pointerEvents: "none" }}>
        {label}
      </text>
    </g>
  );
}

const arrow = (x1: number, y1: number, x2: number, y2: number, size: number): string => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const p = (ang: number) => `${x2 - size * Math.cos(a + ang)},${y2 - size * Math.sin(a + ang)}`;
  return `${x2},${y2} ${p(0.4)} ${p(-0.4)}`;
};

export default function VectorPlayground({ preset, onGoal }: SimComponentProps) {
  const start = presetOf(preset);
  const [key, setKey] = useState(start.key);
  const [scene, setScene] = useState<Scene>(start.preset.scene);
  const [selected, setSelected] = useState<Selected>("p");
  const [target, setTarget] = useState<Target>("coin");
  const [progress, setProgress] = useState(EMPTY_PROGRESS);
  const progressRef = useRef(EMPTY_PROGRESS);
  const sent = useRef(false);
  const topRef = useRef<SVGSVGElement>(null);
  const sideRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(560);
  const uid = useId().replace(/:/g, "");

  useEffect(() => {
    const el = topRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(240, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const k = 104 / width;
  const fs = 11 * k;
  const hr = Math.max(2, 7 * k);

  const commit = (next: Scene, stepped = false, nextKey = key) => {
    setScene(next);
    const r = advance(nextKey, progressRef.current, next, stepped);
    progressRef.current = r.progress;
    setProgress(r.progress);
    if (r.done && !sent.current) {
      sent.current = true;
      onGoal();
    }
  };

  const choosePreset = (name: string) => {
    const p = presetOf(name);
    setKey(p.key);
    progressRef.current = EMPTY_PROGRESS;
    setProgress(EMPTY_PROGRESS);
    setScene(p.preset.scene);
  };

  const toWorld = (svg: SVGSVGElement, e: PointerEvent<SVGGElement>): { x: number; y: number } => {
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const w = pt.matrixTransform(m.inverse());
    return { x: w.x, y: w.y };
  };

  const moveTop = (id: Selected, e: PointerEvent<SVGGElement>) => {
    if (!topRef.current) return;
    const w = toWorld(topRef.current, e);
    if (id === "face") commit({ ...scene, yaw: yawOf(w.x - scene.p.x, w.y - scene.p.z) });
    else commit(movePoint(scene, id, v3(clampWorld(w.x), scene[id].y, clampWorld(w.y))));
  };

  const moveSide = (id: Selected, e: PointerEvent<SVGGElement>) => {
    if (!sideRef.current || id === "face") return;
    const w = toWorld(sideRef.current, e);
    commit(movePoint(scene, id, v3(clampWorld(w.x), clampWorld(-w.y, 0, 12), scene[id].z)));
  };

  const onKey = (id: Selected, e: KeyboardEvent<SVGGElement>) => {
    if (!ARROW_KEYS.includes(e.key)) return;
    e.preventDefault();
    const step = e.shiftKey ? 0.1 : 0.5;
    if (id === "face") {
      const d = (e.shiftKey ? 1 : 5) * (e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0);
      commit({ ...scene, yaw: (((scene.yaw + d) % 360) + 360) % 360 });
      return;
    }
    const p = scene[id];
    const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
    const dz = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
    const dy = e.key === "PageUp" ? step : e.key === "PageDown" ? -step : 0;
    commit(movePoint(scene, id, v3(clampWorld(p.x + dx), clampWorld(p.y + dy, 0, 12), clampWorld(p.z + dz))));
  };

  const setCoord = (axis: "x" | "y" | "z", n: number) => {
    if (selected === "face") return;
    const p = scene[selected];
    const val = axis === "y" ? clampWorld(n, 0, 12) : clampWorld(n);
    commit(movePoint(scene, selected, { ...p, [axis]: val }));
  };

  const step = () => commit(stepDrone(scene).scene, true);
  const run = () => commit(runDrone(scene, 1).scene, true);

  const a = analyse(scene, target);
  const c = checks(scene);
  const p = scene.p;
  const dir = (deg: number, len: number) => {
    const l = lookVector(scene.yaw + deg);
    return { x: p.x + l.x * len, y: p.z + l.z * len };
  };
  const tip = dir(0, WRENCH_RANGE);
  const left = dir(-60, WRENCH_RANGE);
  const right = dir(60, WRENCH_RANGE);
  const face = dir(0, 6);
  const sel = (id: Selected) => selected === id;
  const mid = (u: { x: number; z: number }) => ({ x: p.x + (u.x - p.x) * 0.68, y: p.z + (u.z - p.z) * 0.68 });
  const cMid = mid(scene.c);
  const coinLabel = `(${fmt(scene.c.x - p.x)}, ${fmt(scene.c.z - p.z)})  ${fmt(c.coin.distance)}`;
  const aria = (id: PointKey) => `${NAMES[id]} at X ${fmt(scene[id].x)}, Y ${fmt(scene[id].y)}, Z ${fmt(scene[id].z)}. Arrow keys move it 0.5 studs, Shift for 0.1, Page Up and Page Down change height.`;
  const sideAria = aria;
  const pointCls: Record<PointKey, string> = { p: "is-player", c: "is-coin", d: "is-drone", o: "is-player" };
  const shapes: Record<PointKey, HandleProps["shape"]> = { p: "circle", c: "circle", d: "diamond", o: "ring" };
  const letter: Record<PointKey, string> = { p: "P", c: "C", d: "D", o: "O" };
  const keys: PointKey[] = ["o", "c", "d", "p"];
  const code = luau(scene, target);
  const goalParts = PRESETS[key]?.parts ?? [];
  const summary = `${selected === "face" ? `Facing ${fmt(scene.yaw, 1)} degrees` : `${NAMES[selected]} at X ${fmt(scene[selected].x)}, Z ${fmt(scene[selected].z)}`}. Player to coin ${fmt(c.coin.distance)} studs, ${c.coin.ok ? "in" : "out of"} pickup range. Dot with the drone ${fmt(c.wrench.dot)}, wrench ${c.wrench.ok ? "would hit" : "would miss"}.`;

  const mark = (ok: boolean) => <span className={`lab-mark ${ok ? "is-ok" : "is-bad"}`}>{ok ? "Pass" : "Fail"}</span>;

  return (
    <div className="lab" aria-label="Vector playground">
      <div className="lab-row">
        <Seg label="Preset" value={key} options={Object.entries(PRESETS).map(([id, v]) => ({ id, label: v.label }))} onChange={choosePreset} />
      </div>
      <p className="note lab-hint">
        Drag P, C, D and O, or focus one and use the arrow keys (0.5 studs, Shift for 0.1, Page Up and Page Down for height). Drag the cyan handle to turn P.
      </p>
      <div className="lab-layout">
        <div className="lab-col">
          <div className="lab-stage">
            <svg ref={topRef} viewBox="-52 -52 104 104" role="group" aria-label="Top-down plan of the yard. X to the right, Z down, one grid square is 2 studs.">
              <defs>
                <pattern id={`${uid}-g2`} width="2" height="2" patternUnits="userSpaceOnUse">
                  <path d="M2 0H0V2" fill="none" className="svg-grid" opacity="0.5" />
                </pattern>
                <pattern id={`${uid}-g10`} width="10" height="10" patternUnits="userSpaceOnUse">
                  <path d="M10 0H0V10" fill="none" className="svg-grid svg-grid-strong" opacity="0.6" />
                </pattern>
              </defs>
              <rect x={-48} y={-48} width={96} height={96} fill="var(--panel)" />
              <rect x={-48} y={-48} width={96} height={96} fill={`url(#${uid}-g2)`} />
              <rect x={-48} y={-48} width={96} height={96} fill={`url(#${uid}-g10)`} />
              <rect x={-48} y={-48} width={96} height={96} fill="none" stroke="var(--line-strong)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <text className="svg-text" x={46} y={-1.5} fontSize={fs} textAnchor="end">
                +X
              </text>
              <text className="svg-text" x={1.5} y={46} fontSize={fs}>
                +Z
              </text>
              <text className="svg-text" x={-47} y={-44.5} fontSize={fs}>
                96-stud base
              </text>
              {/* ranges */}
              <circle cx={scene.c.x} cy={scene.c.z} r={COIN_RANGE} className="svg-line svg-dash" style={{ stroke: c.coin.ok ? "var(--ok)" : "var(--pad)" }} />
              <circle cx={p.x} cy={p.z} r={ORIGIN_MAX} className="svg-line svg-dash" style={{ stroke: c.origin.ok ? "var(--beacon)" : "var(--bad)", opacity: 0.55 }} />
              <circle cx={p.x} cy={p.z} r={DRONE_STOP} className="svg-line" style={{ stroke: "var(--muted)", opacity: 0.5 }} />
              <circle cx={scene.d.x} cy={scene.d.z} r={DRONE_TOUCH} className="svg-line" style={{ stroke: c.touch.ok ? "var(--bad)" : "var(--copper)" }} />
              {/* wrench wedge and facing ray */}
              <path d={`M${p.x},${p.z} L${left.x},${left.y} A${WRENCH_RANGE},${WRENCH_RANGE} 0 0 1 ${right.x},${right.y} Z`} fill="var(--beacon)" opacity={0.13} />
              <line x1={p.x} y1={p.z} x2={tip.x} y2={tip.y} className="svg-line" style={{ stroke: "var(--beacon)" }} />
              <polygon points={arrow(p.x, p.z, tip.x, tip.y, 2.2)} fill="var(--beacon)" />
              <circle cx={p.x} cy={p.z} r={6} className="svg-line svg-dash" style={{ stroke: "var(--beacon)", opacity: 0.6, strokeWidth: 1 }} />
              {/* offsets */}
              <line x1={p.x} y1={p.z} x2={scene.c.x} y2={scene.c.z} className="svg-line" style={{ stroke: "var(--ink)", strokeWidth: 1.5 }} />
              <polygon points={arrow(p.x, p.z, scene.c.x, scene.c.z, 2)} fill="var(--ink)" />
              <line x1={p.x} y1={p.z} x2={scene.d.x} y2={scene.d.z} className="svg-line svg-dash" style={{ stroke: c.wrench.ok ? "var(--ok)" : "var(--copper)", strokeWidth: 1.5 }} />
              <text className="svg-text" x={cMid.x} y={cMid.y - 1.5} fontSize={fs} textAnchor="middle">
                {coinLabel}
              </text>
              {c.wrench.ok && <circle cx={scene.d.x} cy={scene.d.z} r={hr * 1.5} className="svg-line" style={{ stroke: "var(--ok)", strokeWidth: 3 }} />}
              {keys.map((id) => (
                <Handle key={id} id={id} x={scene[id].x} y={scene[id].z} label={letter[id]} cls={pointCls[id]} shape={shapes[id]} selected={sel(id)} r={id === "o" ? hr * 0.7 : hr} fs={fs} aria={aria(id)} onSelect={setSelected} onMove={moveTop} onKey={onKey} />
              ))}
              <Handle id="face" x={face.x} y={face.y} label="" cls="is-player" shape="circle" selected={sel("face")} r={hr * 0.7} fs={fs} aria={`Facing handle, yaw ${fmt(scene.yaw, 1)} degrees. Left and right arrows turn 5 degrees, Shift for 1.`} onSelect={setSelected} onMove={moveTop} onKey={onKey} />
            </svg>
            <svg ref={sideRef} className="vec-side" viewBox="-52 -15 104 19" role="group" aria-label="Side strip: X to the right, height up. The drone hovers 4 studs up.">
              <rect x={-52} y={-15} width={104} height={19} fill="var(--panel)" opacity={0.6} />
              <line x1={-52} y1={0} x2={52} y2={0} className="svg-line" style={{ stroke: "var(--line-strong)" }} />
              <line x1={-52} y1={-HOVER_Y} x2={52} y2={-HOVER_Y} className="svg-line svg-dash" style={{ stroke: "var(--line-strong)", strokeWidth: 1 }} />
              <text className="svg-text" x={-51} y={-HOVER_Y - 0.8} fontSize={fs}>
                hover Y = 4
              </text>
              <text className="svg-text" x={51} y={-12.5} fontSize={fs} textAnchor="end">
                Side view: X and height
              </text>
              {keys
                .filter((id) => id !== "o")
                .map((id) => (
                  <Handle key={id} id={id} x={scene[id].x} y={-scene[id].y} label={letter[id]} cls={pointCls[id]} shape={shapes[id]} selected={sel(id)} r={hr * 0.9} fs={fs} aria={sideAria(id)} onSelect={setSelected} onMove={moveSide} onKey={onKey} />
                ))}
            </svg>
          </div>
          <div className="lab-row">
            <button type="button" className="button small" onClick={step}>
              Step drone
            </button>
            <button type="button" className="button small quiet" onClick={run}>
              Run 1 s
            </button>
            <button type="button" className="button small quiet" onClick={() => choosePreset(key)}>
              Reset preset
            </button>
            <span className="label">DRONE_SPEED 12 x dt 1/60 = 0.2 studs a step</span>
          </div>
          <p className="note lab-hint">
            Cyan P is the player, gold C the coin, copper D the drone and the small ring O where a swing says it starts. The dashed gold circle is the 12-stud pickup range, the dashed cyan circle the 8-stud origin limit, the cyan wedge the wrench: 14 studs, within 60 degrees of the look arrow. The solid circle around D is the 3.4-stud hit range.
          </p>
        </div>
        <div className="lab-col">
          <div className="lab-box">
            <h4>Goal</h4>
            {key !== start.key ? <p className="note lab-hint">{PRESETS[key]?.goal}</p> : null}
            <Goals parts={goalParts} done={[progress.first, progress.second]} />
          </div>
          <div className="lab-box">
            <h4>{selected === "face" ? "Facing" : NAMES[selected]}</h4>
            <div className="vec-fields">
              {selected === "face" ? (
                <NumBox label="Yaw (degrees)" value={scene.yaw} onCommit={(n) => commit({ ...scene, yaw: ((n % 360) + 360) % 360 })} />
              ) : (
                <>
                  <NumBox label="X" value={scene[selected].x} onCommit={(n) => setCoord("x", n)} />
                  <NumBox label="Y" value={scene[selected].y} onCommit={(n) => setCoord("y", n)} />
                  <NumBox label="Z" value={scene[selected].z} onCommit={(n) => setCoord("z", n)} />
                </>
              )}
            </div>
            <p className="note lab-hint">Type exact values: the arrow keys move in halves, and bounds are {-BOUND} to {BOUND} studs.</p>
            <div className="lab-row">
              <button type="button" className="button small quiet" onClick={() => commit({ ...scene, yaw: yawOf(scene.c.x - p.x, scene.c.z - p.z) })}>
                Face the coin
              </button>
              <button type="button" className="button small quiet" onClick={() => commit({ ...scene, yaw: yawOf(scene.d.x - p.x, scene.d.z - p.z) })}>
                Face the drone
              </button>
            </div>
          </div>
          <div className="lab-box">
            <h4>Readout</h4>
            <Seg label="Readout target" value={target} options={[{ id: "coin", label: "Coin C" }, { id: "drone", label: "Drone D" }]} onChange={setTarget} />
            <dl className="lab-dl" style={{ marginTop: "0.5rem" }}>
              <dt>Offset</dt>
              <dd>{vecText(a.offset)}</dd>
              <dt>Magnitude</dt>
              <dd>
                {fmt(a.magnitude)} (flat {fmt(a.flatMagnitude)})
              </dd>
              <dt>Unit</dt>
              <dd>{vecText(a.unit, 3)}</dd>
              <dt>LookVector</dt>
              <dd>{vecText(a.look, 3)}</dd>
              <dt>Dot</dt>
              <dd>{fmt(a.dot)}</dd>
              <dt>Angle</dt>
              <dd>{Number.isNaN(a.angle) ? "NaN" : `${fmt(a.angle, 1)} degrees`}</dd>
            </dl>
          </div>
          <div className="lab-box">
            <h4>The game&apos;s checks</h4>
            <ul className="lab-checks">
              <li>
                {mark(c.coin.ok)}
                <span>
                  Coin pickup: {fmt(c.coin.distance)} studs, limit {COIN_RANGE}
                </span>
              </li>
              <li>
                {mark(c.wrench.ok)}
                <span>
                  Wrench: {fmt(c.wrench.distance)} studs (limit {WRENCH_RANGE}), dot {fmt(c.wrench.dot)} (needs {FRONT_DOT})
                </span>
              </li>
              <li>
                {mark(c.touch.ok)}
                <span>
                  Drone hit: {fmt(c.touch.flat)} studs flat, limit {DRONE_TOUCH}
                </span>
              </li>
              <li>
                {mark(c.origin.ok)}
                <span>
                  Swing origin: {fmt(c.origin.distance)} studs from P, limit {ORIGIN_MAX}
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>
      <CodeBlock title="The same state in Luau" code={code} />
      <p className="visually-hidden" role="status" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}
