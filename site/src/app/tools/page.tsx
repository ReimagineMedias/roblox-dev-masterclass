import type { Metadata } from "next";
import Link from "next/link";
import { getTools } from "@/lib/content/data";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Tools atlas",
  description: "The tools a Roblox studio uses: what each one does, why teams use it, what it costs, its licence and the alternatives.",
  path: "/tools/",
});

export default function ToolsPage() {
  const tools = getTools();
  return (
    <div className="page tools-page">
      <header className="page-head">
        <h1>Tools atlas</h1>
        <p className="intro">What each tool in the course does, why studios use it, and what else they pick instead.</p>
      </header>
      <ul className="tool-grid">
        {tools.map((t) => (
          <li key={t.id}>
            <Link href={`/tools/${t.id}/`} className="tool-card">
              <span className="label">{t.category}</span>
              <span className="tool-name">{t.name}</span>
              <span className="note">{t.what}</span>
              <span className="tool-facts label">
                {t.cost}, {t.platforms.join(", ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
