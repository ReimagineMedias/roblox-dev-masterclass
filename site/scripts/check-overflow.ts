import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

/**
 * Horizontal overflow check. Loads every page of the static export
 * (site/out) in Chrome at 390 px wide and fails when the page scrolls
 * sideways. Lesson pages are measured once per step, the way the stepper
 * shows them. For each page that overflows it names the elements that
 * cause it: elements that stick out and that no ancestor clips or scrolls.
 *
 * Needs a build first (`npm run build`) and a Chrome or Chromium. It drives
 * Chrome over the DevTools protocol itself, so no extra package is needed.
 *
 * Usage: tsx scripts/check-overflow.ts [--width=390] [--only=/learn/m5-ui-audio/] [--url=http://localhost:3200]
 *   --only   test only routes that start with this path (with or without the leading slash)
 *   --url    test a running server (dev) instead of serving site/out; routes still come from site/out
 *   CHROME_PATH   the browser to use, when it is not in a standard place
 */
const args = process.argv.slice(2);
const opt = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const WIDTH = Number(opt("width") ?? 390);
// "learn/m5-ui-audio/" works as well as "/learn/m5-ui-audio/" (Git Bash rewrites arguments that start with a slash).
const ONLY = opt("only") ? `/${opt("only")!.replace(/^\/+/, "")}` : undefined;
const REMOTE = opt("url");
const OUT = path.resolve(process.cwd(), "out");

function chromePath(): string {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  const found = candidates.find((c) => c && fs.existsSync(c));
  if (!found) {
    console.error("No Chrome found. Set CHROME_PATH to a Chrome or Chromium executable.");
    process.exit(2);
  }
  return found;
}

// ---------- the pages ----------

function routes(): string[] {
  if (!fs.existsSync(OUT)) {
    console.error("site/out does not exist. Run `npm run build` first.");
    process.exit(2);
  }
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "_next") walk(full);
      } else if (e.name === "index.html") {
        const rel = path.relative(OUT, dir).split(path.sep).join("/");
        found.push(rel ? `/${rel}/` : "/");
      }
    }
  };
  walk(OUT);
  return found.sort().filter((r) => !ONLY || r.startsWith(ONLY));
}

// ---------- a small static server for site/out ----------

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".vtt": "text/vtt",
  ".wasm": "application/wasm",
  ".luau": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

function serve(): Promise<{ base: string; close: () => void }> {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url ?? "/").split("?")[0]!);
    let file = path.join(OUT, url);
    if (!file.startsWith(OUT)) {
      res.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({ base: `http://127.0.0.1:${port}`, close: () => server.close() });
    });
  });
}

// ---------- Chrome over the DevTools protocol ----------

interface Cdp {
  send(method: string, params?: object): Promise<{ result?: { value?: unknown }; exceptionDetails?: unknown }>;
  close(): void;
}

async function launch(): Promise<{ cdp: Cdp; stop: () => void }> {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "beacon-overflow-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const chrome: ChildProcess = spawn(
    chromePath(),
    [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars", "--mute-audio", "about:blank"],
    { stdio: "ignore" },
  );
  let target: { webSocketDebuggerUrl: string } | undefined;
  for (let i = 0; i < 80 && !target; i++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
      target = list.find((t) => t.type === "page");
    } catch {
      // Chrome is still starting.
    }
    if (!target) await new Promise((r) => setTimeout(r, 250));
  }
  if (!target) {
    chrome.kill();
    throw new Error("Chrome did not start.");
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map<number, (m: { result?: never }) => void>();
  ws.addEventListener("message", (m) => {
    const msg = JSON.parse(String(m.data)) as { id?: number; result?: never };
    if (msg.id !== undefined) pending.get(msg.id)?.(msg);
  });
  const cdp: Cdp = {
    send: (method, params = {}) =>
      new Promise((resolve) => {
        const n = ++id;
        pending.set(n, (m) => {
          pending.delete(n);
          resolve((m.result ?? {}) as { result?: { value?: unknown } });
        });
        ws.send(JSON.stringify({ id: n, method, params }));
      }),
    close: () => ws.close(),
  };
  return {
    cdp,
    stop: () => {
      cdp.close();
      chrome.kill();
      try {
        fs.rmSync(profile, { recursive: true, force: true });
      } catch {
        // Chrome may still hold the profile for a moment; it is in the temp folder.
      }
    },
  };
}

/**
 * Runs in the page. Returns the page's scroll width and the elements that
 * make it wider than the window: those sticking out past it that no ancestor
 * clips or scrolls. With `stepId`, shows only that lesson step first.
 */
