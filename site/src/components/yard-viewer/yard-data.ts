/**
 * What the /yard viewer shows: the layers, the hotspots, and the lesson that
 * teaches each one. Positions are in studs and come from the game's
 * MapBuilder.luau (same numbers as site/scripts/build-yard-models.ts).
 * Every claim in `facts` matches the game's code at tag m14.
 */

export type Layer = "server" | "client" | "stored";
export type LayerFilter = Layer | "all";
export type HotspotId = "beacon" | "pad" | "drone" | "wrench" | "shop" | "profile";
export type Vec3 = readonly [number, number, number];

export interface LayerInfo {
  label: string;
  /** The role in one sentence, from the brand: copper is the server, cyan the client, gold stored data. */
  role: string;
  /** The CSS custom property that colours this layer in text and borders. */
  cssVar: string;
}

export const LAYERS: Record<Layer, LayerInfo> = {
  server: { label: "Server", role: "Runs on Roblox's computers. It owns the rules and decides what is true.", cssVar: "--copper" },
  client: { label: "Client", role: "Runs on each player's device. It shows things and asks the server for changes.", cssVar: "--beacon" },
  stored: { label: "Stored data", role: "Saved between visits in the player's profile, so it survives leaving.", cssVar: "--pad" },
};

export const LAYER_ORDER: readonly Layer[] = ["server", "client", "stored"];

/** Colour of a layer on the 3D canvas, per lighting. These are the Paper and Dusk token values for copper, beacon and pad. */
export const LAYER_3D: Record<"day" | "dusk", Record<Layer, string>> = {
  day: { server: "#a77a55", client: "#196e7a", stored: "#825e0f" },
  dusk: { server: "#c69c72", client: "#46d2e6", stored: "#d6a030" },
};

export interface CameraView {
  /** Where the camera looks, in studs. */
  target: Vec3;
  /** Degrees around the vertical axis, 0 is looking from the +Z side (the gate side). */
  azimuth: number;
  /** Degrees above the horizon. */
  elevation: number;
  distance: number;
}

export interface Hotspot {
  id: HotspotId;
  label: string;
  /** What the thing is, in a few plain words. */
  what: string;
  /** Where the pin sits, in studs. */
  anchor: Vec3;
  /** Radius of the ground ring that marks it in a layer view. */
  ring: number;
  /** Where the ring sits on the ground. */
  ringAt: Vec3;
  /** The layer whose colour the pin has when every layer is shown. */
  primary: Layer;
  facts: Partial<Record<Layer, string>>;
  /** Lesson ref (module/lesson) that teaches it. */
  lesson: string;
  /** More lessons that cover the other layers. */
  also: readonly string[];
  view: CameraView;
}

