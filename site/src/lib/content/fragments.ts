import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseAsk } from "../ask";
import { analogySchema, citationSchema, glossarySchema, quizReviewSchema, toolSchema } from "../schema";
import { DATA_ROOT, REPO_ROOT } from "./paths";

/**
 * Shared data (glossary, analogies, citations, tools, review questions) is
 * the main file in content/data/ plus every lesson fragment in
 * content/data/fragments/<lesson-id>.json. Writers add to fragments only;
 * this module folds them in. A fragment that breaks its schema, or an id
 * defined twice with different content, is an error that fails the build and
 * `npm run check`. An id defined twice with identical content is harmless
 * (two lessons citing the same page): the first is kept and a warning asks the
 * writers to drop one.
 */
const COLLECTIONS = {
  glossary: { file: "glossary.json", schema: glossarySchema },
  analogies: { file: "analogies.json", schema: analogySchema },
  citations: { file: "citations.json", schema: citationSchema },
  tools: { file: "tools.json", schema: toolSchema },
  /** No main file yet; review questions come from fragments. */
  quizReview: { file: "quiz-review.json", schema: quizReviewSchema },
} as const;

export type CollectionKey = keyof typeof COLLECTIONS;
export type CollectionItem<K extends CollectionKey> = z.infer<(typeof COLLECTIONS)[K]["schema"]>[number];
export type SiteData = { [K in CollectionKey]: CollectionItem<K>[] };

export const FRAGMENT_ROOT = path.join(DATA_ROOT, "fragments");

const fragmentSchema = z
  .object({
    glossary: z.array(z.unknown()).optional(),
    analogies: z.array(z.unknown()).optional(),
    citations: z.array(z.unknown()).optional(),
    tools: z.array(z.unknown()).optional(),
    quizReview: z.array(z.unknown()).optional(),
  })
  .strict();

export interface MergeReport {
  data: SiteData;
  /** Items per collection and where they came from, for the build log. */
  counts: Record<CollectionKey, { main: number; fragments: number }>;
  fragmentFiles: string[];
  errors: string[];
  /** Identical re-definitions: they do not fail anything. */
  warnings: string[];
}

const rel = (file: string) => path.relative(REPO_ROOT, file).replace(/\\/g, "/");

function readJsonFile(file: string, errors: string[]): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
  } catch (error) {
    errors.push(`${rel(file)}: not valid JSON (${(error as Error).message})`);
    return undefined;
  }
}

/** JSON with sorted keys, so two entries compare equal whatever order their fields were written in. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function idOf(item: unknown): string {
  return String((item as { id?: unknown }).id);
}

/** Reads the main files and every fragment, validates them and merges by collection. */
export function mergeSiteData(): MergeReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const data = { glossary: [], analogies: [], citations: [], tools: [], quizReview: [] } as unknown as SiteData;
  const counts = {} as MergeReport["counts"];
  const origin = new Map<string, { file: string; item: string }>();

  const add = <K extends CollectionKey>(key: K, raw: unknown, file: string, from: "main" | "fragments") => {
    const parsed = COLLECTIONS[key].schema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`${rel(file)}${from === "fragments" ? ` (${key})` : ""}: ${z.prettifyError(parsed.error).replace(/\n/g, "\n  ")}`);
      return;
    }
    for (const item of parsed.data) {
      const id = idOf(item);
      const where = `${key}:${id}`;
      const first = origin.get(where);
      if (first) {
        if (first.item === stable(item)) {
          warnings.push(`${key} id "${id}" is defined identically in ${first.file} and ${rel(file)}; the first is used. Remove it from one of them.`);
        } else {
          errors.push(`Duplicate ${key} id "${id}" with different content: defined in ${first.file} and again in ${rel(file)}. Ids must be unique; reuse the existing entry or pick another id.`);
        }
        continue;
      }
      if (key === "quizReview") {
        const q = item as CollectionItem<"quizReview">;
        try {
          parseAsk(q.id, q.kind, q.data);
        } catch (error) {
          errors.push(`${rel(file)} (quizReview): ${(error as Error).message}`);
          continue;
        }
      }
      origin.set(where, { file: rel(file), item: stable(item) });
      (data[key] as unknown[]).push(item);
      counts[key][from]++;
    }
  };

  for (const key of Object.keys(COLLECTIONS) as CollectionKey[]) {
    counts[key] = { main: 0, fragments: 0 };
    const file = path.join(DATA_ROOT, COLLECTIONS[key].file);
    if (fs.existsSync(file)) {
      const raw = readJsonFile(file, errors);
      if (raw !== undefined) add(key, raw, file, "main");
    }
  }

  const fragmentFiles = fs.existsSync(FRAGMENT_ROOT)
    ? fs
        .readdirSync(FRAGMENT_ROOT)
        .filter((n) => n.endsWith(".json"))
        .sort()
        .map((n) => path.join(FRAGMENT_ROOT, n))
    : [];
  for (const file of fragmentFiles) {
    const raw = readJsonFile(file, errors);
    if (raw === undefined) continue;
    const shape = fragmentSchema.safeParse(raw);
    if (!shape.success) {
      errors.push(
        `${rel(file)}: a fragment is an object with optional keys glossary, analogies, citations, tools and quizReview, each an array.\n  ${z.prettifyError(shape.error).replace(/\n/g, "\n  ")}`,
      );
      continue;
    }
    for (const key of Object.keys(COLLECTIONS) as CollectionKey[]) {
      if (shape.data[key] !== undefined) add(key, shape.data[key], file, "fragments");
    }
  }

  return { data, counts, fragmentFiles: fragmentFiles.map(rel), errors, warnings };
}

let merged: SiteData | null = null;

/** The merged data; throws one error listing every problem. */
export function getSiteData(): SiteData {
  if (merged) return merged;
  const report = mergeSiteData();
  if (report.errors.length) {
    throw new Error(`content/data could not be merged (${report.errors.length} problem${report.errors.length === 1 ? "" : "s"}):\n- ${report.errors.join("\n- ")}`);
  }
  merged = report.data;
  return merged;
}
