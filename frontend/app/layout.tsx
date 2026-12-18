import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { headers } from "next/headers";

import { RouteTransition } from "@/components/motion/route-transition";
import { SiteAnalytics } from "@/components/site-analytics";
import { SiteHeader } from "@/components/site-header";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isDemoHost, isServiceHost } from "@/lib/public-app-links";
import { stellarNetwork } from "@/lib/stellar/network";
import { absoluteUrl, seoKeywords, siteConfig } from "@/lib/seo";

import "./globals.css";

// Self-hosted latin subsets (SIL OFL 1.1, see app/fonts). Plex is the interface
// and data family; Newsreader is reserved for landing display headlines.
const plexSans = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-plex-sans",
  display: "swap",
});

const plexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-plex-mono",
  display: "swap",
});

const newsreader = localFont({
  src: [
    { path: "./fonts/newsreader-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/newsreader-latin-500-normal.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-newsreader",
  display: "swap",
});

const baseMetadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  applicationName: "VeilPass",
  title: {
    default: siteConfig.title,
    template: "%s | VeilPass",
  },
  description: siteConfig.description,
  keywords: [...seoKeywords],
  authors: [{ name: "VeilPass" }],
  creator: "VeilPass",
  publisher: "VeilPass",
  category: "Developer tools",
  alternates: {
    canonical: "/",
  },
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/brand/favicon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/icon.svg",
    apple: "/apple-icon",
  },
  openGraph: {
    title: siteConfig.socialTitle,
    description: siteConfig.socialDescription,
    url: "/",
    siteName: siteConfig.name,
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: siteConfig.ogImageAlt,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteConfig.socialTitle,
    description: siteConfig.socialDescription,
    images: [
      {
        url: absoluteUrl("/twitter-image"),
        alt: siteConfig.ogImageAlt,
      },
    ],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

/** Service origins carry the network in the tab title, so a Testnet tab and a Mainnet tab never look the same. */
export async function generateMetadata(): Promise<Metadata> {
  if (!isServiceHost((await headers()).get("host"))) return baseMetadata;
  const network = stellarNetwork.isMainnet ? "Mainnet" : "Testnet";
  return { ...baseMetadata, title: { default: `${siteConfig.title} (${network})`, template: `%s (${network}) | VeilPass` } };
}

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0B0F0E",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Reading the host also keeps every page dynamic, which the per-request CSP nonce needs.
  const host = (await headers()).get("host");
  const onDemoHost = isDemoHost(host);

  return (
    <html
      lang="en"
      className={`${plexSans.variable} ${plexMono.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <TooltipProvider>
          {onDemoHost ? null : <SiteHeader serviceHost={isServiceHost(host)} />}
          <RouteTransition>{children}</RouteTransition>
        </TooltipProvider>
        <SiteAnalytics />
      </body>
    </html>
  );
}
