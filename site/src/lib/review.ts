import { z } from "zod";
import type { Progress } from "./progress";

/**
 * Spaced review: a plain Leitner box scheduler. No storage, no clock and no
 * React in this file, so it is easy to test; `progress.ts` keeps the state and
 * the review page passes "today" in.
 *
 * Five boxes. A card you get right moves up a box and comes back after a longer
 * gap; a card you miss goes back to box 1 and comes back tomorrow. Days are
 * local calendar days ("2026-11-23"), never timestamps, so "due today" means
 * the same thing at 9 am and at 11 pm.
 */

export const MAX_BOX = 5;
/** Days until a card is due again, indexed by the box it was just placed in. */
export const BOX_GAP_DAYS = [0, 1, 2, 4, 8, 16] as const;
/** How many cards one sitting offers; a learner can always start another round. */
export const SESSION_SIZE = 8;
/** At most this many never-seen cards join a sitting, so review is not a flood of new things. */
export const NEW_PER_SESSION = 4;
/**
 * A streak survives this many missed days in a row. One rest day is part of
 * the design, not a failure; a longer break simply starts a new run.
 */
export const REST_DAYS_ALLOWED = 1;

const dayString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const reviewCardSchema = z.object({
  box: z.number().int().min(1).max(MAX_BOX),
  /** First day the card is due. */
  due: dayString,
  /** Day of the last answer. */
  last: dayString,
  /** Times answered, right or wrong. */
  seen: z.number().int().min(0),
  /** Times it went back to box 1 after a miss. */
  misses: z.number().int().min(0),
});

export const reviewStreakSchema = z.object({
  /** Days in the current run of practice. */
  days: z.number().int().min(0),
  /** Longest run ever; it is never lowered. */
  best: z.number().int().min(0),
  /** Day of the last sitting, or null before the first. */
  last: dayString.nullable(),
});

export const reviewStateSchema = z.object({
  /** quizReview item id -> card */
  cards: z.record(z.string(), reviewCardSchema),
  streak: reviewStreakSchema,
});

export type ReviewCard = z.infer<typeof reviewCardSchema>;
export type ReviewStreak = z.infer<typeof reviewStreakSchema>;
export type ReviewState = z.infer<typeof reviewStateSchema>;

/** Standalone questions and lessons without a saved step or completion stay out of review. */
export function eligibleReviewIds(
  questions: readonly { id: string; lesson?: string }[],
  { completed, steps }: Pick<Progress, "completed" | "steps">,
): string[] {
  return questions.flatMap(({ id, lesson }) =>
    lesson && (Object.hasOwn(completed, lesson) || Object.hasOwn(steps, lesson)) ? [id] : [],
  );
}

export function emptyReview(): ReviewState {
  return { cards: {}, streak: { days: 0, best: 0, last: null } };
}

/** The local calendar day of `date`, as "YYYY-MM-DD". */
export function dayOf(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Whole days from `from` to `to` (negative when `to` is earlier). Uses UTC so daylight saving never skews it. */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}

/**
 * The card after an answer. A first sighting of a card that is answered right
 * lands in box 2 (you already knew it); a first miss lands in box 1.
 */
export function answerCard(card: ReviewCard | undefined, correct: boolean, today: string): ReviewCard {
  const seen = (card?.seen ?? 0) + 1;
  const misses = (card?.misses ?? 0) + (correct ? 0 : 1);
  const box = correct ? Math.min(MAX_BOX, (card?.box ?? 1) + 1) : 1;
  return { box, due: addDays(today, BOX_GAP_DAYS[box] ?? 1), last: today, seen, misses };
}

/** A missed card comes back tomorrow at the earliest; a box-1 gap of 0 is only for the in-sitting retry. */
export function isDue(card: ReviewCard, today: string): boolean {
  return card.due <= today;
}

export interface QueueItem {
  id: string;
  /** "new" has never been answered; "due" is on the calendar; "retry" is a miss from this sitting. */
  state: "new" | "due" | "retry";
  box: number;
}

export interface QueueCounts {
  new: number;
  due: number;
  /** Cards on the calendar for a later day. */
  later: number;
  /** Cards in box 4 or 5: the ones that are mostly learned. */
  settled: number;
  total: number;
}

export function countCards(ids: readonly string[], cards: Record<string, ReviewCard>, today: string): QueueCounts {
  const out: QueueCounts = { new: 0, due: 0, later: 0, settled: 0, total: ids.length };
  for (const id of ids) {
    const card = cards[id];
    if (!card) out.new++;
    else if (isDue(card, today)) out.due++;
    else out.later++;
    if (card && card.box >= 4) out.settled++;
  }
  return out;
}

