import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  createOwnerSessionToken,
  isOwnerAuthenticated,
  isOwnerAuthRequired,
  OWNER_COOKIE_NAME,
} from "@/lib/auth";
import { getOwnerPassword } from "@/lib/config";

export async function GET(req: NextRequest) {
  return NextResponse.json({
    required: isOwnerAuthRequired(),
    authenticated: isOwnerAuthenticated(req),
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    action?: "login" | "logout";
    password?: string;
  };

  if (body.action === "logout") {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(OWNER_COOKIE_NAME);
    return res;
  }

  const expected = getOwnerPassword();
  if (!expected) {
    return NextResponse.json({ ok: true, required: false });
  }

  const supplied = body.password || "";
  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(expected, "utf8");
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!match) {
    return NextResponse.json({ error: "Incorrect password" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true, authenticated: true });
  res.cookies.set(OWNER_COOKIE_NAME, createOwnerSessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
