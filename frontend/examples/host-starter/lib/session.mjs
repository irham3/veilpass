import { createHmac, timingSafeEqual } from "node:crypto";

import { config } from "./env.mjs";

const secret = config.sessionSecret;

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
