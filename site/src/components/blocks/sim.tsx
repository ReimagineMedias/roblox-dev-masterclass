import fs from "node:fs";
import type { ReactNode } from "react";
import { mediaPath, mediaUrl } from "@/lib/content/paths";
import { isSimName, SIMS } from "@/sims/names";
import { SimHost } from "@/sims/sim-host";
import { figureAnchor, figureLabel, type BlockContext } from "./context";
import { Gap } from "./gap";

export interface SimProps {
  /** A key of src/sims/names.ts. */
  name: string;
  preset?: string;
  goal?: string;
  share?: boolean;
  /** Static fallback image in content/media/<module>/. */
  poster: string;
  id?: string;
  children?: ReactNode;
}

/** An interactive model of behaviour you cannot see in Studio. */
export function Sim({ ctx, children, ...props }: SimProps & { ctx: BlockContext }) {
  if (!isSimName(props.name)) return <Gap what={`The simulation "${props.name}" is not built yet.`}>{children}</Gap>;
  if (!fs.existsSync(mediaPath(ctx.lesson.moduleId, props.poster))) {
    return <Gap what={`Simulation poster not captured yet: ${props.poster}`} fallback={SIMS[props.name].title}>{children}</Gap>;
  }
  const keyProps = { name: props.name, preset: props.preset, id: props.id };
  const label = figureLabel(ctx, "Sim", keyProps);
  const anchor = figureAnchor(ctx, "Sim", keyProps) ?? `sim-${props.name}`;
  const poster = mediaUrl(ctx.lesson.moduleId, props.poster);
  return (
    <figure className="block sim" id={anchor}>
      <p className="sim-title">{SIMS[props.name].title}</p>
      {ctx.mode === "manual" ? (
        // eslint-disable-next-line @next/next/no-img-element -- manual mode shows the static poster
        <img className="sim-poster" src={poster} alt={`${SIMS[props.name].title}: a still of the simulation`} loading="lazy" />
      ) : (
        <SimHost name={props.name} preset={props.preset} goal={props.goal} share={props.share} poster={poster} anchor={anchor} />
      )}
      {children || label ? (
        <figcaption>
          {ctx.mode === "manual" && label ? <span className="figure-label label">Figure {label}. </span> : null}
          {children}
        </figcaption>
      ) : null}
    </figure>
  );
}
