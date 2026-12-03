import { createHmac, timingSafeEqual } from "node:crypto";

const secret = process.env.SESSION_SECRET;
if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");

const sign = (payload) => createHmac("sha256", secret).update(payload).digest("base64url");

/** Stateless signed cookie value. Swap for a server-side session store if you need to revoke sessions. */
export function createSession({ privateAppId, gateId, expiresAtMs }) {
  const payload = Buffer.from(JSON.stringify({ privateAppId, gateId, expiresAtMs })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readSession(cookie) {
  const [payload, signature] = (cookie ?? "").split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const supplied = Buffer.from(signature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  const session = JSON.parse(Buffer.from(payload, "base64url").toString());
  return session.expiresAtMs > Date.now() ? session : null;
}
