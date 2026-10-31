import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { isOs, OS_LABEL, type Os } from "@/lib/os-names";
import type { BlockContext } from "./context";
import { PlatformsGroup } from "./platforms-group";

export interface PlatformProps {
  /** windows, macos or linux. */
  os: Os;
  children?: ReactNode;
}

export interface PlatformsProps {
  /** Two or three <Platform os="..."> panes. */
  children?: ReactNode;
}

/** One operating system's version of the steps. Always rendered; Platforms decides which one shows. */
export function Platform({ os, children }: PlatformProps) {
  return (
    <section className="platform-pane" data-os={os} aria-label={OS_LABEL[os]}>
      <h4 className="platform-name">{OS_LABEL[os]}</h4>
      <div className="platform-body">{children}</div>
    </section>
  );
}

/**
 * Tabs for steps that differ by operating system. All panes are in the HTML
 * (crawlers, print and no-JS readers see every one, each under its own
 * heading); with JavaScript the reader's saved or detected system shows and
 * a switch changes it for every Platforms block. The manual shows them all.
 */
export function Platforms({ ctx, children }: PlatformsProps & { ctx: BlockContext }) {
  const panes = Children.toArray(children).filter((c): c is ReactElement<PlatformProps> => isValidElement(c) && isOs((c.props as { os?: unknown }).os));
  const names = panes.map((p) => p.props.os);
  if (ctx.mode === "manual") {
    return <div className="block platforms platforms-static">{panes}</div>;
  }
  return <PlatformsGroup panes={names}>{panes}</PlatformsGroup>;
}
