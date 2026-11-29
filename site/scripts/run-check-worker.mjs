import { readFile } from "node:fs/promises";
import { parentPort } from "node:worker_threads";

// Give the browser worker its message port and serve its prelude from disk.
// Emscripten already knows how to load the adjacent WASM file in Node.
if (!parentPort) throw new Error("Expected a worker thread.");
globalThis.self = {
  addEventListener(_type, listener) {
    parentPort.on("message", (data) => listener({ data }));
  },
  postMessage(message) {
    parentPort.postMessage(message);
  },
};
const prelude = new URL("../public/luau/roblox-lite.luau", import.meta.url);
globalThis.fetch = async (url) => {
  if (url !== prelude.href) throw new Error("Unexpected Luau worker asset: " + url);
  return new Response(await readFile(prelude, "utf8"));
};
await import("../src/lib/luau/runner.worker.ts");
