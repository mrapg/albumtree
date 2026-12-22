import { NextRequest, NextResponse } from "next/server";
import { isOwnerAuthenticated } from "@/lib/auth";
import { disconnectGoogleAccount } from "@/lib/google-photos";

export async function POST(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  disconnectGoogleAccount();
  return NextResponse.json({ ok: true });
}
