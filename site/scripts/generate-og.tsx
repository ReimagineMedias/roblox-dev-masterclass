import fs from "node:fs";
import path from "node:path";
import satori from "satori";
import sharp from "sharp";
import shape from "../src/brand/yard-mark.json";
import { getModules, moduleLabel } from "../src/lib/content/data";
import { getLessonMetas } from "../src/lib/content/lessons";
import { readTokens, token } from "./tokens";

/**
 * Static 1200 x 630 share images, written to public/og/ before `next build`:
 * default.png, <module>.png and <module>/<lesson>.png. Satori lays out the
 * text with the course fonts and sharp rasterises the SVG.
 */
const out = path.join(process.cwd(), "public", "og");
const fontFile = (pkg: string, file: string) => fs.readFileSync(path.join(process.cwd(), "node_modules", pkg, "files", file));
const fonts = [
  { name: "Manrope", data: fontFile("@fontsource/manrope", "manrope-latin-600-normal.woff"), weight: 600 as const, style: "normal" as const },
  { name: "Inter", data: fontFile("@fontsource/inter", "inter-latin-400-normal.woff"), weight: 400 as const, style: "normal" as const },
  { name: "Plex Mono", data: fontFile("@fontsource/ibm-plex-mono", "ibm-plex-mono-latin-400-normal.woff"), weight: 400 as const, style: "normal" as const },
];
const t = readTokens("light");
const ink = token(t, "ink");
const muted = token(t, "muted");
const copper = token(t, "copper");

function Mark({ size }: { size: number }) {
  const { beam, part } = shape;
  return (
    <svg width={size} height={size} viewBox={shape.viewBox}>
      <path d={shape.frame} fill="none" stroke={ink} strokeWidth={shape.strokeWidth} />
      <line x1={beam.x1} y1={beam.y1} x2={beam.x2} y2={beam.y2} stroke={copper} strokeWidth={shape.strokeWidth} strokeLinecap="round" />
      <rect x={part.x} y={part.y} width={part.width} height={part.height} rx={part.rx} fill={ink} transform={`rotate(${part.rotate} ${part.cx} ${part.cy})`} />
    </svg>
  );
}

function Card({ kicker, title, detail, ground }: { kicker: string; title: string; detail: string; ground: string }) {
  const size = title.length > 48 ? 64 : title.length > 28 ? 76 : 92;
  return (
    <div style={{ width: "100%", height: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64, background: ground, color: ink, fontFamily: "Inter" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <Mark size={64} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontFamily: "Manrope", fontSize: 34, letterSpacing: -1.5 }}>Beacon Yard</span>
          <span style={{ fontFamily: "Plex Mono", fontSize: 18, color: muted }}>for Roblox development</span>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <span style={{ fontFamily: "Plex Mono", fontSize: 24, color: muted }}>{kicker}</span>
        <span style={{ fontFamily: "Manrope", fontSize: size, lineHeight: 1.02, letterSpacing: size * -0.045, maxWidth: 1000 }}>{title}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", borderTop: `2px solid ${ink}`, paddingTop: 22 }}>
        <span style={{ fontSize: 26, maxWidth: 760, lineHeight: 1.35 }}>{detail}</span>
        <span style={{ fontFamily: "Plex Mono", fontSize: 22, color: muted }}>beaconyard.rmgn.net</span>
      </div>
    </div>
  );
}

async function write(file: string, card: React.ReactElement) {
  const svg = await satori(card, { width: 1200, height: 630, fonts });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(file);
}

fs.rmSync(out, { recursive: true, force: true });
const page = token(t, "page");
const canvas = token(t, "canvas");
let count = 0;

await write(path.join(out, "default.png"), <Card kicker="Free and open source" title="Learn Roblox development from scratch to a published game." detail="A free course where you build one Roblox game, start to finish." ground={canvas} />);
count++;

const modules = getModules();
for (const m of modules) {
  await write(path.join(out, `${m.id}.png`), <Card kicker={moduleLabel(m.id)} title={m.title} detail={m.summary} ground={canvas} />);
  count++;
}

for (const l of getLessonMetas()) {
  const m = modules.find((x) => x.id === l.moduleId);
  await write(
    path.join(out, l.moduleId, `${l.slug}.png`),
    <Card kicker={`${moduleLabel(l.moduleId)}, ${m?.title ?? ""}. About ${l.frontmatter.minutes} minutes`} title={l.frontmatter.title} detail={l.frontmatter.summary.split(". ")[0] + "."} ground={page} />,
  );
  count++;
}

console.log(`og: ${count} share images in public/og`);
