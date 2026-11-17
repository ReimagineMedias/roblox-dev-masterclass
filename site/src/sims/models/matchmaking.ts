import { MessageBus, Scheduler, hexId, mulberry32 } from "../core";

/**
 * matchmaking-queue: lobby servers add tickets to a shared MemoryStore queue, a matcher reads
 * groups of N, announces each match over a lossy MessagingService topic and removes the tickets.
 * Every lobby also polls the match records, the backup that makes lost messages harmless.
 */

export const LOBBY_COUNT = 3;
export const LOBBY_NAMES = ["Lobby 1", "Lobby 2", "Lobby 3"] as const;
export const MAX_AT = 60;
export const MAX_PLAYERS = 24;
export const WAIT_LIMIT_S = 30;
const ADD_MS = 200;
const MATCHER_POLL_MS = 3000;
const LOBBY_POLL_MS = 5000;
const FORM_MS = 300;
const PUBLISH_MS = 300;
const REMOVE_MS = 600;
const TELEPORT_MS = 1500;
const RECORD_SECONDS = 60;
const RESTART_MS = 20000;
export const INVISIBILITY_S = 30;

export type MqOp =
  | { at: number; kind: "join"; lobby: 0 | 1 | 2 }
  /** n is the 1-based join number of the player who leaves. */
  | { at: number; kind: "leave"; n: number };

export interface MqScenario {
  v: 1;
  /** Players per match. */
  groupSize: number;
  /** Ticket expiry in seconds. */
  ttl: number;
  /** Chance in percent that a match-ready message is lost for one lobby. */
  loss: number;
  /** Lobbies poll the match records as a backup. */
  poll: boolean;
  /** The matcher skips tickets of players who already have a match record. */
  dedupe: boolean;
  /** The matcher crashes after announcing its first match, before RemoveAsync. */
  crashFirst: boolean;
  ops: MqOp[];
}

export type TicketState = "visible" | "hidden" | "expired" | "removed";

export interface TicketView {
  id: number;
  player: number;
  lobby: number;
  state: TicketState;
  /** For hidden tickets, the time they come back. */
  until: number | null;
  expiresAt: number;
}

export interface PlayerView {
  n: number;
  lobby: number;
  state: "waiting" | "matched" | "left";
  match: number | null;
  via: "message" | "poll" | null;
}

export interface MatchView {
  id: number;
  code: string;
  players: number[];
  /** Players listed in the match who were no longer waiting when it formed. */
  ghosts: number[];
  formedAt: number;
}

export interface LobbyView {
  name: string;
  /** Matches whose message reached this lobby / was lost for it. */
  heard: number[];
  missed: number[];
}

export type Tone = "info" | "good" | "bad" | "warn";

export interface Frame {
  t: number;
  text: string;
  tone: Tone;
  tickets: TicketView[];
  players: PlayerView[];
  matches: MatchView[];
  lobbies: LobbyView[];
  matcher: { alive: boolean; restartAt: number | null };
  messages: { published: number; delivered: number; dropped: number };
}

export interface MqOutcome {
  players: number;
  leavers: number;
  teleported: number;
  matches: number;
  /** Players listed in two or more matches. */
  duplicates: number;
  maxWaitS: number;
  stranded: number;
  expiredTickets: number;
  droppedMessages: number;
  rescuedByPoll: number;
  reappeared: number;
  reappearedAfterCrash: number;
  dedupedTickets: number;
  crashed: boolean;
}

export interface MqTrace {
  frames: Frame[];
  horizonMs: number;
  outcome: MqOutcome;
}

interface Ticket {
  id: number;
  player: number;
  lobby: number;
  expiresAt: number;
  hiddenUntil: number;
  removed: boolean;
  expired: boolean;
}

interface Player {
  n: number;
  lobby: number;
  state: "waiting" | "matched" | "left";
  joinedAt: number;
  calledAt: number | null;
  match: number | null;
  via: "message" | "poll" | null;
  matchIds: number[];
}

interface MatchRecord {
  matchId: number;
  expiresAt: number;
}

