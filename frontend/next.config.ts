import type { NextConfig } from "next";
import { demoHostnames, loginHostnames, publicAppLinks } from "./lib/public-app-links";
import { popupOpenerHeaders, securityHeaders, strictTransportSecurityHeaders } from "./lib/security/headers";

/** Matches the root of one hostname. */
function onHost(hostname: string, destination: string) {
  return { source: "/", has: [{ type: "host" as const, value: hostname.replaceAll(".", "\\.") }], destination };
}

/**
 * The login origin belongs to one network, so its root opens enrollment instead of repeating the
 * shared landing page. Skipped where login and home share a hostname, as in local development.
 */
function loginRootRedirects() {
  const homeHostname = new URL(publicAppLinks.home).hostname;
  return loginHostnames.filter((hostname) => hostname !== homeHostname).map((hostname) => ({ ...onHost(hostname, "/dashboard/enroll"), permanent: false }));
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@veilpass/shared", "@veilpass/sdk", "@veilpass/server"],
  // Barretenberg loads its threaded WASM artifact with fs at runtime. Next's
  // tracer sees the JavaScript import but not that dynamic file read, so make
  // it an explicit production-function dependency. Without this inclusion,
  // enrollment can validate a Varial signature and then fail while it
  // builds the private Merkle witness on a serverless instance.
  serverExternalPackages: ["@aztec/bb.js"],
  outputFileTracingIncludes: {
    "/*": ["./node_modules/@aztec/bb.js/dest/node/barretenberg_wasm/**"],
  },
  async redirects() {
    return loginRootRedirects();
  },
  async rewrites() {
    return {
      // Each demo page is served at the root of its own hostname.
      beforeFiles: [
        // Next.js matches `has.type = host` against the hostname (without the
        // development port). Keep the port out of these expressions so the
        // same rewrites work in local development and behind a HTTPS proxy.
        ...demoHostnames["app-a"].map((hostname) => onHost(hostname, "/host/app-a")),
        ...demoHostnames["app-b"].map((hostname) => onHost(hostname, "/host/app-b")),
      ],
    };
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [...securityHeaders, ...strictTransportSecurityHeaders()],
      },
      {
        source: "/login",
        headers: popupOpenerHeaders,
      },
      {
        source: "/dashboard/enroll",
        headers: popupOpenerHeaders,
      },
    ];
  },
};

export default nextConfig;
