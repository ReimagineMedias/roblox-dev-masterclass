import fs from "node:fs";
import path from "node:path";

/**
 * Builds the GLB models behind the /yard viewer: site/public/models/*.glb.
 *
 * The game's art sources (the FBX and .blend files) are not in the game
 * repository: the meshes were uploaded to Roblox and are only referenced by id
 * in assets/templates/*.rbxmx. So this script does not convert meshes. It reads
 * what the game does ship and builds the models from that:
 *
 *   - assets/templates/{Beacon,Coin,Drone,Wrench}.rbxmx: every MeshPart's name,
 *     size in studs, offset and colour. The prop GLBs are low-poly stand-ins with
 *     exactly those bounding sizes and offsets, so they fit the yard the way the
 *     uploaded meshes do (the drone's rotors are separate nodes named like the
 *     game's Rotor<XX> Motor6D parts).
 *   - src/server/MapBuilder.luau: the yard layout (walls, gates, pad ring, shop,
 *     scrap stacks, signs). The numbers below mirror it; the script reads the
 *     Luau file and stops if a constant it relies on is no longer there.
 *
 * Units: 1 unit is 1 stud. Roblox and glTF are both right-handed with +Y up, so
 * positions carry over unchanged (Roblox's front is -Z).
 *
 * Usage (needs the game at its latest tag, m14):
 *   BEACON_YARD_DIR=../beacon-yard tsx scripts/build-yard-models.ts
 * BEACON_YARD_DIR defaults to the repository's game/ submodule, which only has
 * the right files once it is checked out at m14.
 */

type Vec3 = [number, number, number];
type Quat = [number, number, number, number];

const siteRoot = process.cwd();
const gameDir = path.resolve(siteRoot, process.env.BEACON_YARD_DIR ?? "../game");
const outDir = path.join(siteRoot, "public", "models");

// ---------- Reading the game ----------

interface Part {
  name: string;
  size: Vec3;
  pos: Vec3;
  color: Vec3;
  neon: boolean;
}

function read(rel: string): string {
  const file = path.join(gameDir, rel);
  if (!fs.existsSync(file)) {
    throw new Error(`Cannot find ${rel} under the game folder. Set BEACON_YARD_DIR to a checkout of the game at m14.`);
  }
  return fs.readFileSync(file, "utf8");
}

function num(tag: string, block: string): number {
  const m = new RegExp(`<${tag}>([^<]+)</${tag}>`).exec(block);
  if (!m) throw new Error(`Missing <${tag}> in a MeshPart`);
  return Number(m[1]);
}

/** Roblox material tokens in the templates: 256 is Metal, 288 is Neon. */
function parts(template: string): Part[] {
  const xml = read(`assets/templates/${template}.rbxmx`);
  const result: Part[] = [];
  for (const m of xml.matchAll(/<Item class="MeshPart"[^>]*>\s*<Properties>([\s\S]*?)<\/Properties>/g)) {
    const props = m[1]!;
    const name = /<string name="Name">([^<]+)</.exec(props)?.[1];
    const size = /<Vector3 name="size">([\s\S]*?)<\/Vector3>/.exec(props)?.[1];
    const cf = /<CoordinateFrame name="CFrame">([\s\S]*?)<\/CoordinateFrame>/.exec(props)?.[1];
    const col = /<Color3 name="Color">([\s\S]*?)<\/Color3>/.exec(props)?.[1];
    const material = /<token name="Material">(\d+)</.exec(props)?.[1];
    if (!name || !size || !cf || !col) throw new Error(`Incomplete MeshPart in ${template}.rbxmx`);
    result.push({
      name,
      size: [num("X", size), num("Y", size), num("Z", size)],
      pos: [num("X", cf), num("Y", cf), num("Z", cf)],
      color: [num("R", col), num("G", col), num("B", col)],
      neon: material === "288",
    });
  }
  return result;
}

