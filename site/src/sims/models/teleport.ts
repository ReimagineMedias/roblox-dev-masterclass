import { KeyValueStore, PlaceDirectory, Scheduler, hexId, mulberry32, type StoreResult } from "../core";

/**
 * teleport-flow: two lobby servers and a yard place. Players enter, queue, are sent to a reserved
 * yard server with TeleportData, arrive and re-read their profile. A scripted list of steps
 * drives a deterministic run; the result is a list of frames the UI scrubs through.
 */

export const PLAYERS = ["Ada", "Bo", "Cy", "Di", "Eli", "Fay"] as const;
export type PlayerName = (typeof PLAYERS)[number];
const COINS: Record<PlayerName, number> = { Ada: 120, Bo: 85, Cy: 240, Di: 60, Eli: 15, Fay: 300 };
export const GROUP = 4;
export const LOCK_SECONDS = 45;
const TRAVEL_MS = 1500;
const STORE_MS = 400;
const LOAD_RETRY_MS = 3000;
const LOAD_TRIES = 3;
export const LOBBIES = ["Lobby 1", "Lobby 2"] as const;
export const MAX_AT = 60;

export type StepKind = "enter" | "queue" | "start" | "fail" | "leave" | "retry";
export const STEP_KINDS: StepKind[] = ["enter", "queue", "start", "fail", "leave", "retry"];
export type FailKind = "Flooded" | "Failure";

export interface Step {
  /** Whole seconds of simulated time. */
  at: number;
  kind: StepKind;
  player?: PlayerName;
  /** For enter: 0 or 1, the lobby server. */
  server?: 0 | 1;
  /** For fail: the result forced on the player's next teleport. */
  arg?: FailKind;
}

export interface TpScenario {
  v: 1;
  /** How many players the reserved yard server holds. */
  capacity: number;
  /** The lobby saves each profile and releases its lock before teleporting. */
  saveFirst: boolean;
  /** TeleportData is attached to the teleport. */
  sendData: boolean;
  steps: Step[];
}

export type Phase = "away" | "loading" | "lobby" | "queued" | "sending" | "failed" | "yard" | "ready" | "gone";

export interface PlayerView {
  name: PlayerName;
  phase: Phase;
  /** Server label: "Lobby 1", "Yard 7f3c" or empty. */
  where: string;
  coins: number | null;
  code: string | null;
  /** Whether the yard saw TeleportData on arrival; null before arrival. */
  data: boolean | null;
  attempts: number;
  failure: string | null;
}

export interface YardView {
  code: string;
  capacity: number;
  players: string[];
  ready: string[];
}

export type Tone = "info" | "good" | "bad" | "warn";

export interface Frame {
  t: number;
  text: string;
  tone: Tone;
  players: PlayerView[];
  lobbies: [string[], string[]];
  queue: string[];
  yards: YardView[];
}

export interface TpOutcome {
  /** Largest number of players ready (profile loaded) in one yard server, and whether they all carried data. */
  bestYard: { code: string; ready: number; withData: number } | null;
  failures: Array<{ player: string; kind: string }>;
  fullSeen: boolean;
  leftMidFlight: number;
  retrySucceeded: number;
  noDataArrivals: number;
  profileGaveUp: number;
}

export interface TpTrace {
  frames: Frame[];
  horizonMs: number;
  outcome: TpOutcome;
}

interface Profile {
  coins: number;
  sessionJob: string;
  sessionAt: number;
}

interface P {
  name: PlayerName;
  phase: Phase;
  server: string;
  lobby: 0 | 1;
  coins: number | null;
  code: string | null;
  data: boolean | null;
  attempts: number;
  failure: string | null;
  armed: FailKind | null;
}

