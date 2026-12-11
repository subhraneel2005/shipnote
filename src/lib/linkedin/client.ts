import { getSettings } from "@/lib/settings";

import {
  fetchUserInfo,
  getConnection,
  refreshAccessToken,
  saveConnection
} from "./oauth";

const API_BASE = "https://api.linkedin.com";

export class LinkedInError extends Error {
  status: number;
  body: string;

  constructor(status: number, message: string, body: string) {
    super(message);
    this.name = "LinkedInError";
    this.status = status;
    this.body = body;
  }
}

export async function linkedinError(res: Response): Promise<LinkedInError> {
  const text = await res.text().catch(() => "");
  let message = text;
  try {
    const json = JSON.parse(text);
    message =
      json.message ||
      json.error_description ||
      json.error ||
      json.serviceErrorCode ||
      text;
  } catch {
    // keep raw text
  }
  return new LinkedInError(
    res.status,
    `LinkedIn ${res.status}: ${message || res.statusText}`,
    text
  );
}

async function forceRefresh(): Promise<string> {
  const conn = getConnection();
  if (!conn?.refreshToken) {
    throw new LinkedInError(
      401,
      "LinkedIn access token expired and no refresh token is stored. Reconnect LinkedIn in Settings.",
      ""
    );
  }
  const tokens = await refreshAccessToken(conn.refreshToken);
  saveConnection(tokens);
  return tokens.access_token;
}

export async function getValidAccessToken(): Promise<string> {
  const conn = getConnection();
  if (!conn) {
    throw new LinkedInError(
      401,
      "LinkedIn is not connected. Open Settings and connect your account.",
      ""
    );
  }
  if (conn.expiresAt > Date.now() + 60_000) return conn.accessToken;
  if (conn.refreshToken) return forceRefresh();
  throw new LinkedInError(
    401,
    "LinkedIn token expired and no refresh token is available. Reconnect LinkedIn.",
    ""
  );
}

export async function getMemberUrn(): Promise<string> {
  const conn = getConnection();
  if (conn?.memberUrn) return conn.memberUrn;
  const token = await getValidAccessToken();
  const user = await fetchUserInfo(token);
  saveConnection(
    {
      access_token: token,
      expires_in: Math.max(0, Math.floor((conn?.expiresAt || 0) / 1000 - Date.now() / 1000)),
      scope: conn?.scope || undefined
    },
    user
  );
  return `urn:li:person:${user.sub}`;
}

interface LiFetchOptions extends RequestInit {
  /** Skip the automatic 401 refresh-and-retry (used by the refresh path itself). */
  noRetry?: boolean;
}

export interface LiResponse<T = unknown> {
  res: Response;
  data: T | null;
  text: string;
}

export async function liFetch<T = unknown>(
  pathOrUrl: string,
  options: LiFetchOptions = {}
): Promise<LiResponse<T>> {
  const settings = getSettings();
  const token = await getValidAccessToken();
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : `${API_BASE}${pathOrUrl}`;

  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Linkedin-Version", settings.linkedinVersion);
  headers.set("X-Restli-Protocol-Version", "2.0.0");

  const isStreamBody =
    options.body instanceof Uint8Array ||
    options.body instanceof ArrayBuffer ||
    typeof options.body === "string" ||
    options.body == null;

  if (!headers.has("Content-Type") && options.body && !isStreamBody) {
    headers.set("Content-Type", "application/json");
  }

  const { noRetry, ...init } = options;
  let res = await fetch(url, { ...init, headers });

  if (res.status === 401 && !noRetry) {
    const fresh = await forceRefresh();
    headers.set("Authorization", `Bearer ${fresh}`);
    res = await fetch(url, { ...init, headers });
  }

  const text = await res.text();
  let data: T | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as T;
    } catch {
      data = null;
    }
  }

  return { res, data, text };
}

/** Upload raw bytes to a LinkedIn-provided upload URL. */
export async function liUpload(
  uploadUrl: string,
  bytes: Uint8Array,
  contentType: string
): Promise<void> {
  const token = await getValidAccessToken();
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": contentType
    },
    body: bytes as unknown as BodyInit
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new LinkedInError(
      res.status,
      `LinkedIn media upload failed (${res.status}): ${text || res.statusText}`,
      text
    );
  }
}