export function simulate(sc: MqScenario): MqTrace {
  const sched = new Scheduler();
  const rng = mulberry32(5);
  const bus = new MessageBus<{ matchId: number; players: number[] }>(sched, rng, { latencyMs: 300, jitterMs: 400, lossRate: sc.loss / 100 });
  const players = new Map<number, Player>();
  const tickets: Ticket[] = [];
  const matches: MatchView[] = [];
  const records = new Map<number, MatchRecord>();
  const lobbies: LobbyView[] = LOBBY_NAMES.map((name) => ({ name, heard: [], missed: [] }));
  const frames: Frame[] = [];
  let matcherAlive = true;
  let restartAt: number | null = null;
  let crashedAt: number | null = null;
  let joined = 0;
  let nextTicket = 1;
  let nextRead = 1;
  const out: MqOutcome = {
    players: 0,
    leavers: 0,
    teleported: 0,
    matches: 0,
    duplicates: 0,
    maxWaitS: 0,
    stranded: 0,
    expiredTickets: 0,
    droppedMessages: 0,
    rescuedByPoll: 0,
    reappeared: 0,
    reappearedAfterCrash: 0,
    dedupedTickets: 0,
    crashed: false,
  };
  const sec = (ms: number) => Math.round(ms / 100) / 10;
  const name = (n: number) => `P${n}`;
  const lobbyName = (i: number) => LOBBY_NAMES[i] ?? `Lobby ${i + 1}`;

  const ticketState = (t: Ticket): TicketState => (t.removed ? "removed" : t.expired ? "expired" : t.hiddenUntil > sched.now ? "hidden" : "visible");
  const snap = (tone: Tone, text: string) =>
    frames.push({
      t: sched.now,
      tone,
      text,
      tickets: tickets.map((t) => ({ id: t.id, player: t.player, lobby: t.lobby, state: ticketState(t), until: t.hiddenUntil > sched.now ? t.hiddenUntil : null, expiresAt: t.expiresAt })),
      players: [...players.values()].map((p) => ({ n: p.n, lobby: p.lobby, state: p.state, match: p.match, via: p.via })),
      matches: matches.map((m) => ({ ...m, players: [...m.players], ghosts: [...m.ghosts] })),
      lobbies: lobbies.map((l) => ({ name: l.name, heard: [...l.heard], missed: [...l.missed] })),
      matcher: { alive: matcherAlive, restartAt },
      messages: { ...bus.stats },
    });

  const visible = (t: Ticket) => !t.removed && !t.expired && t.hiddenUntil <= sched.now;
  const liveRecord = (n: number) => {
    const r = records.get(n);
    return r && r.expiresAt > sched.now ? r : undefined;
  };

  const teleport = (lobby: number, n: number, matchId: number, via: "message" | "poll") => {
    const p = players.get(n);
    if (!p || p.lobby !== lobby || p.state !== "waiting") return false;
    p.state = "matched";
    p.match = matchId;
    p.via = via;
    p.calledAt = sched.now;
    out.teleported++;
    out.maxWaitS = Math.max(out.maxWaitS, sec(sched.now - p.joinedAt));
    return true;
  };

  const onMessage = (lobby: number, msg: { matchId: number; players: number[] }) => {
    const l = lobbies[lobby];
    if (!l) return;
    l.heard.push(msg.matchId);
    const own = msg.players.filter((n) => teleport(lobby, n, msg.matchId, "message"));
    if (own.length) snap("good", `${lobbyName(lobby)} heard match-ready for Match ${msg.matchId} and teleports its own players: ${own.map(name).join(", ")} (${TELEPORT_MS / 1000} s to arrive).`);
    else snap("info", `${lobbyName(lobby)} heard match-ready for Match ${msg.matchId}; none of its players are still waiting.`);
  };
  for (let i = 0; i < LOBBY_COUNT; i++) bus.subscribe("match-ready", String(i), (payload) => onMessage(i, payload));

  const reveal = (readId: number, ids: number[]) => {
    const back = tickets.filter((t) => ids.includes(t.id) && !t.removed && !t.expired);
    if (!back.length) return;
    out.reappeared += back.length;
    if (crashedAt !== null) out.reappearedAfterCrash += back.length;
    snap("warn", `The invisibility timeout of read ${readId} ends. ${back.length} ticket${back.length === 1 ? "" : "s"} (${back.map((t) => name(t.player)).join(", ")}) ${back.length === 1 ? "is" : "are"} visible in the queue again, because nobody removed them.`);
  };

  const matcherPoll = () => {
    if (!matcherAlive) return;
    if (sc.dedupe) {
      const stale = tickets.filter((t) => visible(t) && liveRecord(t.player));
      if (stale.length) {
        for (const t of stale) t.removed = true;
        out.dedupedTickets += stale.length;
        snap("good", `The matcher drops ${stale.length} ticket${stale.length === 1 ? "" : "s"} (${stale.map((t) => name(t.player)).join(", ")}): those players already have a match record, so no second match is formed.`);
      }
    }
    const ready = tickets.filter(visible);
    if (ready.length < sc.groupSize) return;
    const read = ready.slice(0, sc.groupSize);
    const readId = nextRead++;
    const until = sched.now + INVISIBILITY_S * 1000;
    for (const t of read) t.hiddenUntil = until;
    snap("info", `The matcher calls ReadAsync(${sc.groupSize}) and gets read ${readId}: ${read.map((t) => `ticket ${t.id} (${name(t.player)})`).join(", ")}. They are hidden for ${INVISIBILITY_S} s but not removed.`);
    sched.at(until, "reveal", () => reveal(readId, read.map((t) => t.id)));
    sched.after(FORM_MS, "form-match", () => {
      const matchId = matches.length + 1;
      const ids = read.map((t) => t.player);
      const ghosts = ids.filter((n) => players.get(n)?.state !== "waiting");
      matches.push({ id: matchId, code: `RS-${hexId(rng)}`, players: ids, ghosts, formedAt: sched.now });
      out.matches++;
      for (const n of ids) {
        records.set(n, { matchId, expiresAt: sched.now + RECORD_SECONDS * 1000 });
        players.get(n)?.matchIds.push(matchId);
      }
      snap(ghosts.length ? "bad" : "info", `The matcher forms Match ${matchId} with ${ids.map(name).join(", ")} and writes a match record for each player (kept ${RECORD_SECONDS} s).${ghosts.length ? ` ${ghosts.map(name).join(", ")} ${ghosts.length === 1 ? "is" : "are"} no longer waiting: stale tickets, so the group is short.` : ""}`);
      sched.after(PUBLISH_MS, "publish", () => {
        const d = bus.publish("match-ready", "matcher", { matchId, players: ids });
        for (const x of d) if (x.dropped) lobbies[Number(x.to)]?.missed.push(matchId);
        out.droppedMessages = bus.stats.dropped;
        const lost = d.filter((x) => x.dropped).map((x) => lobbyName(Number(x.to)));
        snap(lost.length ? "warn" : "info", `The matcher publishes match-ready for Match ${matchId}.${lost.length ? ` The message is lost on the way to ${lost.join(", ")}.` : " It is on its way to every lobby."}`);
        if (sc.crashFirst && crashedAt === null) {
          crashedAt = sched.now;
          out.crashed = true;
          matcherAlive = false;
          restartAt = sched.now + RESTART_MS;
          snap("bad", `The matcher crashes before RemoveAsync. Read ${readId}'s tickets stay in the queue, hidden until ${sec(until)} s. A new matcher starts at ${sec(restartAt)} s.`);
          sched.at(restartAt, "restart", () => {
            matcherAlive = true;
            restartAt = null;
            snap("info", "A new matcher starts and begins polling the queue.");
          });
          return;
        }
        sched.after(REMOVE_MS, "remove", () => {
          if (!matcherAlive) return;
          for (const t of read) t.removed = true;
          snap("info", `The matcher calls RemoveAsync(${readId}): ${read.length} tickets are gone for good.`);
        });
      });
    });
  };

  const lobbyPoll = (lobby: number) => {
    const moved: number[] = [];
    for (const p of players.values()) {
      if (p.lobby !== lobby || p.state !== "waiting") continue;
      const r = liveRecord(p.n);
      if (r && teleport(lobby, p.n, r.matchId, "poll")) {
        moved.push(p.n);
        if (lobbies[lobby]?.missed.includes(r.matchId)) out.rescuedByPoll++;
      }
    }
    if (moved.length) snap("good", `${lobbyName(lobby)} polls the match records, finds ${moved.map(name).join(", ")} in a match, and teleports ${moved.length === 1 ? "them" : "them"} with the backup path.`);
  };

  const join = (lobby: number) => {
    const n = ++joined;
    if (n > MAX_PLAYERS) return;
    players.set(n, { n, lobby, state: "waiting", joinedAt: sched.now, calledAt: null, match: null, via: null, matchIds: [] });
    out.players++;
    snap("info", `${name(n)} steps on the pad in ${lobbyName(lobby)}. The server calls AddAsync with a ${sc.ttl} s expiry.`);
    sched.after(ADD_MS, "add-ticket", () => {
      const t: Ticket = { id: nextTicket++, player: n, lobby, expiresAt: sched.now + sc.ttl * 1000, hiddenUntil: 0, removed: false, expired: false };
      tickets.push(t);
      snap("info", `Ticket ${t.id} for ${name(n)} is in the queue (expires at ${sec(t.expiresAt)} s).`);
      sched.at(t.expiresAt, "expire", () => {
        if (t.removed) return;
        t.expired = true;
        out.expiredTickets++;
        const p = players.get(n);
        snap(p?.state === "waiting" ? "bad" : "info", `Ticket ${t.id} (${name(n)}) expires and vanishes from the queue.${p?.state === "waiting" ? ` ${name(n)} is still waiting and will never be matched.` : ""}`);
      });
    });
  };

  const leave = (n: number) => {
    const p = players.get(n);
    if (!p || p.state !== "waiting") {
      snap("warn", `${name(n)} is not waiting, so leaving changes nothing.`);
      return;
    }
    p.state = "left";
    out.leavers++;
    snap("warn", `${name(n)} leaves ${lobbyName(p.lobby)}. Their ticket stays in the queue until it is removed or expires.`);
  };

  for (const op of sc.ops) sched.at(op.at * 1000, op.kind, () => (op.kind === "join" ? join(op.lobby) : leave(op.n)));
  const lastOp = Math.max(0, ...sc.ops.map((o) => o.at * 1000));
  const limit = lastOp + 90000;
  for (let t = MATCHER_POLL_MS; t <= limit; t += MATCHER_POLL_MS) sched.at(t, "matcher-poll", matcherPoll);
  if (sc.poll) for (let i = 0; i < LOBBY_COUNT; i++) for (let t = LOBBY_POLL_MS + i * 700; t <= limit; t += LOBBY_POLL_MS) sched.at(t, "lobby-poll", () => lobbyPoll(i));
  sched.runUntil(limit);

  for (const p of players.values()) {
    if (p.state === "waiting") out.stranded++;
    if (p.matchIds.length >= 2) out.duplicates++;
  }
  const horizonMs = Math.max(frames.at(-1)?.t ?? 0, lastOp + 5000, 10000);
  return { frames, horizonMs, outcome: out };
}

