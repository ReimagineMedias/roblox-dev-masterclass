import type { BlockContext } from "./context";
import { CheckpointList } from "./progress-checks";

export interface CheckpointProps {
  id: string;
  /** Statements the learner can honestly tick. */
  items: string[];
}

/** A self-check before moving on. */
export function Checkpoint({ ctx, id, items }: CheckpointProps & { ctx: BlockContext }) {
  return (
    <div className="block checkpoint" id={`checkpoint-${id}`}>
      <p className="block-title">Checkpoint</p>
      {ctx.mode === "manual" ? (
        <ul className="checkpoint-items is-static">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        <CheckpointList storeKey={`${ctx.lesson.ref}#${id}`} items={items} />
      )}
    </div>
  );
}
