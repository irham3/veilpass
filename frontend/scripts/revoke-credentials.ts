import { parseArgs } from "node:util";

import { removeContractRevocations, revokeCredential } from "@/lib/server/credential-revocation";

const usage = "Usage: npm run credential:revoke -- --gate <gate id> (--hash <revocation hash> | --from-contract)";

async function main() {
  const { values } = parseArgs({ options: { gate: { type: "string" }, hash: { type: "string" }, "from-contract": { type: "boolean" } } });
  if (!values.gate || Boolean(values.hash) === Boolean(values["from-contract"])) throw new Error(usage);
  if (!process.env.DATABASE_URL || !process.env.VEILPASS_GATE_OWNER_SECRET) throw new Error("DATABASE_URL and VEILPASS_GATE_OWNER_SECRET are required");
  if (values.hash) {
    const result = await revokeCredential(values.gate, values.hash);
    if (result === "not_found") throw new Error("No credential on this gate has that revocation hash");
    return result === "revoked" ? "Credential revoked" : "Credential was already revoked";
  }
  const { checked, removed } = await removeContractRevocations(values.gate);
  return `Checked ${checked} credentials, removed ${removed} that the contract lists as revoked`;
}

main().then(
  (message) => { console.log(message); process.exit(0); },
  (error: unknown) => { console.error(error instanceof Error ? error.message : "Revocation failed"); process.exit(1); },
);
