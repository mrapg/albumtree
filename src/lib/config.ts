import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

let runtimeSettingsDb: DatabaseSync | null = null;
function getRuntimeSetting(key: string): string | null {
  try {
    if (!runtimeSettingsDb) {
      runtimeSettingsDb = new DatabaseSync(getDbPath());
      runtimeSettingsDb.exec(
        "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)"
      );
    }
    const row = runtimeSettingsDb
      .prepare("SELECT value FROM settings WHERE key = ?")
      .get(key) as { value: string } | undefined;
    if (!row?.value) return null;
    if (row.value.startsWith("enc:")) {
      return decryptSecret(row.value.slice(4));
    }
    return row.value;
  } catch {
    return null;
  }
}

export const GOOGLE_PHOTOS_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/photoslibrary.appendonly",
  "https://www.googleapis.com/auth/photoslibrary.readonly.appcreateddata",
  "https://www.googleapis.com/auth/photoslibrary.edit.appcreateddata",
] as const;

export function getAppUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function getDataDir(): string {
  const configured = process.env.DATA_DIR || "./data";
  const resolved = path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

export function getLocalMediaDir(): string {
  const dir = path.join(getDataDir(), "media");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getThumbsDir(): string {
  const dir = path.join(getDataDir(), "thumbs");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getDbPath(): string {
  return path.join(getDataDir(), "albumtree.sqlite");
}

export function getConfiguredStorageMode(): "auto" | "google-photos" | "local" {
  const raw = (process.env.STORAGE_MODE || "auto").toLowerCase();
  if (raw === "google-photos" || raw === "local") return raw;
  return "auto";
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(getGoogleClientId() && getGoogleClientSecret());
}

export function getGoogleClientId(): string | null {
  return process.env.GOOGLE_CLIENT_ID?.trim() || getRuntimeSetting("google_client_id");
}

export function getGoogleClientSecret(): string | null {
  return process.env.GOOGLE_CLIENT_SECRET?.trim() || getRuntimeSetting("google_client_secret");
}

export function getGoogleRedirectUri(): string {
  return (
    process.env.GOOGLE_REDIRECT_URI ||
    `${getAppUrl()}/api/auth/google/callback`
  );
}

export function isGeminiConfigured(): boolean {
  return Boolean(getGeminiApiKey());
}

export function getGeminiApiKey(): string | null {
  return process.env.GEMINI_API_KEY?.trim() || getRuntimeSetting("gemini_api_key");
}

export function getGeminiVisionModel(): string {
  return process.env.GEMINI_VISION_MODEL?.trim() || "gemini-2.5-flash";
}

export function getGeminiEmbeddingModel(): string {
  return process.env.GEMINI_EMBEDDING_MODEL?.trim() || "text-embedding-004";
}

export function getOwnerPassword(): string | null {
  const pw = process.env.OWNER_PASSWORD?.trim();
  return pw ? pw : null;
}

let cachedSecret: Buffer | null = null;

function getSecretKey(): Buffer {
  if (cachedSecret) return cachedSecret;
  const envSecret = process.env.APP_SECRET?.trim();
  if (envSecret && envSecret !== "change-me-to-a-long-random-secret") {
    cachedSecret = crypto.createHash("sha256").update(envSecret).digest();
    return cachedSecret;
  }
  const secretFile = path.join(getDataDir(), ".app-secret");
  if (fs.existsSync(secretFile)) {
    const raw = fs.readFileSync(secretFile, "utf8").trim();
    cachedSecret = crypto.createHash("sha256").update(raw).digest();
    return cachedSecret;
  }
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  cachedSecret = crypto.createHash("sha256").update(generated).digest();
  return cachedSecret;
}

export function encryptSecret(plaintext: string): string {
  const key = getSecretKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split(".");
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Invalid encrypted secret payload");
  }
  const key = getSecretKey();
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(passcode, salt, 32).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPasscode(passcode: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(passcode, salt, 32);
  const expected = Buffer.from(hash, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signToken(payload: Record<string, unknown>, maxAgeSeconds = 60 * 60 * 24 * 7): string {
  const exp = Math.floor(Date.now() / 1000) + maxAgeSeconds;
  const data = Buffer.from(JSON.stringify({ ...payload, exp }), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecretKey())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

export function verifyToken(token: string | undefined | null): Record<string, unknown> | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto
    .createHmac("sha256", getSecretKey())
    .update(data)
    .digest();
  const actual = Buffer.from(sig, "base64url");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as Record<string, unknown>;
    if (typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createId(prefix = ""): string {
  const raw = crypto.randomBytes(9).toString("base64url").replace(/[-_]/g, "").slice(0, 12);
  return prefix ? `${prefix}_${raw}` : raw;
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "album"
  );
}
