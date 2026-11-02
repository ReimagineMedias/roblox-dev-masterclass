import fs from "node:fs";
import type { ReactNode } from "react";
import sharp from "sharp";
import { mediaPath, mediaUrl } from "@/lib/content/paths";
import { hotspotListSchema, type Hotspot } from "@/lib/schema";
import { figureAnchor, figureLabel, type BlockContext } from "./context";
import { Gap } from "./gap";
import { ShotViewer } from "./shot-viewer";

const APPS: Record<string, string> = {
  studio: "Roblox Studio",
  vscode: "VS Code",
  terminal: "Terminal",
  browser: "Browser",
  blender: "Blender",
  github: "GitHub",
  site: "Beacon Yard site",
};

export interface ShotProps {
  /** File in content/media/<module>/. */
  src: string;
  alt: string;
  /** Which app the screenshot shows (studio, vscode, terminal, browser, blender, github, site). */
  app: string;
  /** Hotspots inline, or the name of a .hotspots.json file next to the image. */
  hotspots: Hotspot[] | string;
  /** Adds a "Tour the pins" control that walks the pins in order. */
  tour?: boolean;
  id?: string;
  children?: ReactNode;
}

function readHotspots(text: string): Hotspot[] {
  try {
    const parsed = hotspotListSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** A real screenshot with numbered, keyboard-reachable hotspots and a lightbox. */
export async function Shot({ ctx, children, ...props }: ShotProps & { ctx: BlockContext }) {
  const moduleId = ctx.lesson.moduleId;
  const file = mediaPath(moduleId, props.src);
  if (!fs.existsSync(file)) return <Gap what={`Screenshot not captured yet: ${props.src}`} fallback={props.alt}>{children}</Gap>;
  const meta = await sharp(file).metadata();
  let spots: Hotspot[];
  if (typeof props.hotspots === "string") {
    const json = mediaPath(moduleId, props.hotspots);
    // A missing or invalid hotspot file shows the image without pins; the linter reports it.
    spots = fs.existsSync(json) ? readHotspots(fs.readFileSync(json, "utf8")) : [];
  } else {
    const parsed = hotspotListSchema.safeParse(props.hotspots);
    spots = parsed.success ? parsed.data : [];
  }
  const keyProps = { src: props.src, id: props.id };
  const label = figureLabel(ctx, "Shot", keyProps);
  const anchor = figureAnchor(ctx, "Shot", keyProps);
  return (
    <figure className="block shot" id={anchor}>
      <ShotViewer
        src={mediaUrl(moduleId, props.src)}
        alt={props.alt}
        width={meta.width ?? 1600}
        height={meta.height ?? 900}
        app={APPS[props.app] ?? props.app}
        spots={spots}
        tour={Boolean(props.tour)}
      />
      {children || label ? (
        <figcaption>
          {ctx.mode === "manual" && label ? <span className="figure-label label">Figure {label}. </span> : null}
          {children}
        </figcaption>
      ) : null}
    </figure>
  );
}
