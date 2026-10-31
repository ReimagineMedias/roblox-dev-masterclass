import type { Expression, Node as EsNode, Program } from "estree";
import type { Root, RootContent } from "mdast";
import type { MdxJsxAttribute, MdxJsxFlowElement, MdxJsxTextElement } from "mdast-util-mdx-jsx";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import { unified } from "unified";

/**
 * A structural read of one lesson's MDX, shared by the renderer (numbering,
 * outline, citations) and scripts/lint-content.ts (rhythm rules, ids). It
 * never executes the MDX; attribute expressions are read as literals.
 */

export type PropValue = string | number | boolean | null | PropValue[] | { [key: string]: PropValue };
export type Props = Record<string, PropValue | undefined>;

export interface BlockRef {
  name: string;
  props: Props;
  line: number;
  stepId: string | null;
  /** Nested inside another block (for example Do inside BuildAlong). */
  nested: boolean;
  /**
   * Fenced code blocks that are direct children of the block, in order. Run
   * takes its code and tests from these, because MDX strips the indentation
   * of multi-line attribute values such as code={`...`}.
   */
  fences: { lang: string | null; meta: string | null; value: string }[];
  /** The block this one is written inside (Platform inside Platforms, Do inside BuildAlong). */
  parent?: { name: string; line: number };
}

export interface StepInfo {
  id: string;
  title: string;
  number: number;
  line: number;
  /** Top-level children of the step, in order: a block name or "prose". */
  sequence: { kind: "block" | "prose" | "code"; name: string; words: number; line: number }[];
}

export interface FigureInfo {
  key: string;
  label: string;
  stepId: string | null;
  name: string;
  id?: string;
}

export interface LessonAnalysis {
  steps: StepInfo[];
  blocks: BlockRef[];
  inline: BlockRef[];
  figures: FigureInfo[];
  /** Citation ids in first-use order. */
  cites: string[];
  /** Top-level nodes outside any Step (should be none). */
  stray: { kind: string; line: number }[];
}

/**
 * Blocks that sit outside the lesson's rhythm: they may stand before the first
 * step and are skipped by the step sequence (rhythm rules 1 to 3).
 */
export const OUT_OF_RHYTHM = new Set(["Narration"]);

/** Components that are figures in manual mode; each gets a "Figure s.n" number. */
export const FIGURE_BLOCKS = new Set(["Shot", "Clip", "Sim", "Source", "Evidence", "Run", "Diagram"]);

export function figureKey(name: string, props: Props): string {
  const id = typeof props.id === "string" ? props.id : undefined;
  if (id) return `${name}:${id}`;
  switch (name) {
    case "Shot":
      return `Shot:${String(props.src ?? "")}`;
    case "Clip":
      return `Clip:${String(props.youtube ?? props.src ?? "")}`;
    case "Sim":
      return `Sim:${String(props.name ?? "")}:${String(props.preset ?? "")}`;
    default:
      return `${name}:${String(props.file ?? "")}:${String(props.start ?? "")}${typeof props.at === "string" ? `@${props.at}` : ""}`;
  }
}

export function parseMdx(source: string): Root {
  return unified().use(remarkParse).use(remarkMdx).use(remarkFrontmatter, ["yaml"]).use(remarkGfm).parse(source);
}

function isJsx(node: { type: string }): node is MdxJsxFlowElement | MdxJsxTextElement {
  return node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement";
}

