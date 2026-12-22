"use client";

import { useState } from "react";

export function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <button type="button" className="mini" onClick={copy} onBlur={() => setCopied(null)} aria-label={`Copy ${label}`}>
      {copied ? "Copied" : "Copy"}
      <span role="status" className="sr-only">{copied === null ? "" : copied ? `${label} copied` : "Copy failed"}</span>
    </button>
  );
}
