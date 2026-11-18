"use client";

import { useEffect, useRef } from "react";
import { layoutGraph } from "./git/graph";
import { short, type GitSandbox } from "./git/sandbox";

const NODE_W = 108;
const NODE_H = 44;
const TAG_H = 20;
const PAD_X = 16;
const PAD_Y = 12;
const LANE_H = NODE_H + TAG_H + 22;
/** Room between nodes: a 45 degree connector between lanes needs LANE_H of run plus a little. */
const COL_W = NODE_W + LANE_H + 14;

interface Tag {
  text: string;
  kind: "head" | "branch";
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function edge(x1: number, y1: number, x2: number, y2: number): string {
  if (y1 === y2) return `M${x1} ${y1}H${x2}`;
  const dy = y2 - y1;
  const d = Math.abs(dy);
  if (x2 - x1 >= d + 12) return `M${x1} ${y1}H${x2 - d - 6}l${d} ${dy}H${x2}`;
  return `M${x1} ${y1}L${x2} ${y2}`;
}

/** The commit graph, drawn left to right. */
export function GraphView({ sandbox, version }: { sandbox: GitSandbox; version: number }) {
  const scroller = useRef<HTMLDivElement>(null);
  const repo = sandbox.repo;
  const commits = Object.values(repo.commits);
  const tips = [...Object.values(repo.branches), ...(sandbox.headId ? [sandbox.headId] : [])];
  const reachable = new Set<string>();
  for (const t of tips) for (const id of sandbox.ancestors(t)) reachable.add(id);
  const trunk = repo.branches.main ?? sandbox.headId;
  const { nodes, lanes, layers } = layoutGraph(commits, trunk);

  const tags = new Map<string, Tag[]>();
  const add = (id: string, tag: Tag) => tags.set(id, [...(tags.get(id) ?? []), tag]);
  const h = repo.head;
  if ("commit" in h) add(h.commit, { text: "HEAD", kind: "head" });
  for (const name of Object.keys(repo.branches).sort()) {
    const id = repo.branches[name] as string;
    if ("branch" in h && h.branch === name) add(id, { text: `HEAD → ${name}`, kind: "head" });
    else add(id, { text: name, kind: "branch" });
  }
  const rows = Math.max(1, ...[...tags.values()].map((t) => t.length));
  const laneH = NODE_H + TAG_H * rows + 6 + 16;
  const width = PAD_X * 2 + (layers - 1) * COL_W + NODE_W + 8;
  const height = PAD_Y * 2 + (lanes - 1) * laneH + NODE_H + TAG_H * rows + 6;
  const pos = new Map(nodes.map((n) => [n.id, { x: PAD_X + n.layer * COL_W, y: PAD_Y + TAG_H * rows + 6 + n.lane * laneH }]));

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  });

  const newest = [...nodes].sort((a, b) => (repo.commits[b.id]?.seq ?? 0) - (repo.commits[a.id]?.seq ?? 0));
  const where = "branch" in h ? `HEAD is on ${h.branch}` : `HEAD is detached at ${short(h.commit)}`;
  const summary = nodes.length === 0 ? "The commit graph is empty: no commits yet." : `Commit graph with ${nodes.length} commit${nodes.length === 1 ? "" : "s"}. ${where}.`;
  void version;

  return (
    <div className="gg-graph">
      <div className="gg-scroll" ref={scroller} tabIndex={0} role="region" aria-label="Commit graph, scrolls sideways">
        {nodes.length === 0 ? (
          <p className="gg-empty note">
            No commits yet. Your first <code>git commit</code> will draw the first node here.
          </p>
        ) : (
          <svg className="gg-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary}>
            <g className="gg-edges">
              {nodes.flatMap((n) =>
                n.parents.map((p) => {
                  const a = pos.get(p);
                  const b = pos.get(n.id);
                  if (!a || !b) return null;
                  const orphan = !reachable.has(n.id);
                  return <path key={`${p}-${n.id}`} className={`gg-edge${orphan ? " is-orphan" : ""}`} d={edge(a.x + NODE_W, a.y + NODE_H / 2, b.x, b.y + NODE_H / 2)} />;
                }),
              )}
            </g>
            {nodes.map((n) => {
              const c = repo.commits[n.id];
              const p = pos.get(n.id);
              if (!c || !p) return null;
              const isHead = sandbox.headId === n.id;
              const orphan = !reachable.has(n.id);
              const list = tags.get(n.id) ?? [];
              return (
                <g key={n.id} className={`gg-node${isHead ? " is-head" : ""}${orphan ? " is-orphan" : ""} is-new`} transform={`translate(${p.x} ${p.y})`}>
                  <title>{`${short(n.id)} ${c.message.split("\n")[0]}`}</title>
                  <rect width={NODE_W} height={NODE_H} rx={10} />
                  <text className="gg-id" x={10} y={18}>
                    {short(n.id)}
                  </text>
                  <text className="gg-msg" x={10} y={34}>
                    {clip(c.message.split("\n")[0] ?? "", 15)}
                  </text>
                  {list.map((t, i) => {
                    const w = t.text.length * 6.6 + 14;
                    const y = -(TAG_H + 4) * (i + 1) + 2;
                    return (
                      <g key={t.text} className={`gg-tag is-${t.kind}`} transform={`translate(0 ${y})`}>
                        <rect width={w} height={TAG_H} rx={TAG_H / 2} />
                        <text x={w / 2} y={14} textAnchor="middle">
                          {t.text}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {nodes.some((n) => !reachable.has(n.id)) ? <p className="note gg-legend">Faded commits are not on any branch any more. Git still holds them for a while, but git log no longer shows them.</p> : null}
      <ol className="visually-hidden" aria-label="Commits, newest first">
        {newest.map((n) => {
          const c = repo.commits[n.id];
          const t = (tags.get(n.id) ?? []).map((x) => x.text).join(", ");
          return (
            <li key={n.id}>
              {short(n.id)} {c?.message.split("\n")[0]}
              {t ? `, ${t}` : ""}
              {reachable.has(n.id) ? "" : ", not on any branch"}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
