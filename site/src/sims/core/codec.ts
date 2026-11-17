/** Scenario <-> URL hash text: base64url of UTF-8 JSON, so a link carries a whole scenario. */

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const std = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(std + "=".repeat((4 - (std.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function encodeScenario(value: unknown): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

/** Parse text from a hash. Returns undefined for anything that is not valid JSON; callers still validate the shape. */
export function decodeScenario(text: string): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(fromBase64Url(text)));
  } catch {
    return undefined;
  }
}

/** The hash is `<anchor>` or `<anchor>=<scenario>`; returns the scenario part for this anchor. */
export function scenarioFromHash(hash: string, anchor: string): string | undefined {
  const h = hash.replace(/^#/, "");
  const prefix = `${anchor}=`;
  return h.startsWith(prefix) ? h.slice(prefix.length) : undefined;
}

export function hashFor(anchor: string, value: unknown): string {
  return `#${anchor}=${encodeScenario(value)}`;
}
