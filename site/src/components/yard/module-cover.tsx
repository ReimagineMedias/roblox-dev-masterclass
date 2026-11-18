import { CoverDrawing } from "./cover-glyph";

/**
 * Cover art for a module, generated from its cover name and number: the
 * module's blueprint drawing on the canvas ground with a dotted survey grid
 * and one 45-degree trace whose corner depends on the module number. Token
 * colours only, so it follows the theme. Decorative: the module title is the
 * accessible name.
 */
const TRACES = [
  "M0 118 H34 L64 88 H104",
  "M240 32 H206 L176 62 H146",
  "M0 36 H30 L58 64",
  "M240 116 H214 L184 86 H160",
];

export function ModuleCover({ name, n, tag, className }: { name: string; n: number; tag?: string; className?: string }) {
  const trace = TRACES[(n + 1 + TRACES.length) % TRACES.length] ?? TRACES[0];
  const dots: React.ReactNode[] = [];
  for (let x = 20; x < 240; x += 20) for (let y = 20; y < 150; y += 20) dots.push(<circle key={`${x}-${y}`} cx={x} cy={y} r="1" />);
  return (
    <svg viewBox="0 0 240 150" className={`module-art ${className ?? ""}`} aria-hidden="true" focusable="false">
      <rect width="240" height="150" rx="12" className="art-ground" />
      <g className="art-dots">{dots}</g>
      <path d={trace} className="art-trace" fill="none" />
      <g transform="translate(52 22) scale(1.1)">
        <CoverDrawing name={name} />
      </g>
      <text x="12" y="22" className="art-n">
        {n < 0 ? "start" : String(n).padStart(2, "0")}
      </text>
      {tag ? (
        <text x="228" y="140" textAnchor="end" className="art-tag">
          {tag.slice(0, 3)}
        </text>
      ) : null}
    </svg>
  );
}
