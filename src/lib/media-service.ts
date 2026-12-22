import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { analyzeImageWithGemini, floatArrayToBlob } from "./ai";
import { getAlbumPath } from "./albums";
import { createId, getLocalMediaDir, getThumbsDir } from "./config";
import { getDb, syncMediaFts } from "./db";
import { fetchGoogleMediaBytes, getFreshGoogleBaseUrl } from "./google-photos";

interface MediaFileRow {
  id: string;
  album_id: string;
  storage_provider: "google-photos" | "local";
  google_media_item_id: string | null;
  google_base_url: string | null;
  google_base_url_expires_at: number | null;
  local_file_path: string | null;
  local_thumb_path: string | null;
  media_type: "photo" | "video";
  original_filename: string;
  mime_type: string;
}

export function setMediaTags(mediaId: string, tags: string[], source: "manual" | "ai" = "manual"): void {
  const db = getDb();
  const normalized = Array.from(
    new Set(
      tags
        .map((t) => t.trim().toLowerCase().replace(/^#/, ""))
        .filter((t) => t.length > 0 && t.length <= 48)
    )
  );
  if (source === "manual") {
    db.prepare("DELETE FROM media_tags WHERE media_id = ? AND source = 'manual'").run(mediaId);
  }
  const now = new Date().toISOString();
  const insertTag = db.prepare(
    "INSERT OR IGNORE INTO tags (id, name, created_at) VALUES (?, ?, ?)"
  );
  const findTag = db.prepare("SELECT id FROM tags WHERE name = ?");
  const linkTag = db.prepare(
    "INSERT OR IGNORE INTO media_tags (media_id, tag_id, source) VALUES (?, ?, ?)"
  );

  for (const name of normalized) {
    insertTag.run(createId("tag"), name, now);
    const row = findTag.get(name) as { id: string } | undefined;
    if (row) {
      linkTag.run(mediaId, row.id, source);
    }
  }
  syncMediaFts(mediaId);
}

export function deleteMediaFileRecords(mediaIds: string[]): void {
  if (mediaIds.length === 0) return;
  const db = getDb();
  const mediaDir = getLocalMediaDir();
  const thumbsDir = getThumbsDir();

  for (const id of mediaIds) {
    const row = db
      .prepare("SELECT local_file_path, local_thumb_path FROM media_items WHERE id = ?")
      .get(id) as { local_file_path: string | null; local_thumb_path: string | null } | undefined;

    if (row?.local_file_path) {
      const full = path.join(mediaDir, path.basename(row.local_file_path));
      if (fs.existsSync(full)) {
        try {
          fs.unlinkSync(full);
        } catch {
          // ignore
        }
      }
    }
    if (row?.local_thumb_path) {
      const fullThumb = path.join(thumbsDir, path.basename(row.local_thumb_path));
      if (fs.existsSync(fullThumb)) {
        try {
          fs.unlinkSync(fullThumb);
        } catch {
          // ignore
        }
      }
    }

    try {
      db.prepare("DELETE FROM media_fts WHERE media_id = ?").run(id);
    } catch {
      // ignore
    }
    db.prepare("DELETE FROM media_items WHERE id = ?").run(id);
  }
}

export async function loadMediaBytesForProcessing(mediaId: string): Promise<{
  bytes: Buffer;
  mimeType: string;
  albumId: string;
} | null> {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM media_items WHERE id = ?")
    .get(mediaId) as MediaFileRow | undefined;
  if (!row) return null;

  if (row.storage_provider === "local" && row.local_file_path) {
    const fullPath = path.join(getLocalMediaDir(), path.basename(row.local_file_path));
    if (!fs.existsSync(fullPath)) return null;
    return {
      bytes: fs.readFileSync(fullPath),
      mimeType: row.mime_type,
      albumId: row.album_id,
    };
  }

  if (row.storage_provider === "google-photos" && row.google_media_item_id) {
    const baseUrl = await getFreshGoogleBaseUrl({
      id: row.id,
      google_media_item_id: row.google_media_item_id,
      google_base_url: row.google_base_url,
      google_base_url_expires_at: row.google_base_url_expires_at,
    });
    const res = await fetchGoogleMediaBytes({
      baseUrl,
      mediaType: row.media_type,
      size: "preview",
    });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return {
      bytes: Buffer.from(arr),
      mimeType: row.mime_type || "image/jpeg",
      albumId: row.album_id,
    };
  }

  return null;
}

export async function runAiAnalysisForMedia(mediaId: string): Promise<boolean> {
  const loaded = await loadMediaBytesForProcessing(mediaId);
  if (!loaded || !loaded.mimeType.startsWith("image/")) return false;

  const albumPath = getAlbumPath(loaded.albumId).map((p) => p.name).join(" > ");
  const result = await analyzeImageWithGemini({
    bytes: loaded.bytes,
    mimeType: loaded.mimeType,
    albumContext: albumPath,
  });
  if (!result) return false;

  const db = getDb();
  const now = new Date().toISOString();
  const blob = result.embedding ? floatArrayToBlob(result.embedding) : null;

  db.prepare(
    `UPDATE media_items SET
      ai_description = ?,
      ai_labels_json = ?,
      ai_ocr_text = ?,
      location_name = COALESCE(NULLIF(location_name, ''), ?),
      ai_embedding_blob = COALESCE(?, ai_embedding_blob),
      ai_analyzed_at = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    result.description,
    JSON.stringify(result.labels),
    result.ocrText,
    result.locationGuess,
    blob,
    now,
    now,
    mediaId
  );

  if (result.labels.length > 0) {
    setMediaTags(mediaId, result.labels.slice(0, 8), "ai");
  } else {
    syncMediaFts(mediaId);
  }
  return true;
}

export async function serveMediaResponse(params: {
  mediaId: string;
  size: "thumb" | "preview" | "full";
  download: boolean;
  allowedAlbumIds?: string[] | null;
}): Promise<NextResponse> {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM media_items WHERE id = ?")
    .get(params.mediaId) as MediaFileRow | undefined;

  if (!row) {
    return NextResponse.json({ error: "Media item not found" }, { status: 404 });
  }

  if (params.allowedAlbumIds && !params.allowedAlbumIds.includes(row.album_id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const safeFilename = row.original_filename.replace(/["\r\n]/g, "_");
  const baseHeaders: Record<string, string> = {
    "Cache-Control": params.download
      ? "private, max-age=300"
      : "public, max-age=1800, stale-while-revalidate=3600",
  };
  if (params.download) {
    baseHeaders["Content-Disposition"] = `attachment; filename="${safeFilename}"`;
  }

  // Serve cached local thumbnail when available
  if (params.size === "thumb" && row.local_thumb_path) {
    const thumbPath = path.join(getThumbsDir(), path.basename(row.local_thumb_path));
    if (fs.existsSync(thumbPath)) {
      const bytes = fs.readFileSync(thumbPath);
      return new NextResponse(bytes, {
        status: 200,
        headers: {
          ...baseHeaders,
          "Content-Type": "image/webp",
        },
      });
    }
  }

  // Local storage provider
  if (row.storage_provider === "local" && row.local_file_path) {
    const fullPath = path.join(getLocalMediaDir(), path.basename(row.local_file_path));
    if (!fs.existsSync(fullPath)) {
      return NextResponse.json({ error: "Local file missing" }, { status: 404 });
    }
    const bytes = fs.readFileSync(fullPath);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        ...baseHeaders,
        "Content-Type": row.mime_type || "image/jpeg",
      },
    });
  }

  // Google Photos proxy (automatically refreshes expiring baseUrl)
  if (row.storage_provider === "google-photos" && row.google_media_item_id) {
    try {
      const baseUrl = await getFreshGoogleBaseUrl({
        id: row.id,
        google_media_item_id: row.google_media_item_id,
        google_base_url: row.google_base_url,
        google_base_url_expires_at: row.google_base_url_expires_at,
      });
      const res = await fetchGoogleMediaBytes({
        baseUrl,
        mediaType: row.media_type,
        size: params.size,
      });
      if (!res.ok) {
        return NextResponse.json(
          { error: `Upstream Google Photos fetch failed (${res.status})` },
          { status: 502 }
        );
      }
      const bytes = await res.arrayBuffer();
      return new NextResponse(bytes, {
        status: 200,
        headers: {
          ...baseHeaders,
          "Content-Type": res.headers.get("content-type") || row.mime_type || "image/jpeg",
        },
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to load Google Photos media" },
        { status: 502 }
      );
    }
  }

  return NextResponse.json({ error: "Media source unavailable" }, { status: 404 });
}
