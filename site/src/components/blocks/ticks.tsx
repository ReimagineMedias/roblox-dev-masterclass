import { Fragment } from "react";

/** Quiz strings come from frontmatter, not MDX, so `code` spans are turned into <code> here. */
export function Ticks({ text }: { text: string | undefined }) {
  if (!text) return null;
  return (
    <>
      {text.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : <Fragment key={i}>{part}</Fragment>))}
    </>
  );
}

/** The same string without backticks, for labels a screen reader announces. */
export const plainTicks = (text: string) => text.replaceAll("`", "");
