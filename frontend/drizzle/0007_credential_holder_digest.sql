ALTER TABLE "veilpass"."credential_merkle_credentials" ADD COLUMN IF NOT EXISTS "holder_digest" text;
CREATE INDEX IF NOT EXISTS "credential_merkle_credentials_holder_idx" ON "veilpass"."credential_merkle_credentials" ("gate_id", "holder_digest");
