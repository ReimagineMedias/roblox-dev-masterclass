import { readExcerpt } from "@/lib/content/lessons";
import { GAME_DIR, GAME_REPO_URL, REPO_URL } from "@/lib/content/paths";
import { CodeFrame } from "./code";
import { figureAnchor, figureLabel, type BlockContext } from "./context";
import { Gap } from "./gap";

export interface SourceProps {
  /** Path from the repository root. Game code is `game/src/...` (the game submodule). */
  file: string;
  /** A game milestone tag: read the file as it was at that tag (`git show <tag>:<path>` in game/). */
  at?: string;
  /** Text on the first line of the excerpt. */
  start: string;
  /** Text on the last line of the excerpt. */
  end: string;
  lang?: string;
  id?: string;
}

function extLang(file: string): string {
  const ext = file.split(".").pop() ?? "";
  return { luau: "luau", lua: "lua", ts: "typescript", tsx: "tsx", json: "json", toml: "toml", sh: "bash", ps1: "powershell", yml: "yaml", yaml: "yaml" }[ext] ?? "text";
}

/** Where the excerpt lives on GitHub: game files link to the game repo at the tag (or main). */
function fileUrl(file: string, at: string | undefined, startLine: number, endLine: number): string {
  const lines = `#L${startLine}-L${endLine}`;
  if (file.startsWith(`${GAME_DIR}/`)) return `${GAME_REPO_URL}/blob/${at ?? "main"}/${file.slice(GAME_DIR.length + 1)}${lines}`;
  return `${REPO_URL}/blob/main/${file}${lines}`;
}

function FileLink({ file, at, startLine, endLine }: { file: string; at?: string; startLine: number; endLine: number }) {
  const shown = file.startsWith(`${GAME_DIR}/`) ? file.slice(GAME_DIR.length + 1) : file;
  return (
    <a href={fileUrl(file, at, startLine, endLine)} className="code-file">
      {shown}
      <span className="code-lines">
        {at ? ` at ${at},` : ""} lines {startLine} to {endLine}
      </span>
    </a>
  );
}

/** The excerpt, or the reason it cannot be read (the linter reports it with the file and line). */
function tryExcerpt(props: SourceProps): ReturnType<typeof readExcerpt> | string {
  try {
    return readExcerpt(props.file, props.start, props.end, props.at);
  } catch (error) {
    return `Code excerpt unavailable: ${(error as Error).message}`;
  }
}

/** A code excerpt read from a repo file at build time, anchored by text so it follows edits. */
export async function Source({ ctx, ...props }: SourceProps & { ctx: BlockContext }) {
  const ex = tryExcerpt(props);
  if (typeof ex === "string") return <Gap what={ex} />;
  const label = figureLabel(ctx, "Source", { ...props });
  return (
    <figure className="block source" id={figureAnchor(ctx, "Source", { ...props })}>
      <CodeFrame
        code={ex.lines.join("\n")}
        lang={props.lang ?? extLang(props.file)}
        firstLine={ex.startLine}
        caption={<FileLink file={ex.file} at={ex.at} startLine={ex.startLine} endLine={ex.endLine} />}
      />
      {ctx.mode === "manual" && label ? <figcaption className="figure-label label">Figure {label}</figcaption> : null}
    </figure>
  );
}

/** A log or output excerpt kept as proof, collapsed in lesson mode. */
export async function Evidence({ ctx, ...props }: SourceProps & { ctx: BlockContext; summary?: string }) {
  const ex = tryExcerpt(props);
  if (typeof ex === "string") return <Gap what={ex} />;
  const label = figureLabel(ctx, "Evidence", { ...props });
  return (
    <details className="block evidence" id={figureAnchor(ctx, "Evidence", { ...props })} open={ctx.mode === "manual"}>
      <summary>
        <span className="evidence-kicker">Evidence{ctx.mode === "manual" && label ? `, figure ${label}` : ""}</span>
        <span className="evidence-file">{ex.file.split("/").pop()}</span>
      </summary>
      <CodeFrame code={ex.lines.join("\n")} variant="log" firstLine={ex.startLine} caption={<FileLink file={ex.file} at={ex.at} startLine={ex.startLine} endLine={ex.endLine} />} copy={false} />
    </details>
  );
}
