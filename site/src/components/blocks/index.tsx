import type { MDXComponents } from "mdx/types";
import type { ComponentProps, ReactNode } from "react";
import { Analogy, type AnalogyProps } from "./analogy";
import { Ask, type AskProps } from "./ask";
import { BuildAlong, Do, type BuildAlongProps, type DoProps } from "./build-along";
import { Challenge, type ChallengeProps } from "./challenge";
import { Checkpoint, type CheckpointProps } from "./checkpoint";
import { Clip, type ClipProps } from "./clip";
import { Pre } from "./code";
import { Concept } from "./concept";
import { Diagram, DiagramEdge, DiagramLabel, DiagramNode, type DiagramProps } from "./diagram";
import { Narration, type NarrationProps } from "./narration";
import type { BlockContext } from "./context";
import { Cite, Deeper, Pro, Term, XRef, type CiteProps, type XRefProps } from "./inline";
import { Platform, Platforms, type PlatformProps, type PlatformsProps } from "./platforms";
import { Recap, type RecapProps } from "./recap";
import { Alternatives, Reference, type ReferenceProps } from "./reference";
import { Run, type RunProps } from "./run";
import { Shot, type ShotProps } from "./shot";
import { Sim, type SimProps } from "./sim";
import { Evidence, Source, type SourceProps } from "./source";
import { Step, type StepProps } from "./step";

/**
 * The MDX component map for one lesson in one mode. Blocks that need the
 * lesson (numbering, media paths, progress keys) receive it through `ctx`.
 * Names and props follow docs/V2_CREATIVE_DIRECTION.md, section 4.
 */
export function lessonComponents(ctx: BlockContext): MDXComponents {
  return {
    pre: Pre,
    table: (props: ComponentProps<"table">) => (
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Table">
        <table {...props} />
      </div>
    ),
    Step: (p: StepProps) => <Step ctx={ctx} {...p} />,
    Concept,
    Analogy: (p: AnalogyProps) => <Analogy ctx={ctx} {...p} />,
    Shot: (p: ShotProps) => <Shot ctx={ctx} {...p} />,
    Clip: (p: ClipProps) => <Clip ctx={ctx} {...p} />,
    Ask: (p: AskProps) => <Ask ctx={ctx} {...p} />,
    Run: (p: RunProps) => <Run ctx={ctx} {...p} />,
    Sim: (p: SimProps) => <Sim ctx={ctx} {...p} />,
    BuildAlong: (p: BuildAlongProps) => <BuildAlong ctx={ctx} {...p} />,
    Do: (p: DoProps) => <Do ctx={ctx} {...p} />,
    Checkpoint: (p: CheckpointProps) => <Checkpoint ctx={ctx} {...p} />,
    Challenge: (p: ChallengeProps) => <Challenge ctx={ctx} {...p} />,
    Recap: (p: RecapProps) => <Recap ctx={ctx} {...p} />,
    Reference: (p: ReferenceProps) => <Reference ctx={ctx} {...p} />,
    Alternatives,
    Term,
    Cite: (p: CiteProps) => <Cite ctx={ctx} {...p} />,
    XRef: (p: XRefProps) => <XRef ctx={ctx} {...p} />,
    Source: (p: SourceProps) => <Source ctx={ctx} {...p} />,
    Evidence: (p: SourceProps) => <Evidence ctx={ctx} {...p} />,
    Diagram: (p: DiagramProps) => <Diagram ctx={ctx} {...p} />,
    Node: DiagramNode,
    Edge: DiagramEdge,
    Label: DiagramLabel,
    Platforms: (p: PlatformsProps) => <Platforms ctx={ctx} {...p} />,
    Platform: (p: PlatformProps) => <Platform {...p} />,
    Pro,
    Narration: (p: NarrationProps) => <Narration ctx={ctx} {...p} />,
    Deeper: (p: { title: string; children?: ReactNode }) => <Deeper ctx={ctx} {...p} />,
  };
}

/** Every block and inline name the linter accepts. */
export const BLOCK_NAMES = [
  "Step", "Concept", "Analogy", "Shot", "Clip", "Ask", "Run", "Sim", "BuildAlong", "Do",
  "Checkpoint", "Challenge", "Recap", "Reference", "Alternatives",
  "Term", "Cite", "XRef", "Source", "Evidence", "Pro", "Deeper", "Narration", "Platforms", "Platform", "Diagram", "Node", "Edge", "Label",
] as const;
