import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DocSection } from "@/components/docs/doc-section";
import { docGroups, docNav, docPath, docs } from "@/lib/docs/content";
import { absoluteUrl, siteConfig } from "@/lib/seo";

export function generateStaticParams() { return docNav.map(([slug]) => ({ slug: slug ? [slug] : [] })); }

export async function generateMetadata({ params }: { params: Promise<{ slug?: string[] }> }): Promise<Metadata> {
  const { slug = [] } = await params;
  const key = slug[0] ?? "";
  const page = docs[key];
  if (!page) {
    return {};
  }

  const path = docPath(key);
  return {
    title: page.title,
    description: page.intro,
    alternates: {
      canonical: path,
    },
    openGraph: {
      title: `${page.title} | VeilPass docs`,
      description: page.intro,
      url: path,
      siteName: siteConfig.name,
      images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: siteConfig.ogImageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${page.title} | VeilPass docs`,
      description: page.intro,
      images: [{ url: absoluteUrl("/twitter-image"), alt: siteConfig.ogImageAlt }],
    },
  };
}

export default async function DocsPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug = [] } = await params;
  if (slug.length > 1) notFound();
  const key = slug[0] ?? "";
  const page = docs[key];
  if (!page) notFound();
  const group = docGroups.find((entry) => entry.pages.some(([pageSlug]) => pageSlug === key))?.label;
  const index = docNav.findIndex(([pageSlug]) => pageSlug === key);
  return (
    <article className="max-w-3xl pt-4 lg:pt-0">
      <p className="text-sm text-signal-400">{group}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-5xl">{page.title}</h1>
      <p className="mt-4 max-w-[62ch] text-lg leading-8 text-paper-200">{page.intro}</p>
      <div className="mt-10 space-y-10">
        {page.sections.map((section) => <DocSection key={section.heading} section={section} />)}
      </div>
      <nav aria-label="Previous and next page" className="mt-14 flex flex-wrap justify-between gap-3 border-t border-line-dark pt-6">
        <PageLink direction="Previous" entry={docNav[index - 1]} />
        <PageLink direction="Next" entry={docNav[index + 1]} />
      </nav>
    </article>
  );
}

function PageLink({ direction, entry }: { direction: "Previous" | "Next"; entry: (typeof docNav)[number] | undefined }) {
  if (!entry) return null;
  const [slug, label] = entry;
  return (
    <Link href={docPath(slug)} className="rounded-lg border border-line-dark px-4 py-3 transition-colors hover:border-signal-700 last:ml-auto last:text-right">
      <span className="block text-xs text-paper-200">{direction}</span>
      <span className="mt-1 block text-sm font-medium text-paper-50">{label}</span>
    </Link>
  );
}
