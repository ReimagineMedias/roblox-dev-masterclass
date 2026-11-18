"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SimComponentProps } from "./names";
import { CodeBlock, Field, Goals, Seg } from "./lab-parts";
import {
  ARCHETYPES,
  DAYS,
  KNOBS,
  PRESETS,
  REASON_TEXT,
  REPAIR_EVERY,
  allInBands,
  dailySource,
  luau,
  sanitize,
  simulateAll,
  type ArchetypeId,
  type ArchetypeResult,
  type EcoScenario,
  type Knobs,
} from "./models/economy";
import { useScenario } from "./ui/use-scenario";
import "./pro-sims.css";

/**
 * The coin economy as a bathtub: faucets pour coins in, drains take them out, over 30 days
 * for three player types. Presets: no-rebuild (default), event, game, stingy.
 * The knobs live in the URL hash as #economy-bathtub=<base64url JSON>.
 */

const ANCHOR = "economy-bathtub";
const DEFAULT_PRESET = "no-rebuild";

const presetKey = (p?: string) => (p && Object.hasOwn(PRESETS, p) ? p : DEFAULT_PRESET);
const coins = (n: number) => `${Math.round(n).toLocaleString("en-US")}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

export default function EconomyBathtub({ preset, onGoal }: SimComponentProps) {
  const start = presetKey(preset);
  const { scenario, setScenario, fromLink, copyLink, copied } = useScenario<EcoScenario>(ANCHOR, () => ({ v: 1, knobs: { ...PRESETS[start]!.knobs } }), sanitize);
  const [chosen, setChosen] = useState<string | null>(fromLink ? null : start);
  const [focus, setFocus] = useState<ArchetypeId>("Grinder");
  const [edited, setEdited] = useState(false);
  const sent = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const k = scenario.knobs;

  const results = useMemo(() => simulateAll(k), [k]);
  const solved = allInBands(results);
  const done = edited && solved;

  useEffect(() => {
    if (fromLink) rootRef.current?.scrollIntoView({ block: "center" });
  }, [fromLink]);

  useEffect(() => {
    if (done && !sent.current) {
      sent.current = true;
      onGoal();
    }
  }, [done, onGoal]);

  const setKnob = (key: keyof Knobs, value: number) => {
    setScenario((s) => ({ ...s, knobs: { ...s.knobs, [key]: value } }));
    setChosen(null);
    setEdited(true);
  };
  const loadPreset = (key: string) => {
    const p = PRESETS[key];
    if (!p) return;
    setScenario({ v: 1, knobs: { ...p.knobs } });
    setChosen(key);
    setEdited(false);
  };

  const focused = results.find((r) => r.id === focus) ?? results[0]!;
  const arch = ARCHETYPES.find((a) => a.id === focus) ?? ARCHETYPES[0]!;
  const intro = chosen ? PRESETS[chosen]?.text : "Your own numbers.";
  const summary = results.map((r) => `${r.id} ends with ${coins(r.balance)} coins, ${REASON_TEXT[r.reason]}.`).join(" ");

  return (
    <div className="lab" ref={rootRef} id={ANCHOR} aria-label="Economy bathtub">
      <div className="lab-row">
        <Seg label="Scenario" value={chosen} options={Object.entries(PRESETS).map(([id, p]) => ({ id, label: p.label }))} onChange={loadPreset} />
        <button type="button" className="text-button" onClick={copyLink}>
          {copied ? "Link copied" : "Copy a link to these numbers"}
        </button>
      </div>
      <p className="note lab-hint">
        {intro} Turn the faucet and drain sliders. Each chart is one player type&apos;s coin balance over {DAYS} days; the shaded strip is the balance it should end in.
      </p>
      <div className="lab-layout">
        <div className="lab-col">
          <Seg label="Player type in the tub" value={focus} options={ARCHETYPES.map((a) => ({ id: a.id, label: a.id }))} onChange={setFocus} />
          <Tub result={focused} knobs={k} />
          <div className="eco-charts">
            {results.map((r) => (
              <BalanceChart key={r.id} result={r} selected={r.id === focus} onSelect={() => setFocus(r.id)} />
            ))}
          </div>
          <p className="note lab-hint">
            A {arch.id} plays {arch.drills} drills a day, picks up {arch.padsPerDrill} pads and knocks out {arch.crawlersPerDrill} crawlers a drill, and buys {arch.shieldsPerDay} shield{arch.shieldsPerDay === 1 ? "" : "s"} a day.
          </p>
        </div>
        <div className="lab-col">
          <div className="lab-box">
            <h4>Goal</h4>
            <Goals parts={results.map((r) => `${r.id} ends inside its bands`)} done={results.map((r) => r.ok)} />
            <p className="note lab-hint" style={{ marginTop: "0.4rem" }}>
              {done ? "All three player types end inside their bands." : solved && !edited ? "These numbers already work. Change a faucet or drain to make the fix your own." : "Change the numbers until all three marks say Done."}
            </p>
          </div>
          <div className="lab-box">
            <h4>Faucets (sources)</h4>
            {KNOBS.filter((s) => s.kind === "source").map((s) => (
              <Field key={s.key} id={`eco-${s.key}`} label={s.label} min={s.min} max={s.max} step={s.step} value={k[s.key]} onChange={(v) => setKnob(s.key, v)} display={s.key === "eventMultiplier" ? `${k[s.key]}x` : String(k[s.key])} />
            ))}
          </div>
          <div className="lab-box">
            <h4>Drains (sinks)</h4>
            {KNOBS.filter((s) => s.kind === "sink").map((s) => (
              <Field key={s.key} id={`eco-${s.key}`} label={s.label} min={s.min} max={s.max} step={s.step} value={k[s.key]} onChange={(v) => setKnob(s.key, v)} display={s.key === "upgradeScale" ? `${k[s.key]}%` : String(k[s.key])} />
            ))}
            <p className="note lab-hint">Repairs cost the price once every {REPAIR_EVERY} drills. Each rebuild resets the upgrade tracks so a player buys them again.</p>
          </div>
          <div className="lab-box">
            <h4>After {DAYS} days</h4>
            <table className="eco-table">
              <thead>
                <tr>
                  <th scope="col">Type</th>
                  <th scope="col">Balance</th>
                  <th scope="col">Spent</th>
                  <th scope="col">
                    Upkeep <span className="label">max {pct(ARCHETYPES[0]!.maxUpkeepShare)}</span>
                  </th>
                  <th scope="col">Bought</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => {
                  const a = ARCHETYPES.find((x) => x.id === r.id)!;
                  return (
                    <tr key={r.id} className={r.ok ? "is-ok" : "is-bad"}>
                      <th scope="row">{r.id}</th>
                      <td>
                        {coins(r.balance)} <span className="label">/ {coins(a.maxBalance)}</span>
                      </td>
                      <td>
                        {pct(r.sinkRatio)} <span className="label">min {pct(a.minSinkRatio)}</span>
                      </td>
                      <td>{pct(r.upkeepShare)}</td>
                      <td>{r.upgradesBought}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <ul className="lab-checks" style={{ marginTop: "0.5rem" }}>
              {results.map((r) => (
                <li key={r.id}>
                  <span className={`lab-mark ${r.ok ? "is-ok" : "is-bad"}`}>{r.ok ? "OK" : "Off"}</span>
                  <span>
                    {r.id}: {REASON_TEXT[r.reason]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <CodeBlock title="These numbers in EconomyModel.config" code={luau(k)} />
      <p className="visually-hidden" role="status" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}

/** The tub for one player type: faucets on the left, drains below, water at the final balance. */
function Tub({ result, knobs }: { result: ArchetypeResult; knobs: Knobs }) {
  const a = ARCHETYPES.find((x) => x.id === result.id)!;
  const perDay = (n: number) => n / DAYS;
  const pads = a.drills * a.padsPerDrill * knobs.coinValue * knobs.eventMultiplier;
  const survival = a.drills * knobs.survivalBonus;
  const crawlers = a.drills * a.crawlersPerDrill * knobs.crawlerBounty;
  const quests = knobs.questPerDay;
  const totalIn = dailySource(a, knobs);
  const upkeep = result.days.reduce((s, d) => s + d.upkeep, 0);
  const upgrades = result.days.reduce((s, d) => s + d.upgrades, 0);
  const repairs = Math.min(upkeep, a.drills * (knobs.repairPrice / REPAIR_EVERY) * DAYS);
  const shields = upkeep - repairs;

  // The rim is the top of the band; water above it spills over.
  const W = 360;
  const H = 224;
  const tub = { x: 120, y: 40, w: 170, h: 130 };
  const level = Math.min(1.18, a.maxBalance > 0 ? result.balance / a.maxBalance : 0);
  const waterH = Math.max(2, tub.h * Math.min(1, level));
  const spill = level > 1;
  const faucets = [
    { label: "Pads", v: pads },
    { label: "Survival", v: survival },
    { label: "Crawlers", v: crawlers },
    { label: "Quests", v: quests },
  ];
  const drains = [
    { label: "Repairs", v: perDay(repairs) },
    { label: "Shields", v: perDay(shields) },
    { label: "Upgrades", v: perDay(upgrades) },
  ];
  const maxFlow = Math.max(1, ...faucets.map((f) => f.v), ...drains.map((d) => d.v));
  const thick = (v: number) => (v <= 0 ? 0 : 2 + (v / maxFlow) * 10);

  return (
    <div className="lab-stage">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${a.id}'s tub. In: ${coins(totalIn)} coins a day. Out on average: ${coins(perDay(result.totalSpent))} a day. Ends with ${coins(result.balance)} coins against a top of ${coins(a.maxBalance)}.`}>
        {faucets.map((f, i) => {
          const y = 52 + i * 30;
          return (
            <g key={f.label}>
              <text className="svg-text" x={4} y={y + 4} fontSize={11}>
                {f.label} {coins(f.v)}
              </text>
              {f.v > 0 ? <path d={`M 84 ${y} H ${tub.x + 6} V ${tub.y + 8}`} className="svg-line" style={{ stroke: "var(--pad)", strokeWidth: thick(f.v), opacity: 0.8 }} /> : <path d={`M 84 ${y} H 100`} className="svg-line svg-dash" style={{ stroke: "var(--line-strong)" }} />}
            </g>
          );
        })}
        <rect x={tub.x} y={tub.y + tub.h - waterH} width={tub.w} height={waterH} className="eco-water" fill={spill ? "color-mix(in srgb, var(--bad) 45%, var(--panel))" : "color-mix(in srgb, var(--pad) 45%, var(--panel))"} />
        {spill ? <path d={`M ${tub.x + tub.w} ${tub.y} q 14 4 16 ${tub.h * 0.6}`} className="svg-line" style={{ stroke: "var(--bad)", strokeWidth: 5 }} /> : null}
        <path d={`M ${tub.x} ${tub.y} V ${tub.y + tub.h} H ${tub.x + tub.w} V ${tub.y}`} className="svg-line" style={{ stroke: "var(--ink)", strokeWidth: 3 }} />
        <text className="svg-text" x={tub.x + tub.w / 2} y={tub.y - 8} fontSize={11} textAnchor="middle">
          top of band {coins(a.maxBalance)}
        </text>
        <text className="svg-text" x={tub.x + tub.w / 2} y={tub.y + tub.h - Math.min(waterH, tub.h) + 16} fontSize={13} textAnchor="middle" style={{ fontWeight: 600 }}>
          {coins(result.balance)}
        </text>
        {drains.map((d, i) => {
          const x = tub.x + 10 + i * 75;
          return (
            <g key={d.label}>
              {d.v > 0 ? <path d={`M ${x} ${tub.y + tub.h} V ${H - 34}`} className="svg-line" style={{ stroke: "var(--copper)", strokeWidth: thick(d.v) }} /> : null}
              <text className="svg-text" x={x} y={H - 18} fontSize={10.5} textAnchor="middle">
                {d.label}
              </text>
              <text className="svg-text" x={x} y={H - 5} fontSize={10.5} textAnchor="middle">
                {coins(d.v)}
              </text>
            </g>
          );
        })}
        <text className="svg-text" x={W - 4} y={18} fontSize={10.5} textAnchor="end">
          coins a day
        </text>
      </svg>
    </div>
  );
}

