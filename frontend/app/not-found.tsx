import type { Metadata } from "next";

import { VoidTicket } from "@/components/ticket/void-ticket";
import { publicAppLinks } from "@/lib/public-app-links";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

export default function NotFound() {
  return (
    <VoidTicket word="404" title="This page does not exist" text="The link may be old or mistyped. If an app sent you here to log in, go back to that app and start again.">
      <a href={publicAppLinks.home} className="btn">Go to the home page</a>
      <a href={`${publicAppLinks.home}/docs`} className="link">Read the docs</a>
    </VoidTicket>
  );
}
