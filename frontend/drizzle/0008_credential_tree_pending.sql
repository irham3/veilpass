CREATE TABLE IF NOT EXISTS "veilpass"."credential_tree_pending" (
  "gate_id" text PRIMARY KEY NOT NULL,
  "base_root" text NOT NULL,
  "new_root" text NOT NULL,
  "leaf_index" integer NOT NULL,
  "leaf" text NOT NULL,
  "commitment" text NOT NULL,
  "epoch" integer NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "leaf_nonce" text NOT NULL,
  "revocation_hash" text NOT NULL,
  "holder_digest" text,
  "replaced_leaf_indexes" integer[] NOT NULL DEFAULT '{}',
  "rollback_sent_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
