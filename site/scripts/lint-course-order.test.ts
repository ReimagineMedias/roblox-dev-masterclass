import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { duplicateOrders, recapNextIssues, type CourseLink, type OrderEntry } from "./lint-course-order";

const lesson = (ref: string, order: number, line = 2): OrderEntry => ({ ref, moduleId: ref.split("/")[0]!, order, line });

const course: CourseLink[] = [
  { ref: "m1/one", moduleId: "m1", tocId: "one" },
  { ref: "m1/two", moduleId: "m1", tocId: "two" },
  { ref: "m2/split-1", moduleId: "m2", tocId: "split" },
  { ref: "m2/split-2", moduleId: "m2", tocId: "split" },
  { ref: "m2/last", moduleId: "m2", tocId: "last" },
];

describe("duplicateOrders", () => {
  it("reports every lesson that shares an order, each naming the other", () => {
    const issues = duplicateOrders([lesson("m8-art/blender-basics-1", 1), lesson("m8-art/blender-basics-2", 1), lesson("m8-art/blender-to-roblox", 2)]);
    assert.equal(issues.length, 2);
    assert.deepEqual(
      issues.map((i) => i.ref),
      ["m8-art/blender-basics-1", "m8-art/blender-basics-2"],
    );
    assert.match(issues[0]!.message, /order 1 is also used by m8-art\/blender-basics-2/);
    assert.match(issues[1]!.message, /order 1 is also used by m8-art\/blender-basics-1/);
    assert.equal(issues[0]!.line, 2);
  });

  it("reports every lesson of a three-way clash", () => {
    const issues = duplicateOrders([lesson("m1/a", 4), lesson("m1/b", 4), lesson("m1/c", 4)]);
    assert.equal(issues.length, 3);
    assert.match(issues[0]!.message, /m1\/b, m1\/c/);
  });

  it("leaves the same order alone when the lessons are in different modules", () => {
    assert.deepEqual(duplicateOrders([lesson("m1/a", 1), lesson("m2/b", 1)]), []);
  });

  it("says nothing when every order is distinct", () => {
    assert.deepEqual(duplicateOrders([lesson("m1/a", 1), lesson("m1/b", 2)]), []);
  });
});

describe("recapNextIssues", () => {
  it("accepts the lesson that follows", () => {
    assert.deepEqual(recapNextIssues(course, [{ ref: "m1/one", line: 9, next: "m1/two" }]), []);
  });

  it("warns with the expected id when next names a later lesson", () => {
    const [issue, ...rest] = recapNextIssues(course, [{ ref: "m1/one", line: 9, next: "m2/last" }]);
    assert.equal(rest.length, 0);
    assert.equal(issue!.kind, "wrong-target");
    assert.equal(issue!.ref, "m1/one");
    assert.equal(issue!.line, 9);
    assert.match(issue!.message, /expected "m1\/two"/);
  });

  it("accepts the next part of a split lesson, and the curriculum id that covers it", () => {
    assert.deepEqual(recapNextIssues(course, [{ ref: "m1/two", line: 9, next: "m2/split-1" }]), []);
    assert.deepEqual(recapNextIssues(course, [{ ref: "m1/two", line: 9, next: "m2/split" }]), []);
  });

  it("does not accept a curriculum id when the next entry is not one of its parts", () => {
    const [issue] = recapNextIssues(course, [{ ref: "m2/split-1", line: 9, next: "m2/last" }]);
    assert.equal(issue!.kind, "wrong-target");
    assert.match(issue!.message, /expected "m2\/split-2"/);
  });

  it("warns on a lesson that is not the last and has no next, naming the one after it", () => {
    const [issue] = recapNextIssues(course, [{ ref: "m1/one", line: 9 }]);
    assert.equal(issue!.kind, "missing");
    assert.match(issue!.message, /"m1\/two"/);
  });

  it("says nothing about the last lesson having no next", () => {
    assert.deepEqual(recapNextIssues(course, [{ ref: "m2/last", line: 9 }]), []);
  });

  it("warns when the last lesson still has a next", () => {
    const [issue] = recapNextIssues(course, [{ ref: "m2/last", line: 9, next: "m1/one" }]);
    assert.equal(issue!.kind, "past-end");
  });

  it("warns when next names no lesson, and still names the one that follows", () => {
    const [issue] = recapNextIssues(course, [{ ref: "m1/one", line: 9, next: "m1/gone" }]);
    assert.equal(issue!.kind, "nonexistent");
    assert.equal(issue!.next, "m1/gone");
    assert.match(issue!.message, /not a lesson in the course; the lesson after this one is "m1\/two"/);
  });

  it("ignores a recap in a lesson the course does not list", () => {
    assert.deepEqual(recapNextIssues(course, [{ ref: "m9/extra", line: 9 }]), []);
  });
});
