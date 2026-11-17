/**
 * economy-bathtub: the Beacon Yard coin economy as a bathtub. Sources (pads, the survival bonus,
 * crawler bounties, quests) pour coins in each day; sinks (wrench repairs, shields, Speed and the
 * upgrade tracks) drain them. A port of EconomySim.simulateDays and EconomyModel at
 * m16-design-pass, with the daily balance kept so the UI can chart all 30 days.
 */

export const DAYS = 30;
/** EconomyModel.REBUILDS: the upgrade tracks can be bought again this many times. */
export const REBUILDS = 80;
/** Config.WRENCH_REPAIR_EVERY: a repair is charged once every 5 drills. */
export const REPAIR_EVERY = 5;

export type CurveMode = "linear" | "poly" | "exp";

export interface UpgradeTrack {
  id: string;
  base: number;
  growth: number;
  mode: CurveMode;
  maxTier: number;
}

/** upgrades.json at m16-design-pass (the wrench: 2 tiers of +20 damage, 34 then 54 then 74). */
export const UPGRADE_TRACKS: UpgradeTrack[] = [
  { id: "Wrench", base: 200, growth: 2, mode: "exp", maxTier: 2 },
  { id: "DroneShield", base: 60, growth: 1.8, mode: "exp", maxTier: 3 },
];

/** items.json, rewards.json and enemies.json at m16-design-pass. Speed is a one-time 25-coin buy. */
export const GAME = {
  coinValue: 5,
  survivalBonus: 10,
  crawlerBounty: 8,
  speedPrice: 25,
  shieldPrice: 40,
  repairPrice: 20,
} as const;

export type ArchetypeId = "Casual" | "Regular" | "Grinder";

export interface Archetype {
  id: ArchetypeId;
  drills: number;
  padsPerDrill: number;
  crawlersPerDrill: number;
  shieldsPerDay: number;
  minBalance: number;
  maxBalance: number;
  minSinkRatio: number;
  /** Forced upkeep (repairs and shields) above this share of income starves a player. */
  maxUpkeepShare: number;
}

/** economy.json at m16-design-pass: each player type and its target bands. */
export const ARCHETYPES: Archetype[] = [
  { id: "Casual", drills: 3, padsPerDrill: 4, crawlersPerDrill: 0.5, shieldsPerDay: 0, minBalance: 0, maxBalance: 800, minSinkRatio: 0.4, maxUpkeepShare: 0.5 },
  { id: "Regular", drills: 8, padsPerDrill: 6, crawlersPerDrill: 1, shieldsPerDay: 1, minBalance: 0, maxBalance: 1500, minSinkRatio: 0.4, maxUpkeepShare: 0.5 },
  { id: "Grinder", drills: 20, padsPerDrill: 8, crawlersPerDrill: 2, shieldsPerDay: 2, minBalance: 0, maxBalance: 4000, minSinkRatio: 0.3, maxUpkeepShare: 0.5 },
];

/** The faucets and drains a learner can turn. */
export interface Knobs {
  /** Coins per pad pickup (rewards.json CoinPickup). */
  coinValue: number;
  /** Coins for surviving a drill (rewards.json SurvivalBonus). */
  survivalBonus: number;
  /** Coins per crawler knocked out (enemies.json Crawler bounty). */
  crawlerBounty: number;
  /** Quest coins a player claims per day. EconomyModel leaves quests out, so the game value is 0. */
  questPerDay: number;
  /** Pad pickups only, like CoinService during an event. */
  eventMultiplier: number;
  /** Price of one wrench repair (items.json Repair). */
  repairPrice: number;
  /** Price of one shield (items.json Shield). */
  shieldPrice: number;
  /** Every upgrade price, as a percentage of the curve's value. */
  upgradeScale: number;
  /** How many times a player may rebuild the yard and buy the tracks again (EconomyModel.REBUILDS). */
  rebuilds: number;
}

export interface EcoScenario {
  v: 1;
  knobs: Knobs;
}

export const GAME_KNOBS: Knobs = {
  coinValue: GAME.coinValue,
  survivalBonus: GAME.survivalBonus,
  crawlerBounty: GAME.crawlerBounty,
  questPerDay: 0,
  eventMultiplier: 1,
  repairPrice: GAME.repairPrice,
  shieldPrice: GAME.shieldPrice,
  upgradeScale: 100,
  rebuilds: REBUILDS,
};

export interface KnobSpec {
  key: keyof Knobs;
  label: string;
  kind: "source" | "sink";
  min: number;
  max: number;
  step: number;
  unit: string;
}

