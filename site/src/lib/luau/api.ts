// Page-side API for the Luau runner.
//
//   import { run } from "@/lib/luau/api";
//   const result = await run('print("hi")');
//
// The worker is created lazily on the first run and reused. Runs are queued, one
// at a time. A run that times out or floods the output gets its worker
// terminated; the next run starts a fresh one.

import type { OutputLine, RunRequest, WorkerMessage } from "./protocol";

export type { OutputLine, Stream } from "./protocol";

export interface RunOptions {
  /** Load roblox-lite.luau (task, Vector3, CFrame, Instance, ...) first. Default true. */
  prelude?: boolean;
  /** Hard wall-clock limit for the script, in ms. Default 3000. */
  timeoutMs?: number;
}

export interface RunError {
  /** Error text without the "main:12: " location prefix. */
  message: string;
  /** 1-based line in the learner's code, or null when unknown. */
  line: number | null;
}

export interface RunResult {
  /** True when the script finished with no error. */
  ok: boolean;
  /** Text of every print and warn call, in order. */
  stdout: string[];
  /** Everything in order, with the stream it came from (print / warn / error). */
  output: OutputLine[];
  /** The first error: compile error, runtime error, timeout or output limit. */
  error?: RunError;
  /** Script run time in ms (excludes loading the wasm). */
  ms: number;
  timedOut: boolean;
  /** The output limit was hit and the script was stopped. */
  truncated: boolean;
}

export interface RunnerConfig {
  /** URL of the folder that holds luau.mjs, luau.wasm and roblox-lite.luau. Default "/luau/". */
  assetBase: string;
  /** Limit for downloading and compiling the wasm (first run only). Default 20000. */
  loadTimeoutMs: number;
}

const config: RunnerConfig = { assetBase: "/luau/", loadTimeoutMs: 20_000 };

/** Change where the assets live, e.g. configureRunner({ assetBase: "/my-base-path/luau/" }). */
export function configureRunner(options: Partial<RunnerConfig>): void {
  Object.assign(config, options);
}

let worker: Worker | null = null;
let queue: Promise<unknown> = Promise.resolve();
let nextId = 1;

function getWorker(): Worker {
  if (!worker) {
    // Bundlers (Next.js, Vite) recognise this exact pattern and emit the worker.
    worker = new Worker(new URL("./runner.worker.ts", import.meta.url), { type: "module" });
  }
  return worker;
}

function killWorker(): void {
  worker?.terminate();
  worker = null;
}

const LOCATION = /^main:(\d+): /;

function toRunError(text: string): RunError {
  const match = LOCATION.exec(text);
  return match ? { message: text.slice(match[0].length), line: Number(match[1]) } : { message: text, line: null };
}

/** Starts the worker and downloads the wasm ahead of the first run (optional). */
export function preload(): Promise<RunResult> {
  return run("", { prelude: true });
}

export function run(code: string, options: RunOptions = {}): Promise<RunResult> {
  const result = queue.then(() => runNow(code, options));
  queue = result.catch(() => undefined);
  return result;
}

function runNow(code: string, options: RunOptions): Promise<RunResult> {
  const timeoutMs = options.timeoutMs ?? 3000;
  const id = nextId++;
  const w = getWorker();
  const output: OutputLine[] = [];
  let error: RunError | undefined;
  let startedAt = 0;

  return new Promise<RunResult>((resolve) => {
    let timer = setTimeout(() => fail("The Luau runner took too long to load.", false), config.loadTimeoutMs);

    function finish(partial: Pick<RunResult, "ms" | "timedOut" | "truncated">, terminate: boolean): void {
      clearTimeout(timer);
      w.removeEventListener("message", onMessage);
      w.removeEventListener("error", onError);
      if (terminate && worker === w) killWorker();
      const stdout = output.filter((l) => l.stream !== "error").map((l) => l.text);
      resolve({ ok: !error, stdout, output, error, ...partial });
    }

    function fail(message: string, timedOut: boolean): void {
      error = { message, line: null };
      output.push({ stream: "error", text: message });
      const ms = startedAt ? performance.now() - startedAt : 0;
      finish({ ms, timedOut, truncated: false }, true);
    }

    function onMessage(event: MessageEvent<WorkerMessage>): void {
      const msg = event.data;
      if (msg.id !== id) return;
      switch (msg.type) {
        case "ready":
          clearTimeout(timer);
          startedAt = performance.now();
          timer = setTimeout(() => fail(`timed out after ${timeoutMs / 1000} s (infinite loop?)`, true), timeoutMs);
          break;
        case "output":
          output.push({ stream: msg.stream, text: msg.text });
          if (msg.stream === "error" && !error) error = toRunError(msg.text);
          break;
        case "done":
          if (msg.limitHit) {
            const text = "Output limit reached; the script was stopped.";
            output.push({ stream: "error", text });
            error ??= { message: text, line: null };
          } else if (msg.status !== 0 && !error) {
            error = { message: "Script failed.", line: null };
          }
          finish({ ms: msg.ms, timedOut: false, truncated: msg.limitHit }, msg.limitHit);
          break;
        case "fatal":
          fail(msg.message, false);
          break;
      }
    }

    function onError(event: ErrorEvent): void {
      fail(`Luau runner crashed: ${event.message || "worker error"}`, false);
    }

    w.addEventListener("message", onMessage);
    w.addEventListener("error", onError);
    const assetBase = new URL(config.assetBase, location.href).href;
    const request: RunRequest = { type: "run", id, code, prelude: options.prelude ?? true, assetBase };
    w.postMessage(request);
  });
}
