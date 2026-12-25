import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { EnrollmentFlow } from "@/components/enrollment/enrollment-flow";
import { appLinksFor, demoGuideUrl } from "@/lib/public-app-links";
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
    <main className="enrollment on-dark">
      <EnrollmentFlow assetRule={assetRule} returnTo={returnTo} links={appLinksFor((await headers()).get("host"))}>
        <Link href={returnTo ?? demoGuideUrl} className="link back">{returnTo ? "Back to login" : "Back to the demo guide"}</Link>
        <h1>Enroll this browser</h1>
        <p>You do this once. Varial (formerly Freighter) proves the wallet is yours, then VeilPass saves a credential in this browser that logs you in to apps without showing them the wallet.</p>
      </EnrollmentFlow>
    </main>
  );
}
