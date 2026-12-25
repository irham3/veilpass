import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk";

import { ConfigError, parseConfig } from "../lib/config.mjs";
import { verifyFailureStatus } from "../lib/status.mjs";
import { createVerifyQueue } from "../lib/verify-queue.mjs";

const valid = {
  HOST_ORIGIN: "http://localhost:3000",
  LOGIN_ORIGIN: "https://login-testnet.veilpass.dev",
  STELLAR_NETWORK: "TESTNET",
  DATABASE_URL: "postgres://user:pass@localhost:5433/db",
  SESSION_SECRET: "s".repeat(32),
  VEILPASS_CONTRACT_ID: StrKey.encodeContract(Buffer.alloc(32)),
  VEILPASS_SOURCE_ACCOUNT: StrKey.encodeEd25519PublicKey(Buffer.alloc(32)),
};

test("a trailing slash on HOST_ORIGIN is normalized and defaults apply", () => {
  const config = parseConfig({ ...valid, HOST_ORIGIN: "http://localhost:3000/" });
  assert.equal(config.hostOrigin, "http://localhost:3000");
  assert.equal(config.gateId, "premium-holder");
  assert.equal(config.sessionHours, 12);
  assert.equal(config.port, 3000);
});

test("every bad setting is reported by name and no value is echoed", () => {
  const bad = { ...valid, HOST_ORIGIN: "http://localhost:3000/path", DATABASE_URL: "mysql://app:s3cretpw@db/x", SESSION_SECRET: "tooshort-value", VEILPASS_CONTRACT_ID: "", VEILPASS_SOURCE_ACCOUNT: undefined };
  assert.throws(() => parseConfig(bad), (error) => {
    assert.ok(error instanceof ConfigError);
    const names = error.problems.map((problem) => problem.split(/[ :]/)[0]).sort();
    assert.deepEqual(names, ["DATABASE_URL", "HOST_ORIGIN", "SESSION_SECRET", "VEILPASS_CONTRACT_ID", "VEILPASS_SOURCE_ACCOUNT"]);
    assert.doesNotMatch(error.message, /s3cretpw|tooshort-value/);
    return true;
  });
});

test("the network has to be chosen", () => {
  assert.throws(() => parseConfig({ ...valid, STELLAR_NETWORK: "" }), /STELLAR_NETWORK must be TESTNET or PUBLIC/);
});

test("a verifier rejection maps to the status the API docs list", () => {
  assert.equal(verifyFailureStatus("ORIGIN_MISMATCH"), 403);
  assert.equal(verifyFailureStatus("SERVICE_UNAVAILABLE"), 503);
  assert.equal(verifyFailureStatus("PROOF_INVALID"), 400);
});

test("queue settings must be positive whole numbers", () => {
  assert.equal(parseConfig(valid).verifyQueueMax, 8);
  assert.equal(parseConfig(valid).verifyTimeoutMs, 30_000);
  assert.throws(() => parseConfig({ ...valid, VERIFY_QUEUE_MAX: "0", VERIFY_TIMEOUT_MS: "abc" }), (error) => {
    assert.deepEqual(error.problems.map((problem) => problem.split(" ")[0]), ["VERIFY_QUEUE_MAX", "VERIFY_TIMEOUT_MS"]);
    return true;
  });
  assert.throws(() => createVerifyQueue({ maxQueued: Number.NaN, timeoutMs: 10 }), RangeError);
});

test("a timed-out verification keeps its queue slot until it finishes", async () => {
  const enqueue = createVerifyQueue({ maxQueued: 1, timeoutMs: 10 });
  let finish;
  const slow = new Promise((resolve) => { finish = resolve; });
  await assert.rejects(enqueue(() => slow), /verifier_timeout/);
  await assert.rejects(enqueue(async () => true), /verifier_busy/);
  finish(false);
  await new Promise((resolve) => setImmediate(resolve)); // let the slot release run
  assert.equal(await enqueue(async () => true), true);
});
