import type { Metadata } from "next";
import Link from "next/link";

import { EnrollmentFlow } from "@/components/enrollment/enrollment-flow";
import { demoGuideUrl } from "@/lib/public-app-links";
import { stellarNetwork } from "@/lib/stellar/network";

export const metadata: Metadata = {
  title: "Enrollment",
  description:
    `Create a local VeilPass credential with Varial on Stellar ${stellarNetwork.label}.`,
  robots: {
    index: false,
    follow: false,
  },
};

function safeLoginReturnPath(value: string | string[] | undefined) {
  if (typeof value !== "string" || !value.startsWith("/login?")) return undefined;
  return value;
}

export default async function EnrollPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const returnTo = safeLoginReturnPath((await searchParams).returnTo);
  const rawMinimum = Number.parseFloat(process.env.VEILPASS_MIN_BALANCE ?? "1");
  const assetType: "credit" | "native" = process.env.VEILPASS_ASSET_TYPE?.trim().toLowerCase() === "credit" ? "credit" : "native";
  const assetRule = {
    type: assetType,
    code: assetType === "native" ? "XLM" : process.env.VEILPASS_ASSET_CODE ?? "USDC",
    issuer: assetType === "credit" ? process.env.VEILPASS_ASSET_ISSUER : undefined,
    minimum: Number.isFinite(rawMinimum) ? rawMinimum : 1,
  };

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 text-paper-50 sm:py-16">
      <Link href={returnTo ?? demoGuideUrl} className="inline-flex min-h-11 items-center text-sm text-paper-200 underline underline-offset-4 hover:text-paper-50">
        {returnTo ? "Back to login" : "Back to the demo guide"}
      </Link>
      <h1 className="mt-4 text-4xl font-medium tracking-[-0.02em] text-balance sm:text-5xl">Enroll this browser</h1>
      <p className="mb-8 mt-4 text-lg leading-8 text-paper-200">
        You do this once. Varial (formerly Freighter) proves the wallet is yours, then VeilPass saves a credential in this browser that logs you in to apps without showing them the wallet.
      </p>
      <EnrollmentFlow assetRule={assetRule} returnTo={returnTo} />
    </main>
  );
}
