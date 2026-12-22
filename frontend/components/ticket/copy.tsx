"use client";

import { useState } from "react";

/** A command on an ink strip with its copy button. */
export function CopyCommand({ text }: { text: string }) {
  const [result, setResult] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("Copied");
    } catch {
      setResult("Not copied");
    }
    window.setTimeout(() => setResult(""), 1600);
  }
  return (
    <button type="button" className="copy" onClick={copy}>
      <code>{text}</code>
      <span aria-live="polite">{result || "Copy"}</span>
    </button>
  );
}
