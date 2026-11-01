import type { LuauEnv } from "./check";

/**
 * Share-by-URL for /play. The code lives in the URL hash, so it never reaches
 * a server: `#code=z<base64url of deflate-raw(UTF-8)>&env=roblox-lite`. Where
 * CompressionStream is missing, the prefix is `b` and the bytes are stored
 * uncompressed. Browser-only (TextEncoder, CompressionStream, btoa).
 */

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeShare(code: string, env: LuauEnv): Promise<string> {
  const raw = new TextEncoder().encode(code);
  const packed = typeof CompressionStream === "function" ? `z${toBase64Url(await pipe(raw, new CompressionStream("deflate-raw")))}` : `b${toBase64Url(raw)}`;
  const params = new URLSearchParams({ code: packed });
  if (env !== "luau") params.set("env", env);
  return `#${params.toString()}`;
}

export async function decodeShare(hash: string): Promise<{ code: string; env: LuauEnv } | null> {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const packed = params.get("code");
  if (!packed) return null;
  const env: LuauEnv = params.get("env") === "roblox-lite" ? "roblox-lite" : "luau";
  try {
    const bytes = fromBase64Url(packed.slice(1));
    if (packed[0] === "z") return { code: new TextDecoder().decode(await pipe(bytes, new DecompressionStream("deflate-raw"))), env };
    if (packed[0] === "b") return { code: new TextDecoder().decode(bytes), env };
  } catch {
    return null;
  }
  return null;
}
