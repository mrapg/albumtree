import { NextRequest, NextResponse } from "next/server";
import { getAlbumById } from "@/lib/albums";
import { isOwnerAuthenticated } from "@/lib/auth";
import { processMediaUploadBatch } from "@/lib/upload-service";

export async function POST(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await req.formData();
  const albumId = String(formData.get("albumId") || "").trim();
  const autoAi = formData.get("autoAi") !== "false";
  const rawTags = String(formData.get("tags") || "");
  const caption = String(formData.get("caption") || "").trim();
  const files = formData.getAll("files").filter((f): f is File => f instanceof File);

  if (!albumId) {
    return NextResponse.json({ error: "Target albumId is required" }, { status: 400 });
  }
  if (!getAlbumById(albumId)) {
    return NextResponse.json({ error: "Target album not found" }, { status: 404 });
  }
  if (files.length === 0) {
    return NextResponse.json({ error: "No files uploaded" }, { status: 400 });
  }

  try {
    const result = await processMediaUploadBatch({
      albumId,
      files,
      tags: rawTags.split(","),
      caption,
      autoAi,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 502 }
    );
  }
}
