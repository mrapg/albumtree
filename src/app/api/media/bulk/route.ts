import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAlbumById } from "@/lib/albums";
import { isOwnerAuthenticated } from "@/lib/auth";
import { getDb, syncMediaFts } from "@/lib/db";
import { deleteMediaFileRecords, setMediaTags } from "@/lib/media-service";

const bulkSchema = z.object({
  action: z.enum(["move", "delete", "favorite", "unfavorite", "addTags"]),
  mediaIds: z.array(z.string()).min(1).max(500),
  targetAlbumId: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export async function POST(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = bulkSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid bulk request" },
      { status: 400 }
    );
  }

  const { action, mediaIds, targetAlbumId, tags } = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();

  if (action === "delete") {
    deleteMediaFileRecords(mediaIds);
    return NextResponse.json({ ok: true, count: mediaIds.length });
  }

  if (action === "move") {
    if (!targetAlbumId || !getAlbumById(targetAlbumId)) {
      return NextResponse.json({ error: "Valid targetAlbumId is required" }, { status: 400 });
    }
    const stmt = db.prepare("UPDATE media_items SET album_id = ?, updated_at = ? WHERE id = ?");
    for (const id of mediaIds) {
      stmt.run(targetAlbumId, now, id);
      syncMediaFts(id);
    }
    return NextResponse.json({ ok: true, count: mediaIds.length });
  }

  if (action === "favorite" || action === "unfavorite") {
    const val = action === "favorite" ? 1 : 0;
    const stmt = db.prepare("UPDATE media_items SET favorite = ?, updated_at = ? WHERE id = ?");
    for (const id of mediaIds) {
      stmt.run(val, now, id);
    }
    return NextResponse.json({ ok: true, count: mediaIds.length });
  }

  if (action === "addTags") {
    if (!tags || tags.length === 0) {
      return NextResponse.json({ error: "At least one tag is required" }, { status: 400 });
    }
    for (const id of mediaIds) {
      const current = db
        .prepare(
          `SELECT t.name FROM tags t
           INNER JOIN media_tags mt ON mt.tag_id = t.id
           WHERE mt.media_id = ? AND mt.source = 'manual'`
        )
        .all(id) as Array<{ name: string }>;
      setMediaTags(
        id,
        [...current.map((c) => c.name), ...tags],
        "manual"
      );
    }
    return NextResponse.json({ ok: true, count: mediaIds.length });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