export const KNOBS: KnobSpec[] = [
  { key: "coinValue", label: "Pad pickup", kind: "source", min: 1, max: 20, step: 1, unit: "coins" },
  { key: "survivalBonus", label: "Survival bonus", kind: "source", min: 0, max: 50, step: 1, unit: "coins a drill" },
  { key: "crawlerBounty", label: "Crawler bounty", kind: "source", min: 0, max: 30, step: 1, unit: "coins" },
  { key: "questPerDay", label: "Quests", kind: "source", min: 0, max: 200, step: 5, unit: "coins a day" },
  { key: "eventMultiplier", label: "Event multiplier", kind: "source", min: 1, max: 3, step: 0.5, unit: "x pads" },
  { key: "repairPrice", label: "Wrench repair", kind: "sink", min: 0, max: 100, step: 5, unit: "coins every 5 drills" },
  { key: "shieldPrice", label: "Shield", kind: "sink", min: 0, max: 150, step: 5, unit: "coins each" },
  { key: "upgradeScale", label: "Upgrade prices", kind: "sink", min: 25, max: 300, step: 5, unit: "%" },
  { key: "rebuilds", label: "Rebuilds", kind: "sink", min: 0, max: 80, step: 1, unit: "times" },
];

export interface Preset {
  label: string;
  text: string;
  knobs: Knobs;
}

/** "no-rebuild" is the default: without the rebuild loop the upgrade sink runs dry and all three player types end off. */
export const PRESETS: Record<string, Preset> = {
  "no-rebuild": {
    label: "No rebuild loop",
    text: "The yard cannot be rebuilt, so once a player owns every upgrade nothing drains the tub.",
    knobs: { ...GAME_KNOBS, rebuilds: 0 },
  },
  event: {
    label: "Triple coins forever",
    text: "Someone left a triple-coin event on and added big quest rewards. The tub overflows for the players who play most.",
    knobs: { ...GAME_KNOBS, eventMultiplier: 3, questPerDay: 200 },
  },
  game: {
    label: "The m16 economy",
    text: "The numbers the game ships with at m16-design-pass.",
    knobs: { ...GAME_KNOBS },
  },
  stingy: {
    label: "Price hike",
    text: "Repairs cost 60, shields 120 and every upgrade twice as much. The Regular buys a shield every day, so over half its income now goes to upkeep.",
    knobs: { ...GAME_KNOBS, repairPrice: 60, shieldPrice: 120, upgradeScale: 200 },
  },
};

/** ProgressionCurves.stepCost. */
export function stepCost(tier: number, base: number, growth: number, mode: CurveMode): number {
  if (mode === "linear") return base + growth * (tier - 1);
  if (mode === "poly") return Math.floor(base * tier ** growth + 0.5);
  return Math.floor(base * growth ** (tier - 1) + 0.5);
}

/** EconomyModel.trackCosts: one pass through every track, cheapest first. */
export function trackCosts(scale = 100, tracks: UpgradeTrack[] = UPGRADE_TRACKS): number[] {
  const costs: number[] = [];
  for (const t of tracks) for (let tier = 1; tier <= t.maxTier; tier++) costs.push(Math.floor((stepCost(tier, t.base, t.growth, t.mode) * scale) / 100 + 0.5));
  return costs.sort((a, b) => a - b);
}

/** EconomyModel.purchases: Speed once, then the tracks, then the tracks again after each rebuild. */
export function purchases(scale = 100, rebuilds = REBUILDS): number[] {
  const out = [Math.floor((GAME.speedPrice * scale) / 100 + 0.5)];
  const pass = trackCosts(scale);
  for (let i = 0; i <= rebuilds; i++) out.push(...pass);
  return out;
}

/** EconomySim.dailySource plus the quest faucet. */
export function dailySource(a: Archetype, k: Knobs): number {
  const perDrill = a.padsPerDrill * k.coinValue * k.eventMultiplier + k.survivalBonus + a.crawlersPerDrill * k.crawlerBounty;
  return a.drills * perDrill + k.questPerDay;
}

export interface DayRow {
  day: number;
  earned: number;
  upkeep: number;
  upgrades: number;
  /** Balance at the end of the day. */
  balance: number;
}

export type Reason = "ok" | "inflation" | "starved" | "balance-low" | "balance-high";

export interface ArchetypeResult {
  id: ArchetypeId;
  days: DayRow[];
  totalEarned: number;
  totalSpent: number;
  balance: number;
  upgradesBought: number;
  sinkRatio: number;
  /** Repairs plus shields paid: the part of spending that is forced upkeep. */
  upkeepSpent: number;
  /** upkeepSpent / totalEarned. */
  upkeepShare: number;
  ok: boolean;
  reason: Reason;
}

