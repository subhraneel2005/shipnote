import { get, getDb, run } from "@/lib/db";
import type { LinkedInConnection } from "@/lib/types";

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
}

export interface LinkedInUserInfo {
  sub: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  locale?: string;
  email?: string;
  email_verified?: boolean;
}

function config() {
  const clientId = process.env.LINKEDIN_CLIENT_ID || "";
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET || "";
  const base = process.env.APP_BASE_URL || "http://localhost:3210";
  const redirectUri =
    process.env.LINKEDIN_REDIRECT_URI || `${base}/api/linkedin/callback`;
  const scopes =
    process.env.LINKEDIN_SCOPES || "openid profile w_member_social";

  if (!clientId || !clientSecret) {
    throw new Error(
      "LinkedIn credentials are missing. Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET to .env.local."
    );
  }
  return { clientId, clientSecret, redirectUri, scopes };
}

export function linkedInConfigured(): boolean {
  return Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);
}

export function buildAuthUrl(state: string): string {
  const { clientId, redirectUri, scopes } = config();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    scope: scopes
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
}

async function tokenRequest(body: URLSearchParams): Promise<TokenResponse> {
  const { clientId, clientSecret } = config();
  body.set("client_id", clientId);
  body.set("client_secret", clientSecret);

  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString()
  });

  const text = await res.text();
  if (!res.ok) {
    let detail = text;
    try {
      const json = JSON.parse(text);
      detail = json.error_description || json.error || text;
    } catch {
      // keep raw text
    }
    throw new Error(`LinkedIn OAuth failed (${res.status}): ${detail}`);
  }

  return JSON.parse(text) as TokenResponse;
}

export function exchangeCode(code: string): Promise<TokenResponse> {
  const { redirectUri } = config();
  return tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri
    })
  );
}

export function refreshAccessToken(refreshToken: string): Promise<TokenResponse> {
  return tokenRequest(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken
    })
  );
}

export async function fetchUserInfo(accessToken: string): Promise<LinkedInUserInfo> {
  const res = await fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Could not read LinkedIn profile (${res.status}): ${text}`);
  }
  return (await res.json()) as LinkedInUserInfo;
}

export function saveConnection(
  tokens: TokenResponse,
  user?: LinkedInUserInfo
): void {
  const now = Date.now();
  const expiresAt = now + (tokens.expires_in || 0) * 1000;
  const existing = getConnection();
  const memberUrn = user?.sub
    ? `urn:li:person:${user.sub}`
    : existing?.memberUrn || null;
  const memberName = user?.name || existing?.memberName || null;
  const memberPicture = user?.picture || existing?.memberPicture || null;
  const memberHeadline =
    (user as LinkedInUserInfo & { headline?: string })?.headline ||
    existing?.memberHeadline ||
    null;

  run(
    `INSERT INTO linkedin_auth
      (id, access_token, refresh_token, expires_at, scope, member_urn, member_name, member_picture, member_headline, connected_at, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
      access_token = excluded.access_token,
      refresh_token = COALESCE(excluded.refresh_token, linkedin_auth.refresh_token),
      expires_at = excluded.expires_at,
      scope = COALESCE(excluded.scope, linkedin_auth.scope),
      member_urn = COALESCE(excluded.member_urn, linkedin_auth.member_urn),
      member_name = COALESCE(excluded.member_name, linkedin_auth.member_name),
      member_picture = COALESCE(excluded.member_picture, linkedin_auth.member_picture),
      member_headline = COALESCE(excluded.member_headline, linkedin_auth.member_headline),
      updated_at = excluded.updated_at`,
    tokens.access_token,
    tokens.refresh_token || null,
    expiresAt,
    tokens.scope || null,
    memberUrn,
    memberName,
    memberPicture,
    memberHeadline,
    existing?.connectedAt || now,
    now
  );
}

export function getConnection(): LinkedInConnection | null {
  const row = get<{
    access_token: string;
    refresh_token: string | null;
    expires_at: number;
    scope: string | null;
    member_urn: string | null;
    member_name: string | null;
    member_picture: string | null;
    member_headline: string | null;
    connected_at: number;
  }>("SELECT * FROM linkedin_auth WHERE id = 1");

  if (!row || !row.access_token) return null;
  return {
    accessToken: row.access_token,
    refreshToken: row.refresh_token,
    expiresAt: row.expires_at,
    scope: row.scope,
    memberUrn: row.member_urn,
    memberName: row.member_name,
    memberPicture: row.member_picture,
    memberHeadline: row.member_headline,
    connectedAt: row.connected_at
  };
}

export function clearConnection(): void {
  run("DELETE FROM linkedin_auth WHERE id = 1");
}

const STATE_TTL_MS = 10 * 60_000;

function ensureOAuthStateTable(): void {
  getDb().exec(
    "CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY, created_at INTEGER NOT NULL)"
  );
}

/**
 * Remember an OAuth state server-side. This makes the flow work even when the
 * browser starts on 127.0.0.1 and the callback lands on localhost (different
 * cookie hosts), or when a second auth click overwrites the state cookie.
 */
export function rememberOAuthState(state: string): void {
  try {
    ensureOAuthStateTable();
    const now = Date.now();
    run("DELETE FROM oauth_states WHERE created_at < ?", now - STATE_TTL_MS);
    run(
      "INSERT OR REPLACE INTO oauth_states(state, created_at) VALUES(?, ?)",
      state,
      now
    );
  } catch {
    // The cookie fallback still works if the DB is unavailable.
  }
}

export function consumeOAuthState(state: string): boolean {
  try {
    ensureOAuthStateTable();
    const row = get<{ created_at: number }>(
      "SELECT created_at FROM oauth_states WHERE state = ?",
      state
    );
    if (!row) return false;
    run("DELETE FROM oauth_states WHERE state = ?", state);
    return Date.now() - row.created_at <= STATE_TTL_MS;
  } catch {
    return false;
  }
}

export function connectionStatus() {
  const conn = getConnection();
  if (!conn) return { connected: false as const };
  return {
    connected: true as const,
    memberUrn: conn.memberUrn,
    memberName: conn.memberName,
    memberPicture: conn.memberPicture,
    memberHeadline: conn.memberHeadline,
    expiresAt: conn.expiresAt,
    expired: conn.expiresAt < Date.now(),
    hasRefreshToken: Boolean(conn.refreshToken),
    scope: conn.scope
  };
}
