import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { HostDemo, type DemoAppId } from "@/components/demo/host-demo";
import { appLinksFor } from "@/lib/public-app-links";
import { stellarNetwork } from "@/lib/stellar/network";

function isDemoApp(host: string): host is DemoAppId {
  return host === "app-a" || host === "app-b";
}

// These controlled, origin-specific fixtures are part of the interactive
// product flow, not standalone search landing pages. Keeping them out of the
// index avoids duplicate content across the app-a and app-b subdomains.
export async function generateMetadata({ params }: { params: Promise<{ host: string }> }): Promise<Metadata> {
  const { host } = await params;
  return {
    title: { absolute: `${host === "app-a" ? "App A" : "App B"} (${stellarNetwork.label}), VeilPass demo site` },
    robots: { index: false, follow: false },
  };
}

export default async function HostPage({ params }: { params: Promise<{ host: string }> }) {
  const { host } = await params;
  if (!isDemoApp(host)) notFound();
  return <HostDemo app={host} links={appLinksFor((await headers()).get("host"))} />;
}
