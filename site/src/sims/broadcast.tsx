"use client";

import { useEffect, useRef, useState } from "react";
import type { SimComponentProps } from "./names";

/**
 * The arena and the broadcast: one server, two clients and a store.
 * The server's value reaches each client after the latency. A client may
 * change its own copy, but nothing it does travels back up.
 *
 * Presets: "slow" starts at 900 ms latency, "instant" at 0 ms.
 */
interface ClientView {
  value: number;
  /** True while the client shows a value it set itself. */
  local: boolean;
}

export default function BroadcastSim({ preset, onGoal }: SimComponentProps) {
  const [latency, setLatency] = useState(preset === "slow" ? 900 : preset === "instant" ? 0 : 400);
  const [server, setServer] = useState(0);
  const [saved, setSaved] = useState<number | null>(null);
  const [clients, setClients] = useState<ClientView[]>([
    { value: 0, local: false },
    { value: 0, local: false },
  ]);
  const [inFlight, setInFlight] = useState(0);
  const [log, setLog] = useState<string[]>(["Server started. Both clients joined and received coins = 0."]);
  const cheated = useRef(false);
  const goalSent = useRef(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);

  const note = (line: string) => setLog((l) => [line, ...l].slice(0, 6));

  const broadcast = (value: number) => {
    setInFlight((n) => n + 1);
    const t = window.setTimeout(() => {
      setInFlight((n) => n - 1);
      setClients((cs) => {
        const corrected = cs[0]?.local ?? false;
        if (corrected && cheated.current && !goalSent.current) {
          goalSent.current = true;
          window.setTimeout(onGoal, 0);
        }
        return cs.map(() => ({ value, local: false }));
      });
      note(`Broadcast arrived: both clients now show coins = ${value}.`);
    }, latency);
    timers.current.push(t);
  };

  const serverAdd = () => {
    const next = server + 1;
    setServer(next);
    note(`Server: coins = ${next}. Broadcasting to both clients.`);
    broadcast(next);
  };

  const clientSet = (i: number) => {
    setClients((cs) => cs.map((c, idx) => (idx === i ? { value: 99, local: true } : c)));
    if (i === 0) cheated.current = true;
    note(`Client ${i === 0 ? "A" : "B"} set its own coins = 99. The server never hears about it.`);
  };

  const save = () => {
    setSaved(server);
    note(`Server saved coins = ${server} to the store.`);
  };

  const reset = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setServer(0);
    setSaved(null);
    setClients([
      { value: 0, local: false },
      { value: 0, local: false },
    ]);
    setInFlight(0);
    cheated.current = false;
    setLog(["Reset. Both clients show coins = 0."]);
  };

  return (
    <div className="sim-broadcast">
      <div className="sim-grid">
        <section className="sim-pane side-server" aria-label="Server">
          <h4>Server</h4>
          <p className="sim-value">
            <span className="label">coins</span>
            <span className="sim-number">{server}</span>
          </p>
          <div className="sim-actions">
            <button type="button" className="button small" onClick={serverAdd}>
              Add a coin
            </button>
            <button type="button" className="button small quiet" onClick={save}>
              Save
            </button>
          </div>
        </section>
        {clients.map((c, i) => (
          <section key={i} className={`sim-pane side-client${c.local ? " is-local" : ""}`} aria-label={`Client ${i === 0 ? "A" : "B"}`}>
            <h4>Client {i === 0 ? "A" : "B"}</h4>
            <p className="sim-value">
              <span className="label">coins</span>
              <span className="sim-number">{c.value}</span>
            </p>
            <p className="sim-flag note">{c.local ? "Local change, not on the server" : c.value === server ? "Matches the server" : "Waiting for the broadcast"}</p>
            <div className="sim-actions">
              <button type="button" className="button small quiet" onClick={() => clientSet(i)}>
                Set coins to 99 here
              </button>
            </div>
          </section>
        ))}
        <section className="sim-pane side-data" aria-label="Stored data">
          <h4>Store</h4>
          <p className="sim-value">
            <span className="label">saved coins</span>
            <span className={saved === null ? "sim-number sim-empty" : "sim-number"}>{saved ?? "Empty"}</span>
          </p>
          <p className="note">Only the server writes here.</p>
        </section>
      </div>
      <div className="sim-controls">
        <label className="sim-slider">
          <span className="note">Latency</span>
          <input type="range" min={0} max={1500} step={50} value={latency} onChange={(e) => setLatency(Number(e.target.value))} />
          <span className="label">{latency} ms</span>
        </label>
        <span className="label" aria-live="polite">
          {inFlight ? `${inFlight} broadcast${inFlight > 1 ? "s" : ""} in flight` : "Nothing in flight"}
        </span>
        <button type="button" className="text-button" onClick={reset}>
          Reset
        </button>
      </div>
      <ol className="sim-log" aria-label="What happened, newest first">
        {log.map((line, i) => (
          <li key={`${log.length}-${i}`}>{line}</li>
        ))}
      </ol>
    </div>
  );
}
