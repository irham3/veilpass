import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk";

import { ConfigError, parseConfig } from "../lib/config.mjs";
import { verifyFailureStatus } from "../lib/status.mjs";

const valid = {
  HOST_ORIGIN: "http://localhost:3000",
  LOGIN_ORIGIN: "https://login.veilpass.dev",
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

test("a verifier rejection maps to the status the API docs list", () => {
  assert.equal(verifyFailureStatus("ORIGIN_MISMATCH"), 403);
  assert.equal(verifyFailureStatus("SERVICE_UNAVAILABLE"), 503);
  assert.equal(verifyFailureStatus("PROOF_INVALID"), 400);
});