/** Evaluates a literal expression (objects, arrays, strings, numbers, booleans). */
function literal(node: EsNode): PropValue {
  switch (node.type) {
    case "Literal":
      if (node.value === null || typeof node.value === "string" || typeof node.value === "number" || typeof node.value === "boolean") {
        return node.value;
      }
      throw new Error("Only plain literals are allowed in block props.");
    case "TemplateLiteral":
      if (node.expressions.length) throw new Error("Template literals in block props cannot contain ${}.");
      return node.quasis.map((q) => q.value.cooked ?? q.value.raw).join("");
    case "UnaryExpression":
      if (node.operator === "-" && node.argument.type === "Literal" && typeof node.argument.value === "number") {
        return -node.argument.value;
      }
      throw new Error("Unsupported unary expression in block props.");
    case "ArrayExpression":
      return node.elements.map((el) => {
        if (!el || el.type === "SpreadElement") throw new Error("Spread and holes are not allowed in block props.");
        return literal(el);
      });
    case "ObjectExpression": {
      const out: { [key: string]: PropValue } = {};
      for (const prop of node.properties) {
        if (prop.type !== "Property" || prop.computed) throw new Error("Only plain object properties are allowed in block props.");
        const key =
          prop.key.type === "Identifier"
            ? prop.key.name
            : prop.key.type === "Literal"
              ? String(prop.key.value)
              : null;
        if (key === null) throw new Error("Unsupported object key in block props.");
        out[key] = literal(prop.value);
      }
      return out;
    }
    default:
      throw new Error(`Block props must be literals; found ${node.type}.`);
  }
}

export function readProps(node: MdxJsxFlowElement | MdxJsxTextElement): Props {
  const props: Props = {};
  for (const attr of node.attributes) {
    if (attr.type !== "mdxJsxAttribute") continue;
    const a: MdxJsxAttribute = attr;
    if (a.value === null || a.value === undefined) {
      props[a.name] = true;
    } else if (typeof a.value === "string") {
      props[a.name] = a.value;
    } else {
      const program = a.value.data?.estree as Program | undefined;
      const statement = program?.body[0];
      if (!statement || statement.type !== "ExpressionStatement") {
        throw new Error(`Line ${node.position?.start.line ?? "?"}: prop "${a.name}" is not an expression.`);
      }
      try {
        props[a.name] = literal(statement.expression as Expression);
      } catch (error) {
        throw new Error(
          `Line ${node.position?.start.line ?? "?"}: prop "${a.name}" on <${node.name}>: ${(error as Error).message}`,
        );
      }
    }
  }
  return props;
}

function countWords(node: RootContent): number {
  let words = 0;
  const visit = (n: { type: string; value?: unknown; children?: unknown }) => {
    if ((n.type === "text" || n.type === "inlineCode") && typeof n.value === "string") {
      words += n.value.split(/\s+/).filter(Boolean).length;
    }
    if (Array.isArray(n.children)) for (const c of n.children) visit(c as { type: string });
  };
  visit(node);
  return words;
}

function fencesOf(node: MdxJsxFlowElement | MdxJsxTextElement): BlockRef["fences"] {
  const out: BlockRef["fences"] = [];
  for (const c of node.children as RootContent[]) {
    if (c.type === "code") out.push({ lang: c.lang ?? null, meta: c.meta ?? null, value: c.value });
  }
  return out;
}

/**
 * MDX removes the leading tabs and spaces of every continuation line inside a
 * multi-line attribute expression, so `code={`...`}` and `solution={`...`}`
 * arrive without their indentation. Before compiling, each such template
 * literal is rewritten to one line with \n and \t escapes, which JavaScript
 * turns back into the exact text the author wrote. Lesson files stay as they
 * are; only the source handed to the compiler changes (line numbers shift, so
 * the analysis and the linter keep reading the original).
 */
