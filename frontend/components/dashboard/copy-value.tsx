"use client";

import { CheckIcon } from "@phosphor-icons/react/Check";
import { CopyIcon } from "@phosphor-icons/react/Copy";
import { useState } from "react";

import { Button } from "@/components/ui/button";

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
    <Button type="button" variant="ghost" size="icon-sm" onClick={copy} onBlur={() => setCopied(null)} aria-label={`Copy ${label}`} className="shrink-0 text-paper-200">
      {copied ? <CheckIcon aria-hidden="true" className="text-signal-400" /> : <CopyIcon aria-hidden="true" />}
      <span role="status" className="sr-only">{copied === null ? "" : copied ? `${label} copied` : "Copy failed"}</span>
    </Button>
  );
}
