"use client";

import { useEffect, useRef, useState } from "react";
import type { SimComponentProps } from "./names";
import { Check, CodeBlock, Field, Goals, Seg } from "./lab-parts";
import { advance, compute, DEVICES, EMPTY_PROGRESS, LIST_ITEMS, luau, PRESETS, presetOf, type Axis, type UiConfig, type Viewport } from "./udim2/layout";

/**
 * A phone-shaped viewport and one UI element whose UDim2 you edit.
 * Presets: "shop" (default), "shop-offset", "corner-button", "square-avatar".
 */
const SIZING = {
  offset: { label: "Offset", apply: (c: UiConfig): UiConfig => ({ ...c, sizeX: { scale: 0, offset: 400 }, sizeY: { scale: 0, offset: 480 }, uiScale: false }) },
  scale: { label: "Scale", apply: (c: UiConfig): UiConfig => ({ ...c, sizeX: { scale: 0.5, offset: 0 }, sizeY: { scale: 0.6, offset: 0 }, uiScale: false }) },
  uiscale: { label: "Offset + UIScale", apply: (c: UiConfig): UiConfig => ({ ...c, sizeX: { scale: 0, offset: 400 }, sizeY: { scale: 0, offset: 480 }, uiScale: true }) },
} as const;
type SizingKey = keyof typeof SIZING;

const same = (a: Axis, b: Axis) => a.scale === b.scale && a.offset === b.offset;
const sizingOf = (c: UiConfig): SizingKey | null => {
  for (const k of Object.keys(SIZING) as SizingKey[]) {
    const t = SIZING[k].apply(c);
    if (same(t.sizeX, c.sizeX) && same(t.sizeY, c.sizeY) && t.uiScale === c.uiScale) return k;
  }
  return null;
};

const MAX_STAGE_HEIGHT = 420;