function need(parts: Part[], name: string): Part {
  const p = parts.find((x) => x.name === name);
  if (!p) throw new Error(`The template has no MeshPart named ${name}`);
  return p;
}

// ---------- A tiny glTF 2.0 writer ----------

interface Geometry {
  pos: number[];
  nor: number[];
}

interface Material {
  name: string;
  color: [number, number, number, number];
  metallic: number;
  roughness: number;
  emissive?: Vec3;
}

interface NodeDef {
  name: string;
  mesh?: number;
  translation?: Vec3;
  rotation?: Quat;
  scale?: Vec3;
  children?: number[];
  extras?: Record<string, string | number>;
}

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (r: number, g: number, b: number): Vec3 => [lin(r / 255), lin(g / 255), lin(b / 255)];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Adds one triangle whose winding is flipped when it disagrees with the wanted outward normal. */
function tri(g: Geometry, a: Vec3, b: Vec3, c: Vec3, want?: Vec3) {
  let n = unit(cross(sub(b, a), sub(c, a)));
  let [q, r] = [b, c];
  if (want && dot(n, want) < 0) {
    [q, r] = [r, q];
    n = [-n[0], -n[1], -n[2]];
  }
  for (const v of [a, q, r]) {
    g.pos.push(...v);
    g.nor.push(...(want ?? n));
  }
}

function quad(g: Geometry, a: Vec3, b: Vec3, c: Vec3, d: Vec3, want: Vec3) {
  tri(g, a, b, c, want);
  tri(g, a, c, d, want);
}

/** A 1x1x1 box centred on the origin. */
function unitBox(): Geometry {
  const g: Geometry = { pos: [], nor: [] };
  const h = 0.5;
  const faces: Array<[Vec3, Vec3, Vec3]> = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[-1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [1, 0, 0], [0, 1, 0]],
  ];
  for (const [n, u, v] of faces) {
    const at = (s: number, t: number): Vec3 => [n[0] * h + u[0] * s * h + v[0] * t * h, n[1] * h + u[1] * s * h + v[1] * t * h, n[2] * h + u[2] * s * h + v[2] * t * h];
    quad(g, at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), n);
  }
  return g;
}

/** A surface of revolution around +Y: profile is [radius, y] pairs from bottom to top. */
function lathe(profile: Array<[number, number]>, seg: number, smooth: boolean): Geometry {
  const g: Geometry = { pos: [], nor: [] };
  const at = (r: number, y: number, a: number): Vec3 => [Math.cos(a) * r, y, Math.sin(a) * r];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, y0] = profile[i]!;
    const [r1, y1] = profile[i + 1]!;
    const dr = r1 - r0;
    const dy = y1 - y0;
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2;
      const a1 = ((s + 1) / seg) * Math.PI * 2;
      const mid = (a0 + a1) / 2;
      // Outward normal of the profile segment (dy, -dr), turned to the angle.
      const nOf = (a: number): Vec3 => {
        const l = Math.hypot(dr, dy) || 1;
        return [(dy / l) * Math.cos(a), -dr / l, (dy / l) * Math.sin(a)];
      };
      const p00 = at(r0, y0, a0);
      const p10 = at(r0, y0, a1);
      const p01 = at(r1, y1, a0);
      const p11 = at(r1, y1, a1);
      const flat = nOf(mid);
      if (r0 === 0 || r1 === 0) {
        // Cone triangle: the apex end has one point.
        if (r0 === 0) tri(g, p00, p11, p01, flat);
        else tri(g, p00, p10, p01, flat);
        continue;
      }
      if (smooth) {
        const quadVerts: Array<[Vec3, Vec3]> = [
          [p00, nOf(a0)],
          [p10, nOf(a1)],
          [p11, nOf(a1)],
          [p01, nOf(a0)],
        ];
        const order = [0, 1, 2, 0, 2, 3];
        const first = quadVerts[0]![0];
        const winding = dot(cross(sub(quadVerts[1]![0], first), sub(quadVerts[2]![0], first)), flat) >= 0;
        for (let k = 0; k < 6; k += 3) {
          const idx = order.slice(k, k + 3);
          const [i0, i1, i2] = winding ? idx : [idx[0]!, idx[2]!, idx[1]!];
          for (const ii of [i0!, i1!, i2!]) {
            g.pos.push(...quadVerts[ii]![0]);
            g.nor.push(...quadVerts[ii]![1]);
          }
        }
      } else {
        quad(g, p00, p10, p11, p01, flat);
      }
    }
  }
  return g;
}

