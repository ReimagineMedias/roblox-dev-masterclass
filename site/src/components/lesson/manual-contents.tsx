"use client";

import { useEffect, useRef, useState } from "react";
import { clampStep, stepAtScroll } from "@/lib/position";
import { getProgress, updateProgress } from "@/lib/progress";

interface Section {
  id: string;
  number: number;
  title: string;
}

/** How long a step you arrive at is marked, in ms; matches the arrive animation. */
const ARRIVE_MS = 900;

/**
 * The contents of a Manual page. It follows the scroll, and it shares its
 * position with Lesson mode: the section you are reading is saved as the lesson's
 * step, so switching to Lesson (or leaving by any other link) opens that step,
 * and a manual opened from a step opens at it.
 */
export function ManualContents({ sections, lessonRef, lessonTitle }: { sections: Section[]; lessonRef: string; lessonTitle: string }) {
  const [current, setCurrent] = useState(sections[0]?.id);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const headings = sections.flatMap(({ id }) => {
      const section = document.getElementById(id);
      return section ? [section] : [];
    });
    if (headings.length === 0) return;

    const save = (id: string) => {
      const index = sections.findIndex((s) => s.id === id);
      const section = sections[index];
      if (!section) return;
      updateProgress((draft) => {
        // A finished lesson read to its last section is still finished: only a different section moves the step.
        if (clampStep(draft.steps[lessonRef] ?? 0, sections.length) !== index) draft.steps[lessonRef] = index;
        draft.last = { lesson: lessonRef, step: draft.steps[lessonRef] ?? index, title: lessonTitle, stepTitle: section.title, at: new Date().toISOString() };
      });
    };
    const arrive = (id: string) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const heading = document.getElementById(`${id}-title`);
      if (!heading) return;
      heading.classList.remove("is-arrived");
      void heading.offsetWidth;
      heading.classList.add("is-arrived");
      window.setTimeout(() => heading.classList.remove("is-arrived"), ARRIVE_MS);
    };

    // Reading starts where the lesson stopped, unless the link already names a section.
    let timer = 0;
    if (!location.hash) {
      const saved = getProgress().steps[lessonRef] ?? 0;
      const target = headings[saved];
      if (saved > 0 && saved < headings.length && target) {
        target.scrollIntoView({ block: "start", behavior: "instant" });
        arrive(target.id);
      }
    } else {
      const target = headings.find((section) => "#" + section.id === location.hash);
      if (target) arrive(target.id);
    }

    // The scroll only counts as reading once the page has settled at its starting place.
    let armed = false;
    timer = window.setTimeout(() => {
      armed = true;
    }, 600);

    let observer: IntersectionObserver;
    const connect = () => {
      observer?.disconnect();
      const top = Math.ceil((document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0) + 32);
      const bottom = Math.max(0, window.innerHeight - top - 1);
      observer = new IntersectionObserver(() => {
        const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
        const index = stepAtScroll(
          headings.map((section) => section.getBoundingClientRect().top),
          top,
          atEnd,
        );
        const active = headings[index];
        if (!active || headings[0]!.getBoundingClientRect().top > top) return;
        setCurrent(active.id);
        if (armed) save(active.id);
      }, { rootMargin: `-${top}px 0px -${bottom}px 0px` });
      for (const heading of headings) observer.observe(heading);
    };
    const followHash = () => {
      const target = headings.find((section) => "#" + section.id === location.hash);
      if (!target) return;
      setCurrent(target.id);
      save(target.id);
    };
    followHash();
    connect();
    window.addEventListener("hashchange", followHash);
    window.addEventListener("resize", connect);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("hashchange", followHash);
      window.removeEventListener("resize", connect);
    };
  }, [sections, lessonRef, lessonTitle]);

  // Where the contents scroll sideways (a phone), keep the current section in view.
  useEffect(() => {
    const ol = list.current;
    const link = ol?.querySelector<HTMLElement>("[aria-current=location]");
    if (!ol || !link || ol.scrollWidth <= ol.clientWidth) return;
    ol.scrollLeft = link.offsetLeft - (ol.clientWidth - link.offsetWidth) / 2;
  }, [current]);

  return (
    <nav className="manual-toc" aria-label="Contents">
      <p className="label">Contents</p>
      <ol ref={list}>
        {sections.map((section) => (
          <li key={section.id} className={current === section.id ? "is-current" : undefined}>
            <a href={`#${section.id}`} aria-current={current === section.id ? "location" : undefined}>
              <span className="rail-n">{section.number}</span>
              <span className="toc-title">{section.title}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
