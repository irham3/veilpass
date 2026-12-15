import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { credentialTreeStore } from "@/lib/server/credential-tree";
import { allowedGateIds, getGatePolicy } from "@/lib/server/gate-policy";
import { inspectRuntimeConfiguration } from "@/lib/server/runtime-config";

type TreeReport = { gateId: string; inSync: boolean; pending: boolean } | { gateId: string; error: true };

/** Equal-length digests, so the comparison takes the same time whatever the header holds. */
function tokenMatches(header: string | null, token: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header ?? ""), digest(`Bearer ${token}`));
}

/** Booleans only: roots, secrets and error text stay in the logs. */
async function treeReports(): Promise<TreeReport[]> {
  return Promise.all(allowedGateIds().map(async (gateId): Promise<TreeReport> => {
    try {
      const policy = await getGatePolicy(gateId);
      return { gateId, ...await credentialTreeStore.status({ gateId, chainRoot: policy.credentialRoot }) };
    } catch {
      return { gateId, error: true };
    }
  }));
}

/**
 * Safe deployment readiness endpoint: issue codes only, never configuration values. With the operator token it
 * also reports whether each gate's stored credential tree matches the chain. That detail never changes the
 * status, so a lagging tree does not make the platform restart the app.
 */
export async function GET(request?: Request) {
  const report = inspectRuntimeConfiguration();
  const token = process.env.VEILPASS_HEALTH_TOKEN;
  const detailed = Boolean(token && request && tokenMatches(request.headers.get("authorization"), token));
  return NextResponse.json(detailed ? { ...report, trees: await treeReports() } : report, {
    status: report.ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
