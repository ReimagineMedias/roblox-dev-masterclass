import fs from "node:fs";
import path from "node:path";
import { optimizeHomeExport } from "./optimize-home-export";
import { optimizeYardExport } from "./optimize-yard-export";

/**
 * Next 16.4 on Windows writes segment prefetch files as
 * `<route>/__next.<segment>/__PAGE__.txt` because it joins the segment path
 * with a backslash and only converts forward slashes to dots. The client
 * requests `<route>/__next.<segment>.__PAGE__.txt`, so every prefetch 404s.
 * This flattens those folders into the dotted names. On Linux the folders
 * never exist and this does nothing.
 */
const out = path.join(process.cwd(), "out");
let moved = 0;

function flatten(dir: string, prefix: string, target: string) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const name = `${prefix}.${entry.name}`;
    if (entry.isDirectory()) flatten(full, name, target);
    else {
      fs.renameSync(full, path.join(target, name));
      moved++;
    }
  }
}

function walk(dir: string) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith("__next.")) {
      flatten(full, entry.name, dir);
      fs.rmSync(full, { recursive: true, force: true });
    } else {
      walk(full);
    }
  }
}

if (fs.existsSync(out)) {
  walk(out);
  optimizeYardExport(out);
  optimizeHomeExport(out);
}
console.log(`fix-export: ${moved} segment file${moved === 1 ? "" : "s"} renamed`);
