import { NextRequest, NextResponse } from "next/server";
import { getSubtreeAlbumIds } from "@/lib/albums";
import { isOwnerAuthenticated } from "@/lib/auth";
import { isGeminiConfigured } from "@/lib/config";
import { getDb } from "@/lib/db";
import { runAiAnalysisForMedia } from "@/lib/media-service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not set. Add it in .env.local to enable automatic AI captions, tags, OCR, and semantic search.",
      },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const body = (await req.json().catch(() => ({}))) as { force?: boolean; limit?: number };
  const limit = Math.min(40, Math.max(1, body.limit ?? 20));
  const albumIds = id === "all" ? null : getSubtreeAlbumIds(id);

  const db = getDb();
  const conditions: string[] = ["media_type = 'photo'"];
  const params: Array<string | number> = [];

  if (albumIds && albumIds.length > 0) {
    conditions.push(`album_id IN (${albumIds.map(() => "?").join(",")})`);
    params.push(...albumIds);
  }
  if (!body.force) {
    conditions.push("ai_analyzed_at IS NULL");
  }

  const rows = db
    .prepare(
      `SELECT id FROM media_items WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC LIMIT ?`
    )
    .all(...params, limit) as Array<{ id: string }>;

  let analyzed = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      const ok = await runAiAnalysisForMedia(row.id);
      if (ok) analyzed++;
      else failed++;
    } catch {
      failed++;
    }
  }

  return NextResponse.json({
    ok: true,
    queued: rows.length,
    analyzed,
    failed,
  });
}
