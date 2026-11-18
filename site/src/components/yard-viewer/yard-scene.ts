import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GAME, HOTSPOTS, LAYER_3D, OVERVIEW, hotspotById, type CameraView, type HotspotId, type LayerFilter, type Layer } from "./yard-data";

/**
 * The 3D yard. Everything three.js lives in this file, which the viewer loads
 * with a dynamic import, so the library never reaches a page that does not
 * open /yard. The geometry is the GLBs in /models (see scripts/build-yard-models.ts).
 */

export type Lighting = "day" | "dusk";

export interface SceneOptions {
  canvas: HTMLCanvasElement;
  frame: HTMLElement;
  pins: ReadonlyMap<HotspotId, HTMLElement>;
  lighting: Lighting;
  layer: LayerFilter;
  animate: boolean;
  onPick: (id: HotspotId | null) => void;
  onProgress: (loaded: number, total: number) => void;
  onLost: () => void;
}

export interface YardScene {
  setLighting(l: Lighting): void;
  setLayer(l: LayerFilter): void;
  setAnimate(on: boolean): void;
  setSelected(id: HotspotId | null): void;
  focus(id: HotspotId): void;
  resetView(): void;
  nudge(azimuthDeg: number, elevationDeg: number, zoomFactor: number): void;
  dispose(): void;
}

const MODELS = ["yard-world", "beacon", "coin", "drone", "wrench"] as const;
const RAD = Math.PI / 180;
const FOV = 34;

interface LightingPalette {
  background: string;
  ground: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sun: string;
  sunIntensity: number;
  sunAt: THREE.Vector3Tuple;
  env: number;
  exposure: number;
  emissive: number;
  beam: number;
  glow: number;
}

/** Scene colours. The backgrounds are the Paper and Dusk panel tokens (tokens.css). */
const PALETTE: Record<Lighting, LightingPalette> = {
  day: {
    background: "#e7e2da",
    ground: "#d9d2c7",
    hemiSky: "#fff6e6",
    hemiGround: "#b9ab98",
    hemiIntensity: 1.15,
    sun: "#fff1dc",
    sunIntensity: 2.9,
    sunAt: [-48, 84, 58],
    env: 0.75,
    exposure: 1.0,
    emissive: 0.5,
    beam: 0.06,
    glow: 0,
  },
  dusk: {
    background: "#262423",
    ground: "#1f1d1c",
    hemiSky: "#6f6585",
    hemiGround: "#2a2430",
    hemiIntensity: 1.0,
    sun: "#ff9a58",
    sunIntensity: 2.3,
    sunAt: [-72, 26, -44],
    env: 0.28,
    exposure: 1.05,
    emissive: 1.55,
    beam: 0.17,
    glow: 1,
  },
};

type WallName = "WallSouth" | "WallEast" | "WallWest" | "WallNorthLeft" | "WallNorthRight" | "GateLeft" | "GateRight";
/** Outward direction of each wall, so the ones between the camera and the yard can fade. */
const WALL_NORMALS: Record<WallName, THREE.Vector3Tuple> = {
  WallSouth: [0, 0, -1],
  WallEast: [1, 0, 0],
  WallWest: [-1, 0, 0],
  WallNorthLeft: [0, 0, 1],
  WallNorthRight: [0, 0, 1],
  GateLeft: [0, 0, 1],
  GateRight: [0, 0, 1],
};
const WALL_DISTANCE = 45;