class Gltf {
  private materials: Material[] = [];
  private meshes: Array<{ name: string; geometry: Geometry; material: number }> = [];
  private nodes: NodeDef[] = [];
  private meshCache = new Map<string, number>();
  private matCache = new Map<string, number>();

  material(m: Material): number {
    const key = JSON.stringify(m);
    const hit = this.matCache.get(key);
    if (hit !== undefined) return hit;
    this.materials.push(m);
    this.matCache.set(key, this.materials.length - 1);
    return this.materials.length - 1;
  }

  /** A mesh is shared by every node that uses the same shape key and material. */
  mesh(key: string, make: () => Geometry, material: number): number {
    const k = `${key}|${material}`;
    const hit = this.meshCache.get(k);
    if (hit !== undefined) return hit;
    this.meshes.push({ name: key, geometry: make(), material });
    this.meshCache.set(k, this.meshes.length - 1);
    return this.meshes.length - 1;
  }

  node(def: NodeDef): number {
    this.nodes.push(def);
    return this.nodes.length - 1;
  }

  /** Writes the file. `roots` are the scene's top-level node indices. */
  write(file: string, roots: number[]) {
    const chunks: Buffer[] = [];
    let offset = 0;
    const bufferViews: object[] = [];
    const accessors: object[] = [];
    const push = (data: Float32Array, target: number): { view: number; count: number } => {
      const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, target });
      chunks.push(buf);
      offset += buf.length;
      return { view: bufferViews.length - 1, count: data.length / 3 };
    };
    const meshesJson = this.meshes.map((m) => {
      const pos = push(new Float32Array(m.geometry.pos), 34962);
      const nor = push(new Float32Array(m.geometry.nor), 34962);
      const lo: Vec3 = [Infinity, Infinity, Infinity];
      const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < m.geometry.pos.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k]!, m.geometry.pos[i + k]!);
          hi[k] = Math.max(hi[k]!, m.geometry.pos[i + k]!);
        }
      }
      accessors.push({ bufferView: pos.view, componentType: 5126, count: pos.count, type: "VEC3", min: lo, max: hi });
      accessors.push({ bufferView: nor.view, componentType: 5126, count: nor.count, type: "VEC3" });
      return { name: m.name, primitives: [{ attributes: { POSITION: accessors.length - 2, NORMAL: accessors.length - 1 }, material: m.material, mode: 4 }] };
    });
    const json = {
      asset: { version: "2.0", generator: "beacon-yard site/scripts/build-yard-models.ts" },
      scene: 0,
      scenes: [{ name: path.basename(file, ".glb"), nodes: roots }],
      nodes: this.nodes.map((n) => {
        const o: Record<string, unknown> = { name: n.name };
        if (n.mesh !== undefined) o.mesh = n.mesh;
        if (n.translation) o.translation = n.translation.map(round);
        if (n.rotation) o.rotation = n.rotation.map(round);
        if (n.scale) o.scale = n.scale.map(round);
        if (n.children?.length) o.children = n.children;
        if (n.extras) o.extras = n.extras;
        return o;
      }),
      meshes: meshesJson,
      materials: this.materials.map((m) => ({
        name: m.name,
        pbrMetallicRoughness: { baseColorFactor: m.color.map(round), metallicFactor: m.metallic, roughnessFactor: m.roughness },
        ...(m.emissive ? { emissiveFactor: m.emissive.map(round) } : {}),
      })),
      accessors,
      bufferViews,
      buffers: [{ byteLength: offset }],
    };
    const bin = Buffer.concat(chunks);
    let jsonBuf = Buffer.from(JSON.stringify(json));
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]);
    const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
    const header = Buffer.alloc(12);
    header.write("glTF", 0, "ascii");
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(total, 8);
    const jh = Buffer.alloc(8);
    jh.writeUInt32LE(jsonBuf.length, 0);
    jh.write("JSON", 4, "ascii");
    const bh = Buffer.alloc(8);
    bh.writeUInt32LE(bin.length, 0);
    bh.write("BIN\0", 4, "latin1");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.concat([header, jh, jsonBuf, bh, bin]));
    console.log(`${path.relative(siteRoot, file)}  ${(total / 1024).toFixed(1)} KB  ${this.meshes.length} meshes, ${this.nodes.length} nodes`);
  }
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

