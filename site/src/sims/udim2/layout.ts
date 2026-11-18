/** UDim2 layout maths, framework free. A simplified model of how Roblox places one GuiObject. */

export interface Axis {
  scale: number;
  offset: number;
}

export interface Viewport {
  w: number;
  h: number;
}

export interface Device extends Viewport {
  id: string;
  label: string;
}

/** Portrait sizes in pixels. Rotating swaps width and height. */
export const DEVICES: Device[] = [
  { id: "small", label: "Small phone", w: 375, h: 667 },
  { id: "phone", label: "Phone", w: 390, h: 844 },
  { id: "tall", label: "Tall phone", w: 412, h: 915 },
  { id: "tablet", label: "Tablet", w: 768, h: 1024 },
  { id: "desktop", label: "Desktop", w: 720, h: 1280 },
];

/** Every device in both orientations: the sizes a goal must hold on. */
export const ALL_VIEWPORTS: Viewport[] = DEVICES.flatMap((d) => [
  { w: d.w, h: d.h },
  { w: d.h, h: d.w },
]);

/** Beacon Yard's UiScale module: shorter side over 720, clamped. */
export const UISCALE_DIVISOR = 720;
export const UISCALE_MIN = 0.65;
export const UISCALE_MAX = 1.4;
export const LIST_ITEMS = ["Speed", "Shield", "Coin Pack"];
export const LIST_ITEM_HEIGHT = 40;
export const LIST_PADDING = 8;

export interface UiConfig {
  sizeX: Axis;
  sizeY: Axis;
  posX: Axis;
  posY: Axis;
  anchorX: number;
  anchorY: number;
  aspect: { on: boolean; ratio: number };
  list: boolean;
  /** A UIScale on the ScreenGui with the Beacon Yard clamp. */
  uiScale: boolean;
}

export interface Layout {
  /** The UIScale value in effect (1 when off). */
  scale: number;
  /** AbsoluteSize in screen pixels. */
  width: number;
  height: number;
  /** AbsolutePosition: the top-left corner in screen pixels. */
  x: number;
  y: number;
  /** Distance from each viewport edge to the matching edge of the element. Negative = outside. */
  margin: { left: number; top: number; right: number; bottom: number };
  /** True per edge when the element crosses or touches it. */
  touching: { left: boolean; top: boolean; right: boolean; bottom: boolean; any: boolean };
  /** True when part of the element lies outside the viewport. */
  outside: boolean;
  /** Set when the aspect constraint shrank the element. */
  aspectApplied: boolean;
  /** Content height of the list in logical pixels and whether it is taller than the element. */
  listContent: number;
  listOverflow: boolean;
}

export const uiScaleFor = (v: Viewport): number => Math.min(UISCALE_MAX, Math.max(UISCALE_MIN, Math.min(v.w, v.h) / UISCALE_DIVISOR));

const axis = (a: Axis, parent: number): number => a.scale * parent + a.offset;

export function compute(cfg: UiConfig, v: Viewport): Layout {
  const s = cfg.uiScale ? uiScaleFor(v) : 1;
  // A UIScale on the ScreenGui divides the space the Scale parts see and multiplies the pixels back.
  const parentW = v.w / s;
  const parentH = v.h / s;
  let w = Math.max(0, axis(cfg.sizeX, parentW));
  let h = Math.max(0, axis(cfg.sizeY, parentH));
  let aspectApplied = false;
  if (cfg.aspect.on && cfg.aspect.ratio > 0) {
    // AspectType FitWithinMaxSize, DominantAxis Width.
    const fitW = Math.min(w, h * cfg.aspect.ratio);
    const fitH = fitW / cfg.aspect.ratio;
    aspectApplied = Math.abs(fitW - w) > 1e-9 || Math.abs(fitH - h) > 1e-9;
    w = fitW;
    h = fitH;
  }
  const width = w * s;
  const height = h * s;
  const x = axis(cfg.posX, parentW) * s - cfg.anchorX * width;
  const y = axis(cfg.posY, parentH) * s - cfg.anchorY * height;
  const margin = { left: x, top: y, right: v.w - (x + width), bottom: v.h - (y + height) };
  const touching = {
    left: margin.left <= 0,
    top: margin.top <= 0,
    right: margin.right <= 0,
    bottom: margin.bottom <= 0,
    any: false,
  };
  touching.any = touching.left || touching.top || touching.right || touching.bottom;
  const outside = margin.left < 0 || margin.top < 0 || margin.right < 0 || margin.bottom < 0;
  const listContent = LIST_ITEMS.length * LIST_ITEM_HEIGHT + (LIST_ITEMS.length - 1) * LIST_PADDING + 2 * LIST_PADDING;
  return { scale: s, width, height, x, y, margin, touching, outside, aspectApplied, listContent, listOverflow: cfg.list && listContent > h + 1e-9 };
}

export const fitsEverywhere = (cfg: UiConfig, minSide = 100): boolean =>
  ALL_VIEWPORTS.every((v) => {
    const l = compute(cfg, v);
    return !l.outside && l.width >= minSide && l.height >= minSide;
  });

const base = (over: Partial<UiConfig>): UiConfig => ({
  sizeX: { scale: 0, offset: 400 },
  sizeY: { scale: 0, offset: 480 },
  posX: { scale: 0.5, offset: 0 },
  posY: { scale: 0.5, offset: 0 },
  anchorX: 0.5,
  anchorY: 0.5,
  aspect: { on: false, ratio: 1 },
  list: false,
  uiScale: false,
  ...over,
});

export interface Preset {
  label: string;
  goal: string;
  parts: string[];
  viewport: Viewport;
  config: UiConfig;
  /** What the panel is called in the Luau output. */
  element: string;
}

