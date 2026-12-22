import { NextRequest } from "next/server";
import { getOwnerPassword, signToken, verifyToken } from "./config";

export const OWNER_COOKIE_NAME = "albumtree_owner";
export const SHARE_COOKIE_PREFIX = "albumtree_share_";

export function isOwnerAuthRequired(): boolean {
  return Boolean(getOwnerPassword());
}

export function isOwnerAuthenticated(req: NextRequest): boolean {
  if (!isOwnerAuthRequired()) return true;
  const cookie = req.cookies.get(OWNER_COOKIE_NAME)?.value;
  const payload = verifyToken(cookie);
  return payload?.role === "owner";
}

export function createOwnerSessionToken(): string {
  return signToken({ role: "owner" }, 60 * 60 * 24 * 14);
}

export function createShareAccessToken(albumId: string, shareToken: string): string {
  return signToken({ role: "share", albumId, shareToken }, 60 * 60 * 24 * 3);
}

export function hasShareAccess(req: NextRequest, shareToken: string, albumId: string): boolean {
  const cookie = req.cookies.get(`${SHARE_COOKIE_PREFIX}${shareToken}`)?.value;
  const payload = verifyToken(cookie);
  return payload?.role === "share" && payload?.shareToken === shareToken && payload?.albumId === albumId;
}
