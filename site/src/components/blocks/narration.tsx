import fs from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { PUBLIC_MEDIA_ROOT } from "@/lib/content/paths";
import { parseVtt } from "./clip";
import type { BlockContext } from "./context";
import { NarrationPlayer } from "./narration-player";

export interface NarrationProps {
  /** The narration script, written as speech (150 to 280 words). */
  children?: ReactNode;
  /** Media folder under site/public/media/. Default: the lesson's file name (slug). */
  media?: string;
}

/**
 * Spoken narration for a lesson. The children are the script. At build time,
 * when site/public/media/<lesson>/narration.mp3 exists, the block renders an
 * audio player; narration.vtt next to it is read here and inlined as cues
 * (never fetched), driving a live caption line, and the script doubles as the
 * transcript. Without the mp3 the block renders nothing: the script waits for
 * a recording.
 */
export function Narration({ ctx, children, media }: NarrationProps & { ctx: BlockContext }) {
  const folder = media ?? ctx.lesson.slug;
  const dir = path.join(PUBLIC_MEDIA_ROOT, folder);
  if (!fs.existsSync(path.join(dir, "narration.mp3"))) return null;
  const vtt = path.join(dir, "narration.vtt");
  const cues = fs.existsSync(vtt) ? parseVtt(fs.readFileSync(vtt, "utf8")) : [];
  return (
    <aside className="block narration" aria-label="Narration">
      <NarrationPlayer src={`/media/${folder}/narration.mp3`} cues={cues} manual={ctx.mode === "manual"}>
        {children}
      </NarrationPlayer>
    </aside>
  );
}
