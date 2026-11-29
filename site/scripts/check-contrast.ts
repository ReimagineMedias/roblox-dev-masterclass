import { readTokens, token, type Theme } from "./tokens";

/**
 * Asserts WCAG AA (4.5:1) for every text token on every ground it is allowed
 * on. The pairs below are the contract the stylesheets follow; see the
 * comment at the top of src/theme/tokens.css.
 */
const MIN = 4.5;

const PAIRS: [text: string, ground: string][] = [
  ["ink", "page"],
  ["ink", "panel"],
  ["ink", "canvas"],
  ["muted", "page"],
  ["muted", "panel"],
  ["muted", "canvas"],
  ["copper-text", "page"],
  ["copper-text", "panel"],
  ["beacon", "page"],
  ["beacon", "panel"],
  ["pad", "page"],
  ["pad", "panel"],
  ["ok", "page"],
  ["ok", "panel"],
  ["bad", "page"],
  ["bad", "panel"],
  // Inverted text: page-coloured numbers and labels on filled chips
  // (buttons and pins on ink, active pins on copper-text, finished steps on
  // pad, correct options on ok).
  ["page", "ink"],
  ["page", "copper-text"],
  ["page", "pad"],
  ["page", "ok"],
];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

let failures = 0;
for (const theme of ["light", "dark"] as Theme[]) {
  const t = readTokens(theme);
  const name = theme === "light" ? "Paper" : "Dusk";
  for (const [text, ground] of PAIRS) {
    const ratio = contrast(token(t, text), token(t, ground));
    const ok = ratio >= MIN;
    if (!ok) failures++;
    console.log(`${ok ? "pass" : "FAIL"}  ${name.padEnd(5)} --${text} on --${ground}`.padEnd(44) + ratio.toFixed(2));
  }
}

if (failures) {
  console.error(`\n${failures} text pair(s) below ${MIN}:1`);
  process.exit(1);
}
console.log(`\nAll ${PAIRS.length * 2} text pairs meet ${MIN}:1.`);