export function simulate(sc: TpScenario): TpTrace {
  const sched = new Scheduler();
  const rng = mulberry32(11);
  const dir = new PlaceDirectory(sched, TRAVEL_MS, sc.capacity);
  dir.addPlace({ id: "lobby", name: "Lobby" });
  dir.addPlace({ id: "yard", name: "Yard" });
  const lobbyIds = LOBBIES.map((_, i) => dir.start("lobby", 50, `lobby-${i + 1}`).id);
  const store = new KeyValueStore<Profile>(sched, { latencyMs: STORE_MS }, (v) => ({ ...v }));
  for (const n of PLAYERS) store.seed(n, { coins: COINS[n], sessionJob: "", sessionAt: 0 });

  const ps = new Map<PlayerName, P>(PLAYERS.map((n) => [n, { name: n, phase: "away", server: "", lobby: 0, coins: null, code: null, data: null, attempts: 0, failure: null, armed: null }]));
  const queue: PlayerName[] = [];
  const frames: Frame[] = [];
  const out: TpOutcome = { bestYard: null, failures: [], fullSeen: false, leftMidFlight: 0, retrySucceeded: 0, noDataArrivals: 0, profileGaveUp: 0 };
  const label = (serverId: string) => {
    const li = lobbyIds.indexOf(serverId);
    if (li >= 0) return LOBBIES[li] ?? serverId;
    const s = dir.server(serverId);
    return s?.reserved ? `Yard ${s.reserved}` : serverId;
  };
  const sec = (ms: number) => Math.round(ms / 100) / 10;
  const player = (n: PlayerName): P => ps.get(n) as P;

  const yards = (): YardView[] =>
    dir.allServers()
      .filter((s) => s.placeId === "yard")
      .map((s) => ({ code: s.reserved ?? s.id, capacity: s.capacity, players: [...s.players], ready: s.players.filter((n) => player(n as PlayerName).phase === "ready") }));
  const snap = (tone: Tone, text: string) => {
    frames.push({
      t: sched.now,
      tone,
      text,
      players: PLAYERS.map((n) => {
        const p = player(n);
        return { name: n, phase: p.phase, where: p.server ? label(p.server) : "", coins: p.coins, code: p.code, data: p.data, attempts: p.attempts, failure: p.failure };
      }),
      lobbies: [dir.server(lobbyIds[0] ?? "")?.players.slice() ?? [], dir.server(lobbyIds[1] ?? "")?.players.slice() ?? []],
      queue: [...queue],
      yards: yards(),
    });
  };
  const unqueue = (n: PlayerName) => {
    const i = queue.indexOf(n);
    if (i >= 0) queue.splice(i, 1);
  };

  const claim = (p: P, serverId: string, tries: number, onLoaded: () => void) => {
    store.update(
      p.name,
      (old) => {
        const rec = old ?? { coins: 0, sessionJob: "", sessionAt: 0 };
        const fresh = rec.sessionJob !== "" && rec.sessionJob !== serverId && sched.now - rec.sessionAt * 1000 < LOCK_SECONDS * 1000;
        if (fresh) return undefined;
        return { ...rec, sessionJob: serverId, sessionAt: sec(sched.now) };
      },
      (r: StoreResult<Profile>) => {
        if (p.phase === "gone") return;
        if (!r.ok) {
          snap("bad", `${label(serverId)} could not read ${p.name}'s profile: ${r.error}.`);
          return;
        }
        if (r.wrote) {
          p.coins = r.value?.coins ?? 0;
          onLoaded();
          return;
        }
        if (tries < LOAD_TRIES) {
          snap("warn", `${label(serverId)} found ${r.value?.sessionJob} still holding ${p.name}'s lock. It waits ${LOAD_RETRY_MS / 1000} s and asks again (try ${tries + 1} of ${LOAD_TRIES}).`);
          sched.after(LOAD_RETRY_MS, "load-retry", () => claim(p, serverId, tries + 1, onLoaded));
          return;
        }
        out.profileGaveUp++;
        p.phase = "gone";
        const s = dir.server(serverId);
        if (s) dir.leave(s.id, p.name);
        snap("bad", `${label(serverId)} gave up loading ${p.name}'s profile: the lobby never released the lock. ${p.name} is kicked.`);
      },
    );
  };

  const attempt = (p: P, retry: boolean) => {
    const from = p.server;
    const code = p.code;
    if (!code) return;
    p.phase = "sending";
    p.attempts++;
    p.failure = null;
    const inject = p.armed ?? undefined;
    p.armed = null;
    snap("info", `${label(from)} calls TeleportAsync for ${p.name}${retry ? " again" : ""}: place Yard, ReservedServerId ${code}${sc.sendData ? `, TeleportData { matchId = "${code}", size = ${GROUP} }` : ", no TeleportData"}.`);
    dir.teleport(
      { player: p.name, from, placeId: "yard", reservedServerId: code, data: sc.sendData ? { matchId: code, size: GROUP } : undefined, inject },
      (r) => {
        if (!r.ok) {
          if (r.failure === "PlayerLeft") {
            out.leftMidFlight++;
            p.phase = "gone";
            p.server = "";
            unqueue(p.name);
            snap("warn", `${p.name} left while the teleport was in flight. The teleport is cancelled; the rest of the group goes on without them.`);
            return;
          }
          p.phase = "failed";
          p.failure = r.failure;
          out.failures.push({ player: p.name, kind: r.failure });
          if (r.failure === "Full") out.fullSeen = true;
          const advice =
            r.failure === "Full"
              ? "The reserved server is full. Do not retry blindly: report it, or send the player to another server."
              : r.failure === "Flooded"
                ? "Too many teleports at once. Wait longer (the sample waits 15 s), then retry."
                : "A transient failure. Wait about a second, then retry.";
          snap("bad", `TeleportInitFailed for ${p.name}: ${r.failure}. ${p.name} is still in ${label(from)}. ${advice}`);
          return;
        }
        if (retry) out.retrySucceeded++;
        p.phase = "yard";
        p.server = r.server.id;
        p.data = r.data !== undefined;
        if (!p.data) out.noDataArrivals++;
        snap(p.data ? "good" : "warn", `${p.name} arrives in ${label(r.server.id)}. GetJoinData().TeleportData is ${p.data ? `{ matchId = "${code}", size = ${GROUP} }` : "nil: the data did not travel"}. The server now re-reads ${p.name}'s profile.`);
        claim(p, r.server.id, 1, () => {
          p.phase = "ready";
          snap("good", `${label(r.server.id)} loaded ${p.name}'s profile from the DataStore: ${p.coins} coins. Teleport data was a hint, the profile is the truth.`);
        });
      },
    );
  };

  const send = (p: P) => {
    const from = p.server;
    p.phase = "sending";
    if (!sc.saveFirst) {
      attempt(p, false);
      return;
    }
    snap("info", `${label(from)} saves ${p.name} and ends their session (releases the lock) before the teleport.`);
    store.update(
      p.name,
      (old) => (old ? { ...old, sessionJob: "", sessionAt: 0 } : old),
      () => {
        if (p.phase === "gone") return;
        attempt(p, false);
      },
    );
  };

  const run = (s: Step) => {
    const p = s.player ? player(s.player) : undefined;
    switch (s.kind) {
      case "enter": {
        if (!p || p.phase !== "away") return snap("warn", `${p?.name ?? "A player"} is already in the game; entering again does nothing.`);
        const lobby = s.server === 1 ? 1 : 0;
        const id = lobbyIds[lobby] ?? "";
        p.lobby = lobby;
        p.server = id;
        p.phase = "loading";
        dir.enter(id, p.name);
        snap("info", `${p.name} joins ${label(id)}. The server loads the profile and takes the lock.`);
        claim(p, id, LOAD_TRIES, () => {
          p.phase = "lobby";
          snap("good", `${label(id)} loaded ${p.name}'s profile: ${p.coins} coins.`);
        });
        return;
      }
      case "queue": {
        if (!p || p.phase !== "lobby") return snap("warn", `${p?.name ?? "A player"} is not ready to queue (they must be in a lobby with a loaded profile).`);
        p.phase = "queued";
        queue.push(p.name);
        snap("info", `${p.name} steps on the pad. Queue: ${queue.join(", ")}.`);
        return;
      }
      case "start": {
        if (queue.length < GROUP) return snap("warn", `Start pressed with ${queue.length} of ${GROUP} players queued. The matcher waits.`);
        const group = queue.splice(0, GROUP).map(player);
        const code = `RS-${hexId(rng)}`;
        for (const m of group) m.code = code;
        snap("info", `The matcher forms a group of ${GROUP} (${group.map((m) => m.name).join(", ")}) and picks ReservedServerId ${code}. Each lobby server teleports only its own players.`);
        for (const m of group) send(m);
        return;
      }
      case "fail": {
        if (!p) return;
        if (p.phase === "yard" || p.phase === "ready" || p.phase === "gone") return snap("warn", `${p.name} has no teleport left to fail.`);
        p.armed = s.arg ?? "Flooded";
        snap("warn", `The network will fail ${p.name}'s next teleport with ${p.armed}.`);
        return;
      }
      case "leave": {
        if (!p || p.phase === "away" || p.phase === "gone") return snap("warn", `${p?.name ?? "A player"} is not in the game.`);
        const was = p.phase;
        if (was === "sending") dir.cancel(p.name);
        unqueue(p.name);
        if (p.server) dir.leave(p.server, p.name);
        if (was !== "sending") {
          p.phase = "gone";
          p.server = "";
        }
        snap("warn", `${p.name} leaves${was === "sending" ? " in the middle of a teleport" : ""}.`);
        return;
      }
      case "retry": {
        if (!p || p.phase !== "failed") return snap("warn", `${p?.name ?? "A player"} has no failed teleport to retry.`);
        attempt(p, true);
        return;
      }
    }
  };

  const ordered = sc.steps.map((s, i) => ({ s, i })).sort((a, b) => a.s.at - b.s.at || a.i - b.i);
  for (const { s } of ordered) sched.at(s.at * 1000, `step:${s.kind}`, () => run(s));
  const last = Math.max(0, ...sc.steps.map((s) => s.at * 1000));
  sched.runUntil(last + 20000 + LOCK_SECONDS * 1000);

  for (const y of yards()) {
    const withData = y.ready.filter((n) => player(n as PlayerName).data).length;
    if (!out.bestYard || y.ready.length > out.bestYard.ready) out.bestYard = { code: y.code, ready: y.ready.length, withData };
  }
  const horizonMs = Math.max(frames.at(-1)?.t ?? 0, last + 5000, 10000);
  return { frames, horizonMs, outcome: out };
}

