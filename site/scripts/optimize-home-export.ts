import fs from "node:fs";
import path from "node:path";
import { deferHydration, latinFontPreloads } from "./defer-hydration";

/**
 * The homepage's largest paint is hero text. Preload its fonts with the
 * stylesheet so it paints once in Inter and Manrope, and start hydration after
 * that paint, as /yard does. The text, links and forms all work before then;
 * tabs and buttons answer once the scripts have run.
 */
export function optimizeHomeExport(out: string) {
  const file = path.join(out, "index.html");
  const html = fs.readFileSync(file, "utf8");
  const stylesheet = '<link rel="stylesheet"';
  if (!html.includes(stylesheet) || !html.includes("</body>")) {
    throw new Error("The homepage export no longer matches Next's expected script and stylesheet markup.");
  }
  const fonts = latinFontPreloads(fs.readdirSync(path.join(out, "_next", "static", "media")));
  const deferred = deferHydration(html, "homepage", "true", true);
  fs.writeFileSync(file, deferred.html.replace(stylesheet, `${fonts}${stylesheet}`).replace("</body>", `${deferred.loader}</body>`));
  console.log("fix-export: homepage fonts preload and hydration starts after the first paint");
}
