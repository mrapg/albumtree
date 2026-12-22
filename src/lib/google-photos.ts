import {
  decryptSecret,
  encryptSecret,
  getConfiguredStorageMode,
  getGoogleClientId,
  getGoogleClientSecret,
  getGoogleRedirectUri,
  GOOGLE_PHOTOS_SCOPES,
  isGoogleOAuthConfigured,
} from "./config";
import { getDb } from "./db";
import type { StorageProvider } from "./types";

const OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const PHOTOS_API_BASE = "https://photoslibrary.googleapis.com/v1";

// Google states baseUrl lasts ~60 min; refresh proactively at 40 min.
const BASE_URL_TTL_MS = 40 * 60 * 1000;

interface GoogleAccountRow {
  id: string;
  email: string | null;
  name: string | null;
  picture: string | null;
  access_token_enc: string;
  refresh_token_enc: string | null;
  expires_at: number;
  scopes: string;
  root_album_id: string | null;
  root_album_title: string | null;
  created_at: string;
  updated_at: string;
}

export function getConnectedGoogleAccount(): GoogleAccountRow | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM google_accounts ORDER BY updated_at DESC LIMIT 1")
    .get() as GoogleAccountRow | undefined;
  return row ?? null;
}

export function resolveActiveStorageProvider(): StorageProvider {
  const mode = getConfiguredStorageMode();
  if (mode === "local") return "local";
  const account = getConnectedGoogleAccount();
  if (mode === "google-photos") {
    return account ? "google-photos" : "local";
  }
  return account ? "google-photos" : "local";
}

export function buildGoogleAuthUrl(state: string): string {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error("GOOGLE_CLIENT_ID is not configured");
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getGoogleRedirectUri(),
    response_type: "code",
    scope: GOOGLE_PHOTOS_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${OAUTH_AUTH_URL}?${params.toString()}`;
}

export async function exchangeGoogleCode(code: string): Promise<GoogleAccountRow> {
  const clientId = getGoogleClientId();
  const clientSecret = getGoogleClientSecret();
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth credentials are missing");
  }

  const res = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: getGoogleRedirectUri(),
      grant_type: "authorization_code",
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google token exchange failed (${res.status}): ${text}`);
  }

  const tokens = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };

  // Fetch user identity
  let email: string | null = null;
  let name: string | null = null;
  let picture: string | null = null;
  try {
    const uRes = await fetch(USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (uRes.ok) {
      const info = (await uRes.json()) as {
        email?: string;
        name?: string;
        picture?: string;
      };
      email = info.email ?? null;
      name = info.name ?? null;
      picture = info.picture ?? null;
    }
  } catch {
    // non-fatal
  }

  const db = getDb();
  const existing = getConnectedGoogleAccount();
  const now = new Date().toISOString();
  const expiresAt = Date.now() + (tokens.expires_in - 60) * 1000;
  const id = existing?.id || "primary";
  const refreshEnc = tokens.refresh_token
    ? encryptSecret(tokens.refresh_token)
    : existing?.refresh_token_enc ?? null;

  db.prepare(
    `INSERT INTO google_accounts (
      id, email, name, picture, access_token_enc, refresh_token_enc,
      expires_at, scopes, root_album_id, root_album_title, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      email = excluded.email,
      name = excluded.name,
      picture = excluded.picture,
      access_token_enc = excluded.access_token_enc,
      refresh_token_enc = COALESCE(excluded.refresh_token_enc, google_accounts.refresh_token_enc),
      expires_at = excluded.expires_at,
      scopes = excluded.scopes,
      updated_at = excluded.updated_at`
  ).run(
    id,
    email,
    name,
    picture,
    encryptSecret(tokens.access_token),
    refreshEnc,
    expiresAt,
    tokens.scope || GOOGLE_PHOTOS_SCOPES.join(" "),
    existing?.root_album_id ?? null,
    existing?.root_album_title ?? null,
    existing?.created_at ?? now,
    now
  );

  return getConnectedGoogleAccount()!;
}

