"use client";

import { useId, type ReactNode } from "react";
import { setOs, useOs } from "@/lib/os";
import { OS_LABEL, type Os } from "@/lib/os-names";

/**
 * The switch and wrapper of a Platforms block. Every pane is already in the
 * HTML (they arrive as children); this only marks which one is active, and
 * CSS hides the others. Until it hydrates, the pre-paint script's
 * <html data-os> picks the pane, and with no JavaScript every pane shows.
 */
export function PlatformsGroup({ panes, children }: { panes: Os[]; children: ReactNode }) {
  const os = useOs();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  // The saved OS when this block has a pane for it, else its first pane.
  const active = os && panes.includes(os) ? os : (panes[0] ?? undefined);
  return (
    <div className="block platforms" data-active={os ? active : undefined}>
      <div className="platform-switch" role="group" aria-labelledby={`${uid}-label`}>
        <span className="label" id={`${uid}-label`}>
          Your system
        </span>
        {panes.map((p) => (
          <button key={p} type="button" className="platform-button" aria-pressed={active === p} onClick={() => setOs(p)}>
            {OS_LABEL[p]}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
