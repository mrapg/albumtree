import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerAuthenticated } from "@/lib/auth";
import { encryptSecret } from "@/lib/config";
import { setSetting } from "@/lib/db";

const setupSchema = z.object({
  googleClientId: z.string().trim().optional(),
  googleClientSecret: z.string().trim().optional(),
  geminiApiKey: z.string().trim().optional(),
});

export async function POST(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = setupSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid setup payload" }, { status: 400 });
  }

  const { googleClientId, googleClientSecret, geminiApiKey } = parsed.data;
  if (googleClientId) {
    setSetting("google_client_id", `enc:${encryptSecret(googleClientId)}`);
  }
  if (googleClientSecret) {
    setSetting("google_client_secret", `enc:${encryptSecret(googleClientSecret)}`);
  }
  if (geminiApiKey) {
    setSetting("gemini_api_key", `enc:${encryptSecret(geminiApiKey)}`);
  }

  return NextResponse.json({ ok: true });
}