export const PRESETS: Record<string, Preset> = {
  shop: {
    label: "Shop panel",
    goal: "Resize the device until the shop panel touches the screen edge, then fix it with a UIScale clamp or a scale-based size.",
    parts: ["The panel touches or crosses the screen edge", "It fits on every device in both orientations"],
    viewport: { w: 1280, h: 720 },
    config: base({}),
    element: "ShopPanel",
  },
  "shop-offset": {
    label: "Shop panel, sideways phone",
    goal: "The 400 by 480 shop panel does not fit a phone held sideways. Fix it with a UIScale clamp or a scale-based size so it fits every device.",
    parts: ["The panel touches or crosses the screen edge", "It fits on every device in both orientations"],
    viewport: { w: 844, h: 390 },
    config: base({}),
    element: "ShopPanel",
  },
  "corner-button": {
    label: "Corner button",
    goal: "Keep the shop button 16 pixels from the bottom-right corner on every device, in both orientations.",
    parts: ["16 pixels from the bottom and right edges on every device"],
    viewport: { w: 844, h: 390 },
    config: base({ sizeX: { scale: 0, offset: 72 }, sizeY: { scale: 0, offset: 72 }, posX: { scale: 0, offset: 760 }, posY: { scale: 0, offset: 300 }, anchorX: 0, anchorY: 0 }),
    element: "ShopButton",
  },
  "square-avatar": {
    label: "Square avatar",
    goal: "Make the avatar frame square on every device while it still sizes with the screen (scale, not pixels).",
    parts: ["Square on every device, sized by Scale"],
    viewport: { w: 844, h: 390 },
    config: base({ sizeX: { scale: 0.3, offset: 0 }, sizeY: { scale: 0.3, offset: 0 } }),
    element: "AvatarFrame",
  },
};

export const DEFAULT_PRESET = "shop";

export function presetOf(name: string | undefined): { key: string; preset: Preset } {
  const key = name && Object.hasOwn(PRESETS, name) ? name : DEFAULT_PRESET;
  return { key, preset: PRESETS[key] as Preset };
}

export interface Progress {
  first: boolean;
  second: boolean;
}

export const EMPTY_PROGRESS: Progress = { first: false, second: false };

export const CORNER_GAP = 16;

export function cornerOk(cfg: UiConfig): boolean {
  return ALL_VIEWPORTS.every((v) => {
    const l = compute(cfg, v);
    return l.width >= 40 && l.height >= 40 && Math.abs(l.margin.right - CORNER_GAP) <= 1 && Math.abs(l.margin.bottom - CORNER_GAP) <= 1;
  });
}

export function squareOk(cfg: UiConfig): boolean {
  if (!(cfg.sizeX.scale > 0 && cfg.sizeY.scale > 0)) return false;
  return ALL_VIEWPORTS.every((v) => {
    const l = compute(cfg, v);
    return l.width >= 20 && Math.abs(l.width - l.height) <= 0.5;
  });
}

/** Latch the goal parts for the current config and viewport. */
export function advance(preset: string, progress: Progress, cfg: UiConfig, v: Viewport): { progress: Progress; done: boolean } {
  let { first, second } = progress;
  if (preset === "corner-button") {
    first = cornerOk(cfg);
    return { progress: { first, second }, done: first };
  }
  if (preset === "square-avatar") {
    first = squareOk(cfg);
    return { progress: { first, second }, done: first };
  }
  if (compute(cfg, v).touching.any) first = true;
  const fixed = cfg.uiScale || cfg.sizeX.scale > 0 || cfg.sizeY.scale > 0;
  second = first && fixed && fitsEverywhere(cfg);
  return { progress: { first, second }, done: first && second };
}

const n = (x: number): string => String(Number(x.toFixed(2)));

export const udim2Text = (x: Axis, y: Axis): string => `UDim2.new(${n(x.scale)}, ${n(x.offset)}, ${n(y.scale)}, ${n(y.offset)})`;

export function luau(cfg: UiConfig, v: Viewport, element: string): string {
  const l = compute(cfg, v);
  const out = [
    `local gui = playerGui:WaitForChild("ShopGui") -- a ScreenGui`,
    `local panel = Instance.new("Frame")`,
    `panel.Name = "${element}"`,
    `panel.AnchorPoint = Vector2.new(${n(cfg.anchorX)}, ${n(cfg.anchorY)})`,
    `panel.Position = ${udim2Text(cfg.posX, cfg.posY)}`,
    `panel.Size = ${udim2Text(cfg.sizeX, cfg.sizeY)}`,
    `panel.Parent = gui`,
  ];
  if (cfg.aspect.on) {
    out.push(``, `local aspect = Instance.new("UIAspectRatioConstraint")`, `aspect.AspectRatio = ${n(cfg.aspect.ratio)}`, `aspect.Parent = panel`);
  }
  if (cfg.list) {
    out.push(``, `local list = Instance.new("UIListLayout")`, `list.FillDirection = Enum.FillDirection.Vertical`, `list.Padding = UDim.new(0, ${LIST_PADDING})`, `list.Parent = panel`);
  }
  if (cfg.uiScale) {
    out.push(``, `local uiScale = Instance.new("UIScale") -- on the ScreenGui, as UiScale.attach does`, `uiScale.Scale = math.clamp(math.min(${v.w}, ${v.h}) / ${UISCALE_DIVISOR}, ${UISCALE_MIN}, ${UISCALE_MAX}) -- ${n(l.scale)}`, `uiScale.Parent = gui`);
  }
  out.push(
    ``,
    `-- on a ${v.w} x ${v.h} screen:`,
    `-- panel.AbsoluteSize     = ${n(l.width)}, ${n(l.height)}`,
    `-- panel.AbsolutePosition = ${n(l.x)}, ${n(l.y)}`,
  );
  return out.join("\n");
}