const MEASURE = `(async (stepId) => {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  let style = document.getElementById("__overflow_step");
  if (!style) { style = document.createElement("style"); style.id = "__overflow_step"; document.head.appendChild(style); }
  style.textContent = stepId
    ? '.lesson-steps [data-step]:not([data-step="' + stepId + '"]){display:none !important}.lesson-steps [data-step="' + stepId + '"]{display:block !important}'
    : "";
  await new Promise((r) => setTimeout(r, 60));
  const root = document.documentElement;
  const W = root.clientWidth;
  const effective = (el) => {
    let right = el.getBoundingClientRect().right;
    for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
      if (getComputedStyle(p).overflowX !== "visible") right = Math.min(right, p.getBoundingClientRect().right);
    }
    return right;
  };
  const culprits = [];
  const label = (el) => {
    const first = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).trim().split(/\s+/)[0];
    return el.tagName.toLowerCase() + (first ? "." + first : "");
  };
  const chain = (el) => { const names = []; for (let p = el; p && p !== document.body && names.length < 4; p = p.parentElement) names.push(label(p)); return names.join(" < "); };
  if (root.scrollWidth > W) {
    for (const el of document.body.querySelectorAll("*")) {
      if (el.offsetParent === null && getComputedStyle(el).position !== "fixed") continue;
      const right = effective(el);
      if (right > W + 1) {
        culprits.push(chain(el) + " (right edge " + Math.round(right) + ")");
        if (culprits.length >= 3) break;
      }
    }
    // Text sticking out of a box (a long word or URL) has no element box of its own: measure the text itself.
    if (culprits.length === 0) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node && culprits.length < 3; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || !node.textContent.trim() || parent.offsetParent === null) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        let right = Math.max(...[...range.getClientRects()].map((r) => r.right), 0);
        for (let p = parent; p && p !== root; p = p.parentElement) {
          if (getComputedStyle(p).overflowX !== "visible") right = Math.min(right, p.getBoundingClientRect().right);
        }
        if (right > W + 1) culprits.push('text "' + node.textContent.trim().slice(0, 28) + '" in ' + chain(parent) + " (right edge " + Math.round(right) + ")");
      }
    }
  }
  return { scrollWidth: root.scrollWidth, width: W, culprits, steps: [...document.querySelectorAll(".lesson-steps [data-step]")].map((s) => s.getAttribute("data-step")) };
})`;

interface Measure {
  scrollWidth: number;
  width: number;
  culprits: string[];
  steps: string[];
}

async function main() {
  const pages = routes();
  const server = REMOTE ? null : await serve();
  const base = REMOTE ?? server!.base;
  const { cdp, stop } = await launch();
  await cdp.send("Page.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: 844, deviceScaleFactor: 1, mobile: false });

  const failures: string[] = [];
  let measured = 0;
  const evaluate = async (stepId?: string) => {
    const r = await cdp.send("Runtime.evaluate", { expression: `${MEASURE}(${JSON.stringify(stepId ?? null)})`, awaitPromise: true, returnByValue: true });
    return r.result?.value as Measure | undefined;
  };

  try {
    for (const route of pages) {
      const url = new URL(route, base).toString();
      // An error page has nothing to overflow, so a failing page must fail the check by itself.
      const status = await fetch(url).then((r) => r.status, () => 0);
      if (status !== 200) {
        failures.push(`${route}  returned HTTP ${status || "no response"}`);
        continue;
      }
      await cdp.send("Page.navigate", { url });
      // Wait for load and for the page to hydrate.
      for (let i = 0; i < 100; i++) {
        const ready = await cdp.send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
        if (ready.result?.value === "complete") break;
        await new Promise((r) => setTimeout(r, 50));
      }
      await new Promise((r) => setTimeout(r, 120));
      const whole = await evaluate();
      if (!whole) {
        failures.push(`${route}  could not be measured`);
        continue;
      }
      measured++;
      const steps = route.startsWith("/learn/") ? whole.steps : [];
      if (whole.scrollWidth > whole.width && steps.length === 0) {
        failures.push(`${route}  ${whole.scrollWidth}px wide in a ${whole.width}px window: ${whole.culprits.join("; ") || "no single element found"}`);
      }
      for (const step of steps) {
        const m = await evaluate(step);
        measured++;
        if (m && m.scrollWidth > m.width) failures.push(`${route}  step "${step}": ${m.scrollWidth}px wide in a ${m.width}px window: ${m.culprits.join("; ") || "no single element found"}`);
      }
    }
  } finally {
    stop();
    server?.close();
  }

  for (const f of failures) console.error(f);
  console.log(`overflow: ${pages.length} pages (${measured} measurements) at ${WIDTH}px, ${failures.length} overflow${failures.length === 1 ? "" : "s"}`);
  process.exit(failures.length ? 1 : 0);
}

void main();
