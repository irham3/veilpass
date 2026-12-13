import type { NextConfig } from "next";
import { publicAppLinks } from "./lib/public-app-links";
import { popupOpenerHeaders, securityHeaders } from "./lib/security/headers";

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
        demoHost("app-a.localhost", "/host/app-a"),
        demoHost("app-b.localhost", "/host/app-b"),
        demoHost(new URL(publicAppLinks.appA).hostname, "/host/app-a"),
        demoHost(new URL(publicAppLinks.appB).hostname, "/host/app-b"),
      ],
    };
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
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
