import { Worker as NodeWorker } from "node:worker_threads";
import { configureRunner } from "../src/lib/luau/api";
import type { RunRequest, WorkerMessage } from "../src/lib/luau/protocol";

class LuauWorker extends EventTarget {
  private readonly worker = new NodeWorker(new URL("./run-check-worker.mjs", import.meta.url), { execArgv: ["--import", "tsx"] });

  constructor() {
    super();
    this.worker.on("message", (data: WorkerMessage) => this.dispatchEvent(new MessageEvent("message", { data })));
    this.worker.on("error", (error) => {
      const message = error instanceof Error ? error.message : String(error);
      this.dispatchEvent(Object.assign(new Event("error"), { message }));
    });
    // The site's load and run timers keep Node alive while a request is pending.
    this.worker.unref();
  }

  postMessage(request: RunRequest): void {
    this.worker.postMessage(request);
  }

  terminate(): void {
    void this.worker.terminate();
  }
}

export function configureNodeLuau(): void {
  // This CLI owns the Node process. Keep the browser shims out of site code.
  Object.defineProperties(globalThis, {
    Worker: { value: LuauWorker, configurable: true },
    location: { value: new URL("../public/", import.meta.url), configurable: true },
  });
  configureRunner({ assetBase: "./luau/" });
}