export const HOTSPOTS: readonly Hotspot[] = [
  {
    id: "beacon",
    label: "Beacon",
    what: "The cyan crystal on the pedestal. Holding E on it starts a drill.",
    anchor: [0, 8.4, 0],
    ring: 5,
    ringAt: [0, 0.05, 0],
    primary: "server",
    facts: {
      server: "The server owns the round. The prompt only asks RoundService to start a 40 second drill, and the gate opens while it runs.",
      client: "Your screen shows the glow and the rising motes and plays the start sound. Nothing it does can start a round.",
      stored: "Surviving a drill is saved as an onboarding step (SurvivedDrill) in your profile.",
    },
    lesson: "m4-gameplay/round-loop",
    also: ["m4-gameplay/world-building"],
    view: { target: [0, 4, 0], azimuth: 20, elevation: 22, distance: 38 },
  },
  {
    id: "pad",
    label: "Coin pad",
    what: "One of six gold pads in a ring. A coin floats above each.",
    anchor: [22, 4.4, 0],
    ring: 3.4,
    ringAt: [22, 0.55, 0],
    primary: "server",
    facts: {
      server: "CoinService pays a touch once per visit, only when you are within 12 studs, and the coin comes back after 4 seconds.",
      client: "The spark burst and the pickup sound play on your screen once the server has paid.",
      stored: "The 5 coins go into your profile. The leaderstats number you see is only a display copy.",
    },
    lesson: "m4-gameplay/coins",
    also: ["m3-client-server/client-server"],
    view: { target: [22, 1, 0], azimuth: 60, elevation: 24, distance: 26 },
  },
  {
    id: "drone",
    label: "Drone",
    what: "The enemy. It hovers over the yard and goes for the nearest player.",
    anchor: [0, 7.2, 18],
    ring: 3,
    ringAt: [0, 0.05, 18],
    primary: "server",
    facts: {
      server: "The server moves it every frame toward the nearest player at 12 studs per second, stops 3 studs short, and decides every hit and stun.",
      client: "Each client spins the rotors itself. A spinning blade is a look, not a rule, so it never travels over the network.",
    },
    lesson: "m4-gameplay/drone",
    also: ["m4-gameplay/npc-pathfinding"],
    view: { target: [0, 4, 18], azimuth: -35, elevation: 18, distance: 24 },
  },
  {
    id: "wrench",
    label: "Wrench",
    what: "The tool every player spawns with. Here it floats above the spawn pad.",
    anchor: [-30, 7.4, 0],
    ring: 3.4,
    ringAt: [-30, 3.55, 0],
    primary: "client",
    facts: {
      server: "A swing is only a request. The server checks it, finds the hit with a raycast that can only see the Drone tag, and deals 34 damage.",
      client: "Your client plays the swing animation and shows the spark when the animation's Impact marker fires.",
    },
    lesson: "m4-gameplay/wrench",
    also: ["m3-client-server/security"],
    view: { target: [-30, 5, 0], azimuth: 55, elevation: 16, distance: 22 },
  },
  {
    id: "shop",
    label: "Shop",
    what: "The quartermaster's block in the corner. Speed 25, Shield 40.",
    anchor: [28, 8.8, 28],
    ring: 6,
    ringAt: [28, 0.05, 28],
    primary: "client",
    facts: {
      server: "ShopService checks the item, the price from Config and your saved coins before it spends anything. The button never decides.",
      client: "The shop window is React UI on your device. Its buttons only send a purchase request.",
      stored: "A Speed purchase is saved in your profile (speedOwned), so it is still there next visit.",
    },
    lesson: "m5-ui-audio/ui-react-1",
    also: ["m3-client-server/remotes"],
    view: { target: [28, 3, 28], azimuth: -30, elevation: 22, distance: 36 },
  },
  {
    id: "profile",
    label: "Your profile",
    what: "Not a part you can touch: the saved record for each player, shown here as a card.",
    anchor: [-30, 13, 0],
    ring: 0,
    ringAt: [-30, 3.6, 0],
    primary: "stored",
    facts: {
      server: "Only the server reads and writes the profile. ProfileStore locks it to one server at a time so two servers cannot overwrite each other.",
      client: "The client never sees the profile. It sees copies the server chooses to publish, like leaderstats and your shield count.",
      stored: "Your coins, whether you own Speed, and your onboarding step. Saved on a timer and when you leave.",
    },
    lesson: "m6-data-multiplayer/profilestore",
    also: ["m6-data-multiplayer/datastores"],
    view: { target: [-30, 8, 0], azimuth: 40, elevation: 14, distance: 30 },
  },
];

export const hotspotById = (id: HotspotId): Hotspot => {
  const h = HOTSPOTS.find((x) => x.id === id);
  if (!h) throw new Error(`Unknown hotspot ${id}`);
  return h;
};

export const OVERVIEW: CameraView = { target: [0, 2, 4], azimuth: 18, elevation: 38, distance: 128 };

/** Numbers the scene animates from, copied from the game's Config.luau and DroneService.luau. */
export const GAME = {
  droneSpeed: 12,
  droneStop: 3,
  droneHover: 4,
  droneSpawn: [0, 4, 18] as Vec3,
  playerSpawn: [-30, 3, 0] as Vec3,
  rotorSpin: 40,
  padRing: 22,
  padCount: 6,
  coinHeight: 2.2,
} as const;
