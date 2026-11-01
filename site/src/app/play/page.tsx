import type { Metadata } from "next";
import { Playground } from "@/components/luau/playground";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Luau playground",
  description: "Write and run Luau, the language of Roblox, in your browser. Start from an example, then share your code as a link.",
  path: "/play/",
});

export default function PlayPage() {
  return <Playground />;
}
