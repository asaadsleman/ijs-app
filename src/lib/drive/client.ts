// src/lib/drive/client.ts
import { google, type drive_v3 } from "googleapis";

let cached: drive_v3.Drive | null = null;
let cachedAuth: InstanceType<typeof google.auth.OAuth2> | null = null;

function getOAuthClient() {
  if (cachedAuth) return cachedAuth;

  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Missing Google OAuth env vars: GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REFRESH_TOKEN"
    );
  }

  const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
  oauth2.setCredentials({ refresh_token: refreshToken });
  cachedAuth = oauth2;
  return oauth2;
}

/**
 * Short-lived access token for raw Drive HTTP calls (resumable uploads).
 * Server-only — never send this to the browser.
 */
export async function getDriveAccessToken(): Promise<string> {
  const { token } = await getOAuthClient().getAccessToken();
  if (!token) throw new Error("Could not obtain a Google access token");
  return token;
}

/**
 * Returns a Drive v3 client authenticated as the bootstrap Gmail via OAuth.
 * The refresh token is long-lived; googleapis handles access-token refresh
 * transparently on each call.
 *
 * Server-only. Do NOT import from client components.
 */
export function getDriveClient(): drive_v3.Drive {
  if (cached) return cached;
  cached = google.drive({ version: "v3", auth: getOAuthClient() });
  return cached;
}

export function getRootFolderId(): string {
  const rootId = process.env.GOOGLE_ROOT_FOLDER_ID;
  if (!rootId) throw new Error("Missing env var: GOOGLE_ROOT_FOLDER_ID");
  return rootId;
}