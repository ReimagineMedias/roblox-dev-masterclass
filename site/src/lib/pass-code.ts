import { hashSeed } from "./ask";

/**
 * The pass code a Course Runner prints when a challenge's test passes.
 * The game repo must compute the same value in Luau:
 *
 *   h1 = fnv1a32("beacon-yard:pass:" .. id)
 *   h2 = fnv1a32(tostring(h1) .. ":" .. id)
 *   code = "BY-" .. crockford(h1, 4) .. "-" .. crockford(h2, 4)
 *
 * crockford(n, 4) takes the four lowest 5-bit groups of n, most significant
 * first, from the alphabet below. It proves the learner reached the passing
 * run; it is not a secret, since the course is open source.
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function crockford(n: number, length: number): string {
  let out = "";
  for (let i = length - 1; i >= 0; i--) out += ALPHABET[(n >>> (i * 5)) & 31];
  return out;
}

export function passCodeFor(challengeId: string): string {
  const h1 = hashSeed(`beacon-yard:pass:${challengeId}`);
  const h2 = hashSeed(`${h1}:${challengeId}`);
  return `BY-${crockford(h1, 4)}-${crockford(h2, 4)}`;
}

/** Accepts lower case, spaces and the look-alikes Crockford base32 allows. */
export function normalizePassCode(input: string): string {
  const code = input.toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0").replace(/[^0-9A-Z]/g, "");
  // A payload can itself start with BY. Strip the prefix only on a full code.
  return code.length === 10 && code.startsWith("BY") ? code.slice(2) : code;
}

export function checkPassCode(challengeId: string, input: string): boolean {
  return normalizePassCode(input) === normalizePassCode(passCodeFor(challengeId));
}
