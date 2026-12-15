import "server-only";

import { publicError } from "@/lib/server/responses";
import { normalizeOrigin } from "@/packages/shared/src/origin";

/** The deployment's trusted-origin setting is missing or malformed. This is the operator's fault, not the caller's. */
export class TrustedOriginConfigError extends Error {
  constructor(message: string) { super(message); this.name = "TrustedOriginConfigError"; }
}

function parseConfiguredOrigins(configuredOrigin: string): string[] {
  try { return configuredOrigin.split(",").map((origin) => normalizeOrigin(origin.trim())); }
  catch { throw new TrustedOriginConfigError("The configured trusted origin list is not valid"); }
}

export function resolveTrustedOrigin({ configuredOrigin, requestUrl, originHeader }: { configuredOrigin?: string; requestUrl: string; originHeader: string | null }): string {
  if (configuredOrigin) {
    const trustedOrigins = parseConfiguredOrigins(configuredOrigin);
    if (!originHeader) throw new Error("Request origin mismatch");
    const requestedOrigin = normalizeOrigin(originHeader);
    if (!trustedOrigins.includes(requestedOrigin)) throw new Error("Request origin mismatch");
    return requestedOrigin;
  }
  // Without configuration the request URL is attacker-influenced (`Host: localhost:N`). Only development may fall back to it.
  if (process.env.NODE_ENV === "production") throw new TrustedOriginConfigError("A configured host origin is required in production");
  const requestOrigin = new URL(requestUrl).origin;
  const hostname = new URL(requestOrigin).hostname.replace(/^\[|\]$/g, "");
  if (!new Set(["localhost", "127.0.0.1", "::1"]).has(hostname)) throw new TrustedOriginConfigError("A configured host origin is required outside loopback development");
  const trusted = normalizeOrigin(requestOrigin);
  if (!originHeader || normalizeOrigin(originHeader) !== trusted) throw new Error("Request origin mismatch");
  return trusted;
}

/** The response for a failed `resolveTrustedOrigin`: 503 and a log line for a configuration fault, 403 for a real mismatch. */
export function originFailure(error: unknown, requestId: string) {
  if (error instanceof TrustedOriginConfigError) {
    console.error(JSON.stringify({ event: "trusted_origin_misconfigured", requestId, reason: error.message }));
    return publicError("SERVICE_UNAVAILABLE", requestId, 503);
  }
  return publicError("ORIGIN_MISMATCH", requestId, 403);
}