export function missionDone(kind: "default" | "full" | "leaver" | "data", o: TpOutcome): boolean {
  const together = (o.bestYard?.ready ?? 0) >= GROUP;
  switch (kind) {
    case "default":
      return together && o.failures.length >= 1 && o.retrySucceeded >= 1;
    case "full":
      // The refusal itself happens in an earlier run; the component remembers it.
      return together;
    case "leaver":
      return o.leftMidFlight >= 1 && (o.bestYard?.ready ?? 0) >= GROUP - 1;
    case "data":
      return together && (o.bestYard?.withData ?? 0) >= GROUP && o.noDataArrivals === 0;
  }
}

const BASE: Step[] = [
  { at: 0, kind: "enter", player: "Ada", server: 0 },
  { at: 1, kind: "enter", player: "Bo", server: 0 },
  { at: 2, kind: "enter", player: "Cy", server: 1 },
  { at: 3, kind: "enter", player: "Di", server: 1 },
  { at: 4, kind: "queue", player: "Ada" },
  { at: 5, kind: "queue", player: "Bo" },
  { at: 6, kind: "queue", player: "Cy" },
  { at: 7, kind: "queue", player: "Di" },
  { at: 10, kind: "start" },
];

export const PRESETS: Record<string, { label: string; text: string; goal: "default" | "full" | "leaver" | "data"; scenario: TpScenario }> = {
  start: {
    label: "Clean teleport",
    text: "Four players, two lobbies, nothing goes wrong. Add a failure and a retry.",
    goal: "default",
    scenario: { v: 1, capacity: 4, saveFirst: true, sendData: true, steps: BASE },
  },
  retry: {
    label: "Failure and retry",
    text: "Di's teleport is flooded; the retry puts Di in the same yard server.",
    goal: "default",
    scenario: {
      v: 1,
      capacity: 4,
      saveFirst: true,
      sendData: true,
      steps: [...BASE, { at: 8, kind: "fail", player: "Di", arg: "Flooded" }, { at: 16, kind: "retry", player: "Di" }],
    },
  },
  full: {
    label: "Full server",
    text: "The yard holds 3, so the fourth player is refused. Run it, then raise the yard size and run again.",
    goal: "full",
    scenario: { v: 1, capacity: 3, saveFirst: true, sendData: true, steps: [...BASE, { at: 18, kind: "retry", player: "Di" }] },
  },
  leaver: {
    label: "Player leaves mid-teleport",
    text: "Di leaves while the teleport is in the air. The other three still land together.",
    goal: "leaver",
    scenario: { v: 1, capacity: 4, saveFirst: true, sendData: true, steps: [...BASE, { at: 11, kind: "leave", player: "Di" }] },
  },
  "no-data": {
    label: "Data not carried",
    text: "The lobby forgot TeleportData. Switch it on and run again.",
    goal: "data",
    scenario: { v: 1, capacity: 4, saveFirst: true, sendData: false, steps: BASE },
  },
};

