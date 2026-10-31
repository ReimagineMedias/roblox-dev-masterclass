import fs from "node:fs";
import path from "node:path";

/** The repository root. `next build` and the scripts both run from site/. */
export const REPO_ROOT = path.resolve(process.cwd(), "..");
export const CONTENT_ROOT = path.join(REPO_ROOT, "content");
export const LOCALE = "en";
export const LESSON_ROOT = path.join(CONTENT_ROOT, LOCALE);
export const DATA_ROOT = path.join(CONTENT_ROOT, "data");
export const MEDIA_ROOT = path.join(CONTENT_ROOT, "media");
/** Media writers copy per lesson: site/public/media/<lesson-id>/ (committed, served as /media/<lesson-id>/). */
export const PUBLIC_MEDIA_ROOT = path.join(REPO_ROOT, "site", "public", "media");
/** The game repo (beacon-yard), mounted as a git submodule. */
export const GAME_DIR = "game";
export const GAME_ROOT = path.join(REPO_ROOT, GAME_DIR);
/** The public game repository used for source links. */
export const GAME_REPO_URL = "https://github.com/ReimagineMedias/beacon-yard";

export const SITE_ORIGIN = "https://beaconyard.rmgn.net";
export const SITE_NAME = "Beacon Yard";
export const SITE_TITLE = "Beacon Yard: learn Roblox development by building one game";
export const SITE_TAGLINE = "Learn Roblox development from scratch to a published game.";
export const SITE_DESCRIPTION =
  "A free, open-source course where you build one Roblox game, also called Beacon Yard, from an empty project to a published game. No coding experience needed and no account.";
export const REPO_URL = "https://github.com/ReimagineMedias/roblox-dev-masterclass";

/** Public URL of a media file that lives in content/media/<module>/. */
export function mediaUrl(moduleId: string, file: string): string {
  if (file.startsWith("/")) return file;
  return `/media/${moduleId}/${file}`;
}

/**
 * Disk path of a media file referenced from a lesson in `moduleId`. Relative
 * names live in content/media/<module>/. Absolute "/media/..." paths are
 * looked up in content/media first, then in site/public/media (per-lesson
 * media copied by writers).
 */
export function mediaPath(moduleId: string, file: string): string {
  if (file.startsWith("/media/")) {
    const rest = file.slice("/media/".length);
    const content = path.join(MEDIA_ROOT, rest);
    return fs.existsSync(content) ? content : path.join(PUBLIC_MEDIA_ROOT, rest);
  }
  return path.join(MEDIA_ROOT, moduleId, file);
}
