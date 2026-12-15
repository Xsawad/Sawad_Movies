import { CopyButton } from "./CopyButton";

type Language = "json" | "bash" | "ts" | "text";

function highlightJson(code: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const regex = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let i = 0;

  while ((match = regex.exec(code)) !== null) {
    if (match.index > lastIndex) nodes.push(code.slice(lastIndex, match.index));
    const [full, str, keySuffix] = match;
    if (str) {
      const cls = keySuffix ? "code-token-key" : "code-token-string";
      nodes.push(<span key={i++} className={cls}>{str}</span>);
      if (keySuffix) nodes.push(<span key={i++}>{keySuffix}</span>);
    } else if (full === "true" || full === "false" || full === "null") {
      nodes.push(<span key={i++} className="code-token-kw">{full}</span>);
    } else {
      nodes.push(<span key={i++} className="code-token-num">{full}</span>);
    }
    lastIndex = match.index + full.length;
  }
  if (lastIndex < code.length) nodes.push(code.slice(lastIndex));
  return nodes;
}

export function CodeBlock({ code, language = "json", title }: { code: string; language?: Language; title?: string }) {
  return (
    <div className="code-block">
      <div className="flex items-center justify-between gap-3 border-b border-cinema-border px-3 py-2">
        <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-cinema-secondary">{title ?? language}</span>
        <CopyButton value={code} label="Copy" className="!min-h-[2rem] !px-2.5 !text-xs" />
      </div>
      <pre><code className={`language-${language}`}>{language === "json" ? highlightJson(code) : code}</code></pre>
    </div>
  );
}
