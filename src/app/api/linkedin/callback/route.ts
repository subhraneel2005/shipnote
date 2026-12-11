import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  consumeOAuthState,
  exchangeCode,
  fetchUserInfo,
  saveConnection
} from "@/lib/linkedin/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorRedirect(origin: string, message: string) {
  return NextResponse.redirect(
    new URL(`/settings?error=${encodeURIComponent(message)}`, origin)
  );
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;

  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return errorRedirect(
      origin,
      url.searchParams.get("error_description") || oauthError
    );
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const store = await cookies();
  const expectedState = store.get("li_oauth_state")?.value;

  if (!code) return errorRedirect(origin, "LinkedIn did not return an authorization code.");

  const stateFromServer = state ? consumeOAuthState(state) : false;
  const stateFromCookie = Boolean(
    state && expectedState && state === expectedState
  );

  if (!state || (!stateFromServer && !stateFromCookie)) {
    return errorRedirect(origin, "OAuth state mismatch. Please connect again.");
  }

  try {
    const tokens = await exchangeCode(code);
    let user;
    try {
      user = await fetchUserInfo(tokens.access_token);
    } catch {
      // Profile read is optional; tokens are still usable.
    }
    saveConnection(tokens, user);

    const response = NextResponse.redirect(new URL("/settings?connected=1", origin));
    response.cookies.delete("li_oauth_state");
    return response;
  } catch (error) {
    return errorRedirect(
      origin,
      error instanceof Error ? error.message : String(error)
    );
  }
}
