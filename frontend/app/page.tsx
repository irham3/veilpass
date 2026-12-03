import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import Link from "next/link";

import { DemoBench } from "@/components/demo/demo-bench";
import { EnrollmentSteps } from "@/components/marketing/enrollment-steps";
import { HostDocument } from "@/components/marketing/host-document";
import { LandingFaq } from "@/components/marketing/landing-faq";
import { PayloadComparison } from "@/components/marketing/payload-comparison";
import { PrivacyBoundary } from "@/components/marketing/privacy-boundary";
import { landingLead, landingSection, landingTitle, primaryButton, quietButton, textLink } from "@/components/marketing/styles";
import { TwoAppDiagram } from "@/components/marketing/two-app-diagram";
import { Reveal } from "@/components/motion/reveal";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { Button } from "@/components/ui/button";
import { enrollmentUrl, feedbackFormUrl, githubRepoUrl } from "@/lib/public-app-links";
import { absoluteUrl, landingFaqItems, siteConfig } from "@/lib/seo";
import { stellarNetwork } from "@/lib/stellar/network";

const homeJsonLd = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: siteConfig.name,
    url: siteConfig.url,
    logo: absoluteUrl("/icon.svg"),
    description:
      "VeilPass builds privacy-preserving wallet eligibility login for Stellar dApps.",
  },
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: siteConfig.name,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web",
    url: siteConfig.url,
    image: absoluteUrl("/opengraph-image"),
    description: siteConfig.description,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      url: absoluteUrl("/pricing.md"),
    },
    featureList: [
      "Origin-scoped private app IDs",
      "Soroban eligibility gate registry",
      "Freighter enrollment flow",
      "One-time challenge verification",
      "Host responses without Stellar wallet addresses",
    ],
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: landingFaqItems.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  },
] as const;

const appChecks = [
  ["Switch from App A to App B.", "Each host gets its own private ID."],
  ["Replay a spent challenge.", "It hits the spent path and no session is created."],
  ["Revoke the credential.", "Verification fails on both apps."],
] as const;

const docLinks = [
  { href: "/docs/privacy", title: "Privacy model", text: "The exact claim: the host dApp never receives the wallet address at login" },
  { href: "/docs/threat-model", title: "Threat model", text: "Replay, nullifier reuse, cross-origin confusion and revoked policy" },
  { href: "/docs/identity", title: "Identity semantics", text: "When privateAppId stays stable and when it changes" },
  { href: "/docs/contract", title: "Gate contract", text: "Policy, credential roots, epochs and revocation on Soroban" },
] as const;

const successResponse = `{
  "ok": true,
  "eligible": true,
  "privateAppId": "vp_appA_72f1",
  "gateId": "premium-holder",
  "epoch": 1,
  "origin": "https://app.example",
  "expiresAt": "2026-10-25T09:00:00.000Z"
}`;

function Arrow() {
  return <ArrowRightIcon aria-hidden="true" size={16} />;
}

