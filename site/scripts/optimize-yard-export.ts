import fs from "node:fs";
import path from "node:path";
import { preloadYardPoster } from "../src/components/yard-viewer/yard-poster";
import { deferHydration, latinFontPreloads } from "./defer-hydration";

/** On a direct visit, give the static Yard poster and styles the network first. */
export function optimizeYardExport(out: string) {
  const file = path.join(out, "yard", "index.html");
  const html = fs.readFileSync(file, "utf8");
  const stylesheet = '<link rel="stylesheet"';
  if (!html.includes(stylesheet) || !html.includes("</body>")) {
    throw new Error("The Yard export no longer matches Next's expected script and stylesheet markup.");
  }
  const fonts = latinFontPreloads(fs.readdirSync(path.join(out, "_next", "static", "media")));
  // The client bootstrap can start straight after the poster paints.
  const deferred = deferHydration(html, "Yard", 'entry.element?.classList.contains("yard-poster")');
  const optimized = deferred.html
    .replace(stylesheet, `<script>${preloadYardPoster}</script>${fonts}${stylesheet}`)
    .replace("</body>", `${deferred.loader}</body>`);
  fs.writeFileSync(file, optimized);
  console.log("fix-export: Yard poster and Latin fonts load before hydration");
}
