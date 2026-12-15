import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { sessionCookieName, sessionCookieSecure } from "@/lib/server/session-cookie";
import { sessionStore } from "@/lib/server/session-store";

export async function GET() {
  const token = (await cookies()).get(sessionCookieName())?.value;
  const session = token ? await sessionStore.read(token) : null;
  if (!session) return NextResponse.json({ authenticated: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ authenticated: true, privateAppId: session.privateAppId, gateId: session.gateId }, { headers: { "Cache-Control": "no-store" } });
}

/** Signs this host out. DELETE from any other origin needs a CORS preflight, which this route never grants. */
export async function DELETE() {
  const token = (await cookies()).get(sessionCookieName())?.value;
  if (token) await sessionStore.delete(token);
  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  // A `__Host-` cookie can only be replaced or expired by a Secure Set-Cookie, and `delete()` does not add Secure.
  response.cookies.set(sessionCookieName(), "", { httpOnly: true, secure: sessionCookieSecure(), sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
