import type { Metadata } from "next";
import { DemoBench } from "@/components/demo/demo-bench";
import { Button } from "@/components/ui/button";
import { enrollmentUrl, publicAppLinks } from "@/lib/public-app-links";
import { absoluteUrl, siteConfig } from "@/lib/seo";
import { stellarNetwork } from "@/lib/stellar/network";

const description =
  "Enroll once with Varial, log in to two separate apps, and see that each one gets a different private ID and neither gets your wallet address.";
const socialTitle = "VeilPass demo: one wallet, two apps, two private IDs";

export const metadata: Metadata = {
  title: "Private wallet login demo",
  description,
  alternates: {
    canonical: "/demo",
  },
  openGraph: {
    title: socialTitle,
    description,
    url: "/demo",
    siteName: siteConfig.name,
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: siteConfig.ogImageAlt }],
  },
  twitter: {
    card: "summary_large_image",
    title: socialTitle,
    description,
    images: [{ url: absoluteUrl("/twitter-image"), alt: siteConfig.ogImageAlt }],
  },
};

const steps = [
  {
    title: "Enroll this browser",
    text: "Connect Varial and sign one message. You do this once. If you have enrolled here before, the page tells you and you can skip ahead.",
    action: { label: "Enroll with Varial", href: enrollmentUrl },
  },
  {
    title: "Log in to App A",
    text: "Press “Login with VeilPass” and continue in the small window. App A then shows everything it knows about you: a private ID, and no wallet address.",
    action: { label: "Open App A", href: publicAppLinks.appA },
  },
  {
    title: "Log in to App B and compare",
    text: "Follow the link at the bottom of App A. App B gives you a different ID and puts both side by side.",
    action: { label: "Open App B", href: publicAppLinks.appB },
  },
] as const;

export default function DemoPage() {
  return (
    <main className="min-h-[100dvh] bg-ink-950 px-5 text-paper-50 sm:px-8">
      <div className="mx-auto max-w-5xl py-14 sm:py-20">
        <h1 className="max-w-3xl font-display text-[2.5rem] leading-[1.06] tracking-[-0.02em] text-balance sm:text-6xl">
          Log in to two apps. Neither sees your wallet.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-paper-200">
          Three steps on live sites, about five minutes. Bring a desktop browser with the{" "}
          <a href="https://varialwallet.com/" target="_blank" rel="noopener noreferrer" className="text-paper-50 underline underline-offset-4">Varial wallet (formerly Freighter)<span className="sr-only"> (opens in a new tab)</span></a>{" "}
          set to Stellar {stellarNetwork.label}.
        </p>

        <ol className="mt-12 border-t border-paper-50/12">
          {steps.map((step, index) => (
            <li key={step.title} className="grid gap-x-6 gap-y-5 border-b border-paper-50/12 py-8 sm:grid-cols-[2.5rem_1fr_auto] sm:items-center">
              <span aria-hidden="true" className="hidden self-start font-display text-4xl leading-none text-signal-400 sm:block">{index + 1}</span>
              <div>
                <h2 className="text-xl font-medium"><span className="sm:sr-only">{index + 1}. </span>{step.title}</h2>
                <p className="mt-2 max-w-xl leading-7 text-paper-200">{step.text}</p>
              </div>
              <Button asChild size="lg" variant={index === 0 ? "default" : "outline"} className={`h-12 rounded-[0.625rem] px-5 text-base sm:min-w-52 ${index === 0 ? "" : "border-paper-50/20 bg-transparent text-paper-50 hover:bg-paper-50/8"}`}>
                <a href={step.action.href}>{step.action.label}</a>
              </Button>
            </li>
          ))}
        </ol>
      </div>

      <section aria-labelledby="simulation-title" className="mx-auto max-w-7xl border-t border-paper-50/12 py-14 sm:py-20">
        <h2 id="simulation-title" className="text-3xl font-medium tracking-[-0.02em]">No wallet? Try the simulation</h2>
        <p className="mb-8 mt-3 max-w-2xl leading-7 text-paper-200">
          This runs on this page with made-up IDs. No wallet, proof or network is involved. It also shows what happens when a login is replayed or a credential is revoked.
        </p>
        <DemoBench />
      </section>
    </main>
  );
}
