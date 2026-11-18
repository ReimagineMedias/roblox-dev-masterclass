"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SimComponentProps } from "./names";
import {
  GROUP,
  LOBBIES,
  MAX_AT,
  PLAYERS,
  PRESETS,
  STEP_KINDS,
  missionDone,
  sanitize,
  simulate,
  type FailKind,
  type Phase,
  type PlayerName,
  type PlayerView,
  type Step,
  type StepKind,
  type TpScenario,
} from "./models/teleport";
import { Narration, PlaybackBar, frameIndexAt, usePlayback } from "./ui/playback";
import { useScenario } from "./ui/use-scenario";
import "./sims.css";

/**
 * A lobby place and a yard place. Players enter, queue, get a ReservedServerId access code,
 * teleport with TeleportData, arrive and re-read their profile. A list of timed steps drives
 * a deterministic run you can play, step and scrub.
 *
 * Presets: start (default), retry, full, leaver, no-data.
 * The scenario lives in the URL hash as #teleport-flow=<base64url JSON>.
 */

const ANCHOR = "teleport-flow";
const KIND_LABEL: Record<StepKind, string> = {
  enter: "Enter a lobby",
  queue: "Step on the queue pad",
  start: "Start the group",
  fail: "Fail the next teleport",
  leave: "Leave the game",
  retry: "Retry the teleport",
};
const PHASE_LABEL: Record<Phase, string> = {
  away: "not here",
  loading: "loading profile",
  lobby: "in lobby",
  queued: "queued",
  sending: "teleporting",
  failed: "teleport failed",
  yard: "arrived, loading profile",
  ready: "ready in the yard",
  gone: "left",
};

interface Done {
  default: boolean;
  full: boolean;
  leaver: boolean;
  data: boolean;
  sawFull: boolean;
  sawNoData: boolean;
}

