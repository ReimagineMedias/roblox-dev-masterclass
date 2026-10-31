import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { hashSeed } from "@/lib/ask";
import { arrowHead, route, SIDE_COLOR, SIDE_TEXT, type Box, type Side } from "@/lib/diagram";
import { figureAnchor, figureLabel, type BlockContext } from "./context";
import { Gap } from "./gap";

export interface NodeProps {
  /** Referenced by Edge from and to. */
  id: string;
  /** Position and size in the diagram's own units (its width and height). */
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  /** A smaller second line. */
  sub?: string;
  /** server (copper), client (cyan), data (gold) or shared (ink, the default). */
  side?: Side;
}

export interface EdgeProps {
  from: string;
  to: string;
  label?: string;
  /** Colour of the line; default is a quiet grey. */
  side?: Side;
  dashed?: boolean;
  /** Draw no arrowhead. */
  plain?: boolean;
}

export interface LabelProps {
  x: number;
  y: number;
  text: string;
  /** start (default), middle or end. */
  anchor?: "start" | "middle" | "end";
  side?: Side;
}

export interface DiagramProps {
  /** Needed for figure numbers and links (XRef to="fig:<id>"). */
  id: string;
  /** Accessible name. */
  title: string;
  /** Accessible description: say what the picture shows, not that it is a picture. */
  desc: string;
  /** The drawing's own units. Keep width at 480 or less so text stays readable on a phone. */
  width: number;
  height: number;
  /** Shown under the diagram. */
  caption?: string;
  children?: ReactNode;
}

/**
 * The primitives are descriptors: they render nothing themselves, and
 * Diagram reads their props so it can route edges between node boxes. (They
 * are self-closing with props because MDX wraps text children in a <p>.)
 */
export function DiagramNode(props: NodeProps): null {
  void props;
  return null;
}
export function DiagramEdge(props: EdgeProps): null {
  void props;
  return null;
}
export function DiagramLabel(props: LabelProps): null {
  void props;
  return null;
}

function parts(children: ReactNode) {
  const nodes: NodeProps[] = [];
  const edges: EdgeProps[] = [];
  const labels: LabelProps[] = [];
  for (const c of Children.toArray(children)) {
    if (!isValidElement(c)) continue;
    const el = c as ReactElement<NodeProps & EdgeProps & LabelProps>;
    if (el.type === DiagramNode) nodes.push(el.props);
    else if (el.type === DiagramEdge) edges.push(el.props);
    else if (el.type === DiagramLabel) labels.push(el.props);
  }
  return { nodes, edges, labels };
}

const strokeOf = (side?: Side) => (side ? SIDE_COLOR[side] : "var(--ink)");

/**
 * A small inline SVG diagram drawn with the site's colour tokens, so it
 * follows Paper and Dusk and keeps the course's colour roles. Everything is
 * text-selectable and described to screen readers by title and desc.
 */
export function Diagram({ ctx, id, title, desc, width, height, caption, children }: DiagramProps & { ctx: BlockContext }) {
  const { nodes, edges, labels } = parts(children);
  const boxes = new Map<string, Box>(nodes.map((nd) => [nd.id, { x: nd.x, y: nd.y, w: nd.w, h: nd.h }]));
  const label = figureLabel(ctx, "Diagram", { id });
  const anchor = figureAnchor(ctx, "Diagram", { id });
  const uid = `dg-${hashSeed(`${ctx.lesson.ref}:${id}`).toString(36)}`;
  if (!nodes.length) return <Gap what={`The diagram "${id}" has no nodes.`} />;

  return (
    <figure className="block diagram" id={anchor}>
      <div className="diagram-frame">
        <svg
          className="diagram-svg"
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          role="img"
          aria-labelledby={`${uid}-title ${uid}-desc`}
          style={{ maxWidth: `${width}px` }}
          fill="none"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <title id={`${uid}-title`}>{title}</title>
          <desc id={`${uid}-desc`}>{desc}</desc>
          {edges.map((e, i) => {
            const a = boxes.get(e.from);
            const b = boxes.get(e.to);
            const r = a && b ? route(a, b, (e.label?.length ?? 0) * 6.8) : null;
            if (!r) return null;
            const color = e.side ? SIDE_COLOR[e.side] : "var(--line-strong)";
            return (
              <g key={`${e.from}-${e.to}-${i}`} className="diagram-edge" stroke={color}>
                <path d={r.d} strokeDasharray={e.dashed ? "5 4" : undefined} />
                {e.plain ? null : <polygon points={arrowHead(r.head)} fill={color} stroke="none" />}
                {e.label ? (
                  <text className="diagram-edge-label" x={r.label.x} y={r.label.y} textAnchor={r.label.anchor} fill="var(--muted)" stroke="none">
                    {e.label}
                  </text>
                ) : null}
              </g>
            );
          })}
          {nodes.map((nd) => (
            <g key={nd.id} className="diagram-node">
              <rect x={nd.x} y={nd.y} width={nd.w} height={nd.h} rx="10" fill="var(--page)" stroke={strokeOf(nd.side)} />
              <text className="diagram-node-label" x={nd.x + nd.w / 2} y={nd.y + nd.h / 2 + (nd.sub ? -4 : 5)} textAnchor="middle" fill="var(--ink)" stroke="none">
                {nd.label}
              </text>
              {nd.sub ? (
                <text className="diagram-node-sub" x={nd.x + nd.w / 2} y={nd.y + nd.h / 2 + 14} textAnchor="middle" fill="var(--muted)" stroke="none">
                  {nd.sub}
                </text>
              ) : null}
            </g>
          ))}
          {labels.map((l, i) => (
            <text key={i} className="diagram-label" x={l.x} y={l.y} textAnchor={l.anchor ?? "start"} fill={l.side ? SIDE_TEXT[l.side] : "var(--muted)"} stroke="none">
              {l.text}
            </text>
          ))}
        </svg>
      </div>
      {caption || (ctx.mode === "manual" && label) ? (
        <figcaption>
          {ctx.mode === "manual" && label ? <span className="figure-label label">Figure {label}. </span> : null}
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
