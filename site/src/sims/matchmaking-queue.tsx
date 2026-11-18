"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SimComponentProps } from "./names";
import {
  INVISIBILITY_S,
  LOBBY_COUNT,
  LOBBY_NAMES,
  MAX_AT,
  MAX_PLAYERS,
  PRESETS,
  WAIT_LIMIT_S,
  sanitize,
  simulate,
  tuned,
  type MqGoal,
  type MqOp,
  type MqScenario,
  type PlayerView,
  type TicketView,
} from "./models/matchmaking";
import { Narration, PlaybackBar, frameIndexAt, usePlayback } from "./ui/playback";
import { useScenario } from "./ui/use-scenario";
import "./sims.css";

/**
 * A MemoryStore queue shared by lobby servers, a matcher that forms groups of N, ticket expiry
 * and a lossy MessagingService announcement with a polling backup. Tune TTL, group size and
 * loss to reach the goals.
 *
 * Presets: start (default), crash, lossy, expiry, tune.
 * The scenario lives in the URL hash as #matchmaking-queue=<base64url JSON>.
 */

const ANCHOR = "matchmaking-queue";

interface Done {
  default: boolean;
  crash: boolean;
  rescue: boolean;
  expiry: boolean;
  tune: boolean;
  sawExpiry: boolean;
}

const ticketText = (t: TicketView, now: number) =>
  t.state === "hidden" ? `hidden until ${((t.until ?? now) / 1000).toFixed(1)} s` : t.state === "visible" ? `visible, expires ${(t.expiresAt / 1000).toFixed(1)} s` : t.state;

