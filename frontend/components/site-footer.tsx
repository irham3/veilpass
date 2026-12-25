"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { peerNetworkLabel } from "@/components/network-switch";
import { Mark } from "@/components/ticket/paper";
import { demoGuideUrl, feedbackFormUrl, githubRepoUrl, peerNetworkLinks, publicAppLinks, type AppLinks } from "@/lib/public-app-links";

const external = { target: "_blank", rel: "noopener noreferrer" } as const;
const newTab = <span className="sr-only"> (opens in a new tab)</span>;

export function SiteFooter({ links = publicAppLinks }: { links?: AppLinks }) {
  const pathname = usePathname();
  // The login window and the two demo apps stand on their own.
  if (pathname === "/login" || pathname.startsWith("/host/")) return null;
  return (
    <footer className="site-footer">
      <p className="brand"><Mark />VeilPass</p>
      <nav aria-label="Product">
        <a href={demoGuideUrl}>Demo</a>
        <a href={`${links.login}/dashboard/enroll`}>Enroll</a>
        {peerNetworkLinks.login ? <a href={`${peerNetworkLinks.login}/dashboard/enroll`}>Enroll on {peerNetworkLabel}</a> : null}
        <a href={`${links.login}/dashboard`}>Gate registry</a>
      </nav>
      <nav aria-label="Demo sites">
        <a href={links.appA}>App A</a>
        <a href={links.appB}>App B</a>
      </nav>
      <nav aria-label="Reference">
        <Link href="/docs/threat-model">Security</Link>
        <Link href="/docs/privacy">Privacy model</Link>
        <Link href="/docs/identity">Identity limits</Link>
        <a href={githubRepoUrl} {...external}>GitHub{newTab}</a>
        <a href={feedbackFormUrl} {...external}>Developer feedback{newTab}</a>
      </nav>
    </footer>
  );
}
