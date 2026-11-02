"use client";

import { useEffect } from "react";
import { clearReading, setReading } from "@/lib/reading";

/** Tells the header ticks which lesson is open and how many steps it has. Renders nothing. */
export function ReadingPosition({ lessonRef, total }: { lessonRef: string; total: number }) {
  useEffect(() => {
    setReading({ ref: lessonRef, total });
    return () => clearReading(lessonRef);
  }, [lessonRef, total]);
  return null;
}
