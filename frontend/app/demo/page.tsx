import type { Metadata } from "next";
import { DemoBench } from "@/components/demo/demo-bench";
import { Reveals } from "@/components/motion/reveals";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { Coupons } from "@/components/demo/coupons";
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
    text: "Press “Log in with VeilPass” and continue in the small window. App A then shows everything it knows about you: a private ID, and no wallet address.",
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
    <main>
      <section className="top on-green">
        <div className="top-say">
          <h1>Log in to two apps without showing your wallet</h1>
          <p>
            Three steps on live sites, about five minutes. Bring a desktop browser with the{" "}
            <a href="https://varialwallet.com/" target="_blank" rel="noopener noreferrer">Varial wallet (formerly Freighter)<span className="sr-only"> (opens in a new tab)</span></a>{" "}
            set to Stellar {stellarNetwork.label}.
          </p>
        </div>
        <Coupons steps={steps} />
      </section>
      <DemoBench />
      <Reveals />
      <SmoothScroll />
    </main>
  );
}