export function disconnectGoogleAccount(): void {
  const db = getDb();
  db.prepare("DELETE FROM google_accounts").run();
}

export async function getValidGoogleAccessToken(): Promise<string> {
  if (!isGoogleOAuthConfigured()) {
    throw new Error("Google OAuth is not configured in environment variables");
  }
  const account = getConnectedGoogleAccount();
  if (!account) {
    throw new Error("No Google Photos account is connected");
  }

  if (account.expires_at > Date.now() + 60_000) {
    return decryptSecret(account.access_token_enc);
  }

  if (!account.refresh_token_enc) {
    throw new Error("Google Photos refresh token missing; please reconnect Google Photos");
  }

  const refreshToken = decryptSecret(account.refresh_token_enc);
  const clientId = getGoogleClientId();
  const clientSecret = getGoogleClientSecret();
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth credentials are missing");
  }
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to refresh Google access token (${res.status}): ${text}`);
  }

  const tokens = (await res.json()) as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
  };
  const db = getDb();
  const expiresAt = Date.now() + (tokens.expires_in - 60) * 1000;
  db.prepare(
    `UPDATE google_accounts
     SET access_token_enc = ?,
         refresh_token_enc = COALESCE(?, refresh_token_enc),
         expires_at = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(
    encryptSecret(tokens.access_token),
    tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
    expiresAt,
    new Date().toISOString(),
    account.id
  );

  return tokens.access_token;
}

