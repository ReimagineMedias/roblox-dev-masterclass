import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { markSvg } from "../src/brand/mark-svg";
import { readTokens, token } from "./tokens";

/** Favicons, app icons and the editable mark, all drawn from src/brand/yard-mark.json. */
const pub = path.join(process.cwd(), "public");
fs.mkdirSync(path.join(pub, "brand"), { recursive: true });
const light = readTokens("light");
const dark = readTokens("dark");

// Tab icon: Dusk ground reads on light and dark browser chrome. No part below 32px.
const tab = markSvg({ ink: token(dark, "ink"), copper: token(dark, "copper"), ground: token(dark, "page"), size: 16 });
fs.writeFileSync(path.join(pub, "icon.svg"), tab.replace('width="16" height="16"', ""));

const raster = async (size: number, ground: string, ink: string, copper: string, radius = 14) =>
  sharp(Buffer.from(markSvg({ ink, copper, ground, size, radius }).replace(/width="\d+" height="\d+"/, `width="${size * 4}" height="${size * 4}"`)))
    .resize(size, size)
    .png()
    .toBuffer();

const icoSizes = [16, 32, 48];
const icoPngs = await Promise.all(icoSizes.map((s) => raster(s, token(dark, "page"), token(dark, "ink"), token(dark, "copper"))));
const header = Buffer.alloc(6 + icoSizes.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(icoSizes.length, 4);
let offset = header.length;
icoSizes.forEach((size, i) => {
  const entry = 6 + i * 16;
  header[entry] = size;
  header[entry + 1] = size;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(icoPngs[i]!.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += icoPngs[i]!.length;
});
fs.writeFileSync(path.join(pub, "favicon.ico"), Buffer.concat([header, ...icoPngs]));

// Apple and PWA icons on Paper; iOS rounds the corners itself, so no radius.
fs.writeFileSync(path.join(pub, "apple-touch-icon.png"), await raster(180, token(light, "page"), token(light, "ink"), token(light, "copper"), 0));
for (const s of [192, 512]) {
  fs.writeFileSync(path.join(pub, `icon-${s}.png`), await raster(s, token(light, "page"), token(light, "ink"), token(light, "copper"), 0));
}

// Editable marks for press and contributors.
fs.writeFileSync(path.join(pub, "brand/yard-mark.svg"), markSvg({ ink: token(light, "ink"), copper: token(light, "copper"), size: 512 }) + "\n");
fs.writeFileSync(path.join(pub, "brand/yard-mark-dusk.svg"), markSvg({ ink: token(dark, "ink"), copper: token(dark, "copper"), size: 512 }) + "\n");

console.log("brand: icon.svg, favicon.ico (16/32/48), apple-touch-icon.png, icon-192/512.png, brand/yard-mark*.svg");
