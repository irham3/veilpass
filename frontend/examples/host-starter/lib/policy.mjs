import { Account, Contract, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import { resolveStellarNetwork } from "@veilpass/shared";

const { STELLAR_NETWORK, STELLAR_RPC_URL, VEILPASS_CONTRACT_ID, VEILPASS_SOURCE_ACCOUNT } = process.env;

/** Throws on an unknown name, and on PUBLIC without STELLAR_RPC_URL. */
export const network = resolveStellarNetwork(STELLAR_NETWORK, STELLAR_RPC_URL);

const server = new rpc.Server(network.rpcUrl);
const contract = new Contract(VEILPASS_CONTRACT_ID ?? "");

/**
 * Call once before accepting logins. Contract reads are simulations, and an RPC server simulates them whatever
 * passphrase they carry, so a Testnet RPC URL on a Mainnet host would accept Testnet credentials.
 */
export async function assertRpcNetwork() {
  const { passphrase } = await server.getNetwork();
  if (passphrase !== network.passphrase) throw new Error(`STELLAR_RPC_URL does not serve Stellar ${network.label}`);
}

/** Current gate policy from the Soroban registry. Throws when the chain cannot be read, so the caller fails closed. */
export async function getGatePolicy(gateId) {
  const tx = new TransactionBuilder(new Account(VEILPASS_SOURCE_ACCOUNT, "0"), { fee: "100", networkPassphrase: network.passphrase })
    .addOperation(contract.call("get_gate", nativeToScVal(gateId)))
    .setTimeout(30)
    .build();
  const simulation = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(simulation)) throw new Error("Gate contract read failed");
  const gate = scValToNative(simulation.result.retval);
  return {
    active: true,
    epoch: gate.epoch,
    owner: gate.owner,
    credentialRoot: Buffer.from(gate.credential_root).toString("hex"),
  };
}
