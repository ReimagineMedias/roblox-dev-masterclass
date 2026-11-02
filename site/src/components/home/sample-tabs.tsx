"use client";

import { useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";

const noop = () => () => {};

export interface SampleTab {
  id: string;
  label: string;
  /** Heading shown above the panel when there are no tabs (no JavaScript, print). */
  heading: string;
}

/**
 * Tabs over panels that are all in the HTML. Without JavaScript every panel
 * shows under its own heading; with it (html.js, set before first paint) only
 * the first shows until this hydrates, so nothing moves when it does.
 */
export function SampleTabs({ label, tabs, panels }: { label: string; tabs: SampleTab[]; panels: ReactNode[] }) {
  const [active, setActive] = useState(0);
  const ready = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (i: number, focus: boolean) => {
    const next = (i + tabs.length) % tabs.length;
    setActive(next);
    if (focus) buttons.current[next]?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const moves: Record<string, number> = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
    const to = moves[e.key];
    if (to === undefined) return;
    e.preventDefault();
    select(to, true);
  };

  return (
    <div className="sample" data-ready={ready ? "" : undefined}>
      <div className="sample-tabs" role="tablist" aria-label={label}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${uid}-tab-${t.id}`}
            className="sample-tab"
            aria-selected={i === active}
            aria-controls={`${uid}-panel-${t.id}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => select(i, false)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {panels.map((panel, i) => {
        const t = tabs[i]!;
        return (
          <div
            key={t.id}
            role="tabpanel"
            id={`${uid}-panel-${t.id}`}
            aria-labelledby={`${uid}-tab-${t.id}`}
            className="sample-panel"
            data-first={i === 0 ? "" : undefined}
            hidden={ready ? i !== active : undefined}
          >
            <h3 className="sample-panel-heading">{t.heading}</h3>
            {panel}
          </div>
        );
      })}
    </div>
  );
}
