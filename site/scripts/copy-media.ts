import fs from "node:fs";
import path from "node:path";
import { MEDIA_ROOT } from "../src/lib/content/paths";

/**
 * Mirrors content/media/<module>/ into public/media/<module>/ so lessons can
 * reference it. Only folders named like a module (m0-..., m-1-..., m12-...)
 * are generated and git-ignored. Other folders in public/media/ hold media
 * that writers copy per lesson (public/media/<lesson-id>/, including
 * narration.mp3 and narration.vtt); they are committed and never touched here.
 */
const GENERATED = /^m-?\d+-/;
const target = path.join(process.cwd(), "public", "media");
fs.mkdirSync(target, { recursive: true });
for (const name of fs.readdirSync(target)) {
  if (GENERATED.test(name)) fs.rmSync(path.join(target, name), { recursive: true, force: true });
}

let count = 0;
const walk = (dir: string) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) walk(path.join(dir, e.name));
    else count++;
  }
};
if (fs.existsSync(MEDIA_ROOT)) {
  for (const e of fs.readdirSync(MEDIA_ROOT, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    if (!GENERATED.test(e.name)) throw new Error(`content/media/${e.name} is not named after a module (m0-..., m-1-...).`);
    fs.cpSync(path.join(MEDIA_ROOT, e.name), path.join(target, e.name), { recursive: true });
    walk(path.join(target, e.name));
  }
}
console.log(`media: ${count} files copied to public/media`);
