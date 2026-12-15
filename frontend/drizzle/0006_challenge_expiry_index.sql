CREATE INDEX IF NOT EXISTS "enrollment_challenges_expires_idx" ON "veilpass"."enrollment_challenges" ("expires_at");
CREATE INDEX IF NOT EXISTS "demo_asset_claim_challenges_expires_idx" ON "veilpass"."demo_asset_claim_challenges" ("expires_at");
