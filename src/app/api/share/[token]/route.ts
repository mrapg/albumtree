import { NextRequest, NextResponse } from "next/server";
import { buildAlbumTree, getAlbumRawByShareToken } from "@/lib/albums";
import { hasShareAccess } from "@/lib/auth";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const album = getAlbumRawByShareToken(token);
  if (!album) {
    return NextResponse.json({ error: "Shared album not found or disabled" }, { status: 404 });
  }

  if (album.share_expires_at && new Date(album.share_expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "This share link has expired" }, { status: 410 });
  }

  const requiresPasscode = Boolean(album.share_passcode_hash);
  const unlocked = !requiresPasscode || hasShareAccess(req, token, album.id);

  if (!unlocked) {
    return NextResponse.json({
      locked: true,
      album: {
        name: album.name,
        description: album.description,
        eventDate: album.event_date,
      },
    });
  }

  const { tree, flat } = buildAlbumTree({
    rootAlbumId: album.id,
    shareToken: token,
  });

  return NextResponse.json({
    locked: false,
    allowDownload: Boolean(album.share_allow_download),
    allowUpload: Boolean(album.share_allow_upload),
    rootAlbumId: album.id,
    tree,
    flat,
  });
}
