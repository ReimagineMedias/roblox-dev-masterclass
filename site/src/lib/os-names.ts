/** Operating systems a Platforms block can offer. Plain module: shared by server and client code. */
export const OS_LIST = ["windows", "macos", "linux"] as const;
export type Os = (typeof OS_LIST)[number];

export const OS_LABEL: Record<Os, string> = { windows: "Windows", macos: "macOS", linux: "Linux" };

export function isOs(value: unknown): value is Os {
  return typeof value === "string" && (OS_LIST as readonly string[]).includes(value);
}