const SIGNS: Record<string, { title: string; body: string }> = {
  BeaconSign: { title: "BEACON", body: "Hold E to start the drill" },
  ShopSign: { title: "QUARTERMASTER", body: "Speed 25   Shield 40   Pack 50" },
  CoinSign: { title: "COIN PADS", body: "Touch a pad. +5 coins" },
  GateSign: { title: "YARD GATE", body: "Opens while the drill is active" },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => t * t * (3 - 2 * t);

interface Rig {
  target: THREE.Vector3;
  az: number;
  el: number;
  dist: number;
}

const rigOf = (v: CameraView, dist = v.distance): Rig => ({ target: new THREE.Vector3(...v.target), az: v.azimuth * RAD, el: v.elevation * RAD, dist });

async function fontReady(spec: string) {
  try {
    await document.fonts.load(spec);
  } catch {
    /* the canvas falls back to the next family */
  }
}

function signTexture(title: string, body: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 217;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#1c1812";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#ffd260";
    g.font = '800 54px "Manrope Variable", "Manrope", Arial, sans-serif';
    g.textBaseline = "top";
    g.fillText(title, 32, 28);
    g.fillStyle = "#ece0c4";
    g.font = '500 30px "Inter Variable", "Inter", Arial, sans-serif';
    wrapText(g, body, 32, 108, c.width - 64, 38);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  let line = "";
  let at = y;
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width > maxWidth && line) {
      g.fillText(line, x, at);
      line = word;
      at += lineHeight;
    } else {
      line = next;
    }
  }
  if (line) g.fillText(line, x, at);
}

function profileTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "rgba(28, 22, 10, 0.92)";
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = "#d6a030";
    g.lineWidth = 6;
    g.strokeRect(6, 6, c.width - 12, c.height - 12);
    g.fillStyle = "#d6a030";
    g.font = '500 26px "IBM Plex Mono", ui-monospace, monospace';
    g.textBaseline = "top";
    g.fillText("PROFILE  (saved)", 30, 30);
    g.fillStyle = "#ece0c4";
    g.font = '500 34px "IBM Plex Mono", ui-monospace, monospace';
    g.fillText("coins        35", 30, 92);
    g.fillText("speedOwned   true", 30, 140);
    g.fillText("onboarding   2", 30, 188);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.45)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}

