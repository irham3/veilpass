import { friendbotUrl } from "../stellar/friendbot";
import { getStellarNetwork } from "../stellar/network";

// Radix Tabs server-renders these exact style attributes. Hashing them keeps every other inline style blocked.
const RADIX_STYLE_ATTRIBUTE_HASHES = [
  "'sha256-MtxTLcyxVEJFNLEIqbVTaqR4WWr0+lYSZ78AzGmNsuA='", // outline:none
  "'sha256-PhrR5O1xWiklTp5YfH8xWeig83Y/rhbrdb5whLn1pSg='", // animation-duration:0s
].join(" ");

export function createContentSecurityPolicy(
  nonce: string,
  isDevelopment: boolean,
) {
  const network = getStellarNetwork();
  const stellarConnectSources = [network.rpcUrl, network.horizonUrl, friendbotUrl(network) ?? []].flat().map((url) => new URL(url).origin).join(" ");
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDevelopment ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}' 'unsafe-hashes' ${RADIX_STYLE_ATTRIBUTE_HASHES}${isDevelopment ? " 'unsafe-inline'" : ""}`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    // Barretenberg loads its bundled WASM through fetch(data:application/gzip)
    // and initializes its public SRS from the exact primary/fallback CRS hosts.
    `connect-src 'self' data: ${stellarConnectSources} https://crs.aztec-cdn.foundation https://crs.aztec-labs.com`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Safari applies this to http://localhost too, which would leave the development server without CSS and scripts.
    ...(isDevelopment ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export const securityHeaders: Array<{ key: string; value: string }> = [
  { key: "Referrer-Policy", value: "no-referrer" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

/**
 * Two years, no `includeSubDomains`. The same app answers on several *.veilpass.dev names, and this repository cannot see
 * every other subdomain the owner runs, so binding all of them to HTTPS is the owner's call. Development must not send it:
 * a browser would then refuse plain-HTTP localhost.
 */
export function strictTransportSecurityHeaders(nodeEnv: string | undefined = process.env.NODE_ENV): Array<{ key: string; value: string }> {
  return nodeEnv === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] : [];
}

// The hosted login intentionally communicates with an exact, cross-origin
// opener. Its postMessage channel additionally binds origin, Window source,
// request state, challenge origin, and gate ID. A stricter COOP value on both
// origins would sever window.opener before that application-level binding can
// run.
export const popupOpenerHeaders: Array<{ key: string; value: string }> = [
  { key: "Cross-Origin-Opener-Policy", value: "unsafe-none" },
];
