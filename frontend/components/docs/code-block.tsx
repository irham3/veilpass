"use client";

import { useEffect, useRef, useState } from "react";

export function CodeBlock({ code, language = "ts" }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (resetTimer.current) clearTimeout(resetTimer.current); }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyError(false);
      setCopied(true);
      if (resetTimer.current) clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  }
  return (
    <div className="codeblock">
      <p><span>{language}</span><button type="button" className="mini" onClick={copy}>{copied ? "Copied" : copyError ? "Copy failed" : "Copy"}</button></p>
      <pre tabIndex={0}><code>{code}</code></pre>
    </div>
  );
}
