import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAlbumRawByShareToken, getSubtreeAlbumIds } from "@/lib/albums";
import { hasShareAccess, isOwnerAuthenticated } from "@/lib/auth";
import { findPhotosByFaceDescriptor } from "@/lib/search";

const faceSearchSchema = z.object({
  descriptor: z.array(z.number()).min(16).max(1024),
  albumId: z.string().nullable().optional(),
  shareToken: z.string().nullable().optional(),
  threshold: z.number().min(0.2).max(1.2).optional(),
});

export async function POST(req: NextRequest) {
  const parsed = faceSearchSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a valid face embedding vector (16–1024 floats)." },
      { status: 400 }
    );
  }

  let albumIds: string[] | null = null;
  let shareToken: string | null = null;
  let rootAlbumId: string | null = null;

  if (parsed.data.shareToken) {
    const album = getAlbumRawByShareToken(parsed.data.shareToken);
    if (!album) return NextResponse.json({ error: "Share not found" }, { status: 404 });
    if (album.share_passcode_hash && !hasShareAccess(req, parsed.data.shareToken, album.id)) {
      return NextResponse.json({ error: "Passcode required" }, { status: 401 });
    }
    shareToken = parsed.data.shareToken;
    rootAlbumId = album.id;
    albumIds = getSubtreeAlbumIds(album.id);
  } else {
    if (!isOwnerAuthenticated(req)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (parsed.data.albumId) {
      albumIds = getSubtreeAlbumIds(parsed.data.albumId);
    }
  }

  const items = findPhotosByFaceDescriptor({
    descriptor: parsed.data.descriptor,
    albumIds,
    threshold: parsed.data.threshold,
    shareToken,
    rootAlbumId,
  });

  return NextResponse.json({ items, total: items.length });
}
