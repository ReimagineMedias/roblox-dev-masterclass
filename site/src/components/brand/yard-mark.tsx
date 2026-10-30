import shape from "@/brand/yard-mark.json";

interface YardMarkProps {
  /** Rendered size in CSS pixels. The part is drawn from 32px up. */
  size?: number;
  /** Accessible name; omit for a decorative mark. */
  title?: string;
  className?: string;
}

/** The Yard mark: the rmgn frame with its top-right corner opened by the copper beam. */
export function YardMark({ size = 32, title, className }: YardMarkProps) {
  const { beam, part } = shape;
  return (
    <svg
      viewBox={shape.viewBox}
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <path d={shape.frame} fill="none" stroke="var(--ink)" strokeWidth={shape.strokeWidth} />
      <line
        x1={beam.x1}
        y1={beam.y1}
        x2={beam.x2}
        y2={beam.y2}
        stroke="var(--copper)"
        strokeWidth={shape.strokeWidth}
        strokeLinecap="round"
      />
      {size >= shape.partMinSize ? (
        <rect
          x={part.x}
          y={part.y}
          width={part.width}
          height={part.height}
          rx={part.rx}
          fill="var(--ink)"
          transform={`rotate(${part.rotate} ${part.cx} ${part.cy})`}
        />
      ) : null}
    </svg>
  );
}

/** Mark plus wordmark, for the header and the footer. */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="wordmark">
      <YardMark size={compact ? 30 : 40} />
      <span className="wordmark-text">
        <span className="wordmark-name">Beacon Yard</span>
        {compact ? null : <span className="wordmark-sub">for Roblox development</span>}
      </span>
    </span>
  );
}
