import { KeyValueStore, Scheduler, type StoreResult } from "../core";

/**
 * datastore-race: two servers, one key. Operations placed on each server's lane run in a
 * deterministic event simulation; the result is a list of frames the UI scrubs through.
 */

export const SLOT_SECONDS = 3;
export const SLOTS = 30;
export const LOCK_SECONDS = 45;
export const EARN_COINS = 20;
export const START_COINS = 100;
export const ITEM = "Speed Boost";
const KEY = "player-42";
const SERVERS = ["A", "B"] as const;

export type OpKind = "get" | "set" | "update" | "leave" | "crash" | "retry" | "earn" | "grant";
export const OP_KINDS: OpKind[] = ["get", "set", "update", "leave", "crash", "retry", "earn", "grant"];

export interface Op {
  lane: 0 | 1;
  slot: number;
  kind: OpKind;
  /** For leave: the save used, "set" (default) or "update". */
  arg?: "set" | "update";
}

export interface DsScenario {
  v: 1;
  /** One-way trip to the vault, in ms. */
  latencyMs: number;
  /** DataService-style session lock on load and in UpdateAsync. */
  lock: boolean;
  ops: Op[];
}

export interface DsRecord {
  coins: number;
  items: string[];
  sessionJob: string;
  /** Seconds of simulated time when the lock was taken or last refreshed. */
  sessionAt: number;
}

export interface ServerView {
  name: string;
  alive: boolean;
  loaded: boolean;
  /** False after a load that found someone else's lock: this visit lives in memory only. */
  savable: boolean;
  coins: number;
  items: string[];
  inFlight: number;
}

export type Tone = "info" | "good" | "bad" | "warn";

export interface Frame {
  t: number;
  /** Lane of the event: 0, 1, or "vault". */
  lane: 0 | 1 | "vault";
  text: string;
  tone: Tone;
  servers: [ServerView, ServerView];
  store: DsRecord;
  version: number;
  /** Operations whose slot time has been reached; used to mark ops as done on the lanes. */
  reads: number;
  writes: number;
}

export interface DsOutcome {
  stored: DsRecord;
  expectedCoins: number;
  lostCoins: number;
  /** Coins that were only in a crashed server's memory. */
  crashLostCoins: number;
  /** SetAsync writes that replaced a higher coin count or fewer items. */
  overwrites: number;
  expectedItems: number;
  duplicatedItems: number;
  /** A load or UpdateAsync refused because another server held a fresh lock. */
  lockDenials: number;
  /** A server took a lock that had run past 45 seconds. */
  lockTakeovers: number;
  denialsAfterCrash: number;
  takeoversAfterCrash: number;
  usedSet: boolean;
  usedUpdate: boolean;
  earned: number;
  lanesUsed: number;
}

export interface DsTrace {
  frames: Frame[];
  horizonMs: number;
  outcome: DsOutcome;
}

export const slotMs = (slot: number): number => slot * SLOT_SECONDS * 1000;

const blank = (): DsRecord => ({ coins: START_COINS, items: [], sessionJob: "", sessionAt: 0 });
const cloneRecord = (r: DsRecord): DsRecord => ({ ...r, items: [...r.items] });

interface Server {
  name: string;
  alive: boolean;
  loaded: boolean;
  savable: boolean;
  coins: number;
  items: string[];
  baseCoins: number;
  baseItems: string[];
  inFlight: number;
  last: Request | null;
}

type Request =
  | { kind: "get" }
  | { kind: "set"; coins: number; items: string[]; release: boolean }
  | { kind: "update"; dCoins: number; dItems: string[]; release: boolean };