export function preserveTemplateIndentation(source: string): string {
  const tree = parseMdx(source);
  const edits: { start: number; end: number; text: string }[] = [];
  const visit = (node: { type: string; children?: unknown }) => {
    if (isJsx(node as { type: string })) {
      for (const attr of (node as MdxJsxFlowElement).attributes) {
        if (attr.type !== "mdxJsxAttribute" || !attr.value || typeof attr.value === "string") continue;
        const statement = (attr.value.data?.estree as Program | undefined)?.body[0];
        if (statement?.type !== "ExpressionStatement" || statement.expression.type !== "TemplateLiteral") continue;
        const from = attr.position?.start.offset;
        const to = attr.position?.end.offset;
        if (from === undefined || to === undefined) continue;
        const raw = source.slice(from, to);
        const open = raw.indexOf("`");
        const close = raw.lastIndexOf("`");
        if (open < 0 || close <= open || !/[\n\t]/.test(raw.slice(open, close))) continue;
        const inner = raw.slice(open + 1, close).replace(/\r/g, "").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
        edits.push({ start: from + open + 1, end: from + close, text: inner });
      }
    }
    if (Array.isArray(node.children)) for (const c of node.children as { type: string; children?: unknown }[]) visit(c);
  };
  visit(tree);
  let out = source;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

const PROSE = new Set(["paragraph", "heading", "list", "blockquote", "thematicBreak", "html"]);

export function analyzeLesson(source: string): LessonAnalysis {
  const tree = parseMdx(source);
  const steps: StepInfo[] = [];
  const blocks: BlockRef[] = [];
  const inline: BlockRef[] = [];
  const figures: FigureInfo[] = [];
  const cites: string[] = [];
  const stray: { kind: string; line: number }[] = [];
  const figureCount = new Map<string | null, number>();

  const walk = (node: { type: string; children?: unknown }, stepId: string | null, depth: number, parent?: { name: string; line: number }) => {
    if (!Array.isArray(node.children)) return;
    for (const child of node.children as RootContent[]) {
      if (isJsx(child) && child.name) {
        const ref: BlockRef = {
          name: child.name,
          props: readProps(child),
          line: child.position?.start.line ?? 0,
          stepId,
          nested: depth > 0,
          fences: fencesOf(child),
          parent,
        };
        if (child.type === "mdxJsxTextElement") {
          inline.push(ref);
          if (child.name === "Cite" && typeof ref.props.id === "string" && !cites.includes(ref.props.id)) {
            cites.push(ref.props.id);
          }
        } else {
          blocks.push(ref);
          if (FIGURE_BLOCKS.has(child.name)) {
            const n = (figureCount.get(stepId) ?? 0) + 1;
            figureCount.set(stepId, n);
            const step = steps.find((s) => s.id === stepId);
            figures.push({
              key: figureKey(child.name, ref.props),
              label: step ? `${step.number}.${n}` : String(n),
              stepId,
              name: child.name,
              id: typeof ref.props.id === "string" ? ref.props.id : undefined,
            });
          }
          if (child.name === "Cite" && typeof ref.props.id === "string" && !cites.includes(ref.props.id)) {
            cites.push(ref.props.id);
          }
        }
        walk(child, stepId, depth + 1, { name: child.name, line: ref.line });
      } else {
        walk(child as { type: string; children?: unknown }, stepId, depth, parent);
      }
    }
  };

  for (const node of tree.children) {
    if (node.type === "yaml") continue;
    if (node.type === "mdxjsEsm") {
      stray.push({ kind: "import/export", line: node.position?.start.line ?? 0 });
      continue;
    }
    if (node.type === "mdxJsxFlowElement" && node.name === "Step") {
      const props = readProps(node);
      const step: StepInfo = {
        id: String(props.id ?? ""),
        title: String(props.title ?? ""),
        number: steps.length + 1,
        line: node.position?.start.line ?? 0,
        sequence: [],
      };
      steps.push(step);
      for (const child of node.children) {
        const line = child.position?.start.line ?? 0;
        if (child.type === "mdxJsxFlowElement" && child.name && OUT_OF_RHYTHM.has(child.name)) {
          continue;
        } else if (child.type === "mdxJsxFlowElement" && child.name) {
          step.sequence.push({ kind: "block", name: child.name, words: 0, line });
        } else if (child.type === "code") {
          step.sequence.push({ kind: "code", name: "code", words: 0, line });
        } else if (child.type === "table") {
          step.sequence.push({ kind: "block", name: "table", words: 0, line });
        } else if (PROSE.has(child.type)) {
          step.sequence.push({ kind: "prose", name: child.type, words: countWords(child), line });
        }
      }
      walk(node, step.id, 0);
      continue;
    }
    if (node.type === "mdxJsxFlowElement" && node.name && OUT_OF_RHYTHM.has(node.name)) {
      blocks.push({ name: node.name, props: readProps(node), line: node.position?.start.line ?? 0, stepId: null, nested: false, fences: [] });
      continue;
    }
    stray.push({ kind: node.type, line: node.position?.start.line ?? 0 });
    walk(node as { type: string; children?: unknown }, null, 0);
  }

  return { steps, blocks, inline, figures, cites, stray };
}