function quatFromBasis(x: Vec3, y: Vec3, z: Vec3): Quat {
  // Rotation matrix with columns x, y, z.
  const m00 = x[0], m01 = y[0], m02 = z[0];
  const m10 = x[1], m11 = y[1], m12 = z[1];
  const m20 = x[2], m21 = y[2], m22 = z[2];
  const tr = m00 + m11 + m22;
  let q: Quat;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return q;
}

/** Roblox's CFrame.lookAt: the part's -Z points at the target. */
function lookAtQuat(at: Vec3, target: Vec3): Quat {
  const look = unit(sub(target, at));
  const z: Vec3 = [-look[0], -look[1], -look[2]];
  const x = unit(cross([0, 1, 0], z));
  const y = cross(z, x);
  return quatFromBasis(x, y, z);
}

/** Rotation that turns +Y into the direction of `to - from`. */
function yTo(from: Vec3, to: Vec3): Quat {
  const d = unit(sub(to, from));
  const dotUp = d[1];
  if (dotUp > 0.99999) return [0, 0, 0, 1];
  if (dotUp < -0.99999) return [1, 0, 0, 0];
  const axis = unit(cross([0, 1, 0], d));
  const angle = Math.acos(dotUp);
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

const axisAngle = (axis: Vec3, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};

// ---------- Shared shape and material helpers ----------

function box(g: Gltf, name: string, mat: number, size: Vec3, translation: Vec3, rotation?: Quat): number {
  const mesh = g.mesh("box", unitBox, mat);
  return g.node({ name, mesh, translation, scale: size, ...(rotation ? { rotation } : {}) });
}

/** A smooth cylinder along +Y of the given diameter and height. */
function cylinder(g: Gltf, name: string, mat: number, diameter: number, height: number, translation: Vec3, rotation?: Quat, seg = 32): number {
  const mesh = g.mesh(`cylinder${seg}`, () => lathe([[0, -0.5], [0.5, -0.5], [0.5, 0.5], [0, 0.5]], seg, true), mat);
  return g.node({ name, mesh, translation, scale: [diameter, height, diameter], ...(rotation ? { rotation } : {}) });
}

const paint = (r: number, gr: number, b: number, rough = 0.55, metal = 0.35, emissive?: Vec3): Material => ({
  name: "m",
  color: [...rgb(r, gr, b), 1],
  metallic: metal,
  roughness: rough,
  ...(emissive ? { emissive } : {}),
});

const named = (m: Material, name: string): Material => ({ ...m, name });
const neon = (name: string, r: number, gr: number, b: number): Material => {
  const c = rgb(r, gr, b);
  return { name, color: [...c, 1], metallic: 0, roughness: 0.4, emissive: c };
};

// ---------- The props ----------

function buildBeacon() {
  const ps = parts("Beacon");
  const base = need(ps, "Beacon");
  const emitter = need(ps, "Emitter");
  const g = new Gltf();
  const plate = g.material(named(paint(163, 162, 165, 0.45, 0.7), "plate-steel"));
  const glow = g.material(neon("emitter-cyan", Math.round(emitter.color[0] * 255), Math.round(emitter.color[1] * 255), Math.round(emitter.color[2] * 255)));
  const hexPrism = (): Geometry => lathe([[0, -0.5], [0.5, -0.5], [0.5, 0.5], [0, 0.5]], 6, false);
  const hex = g.mesh("hexPrism", hexPrism, plate);
  const baseNode = g.node({ name: "Beacon", mesh: hex, scale: [base.size[0], base.size[1], base.size[2]], translation: base.pos });
  // The emitter is a faceted crystal: a hexagonal bipyramid with a short waist.
  const crystal = g.mesh("crystal", () => lathe([[0, -0.5], [0.5, -0.2], [0.5, 0.2], [0, 0.5]], 6, false), glow);
  const emitterNode = g.node({ name: "Emitter", mesh: crystal, scale: [emitter.size[0], emitter.size[1], emitter.size[2]], translation: emitter.pos });
  g.write(path.join(outDir, "beacon.glb"), [baseNode, emitterNode]);
}

function buildCoin() {
  const coin = need(parts("Coin"), "Coin");
  const g = new Gltf();
  const gold = g.material({ name: "coin-gold", color: [...rgb(214, 160, 48), 1], metallic: 0.85, roughness: 0.32, emissive: rgb(120, 80, 10).map((v) => v * 0.35) as Vec3 });
  const [d, t] = [coin.size[0], coin.size[1]];
  const disc = cylinder(g, "Coin", gold, d, t, [0, 0, 0], undefined, 28);
  // A raised rim and a stamped centre, so a spinning coin reads as a coin.
  const rim = g.mesh("coinRim", () => lathe([[0.5, -0.5], [0.5, 0.5], [0.42, 0.5], [0.42, -0.5]], 28, true), gold);
  const rimNode = g.node({ name: "Rim", mesh: rim, scale: [d, t * 1.5, d], translation: [0, 0, 0] });
  g.write(path.join(outDir, "coin.glb"), [disc, rimNode]);
}

function buildDrone() {
  const ps = parts("Drone");
  const body = need(ps, "Drone");
  const eye = need(ps, "Eye");
  const g = new Gltf();
  const shell = g.material(named(paint(64, 92, 84, 0.5, 0.45), "drone-shell"));
  const dark = g.material(named(paint(40, 44, 50, 0.6, 0.5), "drone-dark"));
  const lens = g.material(neon("drone-eye", Math.round(eye.color[0] * 255), Math.round(eye.color[1] * 255), Math.round(eye.color[2] * 255)));
  const roots: number[] = [];
  roots.push(box(g, "Drone", shell, body.size, body.pos));
  roots.push(box(g, "Eye", lens, eye.size, eye.pos));
  for (const rotor of ps.filter((p) => /^Rotor(FL|FR|BL|BR)$/.test(p.name))) {
    // The arm runs from the body's side to the rotor hub.
    const from: Vec3 = [Math.sign(rotor.pos[0]) * body.size[0] * 0.4, rotor.pos[1] - 0.2, Math.sign(rotor.pos[2]) * body.size[2] * 0.35];
    const to: Vec3 = [rotor.pos[0], rotor.pos[1] - 0.06, rotor.pos[2]];
    const len = Math.hypot(...sub(to, from));
    const mid: Vec3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
    const armMesh = g.mesh("box", unitBox, dark);
    roots.push(g.node({ name: `${rotor.name}Arm`, mesh: armMesh, translation: mid, rotation: yTo(from, to), scale: [0.12, len, 0.12] }));
    // The rotor node's origin is the hub, so a spin is a rotation about +Y.
    const hub = cylinder(g, `${rotor.name}Hub`, dark, 0.16, rotor.size[1] * 2.2, [0, 0, 0]);
    const bladeA = box(g, `${rotor.name}BladeA`, dark, [rotor.size[0], rotor.size[1] * 0.7, 0.13], [0, 0, 0]);
    const bladeB = box(g, `${rotor.name}BladeB`, dark, [rotor.size[0], rotor.size[1] * 0.7, 0.13], [0, 0, 0], axisAngle([0, 1, 0], Math.PI / 2));
    roots.push(g.node({ name: rotor.name, translation: rotor.pos, children: [hub, bladeA, bladeB] }));
  }
  g.write(path.join(outDir, "drone.glb"), roots);
}

function buildWrench() {
  const ps = parts("Wrench");
  const handle = need(ps, "Handle");
  const jaw = need(ps, "Jaw");
  const g = new Gltf();
  const steel = g.material(named(paint(163, 162, 165, 0.38, 0.8), "wrench-steel"));
  const roots: number[] = [];
  // The handle lies along Z. A cylinder's axis is Y, so turn it 90 degrees about X.
  roots.push(cylinder(g, "Handle", steel, handle.size[0], handle.size[2], handle.pos, axisAngle([1, 0, 0], Math.PI / 2), 20));
  // The jaw is a flat open-ended head: a back bar and two prongs, with a gap between.
  const [jx, jy, jz] = jaw.size;
  const back = Math.min(0.34, jz * 0.34);
  roots.push(box(g, "JawBack", steel, [jx, jy, back], [jaw.pos[0], jaw.pos[1], jaw.pos[2] - jz / 2 + back / 2]));
  const prongW = jx * 0.3;
  for (const side of [-1, 1]) {
    roots.push(box(g, side < 0 ? "JawLeft" : "JawRight", steel, [prongW, jy, jz - back], [jaw.pos[0] + side * (jx / 2 - prongW / 2), jaw.pos[1], jaw.pos[2] + back / 2]));
  }
  g.write(path.join(outDir, "wrench.glb"), roots);
}

// ---------- The yard ----------

/** Constants this script mirrors. The Luau file must still hold each one. */
const LAYOUT_CHECKS = [
  'Vector3.new(96, 1, 96), CFrame.new(0, -0.5, 0)',
  "local wallHeight = 10",
  "local inner = 88",
  "local gateWidth = 8",
  "spawn.Position = Vector3.new(-30, 3, 0)",
  "Vector3.new(3, 6, 6)",
  "math.cos(angle) * 22, 0, math.sin(angle) * 22",
  "Vector3.new(4, 1, 4)",
  "CFrame.new(28, 3, 28)",
  "CFrame.new(0, 4, 18)",
  "Vector3.new(12, 4, 2.5)",
  "CFrame.new(-6, 2, -8)",
  "Vector3.new(2.5, 4, 12)",
  "CFrame.new(16, 2, -4)",
  "Vector3.new(20, 0.2, 8)",
  "CFrame.new(0, 0.12, 10)",
  "Vector3.new(0, 4.2, -8)",
  "Vector3.new(22, 4.2, 22)",
  "Vector3.new(-16, 3.6, 16)",
  "Vector3.new(12, 6.2, 40)",
  "Vector3.new(16, 0.15, 1.2)",
  "CFrame.new(-40, 1.2, -12 + index * 8)",
];

function buildYard() {
  const luau = read("src/server/MapBuilder.luau");
  for (const needle of LAYOUT_CHECKS) {
    if (!luau.includes(needle)) throw new Error(`MapBuilder.luau no longer contains "${needle}". Update site/scripts/build-yard-models.ts to match the game.`);
  }
  const g = new Gltf();
  const mat = (name: string, r: number, gr: number, b: number, rough: number, metal: number) => g.material({ name, color: [...rgb(r, gr, b), 1], metallic: metal, roughness: rough });
  const asphalt = mat("asphalt", 42, 40, 38, 0.95, 0);
  const steel = mat("rusted-steel", 62, 66, 74, 0.7, 0.5);
  const sand = mat("spawn-pad", 186, 168, 120, 0.8, 0);
  const plate = mat("floor-plate", 150, 148, 150, 0.5, 0.7);
  const scrap = mat("scrap", 120, 84, 60, 0.85, 0.4);
  const sign = mat("sign-board", 28, 26, 24, 0.7, 0.1);
  const bollard = mat("bollard", 176, 64, 36, 0.5, 0.5);
  const concrete = mat("shop-concrete", 176, 92, 42, 0.8, 0);
  const cyan = g.material(neon("beacon-cyan", 70, 210, 230));
  const gold = g.material(neon("pad-gold", 214, 160, 48));
  const hazard = g.material(neon("hazard", 214, 160, 32));

  const roots: number[] = [];
  const add = (n: number) => roots.push(n);

  add(box(g, "Base", asphalt, [96, 1, 96], [0, -0.5, 0]));

  // Walls: inner yard 88, walls 2 thick, 10 tall, a 16-stud gap on +Z for two 8-stud gates.
  const wallY = 5;
  const wallCenter = 45;
  const outer = 92;
  const segment = (outer - 16) / 2;
  const segmentCenter = 8 + segment / 2;
  add(box(g, "WallSouth", steel, [outer, 10, 2], [0, wallY, -wallCenter]));
  add(box(g, "WallEast", steel, [2, 10, outer], [wallCenter, wallY, 0]));
  add(box(g, "WallWest", steel, [2, 10, outer], [-wallCenter, wallY, 0]));
  add(box(g, "WallNorthLeft", steel, [segment, 10, 2], [-segmentCenter, wallY, wallCenter]));
  add(box(g, "WallNorthRight", steel, [segment, 10, 2], [segmentCenter, wallY, wallCenter]));
  add(box(g, "GateLeft", steel, [8, 10, 2], [-4, wallY, wallCenter]));
  add(box(g, "GateRight", steel, [8, 10, 2], [4, wallY, wallCenter]));

  add(box(g, "Spawn", sand, [6, 1, 6], [-30, 3, 0]));

  // The pedestal: a cylinder 3 tall and 6 across, standing on the floor.
  add(cylinder(g, "Pedestal", cyan, 6, 3, [0, 1.5, 0], undefined, 40));

  for (let i = 1; i <= 6; i++) {
    const a = (i - 1) * ((Math.PI * 2) / 6);
    add(box(g, `Pad${i}`, gold, [4, 1, 4], [Math.cos(a) * 22, 0, Math.sin(a) * 22]));
  }

  // The game gives the shop the concrete slot, so it is a copper-tinted concrete block, not neon.
  add(box(g, "Shop", concrete, [6, 6, 6], [28, 3, 28]));
  add(box(g, "ScrapStack1", scrap, [12, 4, 2.5], [-6, 2, -8]));
  add(box(g, "ScrapStack2", scrap, [2.5, 4, 12], [16, 2, -4]));
  add(box(g, "Walkway", plate, [20, 0.2, 8], [0, 0.12, 10]));
  add(box(g, "Hazard", hazard, [16, 0.15, 1.2], [0, 0.2, 40]));
  for (let i = 0; i < 4; i++) add(box(g, `Bollard${i + 1}`, bollard, [0.7, 2.4, 0.7], [-40, 1.2, -12 + i * 8]));

  // Station signs: 8 x 3.4 boards that face the middle of the yard (their front is -Z).
  const signs: Array<[string, Vec3]> = [
    ["BeaconSign", [0, 4.2, -8]],
    ["ShopSign", [22, 4.2, 22]],
    ["CoinSign", [-16, 3.6, 16]],
    ["GateSign", [12, 6.2, 40]],
  ];
  for (const [name, at] of signs) {
    add(box(g, name, sign, [8, 3.4, 0.35], at, lookAtQuat(at, [0, at[1], 0])));
  }

  g.write(path.join(outDir, "yard-world.glb"), roots);
}

// ---------- Main ----------

fs.mkdirSync(outDir, { recursive: true });
buildYard();
buildBeacon();
buildCoin();
buildDrone();
buildWrench();
