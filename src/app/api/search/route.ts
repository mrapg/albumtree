import { NextRequest, NextResponse } from "next/server";
import { isOwnerAuthenticated } from "@/lib/auth";
import { searchMedia } from "@/lib/search";
import type { MediaType, SearchQueryInput } from "@/lib/types";

export async function GET(req: NextRequest) {
  if (!isOwnerAuthenticated(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sp = new URL(req.url).searchParams;
  const input: SearchQueryInput = {
    q: sp.get("q") || "",
    albumId: sp.get("albumId") || null,
    includeSubfolders: sp.get("includeSubfolders") !== "false",
    mediaType: (sp.get("mediaType") as MediaType | "all") || "all",
    favorite: sp.get("favorite") === "true" ? true : undefined,
    dateFrom: sp.get("dateFrom") || null,
    dateTo: sp.get("dateTo") || null,
    tag: sp.get("tag") || null,
    personId: sp.get("personId") || null,
    camera: sp.get("camera") || null,
    color: sp.get("color") || null,
    orientation: (sp.get("orientation") as SearchQueryInput["orientation"]) || null,
    hasLocation: sp.get("hasLocation") === "true",
    hasFaces: sp.get("hasFaces") === "true",
    sort: (sp.get("sort") as SearchQueryInput["sort"]) || undefined,
    limit: sp.get("limit") ? Number(sp.get("limit")) : 120,
    offset: sp.get("offset") ? Number(sp.get("offset")) : 0,
  };

  const result = await searchMedia(input);
  return NextResponse.json(result);
}
