"use client";

import { CaretDownIcon } from "@phosphor-icons/react/CaretDown";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";

import { DocsSearch } from "@/components/docs/docs-search";
import { useActiveSection } from "@/components/docs/use-active-section";
import { docGroups, docNav, docPath, docs, sectionId } from "@/lib/docs/content";

function Pages({ pathname, onPick }: { pathname: string; onPick: () => void }) {
  return docGroups.map((group) => (
    <div key={group.label}>
      <p>{group.label}</p>
      <ul>
        {group.pages.map(([entry, label]) => (
          <li key={entry}>
            <Link href={docPath(entry)} aria-current={pathname === docPath(entry) ? "page" : undefined} onClick={onPick}>{label}</Link>
          </li>
        ))}
      </ul>
    </div>
  ));
}

/** The search, the page list (a column, or a disclosure on phones) and the open page's sections. */
export function DocsSidebar() {
  const pathname = usePathname();
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const [slug, current] = docNav.find(([entry]) => pathname === docPath(entry)) ?? docNav[0];
  const sections = docs[slug].sections.map((section) => ({ id: sectionId(section.heading), heading: section.heading }));
  const activeSection = useActiveSection(sections.map((section) => section.id));
  const closeMenu = () => mobileMenu.current?.removeAttribute("open");

  return (
    <>
      <div className="side" data-lenis-prevent>
        <DocsSearch />
        <nav aria-label="Documentation"><Pages pathname={pathname} onPick={closeMenu} /></nav>
      </div>
      <details className="side-small" ref={mobileMenu}>
        <summary><span>{current}<span className="sr-only">, browse documentation</span></span><CaretDownIcon weight="bold" aria-hidden="true" /></summary>
        <div data-lenis-prevent>
          <nav aria-label="Documentation pages"><Pages pathname={pathname} onPick={closeMenu} /></nav>
        </div>
      </details>
      <nav className="toc" aria-label="On this page" data-lenis-prevent>
        <p>On this page</p>
        <ul>
          {sections.map((section) => (
            <li key={section.id}><a href={`#${section.id}`} aria-current={activeSection === section.id ? "location" : undefined}>{section.heading}</a></li>
          ))}
        </ul>
      </nav>
    </>
  );
}
