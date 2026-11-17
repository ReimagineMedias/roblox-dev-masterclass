/** A seeded random source: the same seed always gives the same sequence. */
export type Rng = () => number;

/** mulberry32: small, fast and good enough for simulations. Returns floats in [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A short hex id, a stand-in for a ReservedServerId, drawn from the rng. */
export function hexId(rng: Rng, length = 4): string {
  let out = "";
  for (let i = 0; i < length; i++) out += Math.floor(rng() * 16).toString(16);
  return out;
}
