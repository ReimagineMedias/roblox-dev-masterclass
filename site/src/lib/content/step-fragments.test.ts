import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeLesson } from "./analyze";
import { buildStepFragments, fragmentId } from "./step-fragments";

test("lesson fragments map step ids, numbered figures and nested asks to their step", () => {
  const analysis = analyzeLesson(`
<Step id="start" title="Start">

<Shot src="/start.webp" />

</Step>

<Step id="practice" title="Practice">

<Sim name="terminal-sandbox" />

<Run id="demo" />

<Platforms>
  <Platform os="windows">
    <Ask id="check" />
  </Platform>
</Platforms>

</Step>
`);
  assert.deepEqual(buildStepFragments(analysis), {
    start: 0,
    practice: 1,
    "fig-1-1": 0,
    "fig-2-1": 1,
    "fig-2-2": 1,
    "ask-check": 1,
  });
});

test("fragment decoding accepts escapes and ignores malformed text", () => {
  assert.equal(fragmentId("#%66ig-2-1"), "fig-2-1");
  assert.equal(fragmentId("#%E0"), "");
  assert.equal(fragmentId(""), "");
});
