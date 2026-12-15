import type { NextConfig } from "next";
import { demoHostnames } from "./lib/public-app-links";
import { popupOpenerHeaders, securityHeaders, strictTransportSecurityHeaders } from "./lib/security/headers";

/** Serves a demo host page at the root of its own hostname. */
function demoHost(hostname: string, destination: string) {
  return { source: "/", has: [{ type: "host" as const, value: hostname.replaceAll(".", "\\.") }], destination };
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@veilpass/shared", "@veilpass/sdk", "@veilpass/server"],
  // Barretenberg loads its threaded WASM artifact with fs at runtime. Next's
  // tracer sees the JavaScript import but not that dynamic file read, so make
  // it an explicit production-function dependency. Without this inclusion,
  // enrollment can validate a Freighter signature and then fail while it
  // builds the private Merkle witness on a serverless instance.
  serverExternalPackages: ["@aztec/bb.js"],
  outputFileTracingIncludes: {
    "/*": ["./node_modules/@aztec/bb.js/dest/node/barretenberg_wasm/**"],
  },
  async rewrites() {
    return {
      beforeFiles: [
        // Next.js matches `has.type = host` against the hostname (without the
        // development port). Keep the port out of these expressions so the
        // same rewrites work in local development and behind a HTTPS proxy.
        ...demoHostnames["app-a"].map((hostname) => demoHost(hostname, "/host/app-a")),
        ...demoHostnames["app-b"].map((hostname) => demoHost(hostname, "/host/app-b")),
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
