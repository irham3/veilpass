import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";

import { DocSection } from "@/components/docs/doc-section";
import { Paper } from "@/components/ticket/paper";
import { docNav, docPath, docs } from "@/lib/docs/content";
import { guides } from "@/lib/docs/guides";
import { githubRepoUrl } from "@/lib/public-app-links";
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
  const index = docNav.findIndex(([pageSlug]) => pageSlug === key);
  return (
    <article>
      <Paper look="mint" className="doc-top" bite={0.22}>
        <h1>{page.title}</h1>
        <p>{page.intro}</p>
      </Paper>
      {page.sections.map((section) => <DocSection key={section.heading} section={section} />)}
      <p className="doc-edit">
        <a className="link" href={`${githubRepoUrl}/edit/master/frontend/lib/docs/${key in guides ? "guides" : "content"}.ts`} target="_blank" rel="noopener noreferrer">Edit this page on GitHub<span className="sr-only"> (opens in a new tab)</span></a>
      </p>
      <nav className="near" aria-label="Previous and next page">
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
    <Link href={docPath(slug)} className={direction.toLowerCase()}>
      <span>{direction}</span>
      <b>{label}</b>
      <ArrowRightIcon weight="bold" aria-hidden="true" />
    </Link>
  );
}
