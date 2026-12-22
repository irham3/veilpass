"use client";

import { VoidTicket } from "@/components/ticket/void-ticket";
import { publicAppLinks } from "@/lib/public-app-links";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <VoidTicket word="Error" title="This page could not load" text="Your wallet and the credential in this browser are not affected. Try again, and wait a moment if it keeps failing.">
      <button type="button" className="btn" onClick={reset}>Try again</button>
      <a href={publicAppLinks.home} className="link">Go to the home page</a>
    </VoidTicket>
  );
}
