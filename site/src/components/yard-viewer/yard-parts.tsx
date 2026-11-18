import { LAYERS, LAYER_ORDER, type Hotspot, type Layer, type LayerFilter } from "./yard-data";

/** Shared by the interactive viewer and the server-rendered list, so both say the same thing. */

export function Glyph({ layer }: { layer: Layer }) {
  return <span className="yard-glyph" data-shape={layer} aria-hidden="true" />;
}

export function FactRows({ hotspot, active }: { hotspot: Hotspot; active: LayerFilter }) {
  return (
    <dl className="yard-facts">
      {LAYER_ORDER.filter((l) => hotspot.facts[l]).map((l) => (
        <div key={l} className="yard-fact" data-layer={l} data-dim={active !== "all" && active !== l ? "1" : "0"}>
          <dt>
            <Glyph layer={l} />
            {LAYERS[l].label}
          </dt>
          <dd>{hotspot.facts[l]}</dd>
        </div>
      ))}
    </dl>
  );
}
