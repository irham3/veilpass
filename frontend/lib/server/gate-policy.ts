import "server-only";

import type { GatePolicy } from "@/packages/server/src/verifier";
import { defaultGateId } from "@/lib/gate";
import { getStellarNetwork } from "@/lib/stellar/network";
import { readGateState } from "@/packages/shared/src/contract";

export function allowedGateIds(): string[] {
  return (process.env.VEILPASS_GATE_IDS ?? defaultGateId).split(",").map((value) => value.trim()).filter(Boolean);
}

export function isAllowedGate(gateId: string): boolean {
  return allowedGateIds().includes(gateId);
}

function fallbackPolicy(): GatePolicy {
  return {
    active: process.env.VEILPASS_GATE_REVOKED !== "true",
    epoch: Number.parseInt(process.env.VEILPASS_GATE_EPOCH ?? "1", 10),
    credentialRoot: process.env.VEILPASS_CREDENTIAL_ROOT ?? "testnet-root-v1",
  };
}

export async function getGatePolicy(gateId = defaultGateId): Promise<GatePolicy> {
  const contractId = process.env.NEXT_PUBLIC_VEILPASS_CONTRACT_ID;
  const sourceAccount = process.env.NEXT_PUBLIC_VEILPASS_SOURCE_ACCOUNT;
  const { rpcUrl, passphrase: networkPassphrase } = getStellarNetwork();
  if (contractId && sourceAccount) {
    try {
      const live = await readGateState({ contractId, gateId, rpcUrl, networkPassphrase, sourceAccount });
      return {
        active: true,
        epoch: live.epoch,
        owner: live.owner,
        credentialRoot: Buffer.from(live.credential_root).toString("hex"),
      };
    } catch (error) {
      console.warn(JSON.stringify({ event: "gate_state_read_failed", gateId, reason: error instanceof Error ? error.name : "unknown" }));
      if (process.env.NODE_ENV !== "production" && process.env.VEILPASS_CREDENTIAL_ROOT) {
        return fallbackPolicy();
      }
      throw error;
    }
  }
  if (process.env.NODE_ENV === "production") throw new Error("Live gate configuration is required in production");
  return fallbackPolicy();
}