export async function createYardScene(opts: SceneOptions): Promise<YardScene> {
  const { canvas, frame } = opts;
  const small = window.matchMedia("(max-width: 700px)").matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 900);

  // ---- Lights ----
  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  sun.shadow.camera.left = -72;
  sun.shadow.camera.right = 72;
  sun.shadow.camera.top = 72;
  sun.shadow.camera.bottom = -72;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 320;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.4;
  scene.add(hemi, sun, sun.target);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTexture = pmrem.fromScene(room, 0.04).texture;
  scene.environment = envTexture;
  room.dispose();

  // Lights that only exist at dusk: the beacon, the pads and the shop glow.
  const glows: THREE.PointLight[] = [];
  const addGlow = (color: string, at: THREE.Vector3Tuple, intensity: number, distance: number) => {
    const l = new THREE.PointLight(color, intensity, distance, 2);
    l.position.set(...at);
    scene.add(l);
    glows.push(l);
    return l;
  };
  addGlow("#46d2e6", [0, 9, 0], 1100, 80);
  addGlow("#b05c2a", [28, 7, 28], 700, 45);
  for (let i = 0; i < GAME.padCount; i++) {
    const a = (i * Math.PI * 2) / GAME.padCount;
    addGlow("#d6a030", [Math.cos(a) * GAME.padRing, 3.2, Math.sin(a) * GAME.padRing], 120, 22);
  }

  // The ground the yard sits on: a wide disc that fades into the fog.
  const groundMat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(520, 64), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.02;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---- Models ----
  const loader = new GLTFLoader();
  let loaded = 0;
  const gltf = await Promise.all(
    MODELS.map((name) =>
      loader.loadAsync(`/models/${name}.glb`).then((g) => {
        loaded += 1;
        opts.onProgress(loaded, MODELS.length);
        return g;
      }),
    ),
  );
  const [worldGltf, beaconGltf, coinGltf, droneGltf, wrenchGltf] = gltf;
  if (!worldGltf || !beaconGltf || !coinGltf || !droneGltf || !wrenchGltf) throw new Error("A yard model did not load");

  const world = worldGltf.scene;
  scene.add(world);
  const emissives: Array<{ m: THREE.MeshStandardMaterial; base: number }> = [];
  const shadowize = (root: THREE.Object3D, cast = true) =>
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      const mat = mesh.material;
      if (mat instanceof THREE.MeshStandardMaterial && (mat.emissive.r > 0 || mat.emissive.g > 0 || mat.emissive.b > 0) && !emissives.some((e) => e.m === mat)) emissives.push({ m: mat, base: 1 });
    });
  shadowize(world);

  // Walls fade when they stand between the camera and the yard.
  const walls: Array<{ mesh: THREE.Mesh; normal: THREE.Vector3; material: THREE.MeshStandardMaterial }> = [];
  for (const [name, n] of Object.entries(WALL_NORMALS)) {
    const mesh = world.getObjectByName(name) as THREE.Mesh | undefined;
    if (!mesh || !mesh.isMesh) continue;
    const material = (mesh.material as THREE.MeshStandardMaterial).clone();
    material.transparent = true;
    mesh.material = material;
    mesh.castShadow = true;
    walls.push({ mesh, normal: new THREE.Vector3(...n), material });
  }

  // The beacon sits on the pedestal. The model's origin is the middle of its base, 3.3 studs up (BEACON_DROP in MapBuilder).
  const beacon = beaconGltf.scene;
  beacon.position.set(0, 3.3, 0);
  shadowize(beacon);
  const emitter = beacon.getObjectByName("Emitter");
  const emitterY = emitter?.position.y ?? 2.1375;
  scene.add(beacon);

  // Six coins, one above each pad.
  const coins: THREE.Group[] = [];
  for (let i = 0; i < GAME.padCount; i++) {
    const a = (i * Math.PI * 2) / GAME.padCount;
    const spin = new THREE.Group();
    const upright = coinGltf.scene.clone(true);
    upright.rotation.x = Math.PI / 2;
    spin.add(upright);
    spin.position.set(Math.cos(a) * GAME.padRing, GAME.coinHeight, Math.sin(a) * GAME.padRing);
    spin.userData.phase = i * 1.05;
    coins.push(spin);
    scene.add(spin);
  }
  for (const c of coins) shadowize(c);

  // The drone and its rotors.
  const drone = new THREE.Group();
  const droneModel = droneGltf.scene;
  drone.add(droneModel);
  const rotors = (["RotorFL", "RotorFR", "RotorBL", "RotorBR"] as const).map((n) => droneModel.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
  shadowize(droneModel);
  drone.position.set(...GAME.droneSpawn);
  scene.add(drone);

  // The wrench floats over the spawn pad.
  const wrench = new THREE.Group();
  wrench.add(wrenchGltf.scene);
  wrenchGltf.scene.scale.setScalar(1.7);
  shadowize(wrench);
  wrench.position.set(-30, 5.4, 0);
  scene.add(wrench);

  // Signs get the text the game draws on them.
  const textures: THREE.Texture[] = [];
  await Promise.all([fontReady('800 54px "Manrope Variable"'), fontReady('500 30px "Inter Variable"'), fontReady('500 26px "IBM Plex Mono"')]);
  for (const [name, text] of Object.entries(SIGNS)) {
    const board = world.getObjectByName(name);
    if (!board) continue;
    const tex = signTexture(text.title, text.body);
    textures.push(tex);
    // The board's local scale is its size (8 x 3.4 x 0.35); undo it so the plane is 7.7 x 3.2.
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(7.7 / 8, 3.2 / 3.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    plane.position.z = -0.52;
    plane.rotation.y = Math.PI;
    board.add(plane);
  }

  // The profile card: stored data has no part in the game, so it is drawn as a card.
  const cardTex = profileTexture();
  textures.push(cardTex);
  const card = new THREE.Sprite(new THREE.SpriteMaterial({ map: cardTex, transparent: true, depthWrite: false, toneMapped: false }));
  card.scale.set(11, 5.5, 1);
  card.position.set(-30, 12.6, 0);
  scene.add(card);

  // ---- Client-side flourishes: the beam over the beacon and rising motes ----
  const beamMat = new THREE.MeshBasicMaterial({ color: "#46d2e6", transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.0, 22, 24, 1, true), beamMat);
  beam.position.set(0, 3.3 + emitterY + 11, 0);
  scene.add(beam);

  const dot = dotTexture();
  textures.push(dot);
  const MOTE_COUNT = 90;
  const moteBase = new Float32Array(MOTE_COUNT * 3);
  const motePhase = new Float32Array(MOTE_COUNT);
  const moteColor = new Float32Array(MOTE_COUNT * 3);
  const cyan = new THREE.Color("#46d2e6");
  const gold = new THREE.Color("#d6a030");
  for (let i = 0; i < MOTE_COUNT; i++) {
    const atBeacon = i < 40;
    const pad = (i - 40) % GAME.padCount;
    const a = (pad * Math.PI * 2) / GAME.padCount;
    const r = Math.random() * (atBeacon ? 1.3 : 1.6);
    const t = Math.random() * Math.PI * 2;
    const cx = atBeacon ? 0 : Math.cos(a) * GAME.padRing;
    const cz = atBeacon ? 0 : Math.sin(a) * GAME.padRing;
    moteBase[i * 3] = cx + Math.cos(t) * r;
    moteBase[i * 3 + 1] = atBeacon ? 5 : 0.7;
    moteBase[i * 3 + 2] = cz + Math.sin(t) * r;
    motePhase[i] = Math.random();
    (atBeacon ? cyan : gold).toArray(moteColor, i * 3);
  }
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(MOTE_COUNT * 3);
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute("color", new THREE.BufferAttribute(moteColor, 3));
  const motes = new THREE.Points(moteGeo, new THREE.PointsMaterial({ size: 0.9, map: dot, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.9 }));
  motes.frustumCulled = false;
  scene.add(motes);
  const updateMotes = (t: number) => {
    for (let i = 0; i < MOTE_COUNT; i++) {
      const life = (t * 0.22 + motePhase[i]!) % 1;
      const rise = i < 40 ? 9 : 4;
      motePos[i * 3] = moteBase[i * 3]!;
      motePos[i * 3 + 1] = moteBase[i * 3 + 1]! + life * rise;
      motePos[i * 3 + 2] = moteBase[i * 3 + 2]!;
    }
    moteGeo.attributes.position!.needsUpdate = true;
  };

  // ---- Rings that mark what belongs to a layer ----
  const rings = new Map<HotspotId, THREE.Mesh>();
  for (const h of HOTSPOTS) {
    if (h.ring <= 0) continue;
    const mesh = new THREE.Mesh(new THREE.RingGeometry(h.ring * 0.84, h.ring, 72), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(...h.ringAt);
    mesh.renderOrder = 2;
    scene.add(mesh);
    rings.set(h.id, mesh);
  }
  // A dashed line from the drone's spawn to where it stops next to a player: the rule it follows.
  const chasePoints = [new THREE.Vector3(...GAME.droneSpawn), new THREE.Vector3(...GAME.playerSpawn).setY(GAME.droneHover)];
  const chaseLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(chasePoints), new THREE.LineDashedMaterial({ color: "#c69c72", dashSize: 1.4, gapSize: 1, transparent: true, opacity: 0.8, toneMapped: false }));
  chaseLine.computeLineDistances();
  scene.add(chaseLine);

  // ---- Picking ----
  const pickables: Array<{ id: HotspotId; mesh: THREE.Mesh }> = [];
  const pickMat = new THREE.MeshBasicMaterial({ visible: false });
  const addPick = (id: HotspotId, parent: THREE.Object3D, radius: number, at: THREE.Vector3Tuple = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), pickMat);
    mesh.position.set(...at);
    parent.add(mesh);
    pickables.push({ id, mesh });
  };
  addPick("beacon", scene, 4.5, [0, 5.5, 0]);
  for (const c of coins) addPick("pad", c, 3, [0, -1.4, 0]);
  addPick("drone", drone, 3.2);
  addPick("wrench", wrench, 3);
  addPick("shop", scene, 4.5, [28, 3, 28]);
  addPick("profile", card, 0.5);
  const raycaster = new THREE.Raycaster();

  // ---- Camera rig ----
  const aspectOf = () => canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const overviewDistance = () => clamp(Math.max(OVERVIEW.distance, 58 / (Math.tan((FOV * RAD) / 2) * aspectOf())), 90, 280);
  const cur = rigOf(OVERVIEW, overviewDistance());
  const goal = rigOf(OVERVIEW, overviewDistance());
  let atOverview = true;
  let instant = !opts.animate;

  function applyCamera() {
    const ce = Math.cos(cur.el);
    camera.position.set(cur.target.x + cur.dist * ce * Math.sin(cur.az), cur.target.y + cur.dist * Math.sin(cur.el), cur.target.z + cur.dist * ce * Math.cos(cur.az));
    camera.lookAt(cur.target);
  }

  /** Moves the camera toward its goal; returns true while it is still moving. */
  function stepRig(dt: number): boolean {
    let dAz = goal.az - cur.az;
    dAz = Math.atan2(Math.sin(dAz), Math.cos(dAz));
    const dEl = goal.el - cur.el;
    const dDist = goal.dist - cur.dist;
    const dTarget = goal.target.distanceTo(cur.target);
    const settled = Math.abs(dAz) < 1e-4 && Math.abs(dEl) < 1e-4 && Math.abs(dDist) < 0.02 && dTarget < 0.02;
    if (settled) return false;
    const k = instant ? 1 : 1 - Math.exp(-dt * 7);
    cur.az += dAz * k;
    cur.el += dEl * k;
    cur.dist += dDist * k;
    cur.target.lerp(goal.target, k);
    return k < 1;
  }

  function setGoal(v: CameraView, dist = v.distance) {
    goal.target.set(...v.target);
    goal.az = v.azimuth * RAD;
    goal.el = v.elevation * RAD;
    goal.dist = dist;
  }

  // ---- Per-frame state ----
  let lighting = opts.lighting;
  let layer = opts.layer;
  let animate = opts.animate;
  let selected: HotspotId | null = null;
  let visible = true;
  let disposed = false;
  let raf = 0;
  let dirty = true;
  let last = 0;
  let clock = 0;
  const tmp = new THREE.Vector3();

  function applyLighting() {
    const p = PALETTE[lighting];
    const bg = new THREE.Color(p.background);
    scene.background = bg;
    scene.fog = new THREE.Fog(bg, 190, 560);
    groundMat.color.set(p.ground);
    hemi.color.set(p.hemiSky);
    hemi.groundColor.set(p.hemiGround);
    hemi.intensity = p.hemiIntensity;
    sun.color.set(p.sun);
    sun.intensity = p.sunIntensity;
    sun.position.set(...p.sunAt);
    renderer.toneMappingExposure = p.exposure;
    scene.environmentIntensity = p.env;
    for (const e of emissives) e.m.emissiveIntensity = p.emissive;
    beamMat.opacity = p.beam;
    for (const g of glows) g.visible = p.glow > 0;
    (chaseLine.material as THREE.LineDashedMaterial).color.set(LAYER_3D[lighting].server);
    applyRings();
    dirty = true;
  }

  function applyRings() {
    const colors = LAYER_3D[lighting];
    for (const h of HOTSPOTS) {
      const ring = rings.get(h.id);
      if (!ring) continue;
      const mat = ring.material as THREE.MeshBasicMaterial;
      const inLayer = layer === "all" ? true : h.facts[layer as Layer] !== undefined;
      const colorLayer: Layer = layer === "all" ? h.primary : (layer as Layer);
      mat.color.set(colors[colorLayer]);
      const emphasis = selected === h.id;
      mat.opacity = !inLayer ? 0 : emphasis ? 0.95 : layer === "all" ? 0.42 : 0.8;
    }
    chaseLine.visible = layer === "all" || layer === "server";
    dirty = true;
  }

  function updateWalls() {
    for (const w of walls) {
      // The camera is outside this wall when it is further along the wall's normal than the wall itself.
      const outside = tmp.copy(camera.position).dot(w.normal) > WALL_DISTANCE;
      const target = outside ? 0.1 : 1;
      if (Math.abs(w.material.opacity - target) > 0.001) {
        w.material.opacity = target;
        w.material.depthWrite = !outside;
        w.mesh.castShadow = !outside;
      }
    }
  }

  const chase = {
    wait: 1.6,
    go: Math.max(0.1, (Math.hypot(GAME.playerSpawn[0] - GAME.droneSpawn[0], GAME.playerSpawn[2] - GAME.droneSpawn[2]) - GAME.droneStop) / GAME.droneSpeed),
    hold: 1.8,
  };
  const chaseTotal = chase.wait + chase.go + chase.hold + chase.go;
  const spawnV = new THREE.Vector2(GAME.droneSpawn[0], GAME.droneSpawn[2]);
  const stopV = (() => {
    const to = new THREE.Vector2(GAME.playerSpawn[0], GAME.playerSpawn[2]);
    const dir = to.clone().sub(spawnV);
    const len = dir.length();
    return spawnV.clone().add(dir.multiplyScalar((len - GAME.droneStop) / len));
  })();

  function poseDrone(t: number) {
    const time = t % chaseTotal;
    const bob = Math.sin(t * 2.2) * 0.18;
    let u = 0;
    let heading = new THREE.Vector2().subVectors(stopV, spawnV);
    let moving = false;
    if (time < chase.wait) u = 0;
    else if (time < chase.wait + chase.go) {
      u = ease((time - chase.wait) / chase.go);
      moving = true;
    } else if (time < chase.wait + chase.go + chase.hold) u = 1;
    else {
      u = 1 - ease((time - chase.wait - chase.go - chase.hold) / chase.go);
      heading = heading.clone().negate();
      moving = true;
    }
    const p = spawnV.clone().lerp(stopV, u);
    drone.position.set(p.x, GAME.droneHover + bob, p.y);
    drone.rotation.y = Math.atan2(-heading.x, -heading.y);
    drone.rotation.x = moving ? -0.18 : 0;
    drone.rotation.z = Math.sin(t * 1.3) * 0.03;
  }

  function poseStatic() {
    drone.position.set(...GAME.droneSpawn);
    drone.rotation.set(0, Math.atan2(-(stopV.x - spawnV.x), -(stopV.y - spawnV.y)), 0);
    for (const r of rotors) r.rotation.y = 0.4;
    for (const c of coins) c.rotation.y = 0.5 + (c.userData.phase as number);
    if (emitter) emitter.position.y = emitterY;
    wrench.rotation.set(0.3, 0.9, 0);
    wrench.position.y = 5.4;
    updateMotes(0.2);
  }

  function pose(t: number) {
    poseDrone(t);
    for (const r of rotors) r.rotation.y = t * GAME.rotorSpin;
    for (const c of coins) {
      const ph = c.userData.phase as number;
      c.rotation.y = t * 1.6 + ph;
      c.position.y = GAME.coinHeight + Math.sin(t * 1.8 + ph) * 0.22;
    }
    if (emitter) {
      emitter.position.y = emitterY + Math.sin(t * 1.3) * 0.22;
      emitter.rotation.y = t * 0.5;
    }
    wrench.rotation.set(0.3, t * 0.7, 0);
    wrench.position.y = 5.4 + Math.sin(t * 1.5) * 0.3;
    updateMotes(t);
    // The selected ring breathes a little.
    for (const h of HOTSPOTS) {
      const ring = rings.get(h.id);
      if (ring && selected === h.id) (ring.material as THREE.MeshBasicMaterial).opacity = 0.7 + Math.sin(t * 3) * 0.25;
    }
  }

  // ---- Pins ----
  const pinPoint = new THREE.Vector3();
  function placePins() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    for (const hot of HOTSPOTS) {
      const el = opts.pins.get(hot.id);
      if (!el) continue;
      pinPoint.set(...hot.anchor).project(camera);
      const off = pinPoint.z > 1 || pinPoint.z < -1;
      const x = (pinPoint.x * 0.5 + 0.5) * w;
      const y = (-pinPoint.y * 0.5 + 0.5) * h;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.dataset.off = off ? "1" : "0";
      el.dataset.side = x > w * 0.62 ? "left" : "right";
    }
  }

  function render() {
    applyCamera();
    updateWalls();
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    placePins();
  }

  function schedule() {
    if (raf || disposed) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const moving = stepRig(dt);
    const running = animate && visible;
    if (running) {
      clock += dt;
      pose(clock);
    }
    if (dirty || moving || running) render();
    dirty = false;
    if (moving || running) raf = requestAnimationFrame(tick);
  }

  function invalidate() {
    dirty = true;
    schedule();
  }

  // ---- Size ----
  function resize() {
    const w = frame.clientWidth;
    const h = frame.clientHeight;
    if (w < 2 || h < 2) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (atOverview) {
      const d = overviewDistance();
      goal.dist = d;
      cur.dist = d;
    }
    invalidate();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(frame);

  const io = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    if (visible) invalidate();
  });
  io.observe(frame);

  // ---- Input ----
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  let down: { x: number; y: number; t: number } | null = null;
  let moved = 0;

  const userMoved = () => {
    atOverview = false;
    instant = !animate;
  };

  function onPointerDown(e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
      moved = 0;
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      down = null;
    }
  }

  function onPointerMove(e: PointerEvent) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 1) {
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 5) {
        userMoved();
        goal.az -= dx * 0.0065;
        goal.el = clamp(goal.el + dy * 0.0055, 6 * RAD, 82 * RAD);
        if (instant) {
          cur.az = goal.az;
          cur.el = goal.el;
        }
        invalidate();
      }
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinch > 0 && d > 0) {
        userMoved();
        goal.dist = clamp(goal.dist * (pinch / d), 24, 300);
        if (instant) cur.dist = goal.dist;
        invalidate();
      }
      pinch = d;
    }
  }

  function onPointerUp(e: PointerEvent) {
    const wasTap = down !== null && moved <= 5 && performance.now() - down.t < 600 && pointers.size === 1;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (wasTap && down) {
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(pickables.map((p) => p.mesh), false)[0];
      const id = hit ? pickables.find((p) => p.mesh === hit.object)?.id ?? null : null;
      opts.onPick(id);
    }
    down = null;
  }

  function onWheel(e: WheelEvent) {
    // Scrolling the page must keep working, so the wheel zooms only once the view has focus.
    if (!(frame.contains(document.activeElement) || e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    userMoved();
    goal.dist = clamp(goal.dist * Math.exp(e.deltaY * 0.0012), 24, 300);
    if (instant) cur.dist = goal.dist;
    invalidate();
  }

  function onContextLost(e: Event) {
    e.preventDefault();
    opts.onLost();
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("webglcontextlost", onContextLost);

  // ---- Start ----
  applyLighting();
  resize();
  if (!animate) poseStatic();
  else pose(0);
  applyRings();
  render();
  applyCamera();
  invalidate();

  return {
    setLighting(l) {
      lighting = l;
      applyLighting();
      invalidate();
    },
    setLayer(l) {
      layer = l;
      applyRings();
      invalidate();
    },
    setAnimate(on) {
      animate = on;
      instant = !on;
      if (!on) poseStatic();
      invalidate();
      applyRings();
    },
    setSelected(id) {
      selected = id;
      applyRings();
      invalidate();
    },
    focus(id) {
      atOverview = false;
      instant = !animate;
      setGoal(hotspotById(id).view);
      if (instant) {
        cur.az = goal.az;
        cur.el = goal.el;
        cur.dist = goal.dist;
        cur.target.copy(goal.target);
      }
      invalidate();
    },
    resetView() {
      atOverview = true;
      instant = !animate;
      setGoal(OVERVIEW, overviewDistance());
      if (instant) {
        cur.az = goal.az;
        cur.el = goal.el;
        cur.dist = goal.dist;
        cur.target.copy(goal.target);
      }
      invalidate();
    },
    nudge(azimuthDeg, elevationDeg, zoomFactor) {
      userMoved();
      goal.az += azimuthDeg * RAD;
      goal.el = clamp(goal.el + elevationDeg * RAD, 6 * RAD, 82 * RAD);
      goal.dist = clamp(goal.dist * zoomFactor, 24, 300);
      if (instant) {
        cur.az = goal.az;
        cur.el = goal.el;
        cur.dist = goal.dist;
      }
      invalidate();
    },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      disposeTree(scene);
      for (const t of textures) t.dispose();
      envTexture.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
