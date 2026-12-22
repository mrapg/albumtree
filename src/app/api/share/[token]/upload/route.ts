import { NextRequest, NextResponse } from "next/server";
import { getAlbumRawByShareToken, isAlbumInsideSubtree } from "@/lib/albums";
import { hasShareAccess } from "@/lib/auth";
import { processMediaUploadBatch } from "@/lib/upload-service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const rootAlbum = getAlbumRawByShareToken(token);
  if (!rootAlbum) {
    return NextResponse.json({ error: "Shared album not found" }, { status: 404 });
  }
  if (rootAlbum.share_expires_at && new Date(rootAlbum.share_expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "Share link expired" }, { status: 410 });
  }
  if (rootAlbum.share_passcode_hash && !hasShareAccess(req, token, rootAlbum.id)) {
    return NextResponse.json({ error: "Passcode required" }, { status: 401 });
  }
  if (!rootAlbum.share_allow_upload) {
    return NextResponse.json(
      { error: "Guest uploads are not enabled for this shared album" },
      { status: 403 }
    );
  }

  const formData = await req.formData();
  const targetAlbumId = String(formData.get("albumId") || rootAlbum.id).trim();
  const rawTags = String(formData.get("tags") || "");
  const caption = String(formData.get("caption") || "").trim();
  const files = formData.getAll("files").filter((f): f is File => f instanceof File);

  if (!isAlbumInsideSubtree(targetAlbumId, rootAlbum.id)) {
    return NextResponse.json({ error: "Invalid target subfolder" }, { status: 403 });
  }
  if (files.length === 0) {
    return NextResponse.json({ error: "No files uploaded" }, { status: 400 });
  }

  try {
    const result = await processMediaUploadBatch({
      albumId: targetAlbumId,
      files,
      tags: rawTags.split(","),
      caption,
      autoAi: true,
      shareToken: token,
      strictRootAlbumId: rootAlbum.id,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 502 }
    );
  }
}
