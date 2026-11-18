"use client";

import { useEffect, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { SimComponentProps } from "./names";
import { Check, CodeBlock, Field, Goals, Seg } from "./lab-parts";
import { blockMap, Block, Cell, COST_NEVER, pathCost, STUDS_PER_SQUARE, xOf, yOf } from "./pathfinding/search";
import { initial, luau, PRESETS, pathStatus, reduce, type Tool } from "./pathfinding/session";

/**
 * A grid world with a crawler, a goal, crates and costly ground, searched with A*.
 * Presets: "yard" (default), "gap", "river", "sealed".
 */
const TOOLS: { id: Tool; label: string }[] = [
  { id: "crate", label: "Crate" },
  { id: "sand", label: "Sand" },
  { id: "water", label: "Water" },
  { id: "erase", label: "Erase" },
  { id: "agent", label: "Move crawler" },
  { id: "goal", label: "Move goal" },
];

const costText = (v: number) => (v >= COST_NEVER ? "math.huge" : String(v));
const TICK = 0.25;

export default function PathfindingGrid({ preset, onGoal }: SimComponentProps) {
  const [s, dispatch] = useReducer(reduce, preset, initial);
  const [tool, setTool] = useState<Tool>("crate");
  const [cursor, setCursor] = useState(0);
  const [focused, setFocused] = useState(false);
  const [walking, setWalking] = useState(false);
  const [searching, setSearching] = useState(false);
  const [width, setWidth] = useState(560);
  const svgRef = useRef<SVGSVGElement>(null);
  const last = useRef(-1);
  const ticks = useRef(0);
  const sent = useRef(false);

  const { grid } = s;
  const blocked = blockMap(grid, s.radius, s.costs);
  const search = s.search;
  const walker = s.walker;
  const status = pathStatus(s);
  const cellPx = width / grid.w;
  const reduceMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const el = svgRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(240, el.clientWidth - 16)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (s.done && !sent.current) {
      sent.current = true;
      onGoal();
    }
  }, [s.done, onGoal]);

  // The crawler walks one square per tick while Walk is on.
  const atEnd = !walker || (walker.at >= walker.cells.length - 1);
  const running = walking && !atEnd;
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => dispatch({ t: "tick", dt: TICK }), TICK * 1000);
    return () => window.clearInterval(t);
  }, [running]);

  // Animated search: one expansion at a time until it finishes.
  useEffect(() => {
    if (!searching) return;
    if (ticks.current > 0 && search && search.status !== "running") {
      setSearching(false);
      return;
    }
    const t = window.setInterval(() => {
      ticks.current += 1;
      dispatch({ t: "step-search" });
    }, 70);
    return () => window.clearInterval(t);
  }, [searching, search]);

  /** Explicit user commands stop the crawler first; a re-path while walking keeps it going. */
  const act = (a: Parameters<typeof reduce>[1]) => {
    if (a.t === "compute" || a.t === "place" || a.t === "step-search" || a.t === "home" || a.t === "reset") setWalking(false);
    dispatch(a);
  };

  const toCell = (e: PointerEvent<SVGSVGElement>): number | null => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const w = pt.matrixTransform(m.inverse());
    const x = Math.floor(w.x);
    const y = Math.floor(w.y);
    return x < 0 || y < 0 || x >= grid.w || y >= grid.h ? null : y * grid.w + x;
  };

  const apply = (cell: number, which: Tool = tool) => {
    setCursor(cell);
    if (which === "agent" || which === "goal") act({ t: "place", which, cell });
    else dispatch({ t: "paint", cell, tool: which });
  };

  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    const cell = toCell(e);
    if (cell === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.focus();
    last.current = cell;
    apply(cell);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const cell = toCell(e);
    if (cell === null || cell === last.current) return;
    last.current = cell;
    apply(cell);
  };

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    const dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (dx || dy) {
      e.preventDefault();
      const from = tool === "agent" ? s.agent : tool === "goal" ? s.goal : cursor;
      const x = Math.min(grid.w - 1, Math.max(0, xOf(grid, from) + dx));
      const y = Math.min(grid.h - 1, Math.max(0, yOf(grid, from) + dy));
      const cell = y * grid.w + x;
      if (tool === "agent" || tool === "goal") apply(cell);
      else setCursor(cell);
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      apply(cursor);
    } else if (e.key === "Enter") {
      e.preventDefault();
      act({ t: "compute" });
    } else if (e.key === "a" || e.key === "A") {
      apply(cursor, "agent");
    } else if (e.key === "g" || e.key === "G") {
      apply(cursor, "goal");
    }
  };

  const chooseTool = (t: Tool) => {
    setTool(t);
    if (t === "agent") setCursor(s.agent);
    if (t === "goal") setCursor(s.goal);
  };

  const playSearch = () => {
    if (reduceMotion) {
      act({ t: "compute" });
      return;
    }
    ticks.current = 0;
    setSearching(true);
  };

  const closed = new Set(search?.closed ?? []);
  const open = new Set(search?.open ?? []);
  const pathCells = status === "Success" && walker ? walker.cells : [];
  const wp = walker ? walker.waypoints.map((i) => walker.cells[i] as number) : [];
  const center = (i: number) => `${xOf(grid, i) + 0.5},${yOf(grid, i) + 0.5}`;
  const showCosts = cellPx >= 17;
  const fs = 0.45;
  const nextWp = walker ? walker.waypoints.findIndex((c) => c > walker.at) : -1;

  const fill = (i: number): string => {
    const k = grid.cells[i];
    if (k === Cell.Crate) return "var(--ink)";
    if (k === Cell.Sand) return "color-mix(in srgb, var(--pad) 38%, var(--panel))";
    if (k === Cell.Water) return "color-mix(in srgb, var(--beacon) 38%, var(--panel))";
    return "var(--panel)";
  };

  const cells = grid.cells.map((_, i) => i);
  const cursorX = xOf(grid, cursor);
  const cursorY = yOf(grid, cursor);
  const summary = `${status ? `Status ${status}.` : "No path computed."} ${s.log[0] ?? ""}`;
  const radiusStuds = s.radius * 2;

  return (
    <div className="lab" aria-label="Pathfinding grid">
      <div className="lab-row">
        <Seg label="Preset" value={s.preset} options={Object.entries(PRESETS).map(([id, v]) => ({ id, label: v.label }))} onChange={(id) => { setSearching(false); act({ t: "reset", preset: id }); }} />
      </div>
      <p className="note lab-hint">
        Pick a tool, then click or drag on the grid. With the grid focused: arrow keys move the cursor (or the crawler or goal when that tool is picked), <kbd>Space</kbd> applies the tool, <kbd>A</kbd> and <kbd>G</kbd> place the crawler and goal, <kbd>Enter</kbd> computes the path.
      </p>
      <div className="lab-layout">
        <div className="lab-col">
          <div className="lab-stage">
            <svg
              ref={svgRef}
              className="pf-grid"
              viewBox={`0 0 ${grid.w} ${grid.h}`}
              tabIndex={0}
              role="application"
              aria-label={`Grid world, ${grid.w} by ${grid.h} squares. Crawler at ${xOf(grid, s.agent)}, ${yOf(grid, s.agent)}. Goal at ${xOf(grid, s.goal)}, ${yOf(grid, s.goal)}. Cursor at ${cursorX}, ${cursorY}.`}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onKeyDown={onKey}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
            >
              <defs>
                <pattern id="pf-hatch" width="0.3" height="0.3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="0.3" height="0.3" fill="none" />
                  <line x1="0" y1="0" x2="0" y2="0.3" stroke="var(--bad)" strokeWidth="0.09" />
                </pattern>
              </defs>
              {cells.map((i) => (
                <rect key={i} className="pf-cell" x={xOf(grid, i)} y={yOf(grid, i)} width={1} height={1} fill={fill(i)} />
              ))}
              {cells.map((i) =>
                blocked[i] === Block.Clearance || (blocked[i] === Block.Material && grid.cells[i] !== Cell.Crate) ? (
                  <rect key={`h${i}`} x={xOf(grid, i)} y={yOf(grid, i)} width={1} height={1} fill="url(#pf-hatch)" opacity={0.75} style={{ pointerEvents: "none" }} />
                ) : null,
              )}
              {cells.map((i) =>
                closed.has(i) ? <rect key={`c${i}`} x={xOf(grid, i)} y={yOf(grid, i)} width={1} height={1} fill="var(--copper)" opacity={0.38} style={{ pointerEvents: "none" }} /> : null,
              )}
              {cells.map((i) =>
                open.has(i) ? <rect key={`o${i}`} x={xOf(grid, i) + 0.08} y={yOf(grid, i) + 0.08} width={0.84} height={0.84} fill="none" stroke="var(--beacon)" strokeWidth={2} vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} /> : null,
              )}
              {showCosts && search
                ? cells.map((i) =>
                    closed.has(i) || open.has(i) ? (
                      <text key={`t${i}`} x={xOf(grid, i) + 0.5} y={yOf(grid, i) + 0.68} fontSize={fs} textAnchor="middle" className="svg-text" style={{ pointerEvents: "none", strokeWidth: 0.08 }}>
                        {Math.round(search.g[i] as number)}
                      </text>
                    ) : null,
                  )
                : null}
              {pathCells.length > 1 ? <polyline points={pathCells.map(center).join(" ")} className="svg-line" style={{ stroke: "var(--ok)", strokeWidth: 3, pointerEvents: "none" }} /> : null}
              {wp.map((c, n) => (
                <circle key={`w${n}`} cx={xOf(grid, c) + 0.5} cy={yOf(grid, c) + 0.5} r={0.17} fill="var(--pad)" stroke="var(--ink)" strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} />
              ))}
              <circle cx={xOf(grid, s.agent) + 0.5} cy={yOf(grid, s.agent) + 0.5} r={s.radius * 0.5} className="svg-line svg-dash" style={{ stroke: "var(--copper)", strokeWidth: 1.5, pointerEvents: "none" }} />
              <circle cx={xOf(grid, s.agent) + 0.5} cy={yOf(grid, s.agent) + 0.5} r={0.3} fill="var(--copper)" stroke="var(--ink)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} />
              <rect x={xOf(grid, s.goal) + 0.2} y={yOf(grid, s.goal) + 0.2} width={0.6} height={0.6} fill="var(--pad)" stroke="var(--ink)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" transform={`rotate(45 ${xOf(grid, s.goal) + 0.5} ${yOf(grid, s.goal) + 0.5})`} style={{ pointerEvents: "none" }} />
              {focused ? <rect x={cursorX + 0.04} y={cursorY + 0.04} width={0.92} height={0.92} fill="none" stroke="var(--ink)" strokeWidth={3} vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} /> : null}
            </svg>
            <ul className="pf-legend" aria-label="Legend">
              <li><span className="pf-sw" style={{ "--sw": "var(--copper)" } as CSSProperties} />Crawler (dashed ring = agent radius)</li>
              <li><span className="pf-sw" style={{ "--sw": "var(--pad)" } as CSSProperties} />Goal, waypoints</li>
              <li><span className="pf-sw" style={{ "--sw": "var(--ink)" } as CSSProperties} />Crate</li>
              <li><span className="pf-sw" style={{ "--sw": "color-mix(in srgb, var(--pad) 38%, var(--panel))" } as CSSProperties} />Sand</li>
              <li><span className="pf-sw" style={{ "--sw": "color-mix(in srgb, var(--beacon) 38%, var(--panel))" } as CSSProperties} />Water</li>
              <li><span className="pf-sw" style={{ "--sw": "color-mix(in srgb, var(--copper) 38%, var(--panel))" } as CSSProperties} />Closed set (number = cost paid)</li>
              <li><span className="pf-sw" style={{ "--sw": "var(--panel)", borderColor: "var(--beacon)", borderWidth: 2 } as CSSProperties} />Open set</li>
              <li><span className="pf-sw" style={{ "--sw": "repeating-linear-gradient(45deg, var(--bad) 0 2px, var(--panel) 2px 5px)" } as CSSProperties} />Too tight for this radius</li>
            </ul>
          </div>
          <Seg label="Tool" value={tool} options={TOOLS} onChange={chooseTool} />
          <div className="lab-row">
            <button type="button" className="button small" onClick={() => act({ t: "compute" })}>
              Compute path
            </button>
            <button type="button" className="button small quiet" onClick={() => act({ t: "step-search" })}>
              Step search
            </button>
            <button type="button" className="button small quiet" onClick={playSearch}>
              Play search
            </button>
          </div>
          <div className="lab-row">
            <button
              type="button"
              className="button small"
              disabled={!walker}
              aria-pressed={running}
              onClick={() => setWalking((w) => !w)}
            >
              {running ? "Pause crawler" : "Walk"}
            </button>
            <button type="button" className="button small quiet" disabled={!walker} onClick={() => dispatch({ t: "tick", dt: TICK })}>
              Step crawler
            </button>
            <button type="button" className="button small quiet" onClick={() => act({ t: "home" })}>
              Crawler to start
            </button>
            <button type="button" className="button small quiet" onClick={() => { setSearching(false); act({ t: "reset", preset: s.preset }); }}>
              Reset preset
            </button>
          </div>
        </div>
        <div className="lab-col">
          <div className="lab-box">
            <h4>Goal</h4>
            {s.preset !== (preset && Object.hasOwn(PRESETS, preset) ? preset : "yard") ? <p className="note lab-hint">{PRESETS[s.preset]?.goal}</p> : null}
            <Goals parts={PRESETS[s.preset]?.parts ?? []} done={s.progress} />
          </div>
          <div className="lab-box">
            <h4>Path</h4>
            <dl className="lab-dl">
              <dt>Status</dt>
              <dd style={{ color: status === "Success" ? "var(--ok)" : status === "NoPath" ? "var(--bad)" : undefined }}>{status ? `Enum.PathStatus.${status}` : search ? "searching" : "not computed"}</dd>
              <dt>Searched</dt>
              <dd>{search ? `${search.expansions} squares (${search.closed.length} closed, ${search.open.length} open)` : "none"}</dd>
              <dt>Path</dt>
              <dd>{status === "Success" ? `${pathCells.length} squares, cost ${Math.round(pathCost(search!) * 10) / 10}` : "none"}</dd>
              <dt>Waypoints</dt>
              <dd>{walker ? `${walker.waypoints.length}, walking to ${nextWp >= 0 ? nextWp + 1 : "none (arrived)"}` : "none"}</dd>
              <dt>Re-paths</dt>
              <dd>{s.repaths}</dd>
            </dl>
            <p className="note lab-hint" style={{ marginTop: "0.5rem" }}>
              Stuck timer: {walker ? walker.stuckFor.toFixed(2) : "0.00"} of {s.stuckLimit.toFixed(1)} s
            </p>
            <progress className="pf-stuck" max={s.stuckLimit} value={walker?.stuckFor ?? 0} aria-label="Stuck timer" />
          </div>
          <div className="lab-box">
            <h4>Agent and costs</h4>
            <Field id="pf-radius" label="Agent radius" min={1} max={4} step={1} value={s.radius} onChange={(v) => dispatch({ t: "set", radius: v })} display={`${s.radius} sq (${radiusStuds} studs)`} />
            <Field id="pf-spacing" label="Waypoint spacing" min={1} max={8} step={1} value={s.spacing} onChange={(v) => dispatch({ t: "set", spacing: v })} display={`${s.spacing * STUDS_PER_SQUARE} studs`} />
            <Field id="pf-sand" label="Sand cost" min={1} max={COST_NEVER} step={1} value={s.costs.sand} onChange={(v) => dispatch({ t: "set", sand: v })} display={costText(s.costs.sand)} />
            <Field id="pf-water" label="Water cost" min={1} max={COST_NEVER} step={1} value={s.costs.water} onChange={(v) => dispatch({ t: "set", water: v })} display={costText(s.costs.water)} />
            <Field id="pf-stuck" label="Stuck after" min={1} max={5} step={0.5} value={s.stuckLimit} onChange={(v) => dispatch({ t: "set", stuckLimit: v })} display={`${s.stuckLimit.toFixed(1)} s`} />
            <Check label="Re-path when Blocked fires" checked={s.handleBlocked} onChange={(v) => dispatch({ t: "set", handleBlocked: v })} />
            <p className="note lab-hint">Dropping a crate on the path once the crawler is walking fires Blocked. Turn the handler off and only the stuck timer notices.</p>
          </div>
          <div className="lab-box">
            <h4>What happened</h4>
            <ol className="lab-log" aria-label="Events, newest first">
              {s.log.slice(0, 5).map((line, i) => (
                <li key={`${s.log.length}-${i}`}>{line}</li>
              ))}
            </ol>
          </div>
        </div>
      </div>
      <CodeBlock title="The same calls in Luau" code={luau(s)} />
      <p className="visually-hidden" role="status" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}
