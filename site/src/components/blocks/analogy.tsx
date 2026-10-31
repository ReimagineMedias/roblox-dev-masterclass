import Link from "next/link";
import { getAnalogy } from "@/lib/content/data";
import type { BlockContext } from "./context";
import { Gap } from "./gap";

export interface AnalogyProps {
  id: string;
  stage: "introduce" | "use" | "break" | "retire";
}

const SIDE_NAME = { server: "Server side", client: "Client side", data: "Stored data", shared: "Both sides" } as const;

/**
 * The four stages of an analogy: introduce it with its mapping, use it as a
 * reminder, break it as a question, and retire it for the true model.
 */
export function Analogy({ ctx, id, stage }: AnalogyProps & { ctx: BlockContext }) {
  const a = getAnalogy(id);
  if (!a) return <Gap what={`The analogy "${id}" is not defined yet.`} />;
  const side = <span className={`side-chip side-${a.side}`}>{SIDE_NAME[a.side]}</span>;

  if (stage === "use") {
    return (
      <p className="block analogy analogy-use" data-side={a.side}>
        {side}
        <span>
          Remember: <strong>{a.concept}</strong> is {a.says.charAt(0).toLowerCase() + a.says.slice(1)}.
        </span>
      </p>
    );
  }

  if (stage === "break") {
    return (
      <details className="block analogy analogy-break" data-side={a.side} open={ctx.mode === "manual"}>
        <summary>
          <span className="analogy-kicker">Where does it break?</span>
          <span className="analogy-question">
            &ldquo;{a.says}&rdquo; is a good picture of {a.concept.toLowerCase()}. Where does it stop being true?
          </span>
          <span className="analogy-reveal" aria-hidden="true">Think, then reveal</span>
        </summary>
        <div className="analogy-answer">
          <p>
            <strong>It breaks here.</strong> {a.breaksWhen}.
          </p>
          <p>
            <strong>The true model.</strong> {a.trueModel}
          </p>
        </div>
      </details>
    );
  }

  if (stage === "retire") {
    return (
      <div className="block analogy analogy-retire" data-side={a.side}>
        <p className="analogy-kicker">Retiring the analogy</p>
        <p>
          You no longer need &ldquo;{a.says.toLowerCase()}&rdquo;. {a.trueModel}
        </p>
      </div>
    );
  }

  return (
    <figure className="block analogy analogy-introduce" data-side={a.side}>
      <figcaption>
        {side}
        <span className="analogy-says">
          {a.concept} is <em>{a.says.charAt(0).toLowerCase() + a.says.slice(1)}</em>.
        </span>
      </figcaption>
      <table className="analogy-map">
        <thead>
          <tr>
            <th scope="col">In the picture</th>
            <th scope="col">In Roblox</th>
          </tr>
        </thead>
        <tbody>
          {a.maps.map((m) => (
            <tr key={m.analogy}>
              <td>{m.analogy}</td>
              <td>{m.real}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">
        <Link href={`/analogies/#${a.id}`}>See the whole analogy cast</Link>
      </p>
    </figure>
  );
}
