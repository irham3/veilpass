"use client";

import { ListIcon } from "@phosphor-icons/react/List";
import { XIcon } from "@phosphor-icons/react/X";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog } from "radix-ui";
import { useState, type MouseEvent } from "react";

import { NetworkSwitch } from "@/components/network-switch";
import { Mark } from "@/components/ticket/paper";
import { useMedia } from "@/components/ticket/use-media";
import { demoGuideUrl, githubRepoUrl, peerNetworkLinks, publicAppLinks } from "@/lib/public-app-links";

/** Each page's colour, so the header reads as the top of the page. */
function toneFor(pathname: string) {
  if (pathname === "/" || pathname === "/demo") return "on-green";
  if (pathname.startsWith("/docs") || pathname === "/dashboard") return "on-light";
  return "on-dark";
}

/** `serviceHost` is true on a network-bound origin (login, enrollment, dashboard), where the header names the network. */
export function SiteHeader({ serviceHost = false }: { serviceHost?: boolean }) {
  const pathname = usePathname();
  // The network picker leaves less room, so service hosts fold the links into the menu sooner.
  const small = useMedia(serviceHost ? "(max-width: 1080px)" : "(max-width: 760px)");
  const [open, setOpen] = useState(false);
  // The login page opens in a small window; a link out of it would abandon the login.
  if (pathname === "/login") return null;

  const links = [
    { href: `${publicAppLinks.home}/#apps`, label: "How it works" },
    { href: `${publicAppLinks.home}/docs`, label: "Docs" },
    ...(serviceHost ? [{ href: "/dashboard", label: "Gate dashboard" }] : []),
    { href: githubRepoUrl, label: "GitHub" },
  ];
  const tone = toneFor(pathname);
  const list = (
    <ul>
      {links.map((link) => <li key={link.href}><Link href={link.href} aria-current={link.label === "Docs" && pathname.startsWith("/docs") ? "page" : undefined}>{link.label}</Link></li>)}
      <li className="go"><Link href={demoGuideUrl} aria-current={pathname === "/demo" ? "page" : undefined}>Try the demo</Link></li>
    </ul>
  );
  const closeOnLink = (event: MouseEvent) => {
    if ((event.target as Element).closest("a")) setOpen(false);
  };

  return (
    <header className={`site-header ${tone}${serviceHost ? " service" : ""}`}>
      <a href={publicAppLinks.home} aria-label="VeilPass home" className="brand"><Mark />VeilPass</a>
      {/* The demo guide has its own picker, which can point at the other network. */}
      {serviceHost && pathname !== "/demo" ? <NetworkSwitch peerHref={peerNetworkLinks.login && `${peerNetworkLinks.login}${pathname}`} /> : null}
      {small ? (
        <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
          <Dialog.Trigger className="menu-button"><span>{open ? "Close" : "Menu"}</span>{open ? <XIcon weight="bold" aria-hidden="true" /> : <ListIcon weight="bold" aria-hidden="true" />}</Dialog.Trigger>
          <Dialog.Content className="menu" aria-describedby={undefined} onClick={closeOnLink}>
            <Dialog.Title className="sr-only">Menu</Dialog.Title>
            <nav aria-label="Primary navigation">{list}</nav>
          </Dialog.Content>
        </Dialog.Root>
      ) : <nav aria-label="Primary navigation">{list}</nav>}
    </header>
  );
}
