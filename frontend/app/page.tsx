import { Apps } from "@/components/landing/apps";
import { Build } from "@/components/landing/build";
import { Close } from "@/components/landing/close";
import { Enroll } from "@/components/landing/enroll";
import { Hero } from "@/components/landing/hero";
import { Sight } from "@/components/landing/sight";
import { HeaderTone } from "@/components/motion/header-tone";
import { Reveals } from "@/components/motion/reveals";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { absoluteUrl, landingFaqItems, siteConfig } from "@/lib/seo";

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
      "Stellar wallet enrollment flow",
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

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd) }}
      />
      <SmoothScroll />
      <main>
        <Hero />
        <Apps />
        <Enroll />
        <Sight />
        <Build />
        <Close />
      </main>
      <Reveals />
      <HeaderTone />
    </>
  );
}
