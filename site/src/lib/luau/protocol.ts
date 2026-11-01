// Messages between api.ts (page) and runner.worker.ts (Web Worker).
// Type-only module: both sides use `import type`, so nothing is emitted at runtime.

export type Stream = "print" | "warn" | "error";

export interface OutputLine {
  stream: Stream;
  text: string;
}

export interface RunRequest {
  type: "run";
  id: number;
  code: string;
  prelude: boolean;
  /** Absolute URL of the folder holding luau.mjs, luau.wasm and roblox-lite.luau, ending in "/". */
  assetBase: string;
}

export type WorkerMessage =
  /** Wasm and prelude are loaded; the script starts now (the timeout starts here). */
  | { type: "ready"; id: number }
  | { type: "output"; id: number; stream: Stream; text: string }
  /** status 0 = no error. limitHit = output limit reached; the page must terminate the worker. */
  | { type: "done"; id: number; status: number; ms: number; limitHit: boolean }
  /** The runner itself failed (wasm or prelude could not load). */
  | { type: "fatal"; id: number; message: string };