export default function Udim2Phone({ preset, onGoal }: SimComponentProps) {
  const start = presetOf(preset);
  const [key, setKey] = useState(start.key);
  const [cfg, setCfg] = useState<UiConfig>(start.preset.config);
  const [view, setView] = useState<Viewport>(start.preset.viewport);
  const [progress, setProgress] = useState(EMPTY_PROGRESS);
  const progressRef = useRef(EMPTY_PROGRESS);
  const sent = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(340);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail(Math.max(160, el.clientWidth - 24)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const commit = (nextCfg: UiConfig, nextView: Viewport, nextKey = key) => {
    setCfg(nextCfg);
    setView(nextView);
    const r = advance(nextKey, progressRef.current, nextCfg, nextView);
    progressRef.current = r.progress;
    setProgress(r.progress);
    if (r.done && !sent.current) {
      sent.current = true;
      onGoal();
    }
  };

  // The preset's own starting state can already satisfy the first goal part.
  useEffect(() => {
    const r = advance(key, progressRef.current, cfg, view);
    progressRef.current = r.progress;
    setProgress(r.progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once for the starting state
  }, []);

  const choosePreset = (name: string) => {
    const p = presetOf(name);
    setKey(p.key);
    progressRef.current = EMPTY_PROGRESS;
    setProgress(EMPTY_PROGRESS);
    commit(p.preset.config, p.preset.viewport, p.key);
  };

  const setAxis = (field: "sizeX" | "sizeY" | "posX" | "posY", part: keyof Axis, v: number) => commit({ ...cfg, [field]: { ...cfg[field], [part]: v } }, view);

  const l = compute(cfg, view);
  const preDef = PRESETS[key] ?? start.preset;
  const device = DEVICES.find((d) => (d.w === view.w && d.h === view.h) || (d.h === view.w && d.w === view.h));
  const k = Math.min(1, avail / view.w, MAX_STAGE_HEIGHT / view.h);
  const showSizing = key === "shop" || key === "shop-offset";
  const s = l.scale;
  const r = (n: number) => String(Math.round(n * 100) / 100);
  const edges = (["left", "top", "right", "bottom"] as const).filter((e) => l.touching[e]);
  const summary = `${preDef.element}: AbsoluteSize ${r(l.width)} by ${r(l.height)}, AbsolutePosition ${r(l.x)}, ${r(l.y)} on a ${view.w} by ${view.h} screen. ${edges.length ? `Touches or crosses the ${edges.join(" and ")} edge.` : "Inside the screen."}`;
  const isButton = key === "corner-button";

  return (
    <div className="lab" aria-label="UDim2 phone">
      <div className="lab-row">
        <Seg label="Preset" value={key} options={Object.entries(PRESETS).map(([id, v]) => ({ id, label: v.label }))} onChange={choosePreset} />
      </div>
      <div className="lab-layout">
        <div className="lab-col">
          <div className="ui-device" ref={box} style={{ minHeight: Math.min(view.h * k, MAX_STAGE_HEIGHT) + 24 }}>
            <div style={{ width: view.w * k, height: view.h * k, position: "relative" }}>
              <div className="ui-screen" role="img" aria-label={`A ${view.w} by ${view.h} pixel screen showing ${preDef.element}. ${summary}`} style={{ width: view.w, height: view.h, transform: `scale(${k})` }}>
                {l.outside ? <div className="ui-ghost" style={{ left: l.x - 3, top: l.y - 3, width: l.width + 6, height: l.height + 6 }} /> : null}
                <div
                  className={`ui-el${l.outside ? " is-out" : ""}`}
                  style={{
                    left: l.x,
                    top: l.y,
                    width: l.width,
                    height: l.height,
                    gap: 8 * s,
                    padding: 8 * s,
                    fontSize: 22 * s,
                    borderWidth: 3 * s,
                    borderRadius: (isButton ? 36 : 12) * s,
                  }}
                >
                  {cfg.list ? (
                    LIST_ITEMS.map((n) => (
                      <div key={n} className="ui-item" style={{ height: 40 * s, fontSize: 18 * s }}>
                        {n}
                      </div>
                    ))
                  ) : (
                    <div className="ui-title">{isButton ? "Shop" : preDef.element}</div>
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="lab-row">
            <Seg label="Device" value={device?.id ?? null} options={DEVICES.map((d) => ({ id: d.id, label: d.label }))} onChange={(id) => {
              const d = DEVICES.find((x) => x.id === id);
              if (d) commit(cfg, view.w > view.h ? { w: d.h, h: d.w } : { w: d.w, h: d.h });
            }} />
            <button type="button" className="button small quiet" onClick={() => commit(cfg, { w: view.h, h: view.w })}>
              Rotate
            </button>
          </div>
          <div className="lab-box">
            <h4>Screen size</h4>
            <Field id="vw" label="Width" min={200} max={1400} step={1} value={view.w} onChange={(v) => commit(cfg, { ...view, w: v })} display={`${view.w} px`} />
            <Field id="vh" label="Height" min={200} max={1400} step={1} value={view.h} onChange={(v) => commit(cfg, { ...view, h: v })} display={`${view.h} px`} />
          </div>
        </div>
        <div className="lab-col">
          <div className="lab-box">
            <h4>Goal</h4>
            {key !== start.key ? <p className="note lab-hint">{preDef.goal}</p> : null}
            <Goals parts={preDef.parts} done={[progress.first, progress.second]} />
          </div>
          <div className="lab-box">
            <h4>Computed</h4>
            <dl className="lab-dl">
              <dt>AbsoluteSize</dt>
              <dd>
                {r(l.width)} x {r(l.height)} px
              </dd>
              <dt>AbsolutePosition</dt>
              <dd>
                {r(l.x)}, {r(l.y)} px
              </dd>
              <dt>Edge gaps</dt>
              <dd>
                L {r(l.margin.left)} T {r(l.margin.top)} R {r(l.margin.right)} B {r(l.margin.bottom)}
              </dd>
              <dt>UIScale</dt>
              <dd>{cfg.uiScale ? r(l.scale) : "off (1)"}</dd>
              <dt>Status</dt>
              <dd style={{ color: l.outside ? "var(--bad)" : "var(--ok)" }}>{l.outside ? `Off screen: ${edges.join(", ")}` : l.touching.any ? `Touching: ${edges.join(", ")}` : "Inside the screen"}</dd>
              {cfg.list ? (
                <>
                  <dt>List content</dt>
                  <dd style={{ color: l.listOverflow ? "var(--bad)" : undefined }}>
                    {r(l.listContent)} px {l.listOverflow ? "(taller than the panel, clipped)" : "(fits)"}
                  </dd>
                </>
              ) : null}
            </dl>
          </div>
          {showSizing ? (
            <div className="lab-box">
              <h4>Shop panel sizing</h4>
              <Seg label="Sizing mode" value={sizingOf(cfg)} options={(Object.keys(SIZING) as SizingKey[]).map((id) => ({ id, label: SIZING[id].label }))} onChange={(id) => commit(SIZING[id].apply(cfg), view)} />
            </div>
          ) : null}
          <div className="lab-box">
            <h4>Size</h4>
            <Field id="sx" label="Scale X" min={0} max={1.5} step={0.05} value={cfg.sizeX.scale} onChange={(v) => setAxis("sizeX", "scale", v)} display={r(cfg.sizeX.scale)} />
            <Field id="ox" label="Offset X" min={0} max={1000} step={1} value={cfg.sizeX.offset} onChange={(v) => setAxis("sizeX", "offset", v)} display={`${cfg.sizeX.offset} px`} />
            <Field id="sy" label="Scale Y" min={0} max={1.5} step={0.05} value={cfg.sizeY.scale} onChange={(v) => setAxis("sizeY", "scale", v)} display={r(cfg.sizeY.scale)} />
            <Field id="oy" label="Offset Y" min={0} max={1000} step={1} value={cfg.sizeY.offset} onChange={(v) => setAxis("sizeY", "offset", v)} display={`${cfg.sizeY.offset} px`} />
          </div>
          <div className="lab-box">
            <h4>Position and anchor point</h4>
            <Field id="px" label="Scale X" min={-0.5} max={1.5} step={0.05} value={cfg.posX.scale} onChange={(v) => setAxis("posX", "scale", v)} display={r(cfg.posX.scale)} />
            <Field id="pox" label="Offset X" min={-600} max={1000} step={1} value={cfg.posX.offset} onChange={(v) => setAxis("posX", "offset", v)} display={`${cfg.posX.offset} px`} />
            <Field id="py" label="Scale Y" min={-0.5} max={1.5} step={0.05} value={cfg.posY.scale} onChange={(v) => setAxis("posY", "scale", v)} display={r(cfg.posY.scale)} />
            <Field id="poy" label="Offset Y" min={-600} max={1000} step={1} value={cfg.posY.offset} onChange={(v) => setAxis("posY", "offset", v)} display={`${cfg.posY.offset} px`} />
            <Field id="ax" label="Anchor X" min={0} max={1} step={0.05} value={cfg.anchorX} onChange={(v) => commit({ ...cfg, anchorX: v }, view)} display={r(cfg.anchorX)} />
            <Field id="ay" label="Anchor Y" min={0} max={1} step={0.05} value={cfg.anchorY} onChange={(v) => commit({ ...cfg, anchorY: v }, view)} display={r(cfg.anchorY)} />
          </div>
          <div className="lab-box">
            <h4>Modifiers</h4>
            <div className="lab-row">
              <Check label="UIAspectRatioConstraint" checked={cfg.aspect.on} onChange={(v) => commit({ ...cfg, aspect: { ...cfg.aspect, on: v } }, view)} />
              <Check label="UIListLayout" checked={cfg.list} onChange={(v) => commit({ ...cfg, list: v }, view)} />
              <Check label="UIScale on the ScreenGui" checked={cfg.uiScale} onChange={(v) => commit({ ...cfg, uiScale: v }, view)} />
            </div>
            {cfg.aspect.on ? <Field id="ar" label="AspectRatio" min={0.5} max={2.5} step={0.05} value={cfg.aspect.ratio} onChange={(v) => commit({ ...cfg, aspect: { ...cfg.aspect, ratio: v } }, view)} display={r(cfg.aspect.ratio)} /> : null}
            <p className="note lab-hint">UIScale here is Beacon Yard&apos;s clamp: the shorter side over 720, kept between 0.65 and 1.4. The aspect constraint fits within the size box.</p>
          </div>
        </div>
      </div>
      <CodeBlock title="The same element in Luau" code={luau(cfg, view, preDef.element)} />
      <p className="visually-hidden" role="status" aria-live="polite">
        {summary}
      </p>
    </div>
  );
}
