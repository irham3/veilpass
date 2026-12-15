-- The salt is client-only from 0.4.0. Run this before deploying 0.4.0 code: the column is NOT NULL,
-- so the new insert fails while it exists, and the old code fails once it is gone.
ALTER TABLE "veilpass"."credential_merkle_credentials" DROP COLUMN IF EXISTS "credential_salt";
