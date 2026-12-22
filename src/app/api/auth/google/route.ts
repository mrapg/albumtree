import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isGoogleOAuthConfigured } from "@/lib/config";
import { buildGoogleAuthUrl } from "@/lib/google-photos";

export async function GET() {
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local first.",
      },
      { status: 400 }
    );
  }

  const state = crypto.randomBytes(16).toString("base64url");
  const authUrl = buildGoogleAuthUrl(state);
  const res = NextResponse.redirect(authUrl);
  res.cookies.set("albumtree_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
