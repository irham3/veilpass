import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk";
import { normalizeOrigin, resolveStellarNetwork } from "@veilpass/shared";

/** Lists every bad setting by name. Messages never contain a setting's value. */
export class ConfigError extends Error {
  constructor(problems) {
    super(`Invalid configuration. Fix these in .env:\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
    this.name = "ConfigError";
    this.problems = problems;
  }
}

export function isPostgresUrl(value) {
  try {
    return ["postgres:", "postgresql:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/** Reads and checks an environment object. Pure: the caller passes the real environment, or a plain object in tests. */
export function parseConfig(env) {
  const problems = [];
  const text = (name) => env[name]?.trim() ?? "";
  const origin = (name) => {
    if (!text(name)) {
      problems.push(`${name} is required`);
      return undefined;
    }
    try {
      return normalizeOrigin(text(name));
    } catch (error) {
      problems.push(`${name}: ${error.message}`);
      return undefined;
    }
  };

  const hostOrigin = origin("HOST_ORIGIN");
  const loginOrigin = origin("LOGIN_ORIGIN");
  const gateId = text("GATE_ID") || "premium-holder";
  if (gateId.length > 128) problems.push("GATE_ID must be at most 128 characters");
  const sessionHours = Number(text("SESSION_HOURS") || "12");
  if (!Number.isInteger(sessionHours) || sessionHours < 1 || sessionHours > 168) problems.push("SESSION_HOURS must be a whole number from 1 to 168");
  const verifyQueueMax = Number(text("VERIFY_QUEUE_MAX") || "8");
  if (!Number.isInteger(verifyQueueMax) || verifyQueueMax < 1 || verifyQueueMax > 1_000) problems.push("VERIFY_QUEUE_MAX must be a whole number from 1 to 1000");
  const verifyTimeoutMs = Number(text("VERIFY_TIMEOUT_MS") || "30000");
  if (!Number.isInteger(verifyTimeoutMs) || verifyTimeoutMs < 1_000 || verifyTimeoutMs > 600_000) problems.push("VERIFY_TIMEOUT_MS must be a whole number from 1000 to 600000");
  const port = Number(text("PORT") || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) problems.push("PORT must be a whole number from 1 to 65535");
  if (!isPostgresUrl(text("DATABASE_URL"))) problems.push("DATABASE_URL must be a postgres:// URL (see .env.example)");
  const sessionSecret = env.SESSION_SECRET ?? "";
  if (sessionSecret.length < 32) problems.push("SESSION_SECRET must be at least 32 characters (openssl rand -hex 32 makes one)");
  if (!StrKey.isValidContract(text("VEILPASS_CONTRACT_ID"))) problems.push("VEILPASS_CONTRACT_ID must be a Soroban contract ID that starts with C (see .env.example)");
  if (!StrKey.isValidEd25519PublicKey(text("VEILPASS_SOURCE_ACCOUNT"))) problems.push("VEILPASS_SOURCE_ACCOUNT must be a Stellar account ID that starts with G (see .env.example)");
  let network;
  if (!text("STELLAR_NETWORK")) {
    problems.push("STELLAR_NETWORK must be TESTNET or PUBLIC");
  } else {
    try {
      network = resolveStellarNetwork(env.STELLAR_NETWORK, env.STELLAR_RPC_URL);
    } catch (error) {
      problems.push(`STELLAR_NETWORK or STELLAR_RPC_URL: ${error.message}`);
    }
  }
  if (problems.length > 0) throw new ConfigError(problems);

  return Object.freeze({
    hostOrigin,
    loginOrigin,
    gateId,
    sessionHours,
    port,
    verifyQueueMax,
    verifyTimeoutMs,
    databaseUrl: text("DATABASE_URL"),
    sessionSecret,
    contractId: text("VEILPASS_CONTRACT_ID"),
    sourceAccount: text("VEILPASS_SOURCE_ACCOUNT"),
    network,
    // bb.js caches its CRS file here. Its default is the home directory, which can be read-only.
    crsPath: text("CRS_PATH") || fileURLToPath(new URL("../.crs", import.meta.url)),
  });
}
