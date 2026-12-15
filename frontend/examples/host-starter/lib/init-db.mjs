import { setTimeout as sleep } from "node:timers/promises";
import postgres from "postgres";

import { isPostgresUrl } from "./config.mjs";

const url = process.env.DATABASE_URL?.trim() ?? "";
if (!isPostgresUrl(url)) {
  console.error("DATABASE_URL must be a postgres:// URL. Copy .env.example to .env first.");
  process.exit(1);
}
const sql = postgres(url, { max: 1 });

// Postgres can still be starting when this runs right after `docker compose up`. Retry for about 15 seconds.
for (let attempt = 1; ; attempt += 1) {
  try {
    await sql`select 1`;
    break;
  } catch (error) {
    if (attempt === 15) {
      console.error(`Cannot reach the database: ${error.code ?? error.name}`);
      process.exit(1);
    }
    await sleep(1_000);
  }
}

await sql.unsafe(`
  create table if not exists login_challenges (
    id uuid primary key,
    challenge_digest text not null unique,
    gate_id text not null,
    origin text not null,
    expires_at timestamptz not null,
    spent_at timestamptz
  );
  create table if not exists login_nullifiers (
    digest text primary key,
    consumed_at timestamptz not null default now()
  );
`);
await sql.end();
console.log("Tables ready.");