/**
 * Builds one sitting: due cards first (lowest box, then longest overdue, so the
 * shakiest come first), then up to NEW_PER_SESSION new ones, capped at `size`.
 * `ids` is the whole deck in course order; ids with no question any more are
 * ignored by the caller.
 */
export function buildQueue(ids: readonly string[], cards: Record<string, ReviewCard>, today: string, size = SESSION_SIZE): QueueItem[] {
  const due: QueueItem[] = [];
  const fresh: QueueItem[] = [];
  for (const id of ids) {
    const card = cards[id];
    if (!card) fresh.push({ id, state: "new", box: 1 });
    else if (isDue(card, today)) due.push({ id, state: "due", box: card.box });
  }
  due.sort((a, b) => a.box - b.box || (cards[a.id]!.due < cards[b.id]!.due ? -1 : cards[a.id]!.due > cards[b.id]!.due ? 1 : 0));
  const queue = due.slice(0, size);
  const room = size - queue.length;
  if (room > 0) queue.push(...fresh.slice(0, Math.min(room, NEW_PER_SESSION)));
  return queue;
}

/**
 * For a learner who is caught up and wants more: the scheduled cards that come
 * due soonest, lowest box first. Answering them early still moves them along.
 */
export function buildEarlyQueue(ids: readonly string[], cards: Record<string, ReviewCard>, today: string, size = SESSION_SIZE): QueueItem[] {
  const ahead = ids
    .filter((id) => cards[id] && !isDue(cards[id]!, today))
    .map((id) => ({ id, state: "due" as const, box: cards[id]!.box, due: cards[id]!.due }))
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.box - b.box));
  return ahead.slice(0, size).map(({ id, state, box }) => ({ id, state, box }));
}

/** The earliest day a scheduled card comes due, or null when none is scheduled. */
export function nextDueDay(ids: readonly string[], cards: Record<string, ReviewCard>): string | null {
  let best: string | null = null;
  for (const id of ids) {
    const due = cards[id]?.due;
    if (due && (best === null || due < best)) best = due;
  }
  return best;
}

/** How many cards sit in each box 1 to 5, as [box1, ..., box5]. */
export function boxCounts(ids: readonly string[], cards: Record<string, ReviewCard>): number[] {
  const out = Array.from({ length: MAX_BOX }, () => 0);
  for (const id of ids) {
    const box = cards[id]?.box;
    if (box) out[box - 1] = (out[box - 1] ?? 0) + 1;
  }
  return out;
}

/**
 * Records that the learner sat down today. The run grows by one on a new day
 * when the gap since the last sitting is within the rest allowance; after a
 * longer break the run starts again at 1 and `best` is kept. Practising twice
 * in a day changes nothing.
 */
export function touchStreak(streak: ReviewStreak, today: string): ReviewStreak {
  if (streak.last === today) return streak;
  let days = 1;
  if (streak.last !== null) {
    const gap = daysBetween(streak.last, today);
    // gap 1 is the next day; gap 2 is one rest day in between.
    if (gap >= 1 && gap <= 1 + REST_DAYS_ALLOWED) days = streak.days + 1;
  }
  return { days, best: Math.max(streak.best, days), last: today };
}

export type StreakTone = "none" | "running" | "resting" | "fresh";

/**
 * What to tell the learner about their run, without pressure: nothing at all
 * before the first sitting, a resting note after a short gap and a plain
 * welcome back after a long one. It never says a streak was lost.
 */
export function describeStreak(streak: ReviewStreak, today: string): { tone: StreakTone; text: string } {
  if (streak.last === null || streak.days === 0) return { tone: "none", text: "Review whenever you like. A few questions is plenty." };
  const gap = daysBetween(streak.last, today);
  const unit = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  if (gap <= 0) return { tone: "running", text: `${unit(streak.days)} of practice, counting today.` };
  if (gap <= 1 + REST_DAYS_ALLOWED) {
    return { tone: gap === 1 ? "running" : "resting", text: `${unit(streak.days)} of practice so far. Today keeps it going; a rest day is fine too.` };
  }
  return {
    tone: "fresh",
    text: streak.best > 0 ? `Welcome back. Your best run is ${unit(streak.best)}, and a new one starts with any question today.` : "Welcome back. Any question today starts a new run.",
  };
}
