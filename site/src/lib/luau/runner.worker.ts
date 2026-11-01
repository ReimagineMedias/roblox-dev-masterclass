// Web Worker that runs Luau code with the wasm build of luau-lang/luau.
//
// The worker is synchronous while a script runs, so it cannot stop itself.
// api.ts enforces the hard timeout by terminating the worker; this file only
// streams output and enforces the output limits (it reports "done" with
// limitHit and stops forwarding, and api.ts then terminates the worker).

import type { RunRequest, Stream, WorkerMessage } from "./protocol";

const MAX_OUTPUT_LINES = 1000;
const MAX_OUTPUT_CHARS = 100_000;

const STREAMS: readonly Stream[] = ["print", "warn", "error"];

/** The parts of the Emscripten module (public/luau/luau.mjs) used here. */
interface LuauModule {
  _lr_run(prelude: number, source: number): number;
  _free(ptr: number): void;
  stringToNewUTF8(text: string): number;
}

interface LuauModuleOptions {
  onOutput: (stream: number, text: string) => void;
  locateFile: (path: string) => string;
}

type CreateLuau = (options: LuauModuleOptions) => Promise<LuauModule>;

interface WorkerScope {
  postMessage(message: WorkerMessage): void;
  addEventListener(type: "message", listener: (event: MessageEvent<RunRequest>) => void): void;
}

const scope = self as unknown as WorkerScope;

interface ActiveRun {
  id: number;
  lines: number;
  chars: number;
  stopped: boolean;
  start: number;
}

let active: ActiveRun | null = null;
let loaded: { base: string; module: Promise<LuauModule>; prelude: Promise<string> } | null = null;

function onOutput(stream: number, text: string): void {
  const run = active;
  if (!run || run.stopped) return;
  run.lines += 1;
  run.chars += text.length;
  if (run.lines > MAX_OUTPUT_LINES || run.chars > MAX_OUTPUT_CHARS) {
    run.stopped = true;
    scope.postMessage({ type: "done", id: run.id, status: 1, ms: performance.now() - run.start, limitHit: true });
    return;
  }
  scope.postMessage({ type: "output", id: run.id, stream: STREAMS[stream] ?? "print", text });
}

async function loadModule(base: string): Promise<LuauModule> {
  const url = `${base}luau.mjs`;
  // Loaded at runtime from public/, not bundled.
  const imported = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ /* @vite-ignore */ url)) as {
    default: CreateLuau;
  };
  return imported.default({ onOutput, locateFile: (path) => base + path });
}

async function loadPrelude(base: string): Promise<string> {
  const response = await fetch(`${base}roblox-lite.luau`);
  if (!response.ok) throw new Error(`could not load roblox-lite.luau (HTTP ${response.status})`);
  return response.text();
}

function getAssets(base: string) {
  if (!loaded || loaded.base !== base) {
    loaded = { base, module: loadModule(base), prelude: loadPrelude(base) };
    // Do not cache a failed load.
    const current = loaded;
    Promise.all([current.module, current.prelude]).catch(() => {
      if (loaded === current) loaded = null;
    });
  }
  return loaded;
}

async function handleRun(request: RunRequest): Promise<void> {
  let luau: LuauModule;
  let prelude: string;
  try {
    const assets = getAssets(request.assetBase);
    luau = await assets.module;
    prelude = request.prelude ? await assets.prelude : "";
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    scope.postMessage({ type: "fatal", id: request.id, message: `Luau runner failed to load: ${message}` });
    return;
  }

  const preludePtr = luau.stringToNewUTF8(prelude);
  const codePtr = luau.stringToNewUTF8(request.code);
  const run: ActiveRun = { id: request.id, lines: 0, chars: 0, stopped: false, start: 0 };
  active = run;
  scope.postMessage({ type: "ready", id: request.id });
  run.start = performance.now();
  let status = 1;
  try {
    status = luau._lr_run(preludePtr, codePtr);
  } catch (err) {
    // A wasm trap (should not happen; Luau errors are caught inside lr_run).
    onOutput(2, `internal error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    luau._free(preludePtr);
    luau._free(codePtr);
    active = null;
  }
  if (!run.stopped) {
    scope.postMessage({ type: "done", id: run.id, status, ms: performance.now() - run.start, limitHit: false });
  }
}

scope.addEventListener("message", (event) => {
  if (event.data.type === "run") void handleRun(event.data);
});