export default function TeleportFlow({ preset, onGoal }: SimComponentProps) {
  const key = preset && PRESETS[preset] ? preset : "start";
  const chosen = PRESETS[key];
  const { scenario, setScenario, fromLink, copyLink, copied } = useScenario<TpScenario>(ANCHOR, () => structuredClone(PRESETS[key]?.scenario ?? PRESETS.start!.scenario), sanitize);
  const [done, setDone] = useState<Done>({ default: false, full: false, leaver: false, data: false, sawFull: false, sawNoData: false });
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
  const goal = chosen?.goal ?? "default";

  // Credit a run once, when it has played to the end.
  const [credited, setCredited] = useState<unknown>(null);
  if (finished && credited !== trace) {
    const o = trace.outcome;
    setCredited(trace);
    setDone((d) => ({
      default: d.default || missionDone("default", o),
      full: d.full || (d.sawFull && missionDone("full", o)),
      leaver: d.leaver || missionDone("leaver", o),
      data: d.data || (d.sawNoData && missionDone("data", o)),
      sawFull: d.sawFull || o.fullSeen,
      sawNoData: d.sawNoData || o.noDataArrivals > 0,
    }));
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

  const players: PlayerView[] =
    frame?.players ?? PLAYERS.map((n) => ({ name: n, phase: "away" as const, where: "", coins: null, code: null, data: null, attempts: 0, failure: null }));
  const lobbies = frame?.lobbies ?? [[], []];
  const yards = frame?.yards ?? [];

  const patch = (i: number, change: Partial<Step>) => setScenario((s) => ({ ...s, steps: s.steps.map((st, j) => (j === i ? { ...st, ...change } : st)) }));
  const retype = (i: number, kind: StepKind) =>
    setScenario((s) => ({
      ...s,
      steps: s.steps.map((st, j) => {
        if (j !== i) return st;
        const base: Step = { at: st.at, kind };
        if (kind !== "start") base.player = st.player ?? "Ada";
        if (kind === "enter") base.server = 0;
        if (kind === "fail") base.arg = "Flooded";
        return base;
      }),
    }));
  const [adding, setAdding] = useState<StepKind>("fail");
  const addStep = () =>
    setScenario((s) => {
      const at = Math.min(MAX_AT, Math.max(0, ...s.steps.map((x) => x.at)) + 2);
      const step: Step = { at, kind: adding };
      if (adding !== "start") step.player = "Di";
      if (adding === "enter") step.server = 0;
      if (adding === "fail") step.arg = "Flooded";
      return { ...s, steps: [...s.steps, step] };
    });

  const missions: Array<{ key: keyof Done; label: string }> = [
    { key: "default", label: "Send four to one yard server, fail one teleport, retry it" },
    { key: "full", label: "See a full server refuse a player, then make room" },
    { key: "leaver", label: "Let a player leave mid-teleport; the others still land" },
    { key: "data", label: "See TeleportData fail to travel, then send it" },
  ];

  return (
    <div className="sx" ref={rootRef} id={ANCHOR}>
      <p className="note sx-intro">{chosen?.text} Edit the steps below, then press Run.</p>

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
        <label className="sx-field">
          <span className="note">Yard server holds</span>
          <select value={scenario.capacity} onChange={(e) => setScenario((s) => ({ ...s, capacity: Number(e.target.value) }))}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n} player{n > 1 ? "s" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="sx-check">
          <input type="checkbox" checked={scenario.saveFirst} onChange={(e) => setScenario((s) => ({ ...s, saveFirst: e.target.checked }))} />
          <span className="note">Save and release the lock before teleporting</span>
        </label>
        <label className="sx-check">
          <input type="checkbox" checked={scenario.sendData} onChange={(e) => setScenario((s) => ({ ...s, sendData: e.target.checked }))} />
          <span className="note">Send TeleportData</span>
        </label>
        <button type="button" className="text-button" onClick={copyLink}>
          {copied ? "Link copied" : "Copy a link to this scenario"}
        </button>
      </div>

      <div className="sx-grid sx-grid-4">
        {LOBBIES.map((name, i) => (
          <section key={name} className="sx-card is-server" aria-label={name}>
            <h4>
              {name} <span className="label">lobby place</span>
            </h4>
            <PlayerChips names={lobbies[i] ?? []} players={players} empty="nobody here" />
          </section>
        ))}
        <section className="sx-card is-data" aria-label="Queue">
          <h4>
            Queue <span className="label">group of {GROUP}</span>
          </h4>
          <PlayerChips names={frame?.queue ?? []} players={players} empty="nobody queued" />
        </section>
        <section className="sx-card is-server sx-wide" aria-label="Yard servers">
          <h4>
            Yard place <span className="label">reserved servers</span>
          </h4>
          {yards.length === 0 ? <p className="note">No yard server yet. The first teleport with a new ReservedServerId creates one.</p> : null}
          {yards.map((y) => (
            <div key={y.code} className="sx-yard">
              <p className="label">
                server {y.code} | {y.players.length} of {y.capacity}
              </p>
              <PlayerChips names={y.players} players={players} empty="" />
            </div>
          ))}
        </section>
      </div>

      <div className="sx-table-wrap">
        <table className="sx-table">
          <caption className="visually-hidden">Players, where they are and what they carry</caption>
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">State</th>
              <th scope="col">Where</th>
              <th scope="col">Access code</th>
              <th scope="col">TeleportData</th>
              <th scope="col">Profile</th>
              <th scope="col">Tries</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.name} className={p.phase === "away" ? "is-away" : ""}>
                <th scope="row">{p.name}</th>
                <td>
                  {PHASE_LABEL[p.phase]}
                  {p.failure ? ` (${p.failure})` : ""}
                </td>
                <td>{p.where || "-"}</td>
                <td className="sx-mono">{p.code ?? "-"}</td>
                <td>{p.data === null ? "-" : p.data ? "arrived" : "missing"}</td>
                <td className="sx-mono">{p.coins === null ? "-" : `${p.coins} coins`}</td>
                <td>{p.attempts || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h4 className="sx-h">Steps</h4>
      <ol className="sx-steps" aria-label="Scripted steps">
        {scenario.steps.map((st, i) => (
          <li key={i} className="sx-step">
            <label className="sx-field">
              <span className="note">At (s)</span>
              <input type="number" min={0} max={MAX_AT} value={st.at} onChange={(e) => patch(i, { at: Math.min(MAX_AT, Math.max(0, Math.round(Number(e.target.value) || 0))) })} />
            </label>
            <label className="sx-field">
              <span className="note">Action</span>
              <select value={st.kind} onChange={(e) => retype(i, e.target.value as StepKind)}>
                {STEP_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            {st.kind !== "start" ? (
              <label className="sx-field">
                <span className="note">Player</span>
                <select value={st.player ?? "Ada"} onChange={(e) => patch(i, { player: e.target.value as PlayerName })}>
                  {PLAYERS.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {st.kind === "enter" ? (
              <label className="sx-field">
                <span className="note">Lobby</span>
                <select value={st.server ?? 0} onChange={(e) => patch(i, { server: e.target.value === "1" ? 1 : 0 })}>
                  <option value={0}>Lobby 1</option>
                  <option value={1}>Lobby 2</option>
                </select>
              </label>
            ) : null}
            {st.kind === "fail" ? (
              <label className="sx-field">
                <span className="note">Result</span>
                <select value={st.arg ?? "Flooded"} onChange={(e) => patch(i, { arg: e.target.value as FailKind })}>
                  <option>Flooded</option>
                  <option>Failure</option>
                </select>
              </label>
            ) : null}
            <button type="button" className="text-button" onClick={() => setScenario((s) => ({ ...s, steps: s.steps.filter((_, j) => j !== i) }))} aria-label={`Remove step ${i + 1}: ${KIND_LABEL[st.kind]} at ${st.at} seconds`}>
              Remove
            </button>
          </li>
        ))}
      </ol>
      <div className="sx-add">
        <label className="sx-field">
          <span className="note">New step</span>
          <select value={adding} onChange={(e) => setAdding(e.target.value as StepKind)}>
            {STEP_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="button small quiet" onClick={addStep}>
          Add step
        </button>
      </div>

      <PlaybackBar pb={pb} horizonMs={trace.horizonMs} />

      <div className="sx-grid sx-grid-2">
        <div>
          <h4 className="sx-h">What happened</h4>
          <Narration frames={trace.frames} t={pb.t} empty="Press Run. Events appear here as the timeline plays." />
        </div>
        <div>
          <h4 className="sx-h">Missions</h4>
          <ul className="sx-missions">
            {missions.map((m) => (
              <li key={m.key} className={done[m.key] ? "is-done" : ""}>
                <span aria-hidden="true">{done[m.key] ? "[x]" : "[ ]"}</span> <span className="visually-hidden">{done[m.key] ? "Done: " : "Not yet: "}</span>
                {m.label}
                {m.key === goal ? <span className="label"> (goal)</span> : null}
              </li>
            ))}
          </ul>
          {finished ? (
            <p className="note">
              Best yard server: {trace.outcome.bestYard ? `${trace.outcome.bestYard.ready} ready with a profile, ${trace.outcome.bestYard.withData} with TeleportData` : "none"}. Failures: {trace.outcome.failures.length ? trace.outcome.failures.map((f) => `${f.player} ${f.kind}`).join(", ") : "none"}.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function PlayerChips({ names, players, empty }: { names: string[]; players: PlayerView[]; empty: string }) {
  if (!names.length) return empty ? <p className="note">{empty}</p> : null;
  return (
    <ul className="sx-chips">
      {names.map((n) => {
        const p = players.find((x) => x.name === n);
        return (
          <li key={n} className="sx-chip is-client">
            <span>{n}</span>
            {p && p.coins !== null ? <span className="sx-coins label">{p.coins}c</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
