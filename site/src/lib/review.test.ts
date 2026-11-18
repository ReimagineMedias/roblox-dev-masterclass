import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addDays,
  answerCard,
  boxCounts,
  buildEarlyQueue,
  buildQueue,
  countCards,
  daysBetween,
  dayOf,
  describeStreak,
  emptyReview,
  isDue,
  MAX_BOX,
  nextDueDay,
  NEW_PER_SESSION,
  reviewStateSchema,
  SESSION_SIZE,
  touchStreak,
  type ReviewCard,
} from "./review";

const card = (box: number, due: string, last = "2026-01-01"): ReviewCard => ({ box, due, last, seen: 1, misses: 0 });

describe("days", () => {
  it("adds and counts calendar days across month, year and leap boundaries", () => {
    assert.equal(addDays("2026-11-30", 1), "2026-12-01");
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2028-02-28", 1), "2028-02-29");
    assert.equal(daysBetween("2026-11-20", "2026-11-23"), 3);
    assert.equal(daysBetween("2026-11-23", "2026-11-20"), -3);
  });

  it("is not skewed by daylight saving (UTC maths on date strings)", () => {
    assert.equal(daysBetween("2026-03-07", "2026-03-09"), 2);
    assert.equal(daysBetween("2026-11-01", "2026-11-02"), 1);
  });

  it("formats a local date as YYYY-MM-DD", () => {
    assert.equal(dayOf(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  });
});

describe("answerCard", () => {
  it("puts a first right answer in box 2, due in 2 days", () => {
    const c = answerCard(undefined, true, "2026-11-23");
    assert.deepEqual(c, { box: 2, due: "2026-11-25", last: "2026-11-23", seen: 1, misses: 0 });
  });

  it("puts a first miss in box 1, due tomorrow", () => {
    const c = answerCard(undefined, false, "2026-11-23");
    assert.deepEqual(c, { box: 1, due: "2026-11-24", last: "2026-11-23", seen: 1, misses: 1 });
  });

  it("walks up the boxes with longer gaps and stops at the top", () => {
    let c: ReviewCard | undefined;
    const gaps: number[] = [];
    let today = "2026-01-01";
    for (let i = 0; i < 8; i++) {
      c = answerCard(c, true, today);
      gaps.push(daysBetween(today, c.due));
      today = c.due;
    }
    assert.deepEqual(gaps.slice(0, 5), [2, 4, 8, 16, 16]);
    assert.equal(c!.box, MAX_BOX);
    assert.equal(c!.seen, 8);
  });

  it("sends a miss back to box 1 and counts it", () => {
    const c = answerCard(card(4, "2026-11-23"), false, "2026-11-23");
    assert.equal(c.box, 1);
    assert.equal(c.due, "2026-11-24");
    assert.equal(c.misses, 1);
    assert.equal(c.seen, 2);
  });
});

describe("isDue and countCards", () => {
  it("is due on the due day and after, not before", () => {
    assert.equal(isDue(card(2, "2026-11-23"), "2026-11-22"), false);
    assert.equal(isDue(card(2, "2026-11-23"), "2026-11-23"), true);
    assert.equal(isDue(card(2, "2026-11-23"), "2026-12-30"), true);
  });

  it("counts new, due, later and settled", () => {
    const cards = { a: card(1, "2026-11-20"), b: card(4, "2026-11-30"), c: card(5, "2026-11-23") };
    const n = countCards(["a", "b", "c", "d"], cards, "2026-11-23");
    assert.deepEqual(n, { new: 1, due: 2, later: 1, settled: 2, total: 4 });
  });
});

describe("buildQueue", () => {
  const ids = Array.from({ length: 20 }, (_, i) => `q${i}`);

  it("offers only new cards to a new learner, capped", () => {
    const q = buildQueue(ids, {}, "2026-11-23");
    assert.equal(q.length, NEW_PER_SESSION);
    assert.ok(q.every((x) => x.state === "new"));
    assert.deepEqual(q.map((x) => x.id), ["q0", "q1", "q2", "q3"]);
  });

  it("puts due cards first, shakiest box first, then the longest overdue", () => {
    const cards = {
      q0: card(3, "2026-11-22"),
      q1: card(1, "2026-11-23"),
      q2: card(1, "2026-11-20"),
      q3: card(2, "2026-11-30"),
    };
    const q = buildQueue(ids.slice(0, 5), cards, "2026-11-23");
    assert.deepEqual(q.map((x) => `${x.id}:${x.state}`), ["q2:due", "q1:due", "q0:due", "q4:new"]);
  });

  it("is empty when everything is scheduled for later and nothing is new", () => {
    const cards = { a: card(2, "2026-12-01"), b: card(3, "2026-12-05") };
    assert.deepEqual(buildQueue(["a", "b"], cards, "2026-11-23"), []);
  });

  it("never exceeds the session size, and due cards crowd out new ones", () => {
    const cards: Record<string, ReviewCard> = {};
    for (const id of ids.slice(0, 12)) cards[id] = card(2, "2026-11-01");
    const q = buildQueue(ids, cards, "2026-11-23");
    assert.equal(q.length, SESSION_SIZE);
    assert.ok(q.every((x) => x.state === "due"));
  });

  it("fills spare room with at most NEW_PER_SESSION new cards", () => {
    const cards: Record<string, ReviewCard> = { q0: card(2, "2026-11-01"), q1: card(2, "2026-11-01") };
    const q = buildQueue(ids, cards, "2026-11-23");
    assert.equal(q.filter((x) => x.state === "due").length, 2);
    assert.equal(q.filter((x) => x.state === "new").length, NEW_PER_SESSION);
  });
});

describe("early practice and summaries", () => {
  const cards = { a: card(3, "2026-11-30"), b: card(2, "2026-11-25"), c: card(1, "2026-11-23"), d: card(5, "2026-12-20") };

  it("offers the soonest scheduled cards to a learner who is caught up, never due or new ones", () => {
    const q = buildEarlyQueue(["a", "b", "c", "d", "e"], cards, "2026-11-23", 2);
    assert.deepEqual(q.map((x) => x.id), ["b", "a"]);
  });

  it("finds the next due day and ignores cards that were never answered", () => {
    assert.equal(nextDueDay(["a", "b", "e"], cards), "2026-11-25");
    assert.equal(nextDueDay(["e"], cards), null);
  });

  it("counts cards per box", () => {
    assert.deepEqual(boxCounts(["a", "b", "c", "d", "e"], cards), [1, 1, 1, 0, 1]);
  });
});

describe("touchStreak", () => {
  const start = { days: 0, best: 0, last: null };

  it("starts a run at 1 on the first sitting", () => {
    assert.deepEqual(touchStreak(start, "2026-11-23"), { days: 1, best: 1, last: "2026-11-23" });
  });

  it("does not change when practising twice in a day", () => {
    const s = { days: 3, best: 5, last: "2026-11-23" };
    assert.equal(touchStreak(s, "2026-11-23"), s);
  });

  it("grows on consecutive days", () => {
    const s = touchStreak({ days: 2, best: 2, last: "2026-11-22" }, "2026-11-23");
    assert.deepEqual(s, { days: 3, best: 3, last: "2026-11-23" });
  });

  it("forgives one rest day", () => {
    const s = touchStreak({ days: 4, best: 4, last: "2026-11-21" }, "2026-11-23");
    assert.equal(s.days, 5);
  });

  it("starts a new run after a longer break and keeps the best", () => {
    const s = touchStreak({ days: 9, best: 9, last: "2026-11-10" }, "2026-11-23");
    assert.deepEqual(s, { days: 1, best: 9, last: "2026-11-23" });
  });

  it("treats a clock that went backwards as a fresh start, never a negative run", () => {
    const s = touchStreak({ days: 3, best: 3, last: "2026-11-25" }, "2026-11-23");
    assert.equal(s.days, 1);
    assert.equal(s.best, 3);
  });
});

describe("describeStreak", () => {
  it("is quiet before the first sitting", () => {
    const d = describeStreak({ days: 0, best: 0, last: null }, "2026-11-23");
    assert.equal(d.tone, "none");
    assert.doesNotMatch(d.text, /\b(lost|broke|missed|streak)\b/i);
  });

  it("counts today, a rest day and a long break without any guilt words", () => {
    const today = describeStreak({ days: 3, best: 3, last: "2026-11-23" }, "2026-11-23");
    const rest = describeStreak({ days: 3, best: 3, last: "2026-11-21" }, "2026-11-23");
    const away = describeStreak({ days: 3, best: 7, last: "2026-11-01" }, "2026-11-23");
    assert.deepEqual([today.tone, rest.tone, away.tone], ["running", "resting", "fresh"]);
    assert.match(today.text, /3 days/);
    assert.match(away.text, /best run is 7 days/);
    for (const d of [today, rest, away]) assert.doesNotMatch(d.text, /\b(lost|broke|broken|missed|failed|reset)\b/i);
  });

  it("uses the singular for one day", () => {
    assert.match(describeStreak({ days: 1, best: 1, last: "2026-11-23" }, "2026-11-23").text, /1 day of/);
  });
});

describe("stored state", () => {
  it("accepts a valid record and rejects a bad one", () => {
    const ok = emptyReview();
    ok.cards.x = card(2, "2026-11-25");
    assert.equal(reviewStateSchema.safeParse(ok).success, true);
    assert.equal(reviewStateSchema.safeParse({ cards: { x: { ...card(9, "2026-11-25") } }, streak: ok.streak }).success, false);
    assert.equal(reviewStateSchema.safeParse({ cards: { x: { ...card(2, "tomorrow") } }, streak: ok.streak }).success, false);
  });
});
