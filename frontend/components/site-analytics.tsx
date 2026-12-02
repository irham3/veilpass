"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

// The hosted login popup handles challenges and proofs, so it is never counted.
const EXCLUDED_PATHS = ["/login"];

// Send only origin + path: query strings and fragments can carry challenges, origins or other login state.
export function minimizeAnalyticsEvent(event: BeforeSendEvent): BeforeSendEvent | null {
  if (!URL.canParse(event.url)) return null; // fail closed rather than risk sending an unparsed URL
  const url = new URL(event.url);
  if (EXCLUDED_PATHS.some((path) => url.pathname === path || url.pathname.startsWith(`${path}/`))) {
    return null;
  }
  return { ...event, url: `${url.origin}${url.pathname}` };
}

export function SiteAnalytics() {
  return <Analytics beforeSend={minimizeAnalyticsEvent} />;
}
