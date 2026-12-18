"use client";

import { ListIcon } from "@phosphor-icons/react/List";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { NetworkBadge } from "@/components/network-badge";
import { demoGuideUrl, githubRepoUrl, peerNetworkLinks, publicAppLinks } from "@/lib/public-app-links";
import { stellarNetwork } from "@/lib/stellar/network";

const links = [
  { href: `${publicAppLinks.home}/docs`, label: "Docs" },
  { href: `${publicAppLinks.login}/dashboard`, label: "Gate dashboard" },
  { href: githubRepoUrl, label: "GitHub" },
];

const primaryAction = { href: demoGuideUrl, label: "Try the demo" };

/** Inline mark so the wordmark renders in the page's own type, never an SVG font fallback. */
function BrandMark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="size-6.5">
      <path fill="#F5F2E9" d="M6 8 29 22v20l3 5v11L6 40Z" />
      <path fill="#F5F2E9" d="m58 8-23 14v20l-3 5v11l26-18Z" />
      <path fill="#B9F5D0" d="m29.75 33 4.5-3v14L32 48l-2.25-4Z" />
    </svg>
  );
}

/** `serviceHost` is true on a network-bound origin (login, enrollment, dashboard), where the header names the network. */
export function SiteHeader({ serviceHost = false }: { serviceHost?: boolean }) {
  const pathname = usePathname();
  // The login page opens in a small window; a link out of it would abandon the login.
  if (pathname === "/login") return null;

  const peerLogin = serviceHost ? peerNetworkLinks.login : null;
  const navLinks = peerLogin
    ? [...links, { href: `${peerLogin}${pathname}`, label: `Switch to ${stellarNetwork.isMainnet ? "Testnet" : "Mainnet"}` }]
    : links;

  return (
    <header className="sticky top-0 z-50 border-b border-paper-50/8 bg-ink-950">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-5 sm:gap-8 sm:px-8">
        <a
          href={publicAppLinks.home}
          aria-label="VeilPass home"
          className="flex shrink-0 items-center gap-2.5 rounded-md text-[1.0625rem] font-semibold text-paper-50"
        >
          <BrandMark />
          VeilPass
        </a>
        {serviceHost ? <NetworkBadge className="min-w-0" /> : null}
        <nav aria-label="Primary navigation" className="ml-auto hidden items-center gap-1 lg:flex">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 text-sm text-paper-200 transition-colors duration-150 ease-veil hover:bg-ink-900 hover:text-paper-50"
            >
              {link.label}
            </a>
          ))}
        </nav>
        <Button asChild size="sm" className="ml-auto h-9 rounded-[0.625rem] px-3.5 lg:ml-0">
          <a href={primaryAction.href}>{primaryAction.label}</a>
        </Button>
        <Sheet>
          <SheetTrigger asChild className="lg:hidden">
            <Button variant="ghost" size="icon" aria-label="Open navigation" className="-mr-2 size-11 rounded-lg">
              <ListIcon size={22} />
            </Button>
          </SheetTrigger>
          <SheetContent className="border-line-dark bg-ink-950 text-paper-50">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <nav aria-label="Mobile navigation" className="mt-14 flex flex-col gap-1 px-2">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="flex min-h-12 items-center rounded-lg px-3 text-base text-paper-100 transition-colors duration-150 ease-veil hover:bg-ink-900 hover:text-paper-50"
                >
                  {link.label}
                </a>
              ))}
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
