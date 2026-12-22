import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerAuthenticated } from "@/lib/auth";
import { createId } from "@/lib/config";
import { getDb } from "@/lib/db";
import type { PersonSummary } from "@/lib/types";

export async function GET(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.id, p.name, p.avatar_media_id,
              COUNT(DISTINCT fd.media_id) as media_count,
              COUNT(fd.id) as face_count
       FROM people p
       LEFT JOIN face_detections fd ON fd.person_id = p.id
       GROUP BY p.id
       ORDER BY media_count DESC, p.name ASC`
    )
    .all() as Array<{
      id: string;
      name: string;
      avatar_media_id: string | null;
      media_count: number;
      face_count: number;
    }>;

  const people: PersonSummary[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    avatarMediaId: r.avatar_media_id,
    avatarUrl: r.avatar_media_id ? `/api/media/${r.avatar_media_id}/file?size=thumb` : null,
    mediaCount: Number(r.media_count),
    faceCount: Number(r.face_count),
  }));

  return NextResponse.json({ people });
}

export async function POST(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = z
    .object({ name: z.string().trim().min(1).max(80) })
    .safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

  const db = getDb();
  const id = createId("per");
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO people (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)"
  ).run(id, parsed.data.name, now, now);

  return NextResponse.json({ person: { id, name: parsed.data.name } }, { status: 201 });
}
