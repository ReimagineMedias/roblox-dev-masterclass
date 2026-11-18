import assert from "node:assert/strict";
import { test } from "node:test";
import { advance, ALL_VIEWPORTS, compute, cornerOk, EMPTY_PROGRESS, fitsEverywhere, luau, PRESETS, presetOf, squareOk, uiScaleFor, type UiConfig } from "./layout";

const cfgOf = (key: string): UiConfig => structuredClone(PRESETS[key]!.config);

test("offset size is the same pixels on every screen; scale follows the screen", () => {
  const c = cfgOf("shop");
  assert.equal(compute(c, { w: 1280, h: 720 }).width, 400);
  assert.equal(compute(c, { w: 390, h: 844 }).width, 400);
  const s: UiConfig = { ...c, sizeX: { scale: 0.5, offset: 0 }, sizeY: { scale: 0.5, offset: 0 } };
  assert.equal(compute(s, { w: 800, h: 400 }).width, 400);
  assert.equal(compute(s, { w: 400, h: 400 }).width, 200);
});

test("the anchor point decides which corner the position names", () => {
  const c: UiConfig = { ...cfgOf("shop"), sizeX: { scale: 0, offset: 100 }, sizeY: { scale: 0, offset: 50 }, posX: { scale: 1, offset: 0 }, posY: { scale: 1, offset: 0 }, anchorX: 1, anchorY: 1 };
  const l = compute(c, { w: 500, h: 300 });
  assert.equal(l.x, 400);
  assert.equal(l.y, 250);
  assert.equal(l.margin.right, 0);
  const top: UiConfig = { ...c, anchorX: 0, anchorY: 0 };
  assert.equal(compute(top, { w: 500, h: 300 }).outside, true);
});

test("a 400 by 480 panel overflows an 844 by 390 phone", () => {
  const l = compute(cfgOf("shop-offset"), { w: 844, h: 390 });
  assert.equal(l.outside, true);
  assert.equal(l.touching.top && l.touching.bottom, true);
  assert.equal(l.margin.top, -45);
});

test("UIScale matches the lesson: 844 by 390 gives 0.65 and a 260 by 312 panel", () => {
  assert.equal(uiScaleFor({ w: 844, h: 390 }), 0.65);
  assert.equal(uiScaleFor({ w: 2000, h: 2000 }), 1.4);
  const l = compute({ ...cfgOf("shop"), uiScale: true }, { w: 844, h: 390 });
  assert.equal(l.width, 260);
  assert.equal(l.height, 312);
  assert.equal(l.outside, false);
});

test("a UIScale on the ScreenGui leaves Scale positions alone", () => {
  const c: UiConfig = { ...cfgOf("shop"), uiScale: true, sizeX: { scale: 0.5, offset: 0 }, sizeY: { scale: 0.5, offset: 0 } };
  const v = { w: 844, h: 390 };
  assert.equal(compute(c, v).width, 422);
});

test("aspect ratio fits within the size box", () => {
  const c: UiConfig = { ...cfgOf("square-avatar"), aspect: { on: true, ratio: 1 } };
  const l = compute(c, { w: 844, h: 390 });
  assert.equal(l.aspectApplied, true);
  assert.ok(Math.abs(l.width - l.height) < 1e-9);
  assert.ok(Math.abs(l.width - 117) < 1e-9);
});

test("list layout reports content that is taller than the panel", () => {
  const c: UiConfig = { ...cfgOf("shop"), list: true, sizeY: { scale: 0, offset: 100 } };
  assert.equal(compute(c, { w: 1280, h: 720 }).listOverflow, true);
  assert.equal(compute({ ...c, sizeY: { scale: 0, offset: 200 } }, { w: 1280, h: 720 }).listOverflow, false);
});

test("shop goal: touch the edge, then fix it for every device", () => {
  let r = advance("shop", EMPTY_PROGRESS, cfgOf("shop"), { w: 1280, h: 720 });
  assert.equal(r.progress.first, false);
  r = advance("shop", r.progress, cfgOf("shop"), { w: 390, h: 844 });
  assert.equal(r.progress.first, true);
  assert.equal(r.done, false);
  r = advance("shop", r.progress, { ...cfgOf("shop"), uiScale: true }, { w: 390, h: 844 });
  assert.equal(r.done, true);
  assert.equal(fitsEverywhere({ ...cfgOf("shop"), uiScale: true }), true);
  assert.equal(fitsEverywhere(cfgOf("shop")), false);
});

test("a panel shrunk to nothing does not count as fitting", () => {
  const tiny: UiConfig = { ...cfgOf("shop"), sizeX: { scale: 0, offset: 20 }, sizeY: { scale: 0, offset: 20 } };
  assert.equal(fitsEverywhere(tiny), false);
});

test("corner goal needs the bottom-right anchor and a 16 pixel offset", () => {
  assert.equal(cornerOk(cfgOf("corner-button")), false);
  const fixed: UiConfig = { ...cfgOf("corner-button"), anchorX: 1, anchorY: 1, posX: { scale: 1, offset: -16 }, posY: { scale: 1, offset: -16 } };
  assert.equal(cornerOk(fixed), true);
  assert.equal(advance("corner-button", EMPTY_PROGRESS, fixed, { w: 844, h: 390 }).done, true);
  assert.equal(cornerOk({ ...fixed, uiScale: true }), false);
});

test("square goal needs an aspect constraint and Scale sizing", () => {
  assert.equal(squareOk(cfgOf("square-avatar")), false);
  const fixed: UiConfig = { ...cfgOf("square-avatar"), aspect: { on: true, ratio: 1 } };
  assert.equal(squareOk(fixed), true);
  const pixels: UiConfig = { ...fixed, sizeX: { scale: 0, offset: 100 }, sizeY: { scale: 0, offset: 100 } };
  assert.equal(squareOk(pixels), false);
});

test("luau output shows UDim2.new and the computed pixels", () => {
  const src = luau({ ...cfgOf("shop"), uiScale: true }, { w: 844, h: 390 }, "ShopPanel");
  assert.match(src, /panel\.Size = UDim2\.new\(0, 400, 0, 480\)/);
  assert.match(src, /AbsoluteSize\s+= 260, 312/);
  assert.match(src, /UIScale/);
});

test("presets and viewports", () => {
  assert.equal(presetOf("zzz").key, "shop");
  assert.equal(presetOf("corner-button").key, "corner-button");
  assert.equal(ALL_VIEWPORTS.length, 10);
});
