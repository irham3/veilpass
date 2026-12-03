import { Account, Contract, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";

const { STELLAR_RPC_URL, VEILPASS_CONTRACT_ID, VEILPASS_SOURCE_ACCOUNT } = process.env;
const server = new rpc.Server(STELLAR_RPC_URL);

async function read(functionName, ...args) {
  const tx = new TransactionBuilder(new Account(VEILPASS_SOURCE_ACCOUNT, "0"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(VEILPASS_CONTRACT_ID).call(functionName, ...args))
    .setTimeout(30)
    .build();
  const simulation = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(simulation)) throw new Error("Gate contract read failed");
  return scValToNative(simulation.result.retval);
}

/** Current gate policy from the Soroban registry. Throws when the chain cannot be read, so the caller fails closed. */
export async function getGatePolicy(gateId) {
  const gate = await read("get_gate", nativeToScVal(gateId));
  return {
    active: true,
    epoch: gate.epoch,
    owner: gate.owner,
    credentialRoot: Buffer.from(gate.credential_root).toString("hex"),
    isRevoked: (revocationHash) => read("is_revoked", nativeToScVal(gateId), nativeToScVal(Buffer.from(revocationHash, "hex"))),
  };
}
