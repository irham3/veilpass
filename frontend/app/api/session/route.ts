import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { sessionStore } from "@/lib/server/session-store";

export async function GET() {
  const token = (await cookies()).get("vp_session")?.value;
  const session = token ? await sessionStore.read(token) : null;
  if (!session) return NextResponse.json({ authenticated: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ authenticated: true, privateAppId: session.privateAppId, gateId: session.gateId }, { headers: { "Cache-Control": "no-store" } });
}

/** Signs this host out. DELETE from any other origin needs a CORS preflight, which this route never grants. */
export async function DELETE() {
  const token = (await cookies()).get("vp_session")?.value;
  if (token) await sessionStore.delete(token);
  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  response.cookies.delete("vp_session");
  return response;
}
