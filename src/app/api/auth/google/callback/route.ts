import { NextRequest, NextResponse } from "next/server";
import { getAppUrl } from "@/lib/config";
import { exchangeGoogleCode } from "@/lib/google-photos";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");
  const appUrl = getAppUrl();

  if (error) {
    return NextResponse.redirect(`${appUrl}/?google=error&message=${encodeURIComponent(error)}`);
  }

  const savedState = req.cookies.get("albumtree_oauth_state")?.value;
  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(
      `${appUrl}/?google=error&message=${encodeURIComponent("Invalid OAuth state")}`
    );
  }

  try {
    await exchangeGoogleCode(code);
    const res = NextResponse.redirect(`${appUrl}/?google=connected`);
    res.cookies.delete("albumtree_oauth_state");
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "OAuth exchange failed";
    return NextResponse.redirect(`${appUrl}/?google=error&message=${encodeURIComponent(msg)}`);
  }
}