export default function MatchmakingQueue({ preset, onGoal }: SimComponentProps) {
  const key = preset && PRESETS[preset] ? preset : "start";
  const chosen = PRESETS[key];
  const { scenario, setScenario, fromLink, copyLink, copied } = useScenario<MqScenario>(ANCHOR, () => structuredClone(PRESETS[key]?.scenario ?? PRESETS.start!.scenario), sanitize);
  const [done, setDone] = useState<Done>({ default: false, crash: false, rescue: false, expiry: false, tune: false, sawExpiry: false });
  const goalSent = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const trace = useMemo(() => simulate(scenario), [scenario]);
  const times = useMemo(() => trace.frames.map((f) => f.t), [trace]);
  const pb = usePlayback(times, trace.horizonMs);
  const { reset } = pb;
  useEffect(() => reset(), [scenario, reset]);

  const idx = frameIndexAt(trace.frames, pb.t);
  const frame = idx >= 0 ? trace.frames[idx] : undefined;
  const finished = pb.atEnd && trace.frames.length > 0;
  const goal: MqGoal = chosen?.goal ?? "default";
  const o = trace.outcome;

  // Credit a run once, when it has played to the end.
  const [credited, setCredited] = useState<unknown>(null);
  if (finished && credited !== trace) {
    setCredited(trace);
    setDone((d) => {
      const crash = d.crash || o.reappearedAfterCrash > 0;
      const rescue = d.rescue || o.rescuedByPoll > 0;
      return {
        crash,
        rescue,
        default: crash && rescue,
        sawExpiry: d.sawExpiry || o.expiredTickets > 0,
        expiry: d.expiry || (d.sawExpiry && o.teleported > 0 && o.stranded === 0 && o.expiredTickets === 0),
        // A calm scenario is easy to tune; the mission needs the hard one (crashes and heavy loss).
        tune: d.tune || (tuned(o) && scenario.crashFirst && scenario.loss >= 50),
      };
    });
  }

  useEffect(() => {
    if (!goalSent.current && done[goal]) {
      goalSent.current = true;
      onGoal();
    }
  }, [done, goal, onGoal]);

  useEffect(() => {
    if (fromLink) rootRef.current?.scrollIntoView({ block: "center" });
  }, [fromLink]);

  const tickets = frame?.tickets ?? [];
  const players: PlayerView[] = frame?.players ?? [];
  const matches = frame?.matches ?? [];
  const msgs = frame?.messages ?? { published: 0, delivered: 0, dropped: 0 };
  const set = <K extends keyof MqScenario>(k: K, v: MqScenario[K]) => setScenario((s) => ({ ...s, [k]: v }));
  const joins = scenario.ops.filter((x) => x.kind === "join").length;
  const lastAt = Math.max(0, ...scenario.ops.map((x) => x.at));
  const addJoin = (lobby: 0 | 1 | 2) => joins < MAX_PLAYERS && setScenario((s) => ({ ...s, ops: [...s.ops, { at: Math.min(MAX_AT, lastAt + 1), kind: "join", lobby }] }));
  const patch = (i: number, change: Partial<MqOp>) => setScenario((s) => ({ ...s, ops: s.ops.map((x, j) => (j === i ? ({ ...x, ...change } as MqOp) : x)) }));

  const goals: Array<{ ok: boolean; label: string }> = [
    { ok: o.teleported > 0 && o.duplicates === 0, label: "No player is in two matches" },
    { ok: o.teleported > 0 && o.maxWaitS <= WAIT_LIMIT_S, label: `Nobody waits longer than ${WAIT_LIMIT_S} s` },
    { ok: o.teleported > 0 && o.stranded === 0, label: "Nobody who stays is left behind" },
  ];
  const missions: Array<{ key: keyof Done; label: string }> = [
    { key: "crash", label: "Crash the matcher before RemoveAsync and see the tickets come back" },
    { key: "rescue", label: "Lose the message and watch the polling backup teleport the stragglers" },
    { key: "expiry", label: "Let tickets expire, then raise the TTL so everyone is matched" },
    { key: "tune", label: `Tune it: no duplicates, nobody over ${WAIT_LIMIT_S} s, nobody left` },
  ];

  return (
    <div className="sx" ref={rootRef} id={ANCHOR}>
      <p className="note sx-intro">{chosen?.text} Change the settings or the arrivals, then press Run.</p>

      <div className="sx-controls">
        <label className="sx-field">
          <span className="note">Scenario</span>
          <select
            defaultValue=""
            aria-label="Load a scenario"
            onChange={(e) => {
              const p = PRESETS[e.target.value];
              if (p) setScenario(structuredClone(p.scenario));
            }}
          >
            <option value="" disabled>
              Load a scenario
            </option>
            {Object.entries(PRESETS).map(([k, p]) => (
              <option key={k} value={k}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="sx-slider">
          <span className="note">Group size</span>
          <input type="range" min={2} max={6} step={1} value={scenario.groupSize} onChange={(e) => set("groupSize", Number(e.target.value))} />
          <span className="label">{scenario.groupSize}</span>
        </label>
        <label className="sx-slider">
          <span className="note">Ticket TTL</span>
          <input type="range" min={3} max={180} step={1} value={scenario.ttl} onChange={(e) => set("ttl", Number(e.target.value))} />
          <span className="label">{scenario.ttl} s</span>
        </label>
        <label className="sx-slider">
          <span className="note">Message loss</span>
          <input type="range" min={0} max={100} step={10} value={scenario.loss} onChange={(e) => set("loss", Number(e.target.value))} />
          <span className="label">{scenario.loss}%</span>
        </label>
        <label className="sx-check">
          <input type="checkbox" checked={scenario.poll} onChange={(e) => set("poll", e.target.checked)} />
          <span className="note">Lobbies poll match records (backup)</span>
        </label>
        <label className="sx-check">
          <input type="checkbox" checked={scenario.dedupe} onChange={(e) => set("dedupe", e.target.checked)} />
          <span className="note">Matcher skips players who already have a match</span>
        </label>
        <label className="sx-check">
          <input type="checkbox" checked={scenario.crashFirst} onChange={(e) => set("crashFirst", e.target.checked)} />
          <span className="note">Matcher crashes before RemoveAsync (first match)</span>
        </label>
        <button type="button" className="text-button" onClick={copyLink}>
          {copied ? "Link copied" : "Copy a link to this scenario"}
        </button>
      </div>

      <div className="sx-grid sx-grid-3">
        {LOBBY_NAMES.map((name, i) => {
          const own = players.filter((p) => p.lobby === i);
          const lob = frame?.lobbies[i];
          return (
            <section key={name} className="sx-card is-server" aria-label={name}>
              <h4>
                {name} <span className="label">lobby server</span>
              </h4>
              {own.length === 0 ? <p className="note">nobody here</p> : null}
              <ul className="sx-chips">
                {own.map((p) => (
                  <li key={p.n} className={`sx-chip is-client state-${p.state}`}>
                    <span>P{p.n}</span>
                    <span className="label">{p.state === "waiting" ? "waiting" : p.state === "left" ? "left" : `Match ${p.match}${p.via === "poll" ? " by poll" : ""}`}</span>
                  </li>
                ))}
              </ul>
              <p className="label">
                heard: {lob?.heard.length ? lob.heard.map((m) => `M${m}`).join(" ") : "none"} | lost: {lob?.missed.length ? lob.missed.map((m) => `M${m}`).join(" ") : "none"}
              </p>
            </section>
          );
        })}
      </div>

      <div className="sx-grid sx-grid-3">
        <section className="sx-card is-data" aria-label="Queue">
          <h4>
            MemoryStore queue <span className="label">{tickets.filter((t) => t.state === "visible" || t.state === "hidden").length} live</span>
          </h4>
          {tickets.length === 0 ? <p className="note">empty</p> : null}
          <ul className="sx-tickets">
            {tickets.map((t) => (
              <li key={t.id} className={`sx-ticket state-${t.state}`}>
                <span className="label">#{t.id} P{t.player}</span> <span>{ticketText(t, pb.t)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="sx-card is-server" aria-label="Matcher">
          <h4>
            Matcher <span className="label">{frame?.matcher.alive === false ? "crashed" : "running"}</span>
          </h4>
          <p className="note">
            Reads {scenario.groupSize} tickets every 3 s; tickets stay hidden for {INVISIBILITY_S} s after a read.
            {frame?.matcher.restartAt ? ` Restarts at ${(frame.matcher.restartAt / 1000).toFixed(1)} s.` : ""}
          </p>
          <p className="label">
            match-ready: {msgs.published} sent | {msgs.delivered} delivered | {msgs.dropped} lost
          </p>
        </section>
        <section className="sx-card is-data" aria-label="Matches">
          <h4>
            Matches <span className="label">{matches.length}</span>
          </h4>
          {matches.length === 0 ? <p className="note">none yet</p> : null}
          <ul className="sx-tickets">
            {matches.map((m) => (
              <li key={m.id} className={`sx-ticket${m.ghosts.length ? " state-expired" : ""}`}>
                <span className="label">
                  Match {m.id} {m.code}
                </span>{" "}
                <span>{m.players.map((n) => `P${n}${m.ghosts.includes(n) ? " (gone)" : ""}`).join(", ")}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <h4 className="sx-h">Arrivals</h4>
      <div className="sx-add">
        {Array.from({ length: LOBBY_COUNT }, (_, i) => (
          <button key={i} type="button" className="button small quiet" onClick={() => addJoin(i as 0 | 1 | 2)} disabled={joins >= MAX_PLAYERS}>
            Add a player in {LOBBY_NAMES[i]}
          </button>
        ))}
        <button type="button" className="button small quiet" onClick={() => setScenario((s) => ({ ...s, ops: [...s.ops, { at: Math.min(MAX_AT, lastAt + 1), kind: "leave", n: 1 }] }))}>
          A waiting player leaves
        </button>
        <button type="button" className="text-button" onClick={() => setScenario((s) => ({ ...s, ops: [] }))}>
          Clear
        </button>
      </div>
      <ol className="sx-steps" aria-label="Arrivals and leavers">
        {scenario.ops.map((op, i) => (
          <li key={i} className="sx-step">
            <label className="sx-field">
              <span className="note">At (s)</span>
              <input type="number" min={0} max={MAX_AT} value={op.at} onChange={(e) => patch(i, { at: Math.min(MAX_AT, Math.max(0, Math.round(Number(e.target.value) || 0))) })} />
            </label>
            {op.kind === "join" ? (
              <label className="sx-field">
                <span className="note">A player joins</span>
                <select value={op.lobby} onChange={(e) => patch(i, { lobby: Number(e.target.value) as 0 | 1 | 2 })}>
                  {LOBBY_NAMES.map((n, j) => (
                    <option key={n} value={j}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="sx-field">
                <span className="note">Leaves: join number</span>
                <input type="number" min={1} max={MAX_PLAYERS} value={op.n} onChange={(e) => patch(i, { n: Math.min(MAX_PLAYERS, Math.max(1, Math.round(Number(e.target.value) || 1))) })} />
              </label>
            )}
            <button type="button" className="text-button" onClick={() => setScenario((s) => ({ ...s, ops: s.ops.filter((_, j) => j !== i) }))} aria-label={`Remove ${op.kind === "join" ? "arrival" : "leaver"} at ${op.at} seconds`}>
              Remove
            </button>
          </li>
        ))}
      </ol>

      <PlaybackBar pb={pb} horizonMs={trace.horizonMs} />

      <div className="sx-grid sx-grid-2">
        <div>
          <h4 className="sx-h">What happened</h4>
          <Narration frames={trace.frames} t={pb.t} empty="Press Run. Events appear here as the timeline plays." />
        </div>
        <div>
          <h4 className="sx-h">This run {finished ? "" : "(play to the end)"}</h4>
          <ul className="sx-missions">
            {goals.map((g) => (
              <li key={g.label} className={finished && g.ok ? "is-done" : ""}>
                <span aria-hidden="true">{finished ? (g.ok ? "[x]" : "[ ]") : "[?]"}</span> <span className="visually-hidden">{finished ? (g.ok ? "Met: " : "Not met: ") : "Unknown: "}</span>
                {g.label}
              </li>
            ))}
          </ul>
          {finished ? (
            <p className="note">
              {o.matches} match{o.matches === 1 ? "" : "es"}, {o.teleported} of {o.players} players teleported, longest wait {o.maxWaitS} s, {o.stranded} left waiting, {o.expiredTickets} expired ticket{o.expiredTickets === 1 ? "" : "s"}, {o.droppedMessages} lost message{o.droppedMessages === 1 ? "" : "s"}, {o.rescuedByPoll} rescued by polling.
            </p>
          ) : null}
          <h4 className="sx-h">Missions</h4>
          <ul className="sx-missions">
            {missions.map((m) => (
              <li key={m.key} className={done[m.key] ? "is-done" : ""}>
                <span aria-hidden="true">{done[m.key] ? "[x]" : "[ ]"}</span> <span className="visually-hidden">{done[m.key] ? "Done: " : "Not yet: "}</span>
                {m.label}
                {m.key === goal ? <span className="label"> (goal)</span> : null}
              </li>
            ))}
            <li className={done.default ? "is-done" : ""}>
              <span aria-hidden="true">{done.default ? "[x]" : "[ ]"}</span> <span className="visually-hidden">{done.default ? "Done: " : "Not yet: "}</span>
              Both the crash and the lost message
              {goal === "default" ? <span className="label"> (goal)</span> : null}
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