export async function createGoogleAlbum(title: string): Promise<{ id: string; title: string }> {
  const token = await getValidGoogleAccessToken();
  const res = await fetch(`${PHOTOS_API_BASE}/albums`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ album: { title } }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Google Photos album creation failed (${res.status}): ${text}`);
  }
  return (await res.json()) as { id: string; title: string };
}

export async function ensureGoogleAlbumForEvent(albumId: string, displayTitle: string): Promise<string> {
  const db = getDb();
  const row = db
    .prepare("SELECT google_album_id FROM albums WHERE id = ?")
    .get(albumId) as { google_album_id: string | null } | undefined;

  if (row?.google_album_id) {
    return row.google_album_id;
  }

  const created = await createGoogleAlbum(`AlbumTree · ${displayTitle}`);
  db.prepare("UPDATE albums SET google_album_id = ?, updated_at = ? WHERE id = ?").run(
    created.id,
    new Date().toISOString(),
    albumId
  );

  // Also record root album hint on the account for display
  const account = getConnectedGoogleAccount();
  if (account && !account.root_album_id) {
    db.prepare(
      "UPDATE google_accounts SET root_album_id = ?, root_album_title = ?, updated_at = ? WHERE id = ?"
    ).run(created.id, created.title, new Date().toISOString(), account.id);
  }

  return created.id;
}

export interface GoogleUploadedItem {
  id: string;
  baseUrl: string;
  productUrl?: string;
  mimeType: string;
  filename: string;
  mediaMetadata?: {
    creationTime?: string;
    width?: string;
    height?: string;
  };
}

export async function uploadMediaToGooglePhotos(params: {
  bytes: Buffer;
  filename: string;
  mimeType: string;
  description?: string;
  googleAlbumId?: string;
}): Promise<GoogleUploadedItem> {
  const token = await getValidGoogleAccessToken();

  // Step 1: upload raw bytes to obtain a temporary uploadToken
  const uploadRes = await fetch(`${PHOTOS_API_BASE}/uploads`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/octet-stream",
      "X-Goog-Upload-Content-Type": params.mimeType,
      "X-Goog-Upload-Protocol": "raw",
    },
    body: new Uint8Array(params.bytes),
  });

  if (!uploadRes.ok) {
    const text = await uploadRes.text();
    throw new Error(`Google Photos byte upload failed (${uploadRes.status}): ${text}`);
  }
  const uploadToken = await uploadRes.text();

  // Step 2: commit uploadToken into a permanent Google Photos media item
  const createBody: Record<string, unknown> = {
    newMediaItems: [
      {
        description: (params.description || "").slice(0, 1000),
        simpleMediaItem: {
          uploadToken,
          fileName: params.filename,
        },
      },
    ],
  };
  if (params.googleAlbumId) {
    createBody.albumId = params.googleAlbumId;
  }

  const createRes = await fetch(`${PHOTOS_API_BASE}/mediaItems:batchCreate`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(createBody),
  });

  if (!createRes.ok) {
    const text = await createRes.text();
    throw new Error(`Google Photos batchCreate failed (${createRes.status}): ${text}`);
  }

  const created = (await createRes.json()) as {
    newMediaItemResults?: Array<{
      status?: { code?: number; message?: string };
      mediaItem?: GoogleUploadedItem;
    }>;
  };
  const first = created.newMediaItemResults?.[0];
  if (!first?.mediaItem) {
    throw new Error(
      `Google Photos media creation failed: ${first?.status?.message || "Unknown error"}`
    );
  }
  return first.mediaItem;
}

export async function refreshGoogleBaseUrls(googleMediaIds: string[]): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(googleMediaIds.filter(Boolean)));
  const result = new Map<string, string>();
  if (uniqueIds.length === 0) return result;

  const token = await getValidGoogleAccessToken();
  const db = getDb();
  const expiresAt = Date.now() + BASE_URL_TTL_MS;

  // Google Photos batchGet accepts up to 50 IDs per request
  for (let i = 0; i < uniqueIds.length; i += 50) {
    const chunk = uniqueIds.slice(i, i + 50);
    const params = new URLSearchParams();
    for (const id of chunk) params.append("mediaItemIds", id);

    const res = await fetch(`${PHOTOS_API_BASE}/mediaItems:batchGet?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Google Photos batchGet failed (${res.status}): ${text}`);
    }

    const data = (await res.json()) as {
      mediaItemResults?: Array<{
        mediaItem?: { id: string; baseUrl: string };
      }>;
    };

    const stmt = db.prepare(
      `UPDATE media_items
       SET google_base_url = ?, google_base_url_expires_at = ?
       WHERE google_media_item_id = ?`
    );

    for (const entry of data.mediaItemResults || []) {
      if (entry.mediaItem?.id && entry.mediaItem?.baseUrl) {
        result.set(entry.mediaItem.id, entry.mediaItem.baseUrl);
        stmt.run(entry.mediaItem.baseUrl, expiresAt, entry.mediaItem.id);
      }
    }
  }

  return result;
}

export async function getFreshGoogleBaseUrl(mediaRow: {
  id: string;
  google_media_item_id: string;
  google_base_url: string | null;
  google_base_url_expires_at: number | null;
}): Promise<string> {
  if (
    mediaRow.google_base_url &&
    mediaRow.google_base_url_expires_at &&
    mediaRow.google_base_url_expires_at > Date.now() + 60_000
  ) {
    return mediaRow.google_base_url;
  }
  const map = await refreshGoogleBaseUrls([mediaRow.google_media_item_id]);
  const url = map.get(mediaRow.google_media_item_id);
  if (!url) {
    throw new Error("Could not refresh Google Photos media URL");
  }
  return url;
}

export async function fetchGoogleMediaBytes(params: {
  baseUrl: string;
  mediaType: "photo" | "video";
  size: "thumb" | "preview" | "full";
}): Promise<Response> {
  let suffix = "=w1600";
  if (params.mediaType === "video") {
    suffix = params.size === "thumb" ? "=w600-h600-c" : params.size === "preview" ? "=dv" : "=dv";
  } else {
    if (params.size === "thumb") suffix = "=w640-h640";
    else if (params.size === "preview") suffix = "=w1800";
    else suffix = "=d";
  }
  return fetch(`${params.baseUrl}${suffix}`);
}
