import type { Metadata } from "next";
import { DemoBench } from "@/components/demo/demo-bench";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { enrollmentUrl, publicAppLinks } from "@/lib/public-app-links";
import { absoluteUrl, siteConfig } from "@/lib/seo";
import { stellarNetwork } from "@/lib/stellar/network";

export const metadata: Metadata = {
  title: "Two-origin wallet privacy demo",
  description:
    "Run App A and App B to see how VeilPass returns different private IDs for the same Stellar credential while withholding the wallet address.",
  alternates: {
    canonical: "/demo",
  },
  openGraph: {
    title: "VeilPass two-origin privacy demo",
    description:
      "Inspect the exact host payload for origin-scoped Stellar wallet login.",
    url: "/demo",
    siteName: siteConfig.name,
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: siteConfig.ogImageAlt }],
  },
  twitter: {
    card: "summary_large_image",
    title: "VeilPass two-origin privacy demo",
    description:
      "Inspect the exact host payload for origin-scoped Stellar wallet login.",
    images: [{ url: absoluteUrl("/twitter-image"), alt: siteConfig.ogImageAlt }],
  },
};

export default function DemoPage() {
  return (
    <div className="min-h-[100dvh] overflow-x-hidden bg-ink-950 text-paper-50">
      <main className="aperture-field relative overflow-hidden px-5 py-12 lg:px-8 lg:py-16">
        <div aria-hidden="true" className="aperture-ring absolute right-[-13rem] top-[-9rem] size-[32rem] rounded-full opacity-35" />
        <div className="relative mx-auto max-w-[90rem]">
          <Reveal className="mb-8 grid gap-6 lg:grid-cols-[0.74fr_1.26fr] lg:items-end">
            <div>
              <p className="eyebrow">Controlled test bench</p>
              <h1 className="mt-4 max-w-3xl text-5xl font-semibold leading-[0.92] tracking-[-0.06em] text-balance sm:text-7xl">
                Watch one credential split clean.
              </h1>
            </div>
            <p className="max-w-2xl text-lg leading-8 text-paper-200 lg:justify-self-end">
              App A and App B receive different private IDs. Replay and revocation fail in the open.
            </p>
          </Reveal>

          <Reveal delay="short" className="rounded-[2.35rem] border border-paper-50/10 bg-paper-50/[0.035] p-2 shadow-[0_40px_120px_rgba(0,0,0,0.34)]">
            <DemoBench />
          </Reveal>

          <Reveal delay="medium" className="mt-8 rounded-[1.65rem] border border-signal-400/24 bg-signal-400/[0.07] p-5 text-sm leading-7 text-paper-200">
            <strong className="text-paper-50">Ready for the live path?</strong>
            <p className="mt-2">Enroll once on the hosted login origin, then open each separate host origin. Contract reads use the deployed Stellar {stellarNetwork.label} gate.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button asChild size="default" className="min-h-11 rounded-full px-4"><a href={enrollmentUrl}>Enroll with Freighter</a></Button>
              <Button asChild size="default" variant="outline" className="min-h-11 rounded-full border-paper-50/20 bg-transparent px-4"><a href={publicAppLinks.appA}>Open App A</a></Button>
              <Button asChild size="default" variant="outline" className="min-h-11 rounded-full border-paper-50/20 bg-transparent px-4"><a href={publicAppLinks.appB}>Open App B</a></Button>
            </div>
          </Reveal>
        </div>
      </main>
    </div>
  );
}
