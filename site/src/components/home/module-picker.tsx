"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { HomeModule } from "@/lib/content/home";

interface ModulePickerProps {
  modules: (HomeModule & { hours: string; startHours: string })[];
}

/**
 * Every module as a tile; choosing one shows its lessons underneath. Without
 * JavaScript the tiles are hidden and every module's lessons are listed.
 */
export function ModulePicker({ modules }: ModulePickerProps) {
  const [active, setActive] = useState(0);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <div className="mod-picker">
      <ol className="mod-tiles">
        {modules.map((m, i) => (
          <li key={m.id}>
            <button type="button" className="mod-tile" aria-expanded={i === active} aria-controls={`${uid}-${m.id}`} onClick={() => setActive(i)}>
              <span className="mod-tile-n label">{m.label}</span>
              <span className="mod-tile-title">{m.title}</span>
              <span className="mod-tile-meta label">
                {m.lessons.length} lessons, {m.hours} h
              </span>
            </button>
          </li>
        ))}
      </ol>
      {modules.map((m, i) => (
        <section key={m.id} id={`${uid}-${m.id}`} className="mod-panel" data-open={i === active ? "" : undefined} aria-labelledby={`${uid}-${m.id}-title`}>
          <div className="mod-panel-intro">
            <h3 id={`${uid}-${m.id}-title`}>
              {m.label}: {m.title}
            </h3>
            <p>{m.summary}</p>
            <p className="note">
              {m.lessons.length} lessons, about {m.hours} hours.{" "}
              {m.before === 0 ? "Everyone starts here." : `You reach it after about ${m.startHours} hours of the course.`}
            </p>
            <Link className="button small quiet" href={`/learn/${m.id}/`}>
              Open {m.label === "Start here" ? "the first module" : m.label}
            </Link>
          </div>
          <ol className="mod-lessons">
            {m.lessons.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>{l.title}</Link>
                {l.written ? null : <span className="label"> Being written</span>}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