export function simulate(sc: DsScenario): DsTrace {
  const sched = new Scheduler();
  const store = new KeyValueStore<DsRecord>(sched, { latencyMs: sc.latencyMs }, cloneRecord);
  store.seed(KEY, blank());

  const servers: Server[] = SERVERS.map((name) => ({
    name,
    alive: true,
    loaded: false,
    savable: true,
    coins: 0,
    items: [],
    baseCoins: 0,
    baseItems: [],
    inFlight: 0,
    last: null,
  }));
  const frames: Frame[] = [];
  const crashedWithLock = new Set<string>();
  const out: DsOutcome = {
    stored: blank(),
    expectedCoins: START_COINS,
    lostCoins: 0,
    crashLostCoins: 0,
    overwrites: 0,
    expectedItems: 0,
    duplicatedItems: 0,
    lockDenials: 0,
    lockTakeovers: 0,
    denialsAfterCrash: 0,
    takeoversAfterCrash: 0,
    usedSet: false,
    usedUpdate: false,
    earned: 0,
    lanesUsed: 0,
  };
  let grantedCount = 0;
  const sec = (ms: number) => Math.round(ms / 100) / 10;
  const view = (s: Server): ServerView => ({ name: s.name, alive: s.alive, loaded: s.loaded, savable: s.savable, coins: s.coins, items: [...s.items], inFlight: s.inFlight });
  const snap = (lane: Frame["lane"], tone: Tone, text: string) => {
    const record = store.peek(KEY) ?? blank();
    const a = servers[0];
    const b = servers[1];
    if (!a || !b) return;
    frames.push({ t: sched.now, lane, tone, text, servers: [view(a), view(b)], store: record, version: store.version(KEY), reads: store.stats.reads, writes: store.stats.writes });
  };
  const lockAge = (r: DsRecord) => sched.now - r.sessionAt * 1000;
  const foreignFresh = (r: DsRecord | undefined, me: string) => !!r && r.sessionJob !== "" && r.sessionJob !== me && lockAge(r) < LOCK_SECONDS * 1000;
  const lane = (s: Server): 0 | 1 => (s.name === "A" ? 0 : 1);
  const json = (r: DsRecord) => `{coins ${r.coins}, items ${r.items.length}, sessionJob "${r.sessionJob}"}`;

  const watchLock = (owner: string, at: number) => {
    sched.at(at * 1000 + LOCK_SECONDS * 1000, "lock-expiry", () => {
      const r = store.peek(KEY);
      if (r && r.sessionJob === owner && r.sessionAt === at) snap("vault", "warn", `The lock held by ${owner} is ${LOCK_SECONDS} seconds old and unrenewed: any server may now take it.`);
    });
  };

  const finish = (s: Server, r: StoreResult<DsRecord>, what: string, onOk: (v: DsRecord) => void) => {
    s.inFlight--;
    if (!s.alive) {
      snap(lane(s), "warn", `${what} answered, but server ${s.name} is down and never hears it.`);
      return;
    }
    if (!r.ok) {
      snap(lane(s), "bad", `${what} failed: ${r.error}.`);
      return;
    }
    onOk(r.value ?? blank());
  };

  const adopt = (s: Server, v: DsRecord) => {
    s.coins = v.coins;
    s.items = [...v.items];
    s.baseCoins = v.coins;
    s.baseItems = [...v.items];
  };

  const claim = (s: Server, retry: boolean) => {
    s.inFlight++;
    s.last = { kind: "get" };
    let denied = false;
    let tookExpired = false;
    let owner = "";
    snap(lane(s), "info", `${s.name} ${retry ? "retries " : "calls "}${sc.lock ? "GetAsync to load and take the lock (an UpdateAsync under the hood)" : "GetAsync"}.`);
    const done = (r: StoreResult<DsRecord>) =>
      finish(s, r, "GetAsync", (v) => {
        if (sc.lock && denied) {
          s.loaded = true;
          s.savable = false;
          s.coins = 0;
          s.items = [];
          s.baseCoins = 0;
          s.baseItems = [];
          snap(lane(s), "warn", `${s.name} found ${owner}'s lock, under ${LOCK_SECONDS} seconds old. It keeps this visit in memory only and will not save.`);
          return;
        }
        s.loaded = true;
        s.savable = true;
        adopt(s, v);
        snap(lane(s), "good", `${s.name} loaded ${json(v)}${sc.lock ? " and holds the lock" : ""}${tookExpired ? ` (took ${owner}'s expired lock)` : ""}.`);
      });
    if (!sc.lock) {
      store.get(KEY, done);
      return;
    }
    store.update(
      KEY,
      (old) => {
        const rec = old ?? blank();
        if (foreignFresh(rec, s.name)) {
          denied = true;
          owner = rec.sessionJob;
          out.lockDenials++;
          if (crashedWithLock.has(rec.sessionJob)) out.denialsAfterCrash++;
          return undefined;
        }
        if (rec.sessionJob !== "" && rec.sessionJob !== s.name) {
          tookExpired = true;
          owner = rec.sessionJob;
          out.lockTakeovers++;
          if (crashedWithLock.has(rec.sessionJob)) out.takeoversAfterCrash++;
        }
        watchLock(s.name, sec(sched.now));
        return { ...rec, sessionJob: s.name, sessionAt: sec(sched.now) };
      },
      done,
    );
  };

  const sendSet = (s: Server, req: Extract<Request, { kind: "set" }>, retry: boolean) => {
    s.inFlight++;
    out.usedSet = true;
    snap(lane(s), "info", `${s.name} ${retry ? "retries " : "calls "}SetAsync with coins ${req.coins}, items ${req.items.length}${req.release ? ", releasing the lock" : ""}.`);
    const holds = sc.lock && !req.release;
    const takenAt = sec(sched.now + sc.latencyMs);
    const record: DsRecord = { coins: req.coins, items: [...req.items], sessionJob: holds ? s.name : "", sessionAt: holds ? takenAt : 0 };
    if (holds) watchLock(s.name, takenAt);
    store.set(KEY, record, (r) => finish(s, r, "SetAsync", (v) => {
      s.baseCoins = req.coins;
      s.baseItems = [...req.items];
      snap(lane(s), "good", `SetAsync from ${s.name} answered: the vault now holds ${json(v)}.`);
    }));
  };

  const sendUpdate = (s: Server, req: Extract<Request, { kind: "update" }>, retry: boolean) => {
    s.inFlight++;
    out.usedUpdate = true;
    snap(lane(s), "info", `${s.name} ${retry ? "retries " : "calls "}UpdateAsync: the callback adds ${req.dCoins} coins and ${req.dItems.length} items to whatever the vault holds${req.release ? " and releases the lock" : ""}.`);
    let refused = "";
    let seen: DsRecord | undefined;
    store.update(
      KEY,
      (old) => {
        const rec = old ?? blank();
        seen = rec;
        if (sc.lock && foreignFresh(rec, s.name)) {
          refused = rec.sessionJob;
          out.lockDenials++;
          if (crashedWithLock.has(rec.sessionJob)) out.denialsAfterCrash++;
          return undefined;
        }
        const next: DsRecord = { coins: rec.coins + req.dCoins, items: [...rec.items, ...req.dItems], sessionJob: rec.sessionJob, sessionAt: rec.sessionAt };
        if (sc.lock) {
          if (rec.sessionJob !== "" && rec.sessionJob !== s.name) {
            out.lockTakeovers++;
            if (crashedWithLock.has(rec.sessionJob)) out.takeoversAfterCrash++;
          }
          next.sessionJob = req.release ? "" : s.name;
          next.sessionAt = req.release ? 0 : sec(sched.now);
          if (!req.release) watchLock(s.name, next.sessionAt);
        }
        return next;
      },
      (r) =>
        finish(s, r, "UpdateAsync", (v) => {
          if (r.ok && !r.wrote) {
            snap(lane(s), "warn", `UpdateAsync from ${s.name}: the callback saw ${refused}'s fresh lock and returned nil. Nothing was written.`);
            return;
          }
          s.coins = v.coins;
          s.items = [...v.items];
          s.baseCoins = v.coins;
          s.baseItems = [...v.items];
          snap(lane(s), "good", `UpdateAsync from ${s.name} answered: the callback saw coins ${seen?.coins ?? "?"} and wrote ${json(v)}.`);
        }),
    );
  };

  const run = (s: Server, op: Op) => {
    const label = `${s.name} at ${sec(sched.now)} s`;
    if (!s.alive && op.kind !== "crash") {
      snap(lane(s), "warn", `${label}: server ${s.name} is down, so ${op.kind} did nothing.`);
      return;
    }
    switch (op.kind) {
      case "get":
        claim(s, false);
        return;
      case "earn":
        if (!s.loaded) return snap(lane(s), "warn", `${label}: no profile is loaded, so there is nothing to add coins to.`);
        s.coins += EARN_COINS;
        out.expectedCoins += EARN_COINS;
        out.earned += EARN_COINS;
        snap(lane(s), "info", `${s.name}: the player earns ${EARN_COINS} coins. Server memory says ${s.coins}; the vault does not know.`);
        return;
      case "grant":
        if (!s.loaded) return snap(lane(s), "warn", `${label}: no profile is loaded, so there is nothing to give.`);
        s.items.push(ITEM);
        grantedCount++;
        snap(lane(s), "info", `${s.name}: the player gets a ${ITEM} (in memory only).`);
        return;
      case "set": {
        if (!s.loaded) return snap(lane(s), "warn", `${label}: nothing is loaded, so SetAsync has nothing to write.`);
        if (sc.lock && !s.savable) return snap(lane(s), "warn", `${label}: this visit is not savable (the load found a lock), so ${s.name} skips the save.`);
        const req: Extract<Request, { kind: "set" }> = { kind: "set", coins: s.coins, items: [...s.items], release: false };
        s.last = req;
        sendSet(s, req, false);
        return;
      }
      case "update": {
        if (!s.loaded) return snap(lane(s), "warn", `${label}: nothing is loaded, so UpdateAsync has nothing to add.`);
        const req: Extract<Request, { kind: "update" }> = {
          kind: "update",
          dCoins: s.coins - s.baseCoins,
          dItems: s.items.slice(s.baseItems.length),
          release: false,
        };
        s.baseCoins = s.coins;
        s.baseItems = [...s.items];
        s.last = req;
        sendUpdate(s, req, false);
        return;
      }
      case "leave": {
        if (!s.loaded) return snap(lane(s), "warn", `${label}: the player leaves, but nothing was loaded.`);
        const bySet = op.arg !== "update";
        snap(lane(s), "info", `${s.name}: the player leaves. The server saves with ${bySet ? "SetAsync" : "UpdateAsync"}.`);
        const wasSavable = !sc.lock || s.savable;
        if (wasSavable) {
          if (bySet) {
            const req: Extract<Request, { kind: "set" }> = { kind: "set", coins: s.coins, items: [...s.items], release: true };
            s.last = req;
            sendSet(s, req, false);
          } else {
            const req: Extract<Request, { kind: "update" }> = {
              kind: "update",
              dCoins: s.coins - s.baseCoins,
              dItems: s.items.slice(s.baseItems.length),
              release: true,
            };
            s.last = req;
            sendUpdate(s, req, false);
          }
        } else {
          snap(lane(s), "warn", `${s.name} is not savable, so the leave saves nothing.`);
        }
        s.loaded = false;
        s.coins = 0;
        s.items = [];
        return;
      }
      case "crash": {
        if (!s.alive) return;
        const held = store.peek(KEY)?.sessionJob === s.name;
        const lostNow = s.loaded && s.savable ? Math.max(0, s.coins - s.baseCoins) : 0;
        out.crashLostCoins += lostNow;
        if (held) crashedWithLock.add(s.name);
        s.alive = false;
        s.loaded = false;
        s.coins = 0;
        s.items = [];
        snap(lane(s), "bad", `${s.name} crashes. Its memory is gone${lostNow ? `, including ${lostNow} unsaved coins` : ""}${held ? `, and its lock stays in the vault until it expires` : ""}.`);
        return;
      }
      case "retry": {
        const last = s.last;
        if (!last) return snap(lane(s), "warn", `${label}: there is nothing to retry yet.`);
        if (last.kind === "get") claim(s, true);
        else if (last.kind === "set") sendSet(s, last, true);
        else sendUpdate(s, last, true);
        return;
      }
    }
  };

  for (const op of sc.ops) {
    const s = servers[op.lane];
    if (!s) continue;
    sched.at(slotMs(op.slot), `op:${op.kind}`, () => run(s, op));
  }

  // Track overwrites: compare the vault before and after every write the instant it lands.
  let lastVersion = store.version(KEY);
  let lastRecord = store.peek(KEY) ?? blank();
  const watcher = () => {
    const v = store.version(KEY);
    if (v !== lastVersion) {
      const rec = store.peek(KEY) ?? blank();
      if (rec.coins < lastRecord.coins || rec.items.length < lastRecord.items.length) {
        out.overwrites++;
        snap("vault", "bad", `A write replaced ${rec.coins < lastRecord.coins ? `coins ${lastRecord.coins} with ${rec.coins}` : `${lastRecord.items.length} items with ${rec.items.length}`}: the last write won.`);
      } else {
        snap("vault", "info", `The vault now holds ${json(rec)} (version ${v}).`);
      }
      lastVersion = v;
      lastRecord = rec;
    }
  };

  // Drive the clock event by event so the watcher sees every vault change.
  const endOfOps = Math.max(0, ...sc.ops.map((o) => slotMs(o.slot)));
  const limit = endOfOps + sc.latencyMs * 4 + 2000 + LOCK_SECONDS * 1000;
  while (sched.pending > 0 && (sched.nextAt ?? Infinity) <= limit) {
    sched.runUntil(sched.nextAt ?? limit);
    watcher();
  }

  const final = store.peek(KEY) ?? blank();
  out.stored = final;
  out.lostCoins = Math.max(0, out.expectedCoins - final.coins);
  out.expectedItems = grantedCount;
  out.duplicatedItems = Math.max(0, final.items.length - grantedCount);
  out.lanesUsed = new Set(sc.ops.map((o) => o.lane)).size;
  const horizonMs = Math.max(frames.at(-1)?.t ?? 0, endOfOps + sc.latencyMs * 2, 10000);
  return { frames, horizonMs, outcome: out };
}

/** The verdict lines under the timeline. */
export function verdict(o: DsOutcome): Array<{ tone: Tone; text: string }> {
  const lines: Array<{ tone: Tone; text: string }> = [];
  lines.push({ tone: "info", text: `The vault ends with ${o.stored.coins} coins and ${o.stored.items.length} item${o.stored.items.length === 1 ? "" : "s"}. The player earned up to ${o.expectedCoins}.` });
  if (o.lostCoins > 0) lines.push({ tone: "bad", text: `${o.lostCoins} coins were lost${o.overwrites > 0 ? " by an overwrite: the last write won" : o.crashLostCoins > 0 ? " in a crash before they were saved" : " because they were never saved"}.` });
  else if (o.earned > 0) lines.push({ tone: "good", text: "No coins were lost." });
  if (o.duplicatedItems > 0) lines.push({ tone: "bad", text: `${o.duplicatedItems} item${o.duplicatedItems === 1 ? " was" : "s were"} duplicated: a request was applied twice.` });
  if (o.lockDenials > 0) lines.push({ tone: "good", text: `The session lock stopped ${o.lockDenials} request${o.lockDenials === 1 ? "" : "s"}.` });
  if (o.lockTakeovers > 0) lines.push({ tone: "warn", text: `A server took a lock that was ${LOCK_SECONDS} seconds old or more.` });
  return lines;
}

/** Missions from the lesson, judged on one finished run. */
export interface Missions {
  lost: boolean;
  fixed: boolean;
  brokeLock: boolean;
  crashTiming: boolean;
  duplicated: boolean;
}

export function missions(o: DsOutcome): Missions {
  return {
    lost: o.overwrites > 0 && o.lostCoins > 0 && o.usedSet,
    fixed: o.usedUpdate && o.lockDenials > 0 && o.earned > 0 && o.lostCoins === 0 && o.lanesUsed === 2,
    brokeLock: o.lockTakeovers > 0 && o.lostCoins > 0,
    crashTiming: o.denialsAfterCrash > 0 && o.takeoversAfterCrash > 0,
    duplicated: o.duplicatedItems > 0,
  };
}

export const PRESETS: Record<string, { label: string; scenario: DsScenario; goal: keyof Missions | "default"; text: string }> = {
  "lose-a-coin": {
    label: "Lose a coin",
    goal: "default",
    text: "Two servers, no lock, SetAsync everywhere: B saves a stale copy over A's coins.",
    scenario: {
      v: 1,
      latencyMs: 1000,
      lock: false,
      ops: [
        { lane: 0, slot: 0, kind: "get" },
        { lane: 0, slot: 2, kind: "earn" },
        { lane: 0, slot: 4, kind: "set" },
        { lane: 1, slot: 1, kind: "get" },
        { lane: 1, slot: 6, kind: "set" },
      ],
    },
  },
  fix: {
    label: "Fix it",
    goal: "fixed",
    text: "The same race. Turn the session lock on and replace the SetAsync saves with UpdateAsync.",
    scenario: {
      v: 1,
      latencyMs: 1000,
      lock: false,
      ops: [
        { lane: 0, slot: 0, kind: "get" },
        { lane: 0, slot: 2, kind: "earn" },
        { lane: 0, slot: 4, kind: "set" },
        { lane: 1, slot: 1, kind: "get" },
        { lane: 1, slot: 6, kind: "set" },
      ],
    },
  },
  "break-the-lock": {
    label: "Break the lock",
    goal: "brokeLock",
    text: "Server A holds the lock but never renews it. After 45 seconds B takes it, and A's late blind write wipes B's coins.",
    scenario: {
      v: 1,
      latencyMs: 1000,
      lock: true,
      ops: [
        { lane: 0, slot: 0, kind: "get" },
        { lane: 0, slot: 2, kind: "earn" },
        { lane: 1, slot: 16, kind: "get" },
        { lane: 1, slot: 17, kind: "earn" },
        { lane: 1, slot: 18, kind: "update" },
        { lane: 0, slot: 20, kind: "set" },
      ],
    },
  },
  "crash-timing": {
    label: "Crash timing",
    goal: "crashTiming",
    text: "A crashes holding the lock. B asks too early and is refused, then asks after 45 seconds and gets in.",
    scenario: {
      v: 1,
      latencyMs: 1000,
      lock: true,
      ops: [
        { lane: 0, slot: 0, kind: "get" },
        { lane: 0, slot: 2, kind: "earn" },
        { lane: 0, slot: 3, kind: "crash" },
        { lane: 1, slot: 5, kind: "get" },
        { lane: 1, slot: 16, kind: "get" },
      ],
    },
  },
  duplicate: {
    label: "Duplicate an item",
    goal: "duplicated",
    text: "A timed-out UpdateAsync is retried while the first one still lands, so the item is added twice.",
    scenario: {
      v: 1,
      latencyMs: 1000,
      lock: false,
      ops: [
        { lane: 0, slot: 0, kind: "get" },
        { lane: 0, slot: 2, kind: "grant" },
        { lane: 0, slot: 4, kind: "update" },
        { lane: 0, slot: 5, kind: "retry" },
      ],
    },
  },
  empty: {
    label: "Empty",
    goal: "default",
    text: "Two empty lanes.",
    scenario: { v: 1, latencyMs: 1000, lock: false, ops: [] },
  },
};

/** Check the shape of a decoded scenario (from a URL hash) and clamp it into range. */
export function sanitize(raw: unknown): DsScenario | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !Array.isArray(r.ops)) return null;
  const ops: Op[] = [];
  const taken = new Set<string>();
  for (const o of r.ops.slice(0, 64)) {
    if (typeof o !== "object" || o === null) continue;
    const c = o as Record<string, unknown>;
    const kind = OP_KINDS.find((k) => k === c.kind);
    const lane = c.lane === 1 ? 1 : c.lane === 0 ? 0 : null;
    const slot = typeof c.slot === "number" ? Math.round(c.slot) : -1;
    if (!kind || lane === null || slot < 0 || slot >= SLOTS || taken.has(`${lane}:${slot}`)) continue;
    taken.add(`${lane}:${slot}`);
    ops.push({ lane, slot, kind, ...(kind === "leave" && c.arg === "update" ? { arg: "update" as const } : {}) });
  }
  const latency = typeof r.latencyMs === "number" ? Math.min(3000, Math.max(250, Math.round(r.latencyMs / 250) * 250)) : 1000;
  return { v: 1, latencyMs: latency, lock: r.lock === true, ops };
}
