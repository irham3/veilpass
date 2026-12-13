CREATE TABLE IF NOT EXISTS "veilpass"."enrollment_quota" (
  "gate_id" text NOT NULL,
  "day" date NOT NULL,
  "address_digest" text NOT NULL,
  "count" integer NOT NULL,
  PRIMARY KEY ("gate_id", "day", "address_digest")
);
