"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import type { SimComponentProps } from "./names";
import {
  LOCK_SECONDS,
  OP_KINDS,
  PRESETS,
  SLOTS,
  SLOT_SECONDS,
  missions,
  sanitize,
  simulate,
  verdict,
  type DsRecord,
  type DsScenario,
  type Missions,
  type Op,
  type OpKind,
  type ServerView,
} from "./models/datastore";
import { Narration, PlaybackBar, frameIndexAt, usePlayback } from "./ui/playback";
import { useScenario } from "./ui/use-scenario";
import "./sims.css";

/**
 * Two servers and one vault. Drag operations onto each lane, press Run, and watch the stored
 * JSON, the session lock and the servers' memory change on the timeline.
 *
 * Presets: lose-a-coin (default), fix, break-the-lock, crash-timing, duplicate, empty.
 * The scenario lives in the URL hash as #datastore-race=<base64url JSON>.
 */

const ANCHOR = "datastore-race";
const OP_LABEL: Record<OpKind, { name: string; short: string; help: string }> = {
  get: { name: "GetAsync", short: "Get", help: "Load the record into memory (with the lock on: take the lock too)" },
  set: { name: "SetAsync", short: "Set", help: "Write this server's whole copy, blindly" },
  update: { name: "UpdateAsync", short: "Upd", help: "Callback adds this server's changes to whatever the vault holds now" },
  leave: { name: "Leave", short: "Leave", help: "The player leaves; the server saves and lets go of the lock" },
  crash: { name: "Crash", short: "Crash", help: "The server dies; memory is lost and the lock stays" },
  retry: { name: "Retry", short: "Retry", help: "Send this lane's last request again, as after a timeout" },
  earn: { name: "Earn 20", short: "+20", help: "The player earns 20 coins in server memory" },
  grant: { name: "Get item", short: "Item", help: "The player gets a Speed Boost in server memory" },
};
const MISSION_TEXT: Array<{ key: keyof Missions; label: string }> = [
  { key: "lost", label: "Lose a coin with SetAsync" },
  { key: "fixed", label: "Stop it with UpdateAsync and the session lock" },
  { key: "brokeLock", label: "Break the lock: let it expire and lose coins" },
  { key: "crashTiming", label: "Crash timing: refused early, admitted after 45 s" },
  { key: "duplicated", label: "Duplicate an item with a retry" },
];

const IDLE_SERVERS = (): [ServerView, ServerView] => [
  { name: "A", alive: true, loaded: false, savable: true, coins: 0, items: [], inFlight: 0 },
  { name: "B", alive: true, loaded: false, savable: true, coins: 0, items: [], inFlight: 0 },
];
const IDLE_RECORD: DsRecord = { coins: 100, items: [], sessionJob: "", sessionAt: 0 };

const opAt = (ops: Op[], lane: number, slot: number) => ops.find((o) => o.lane === lane && o.slot === slot);

