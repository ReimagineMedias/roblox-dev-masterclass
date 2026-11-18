/**
 * Module cover objects in the "yard blueprint" style: 1.5px ink lines,
 * rounded-square nodes, 45-degree connectors, no gradients. Each drawing sits
 * in a 120 x 90 plot. Colour roles: copper is the server, beacon the client,
 * pad stored data.
 */
const C = { ink: "var(--ink)", copper: "var(--copper)", beacon: "var(--beacon)", pad: "var(--pad)", line: "var(--line-strong)" };

function Drawing({ name }: { name: string }) {
  switch (name) {
    case "baseplate":
      return (
        <>
          <rect x="22" y="14" width="76" height="62" rx="8" stroke={C.ink} />
          {[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={42 + c * 18} cy={30 + r * 15} r="1.5" fill={C.line} stroke="none" />))}
        </>
      );
    case "parts":
      return (
        <>
          <rect x="26" y="34" width="30" height="30" rx="5" stroke={C.ink} />
          <rect x="62" y="22" width="22" height="22" rx="4" stroke={C.ink} />
          <rect x="62" y="50" width="34" height="14" rx="4" stroke={C.ink} />
        </>
      );
    case "pad":
      return (
        <>
          <rect x="32" y="44" width="56" height="26" rx="6" stroke={C.ink} />
          <circle cx="60" cy="28" r="10" stroke={C.pad} strokeWidth="2" />
          <path d="M60 38 V44" stroke={C.ink} />
        </>
      );
    case "coin":
      return (
        <>
          <circle cx="50" cy="45" r="20" stroke={C.pad} strokeWidth="2" />
          <circle cx="50" cy="45" r="12" stroke={C.pad} />
          <path d="M74 33 L82 25 H96" stroke={C.ink} />
          <rect x="88" y="17" width="16" height="16" rx="4" stroke={C.ink} />
        </>
      );
    case "remote":
      return (
        <>
          <rect x="16" y="28" width="30" height="30" rx="6" stroke={C.copper} strokeWidth="2" />
          <rect x="74" y="28" width="30" height="30" rx="6" stroke={C.beacon} strokeWidth="2" />
          <path d="M46 37 H54 L62 29 H74" stroke={C.ink} />
          <path d="M74 51 H66 L58 59 H46" stroke={C.ink} strokeDasharray="3 3" />
        </>
      );
    case "beacon":
      return (
        <>
          <rect x="30" y="40" width="26" height="34" rx="5" stroke={C.ink} />
          <path d="M43 40 L82 9" stroke={C.copper} strokeWidth="3" strokeLinecap="round" />
          <path d="M22 74 H94" stroke={C.ink} />
        </>
      );
    case "drone":
      return (
        <>
          <rect x="48" y="33" width="24" height="24" rx="5" stroke={C.ink} />
          <path d="M48 33 L36 21 M72 33 L84 21 M48 57 L36 69 M72 57 L84 69" stroke={C.ink} />
          {[
            [32, 17],
            [88, 17],
            [32, 73],
            [88, 73],
          ].map(([x, y]) => (
            <circle key={`${x}${y}`} cx={x} cy={y} r="7" stroke={C.copper} />
          ))}
        </>
      );
    case "spark":
      return (
        <>
          <rect x="44" y="30" width="32" height="32" rx="6" stroke={C.beacon} strokeWidth="2" />
          <path d="M60 22 V12 M60 70 V80 M36 46 H26 M84 46 H94 M42 28 L35 21 M78 28 L85 21 M42 64 L35 71 M78 64 L85 71" stroke={C.ink} />
        </>
      );
    case "vault":
      return (
        <>
          <rect x="30" y="16" width="60" height="58" rx="8" stroke={C.ink} />
          <circle cx="60" cy="45" r="14" stroke={C.pad} strokeWidth="2" />
          <path d="M60 31 V38 M60 52 V59 M46 45 H53 M67 45 H74" stroke={C.pad} />
        </>
      );
    case "badge":
      return (
        <>
          <circle cx="60" cy="38" r="18" stroke={C.pad} strokeWidth="2" />
          <path d="M50 54 L44 76 L52 70 L60 76 L60 56 M70 54 L76 76 L68 70 L60 76" stroke={C.ink} />
        </>
      );
    case "mesh":
      return (
        <>
          <path d="M60 14 L94 70 H26 Z" stroke={C.ink} />
          <path d="M60 14 L60 70 M43 42 L77 42 M43 42 L60 70 L77 42" stroke={C.line} />
        </>
      );
    case "path":
      return (
        <>
          <rect x="44" y="18" width="18" height="18" rx="3" stroke={C.ink} />
          <rect x="64" y="52" width="18" height="18" rx="3" stroke={C.ink} />
          <path d="M18 70 H34 L52 52 L64 40 H100" stroke={C.copper} strokeWidth="2" />
          <circle cx="18" cy="70" r="5" stroke={C.copper} strokeWidth="2" />
        </>
      );
    case "ui":
      return (
        <>
          <rect x="22" y="14" width="76" height="62" rx="8" stroke={C.beacon} strokeWidth="2" />
          <rect x="32" y="26" width="56" height="10" rx="3" stroke={C.ink} />
          <rect x="32" y="44" width="24" height="22" rx="4" stroke={C.ink} />
          <rect x="64" y="44" width="24" height="22" rx="4" stroke={C.ink} />
        </>
      );
    case "shuttle":
      return (
        <>
          <rect x="12" y="28" width="32" height="34" rx="6" stroke={C.ink} />
          <rect x="76" y="28" width="32" height="34" rx="6" stroke={C.ink} />
          <path d="M44 45 H52 L60 37 L68 45 H76" stroke={C.copper} strokeWidth="2" strokeDasharray="4 3" />
        </>
      );
    case "ship":
      return (
        <>
          <rect x="34" y="38" width="52" height="36" rx="6" stroke={C.ink} />
          <path d="M60 52 V14 M48 26 L60 14 L72 26" stroke={C.copper} strokeWidth="2" />
          <path d="M46 62 L54 68 L74 50" stroke={C.ink} />
        </>
      );
    case "terminal":
      return (
        <>
          <rect x="18" y="16" width="84" height="58" rx="8" stroke={C.ink} />
          <path d="M18 28 H102" stroke={C.line} />
          <path d="M30 42 L38 50 L30 58" stroke={C.copper} strokeWidth="2" />
          <path d="M46 58 H64" stroke={C.ink} />
        </>
      );
    case "branch":
      return (
        <>
          <path d="M28 70 V20" stroke={C.ink} />
          <path d="M28 54 L44 38 H62 L78 22" stroke={C.copper} strokeWidth="2" />
          <circle cx="28" cy="20" r="5" stroke={C.ink} />
          <circle cx="28" cy="70" r="5" stroke={C.ink} />
          <rect x="74" y="12" width="20" height="20" rx="4" stroke={C.copper} strokeWidth="2" />
          <path d="M80 22 L83 25 L89 18" stroke={C.ink} />
        </>
      );
    case "gauge":
      return (
        <>
          <path d="M24 66 A36 36 0 0 1 96 66" stroke={C.ink} />
          <path d="M60 66 L80 42" stroke={C.copper} strokeWidth="2" />
          <circle cx="60" cy="66" r="4" stroke={C.copper} strokeWidth="2" />
          <path d="M32 46 L38 50 M60 30 V37 M88 46 L82 50" stroke={C.line} />
        </>
      );
    default:
      return <rect x="30" y="20" width="60" height="50" rx="8" stroke={C.ink} />;
  }
}

export function CoverGlyph({ name, className }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 120 90" className={className} fill="none" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <Drawing name={name} />
    </svg>
  );
}

/** The drawing alone, for placing inside a larger SVG. */
export function CoverDrawing({ name }: { name: string }) {
  return (
    <g fill="none" strokeWidth="1.5" strokeLinejoin="round">
      <Drawing name={name} />
    </g>
  );
}
