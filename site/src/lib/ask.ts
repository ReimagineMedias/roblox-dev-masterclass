import { z } from "zod";

/**
 * Ask data, one shape per kind. Every kind carries a hint (shown after the
 * first miss) and an explanation (shown after the second miss or a pass).
 * Answers are zero-based indexes into the authored order; the renderer
 * shuffles the display order deterministically from the ask id.
 */
const base = {
  prompt: z.string().min(3),
  hint: z.string().min(3),
  explain: z.string().min(3),
};

export const askKinds = ["mcq", "multi", "order", "predict", "number", "match", "fix"] as const;
export type AskKind = (typeof askKinds)[number];

export const askDataSchemas = {
  mcq: z
    .object({
      ...base,
      options: z.array(z.string()).min(2),
      answer: z.number().int().min(0),
      why: z.array(z.string().trim().min(1)).optional(),
    })
    .strict()
    .refine(({ options, why }) => !why || why.length === options.length, {
      path: ["why"],
      message: "Give one reason per option, in the authored option order.",
    }),
  multi: z
    .object({ ...base, options: z.array(z.string()).min(2), answer: z.array(z.number().int().min(0)).min(1) })
    .strict(),
  /** items are authored in the correct order. */
  order: z.object({ ...base, items: z.array(z.string()).min(2) }).strict(),
  predict: z
    .object({
      ...base,
      code: z.string().optional(),
      lang: z.string().default("luau"),
      options: z.array(z.string()).min(2),
      answer: z.number().int().min(0),
      why: z.array(z.string().trim().min(1)).optional(),
    })
    .strict()
    .refine(({ options, why }) => !why || why.length === options.length, {
      path: ["why"],
      message: "Give one reason per option, in the authored option order.",
    }),
  number: z
    .object({
      ...base,
      answer: z.number(),
      tolerance: z.number().min(0).default(0),
      unit: z.string().optional(),
    })
    .strict(),
  /** pairs are authored as [left, right]; the right column is shuffled. */
  match: z
    .object({ ...base, pairs: z.array(z.tuple([z.string(), z.string()])).min(2) })
    .strict(),
  /** lines of code; answer is the index of the broken line. */
  fix: z
    .object({
      ...base,
      lines: z.array(z.string()).min(2),
      lang: z.string().default("luau"),
      answer: z.number().int().min(0),
      fixed: z.string().optional(),
    })
    .strict(),
} as const;

export type AskData<K extends AskKind = AskKind> = z.infer<(typeof askDataSchemas)[K]>;
export type AnyAsk = { [K in AskKind]: { kind: K; data: AskData<K> } }[AskKind];

export function parseAsk(id: string, kind: string, data: unknown): AnyAsk {
  if (!(askKinds as readonly string[]).includes(kind)) {
    throw new Error(`Ask "${id}": unknown kind "${kind}". Use one of ${askKinds.join(", ")}.`);
  }
  const k = kind as AskKind;
  const result = askDataSchemas[k].safeParse(data);
  if (!result.success) {
    throw new Error(`Ask "${id}" (${k}): ${z.prettifyError(result.error)}`);
  }
  const parsed = { kind: k, data: result.data } as AnyAsk;
  const count =
    parsed.kind === "mcq" || parsed.kind === "predict"
      ? parsed.data.options.length
      : parsed.kind === "fix"
        ? parsed.data.lines.length
        : parsed.kind === "multi"
          ? parsed.data.options.length
          : Infinity;
  const answers =
    parsed.kind === "multi"
      ? parsed.data.answer
      : parsed.kind === "mcq" || parsed.kind === "predict" || parsed.kind === "fix"
        ? [parsed.data.answer]
        : [];
  for (const a of answers) {
    if (a >= count) throw new Error(`Ask "${id}": answer index ${a} is out of range.`);
  }
  return parsed;
}

/** FNV-1a, so the same id always gives the same seed on server and client. */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Returns a permutation of 0..n-1 seeded by `seed`. When `avoidIdentity` is
 * set and n > 1, the result is never the authored order, so an order or match
 * ask never starts solved.
 */
export function seededOrder(n: number, seed: string, avoidIdentity = false): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  const rand = mulberry32(hashSeed(seed));
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = order[i]!;
    order[i] = order[j]!;
    order[j] = tmp;
  }
  if (avoidIdentity && n > 1 && order.every((v, i) => v === i)) {
    order.push(order.shift()!);
  }
  return order;
}

/** XP per ask, as in v1: 10 on the first try, 5 after a miss. */
export const XP_FIRST_TRY = 10;
export const XP_LATER = 5;

/** A plain-text answer for manual mode and for the reveal after two misses. */
export function answerText(ask: AnyAsk): string {
  switch (ask.kind) {
    case "mcq":
    case "predict":
      return ask.data.options[ask.data.answer] ?? "";
    case "multi":
      return ask.data.answer.map((i) => ask.data.options[i]).join("; ");
    case "order":
      return ask.data.items.map((item, i) => `${i + 1}. ${item}`).join("  ");
    case "number":
      return `${ask.data.answer}${ask.data.unit ? ` ${ask.data.unit}` : ""}${
        ask.data.tolerance ? ` (within ${ask.data.tolerance})` : ""
      }`;
    case "match":
      return ask.data.pairs.map(([l, r]) => `${l}: ${r}`).join("; ");
    case "fix":
      return `Line ${ask.data.answer + 1}: ${ask.data.lines[ask.data.answer]?.trim() ?? ""}${
        ask.data.fixed ? `. Fixed: ${ask.data.fixed}` : ""
      }`;
  }
}
