import { isValidElement, type ReactNode } from "react";
import { highlightLines, normalizeLang } from "@/lib/highlight";
import { CopyButton } from "@/components/ui/copy-button";

interface CodeFrameProps {
  code: string;
  lang?: string;
  /** First line number to show; omit to hide numbers. */
  firstLine?: number;
  /** File path or title shown above the code. */
  caption?: ReactNode;
  variant?: "code" | "log";
  copy?: boolean;
}

/** Highlighted, line-numbered code at build time. */
export async function CodeFrame({ code, lang, firstLine, caption, variant = "code", copy = true }: CodeFrameProps) {
  const lines = await highlightLines(code, variant === "log" ? "text" : lang);
  const numbered = firstLine !== undefined;
  return (
    <div className={`code code-${variant}`} data-lang={normalizeLang(lang)}>
      {caption || copy ? (
        <div className="code-bar">
          <span className="code-caption label">{caption ?? normalizeLang(lang)}</span>
          {copy ? <CopyButton text={code} label="Copy" /> : null}
        </div>
      ) : null}
      <pre tabIndex={0}>
        <code>
          {lines.map((line, i) => (
            <span className="code-line" key={i}>
              {numbered ? (
                <span className="code-ln" aria-hidden="true">
                  {(firstLine ?? 1) + i}
                </span>
              ) : null}
              <span dangerouslySetInnerHTML={{ __html: line.html || " " }} />
              {"\n"}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}

/** MDX `pre` override for fenced code blocks. */
export async function Pre({ children }: { children?: ReactNode }) {
  let code = "";
  let lang: string | undefined;
  if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
    const props = children.props;
    lang = props.className?.replace(/^language-/, "");
    code = typeof props.children === "string" ? props.children : String(props.children ?? "");
  }
  return <CodeFrame code={code.replace(/\n$/, "")} lang={lang} />;
}
