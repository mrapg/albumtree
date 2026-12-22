import { NextRequest, NextResponse } from "next/server";
import { getAlbumRawByShareToken } from "@/lib/albums";
import { createShareAccessToken, SHARE_COOKIE_PREFIX } from "@/lib/auth";
import { verifyPasscode } from "@/lib/config";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const album = getAlbumRawByShareToken(token);
  if (!album) {
    return NextResponse.json({ error: "Shared album not found" }, { status: 404 });
  }
  if (!album.share_passcode_hash) {
    return NextResponse.json({ ok: true });
  }

  const body = (await req.json().catch(() => ({}))) as { passcode?: string };
  if (!body.passcode || !verifyPasscode(body.passcode.trim(), album.share_passcode_hash)) {
    return NextResponse.json({ error: "Incorrect passcode" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(`${SHARE_COOKIE_PREFIX}${token}`, createShareAccessToken(album.id, token), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 3,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
