import { createCssVariablesTheme, createHighlighter, type Highlighter } from "shiki";

/**
 * Build-time syntax highlighting. The theme emits CSS variables, so the code
 * colours come from the tokens and follow the Paper and Dusk themes
 * (see .code in src/theme/blocks.css).
 */
const theme = createCssVariablesTheme({
  name: "beacon-yard",
  variablePrefix: "--code-",
  variableDefaults: {},
  fontStyle: true,
});

const LANGS = ["luau", "lua", "json", "bash", "powershell", "typescript", "tsx", "toml", "diff", "yaml"] as const;
const ALIASES: Record<string, string> = { sh: "bash", shell: "bash", ps1: "powershell", ts: "typescript", txt: "text", plain: "text", log: "text" };

let highlighter: Promise<Highlighter> | null = null;

function getHighlighter(): Promise<Highlighter> {
  highlighter ??= createHighlighter({ themes: [theme], langs: [...LANGS] });
  return highlighter;
}

export function normalizeLang(lang: string | undefined): string {
  const l = (lang ?? "text").toLowerCase();
  const resolved = ALIASES[l] ?? l;
  return (LANGS as readonly string[]).includes(resolved) ? resolved : "text";
}

export interface HighlightedLine {
  /** Inner HTML of one line: escaped spans only. */
  html: string;
}

/** Highlights `code` and returns one HTML string per line (no <pre> wrapper). */
export async function highlightLines(code: string, lang?: string): Promise<HighlightedLine[]> {
  const h = await getHighlighter();
  const tokens = h.codeToTokensBase(code.replace(/\n$/, ""), { lang: normalizeLang(lang) as "luau", theme });
  return tokens.map((line) => ({
    html: line
      .map((t) => {
        const text = escapeHtml(t.content);
        const style: string[] = [];
        if (t.color) style.push(`color:${t.color}`);
        if (t.fontStyle && t.fontStyle & 1) style.push("font-style:italic");
        return style.length ? `<span style="${style.join(";")}">${text}</span>` : text;
      })
      .join(""),
  }));
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
