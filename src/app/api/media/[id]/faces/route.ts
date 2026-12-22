import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerAuthenticated } from "@/lib/auth";
import { createId } from "@/lib/config";
import { getDb, syncMediaFts } from "@/lib/db";
import { getMediaItemById } from "@/lib/search";

const addFaceSchema = z.object({
  personName: z.string().trim().min(1).max(80).optional(),
  personId: z.string().optional(),
  boxX: z.number().min(0).max(1).default(0.35),
  boxY: z.number().min(0).max(1).default(0.25),
  boxW: z.number().min(0.02).max(1).default(0.2),
  boxH: z.number().min(0.02).max(1).default(0.25),
  descriptor: z.array(z.number()).optional(),
  confidence: z.number().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: mediaId } = await context.params;
  const media = getMediaItemById(mediaId);
  if (!media) return NextResponse.json({ error: "Media not found" }, { status: 404 });

  const parsed = addFaceSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid face tag payload" },
      { status: 400 }
    );
  }

  const db = getDb();
  const now = new Date().toISOString();
  let personId = parsed.data.personId || null;

  if (!personId && parsed.data.personName) {
    const existing = db
      .prepare("SELECT id FROM people WHERE LOWER(name) = ?")
      .get(parsed.data.personName.toLowerCase()) as { id: string } | undefined;
    if (existing) {
      personId = existing.id;
    } else {
      personId = createId("per");
      db.prepare(
        "INSERT INTO people (id, name, avatar_media_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
      ).run(personId, parsed.data.personName, mediaId, now, now);
    }
  }

  if (personId) {
    db.prepare(
      "UPDATE people SET avatar_media_id = COALESCE(avatar_media_id, ?), updated_at = ? WHERE id = ?"
    ).run(mediaId, now, personId);
  }

  const faceId = createId("face");
  db.prepare(
    `INSERT INTO face_detections (
      id, media_id, person_id, box_x, box_y, box_w, box_h, descriptor_json, confidence, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    faceId,
    mediaId,
    personId,
    parsed.data.boxX,
    parsed.data.boxY,
    parsed.data.boxW,
    parsed.data.boxH,
    parsed.data.descriptor ? JSON.stringify(parsed.data.descriptor) : null,
    parsed.data.confidence ?? 1.0,
    now
  );

  syncMediaFts(mediaId);
  return NextResponse.json({ item: getMediaItemById(mediaId) }, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id: mediaId } = await context.params;
  const { searchParams } = new URL(req.url);
  const faceId = searchParams.get("faceId");
  const personId = searchParams.get("personId");

  const db = getDb();
  if (faceId) {
    db.prepare("DELETE FROM face_detections WHERE id = ? AND media_id = ?").run(faceId, mediaId);
  } else if (personId) {
    db.prepare("DELETE FROM face_detections WHERE person_id = ? AND media_id = ?").run(
      personId,
      mediaId
    );
  }
  syncMediaFts(mediaId);
  return NextResponse.json({ item: getMediaItemById(mediaId) });
}
