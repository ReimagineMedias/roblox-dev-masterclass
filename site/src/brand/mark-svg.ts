import shape from "./yard-mark.json";

/** SVG source of the Yard mark for generated assets (favicons, OG images). */
export function markSvg({
  ink,
  copper,
  ground,
  size,
  radius = 14,
}: {
  ink: string;
  copper: string;
  ground?: string;
  size: number;
  radius?: number;
}): string {
  const { beam, part } = shape;
  const showPart = size >= shape.partMinSize;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${shape.viewBox}" width="${size}" height="${size}">`,
    ground ? `<rect width="64" height="64" rx="${radius}" fill="${ground}"/>` : "",
    `<path d="${shape.frame}" fill="none" stroke="${ink}" stroke-width="${shape.strokeWidth}"/>`,
    `<line x1="${beam.x1}" y1="${beam.y1}" x2="${beam.x2}" y2="${beam.y2}" stroke="${copper}" stroke-width="${shape.strokeWidth}" stroke-linecap="round"/>`,
    showPart
      ? `<rect x="${part.x}" y="${part.y}" width="${part.width}" height="${part.height}" rx="${part.rx}" fill="${ink}" transform="rotate(${part.rotate} ${part.cx} ${part.cy})"/>`
      : "",
    `</svg>`,
  ].join("");
}