/** EconomySim.simulateDays, keeping each day. Upkeep is paid first, then upgrades in order. */
export function simulate(a: Archetype, k: Knobs, days = DAYS): ArchetypeResult {
  const list = purchases(k.upgradeScale, k.rebuilds);
  const repairPerDrill = k.repairPrice / REPAIR_EVERY;
  let balance = 0;
  let totalEarned = 0;
  let totalSpent = 0;
  let upkeepSpent = 0;
  let next = 0;
  let bought = 0;
  const rows: DayRow[] = [];
  for (let day = 1; day <= days; day++) {
    const earned = dailySource(a, k);
    balance += earned;
    totalEarned += earned;
    const upkeep = Math.min(balance, a.drills * repairPerDrill + a.shieldsPerDay * k.shieldPrice);
    balance -= upkeep;
    totalSpent += upkeep;
    upkeepSpent += upkeep;
    let upgrades = 0;
    while (next < list.length && balance >= (list[next] ?? Infinity)) {
      const cost = list[next] ?? 0;
      balance -= cost;
      totalSpent += cost;
      upgrades += cost;
      bought++;
      next++;
    }
    rows.push({ day, earned, upkeep, upgrades, balance });
  }
  const sinkRatio = totalEarned > 0 ? totalSpent / totalEarned : 0;
  const upkeepShare = totalEarned > 0 ? upkeepSpent / totalEarned : 0;
  const { ok, reason } = inBands(a, { balance, sinkRatio, upkeepShare });
  return { id: a.id, days: rows, totalEarned, totalSpent, balance, upgradesBought: bought, sinkRatio, upkeepSpent, upkeepShare, ok, reason };
}

/**
 * EconomySim.inTargetBands, in its order: inflation, balance-high, starved, balance-low.
 * There is no maximum Sink Ratio: spending everything on things a player chose is healthy.
 */
export function inBands(a: Archetype, r: { balance: number; sinkRatio: number; upkeepShare: number }): { ok: boolean; reason: Reason } {
  if (r.sinkRatio < a.minSinkRatio) return { ok: false, reason: "inflation" };
  if (r.balance > a.maxBalance) return { ok: false, reason: "balance-high" };
  if (r.upkeepShare > a.maxUpkeepShare) return { ok: false, reason: "starved" };
  if (r.balance < a.minBalance) return { ok: false, reason: "balance-low" };
  return { ok: true, reason: "ok" };
}

export function simulateAll(k: Knobs): ArchetypeResult[] {
  return ARCHETYPES.map((a) => simulate(a, k));
}

export const REASON_TEXT: Record<Reason, string> = {
  ok: "inside its bands",
  inflation: "too few coins drain out (inflation)",
  starved: "forced upkeep eats over half its income (starved)",
  "balance-low": "ends below its lowest balance",
  "balance-high": "ends above its highest balance: coins pile up",
};

/** The goal: every player type ends inside its target bands. */
export function allInBands(results: ArchetypeResult[]): boolean {
  return results.length === ARCHETYPES.length && results.every((r) => r.ok);
}

const clampKnob = (spec: KnobSpec, raw: unknown, fallback: number): number => {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  return Math.min(spec.max, Math.max(spec.min, raw));
};

/** Validate a scenario from a link; anything off falls back to the game values. */
export function sanitize(raw: unknown): EcoScenario | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { v?: unknown; knobs?: unknown };
  if (r.v !== 1 || !r.knobs || typeof r.knobs !== "object") return null;
  const src = r.knobs as Record<string, unknown>;
  const knobs = { ...GAME_KNOBS };
  for (const spec of KNOBS) knobs[spec.key] = clampKnob(spec, src[spec.key], GAME_KNOBS[spec.key]);
  return { v: 1, knobs };
}

/** Luau for the current knobs, in the shape of EconomyModel.config. */
export function luau(k: Knobs): string {
  return [
    "-- EconomyModel.config with these values",
    "rates = {",
    `\tcoinValue = ${k.coinValue},`,
    `\tsurvivalBonus = ${k.survivalBonus},`,
    `\tcrawlerBounty = ${k.crawlerBounty},`,
    `\teventMultiplier = ${k.eventMultiplier},`,
    "},",
    `repairPerDrill = ${k.repairPrice} / ${REPAIR_EVERY},`,
    `shieldPrice = ${k.shieldPrice},`,
    `-- upgrade prices x ${k.upgradeScale / 100}, ${k.rebuilds} rebuilds; quests add ${k.questPerDay} a day`,
  ].join("\n");
}
