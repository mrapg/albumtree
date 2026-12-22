import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerAuthenticated } from "@/lib/auth";
import { getDb, syncMediaFts } from "@/lib/db";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const parsed = z
    .object({ name: z.string().trim().min(1).max(80) })
    .safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid name is required" }, { status: 400 });
  }

  const db = getDb();
  db.prepare("UPDATE people SET name = ?, updated_at = ? WHERE id = ?").run(
    parsed.data.name,
    new Date().toISOString(),
    id
  );

  const affected = db
    .prepare("SELECT DISTINCT media_id FROM face_detections WHERE person_id = ?")
    .all(id) as Array<{ media_id: string }>;
  for (const row of affected) syncMediaFts(row.media_id);

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const db = getDb();
  const affected = db
    .prepare("SELECT DISTINCT media_id FROM face_detections WHERE person_id = ?")
    .all(id) as Array<{ media_id: string }>;

  db.prepare("DELETE FROM people WHERE id = ?").run(id);
  for (const row of affected) syncMediaFts(row.media_id);

  return NextResponse.json({ ok: true });
}