export default function Home() {
  return (
    <div className="min-h-[100dvh] bg-ink-950 text-paper-50">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd) }}
      />
      <SmoothScroll />
      <main>
        {/* Hero: one claim, one action, and the payload a host actually receives */}
        <section aria-labelledby="hero-title" className="flex min-h-[calc(100dvh-4rem)] items-center px-5 pb-18 pt-10 sm:px-8 sm:pt-14">
          <div className="mx-auto grid w-full max-w-7xl items-center gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:gap-20">
            <Reveal>
              <p className="flex flex-wrap gap-x-2.5 gap-y-1 font-mono text-[0.8125rem] text-ink-400">
                <span>Stellar {stellarNetwork.label}</span><span aria-hidden="true">·</span><span>Soroban gate</span><span aria-hidden="true">·</span><span>Noir proof</span>
              </p>
              <h1 id="hero-title" className="mt-5 font-display text-[2.75rem] leading-[1.03] tracking-[-0.03em] text-balance sm:text-6xl lg:text-[4.75rem]">
                Prove access. Keep the wallet private.
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-[1.75rem] text-paper-200 sm:text-[1.1875rem] sm:leading-[1.875rem]">
                A Stellar dApp asks whether your wallet qualifies. VeilPass answers with a verdict and an ID that only works on that app. The address stays with you.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
                <Button asChild size="lg" className={primaryButton}>
                  <a href={enrollmentUrl}>Start enrollment <Arrow /></a>
                </Button>
                <a href="#two-app-demo" className={textLink}>Try App A and App B</a>
              </div>
              <p className="mt-5 max-w-md text-sm leading-[1.375rem] text-ink-400">
                Needs Freighter on Stellar {stellarNetwork.label}. Two prompts and one off-chain signature, no transaction.
              </p>
            </Reveal>
            <Reveal delay="medium" className="w-full lg:max-w-[33.75rem] lg:justify-self-end">
              <HostDocument />
            </Reveal>
          </div>
        </section>

        <PayloadComparison />

        {/* Two apps: the scoped ID made visible, then the live bench */}
        <section id="two-app-demo" aria-labelledby="apps-title" className={landingSection}>
          <div className="mx-auto max-w-7xl">
            <div className="grid items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
              <div>
                <h2 id="apps-title" className={landingTitle}>One wallet, two apps, two IDs</h2>
                <p className={`mt-5 ${landingLead}`}>Log in to both demo hosts with the same Freighter account and compare what each one stores.</p>
                <ol className="mt-9">
                  {appChecks.map(([action, result], index) => (
                    <li key={action} className="grid grid-cols-[2.5rem_1fr] gap-2 border-t border-paper-50/8 py-4 text-paper-200">
                      <span aria-hidden="true" className="font-mono text-[0.8125rem] leading-[1.625rem] text-ink-400">{String(index + 1).padStart(2, "0")}</span>
                      <span><strong className="font-medium text-paper-50">{action}</strong> {result}</span>
                    </li>
                  ))}
                </ol>
                <Link href="/docs/identity" className={`mt-4 ${textLink}`}>How scoped IDs work</Link>
              </div>
              <TwoAppDiagram />
            </div>
            <div className="mt-16 border-t border-paper-50/8 pt-12 sm:mt-20">
              <h3 className="text-2xl font-medium">Try it without leaving the page</h3>
              <p className="mb-8 mt-3 max-w-2xl text-base leading-[1.625rem] text-paper-200">
                Switch between the two host tabs, compare the payloads, replay a challenge and revoke the simulated credential. Use the live link only when you want to test the production origin.
              </p>
              <DemoBench />
            </div>
          </div>
        </section>

        {/* Enrollment */}
        <section id="enroll" aria-labelledby="enroll-title" className={landingSection}>
          <div className="mx-auto grid max-w-7xl items-start gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-24">
            <div className="lg:sticky lg:top-28">
              <h2 id="enroll-title" className={landingTitle}>Enrollment takes two Freighter prompts</h2>
              <p className={`mt-5 ${landingLead}`}>
                The enrollment page shows the active step the whole time. No popup? Open Freighter from the browser toolbar, unlock it and come back to the tab. Do not refresh while a signature request is open.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
                <Button asChild size="lg" className={primaryButton}>
                  <a href={enrollmentUrl}>Start guided enrollment</a>
                </Button>
                <Link href="/docs/enrollment" className={textLink}>Enrollment troubleshooting</Link>
              </div>
            </div>
            <EnrollmentSteps />
          </div>
        </section>

        <PrivacyBoundary />

        {/* The response and the evidence behind it */}
        <section id="check" aria-labelledby="check-title" className={landingSection}>
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
              <h2 id="check-title" className={landingTitle}>Read the response, then check the claims</h2>
              <p className={landingLead}>
                This is the whole success result a host receives. The host verifier still processes proof and public inputs in transit, so keep those out of logs and analytics.
              </p>
            </div>
            <div className="mt-14 grid items-start gap-8 lg:grid-cols-[1.1fr_0.9fr]">
              <pre data-testid="success-response" tabIndex={0} aria-label="Example success response" className="overflow-x-auto rounded-[1.125rem] border border-paper-50/8 bg-ink-900 p-6 font-mono text-sm leading-[1.625rem] text-paper-200 sm:p-8">
                <code>{successResponse}</code>
              </pre>
              <ul className="border-t border-paper-50/8">
                {docLinks.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="group grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-paper-50/8 px-1 py-5 transition-colors duration-150 ease-veil hover:bg-paper-50/[0.03]">
                      <span className="font-medium">{link.title}</span>
                      <span className="row-span-2 text-ink-400 transition-[color,translate] duration-200 ease-veil group-hover:translate-x-0.5 group-hover:text-paper-50"><Arrow /></span>
                      <span className="text-[0.9375rem] text-ink-400">{link.text}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="faq" aria-labelledby="faq-title" className={landingSection}>
          <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
            <div>
              <h2 id="faq-title" className={landingTitle}>Questions reviewers ask first</h2>
              <p className={`mt-5 ${landingLead}`}>Short answers on privacy, deployment and the proof.</p>
            </div>
            <LandingFaq />
          </div>
        </section>

        <section aria-labelledby="close-title" className={landingSection}>
          <div className="mx-auto max-w-7xl">
            <h2 id="close-title" className="max-w-[18ch] font-display text-[2.5rem] leading-[1.04] tracking-[-0.03em] text-balance sm:text-6xl lg:text-7xl">
              One wallet. Two apps. Two private host IDs.
            </h2>
            <p className={`mt-6 ${landingLead}`}>Open the bench, replay a spent challenge, then revoke the gate and watch verification fail.</p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className={primaryButton}>
                <a href={enrollmentUrl}>Start enrollment</a>
              </Button>
              <Button asChild size="lg" variant="outline" className={quietButton}>
                <Link href="/demo">Open the demo <Arrow /></Link>
              </Button>
            </div>
            <p className="mt-6 text-sm leading-[1.375rem] text-ink-400">
              Building on Stellar?{" "}
              <a className={textLink} href={feedbackFormUrl} target="_blank" rel="noopener noreferrer">
                Tell us if this fits your app (15 minutes)<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-paper-50/8 px-5 py-6 text-sm text-ink-400 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <span>VeilPass, private wallet login for Stellar dApps</span>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
            <Link className="inline-flex min-h-11 items-center transition-colors duration-150 ease-veil hover:text-paper-50" href="/docs/threat-model">Security</Link>
            <Link className="inline-flex min-h-11 items-center transition-colors duration-150 ease-veil hover:text-paper-50" href="/docs/privacy">Privacy model</Link>
            <Link className="inline-flex min-h-11 items-center transition-colors duration-150 ease-veil hover:text-paper-50" href="/docs/identity">Identity limits</Link>
            <a className="inline-flex min-h-11 items-center transition-colors duration-150 ease-veil hover:text-paper-50" href={githubRepoUrl} target="_blank" rel="noopener noreferrer">GitHub<span className="sr-only"> (opens in a new tab)</span></a>
            <a className="inline-flex min-h-11 items-center transition-colors duration-150 ease-veil hover:text-paper-50" href={feedbackFormUrl} target="_blank" rel="noopener noreferrer">Developer feedback<span className="sr-only"> (opens in a new tab)</span></a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