/** Check the shape of a decoded scenario (from a URL hash) and clamp it into range. */
export function sanitize(raw: unknown): TpScenario | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !Array.isArray(r.steps)) return null;
  const steps: Step[] = [];
  for (const o of r.steps.slice(0, 48)) {
    if (typeof o !== "object" || o === null) continue;
    const c = o as Record<string, unknown>;
    const kind = STEP_KINDS.find((k) => k === c.kind);
    const at = typeof c.at === "number" ? Math.min(MAX_AT, Math.max(0, Math.round(c.at))) : null;
    if (!kind || at === null) continue;
    const who = PLAYERS.find((n) => n === c.player);
    if (kind !== "start" && !who) continue;
    steps.push({
      at,
      kind,
      ...(kind !== "start" && who ? { player: who } : {}),
      ...(kind === "enter" ? { server: c.server === 1 ? (1 as const) : (0 as const) } : {}),
      ...(kind === "fail" ? { arg: c.arg === "Failure" ? ("Failure" as const) : ("Flooded" as const) } : {}),
    });
  }
  const capacity = typeof r.capacity === "number" ? Math.min(6, Math.max(1, Math.round(r.capacity))) : 4;
  return { v: 1, capacity, saveFirst: r.saveFirst !== false, sendData: r.sendData !== false, steps };
}
