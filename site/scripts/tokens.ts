import fs from "node:fs";
import path from "node:path";

export type Theme = "light" | "dark";

/**
 * Reads the colour tokens of one theme from src/theme/tokens.css: the
 * `:root, [data-theme="light"]` block for Paper and `[data-theme="dark"]`
 * for Dusk. Only literal hex values are returned.
 */
export function readTokens(theme: Theme): Record<string, string> {
  const css = fs.readFileSync(path.join(process.cwd(), "src/theme/tokens.css"), "utf8");
  const selector = theme === "light" ? /:root,\s*\[data-theme="light"\]\s*\{([^}]*)\}/ : /\n\[data-theme="dark"\]\s*\{([^}]*)\}/;
  const block = selector.exec(css)?.[1];
  if (!block) throw new Error(`No ${theme} token block in tokens.css`);
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]!] = m[2]!.toLowerCase();
  return out;
}

export function token(tokens: Record<string, string>, name: string): string {
  const v = tokens[name];
  if (!v) throw new Error(`Missing token --${name}`);
  return v;
}
