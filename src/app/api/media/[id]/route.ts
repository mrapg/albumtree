import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAlbumById } from "@/lib/albums";
import { isOwnerAuthenticated } from "@/lib/auth";
import { getDb, syncMediaFts } from "@/lib/db";
import { deleteMediaFileRecords, setMediaTags } from "@/lib/media-service";
import { getMediaItemById } from "@/lib/search";

const patchSchema = z.object({
  albumId: z.string().optional(),
  caption: z.string().max(2000).optional(),
  locationName: z.string().max(240).nullable().optional(),
  takenAt: z.string().nullable().optional(),
  favorite: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const item = getMediaItemById(id);
  if (!item) return NextResponse.json({ error: "Media not found" }, { status: 404 });
  return NextResponse.json({ item });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const existing = getMediaItemById(id);
  if (!existing) return NextResponse.json({ error: "Media not found" }, { status: 404 });

  const raw = await req.json();
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload" },
      { status: 400 }
    );
  }

  const patch = parsed.data;
  if (patch.albumId && !getAlbumById(patch.albumId)) {
    return NextResponse.json({ error: "Target album not found" }, { status: 404 });
  }

  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE media_items SET
      album_id = COALESCE(?, album_id),
      caption = COALESCE(?, caption),
      location_name = CASE WHEN ? THEN ? ELSE location_name END,
      taken_at = CASE WHEN ? THEN ? ELSE taken_at END,
      favorite = COALESCE(?, favorite),
      updated_at = ?
     WHERE id = ?`
  ).run(
    patch.albumId ?? null,
    patch.caption ?? null,
    patch.locationName !== undefined ? 1 : 0,
    patch.locationName ?? null,
    patch.takenAt !== undefined ? 1 : 0,
    patch.takenAt ?? null,
    patch.favorite !== undefined ? (patch.favorite ? 1 : 0) : null,
    now,
    id
  );

  if (patch.tags !== undefined) {
    setMediaTags(id, patch.tags, "manual");
  } else {
    syncMediaFts(id);
  }

  return NextResponse.json({ item: getMediaItemById(id) });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const existing = getMediaItemById(id);
  if (!existing) return NextResponse.json({ error: "Media not found" }, { status: 404 });
  deleteMediaFileRecords([id]);
  return NextResponse.json({ ok: true });
}
