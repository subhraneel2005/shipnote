import crypto from "node:crypto";

import { NextResponse } from "next/server";

import { buildAuthUrl, rememberOAuthState } from "@/lib/linkedin/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = crypto.randomUUID();
    rememberOAuthState(state);
    const url = buildAuthUrl(state);
    const response = NextResponse.redirect(url);
    response.cookies.set("li_oauth_state", state, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 600,
      path: "/"
    });
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
