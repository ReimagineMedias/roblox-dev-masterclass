/**
 * Course-wide rules the content linter runs once every lesson is parsed:
 * two lessons in a module that share a frontmatter `order`, and a <Recap>
 * whose `next` does not name the lesson that follows in course order.
 * Both are warnings; neither fails the run.
 *
 * The course order itself comes from src/lib/content/lessons.ts (getCourse),
 * so these helpers take that order as plain data and stay pure: the linter
 * passes what the site already builds, and the tests pass a small course.
 */

/** One written lesson, for the order rule. */
export interface OrderEntry {
  /** "module/lesson". */
  ref: string;
  moduleId: string;
  /** The lesson's frontmatter order. */
  order: number;
  /** 1-based line of the order key. */
  line: number;
}

export interface OrderIssue {
  ref: string;
  line: number;
  message: string;
}

/**
 * Two lessons in one module with the same `order` sit in the same place in the
 * course, so the site has no reason to put one before the other. Every lesson
 * of a clash is reported, each naming the others.
 */
export function duplicateOrders(entries: readonly OrderEntry[]): OrderIssue[] {
  const groups = new Map<string, OrderEntry[]>();
  for (const entry of entries) {
    const key = `${entry.moduleId}\u0000${entry.order}`;
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  const issues: OrderIssue[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const entry of group) {
      const others = group.filter((o) => o !== entry).map((o) => o.ref);
      issues.push({
        ref: entry.ref,
        line: entry.line,
        message: `order ${entry.order} is also used by ${others.join(", ")}: two lessons in ${entry.moduleId} cannot share one place in the course. Give each its own order.`,
      });
    }
  }
  return issues.sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : a.line - b.line));
}

/** One entry of the course, in order; the parts of a split lesson are separate entries. */
export interface CourseLink {
  /** "module/lesson"; a split lesson's parts are "module/lesson-1", "module/lesson-2". */
  ref: string;
  moduleId: string;
  /** The curriculum lesson id; the parts of a split lesson share it. */
  tocId: string;
}

/** A <Recap> block and the next it names, if it names one. */
export interface RecapLink {
  /** The lesson the block is in, as "module/lesson". */
  ref: string;
  /** 1-based line of the <Recap>. */
  line: number;
  next?: string;
}

/**
 * missing: a lesson that is not the last has no next.
 * nonexistent: next names no lesson (the linter's ids rule already fails on this).
 * wrong-target: next names a lesson, but not the one that follows.
 * past-end: the last lesson of the course has a next.
 */
export type RecapIssueKind = "missing" | "nonexistent" | "wrong-target" | "past-end";

export interface RecapIssue extends OrderIssue {
  kind: RecapIssueKind;
  /** The next attribute as written, when there was one. */
  next?: string;
}

/** The entries a "module/lesson" ref names: the lesson itself, or every part of it. */
function entriesNamedBy(course: readonly CourseLink[], next: string): CourseLink[] {
  const [moduleId, tocId] = next.split("/");
  if (!moduleId || !tocId) return [];
  return course.filter((e) => e.moduleId === moduleId && (e.ref === next || e.tocId === tocId));
}

/**
 * A recap's next must be the entry after its own lesson in course order: the
 * next file of a split lesson, the next lesson, or the first lesson of the next
 * module. Naming the curriculum id of a split lesson is accepted when the next
 * entry belongs to it. A lesson with no successor (the last one) takes no next.
 */
export function recapNextIssues(course: readonly CourseLink[], recaps: readonly RecapLink[]): RecapIssue[] {
  const issues: RecapIssue[] = [];
  for (const recap of recaps) {
    const at = course.findIndex((e) => e.ref === recap.ref);
    if (at < 0) continue;
    const expected = course[at + 1];
    if (recap.next === undefined) {
      if (expected) {
        issues.push({
          ref: recap.ref,
          line: recap.line,
          kind: "missing",
          message: `Recap has no next; the lesson after this one is "${expected.ref}".`,
        });
      }
      continue;
    }
    const named = entriesNamedBy(course, recap.next);
    if (!named.length) {
      issues.push({
        ref: recap.ref,
        line: recap.line,
        kind: "nonexistent",
        next: recap.next,
        message: `Recap next "${recap.next}" is not a lesson in the course${expected ? `; the lesson after this one is "${expected.ref}"` : ""}.`,
      });
    } else if (!expected) {
      issues.push({
        ref: recap.ref,
        line: recap.line,
        kind: "past-end",
        next: recap.next,
        message: `Recap next "${recap.next}" points past the end of the course: this is the last lesson, so there is no next.`,
      });
    } else if (!named.some((e) => e.ref === expected.ref)) {
      issues.push({
        ref: recap.ref,
        line: recap.line,
        kind: "wrong-target",
        next: recap.next,
        message: `Recap next "${recap.next}" is not the lesson after this one; expected "${expected.ref}".`,
      });
    }
  }
  return issues;
}