/** One player type's balance, day by day, with its target band shaded. */
function BalanceChart({ result, selected, onSelect }: { result: ArchetypeResult; selected: boolean; onSelect: () => void }) {
  const a = ARCHETYPES.find((x) => x.id === result.id)!;
  const W = 200;
  const H = 110;
  const pad = { l: 6, r: 6, t: 8, b: 16 };
  const peak = Math.max(a.maxBalance * 1.3, ...result.days.map((d) => d.balance));
  const x = (day: number) => pad.l + ((day - 1) / (DAYS - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - (v / peak) * (H - pad.t - pad.b);
  const points = result.days.map((d) => `${x(d.day).toFixed(1)},${y(d.balance).toFixed(1)}`).join(" ");
  const last = result.days.at(-1);
  return (
    <button type="button" className={`eco-chart${selected ? " is-selected" : ""}`} aria-pressed={selected} onClick={onSelect} aria-label={`${a.id}: ends with ${coins(result.balance)} coins, band 0 to ${coins(a.maxBalance)}, ${REASON_TEXT[result.reason]}. Show this player in the tub.`}>
      <span className="eco-chart-head">
        <strong>{a.id}</strong>
        <span className={`lab-mark ${result.ok ? "is-ok" : "is-bad"}`}>{result.ok ? "OK" : "Off"}</span>
      </span>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <rect x={pad.l} y={y(a.maxBalance)} width={W - pad.l - pad.r} height={y(a.minBalance) - y(a.maxBalance)} fill="color-mix(in srgb, var(--ok) 16%, transparent)" />
        <line x1={pad.l} x2={W - pad.r} y1={y(a.maxBalance)} y2={y(a.maxBalance)} className="svg-grid svg-dash" style={{ stroke: "var(--ok)" }} />
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} className="svg-grid svg-grid-strong" />
        <polyline points={points} className="svg-line" style={{ stroke: "var(--pad)" }} />
        {last ? <circle cx={x(last.day)} cy={y(last.balance)} r={4} fill={result.ok ? "var(--ok)" : "var(--bad)"} /> : null}
        <text className="svg-text" x={pad.l} y={H - 3} fontSize={9.5}>
          day 1
        </text>
        <text className="svg-text" x={W - pad.r} y={H - 3} fontSize={9.5} textAnchor="end">
          day {DAYS}
        </text>
      </svg>
      <span className="label">
        ends {coins(result.balance)} | band 0 to {coins(a.maxBalance)}
      </span>
    </button>
  );
}
