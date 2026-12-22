import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { buildAlbumTree, createAlbum } from "@/lib/albums";
import { isOwnerAuthenticated } from "@/lib/auth";

const createAlbumSchema = z.object({
  name: z.string().trim().min(1, "Album name is required").max(120),
  parentId: z.string().nullable().optional(),
  description: z.string().max(1000).optional(),
  eventDate: z.string().nullable().optional(),
});

export async function GET(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const data = buildAlbumTree();
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const raw = await req.json();
    const parsed = createAlbumSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid album input" },
        { status: 400 }
      );
    }
    const album = createAlbum(parsed.data);
    return NextResponse.json({ album }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create album" },
      { status: 400 }
    );
  }
}
