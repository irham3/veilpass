export const siteConfig = {
  name: "VeilPass",
  url: "https://veilpass.dev",
  title: "VeilPass | Private wallet login for Stellar dApps",
  description:
    "VeilPass lets Stellar dApps verify wallet eligibility without receiving the user's Stellar wallet address. The host verifier receives sensitive proof inputs transiently; this experimental service is not an anonymity system.",
  socialTitle: "VeilPass: prove access, keep wallets private",
  socialDescription:
      "Origin-scoped wallet eligibility login for Stellar dApps. Hosts receive a scoped ID and access verdict, not the wallet address; host servers process sensitive proof inputs during verification.",
  ogImageAlt:
    "VeilPass private aperture showing an eligibility verdict without exposing a Stellar wallet address.",
} as const;

export const seoKeywords = [
  "VeilPass",
  "Stellar wallet login",
  "private wallet login",
  "wallet eligibility verification",
  "origin scoped identity",
  "Varial wallet",
  "xBull wallet",
  "Freighter wallet",
  "Soroban gate registry",
] as const;

export const landingFaqItems = [
  {
    question: "Does VeilPass make the user anonymous?",
    answer:
      "No. The issuer sees the wallet during enrollment. VeilPass does not hide the IP address, timing, browser fingerprint or later on-chain activity.",
  },
  {
    question: "Is the proof zero knowledge?",
    answer:
      "Login builds a Noir/UltraHonk membership proof in the browser, and the server verifies it with a pinned verification key. The simulated proof route is a test fixture that the verifier never accepts.",
  },
  {
    question: "What does my server have to do?",
    answer:
      "Add two routes on your own origin: POST /api/challenges and POST /api/verify. The host's POST /api/verify endpoint receives the proof and public inputs, so keep that request out of logs.",
  },
  {
    question: "When does a private ID change?",
    answer:
      "It follows a secret kept in one browser. Renewing with the same wallet keeps it. Clearing the site’s data means enrolling again with a new ID.",
  },
] as const;

export function absoluteUrl(path = "/") {
  return new URL(path, siteConfig.url).toString();
}
