import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPassCode, normalizePassCode, passCodeFor } from "./pass-code";

test("accepts a pass code with or without separators, case or BY prefix", () => {
  const id = "acc-ch-audit";
  assert.equal(passCodeFor(id), "BY-NX5E-673V");
  for (const input of ["BY-NX5E-673V", "by nx5e 673v", "bynx5e673v", "nx5e-673v", " NX5E\t673V "]) {
    assert.equal(checkPassCode(id, input), true, input);
  }
  for (const input of ["BY-NX5E-673W", "BY-1234-5678", "BY-BY-NX5E-673V", ""]) {
    assert.equal(checkPassCode(id, input), false, input);
  }
});

test("preserves a BY payload and accepts look-alike digits", () => {
  assert.equal(normalizePassCode("by-byoi-l234"), "BY011234");
  assert.equal(normalizePassCode("byoi-l234"), "BY011234");
});