/** The tuning goal: no player in two matches, nobody waits longer than the limit, nobody left behind. */
export function tuned(o: MqOutcome): boolean {
  return o.teleported > 0 && o.duplicates === 0 && o.maxWaitS <= WAIT_LIMIT_S && o.stranded === 0;
}

const spread = (n: number, gap: number, start = 1): MqOp[] =>
  Array.from({ length: n }, (_, i) => ({ at: start + i * gap, kind: "join" as const, lobby: (i % 2) as 0 | 1 }));

const BASE: MqScenario = { v: 1, groupSize: 4, ttl: 120, loss: 0, poll: true, dedupe: false, crashFirst: false, ops: spread(4, 1) };

export type MqGoal = "default" | "crash" | "rescue" | "tune" | "expiry";

export const PRESETS: Record<string, { label: string; text: string; goal: MqGoal; scenario: MqScenario }> = {
  start: { label: "Four players, two lobbies", text: "Everything works. Now crash the matcher and drop the message.", goal: "default", scenario: BASE },
  crash: {
    label: "Matcher crash",
    text: "The matcher dies before RemoveAsync. Watch the tickets come back.",
    goal: "crash",
    scenario: { ...BASE, crashFirst: true },
  },
  lossy: {
    label: "Lost message",
    text: "Every match-ready message is dropped. The polling backup still teleports everyone.",
    goal: "rescue",
    scenario: { ...BASE, loss: 100 },
  },
  expiry: {
    label: "Tickets expire",
    text: "Tickets last 6 s but the fourth player arrives at 9 s. Raise the TTL.",
    goal: "expiry",
    scenario: { ...BASE, ttl: 6, ops: spread(4, 3, 1) },
  },
  tune: {
    label: "Tune it",
    text: `Eight players, a crashing matcher, 60% loss and a short TTL. No duplicate matches and nobody waiting more than ${WAIT_LIMIT_S} s.`,
    goal: "tune",
    scenario: { v: 1, groupSize: 4, ttl: 6, loss: 60, poll: false, dedupe: false, crashFirst: true, ops: spread(8, 2) },
  },
};

/** Check the shape of a decoded scenario (from a URL hash) and clamp it into range. */
export function sanitize(raw: unknown): MqScenario | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !Array.isArray(r.ops)) return null;
  const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : d);
  const ops: MqOp[] = [];
  let joins = 0;
  for (const o of r.ops.slice(0, 64)) {
    if (typeof o !== "object" || o === null) continue;
    const c = o as Record<string, unknown>;
    const at = num(c.at, 0, MAX_AT, -1);
    if (at < 0) continue;
    if (c.kind === "join" && joins < MAX_PLAYERS) {
      joins++;
      ops.push({ at, kind: "join", lobby: num(c.lobby, 0, LOBBY_COUNT - 1, 0) as 0 | 1 | 2 });
    } else if (c.kind === "leave") ops.push({ at, kind: "leave", n: num(c.n, 1, MAX_PLAYERS, 1) });
  }
  return {
    v: 1,
    groupSize: num(r.groupSize, 2, 6, 4),
    ttl: num(r.ttl, 3, 180, 120),
    loss: num(r.loss, 0, 100, 0),
    poll: r.poll !== false,
    dedupe: r.dedupe === true,
    crashFirst: r.crashFirst === true,
    ops,
  };
}
