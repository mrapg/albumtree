import { NextRequest, NextResponse } from "next/server";
import { isOwnerAuthenticated } from "@/lib/auth";
import { serveMediaResponse } from "@/lib/media-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const rawSize = searchParams.get("size");
  const size = rawSize === "full" ? "full" : rawSize === "preview" ? "preview" : "thumb";
  const download = searchParams.get("download") === "1";

  return serveMediaResponse({ mediaId: id, size, download });
}
