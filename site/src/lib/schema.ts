import { z } from "zod";

/** Lesson archetypes from the creative direction, section 4. */
export const lessonKinds = ["concept", "tool", "lab", "project", "manual"] as const;
export type LessonKind = (typeof lessonKinds)[number];

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "use lowercase-kebab-case");
/** Game milestone tags: "m03-coins-count". */
export const milestoneTag = z.string().regex(/^m\d\d-[a-z0-9]+(?:-[a-z0-9]+)*$/, 'milestone tags look like "m03-coins-count"');

export const frontmatterSchema = z
  .object({
    title: z.string().min(3),
    module: slug,
    order: z.number().int().min(0),
    kind: z.enum(lessonKinds),
    /** Computed by scripts/estimate-minutes.ts from what the lesson contains; a lesson is as long as it needs to be. */
    minutes: z.number().int().min(1).max(600),
    /** Lesson refs as "module/lesson". */
    prereqs: z.array(z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/)),
    objectives: z.array(z.string().min(3)).min(1),
    summary: z.string().min(10).max(300),
    /** The game tag the lesson starts from, if any. */
    milestone: milestoneTag.optional(),
  })
  .strict();
export type Frontmatter = z.infer<typeof frontmatterSchema>;

export const lessonStatuses = ["new", "expand", "keep"] as const;

/** One lesson of the curriculum (docs/V2_TOC.json), written or not. */
export const tocLessonSchema = z
  .object({
    id: slug,
    title: z.string(),
    minutes: z.number().int().min(1),
    status: z.enum(lessonStatuses),
    /** The v1 chapter it migrates, or null for a new lesson. */
    from: z.string().nullable(),
    /** What the lesson will cover; shown while it is being written. */
    covers: z.string(),
  })
  .strict();
export type TocLesson = z.infer<typeof tocLessonSchema>;

export const moduleSchema = z
  .object({
    id: z.string().regex(/^m-?\d+-[a-z0-9]+(?:-[a-z0-9]+)*$/, 'module ids look like "m4-gameplay" or "m-1-before-you-start"'),
    title: z.string(),
    cover: z.string(),
    summary: z.string(),
    lessons: z.array(tocLessonSchema).min(1),
  })
  .strict();
export type CourseModule = z.infer<typeof moduleSchema>;

export const courseSchema = z.object({ modules: z.array(moduleSchema).min(1) }).strict();

export const milestoneSchema = z
  .object({
    tag: milestoneTag,
    title: z.string(),
    /** "tagged" exists in the game repo; "planned" is in the creative direction only. */
    status: z.enum(["tagged", "planned"]),
    summary: z.string(),
    files: z.number().int().min(0).optional(),
    added: z.number().int().min(0).optional(),
    removed: z.number().int().min(0).optional(),
    /** Curriculum lessons ("module/lesson") that build this milestone, in course order. */
    lessons: z.array(z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/)),
  })
  .strict();
export type Milestone = z.infer<typeof milestoneSchema>;

export const milestonesSchema = z.object({ milestones: z.array(milestoneSchema).min(1) }).strict();

export const glossarySchema = z.array(
  z
    .object({
      id: slug,
      term: z.string(),
      short: z.string(),
      thinkOfItAs: z.string(),
      body: z.string(),
      analogy: slug.optional(),
      related: z.array(slug).default([]),
      docs: z.url().optional(),
    })
    .strict(),
);
export type GlossaryTerm = z.infer<typeof glossarySchema>[number];

export const analogySchema = z.array(
  z
    .object({
      id: slug,
      concept: z.string(),
      says: z.string(),
      maps: z.array(z.object({ analogy: z.string(), real: z.string() }).strict()).min(1),
      breaksWhen: z.string(),
      trueModel: z.string(),
      /** Which side of the yard the concept belongs to; drives the colour role. */
      side: z.enum(["server", "client", "data", "shared"]),
    })
    .strict(),
);
export type AnalogyEntry = z.infer<typeof analogySchema>[number];

export const toolSchema = z.array(
  z
    .object({
      id: slug,
      name: z.string(),
      category: z.string(),
      what: z.string(),
      why: z.string(),
      cost: z.string(),
      licence: z.string(),
      platforms: z.array(z.string()).min(1),
      url: z.url(),
      verify: z.string().optional(),
      alternatives: z
        .array(
          z
            .object({
              name: z.string(),
              what: z.string(),
              when: z.string(),
              tradeoffs: z.string(),
              link: z.url().optional(),
            })
            .strict(),
        )
        .default([]),
    })
    .strict(),
);
export type Tool = z.infer<typeof toolSchema>[number];

export const citationSchema = z.array(
  z
    .object({
      id: slug,
      title: z.string(),
      publisher: z.string(),
      url: z.url(),
      accessed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .strict(),
);
export type Citation = z.infer<typeof citationSchema>[number];

/**
 * Normalised hotspot: x, y, w, h are fractions of the image (0 to 1).
 * `n` is accepted and dropped: the first edition's hotspot files carry it,
 * and the viewer numbers the pins by their order in the list.
 */
export const hotspotSchema = z
  .object({
    n: z.union([z.number(), z.string()]).optional(),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    w: z.number().min(0).max(1).default(0),
    h: z.number().min(0).max(1).default(0),
    label: z.string(),
    body: z.string().optional(),
  })
  .strict()
  .transform((spot) => {
    const { n, ...rest } = spot;
    void n;
    return rest;
  });
export type Hotspot = z.infer<typeof hotspotSchema>;
export const hotspotListSchema = z.array(hotspotSchema);

/**
 * A review question kept outside a lesson (fragments' quizReview key). Same
 * shape as an <Ask>: kind and data are checked with parseAsk.
 */
export const quizReviewSchema = z.array(
  z
    .object({
      id: slug,
      /** The lesson it reviews, "module/lesson". */
      lesson: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/).optional(),
      kind: z.string(),
      skills: z.array(z.string()).default([]),
      data: z.unknown(),
    })
    .strict(),
);
export type QuizReviewItem = z.infer<typeof quizReviewSchema>[number];
