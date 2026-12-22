import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteAlbum,
  getAlbumById,
  getAlbumPath,
  getSubtreeAlbumIds,
  updateAlbum,
} from "@/lib/albums";
import { isOwnerAuthenticated } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { deleteMediaFileRecords } from "@/lib/media-service";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(1000).optional(),
  eventDate: z.string().nullable().optional(),
  parentId: z.string().nullable().optional(),
  coverMediaId: z.string().nullable().optional(),
  isPublic: z.boolean().optional(),
  shareAllowDownload: z.boolean().optional(),
  shareAllowUpload: z.boolean().optional(),
  sharePasscode: z.string().nullable().optional(),
  shareExpiresAt: z.string().nullable().optional(),
  regenerateShareToken: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const album = getAlbumById(id);
  if (!album) {
    return NextResponse.json({ error: "Album not found" }, { status: 404 });
  }
  return NextResponse.json({ album, path: getAlbumPath(id) });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  try {
    const raw = await req.json();
    const parsed = updateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid update payload" },
        { status: 400 }
      );
    }
    const album = updateAlbum(id, parsed.data);
    return NextResponse.json({ album, path: getAlbumPath(id) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update album" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const album = getAlbumById(id);
  if (!album) {
    return NextResponse.json({ error: "Album not found" }, { status: 404 });
  }

  // Clean up any local files/thumbnails inside subtree before cascade delete
  const db = getDb();
  const ids = getSubtreeAlbumIds(id);
  const placeholders = ids.map(() => "?").join(",");
  const mediaRows = db
    .prepare(`SELECT id FROM media_items WHERE album_id IN (${placeholders})`)
    .all(...ids) as Array<{ id: string }>;
  deleteMediaFileRecords(mediaRows.map((m) => m.id));

  const res = deleteAlbum(id);
  return NextResponse.json({ ok: true, ...res });
}
