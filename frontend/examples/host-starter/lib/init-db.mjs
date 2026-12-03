import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL);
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
