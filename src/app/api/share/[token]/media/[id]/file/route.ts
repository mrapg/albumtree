import { NextRequest, NextResponse } from "next/server";
import { getAlbumRawByShareToken, getSubtreeAlbumIds } from "@/lib/albums";
import { hasShareAccess } from "@/lib/auth";
import { serveMediaResponse } from "@/lib/media-service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string; id: string }> }
) {
  const { token, id } = await context.params;
  const album = getAlbumRawByShareToken(token);
  if (!album) {
    return NextResponse.json({ error: "Shared album not found" }, { status: 404 });
  }
  if (album.share_expires_at && new Date(album.share_expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "Share link expired" }, { status: 410 });
  }
  if (album.share_passcode_hash && !hasShareAccess(req, token, album.id)) {
    return NextResponse.json({ error: "Passcode required" }, { status: 401 });
  }

  const sp = new URL(req.url).searchParams;
  const rawSize = sp.get("size");
  const size = rawSize === "full" ? "full" : rawSize === "preview" ? "preview" : "thumb";
  const download = sp.get("download") === "1";

  if (download && !album.share_allow_download) {
    return NextResponse.json({ error: "Downloads are disabled for this album" }, { status: 403 });
  }

  const allowedAlbumIds = getSubtreeAlbumIds(album.id);
  return serveMediaResponse({
    mediaId: id,
    size,
    download,
    allowedAlbumIds,
  });
}
