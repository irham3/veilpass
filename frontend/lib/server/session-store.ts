import "server-only";

import { createHash, randomBytes } from "node:crypto";
import postgres from "postgres";

type Session = { privateAppId: string; gateId: string; expiresAtMs: number };

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

class SessionStore {
  private sessions = new Map<string, Session>();
  private pool?: { url: string; sql: ReturnType<typeof postgres> };

  /** One pool for the whole process, so a burst of requests queues here instead of opening a connection each. */
  private database(): ReturnType<typeof postgres> | null {
    const url = process.env.DATABASE_URL;
    if (!url) return null;
    if (this.pool?.url !== url) this.pool = { url, sql: postgres(url, { max: 4, idle_timeout: 20, prepare: false }) };
    return this.pool.sql;
  }

  async create(session: Session): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    const digest = hash(token);
    const sql = this.database();
    if (sql) {
      await sql`insert into veilpass.demo_sessions (token_digest, private_app_id, gate_id, expires_at) values (${digest}, ${session.privateAppId}, ${session.gateId}, ${new Date(session.expiresAtMs)})`;
      // An expired row can never be read again. A failed sweep must never block a login.
      await sql`delete from veilpass.demo_sessions where expires_at < now()`.catch(() => undefined);
    } else { this.sessions.set(digest, session); }
    return token;
  }
  async read(token: string): Promise<Session | null> {
    // Anything this store did not create is refused before it can reach the database.
    if (!TOKEN_PATTERN.test(token)) return null;
    const digest = hash(token);
    const sql = this.database();
    if (sql) {
      const rows = await sql<{ private_app_id: string; gate_id: string; expires_at: Date }[]>`select private_app_id, gate_id, expires_at from veilpass.demo_sessions where token_digest = ${digest} and expires_at > now()`;
      const row = rows[0]; return row ? { privateAppId: row.private_app_id, gateId: row.gate_id, expiresAtMs: row.expires_at.getTime() } : null;
    }
    const value = this.sessions.get(digest);
    if (!value || value.expiresAtMs <= Date.now()) return null;
    return value;
  }
  async delete(token: string): Promise<void> {
    if (!TOKEN_PATTERN.test(token)) return;
    const digest = hash(token);
    const sql = this.database();
    if (sql) await sql`delete from veilpass.demo_sessions where token_digest = ${digest}`;
    else this.sessions.delete(digest);
  }
}

function hash(token: string): string { return createHash("sha256").update(token).digest("hex"); }
declare global { var veilPassSessionStore: SessionStore | undefined; }
export const sessionStore = globalThis.veilPassSessionStore ?? new SessionStore();
if (process.env.NODE_ENV !== "production") globalThis.veilPassSessionStore = sessionStore;