export default function DatastoreRace({ preset, onGoal }: SimComponentProps) {
  const chosen = (preset && PRESETS[preset]) || PRESETS["lose-a-coin"];
  const startKey = preset && PRESETS[preset] ? preset : "lose-a-coin";
  const { scenario, setScenario, fromLink, copyLink, copied } = useScenario<DsScenario>(ANCHOR, () => structuredClone(PRESETS[startKey]?.scenario ?? PRESETS["lose-a-coin"]!.scenario), sanitize);
  const [armed, setArmed] = useState<OpKind | null>(null);
  const [selected, setSelected] = useState<{ lane: 0 | 1; slot: number } | null>(null);
  const [done, setDone] = useState<Missions>({ lost: false, fixed: false, brokeLock: false, crashTiming: false, duplicated: false });
  const goalSent = useRef(false);
  const trackRefs = useRef<Array<HTMLDivElement | null>>([null, null]);
  const rootRef = useRef<HTMLDivElement>(null);

  const trace = useMemo(() => simulate(scenario), [scenario]);
  const times = useMemo(() => trace.frames.map((f) => f.t), [trace]);
  const pb = usePlayback(times, trace.horizonMs);
  const { reset } = pb;
  useEffect(() => reset(), [scenario, reset]);

  const idx = frameIndexAt(trace.frames, pb.t);
  const frame = idx >= 0 ? trace.frames[idx] : undefined;
  const servers = frame?.servers ?? IDLE_SERVERS();
  const store = frame?.store ?? IDLE_RECORD;
  const finished = pb.atEnd && trace.frames.length > 0;
  const needed = useMemo<Array<keyof Missions>>(() => (!chosen || chosen.goal === "default" ? ["lost", "fixed"] : [chosen.goal]), [chosen]);

  // Credit a run once, when it has played to the end.
  const [credited, setCredited] = useState<unknown>(null);
  if (finished && credited !== trace) {
    const now = missions(trace.outcome);
    setCredited(trace);
    setDone((d) => ({
      lost: d.lost || now.lost,
      fixed: d.fixed || now.fixed,
      brokeLock: d.brokeLock || now.brokeLock,
      crashTiming: d.crashTiming || now.crashTiming,
      duplicated: d.duplicated || now.duplicated,
    }));
  }

  useEffect(() => {
    if (goalSent.current || !needed.every((k) => done[k])) return;
    goalSent.current = true;
    onGoal();
  }, [done, needed, onGoal]);

  // A shared link opens scrolled to the simulation.
  useEffect(() => {
    if (fromLink) rootRef.current?.scrollIntoView({ block: "center" });
  }, [fromLink]);

  // Keep the playhead in view on a narrow screen.
  useEffect(() => {
    if (!pb.playing) return;
    for (const track of trackRefs.current) {
      if (!track) continue;
      const x = (pb.t / 1000 / (SLOTS * SLOT_SECONDS)) * track.scrollWidth;
      track.scrollLeft = Math.max(0, x - track.clientWidth / 2);
    }
  }, [pb.t, pb.playing]);

  const place = (lane: 0 | 1, slot: number, kind: OpKind) =>
    setScenario((s) => {
      const op: Op = { lane, slot, kind, ...(kind === "leave" ? { arg: "set" as const } : {}) };
      return { ...s, ops: [...s.ops.filter((o) => !(o.lane === lane && o.slot === slot)), op] };
    });
  const remove = (lane: number, slot: number) => {
    setScenario((s) => ({ ...s, ops: s.ops.filter((o) => !(o.lane === lane && o.slot === slot)) }));
    setSelected(null);
  };
  const move = (from: { lane: number; slot: number }, lane: 0 | 1, slot: number) =>
    setScenario((s) => {
      const op = opAt(s.ops, from.lane, from.slot);
      if (!op) return s;
      return { ...s, ops: [...s.ops.filter((o) => !(o.lane === from.lane && o.slot === from.slot) && !(o.lane === lane && o.slot === slot)), { ...op, lane, slot }] };
    });

  const onCell = (lane: 0 | 1, slot: number) => {
    if (armed) {
      place(lane, slot, armed);
      setSelected({ lane, slot });
    } else if (opAt(scenario.ops, lane, slot)) {
      setSelected((cur) => (cur?.lane === lane && cur.slot === slot ? null : { lane, slot }));
    }
  };

  const onDrop = (e: DragEvent, lane: 0 | 1, slot: number) => {
    e.preventDefault();
    const data = e.dataTransfer.getData("text/plain");
    if (data.startsWith("move:")) {
      const [, l, s] = data.split(":");
      move({ lane: Number(l), slot: Number(s) }, lane, slot);
    } else {
      const kind = OP_KINDS.find((k) => k === data);
      if (kind) place(lane, slot, kind);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, lane: 0 | 1, slot: number) => {
    const focusSlot = (n: number) => {
      const el = trackRefs.current[lane]?.querySelector<HTMLButtonElement>(`[data-slot="${Math.min(SLOTS - 1, Math.max(0, n))}"]`);
      el?.focus();
      e.preventDefault();
    };
    if (e.key === "ArrowRight") focusSlot(slot + 1);
    else if (e.key === "ArrowLeft") focusSlot(slot - 1);
    else if (e.key === "Home") focusSlot(0);
    else if (e.key === "End") focusSlot(SLOTS - 1);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const other = trackRefs.current[lane === 0 ? 1 : 0]?.querySelector<HTMLButtonElement>(`[data-slot="${slot}"]`);
      other?.focus();
      e.preventDefault();
    } else if ((e.key === "Delete" || e.key === "Backspace") && opAt(scenario.ops, lane, slot)) {
      remove(lane, slot);
      e.preventDefault();
    }
  };

  const sel = selected ? opAt(scenario.ops, selected.lane, selected.slot) : undefined;
  const lockOwner = store.sessionJob;
  const lockAge = lockOwner ? pb.t / 1000 - store.sessionAt : 0;
  const lockLeft = lockOwner ? Math.max(0, LOCK_SECONDS - lockAge) : 0;
  const playheadPct = Math.min(100, (pb.t / 1000 / (SLOTS * SLOT_SECONDS)) * 100);
  const lines = finished ? verdict(trace.outcome) : [];

  const loadPreset = (key: string) => {
    const p = PRESETS[key];
    if (!p) return;
    setScenario(structuredClone(p.scenario));
    setSelected(null);
  };

  return (
    <div className="sx" ref={rootRef} id={ANCHOR}>
      <p className="note sx-intro">{chosen?.text} Pick an operation, then press a slot on a lane (or drag it there). Arrow keys move between slots, Delete removes.</p>

      <div className="sx-controls">
        <label className="sx-field">
          <span className="note">Scenario</span>
          <select defaultValue="" onChange={(e) => e.target.value && loadPreset(e.target.value)} aria-label="Load a scenario">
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
        <label className="sx-check">
          <input type="checkbox" checked={scenario.lock} onChange={(e) => setScenario((s) => ({ ...s, lock: e.target.checked }))} />
          <span className="note">Session lock (45 s)</span>
        </label>
        <label className="sx-field">
          <span className="note">Trip to the vault</span>
          <select value={scenario.latencyMs} onChange={(e) => setScenario((s) => ({ ...s, latencyMs: Number(e.target.value) }))}>
            {[500, 1000, 1500, 2000, 3000].map((ms) => (
              <option key={ms} value={ms}>
                {ms / 1000} s each way
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="text-button" onClick={copyLink}>
          {copied ? "Link copied" : "Copy a link to this scenario"}
        </button>
      </div>

      <div className="sx-grid sx-grid-3">
        <ServerCard server={servers[0]} />
        <section className="sx-card is-data" aria-label="Vault">
          <h4>Vault (the DataStore key)</h4>
          <pre className="sx-json" aria-label="Stored JSON">
            {JSON.stringify(store, null, 1)}
          </pre>
          <p className="note sx-lock">
            {lockOwner
              ? lockLeft > 0
                ? `Lock: ${lockOwner} holds it, ${Math.ceil(lockLeft)} s until it expires.`
                : `Lock: ${lockOwner}'s lock has expired (older than ${LOCK_SECONDS} s).`
              : "Lock: nobody holds it."}
          </p>
          <div className="sx-meter" role="img" aria-label={lockOwner ? `Lock time left ${Math.ceil(lockLeft)} of ${LOCK_SECONDS} seconds` : "No lock"}>
            <span style={{ width: `${lockOwner ? (lockLeft / LOCK_SECONDS) * 100 : 0}%` }} />
          </div>
          <p className="label">
            version {frame?.version ?? 1} | reads {frame?.reads ?? 0} | writes {frame?.writes ?? 0}
          </p>
        </section>
        <ServerCard server={servers[1]} />
      </div>

      <div className="sx-palette" role="group" aria-label="Operations">
        {OP_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            className={`sx-op kind-${k}`}
            aria-pressed={armed === k}
            title={OP_LABEL[k].help}
            draggable
            onDragStart={(e) => e.dataTransfer.setData("text/plain", k)}
            onClick={() => setArmed((a) => (a === k ? null : k))}
          >
            {OP_LABEL[k].name}
          </button>
        ))}
        <button type="button" className="text-button" onClick={() => { setScenario((s) => ({ ...s, ops: [] })); setSelected(null); }}>
          Clear lanes
        </button>
      </div>
      <p className="note sx-armed" aria-live="polite">
        {armed ? `${OP_LABEL[armed].name}: ${OP_LABEL[armed].help}. Now press a slot.` : "No operation chosen."}
      </p>

      <div className="sx-lanes">
        {([0, 1] as const).map((lane) => (
          <div key={lane} className="sx-lane">
            <span className="sx-lane-name">Server {lane === 0 ? "A" : "B"}</span>
            <div className="sx-track" ref={(el) => { trackRefs.current[lane] = el; }}>
              <div className="sx-cells" role="group" aria-label={`Server ${lane === 0 ? "A" : "B"} timeline`}>
                {Array.from({ length: SLOTS }, (_, slot) => {
                  const op = opAt(scenario.ops, lane, slot);
                  const isSel = selected?.lane === lane && selected.slot === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      data-slot={slot}
                      className={`sx-cell${op ? ` has-op kind-${op.kind}` : ""}${isSel ? " is-selected" : ""}${slot % 5 === 0 ? " is-tick" : ""}`}
                      aria-label={`Server ${lane === 0 ? "A" : "B"}, ${slot * SLOT_SECONDS} seconds, ${op ? OP_LABEL[op.kind].name : "empty"}`}
                      aria-pressed={op ? isSel : undefined}
                      draggable={!!op}
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", `move:${lane}:${slot}`)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => onDrop(e, lane, slot)}
                      onClick={() => onCell(lane, slot)}
                      onKeyDown={(e) => onKey(e, lane, slot)}
                    >
                      <span className="sx-cell-t label" aria-hidden="true">
                        {slot % 5 === 0 ? `${slot * SLOT_SECONDS}s` : ""}
                      </span>
                      <span className="sx-cell-op" aria-hidden="true">
                        {op ? OP_LABEL[op.kind].short : ""}
                      </span>
                    </button>
                  );
                })}
                <span className="sx-playhead" style={{ left: `${playheadPct}%` }} aria-hidden="true" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {sel && selected ? (
        <div className="sx-edit" role="group" aria-label="Selected operation">
          <span className="note">
            Server {selected.lane === 0 ? "A" : "B"} at {selected.slot * SLOT_SECONDS} s: <strong>{OP_LABEL[sel.kind].name}</strong>. {OP_LABEL[sel.kind].help}.
          </span>
          {sel.kind === "leave" ? (
            <label className="sx-field">
              <span className="note">Saves with</span>
              <select
                value={sel.arg ?? "set"}
                onChange={(e) => setScenario((s) => ({ ...s, ops: s.ops.map((o) => (o.lane === sel.lane && o.slot === sel.slot ? { ...o, arg: e.target.value === "update" ? "update" : "set" } : o)) }))}
              >
                <option value="set">SetAsync</option>
                <option value="update">UpdateAsync</option>
              </select>
            </label>
          ) : null}
          <button type="button" className="button small quiet" onClick={() => remove(selected.lane, selected.slot)}>
            Remove
          </button>
        </div>
      ) : null}

      <PlaybackBar pb={pb} horizonMs={trace.horizonMs} />

      <div className="sx-grid sx-grid-2">
        <div>
          <h4 className="sx-h">What happened</h4>
          <Narration frames={trace.frames} t={pb.t} empty="Press Run. Events appear here as the timeline plays." />
        </div>
        <div>
          <h4 className="sx-h">Verdict</h4>
          {lines.length ? (
            <ul className="sx-verdict">
              {lines.map((l, i) => (
                <li key={i} className={`tone-${l.tone}`}>
                  {l.text}
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">Play to the end of the timeline to see the verdict.</p>
          )}
          <h4 className="sx-h">Missions</h4>
          <ul className="sx-missions">
            {MISSION_TEXT.map((m) => (
              <li key={m.key} className={done[m.key] ? "is-done" : ""}>
                <span aria-hidden="true">{done[m.key] ? "[x]" : "[ ]"}</span> <span className="visually-hidden">{done[m.key] ? "Done: " : "Not yet: "}</span>
                {m.label}
                {needed.includes(m.key) ? <span className="label"> (goal)</span> : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function ServerCard({ server }: { server: ServerView }) {
  return (
    <section className={`sx-card is-server${server.alive ? "" : " is-down"}`} aria-label={`Server ${server.name}`}>
      <h4>
        Server {server.name} <span className="label">{server.alive ? "running" : "crashed"}</span>
      </h4>
      <p className="note">Memory (the working copy)</p>
      {server.loaded ? (
        <pre className="sx-json">
          {`coins: ${server.coins}\nitems: ${server.items.length ? server.items.join(", ") : "none"}\nsavable: ${server.savable ? "yes" : "no (lock held elsewhere)"}`}
        </pre>
      ) : (
        <pre className="sx-json is-empty">{server.alive ? "nothing loaded" : "memory lost"}</pre>
      )}
      <p className="label">{server.inFlight ? `${server.inFlight} request${server.inFlight > 1 ? "s" : ""} in flight` : "no requests in flight"}</p>
    </section>
  );
}
