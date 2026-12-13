// Relative path: next.config.ts loads this file, and its loader does not resolve the "@/" alias from nested modules.
import { resolveStellarNetwork } from "../../packages/shared/src/network";

// Literal reads so Next inlines the public values into client bundles. Server code calls this per use so runtime env wins.
export const getStellarNetwork = () => resolveStellarNetwork(process.env.NEXT_PUBLIC_STELLAR_NETWORK, process.env.NEXT_PUBLIC_STELLAR_RPC_URL);

export const stellarNetwork = getStellarNetwork();
