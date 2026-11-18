"use client";

import Link from "next/link";
import { useProgress, type Progress } from "@/lib/progress";
import { CoverDrawing } from "./cover-glyph";

export interface PlanModule {
  id: string;
  title: string;
  cover: string;
  /** The module number from its id: -1 for "before you start", then 0, 1, 2... */
  n: number;
  /** Refs of the module's written lessons; a plot fills in when all are finished. */
  lessons: string[];
  /** How the site names the module ("Start here", "Module 3"); the plot's name when it is focused. */
  label?: string;
  /** Curriculum lessons in the module, written or not. */
  total?: number;
}

const plotNumber = (n: number) => (n < 0 ? "−1" : String(n).padStart(2, "0"));
const plotName = (n: number) => (n < 0 ? "Start here" : `Module ${n}`);

export type PlotState = "built" | "started" | "empty";

interface YardPlanProps {
  modules: PlanModule[];
  variant: "hero" | "map";
  className?: string;
  /** Where the plot number sits: inside the plot (the map) or above it, larger (the hero). */
  numbers?: "inside" | "above";
  /** Hero only: with this set, each plot can be focused and reports itself, so it can say its name. */
  onActive?: (index: number | null) => void;
  /** Index of the plot to draw as the one in question. */
  active?: number | null;
}

const W = 940;
const H = 640;
const PLOT_W = 120;
const PLOT_H = 90;
const GAP = 60;
const STAGGER = 24;
const ROW_Y = [56, 256, 456];

/** Plots snake across three rows; alternate plots drop by STAGGER so traces turn at 45 degrees. */
function plotAt(i: number) {
  const row = Math.floor(i / 5);
  const k = i % 5;
  const col = row % 2 === 0 ? k : 4 - k;
  return { x: 40 + col * (PLOT_W + GAP), y: (ROW_Y[row] ?? 0) + (col % 2) * STAGGER, row, col };
}

function trace(a: ReturnType<typeof plotAt>, b: ReturnType<typeof plotAt>): string {
  if (a.row !== b.row) {
    // Row change: straight down from the bottom centre to the top centre.
    const x = a.x + PLOT_W / 2;
    return `M${x} ${a.y + PLOT_H} V${b.y}`;
  }
  const leftToRight = b.x > a.x;
  const x1 = leftToRight ? a.x + PLOT_W : a.x;
  const x2 = leftToRight ? b.x : b.x + PLOT_W;
  const y1 = a.y + PLOT_H / 2;
  const y2 = b.y + PLOT_H / 2;
  const dy = Math.abs(y2 - y1);
  const run = (GAP - dy) / 2;
  const dir = leftToRight ? 1 : -1;
  return `M${x1} ${y1} H${x1 + dir * run} L${x1 + dir * (run + dy)} ${y2} H${x2}`;
}

export function moduleState(p: Progress, m: PlanModule): PlotState {
  if (!m.lessons.length) return "empty";
  const done = m.lessons.filter((ref) => p.completed[ref]).length;
  if (done === m.lessons.length) return "built";
  return m.lessons.some((ref) => p.completed[ref] || (p.steps[ref] ?? 0) > 0) ? "started" : "empty";
}

/** The plot's name for a screen reader, and for the caption under the hero. */
export function plotLabel(m: PlanModule, state: PlotState): string {
  const count = m.total === undefined ? "" : `, ${m.total} lessons`;
  return `${m.label ?? plotName(m.n)}: ${m.title}${count}${state === "built" ? ", built" : state === "started" ? ", started" : ""}`;
}

/**
 * The yard from above. Each plot is a module; traces follow the order they
 * build on each other. Plots fill in as the learner finishes their lessons.
 */
