"use client";

import { useAnimate, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

import { useActiveSection } from "@/components/docs/use-active-section";
import { docGroups, docNav, docPath, docs, sectionId } from "@/lib/docs/content";

// Animated from an effect so the server HTML carries no style attribute, which the CSP would block.
function Submenu({ label, children }: { label: string; children: ReactNode }) {
  const [scope, animate] = useAnimate<HTMLUListElement>();
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (!reducedMotion) animate(scope.current, { height: [0, "auto"], opacity: [0, 1] }, { duration: 0.2, ease: [0.32, 0.72, 0, 1] });
  }, [animate, reducedMotion, scope]);
  return <ul ref={scope} aria-label={label} className="ml-3 overflow-hidden border-l border-line-dark">{children}</ul>;
}

export function DocsSidebar() {
  const pathname = usePathname();
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const [slug, current] = docNav.find(([entry]) => pathname === docPath(entry)) ?? ["", "Overview"];
  const sections = (docs[slug]?.sections ?? []).map((section) => ({ id: sectionId(section.heading), heading: section.heading }));
  const activeSection = useActiveSection(sections.map((section) => section.id));

  const closeMenu = () => mobileMenu.current?.removeAttribute("open");

  const navigation = (
    <nav aria-label="Documentation" className="space-y-6">
      {docGroups.map((group) => (
        <div key={group.label}>
          <p className="px-3 text-sm font-semibold text-paper-50">{group.label}</p>
          <ul className="mt-2 space-y-0.5">
            {group.pages.map(([entry, label]) => {
              const active = pathname === docPath(entry);
              return (
                <li key={entry}>
                  <Link
                    href={docPath(entry)}
                    aria-current={active ? "page" : undefined}
                    onClick={closeMenu}
                    className="block rounded-md px-3 py-1.5 text-sm text-paper-200 transition-colors duration-150 hover:bg-paper-50/8 hover:text-paper-50 aria-[current=page]:bg-signal-400/12 aria-[current=page]:font-medium aria-[current=page]:text-paper-50"
                  >
                    {label}
                  </Link>
                  {active && sections.length > 1 ? (
                    <Submenu label={`On this page: ${label}`}>
                      {sections.map((section) => (
                        <li key={section.id}>
                          <a
                            href={`#${section.id}`}
                            aria-current={activeSection === section.id ? "location" : undefined}
                            onClick={closeMenu}
                            className="-ml-px block border-l border-transparent py-1 pl-3 pr-2 text-[0.8125rem] leading-5 text-paper-200/80 transition-colors duration-150 hover:text-paper-50 aria-[current=location]:border-signal-400 aria-[current=location]:text-signal-400"
                          >
                            {section.heading}
                          </a>
                        </li>
                      ))}
                    </Submenu>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <aside className="sticky top-16 z-30 -mx-5 border-b border-line-dark bg-ink-950 px-5 py-3 lg:top-20 lg:mx-0 lg:self-start lg:border-b-0 lg:bg-transparent lg:p-0">
      <details ref={mobileMenu} className="lg:hidden">
        <summary className="cursor-pointer rounded-md py-1 text-sm font-medium text-paper-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal-400">
          Browse documentation <span className="ml-2 text-paper-200">· {current}</span>
        </summary>
        <div data-lenis-prevent className="max-h-[65dvh] overflow-y-auto overscroll-contain pb-2 pt-4">{navigation}</div>
      </details>
      <div data-lenis-prevent className="hidden max-h-[calc(100dvh-6rem)] overflow-y-auto overscroll-contain pb-8 pr-3 lg:block">{navigation}</div>
    </aside>
  );
}
