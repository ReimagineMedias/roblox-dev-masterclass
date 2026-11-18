import { compileMDX } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import { lessonComponents } from "@/components/blocks";
import type { ReadingMode } from "@/components/blocks/context";
import { preserveTemplateIndentation } from "./content/analyze";
import type { Lesson } from "./content/lessons";

/**
 * Compiles a lesson's MDX at build time. The content is ours (reviewed in
 * the repo), so JavaScript expressions are allowed for block props such as
 * `data={{ ... }}`; dangerous globals stay blocked.
 */
export async function renderLesson(lesson: Lesson, mode: ReadingMode) {
  try {
    const { content } = await compileMDX({
      source: preserveTemplateIndentation(lesson.body),
      components: lessonComponents({ lesson, mode }),
      options: {
        blockJS: false,
        blockDangerousJS: true,
        mdxOptions: { remarkPlugins: [remarkGfm] },
      },
    });
    return content;
  } catch (error) {
    // Name the lesson: MDX errors carry only a line and column of the body.
    throw new Error(`content/en/${lesson.ref}.mdx (${mode} mode): ${(error as Error).message}`);
  }
}
