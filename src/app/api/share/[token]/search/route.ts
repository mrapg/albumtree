import { NextRequest, NextResponse } from "next/server";
import { getAlbumRawByShareToken } from "@/lib/albums";
import { hasShareAccess } from "@/lib/auth";
import { searchMedia } from "@/lib/search";
import type { MediaType, SearchQueryInput } from "@/lib/types";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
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
  const input: SearchQueryInput = {
    q: sp.get("q") || "",
    albumId: sp.get("albumId") || album.id,
    includeSubfolders: sp.get("includeSubfolders") !== "false",
    mediaType: (sp.get("mediaType") as MediaType | "all") || "all",
    favorite: sp.get("favorite") === "true" ? true : undefined,
    dateFrom: sp.get("dateFrom") || null,
    dateTo: sp.get("dateTo") || null,
    tag: sp.get("tag") || null,
    personId: sp.get("personId") || null,
    camera: sp.get("camera") || null,
    color: sp.get("color") || null,
    orientation: (sp.get("orientation") as SearchQueryInput["orientation"]) || null,
    hasLocation: sp.get("hasLocation") === "true",
    hasFaces: sp.get("hasFaces") === "true",
    sort: (sp.get("sort") as SearchQueryInput["sort"]) || undefined,
    limit: sp.get("limit") ? Number(sp.get("limit")) : 120,
    offset: sp.get("offset") ? Number(sp.get("offset")) : 0,
  };

  const result = await searchMedia(input, {
    shareToken: token,
    strictRootAlbumId: album.id,
    enableSemantic: true,
  });

  return NextResponse.json(result);
}