export function YardPlan({ modules, variant, className, numbers = "inside", onActive, active = null }: YardPlanProps) {
  const progress = useProgress();
  const plots = modules.map((m, i) => ({ m, p: plotAt(i), state: moduleState(progress, m) }));
  const corner = 200;
  // The yard boundary is the Yard mark's frame: its top-right corner is open
  // and the copper beam leaves through it from the beacon plot.
  const frame = `M${W - 36 - corner} 16 H48 A32 32 0 0 0 16 48 V${H - 48} A32 32 0 0 0 48 ${H - 16} H${W - 68} A32 32 0 0 0 ${W - 36} ${H - 48} V${corner}`;
  const beacon = plots.find((x) => x.m.cover === "beacon")?.p ?? plotAt(5);
  const bx = beacon.x + PLOT_W / 2;
  const by = beacon.y;
  const reach = 150;
  const interactive = variant === "hero" && onActive !== undefined;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={`yard-plan yard-plan-${variant}${numbers === "above" ? " has-numbers-above" : ""} ${className ?? ""}`}
      role={variant === "hero" && !interactive ? "img" : "group"}
      aria-label={variant === "hero" ? `The Beacon Yard from above: ${modules.length} plots, one per module, that fill in as you finish lessons` : "Course plan: one square per module"}
    >
      <path d={frame} fill="none" stroke="var(--ink)" strokeWidth="6" strokeLinecap="butt" />
      {plots.slice(1).map(({ p }, i) => (
        <path key={i} d={trace(plots[i]!.p, p)} fill="none" stroke="var(--line-strong)" strokeWidth="1.5" />
      ))}
      <line x1={bx} y1={by} x2={bx + reach} y2={by - reach} stroke="var(--copper)" strokeWidth="6" strokeLinecap="round" className="yard-beam" />
      {plots.map(({ m, p, state }, i) => {
        const above = numbers === "above";
        const plot = (
          <g
            className={`plot is-${state}${active === i ? " is-hi" : ""}`}
            transform={`translate(${p.x} ${p.y})`}
            {...(interactive
              ? {
                  tabIndex: 0,
                  role: "img",
                  "aria-label": plotLabel(m, state),
                  "data-plot": i,
                  onMouseEnter: () => onActive(i),
                  onMouseLeave: () => onActive(null),
                  onFocus: () => onActive(i),
                  onBlur: () => onActive(null),
                  onClick: () => onActive(i),
                }
              : {})}
          >
            <rect width={PLOT_W} height={PLOT_H} rx="12" className="plot-ground" />
            <g transform="translate(12 9) scale(0.8)" className="plot-drawing">
              <CoverDrawing name={m.cover} />
            </g>
            <text x={above ? 2 : 10} y={above ? -9 : 18} className="plot-n">
              {plotNumber(m.n)}
            </text>
          </g>
        );
        if (variant === "hero") return <g key={m.id}>{plot}</g>;
        return (
          <Link key={m.id} href={`/learn/${m.id}/`} aria-label={plotLabel(m, state)}>
            <title>{`${plotNumber(m.n)} ${m.title}`}</title>
            {plot}
          </Link>
        );
      })}
    </svg>
  );
}

/**
 * One plot on its own: the lesson's module, drawn with the same art as the
 * yard. When `celebrate` is set the plot is outlined and the copper beam leaves
 * it, drawn as end states; the classes `fx-glow`, `fx-ring` and `fx-beam` are
 * what the finish panel animates.
 */
export function PlotFigure({ cover, state, celebrate }: { cover: string; state: "built" | "started"; celebrate: boolean }) {
  return (
    <svg viewBox="0 0 160 124" className="yard-plan yard-plan-plot" aria-hidden="true" focusable="false">
      <g className={`plot is-${state}`} transform="translate(20 20)">
        <rect width={PLOT_W} height={PLOT_H} rx="12" className="plot-ground" />
        <g className="plot-drawing">
          <CoverDrawing name={cover} />
        </g>
      </g>
      {celebrate ? (
        <>
          <rect className="fx-glow" x="20" y="20" width={PLOT_W} height={PLOT_H} rx="12" fill="var(--pad)" fillOpacity="0.14" />
          <rect className="fx-ring" pathLength={100} x="20" y="20" width={PLOT_W} height={PLOT_H} rx="12" fill="none" stroke="var(--pad)" strokeWidth="4" />
          <line className="fx-beam" pathLength={100} x1="112" y1="40" x2="148" y2="6" stroke="var(--copper)" strokeWidth="5" strokeLinecap="round" />
        </>
      ) : null}
    </svg>
  );
}
