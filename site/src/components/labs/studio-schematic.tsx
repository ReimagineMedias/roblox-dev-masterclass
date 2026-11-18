"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { PANEL_IDS, type PanelId } from "@/lib/studio-panels";
import "./studio-lab.css";

/** A panel with its lesson links already resolved on the server. */
export interface PanelView {
  id: PanelId;
  name: string;
  tagline: string;
  what: string;
  pros: string[];
  lessons: { href: string; title: string; moduleLabel: string; why: string; written: boolean }[];
}

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where each panel sits in the 960 x 600 drawing. The script editor is drawn
 * stacked under the viewport; in Studio both are tabs in the same strip.
 */
const FRAMES: Record<PanelId, Frame> = {
  toolbox: { x: 8, y: 76, w: 176, h: 516 },
  viewport: { x: 192, y: 76, w: 480, h: 224 },
  "script-editor": { x: 192, y: 308, w: 480, h: 160 },
  output: { x: 192, y: 476, w: 480, h: 116 },
  explorer: { x: 680, y: 76, w: 272, h: 244 },
  properties: { x: 680, y: 328, w: 272, h: 264 },
};

const BAR = 44;
const CODE_INDENT = [0, 24, 24, 0, 48];
const CODE_WIDTH = [150, 190, 130, 60, 170];

/** The small drawing inside each panel: shapes only, so it reads as a sketch, not a screenshot. */
function Glyph({ id, f }: { id: PanelId; f: Frame }): ReactNode {
  const x = f.x + 16;
  const y = f.y + BAR + 14;
  const w = f.w - 32;
  switch (id) {
    case "explorer":
      return (
        <g className="studio-ink">
          {[0, 1, 2, 3, 4].map((i) => {
            const indent = i === 0 || i === 4 ? 0 : i === 1 ? 18 : 36;
            return (
              <g key={i}>
                <path d={`M${x + indent} ${y + i * 30 + 6} l7 5 l-7 5`} fill="none" />
                <rect x={x + indent + 18} y={y + i * 30 + 4} width={[96, 120, 84, 104, 76][i]} height={14} rx={4} />
              </g>
            );
          })}
        </g>
      );
    case "properties":
      return (
        <g className="studio-ink">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <g key={i}>
              <rect x={x} y={y + i * 32} width={[70, 90, 78, 64, 56, 84][i]} height={12} rx={4} />
              <rect x={x + w - 96} y={y + i * 32 - 3} width={96} height={18} rx={5} className="studio-field" />
            </g>
          ))}
        </g>
      );
    case "viewport": {
      const cx = f.x + f.w / 2;
      const cy = f.y + BAR + (f.h - BAR) / 2 + 6;
      return (
        <g className="studio-ink">
          <path d={`M${cx - 190} ${cy + 46} L${cx - 70} ${cy - 22} L${cx + 190} ${cy - 22} L${cx + 70} ${cy + 46} Z`} className="studio-field" />
          <path d={`M${cx - 26} ${cy + 6} l0 -42 l44 -14 l44 14 l0 42 l-44 14 z M${cx - 26} ${cy - 36} l44 14 l44 -14 M${cx + 18} ${cy - 22} l0 42`} fill="none" />
          <path d={`M${f.x + 30} ${f.y + f.h - 28} l34 0 M${f.x + 30} ${f.y + f.h - 28} l0 -34 M${f.x + 30} ${f.y + f.h - 28} l-16 16`} fill="none" />
        </g>
      );
    }
    case "output":
      return (
        <g className="studio-ink">
          {[0, 1, 2].map((i) => (
            <g key={i}>
              <rect x={x} y={y + i * 20} width={52} height={12} rx={4} className={i === 1 ? "studio-chip-client" : "studio-chip-server"} />
              <rect x={x + 64} y={y + i * 20} width={[210, 150, 250][i]} height={12} rx={4} />
            </g>
          ))}
        </g>
      );
    case "toolbox":
      return (
        <g className="studio-ink">
          <rect x={x} y={y} width={w} height={22} rx={6} className="studio-field" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <rect key={i} x={x + (i % 2) * (w / 2 + 4)} y={y + 38 + Math.floor(i / 2) * 76} width={w / 2 - 4} height={62} rx={8} className="studio-field" />
          ))}
        </g>
      );
    case "script-editor":
      return (
        <g className="studio-ink">
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <rect x={x} y={y + i * 20} width={14} height={10} rx={3} className="studio-field" />
              <rect x={x + 28 + (CODE_INDENT[i] ?? 0)} y={y + i * 20} width={CODE_WIDTH[i] ?? 100} height={10} rx={4} />
            </g>
          ))}
        </g>
      );
  }
}

function subscribeHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** The panel named in the address, for example /labs/studio/#output, or "" when there is none. */
function hashPanel(): string {
  const id = window.location.hash.slice(1);
  return (PANEL_IDS as readonly string[]).includes(id) ? id : "";
}

/** Studio's window as an SVG: click (or Tab to and press Enter on) a panel to see what it is for. */
export function StudioSchematic({ panels }: { panels: PanelView[] }) {
  const [picked, setPicked] = useState<PanelId | null>(null);
  const linked = useSyncExternalStore(subscribeHash, hashPanel, () => "");
  const selected: PanelId = picked ?? ((linked || "explorer") as PanelId);
  const refs = useRef<Partial<Record<PanelId, SVGGElement | null>>>({});
  const detailRef = useRef<HTMLDivElement>(null);
  const byId = new Map(panels.map((p) => [p.id, p]));
  const panel = byId.get(selected) ?? panels[0]!;

  const choose = (id: PanelId) => {
    setPicked(id);
    try {
      window.history.replaceState(null, "", `#${id}`);
    } catch {
      // A blocked history API only costs the shareable link.
    }
  };

  const onKeyDown = (e: KeyboardEvent<SVGGElement>, id: PanelId) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(id);
      return;
    }
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = PANEL_IDS.indexOf(id);
    const nextId = PANEL_IDS[(i + step + PANEL_IDS.length) % PANEL_IDS.length]!;
    refs.current[nextId]?.focus();
  };

  return (
    <div className="studio-lab">
      <figure className="studio-figure">
        <svg viewBox="0 0 960 600" role="group" aria-label="A sketch of the Roblox Studio window with six panels. Choose one to read about it." className="studio-svg">
          <rect x={1} y={1} width={958} height={598} rx={16} className="studio-window" />
          <g aria-hidden="true">
            <rect x={8} y={8} width={944} height={58} rx={10} className="studio-ribbon" />
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <rect key={i} x={24 + i * 78} y={22} width={58} height={12} rx={5} className="studio-ghost" />
            ))}
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <rect key={i} x={24 + i * 52} y={44} width={34} height={14} rx={5} className="studio-ghost" />
            ))}
            <path d="M902 24 l22 14 l-22 14 z" className="studio-play" />
          </g>
          {PANEL_IDS.map((id) => {
            const f = FRAMES[id];
            const p = byId.get(id);
            if (!p) return null;
            const on = id === selected;
            return (
              <g
                key={id}
                ref={(el) => {
                  refs.current[id] = el;
                }}
                className={`studio-panel${on ? " is-selected" : ""}`}
                role="button"
                tabIndex={0}
                aria-pressed={on}
                aria-label={`${p.name}: ${p.tagline}`}
                onClick={() => choose(id)}
                onKeyDown={(e) => onKeyDown(e, id)}
              >
                <rect x={f.x} y={f.y} width={f.w} height={f.h} rx={10} className="studio-frame" />
                <path d={`M${f.x} ${f.y + BAR} v-${BAR - 10} a10 10 0 0 1 10 -10 h${f.w - 20} a10 10 0 0 1 10 10 v${BAR - 10} z`} className="studio-bar" />
                <text x={f.x + 16} y={f.y + 29} className="studio-label">
                  {p.name}
                </text>
                <Glyph id={id} f={f} />
              </g>
            );
          })}
        </svg>
        <figcaption className="note">
          A sketch of the window, not a screenshot: your layout will differ, because every panel can be moved. Choose a panel, or use the arrow keys to move between them.
        </figcaption>
      </figure>

      <div className="studio-detail" ref={detailRef}>
        <p className="visually-hidden" role="status" aria-live="polite">
          {panel.name} selected. Details follow.
        </p>
        <p className="label">Panel {PANEL_IDS.indexOf(panel.id) + 1} of {PANEL_IDS.length}</p>
        <h2>{panel.name}</h2>
        <p className="studio-tagline">{panel.tagline}</p>

        <h3>What it is</h3>
        <p>{panel.what}</p>

        <h3>What the pros use it for</h3>
        <ul>
          {panel.pros.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>

        <h3>Where the course teaches it</h3>
        <ul className="studio-lessons">
          {panel.lessons.map((l) => (
            <li key={l.href}>
              {l.written ? <Link href={l.href}>{l.title}</Link> : <span>{l.title}</span>}
              <span className="note">
                {" "}
                {l.moduleLabel}. {l.why}.
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
